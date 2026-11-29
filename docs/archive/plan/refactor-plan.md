# GaborNeuroFit: Implementation Plan (core + new shell)

> **Архив.** Документ описывает прошлое состояние проекта и не является инструкцией. Актуальное — [../../README.md](../../README.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dual-owner UI (legacy DOM + Vue) with one Vue shell over a pure TypeScript core, preserving all clinical behavior and restoring the features lost during the Gemini migration.

**Architecture:** Clinical semantics live in `src/core` as pure functions and typed state machines; time is owned by a cancellable `SessionRuntime`; Vue renders a `HudModel` derived from a single snapshot; canvas, audio, storage and the database are reached only through ports.

**Tech Stack:** Vue 3.5 (`<script setup>`), Pinia 4 (UI state only), vue-i18n 11, TypeScript strict, Vite 8, Vitest 4, Playwright 1.61, Zod 3.

**Spec:** [docs/design/2026-11-28-refactor-design.md](../design/2026-11-28-refactor-design.md)

## Global Constraints

- Branch: `dev`. `main` is never modified. One Conventional Commit per task.
- Node 22, `npm run type-check`, `npm test`, `npm run test:e2e` must pass at every commit.
- New runtime dependencies: `zod` only. No XState, no VueUse; the scheduler is written in-house (already planned).
- `src/core/**` must never reference `document`, `window`, `localStorage`, `canvas`, `AudioContext`, or import from `ui/`, `app/`, `adapters/`, `engine/`.
- `src/engine/**` renderers and audio synthesis are not modified. Only thin adapters may call them.
- Every user-visible string comes from `public/i18n/{en,ru}.json`; the two files must keep identical key sets.
- Clinical values stay byte-identical: 1-up/3-down (+0.08 / -0.05, rounding to 2 decimals), low-contrast floor 0.01 vs 0.05, stage windows 20/15 trials at 85 % / 60 %, level contrast re-entry 0.40/0.50/0.30, flash durations 240/200/170/140/110 ms, flicker 10 Hz (coefficient 0.062831853), RDS noise 18 Hz (55 ms), pre-cue 180 ms, feedback 300 ms, auto-advance 900 ms.
- Settings schema version `2`, persisted under `gnf.settings.v2`; legacy keys are read once and never deleted automatically.
- Accessibility parity or better: focus trap, `aria-hidden` on background, `aria-live` scoreboard, Escape closes topmost layer.

## Review Focus

Inputs no task's happy-path test covers, most likely to bite the patient:

1. Legacy `localStorage` from `main` (RDS mode, `gabor_anaglyph=false`, missing keys) migrated without resetting the user's eye/balance setup.
2. Clicking Start twice within 180 ms: no second trial, no orphaned cue.
3. Pause pressed during `exposing` or `cueing`: refused, and the refusal is visible (button state), not silent.
4. Switching language while a modal is open and mid-session: HUD, modal and hint all update without losing focus.
5. Device pixel ratio change / window resize while a stimulus is on screen: canvas re-scales without starting a new trial.

---

### Task 0: Baseline, audit and documentation skeleton

**Files:**
- Create: `docs/README.md`, `docs/00-audit.md`, `docs/01-architecture.md`, `docs/02-state-machines.md`, `docs/03-settings-schema.md`, `docs/04-ui-map.md`
- Create: `docs/decisions/ADR-000{1..7}-*.md`, `docs/plan/refactor-plan.md`, `docs/changelog.md`, `docs/todo.md`
- Create: `docs/design/2026-11-28-refactor-design.md`, `docs/research/2026-11-28-live-audit.md`
- Create: `docs/research/baseline/*.png`, `docs/research/baseline/checks.txt`
- Create: `scripts/audit/capture-baseline.mjs`

**Interfaces:**
- Consumes: running Vite server (`npx vite --port 5199`), installed Playwright Chromium.
- Produces: `scripts/audit/capture-baseline.mjs` writing PNGs to a target directory; baseline record used by Task 17.

- [ ] **Step 1: Run the baseline checks and save the output**

Run: `npm run type-check; npm test` and write the combined output to `docs/research/baseline/checks.txt`.
Expected: `tsc` silent, `Test Files 3 passed`, `Tests 21 passed`.

- [ ] **Step 2: Capture baseline screenshots**

Create `scripts/audit/capture-baseline.mjs` (headless Chromium, viewport 1280x900) that opens `/`, captures: idle Gabor, settings (3 tabs), stats, info, trial exposing, awaiting, feedback, paused, RDS idle/stimulus, Synoptophore idle/align. Save to `docs/research/baseline/`.
Run: `node scripts/audit/capture-baseline.mjs docs/research/baseline`
Expected: 14 PNG files, non-zero size, no `[pageerror]` lines in the report.

- [ ] **Step 3: Write the audit and documentation skeleton**

`docs/00-audit.md` holds the rubric table, measured numbers (87 `AppState` fields, 154 `updateState` calls, `app.ts` 729 lines / 29 `getElementById`, controller DOM references 26/19/29/20, 47 `any`/`ts-ignore`, 509-line dead `SettingsController`) and the defect list with screenshot references.

- [ ] **Step 4: Commit**

```bash
git add docs scripts/audit
git commit -m "docs: record live audit, architecture and refactor baseline"
```

---

### Task 1: Core types and the dependency guard

**Files:**
- Create: `src/core/types/clinical.ts`, `src/core/types/runtime.ts`
- Create: `src/__tests__/core-boundaries.test.ts`
- Modify: `src/types/clinical.ts` (keep as legacy re-export during transition)

**Interfaces:**
- Produces: `AppMode`, `EyeSide`, `GaborPreset`, `FlashDurationMode`, `CrowdingMode`, `SynopState`, `SynopTargetType`, `RdsFloatSpeed`, `Language` re-exported from `src/core/types/clinical.ts`; `TrialPhase = 'idle' | 'cueing' | 'exposing' | 'awaiting' | 'feedback' | 'advancing' | 'completed' | 'aligning' | 'pulling'`; `SessionSnapshot` with `mode`, `phase`, `score`, `total`, `streak`, `staircaseStreak`, `contrast`, `level`, `history`, `autoAdvancePending`, `sessionCompleted`.

- [ ] **Step 1: Write the failing boundary test**

```ts
// src/__tests__/core-boundaries.test.ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const FORBIDDEN = ['document.', 'window.', 'localStorage', 'AudioContext', 'getContext(', "from '../ui", "from '../app", "from '../adapters", "from '../engine"];
const walk = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });
it('core has no DOM, storage, audio or outer-layer imports', () => {
  const files = walk('src/core');
  const hits = files.flatMap(f => FORBIDDEN.filter(t => readFileSync(f, 'utf8').includes(t)).map(t => `${f}: ${t}`));
  expect(hits).toEqual([]);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/__tests__/core-boundaries.test.ts`
Expected: FAIL, `ENOENT` for `src/core`.

- [ ] **Step 3: Create the domain type modules**

Move the literal unions from `src/types/clinical.ts` into `src/core/types/clinical.ts` unchanged. Keep `src/types/clinical.ts` exporting them (`export * from '../core/types/clinical';`) plus `AppState` for the legacy shell until Task 16.

- [ ] **Step 4: Run the boundary test and type-check**

Run: `npx vitest run src/__tests__/core-boundaries.test.ts; npm run type-check`
Expected: PASS, tsc silent.

- [ ] **Step 5: Commit**

```bash
git add src/core/types src/types/clinical.ts src/__tests__/core-boundaries.test.ts
git commit -m "refactor(core): extract domain types and enforce core boundaries"
```

---

### Task 2: Settings schema with validated bounds

**Files:**
- Create: `src/core/settings/schema.ts`
- Create: `src/__tests__/settings-schema.test.ts`
- Modify: `package.json` (add `zod`)

**Interfaces:**
- Produces: `SETTINGS_VERSION = 2`; `SettingsV2` (shape below); `DEFAULT_SETTINGS`; `settingsSchema`; `parseSettings(raw: unknown): SettingsV2` (returns defaults on invalid input, never throws).

```ts
interface SettingsV2 {
  version: 2;
  system: { lang: 'en' | 'ru'; muted: boolean; monoAudio: boolean };
  hardware: { anaglyph: boolean; redEyeSide: EyeSide; lazyEyeSide: EyeSide; strongEyeContrastFactor: number;
              calibrators: { r: number; g: number; b: number };
              synopCalibrators: { r: number; g: number; b: number } };
  gabor: { preset: GaborPreset; startLevel: number; sessionLimit: number; flashDuration: FlashDurationMode;
           autoAdvance: boolean; stageAdvance: boolean; timerLimitMinutes: number; permanentCross: boolean;
           lowContrast: boolean; dynamicLevelDrift: boolean; densityVariance: boolean; shapeVariance: boolean;
           peripheral: boolean; static: boolean; flicker: boolean; fusionLock: boolean;
           crowding: { enabled: boolean; mode: CrowdingMode; flankerDistance: 2 | 4; orthogonal: boolean; dynamic: boolean } };
  synop: { pullSpeed: number; targetType: SynopTargetType; targetSize: number; lazyGrid: boolean; strongGrid: boolean;
           flicker: boolean; lockVertical: boolean; lockHorizontal: boolean; strongEyeContrastFactor: number };
  rds: { startDisparity: number; dotSize: 2 | 4 | 6; density: 0.35 | 0.5 | 0.65; autoAdvance: boolean; dynamic: boolean;
         randomizeVertical: boolean; floating: boolean; floatSpeed: RdsFloatSpeed; permanentCross: boolean; sessionLimit: number };
}
```

- [ ] **Step 1: Write failing tests for bounds and defaults**

```ts
it('clamps calibration channels to 0..255 and rounds them', () => {
  const s = parseSettings({ hardware: { calibrators: { r: 300, g: -5, b: 12.6 } } });
  expect(s.hardware.calibrators).toEqual({ r: 255, g: 0, b: 13 });
});
it('rejects unknown preset and falls back to occlusion', () => {
  expect(parseSettings({ gabor: { preset: 'nope' } }).gabor.preset).toBe('occlusion');
});
it('keeps bounds: level 1..5, strong eye 0.1..1, pullSpeed 1000..5000, targetSize 30..65, disparity 1..8', () => {
  const s = parseSettings({ gabor: { startLevel: 9 }, hardware: { strongEyeContrastFactor: 2 },
    synop: { pullSpeed: 100, targetSize: 10 }, rds: { startDisparity: 99 } });
  expect([s.gabor.startLevel, s.hardware.strongEyeContrastFactor, s.synop.pullSpeed, s.synop.targetSize, s.rds.startDisparity])
    .toEqual([5, 1, 1000, 30, 8]);
});
it('never throws on hostile input', () => {
  expect(() => parseSettings(null)).not.toThrow();
  expect(() => parseSettings({ system: { lang: 42 } })).not.toThrow();
});
```

- [ ] **Step 2: Run tests, expect failure**

Run: `npx vitest run src/__tests__/settings-schema.test.ts`
Expected: FAIL, cannot resolve `../core/settings/schema`.

- [ ] **Step 3: Implement `schema.ts`**

Zod schema mirrors the interface; each numeric field is `z.number().catch(default)` with `.transform` clamping to the bounds above; enums use `.catch(default)`. `parseSettings` = `settingsSchema.safeParse(raw ?? {}).success ? data : DEFAULT_SETTINGS`, ensuring a `version: 2` stamp.

- [ ] **Step 4: Run tests and type-check**

Run: `npx vitest run src/__tests__/settings-schema.test.ts; npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/core/settings/schema.ts src/__tests__/settings-schema.test.ts
git commit -m "feat(core): add versioned settings schema with validated bounds"
```

---

### Task 3: Legacy settings migration and storage port

**Files:**
- Create: `src/ports/storage.port.ts`, `src/adapters/storage.local.adapter.ts`
- Create: `src/core/settings/migrate.ts`, `src/core/settings/settings-repository.ts`
- Create: `src/__tests__/settings-migration.test.ts`

**Interfaces:**
- Produces: `StoragePort { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }`; `migrateLegacy(read: (key: string) => string | null): SettingsV2`; `SettingsRepository { load(): SettingsV2; save(s: SettingsV2): void }` with key `gnf.settings.v2`.

- [ ] **Step 1: Write the failing migration test with a realistic `main` snapshot**

```ts
const legacy = (m: Record<string, string>) => (k: string) => m[k] ?? null;
it('restores eye sides, balance and level from main keys', () => {
  const s = migrateLegacy(legacy({ gabor_red_side: 'right', gabor_lazy_side: 'right', gabor_strong_factor: '0.25',
    gabor_start_level: '3', gabor_anaglyph: 'false', gabor_app_mode: 'rds', gabor_rds_start_disparity: '4' }));
  expect(s.hardware).toMatchObject({ redEyeSide: 'right', lazyEyeSide: 'right', strongEyeContrastFactor: 0.25, anaglyph: false });
  expect(s.gabor.startLevel).toBe(3);
  expect(s.rds.startDisparity).toBe(4);
});
it('keeps the historical default-on semantics (anaglyph/fusion lock/auto-next unless explicitly false)', () => {
  const s = migrateLegacy(legacy({}));
  expect(s.hardware.anaglyph).toBe(true);
  expect(s.gabor.fusionLock).toBe(true);
  expect(s.gabor.autoAdvance).toBe(true);
});
it('maps crowding coefficient 4 to far flankers and does not resurrect orthogonal flags when crowding is off', () => {
  const s = migrateLegacy(legacy({ gabor_crowding: 'false', gabor_flanker_distance_coeff: '4' }));
  expect(s.gabor.crowding).toMatchObject({ enabled: false, flankerDistance: 2, orthogonal: false, dynamic: false });
});
```

- [ ] **Step 2: Run, expect FAIL**

Run: `npx vitest run src/__tests__/settings-migration.test.ts`

- [ ] **Step 3: Implement migration and repository**

One table drives migration: `[settingsPath, legacyKey, parse]`. `SettingsRepository.load()` reads `gnf.settings.v2`; if absent, calls `migrateLegacy(localStorage.getItem)`, saves the result, returns it. `save` writes JSON. The localStorage adapter wraps `window.localStorage` in `try/catch` and no-ops on failure (private mode).

- [ ] **Step 4: Run tests and type-check**

Run: `npx vitest run src/__tests__/settings-migration.test.ts; npm run type-check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ports/storage.port.ts src/adapters/storage.local.adapter.ts src/core/settings src/__tests__/settings-migration.test.ts
git commit -m "feat(core): migrate legacy local storage into versioned settings"
```

---

### Task 4: Gabor psychometrics and flash duration

**Files:**
- Create: `src/core/psychometrics/gabor-staircase.ts`
- Create: `src/__tests__/gabor-staircase.test.ts`

**Interfaces:**
- Produces: `applyGaborTrial(input: GaborTrialInput): GaborTrialResult` where input is `{ isCorrect, level, contrast, streak, staircaseStreak, history, allowStageAdvance, allowLowContrast }`; result is `{ level, contrast, streak, staircaseStreak, history, scoreDelta }`. `flashDurationMs(mode: FlashDurationMode, level: number): number`.

- [ ] **Step 1: Write failing tests that pin current behavior**

```ts
const base = { level: 1, contrast: 0.5, streak: 0, staircaseStreak: 0, history: [] as number[], allowStageAdvance: true, allowLowContrast: false };
it('error adds 0.08 with two-decimal rounding', () => {
  expect(applyGaborTrial({ ...base, isCorrect: false }).contrast).toBe(0.58);
});
it('third consecutive correct subtracts 0.05 and resets the staircase streak', () => {
  const r = applyGaborTrial({ ...base, isCorrect: true, staircaseStreak: 2 });
  expect([r.contrast, r.staircaseStreak]).toEqual([0.45, 0]);
});
it('respects the low-contrast floor', () => {
  const r = applyGaborTrial({ ...base, isCorrect: true, staircaseStreak: 2, contrast: 0.05, allowLowContrast: true });
  expect(r.contrast).toBe(0.01);
});
it('level-up at the floor goes to level 2 with contrast 0.40', () => {
  const r = applyGaborTrial({ ...base, isCorrect: true, staircaseStreak: 2, contrast: 0.01, allowLowContrast: true });
  expect([r.level, r.contrast]).toEqual([2, 0.4]);
});
it('85% over the last 20 trials advances the stage and clears history', () => {
  const history = [...Array(19).fill(1)];
  const r = applyGaborTrial({ ...base, isCorrect: true, history });
  expect([r.level, r.contrast, r.history.length]).toEqual([2, 0.4, 0]);
});
it('below 60% over 15 trials with stage advance enabled drops the stage', () => {
  const history = [...Array(12).fill(0), 0, 0, 0];
  const r = applyGaborTrial({ ...base, isCorrect: false, history });
  expect([r.level, r.contrast]).toEqual([1, 0.58]);
});
it('maps flash modes and adaptive levels', () => {
  expect(['100', '200', '350', 'adaptive'].map(m => flashDurationMs(m as any, 3))).toEqual([100, 200, 350, 170]);
  expect([1, 2, 3, 4, 5].map(l => flashDurationMs('adaptive', l))).toEqual([240, 200, 170, 140, 110]);
});
```

- [ ] **Step 2: Run, expect FAIL**

- [ ] **Step 3: Implement by lifting the existing math verbatim**

Copy the body of `Store.registerResult` into a pure function; the only change is reading inputs from the argument instead of `this.state`. `scoreDelta` is `1` for a correct non-stage-advance trial and `0` otherwise, matching today.

- [ ] **Step 4: Run tests and type-check**

Run: `npx vitest run src/__tests__/gabor-staircase.test.ts; npm run type-check`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/core/psychometrics/gabor-staircase.ts src/__tests__/gabor-staircase.test.ts
git commit -m "feat(core): extract Gabor staircase and flash timing as pure functions"
```

---

### Task 5: RDS psychometrics

**Files:**
- Create: `src/core/psychometrics/rds-staircase.ts`
- Create: `src/__tests__/rds-staircase.test.ts`

**Interfaces:**
- Produces: `applyRdsTrial(input: { isCorrect; disparity; streak; staircaseStreak; history }) => { disparity; level; streak; staircaseStreak; history; scoreDelta }`; `levelFromDisparity(d: number): 1 | 2 | 3 | 4 | 5`.

- [ ] **Step 1: Write failing tests**

```ts
it.each([[8, 1], [7, 1], [6, 2], [5, 2], [4, 3], [3, 3], [2, 4], [1, 5]])('maps disparity %i to level %i', (d, l) => {
  expect(levelFromDisparity(d)).toBe(l);
});
it('three correct reduce disparity, never below 1', () => {
  expect(applyRdsTrial({ isCorrect: true, disparity: 1, streak: 0, staircaseStreak: 2, history: [] }).disparity).toBe(1);
});
it('one error raises disparity, never above 8', () => {
  expect(applyRdsTrial({ isCorrect: false, disparity: 8, streak: 3, staircaseStreak: 1, history: [] }).disparity).toBe(8);
});
it('keeps only the last 20 history entries', () => {
  const r = applyRdsTrial({ isCorrect: true, disparity: 4, streak: 0, staircaseStreak: 0, history: Array(25).fill(1) });
  expect(r.history.length).toBe(20);
});
```

- [ ] **Step 2: Run, expect FAIL**
- [ ] **Step 3: Implement by lifting the math from `RdsController.submitAnswer`, replacing the four inline level-mapping copies with `levelFromDisparity`.**
- [ ] **Step 4: Run tests and type-check.**
- [ ] **Step 5: Commit** `feat(core): extract RDS disparity staircase as pure function`.

---

### Task 6: Typed finite-state machine engine

**Files:**
- Create: `src/core/fsm/effects.ts`, `src/core/fsm/machine.ts`
- Create: `src/__tests__/machine.test.ts`

**Interfaces:**
- Produces: `Effect` union (`schedule`, `cancelScheduled`, `render`, `play`, `persistSession`, `completeSession`, `announce`); `createMachine<S, E, C>(def)`; `reduce(machine, state, event, ctx): { state; effects; blocked: boolean }`; `MachineDef` with `initial`, `states: Record<S, Partial<Record<E, { to: S; guard?: (ctx: C) => boolean; effects?: (ctx: C) => Effect[] }>>>`.

- [ ] **Step 1: Write failing tests**

```ts
it('blocks transitions not present in the table', () => {
  expect(reduce(m, 'idle', 'ANSWER', ctx).blocked).toBe(true);
});
it('does not transition when the guard is false but still reports blocked', () => {
  const r = reduce(m, 'idle', 'START', { canStart: false });
  expect([r.state, r.blocked]).toEqual(['idle', true]);
});
it('collects effects in declaration order', () => {
  const r = reduce(m, 'idle', 'START', ctx);
  expect(r.effects.map(e => e.type)).toEqual(['play', 'schedule']);
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `reduce` as a pure function; no timers, no state mutation, `effects` is always a fresh array.**
- [ ] **Step 4: Run tests and type-check.**
- [ ] **Step 5: Commit** `feat(core): add pure typed FSM reducer`.

---

### Task 7: Gabor state machine

**Files:**
- Create: `src/core/fsm/gabor.machine.ts`
- Create: `src/__tests__/gabor-machine.test.ts`

**Interfaces:**
- Produces: `GaborState = 'idle' | 'cueing' | 'exposing' | 'awaiting' | 'feedback' | 'advancing' | 'completed'`; `GaborEvent = 'START' | 'CUE_DONE' | 'EXPOSURE_DONE' | 'ANSWER' | 'FEEDBACK_DONE' | 'ADVANCE_DONE' | 'RESET' | 'ABORT'`; `GaborContext = { flashMs: number; static: boolean; autoAdvance: boolean; milestone: 'none' | 'mastered' | 'limit' }`; `gaborMachine`.

- [ ] **Step 1: Write failing transition-table tests** covering every row of the table in the spec §5.4, plus:
```ts
it('ignores ANSWER outside awaiting', () => {
  expect(reduce(gaborMachine, 'exposing', 'ANSWER', ctx).blocked).toBe(true);
});
it('routes RESET from completed to idle without scheduling a cue', () => {
  const r = reduce(gaborMachine, 'completed', 'RESET', ctx);
  expect([r.state, r.effects.filter(e => e.type === 'schedule')]).toEqual(['idle', []]);
});
it('schedules the auto-advance only when enabled', () => {
  expect(reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, autoAdvance: true }).effects)
    .toContainEqual({ type: 'schedule', delayMs: 900, event: 'ADVANCE_DONE' });
  expect(reduce(gaborMachine, 'feedback', 'FEEDBACK_DONE', { ...ctx, autoAdvance: false }).effects)
    .not.toContainEqual({ type: 'schedule', delayMs: 900, event: 'ADVANCE_DONE' });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the table exactly as specified; `START` emits `play(cue)` then `schedule(180, 'CUE_DONE')`.**
- [ ] **Step 4: Run tests and type-check.**
- [ ] **Step 5: Commit** `feat(core): define Gabor trial state machine`.

---

### Task 8: RDS and Synoptophore machines

**Files:**
- Create: `src/core/fsm/rds.machine.ts`, `src/core/fsm/synop.machine.ts`
- Create: `src/__tests__/rds-machine.test.ts`, `src/__tests__/synop-machine.test.ts`

**Interfaces:**
- Produces: `RdsState`, `RdsEvent`, `rdsMachine`; `SynopState = 'idle' | 'aligning' | 'pulling' | 'completed'`, `SynopEvent = 'START' | 'LOCK' | 'TARGET_REACHED' | 'SLIP' | 'RESET'`, `synopMachine` with guards `isTooClose` (`distance < 3`) and `isCompleted`.

- [ ] **Step 1: Failing tests** for both tables, including: `LOCK` blocked when `isTooClose`; `SLIP` computes nothing itself (effect `persistSession` only); `RESET` from `completed` returns to `idle` and clears the score flag; pulling schedules one interval event per `pullSpeed`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement both tables.**
- [ ] **Step 4: Run tests and type-check.**
- [ ] **Step 5: Commit** `feat(core): define RDS and Synoptophore state machines`.

---

### Task 9: Session runtime, clock port and pause semantics

**Files:**
- Create: `src/ports/clock.port.ts`, `src/core/session/session-runtime.ts`
- Create: `src/adapters/clock.browser.adapter.ts`
- Create: `src/__tests__/session-runtime.test.ts`

**Interfaces:**
- Produces: `ClockPort { now(): number; setTimeout(fn, ms): number; clearTimeout(id): void; requestFrame(fn): number; cancelFrame(id): void }`; `SessionRuntime<S, E>` with `state`, `dispatch(event)`, `pause()`, `resume()`, `dispose()`, `onEffect(handler)`; `EffectExecutor { execute(effect: Effect): void }`.

- [ ] **Step 1: Failing tests with a fake clock**

```ts
it('fires the scheduled event through the machine after 180ms', () => {
  runtime.dispatch('START');
  clock.advance(179); expect(runtime.state).toBe('cueing');
  clock.advance(1);   expect(runtime.state).toBe('exposing');
});
it('freezes scheduled events while paused and keeps the remaining delay', () => {
  runtime.dispatch('START'); clock.advance(100); runtime.pause();
  clock.advance(1000); expect(runtime.state).toBe('cueing');
  runtime.resume(); clock.advance(80); expect(runtime.state).toBe('exposing');
});
it('dispose cancels every pending callback', () => {
  runtime.dispatch('START'); runtime.dispose(); clock.advance(1000);
  expect(runtime.state).toBe('cueing');
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the runtime: one pending timer at a time, remaining time preserved across pause, `dispose` idempotent. Browser adapter wraps `setTimeout`/`requestAnimationFrame`.**
- [ ] **Step 4: Run tests and type-check; then a manual browser smoke: `npx vite` and confirm the console has no errors.**
- [ ] **Step 5: Commit** `feat(core): add cancellable session runtime with pause-safe timers`.

---

### Task 10: Ports and adapters for render, audio and repository

**Files:**
- Create: `src/ports/render.port.ts`, `src/ports/audio.port.ts`, `src/ports/repository.port.ts`
- Create: `src/adapters/canvas/gabor.adapter.ts`, `rds.adapter.ts`, `synop.adapter.ts`, `src/adapters/audio.adapter.ts`, `src/adapters/repository.adapter.ts`
- Create: `src/__tests__/adapters.test.ts`

**Interfaces:**
- Produces: `RenderPort { idle(mode): void; gabor(p: GaborFrame): void; rds(p: RdsFrame): void; synop(p: SynopFrame): void; fusionFrame(scale: number): void; fusionTest(): void }`; `AudioPort { play(cue: Cue): void; setMuted(m: boolean): void; setMono(m: boolean): void }`; `RepositoryPort { saveSession(record): void; getProfiles(); getSessions(kind) }`.

- [ ] **Step 1: Failing tests** for the audio adapter (muted suppresses calls) and repository adapter (delegates names), using `vi.fn()` doubles.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement thin adapters; they contain zero clinical logic and never read `Store`.**
- [ ] **Step 4: Run tests, type-check and a browser smoke of the legacy shell (nothing should change yet).**
- [ ] **Step 5: Commit** `feat(adapters): wrap canvas, audio and repository behind ports`.

---

### Task 11: HUD model, single source for button rules

**Files:**
- Create: `src/core/hud/hud-model.ts`, `src/core/hud/labels.ts`
- Create: `src/__tests__/hud-model.test.ts`

**Interfaces:**
- Produces: `buildHudModel(input): HudModel` exactly as in spec §5.7; `HudModel` with `primary/left/right/reset/pause/mute/settings/stats/info` each `{ labelKey, disabled, visible }` and `hintKey`.

- [ ] **Step 1: Failing truth-table tests**, one `it` per rule:
```ts
it('disables primary while the auto-advance timer is pending', () => {
  expect(buildHudModel({ ...base, mode: 'gabor', phase: 'advancing' }).primary.disabled).toBe(true);
});
it('shows Reset Session and enables it when the session is completed', () => {
  expect(buildHudModel({ ...base, session: { ...base.session, sessionCompleted: true } }).primary)
    .toMatchObject({ labelKey: 'btn.resetSession', disabled: false });
});
it('disables pause during exposing but keeps it enabled during awaiting', () => {
  expect(buildHudModel({ ...base, phase: 'exposing' }).pause.disabled).toBe(true);
  expect(buildHudModel({ ...base, phase: 'awaiting' }).pause.disabled).toBe(false);
});
it('hides direction buttons in Synoptophore and shows Reset instead', () => {
  const m = buildHudModel({ ...base, mode: 'synoptophore', phase: 'aligning' });
  expect([m.left.visible, m.right.visible, m.reset.visible]).toEqual([false, false, true]);
});
it('blocks every arena control while an overlay is open', () => {
  const m = buildHudModel({ ...base, overlayOpen: true });
  expect([m.primary.disabled, m.left.disabled, m.reset.disabled]).toEqual([true, true, true]);
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `buildHudModel` as a pure switch over mode+phase, with no i18n import and no Vue.**
- [ ] **Step 4: Run tests and type-check.**
- [ ] **Step 5: Commit** `feat(core): centralize HUD button rules in one model`.

---

### Task 12: Vue shell for Gabor behind `?shell=next`

**Files:**
- Create: `src/app/useSession.ts`, `src/app/usePause.ts`, `src/app/useHotkeys.ts`
- Create: `src/ui/components/{AppShell,TopBar,Arena,Curtain,FixationCross,ScoreBoard,ModeStatusBar,ControlsDock}.vue`
- Create: `src/ui/stores/ui.store.ts`
- Modify: `src/components/App.vue` (mount the shell when the flag is present), `index.html` (add `#shell-root`)
- Modify: `public/i18n/{en,ru}.json` (button keys)
- Create: `src/e2e/shell-gabor.spec.ts`

**Interfaces:**
- Consumes: `SessionRuntime`, `gaborMachine`, `buildHudModel`, ports, `SettingsRepository`.
- Produces: `<AppShell />` that renders `HudModel` and dispatches machine events; `useSession()` returning `{ snapshot, hud, dispatch }`; `usePause()` with `openOverlay()/closeOverlay()`.

- [ ] **Step 1: Add i18n keys to both files** (`btn.startFlash`, `btn.nextFlash`, `btn.reflash`, `btn.resetSession`, `btn.pause`, `btn.resume`), then run a new test `src/__tests__/i18n-parity.test.ts` comparing key sets. Expect FAIL until both files are edited.
- [ ] **Step 2: Write the failing e2e** `shell-gabor.spec.ts`: open `/?shell=next`, expect `Reset Session` only after completion path is mocked, click Start → canvas non-grey within 300 ms, answer left → score increments, auto-advance reaches a second trial, pause during `exposing` leaves the button disabled. Run `npx playwright test src/e2e/shell-gabor.spec.ts`; expect FAIL (no shell).
- [ ] **Step 3: Implement the shell components**; the canvas is a plain `<canvas ref>` passed to the render adapter; no component reads CSS classes to decide logic; all labels via `t(hud.primary.labelKey)`.
- [ ] **Step 4: Run e2e and type-check; compare screenshots with `docs/research/baseline/01-main.png` using the audit script.**
- [ ] **Step 5: Commit** `feat(ui): add reactive Vue shell for Gabor mode behind a flag`.

---

### Task 13: RDS and Synoptophore in the new shell

**Files:**
- Modify: `src/app/useSession.ts`, `src/ui/components/{Arena,ControlsDock,ScoreBoard,ModeStatusBar}.vue`
- Create: `src/e2e/shell-modes.spec.ts`

- [ ] **Step 1: Failing e2e** for: RDS start → stereogram visible → answer → disparity changes; Synoptophore start → targets visible (canvas not blank) → Lock Fusion with offset < 3 px is refused with the warning text → reset.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Wire `rdsMachine` and `synopMachine`, RDS drift loop and Synoptophore flicker loop as render-loop functions driven by `requestAnimationFrame` from the clock port.**
- [ ] **Step 4: Run e2e and type-check.**
- [ ] **Step 5: Commit** `feat(ui): support RDS and Synoptophore in the reactive shell`.

---

### Task 14: Settings modal and the Fusion Test overlay

**Files:**
- Create: `src/ui/components/modals/{ModalHost,SettingsModal,SettingsSection,FusionTestOverlay}.vue`
- Modify: `src/ui/stores/ui.store.ts`, `public/i18n/{en,ru}.json`
- Create: `src/e2e/settings.spec.ts`

- [ ] **Step 1: Failing e2e**: open settings → change language to Russian → labels change in modal and HUD; toggle anaglyph → reopen → value persists; select the Flicker preset → dependent toggles (anaglyph, crowding) update in the same frame; open L/R Alignment Test → arena visible, watermark hidden, modal translucent → close → modal restored.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the modal bound directly to `SettingsV2` (no copies); every field from the inventory in `docs/03-settings-schema.md`, including eye sides, start level, static, flicker, fusion lock and synop calibration.**
- [ ] **Step 4: Run e2e, type-check, and capture `docs/research/after/settings-*.png`.**
- [ ] **Step 5: Commit** `feat(ui): rebuild settings with all clinical fields and fusion test`.

---

### Task 15: Stats, Info, Alert and Confirm in Vue

**Files:**
- Create: `src/ui/components/modals/{StatsModal,InfoModal,AlertDialog,ConfirmDialog}.vue`
- Create: `src/core/dashboard/progress-series.ts`, `src/__tests__/progress-series.test.ts`
- Modify: `src/adapters/repository.adapter.ts`

- [ ] **Step 1: Failing test** for `toProgressSeries(sessions, kind)` (last 10, chronological, min/max padding identical to the current SVG code) and for `csvExportRows(profile)`.
- [ ] **Step 2: Failing e2e**: stats opens, tabs switch, CSV export triggers a download with the expected filename, profile add/delete still work, confirm dialog traps focus.
- [ ] **Step 3: Implement; reuse `serializeCSV`/`parseCSV` unchanged.**
- [ ] **Step 4: Run unit + e2e + type-check.**
- [ ] **Step 5: Commit** `feat(ui): port dashboard and dialogs to Vue`.

---

### Task 16: Cutover and deletion of the legacy shell

**Files:**
- Modify: `index.html`, `src/vue-app.ts`, `vite.config.ts` (if entry changes)
- Delete: `src/app.ts`, `src/store.ts`, `src/controller/*`, `src/ui/*` (legacy), `src/stores/{settings,hudStore,gaborStore,rdsStore}.ts`, `src/adapters/{GaborModeAdapter,SynopModeAdapter,RdsModeAdapter}.ts`, `src/components/{App.vue,SettingsModal.vue}`
- Modify: `styles.css` (remove `#settings-modal`, `.calibration-mode`, dead ids)

- [ ] **Step 1: Flip the default** (shell always on), run the full e2e suite and type-check. Expect PASS.
- [ ] **Step 2: Delete the legacy files**, run `npm run type-check` and `npm test`. Fix only broken imports, not behavior.
- [ ] **Step 3: Grep gates**: `getElementById` must appear only in `adapters/`; `Store.updateState` must return zero matches; `calibration-mode` must return zero matches in `styles.css`; `document.` must be absent from `src/core`.
- [ ] **Step 4: Run the full suite and capture screenshots to `docs/research/after/`.**
- [ ] **Step 5: Commit** `refactor: remove legacy DOM shell and unify on Vue`.

---

### Task 17: Animation polish and final acceptance

**Files:**
- Modify: `src/ui/components/{Curtain,ModalHost}.vue`, `styles.css`
- Create: `docs/research/acceptance-2026-12.md`

- [ ] **Step 1: Implement curtain and modal transitions** with the existing durations (curtain melt, modal fade 0.3 s) using Vue `<Transition>`; no timing changes to the stimulus.
- [ ] **Step 2: Run the full suite; compare every after-screenshot with baseline; record accepted differences in the acceptance document.**
- [ ] **Step 3: Manual checklist on desktop Chromium and a Pixel-class viewport: three modes, language switch, fusion test, pause guards, reset, settings persistence after reload.**
- [ ] **Step 4: Commit** `style(ui): restore curtain and modal transitions`.

---

## Self-Review

**Spec coverage:** ADR-0001 → Tasks 12–17; ADR-0002 → Tasks 6–8; ADR-0003 → Task 9; ADR-0004 → Tasks 2–3; ADR-0005 → Task 14 (inventory in `docs/03-settings-schema.md`); ADR-0006 → Tasks 0, 12–17; ADR-0007 → Task 12 Step 1 and Task 14. Non-goals respected: no engine edits, no clinical changes.

**Type consistency:** `SettingsV2` shape is defined once in Task 2 and referenced by name afterwards. `HudModel` is defined in Task 11 and consumed only by Task 12+. `Effect` variants are introduced in Task 6 and implemented in Task 9. `levelFromDisparity` is introduced in Task 5 and reused in Task 8.

**Review Focus mapping:** (1) Task 3 tests; (2) Task 6 blocked transitions + Task 9 single pending timer; (3) Task 11 pause rules + Task 12 e2e; (4) Task 12 i18n test + Task 14 e2e; (5) Task 10 adapter + Task 17 manual checklist.

**Deferred:** no settings export, no separate history storage, no reduced-motion handling — matches spec §9.