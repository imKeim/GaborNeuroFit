/**
 * @file useSession.ts
 * @description Composition root of the new shell. It owns the settings tree, one
 * machine runtime, the session counters and the adaptation of machine effects to
 * the audio / render / repository ports.
 *
 * The interface never mutates clinical state directly: it calls `primary`, `answer`
 * and the system actions below, exactly like a controller would.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU GPL v3
 */

import { computed, ref, shallowRef, type ComputedRef, type Ref } from 'vue';
import { useShellUi } from '../ui/stores/ui.store';
import { SettingsRepository } from '../core/settings/settings-repository';
import { createLocalStorageAdapter } from '../adapters/storage.local.adapter';
import type { SettingsV2 } from '../core/settings/schema';
import { gaborMachine, type GaborContext, type GaborEvent } from '../core/fsm/gabor.machine';
import { SessionRuntime } from '../core/session/session-runtime';
import type { Effect } from '../core/fsm/effects';
import { browserClock } from '../adapters/clock.browser.adapter';
import { applyGaborTrial, flashDurationMs, minContrastFor } from '../core/psychometrics/gabor-staircase';
import { createGaborStimulus } from '../core/psychometrics/gabor-stimulus';
import { buildHudModel, type HudModel } from '../core/hud/hud-model';
import { createRenderAdapter } from '../adapters/canvas/render.adapter';
import { createAudioAdapter } from '../adapters/audio.adapter';
import { createRepositoryAdapter } from '../adapters/repository.adapter';
import type { GaborPhase, SessionSnapshot } from '../core/types/runtime';

const FLICKER_FREQUENCY = 0.062831853;
const FLICKER_STEP = 0.0072;
const MILESTONE_STREAK = 12;

export interface ArenaElements {
    gabor: HTMLCanvasElement;
    overlay: HTMLCanvasElement;
    overlayCtx: CanvasRenderingContext2D;
}

export interface SessionFacade {
    snapshot: ComputedRef<SessionSnapshot>;
    hud: ComputedRef<HudModel>;
    settings: Ref<SettingsV2>;
    overlay: ComputedRef<'settings' | 'stats' | 'info' | null>;
    hintKey: Ref<string | null>;
    attachArena(elements: ArenaElements): void;
    detachArena(): void;
    primary(): void;
    answer(direction: 'left' | 'right'): void;
    togglePause(): void;
    toggleMute(): void;
    openOverlay(name: 'settings' | 'stats' | 'info'): void;
    closeOverlay(): void;
    resize(): void;
}

let facade: SessionFacade | null = null;

/** Returns the single session facade for the new shell. */
export function useSession(): SessionFacade {
    if (!facade) facade = createFacade();
    return facade;
}

