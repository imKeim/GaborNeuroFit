/**
 * @file journal.ts
 * @description Live session journal of the shell. It owns the identity of the
 * therapy block being written and the only write path into the repository, so
 * `createSessionJournal` bootstraps the database once, and the composition root
 * calls it exactly once and forwards four members to the facade / machine drivers.
 *
 * The journal keeps no state of its own besides the block id and the synoptophore
 * outcome: every counter it reads belongs to the root and arrives as a `Ref`, which
 * is why the payloads below are built from `deps` at call time and stay identical
 * to the reference `main:Store`.
 *
 * @copyright (C) 2026 Pavel Korotkov
 * @license GNU AGPL v3
 */

import type { Ref } from 'vue';
import type { ClockPort } from '../../ports/clock.port';
import type { RepositoryPort } from '../../ports/repository.port';
import type { SettingsV2 } from '../../core/settings/schema';
import type { AppMode } from '../../core/types/clinical';

export interface JournalDeps {
    readonly repository: RepositoryPort;
    readonly clock: ClockPort;
    readonly mode: Ref<AppMode>;
    readonly settings: Ref<SettingsV2>;
    readonly gabor: { score: Ref<number>; total: Ref<number>; level: Ref<number>; contrast: Ref<number> };
    readonly rds: { score: Ref<number>; total: Ref<number>; disparity: Ref<number>; level: Ref<number> };
    readonly synop: { targetX: Ref<number>; targetY: Ref<number>; pullStart: Ref<number> };
}

export interface SessionJournal {
    persistSession(): void;
    rotateSessionId(): void;
    setOutcome(outcome: 'success' | 'slip'): void;
    getSessionId(): string;
}

export function createSessionJournal(deps: JournalDeps): SessionJournal {
    const { repository, clock, mode, settings, gabor, rds, synop } = deps;

    repository.init({ defaultPatientName: 'Default Patient' });
    repository.migrateLegacyDatabase();

    let synopOutcome: 'success' | 'slip' = 'slip';

    /**
     * Identity of the therapy block being written. `main:Store` kept one `sessionId`
     * per block and rotated it on a reset and on every mode/preset change, so each
     * answer UPSERTs the same record instead of appending a row per attempt.
     */
    let liveSessionId = `session_${clock.now()}`;

    function rotateSessionId(): void {
        liveSessionId = `session_${clock.now()}`;
    }

    function setOutcome(outcome: 'success' | 'slip'): void {
        synopOutcome = outcome;
    }

    function getSessionId(): string {
        return liveSessionId;
    }

    /**
     * Writes the live block. `saveSession` takes ratios and scales them to the stored
     * percentages (`contrast` 1..100, `balance` 10..100) exactly like the CSV import,
     * so the caller must not pre-multiply: passing 23 instead of 0.23 stored 2300.
     */
    function persistSession(): void {
        const protocol = mode.value === 'gabor' ? settings.value.gabor.preset : mode.value;

        if (mode.value === 'rds') {
            repository.saveSession({
                sessionId: liveSessionId,
                protocol: 'rds',
                score: rds.score.value,
                total: rds.total.value,
                level: rds.level.value,
                contrast: 0,
                speed: 'adaptive',
                isAnaglyph: settings.value.hardware.anaglyph,
                balance: settings.value.hardware.strongEyeContrastFactor,
                lazyEyeSide: settings.value.hardware.lazyEyeSide,
                rdsDotSize: settings.value.rds.dotSize,
                rdsDensity: settings.value.rds.density,
                rdsDisparity: rds.disparity.value,
            });
            return;
        }

        if (mode.value === 'synoptophore') {
            repository.saveSession({
                sessionId: liveSessionId,
                protocol: 'synoptophore',
                speed: settings.value.synop.pullSpeed,
                isAnaglyph: settings.value.hardware.anaglyph,
                balance: settings.value.synop.strongEyeContrastFactor,
                lazyEyeSide: settings.value.hardware.lazyEyeSide,
                isFlicker: settings.value.synop.flicker,
                targetX: synop.targetX.value,
                targetY: synop.targetY.value,
                startDistance: synop.pullStart.value,
                outcome: synopOutcome,
            });
            return;
        }

        repository.saveSession({
            sessionId: liveSessionId,
            score: gabor.score.value,
            total: gabor.total.value,
            level: gabor.level.value,
            contrast: gabor.contrast.value,
            protocol,
            speed: settings.value.gabor.flashDuration,
            isAnaglyph: settings.value.hardware.anaglyph,
            balance: settings.value.hardware.strongEyeContrastFactor,
            lazyEyeSide: settings.value.hardware.lazyEyeSide,
            isFlicker: settings.value.gabor.flicker,
            isCrowding: settings.value.gabor.crowding.enabled,
            isPeripheral: settings.value.gabor.peripheral,
            isPermanentCross: settings.value.gabor.permanentCross,
            flankerDistanceCoeff: settings.value.gabor.crowding.flankerDistance,
        });
    }

    return { persistSession, rotateSessionId, setOutcome, getSessionId };
}