function createFacade(): SessionFacade {
    const ui = useShellUi();

    const settingsRepository = new SettingsRepository(createLocalStorageAdapter());
    const settings = ref<SettingsV2>(settingsRepository.load());

    const audio = createAudioAdapter(() => settings.value);
    const repository = createRepositoryAdapter();
    const arena = shallowRef<ArenaElements | null>(null);

    const renderPort = () =>
        createRenderAdapter({
            gaborCanvas: arena.value?.gabor ?? null,
            overlayCanvas: arena.value?.overlay ?? null,
            overlayCtx: arena.value?.overlayCtx ?? null,
            settings: () => settings.value,
        });

    const phase = ref<GaborPhase>('idle');
    const paused = ref(false);
    const completed = ref(false);
    const score = ref(0);
    const total = ref(0);
    const streak = ref(0);
    const staircaseStreak = ref(0);
    const contrast = ref(0.5);
    const level = ref(settings.value.gabor.startLevel);
    const history = ref<number[]>([]);
    const hintKey = ref<string | null>(null);
    const milestone = ref<'none' | 'mastered' | 'limit'>('none');

    const angleDeg = ref(0);
    const frequency = ref(0.08);
    const sigma = ref(40);
    const aspectRatio = ref(1);
    const offsetX = ref(0);
    const offsetY = ref(0);

    let reuseStimulus = false;
    let frameHandle = 0;
    let loopStart = 0;
    let flankerPhase = 0;

    const isStatic = computed(() => settings.value.gabor.static || settings.value.gabor.flicker);

    const flashMs = computed(() => flashDurationMs(settings.value.gabor.flashDuration, level.value));

    const snapshot = computed<SessionSnapshot>(() => ({
        mode: 'gabor',
        phase: phase.value,
        paused: paused.value,
        curtainActive: phase.value === 'idle' || phase.value === 'completed',
        sessionCompleted: completed.value,
        fusionTestActive: false,
        score: score.value,
        total: total.value,
        streak: streak.value,
        staircaseStreak: staircaseStreak.value,
        contrast: contrast.value,
        level: level.value,
        history: history.value,
        angleDeg: angleDeg.value,
        flashDurationMs: flashMs.value,
        autoAdvancePending: phase.value === 'advancing',
    }));

    const hud = computed<HudModel>(() =>
        buildHudModel({
            mode: 'gabor',
            phase: phase.value,
            session: {
                score: score.value,
                total: total.value,
                sessionCompleted: completed.value,
                paused: paused.value,
            },
            staticStimulus: isStatic.value,
            overlayOpen: ui.overlay !== null,
        })
    );

    const context = (): GaborContext => ({
        flashMs: flashMs.value,
        static: isStatic.value,
        autoAdvance: settings.value.gabor.autoAdvance,
        milestone: milestone.value,
    });

    const runtime = new SessionRuntime<GaborPhase, GaborEvent, GaborContext>({
        machine: gaborMachine,
        context,
        clock: browserClock,
        onEffect: handleEffect,
        onTransition: (state) => {
            phase.value = state;
            if (state === 'idle' || state === 'completed') stopRenderLoop();
        },
    });

    function handleEffect(effect: Effect): void {
        switch (effect.type) {
            case 'play':
                audio.play(effect.cue);
                break;
            case 'render':
                if (effect.kind === 'stimulus') renderStimulus();
                else renderIdle();
                break;
            case 'persistSession':
                persistSession();
                break;
            case 'resetSession':
                resetSessionState();
                break;
            case 'completeSession':
                completed.value = true;
                milestone.value = 'none';
                break;
            case 'announce':
                hintKey.value = effect.key;
                break;
        }
    }

    function ensureStimulus(): void {
        if (reuseStimulus) return;
        const stimulus = createGaborStimulus({
            level: level.value,
            contrast: contrast.value,
            dynamicLevelDrift: settings.value.gabor.dynamicLevelDrift,
            densityVariance: settings.value.gabor.densityVariance,
            shapeVariance: settings.value.gabor.shapeVariance,
            peripheral: settings.value.gabor.peripheral,
        });
        angleDeg.value = stimulus.angleDeg;
        frequency.value = stimulus.frequency;
        sigma.value = stimulus.sigma;
        aspectRatio.value = stimulus.aspectRatio;
        offsetX.value = stimulus.offsetX;
        offsetY.value = stimulus.offsetY;
    }

    function drawFrame(centralContrast: number, phaseOffset: number): void {
        renderPort().gabor({
            angleDeg: angleDeg.value,
            contrast: centralContrast,
            flankerContrast: contrast.value,
            frequency: frequency.value,
            sigma: sigma.value,
            offsetX: offsetX.value,
            offsetY: offsetY.value,
            flankerPhaseOffset: phaseOffset,
            aspectRatio: aspectRatio.value,
            hideCentral: false,
        });
    }

    function renderStimulus(): void {
        ensureStimulus();
        reuseStimulus = false;
        renderPort().resize();
        drawFrame(contrast.value, 0);
        startRenderLoop();
    }

    function renderIdle(): void {
        stopRenderLoop();
        renderPort().idle('gabor', settings.value.gabor.fusionLock);
    }

    function shouldAnimate(): boolean {
        const gabor = settings.value.gabor;
        return gabor.flicker || (gabor.crowding.enabled && gabor.crowding.dynamic);
    }

    function startRenderLoop(): void {
        if (!shouldAnimate() || frameHandle !== 0) return;
        loopStart = browserClock.now();

        const tick = (): void => {
            frameHandle = 0;
            if (paused.value) return;

            const elapsed = browserClock.now() - loopStart;
            const gabor = settings.value.gabor;

            if (gabor.crowding.enabled && gabor.crowding.dynamic) {
                flankerPhase = (elapsed * FLICKER_STEP) % (2 * Math.PI);
            }

            const central = gabor.flicker ? contrast.value * Math.sin(elapsed * FLICKER_FREQUENCY) : contrast.value;
            drawFrame(central, flankerPhase);

            const stillVisible = phase.value === 'exposing' || (phase.value === 'awaiting' && isStatic.value);
            if (stillVisible && !paused.value) {
                frameHandle = requestAnimationFrame(tick);
            }
        };

        frameHandle = requestAnimationFrame(tick);
    }

    function stopRenderLoop(): void {
        if (frameHandle !== 0) {
            cancelAnimationFrame(frameHandle);
            frameHandle = 0;
        }
    }

    function persistSession(): void {
        repository.saveSession({
            sessionId: `session_${browserClock.now()}`,
            score: score.value,
            total: total.value,
            level: level.value,
            contrast: Math.round(contrast.value * 100),
            protocol: settings.value.gabor.preset,
            speed: settings.value.gabor.flashDuration,
            isAnaglyph: settings.value.hardware.anaglyph,
            balance: Math.round(settings.value.hardware.strongEyeContrastFactor * 100),
            lazyEyeSide: settings.value.hardware.lazyEyeSide,
            isFlicker: settings.value.gabor.flicker,
            isCrowding: settings.value.gabor.crowding.enabled,
            isPeripheral: settings.value.gabor.peripheral,
            isPermanentCross: settings.value.gabor.permanentCross,
            flankerDistanceCoeff: settings.value.gabor.crowding.flankerDistance,
        });
    }

    function resetSessionState(): void {
        score.value = 0;
        total.value = 0;
        streak.value = 0;
        staircaseStreak.value = 0;
        contrast.value = 0.5;
        level.value = settings.value.gabor.startLevel;
        history.value = [];
        completed.value = false;
        paused.value = false;
        milestone.value = 'none';
        reuseStimulus = false;
        stopRenderLoop();
    }

    function evaluateMilestone(): void {
        const minContrast = minContrastFor(settings.value.gabor.lowContrast);
        if (level.value === 5 && contrast.value <= minContrast && streak.value >= MILESTONE_STREAK) {
            milestone.value = 'mastered';
            return;
        }
        if (settings.value.gabor.sessionLimit > 0 && total.value >= settings.value.gabor.sessionLimit) {
            milestone.value = 'limit';
            return;
        }
        milestone.value = 'none';
    }

    function answer(direction: 'left' | 'right'): void {
        if (paused.value || completed.value) return;
        if (phase.value !== 'awaiting' && phase.value !== 'exposing') return;

        const correctSide = angleDeg.value < 0 ? 'left' : 'right';
        const isCorrect = direction === correctSide;
        const previousLevel = level.value;

        const result = applyGaborTrial({
            isCorrect,
            level: level.value,
            contrast: contrast.value,
            streak: streak.value,
            staircaseStreak: staircaseStreak.value,
            history: history.value,
            allowStageAdvance: settings.value.gabor.stageAdvance,
            allowLowContrast: settings.value.gabor.lowContrast,
        });

        score.value += result.scoreDelta;
        total.value += 1;
        level.value = result.level;
        contrast.value = result.contrast;
        streak.value = result.streak;
        staircaseStreak.value = result.staircaseStreak;
        history.value = result.history;

        if (level.value > previousLevel) audio.play('levelUp');
        else if (level.value < previousLevel) audio.play('levelDown');
        else if (isCorrect) audio.play('success', { pan: correctSide === 'left' ? -0.4 : 0.4 });
        else audio.play('error');

        evaluateMilestone();
        runtime.dispatch('ANSWER');
        hintKey.value = isCorrect ? 'hintBtnLeft' : 'hintBtnRight';
    }

    function primary(): void {
        if (completed.value) {
            runtime.dispatch('RESET');
            return;
        }
        if (paused.value) {
            togglePause();
            return;
        }
        if (phase.value === 'awaiting') {
            reuseStimulus = true;
            runtime.dispatch('ABORT');
            runtime.dispatch('START');
            return;
        }
        if (phase.value === 'idle') {
            milestone.value = 'none';
            reuseStimulus = false;
            runtime.dispatch('START');
        }
    }

    function togglePause(): void {
        if (completed.value) return;
        if (paused.value) {
            paused.value = false;
            runtime.resume();
            if (phase.value === 'exposing' || (phase.value === 'awaiting' && isStatic.value)) startRenderLoop();
            return;
        }
        if (hud.value.pause.disabled) return;
        paused.value = true;
        stopRenderLoop();
        runtime.pause();
    }

    function toggleMute(): void {
        settings.value = {
            ...settings.value,
            system: { ...settings.value.system, muted: !settings.value.system.muted },
        };
        settingsRepository.save(settings.value);
        audio.play('uiClick');
    }

    return {
        snapshot,
        hud,
        settings,
        overlay: computed(() => ui.overlay),
        hintKey,
        attachArena(elements) {
            arena.value = elements;
            renderPort().resize();
        },
        detachArena() {
            stopRenderLoop();
            arena.value = null;
        },
        primary,
        answer,
        togglePause,
        toggleMute,
        openOverlay: (name) => ui.open(name),
        closeOverlay: () => ui.close(),
        resize: () => renderPort().resize(),
    };
}

