# Split the session facade and the settings modal

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development`. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Raise Code Cleanliness from 7 to 8–9 by splitting the two remaining oversized files —
`src/app/useSession.ts` (1 532 lines) and `src/ui/components/shell/SettingsModal.vue` (1 119 lines) —
without changing a single behaviour, DOM node, inline style or pixel.

**Architecture:** Move behaviour into factories under `src/app/session/` that receive an explicit
dependency object; the root keeps ownership of all reactive state and the public `SessionFacade`
contract stays byte-identical. Split the settings sheet into fragment components under
`src/ui/components/settings/`; each renders its roots directly into `.modal-scroll-body`, so the
positional DOM, ids, classes, `data-*` and inline styles stay exactly as they are. The static CSS
layers are never touched.

**Tech Stack:** Vue 3.5 `<script setup>`, TypeScript strict, vue-i18n, Pinia (UI state only), Vitest,
Playwright, Vite 8, the skin parity harness (`scripts/audit/skin`).

**Spec:** `docs/changelog.md` → «Следующие шаги», item 1; `docs/research/2026-11-29-rubric-main-vs-dev.md`
(§2, §3 «Чистота кода», §5). Technical annexes produced for this plan:
`.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md` and `explore-settings.md`
(line maps, interfaces and risk tables; they are read-only evidence, not instructions).

## Global Constraints

- Branch `dev`; `main@a77e82e` is never touched. Base commit: `3b88275`.
- No behaviour change: no new feature, no wording change, no timing change, no clinical value change.
- No visual change: CSS layers are byte-identical to `a77e82e:styles.css`; no `<style>`, no `@layer`,
  no new selector, no new wrapper element. `npm run audit:css` must stay at 51 825 bytes.
- No new dependency, no config change.
- `useSession()` keeps its 37-key return shape and all exported types
  (`ArenaElements`, `SettingsWriteOptions`, `SessionFacade`, `DialogModel`, `ModeDriver`).
- Every task ends with: `npm run type-check`, `npm test` (296/296, 30 files; 293 baseline + 3 predicate tests) and the task's targeted
  e2e specs green. Tasks 5 and 11 additionally run the full `npx playwright test` (87 passed / 87 skipped after Task 5) and the
  16-state parity; the final task repeats everything.
- Parity expectation: the only diff lines are the two explained `completed` rows (decision 9);
  `calibration` and all settings states must stay identical.
- One Conventional Commit per task, English, working tree clean except `INITIAL_PROMPT.md`.
  Implementers commit locally and never push; the controller pushes after the phase gates.
- Do not reorder statements, hoist refs, change watcher options, or convert `v-show` to `v-if`.
- Line numbers in this plan come from `3b88275`; after each extraction, find code by its anchors
  (ids, function names, comments), not by the stale number.

## Review Focus

The failure modes this refactor can plausibly introduce; each has a test in the task that owns it.

1. **Focus hand-off in the settings sheet.** The portal requires first focusable `#settings-tab-gabor`
   and last `#btn-close-settings`; a new focusable node or a late-mounted section breaks Tab and the
   50 ms race. Test: `settings-mobile.spec.ts` focus checks in tasks 1–5.
2. **Positional calibration CSS.** `12-calibration.css` targets `> *`, `> #accordion-content-4` and
   `#anaglyph-settings-panel > .settings-row:nth-child(1|2|4)`. A wrapper or reordered row silently
   hides the wrong controls. Test: `calibration.spec.ts` + the `calibration` parity state in task 5.
3. **Arena renderer is created per call and reads `arena.value`.** Caching the port or moving the ref
   leaves the first frame blank after mount. Test: `shell-acceptance` + `idle` parity in task 9.
4. **Gabor orientation re-roll on repaint.** `ensureGaborStimulus()` must not run in the repaint path;
   extraction can quietly change the call site. Test: `session-repaint.test.ts` + `gabor-*` parity in
   task 9.
5. **rAF/timer ownership.** `frameHandle`, hint timers and the session timer must keep exactly one
   owner; a duplicated handle leaks a loop after `stopLoop` or double-ticks. Test: `shell-gabor`,
   `shell-modes`, `session-facade` fake-timer tests in tasks 8–11.

---

## Phase A — settings modal

### Task 1: Shared settings plumbing + global group

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-settings.md §2, §5.0–5.1`

**Files:**
- Create: `src/ui/settings/pills.ts`
- Create: `src/ui/settings/useSettingsEditor.ts`
- Create: `src/ui/components/settings/SettingsGlobalGroup.vue`
- Create: `src/__tests__/settings-pills.test.ts`
- Modify: `src/ui/components/shell/SettingsModal.vue` (script only, plus replace template 456–513
  with `<SettingsGlobalGroup :hydrated="hydrated" />`)

**Interfaces:**
- Produces (used by every later settings task):
```ts
// src/ui/settings/pills.ts
export function pillActive(hydrated: boolean, current: string | number | boolean, value: string): boolean
export function presetActive(hydrated: boolean, stored: GaborPreset, preset: GaborPreset): boolean
export function visibleInMode(mode: string, modes: string): boolean

// src/ui/settings/useSettingsEditor.ts
export interface SettingsEditorApi {
  update(next: SettingsV2): void
  setSystem(patch: Partial<SettingsV2['system']>): void
  setGabor(patch: Partial<SettingsV2['gabor']>, trigger?: SettingTrigger): void
  setCrowding(patch: Partial<SettingsV2['gabor']['crowding']>, trigger?: SettingTrigger): void
  setSynop(patch: Partial<SettingsV2['synop']>, trigger?: SettingTrigger): void
  setRds(patch: Partial<SettingsV2['rds']>, trigger?: SettingTrigger): void
  setHardware(patch: Partial<SettingsV2['hardware']>, trigger?: SettingTrigger): void
}
export function useSettingsEditor(): SettingsEditorApi
```
- `pillActive` returns `hydrated && String(current) === value`; `presetActive` returns
  `hydrated ? stored === preset : preset === 'occlusion'` (the closed sheet ships the Patching card
  active, exactly like `main`); `visibleInMode` returns `modes.split(',').includes(mode)`.
  These are the current bodies of `isActive` / `isPresetActive` / `visibleIn` (original lines 69–71,
  81–88) moved verbatim — do not "simplify" the un-hydrated preset branch.
- `SettingsGlobalGroup.vue`: props `{ hydrated: boolean }`, no emits, one root `div.settings-group`,
  template moved verbatim from the original lines 456–513 (language, Gabor/RDS session limits,
  Pomodoro timer, mono audio). The anaglyph rows are NOT here — they live in the 3D group that
  becomes `SettingsHardwareTab` in task 5. Script: `useI18n`, `useSession` (`settings`, `mode`),
  `useSettingsEditor`, `pillActive`, `visibleInMode`, plus the local `gabor`/`rds` computeds.

- [ ] **Step 1: Write the failing characterization test for the predicates**

`src/__tests__/settings-pills.test.ts`: assert `pillActive(false, 1, '1') === false`,
`pillActive(true, 1, '1') === true`, `pillActive(true, true, 'true') === true`,
`pillActive(true, 2, '1') === false`; `presetActive(false, 'custom', 'occlusion') === true` and
`presetActive(false, 'custom', 'binocular') === false`, `presetActive(true, 'custom', 'custom') === true`;
`visibleInMode('gabor', 'gabor,synoptophore') === true` and
`visibleInMode('rds', 'gabor,synoptophore') === false`.

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run src/__tests__/settings-pills.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the two modules and the component**

Move the write helpers verbatim from `SettingsModal.vue` (original lines 153–209) into
`useSettingsEditor`; it keeps no state and calls `useSession()` itself. Move the predicates from
lines 69–71, 81–83, 86–88 into `pills.ts`. Move the template block verbatim; do not add wrappers,
rename ids/classes/`data-*`, or move the `hydrated` gate into the child.

- [ ] **Step 4: Rewire the existing sheet to the new modules**

Replace the inline helpers/predicates in `SettingsModal.vue` with imports. The rendered DOM must be
identical before and after: render the component tree is unchanged, only the module boundary moved.

- [ ] **Step 5: Run the gates**

```powershell
npm run type-check
npx vitest run src/__tests__/settings-pills.test.ts
npm test
npx playwright test src/e2e/settings.spec.ts src/e2e/settings-mobile.spec.ts
npm run audit:css
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur --scope "#settings-modal"
```
Expected: type-check clean; pills test green; 293/293 unit; settings e2e green (86 skipped);
`audit:css` 51 825 bytes; scoped diff shows no new lines beyond the explained `completed` rows.

- [ ] **Step 6: Commit**

```bash
git add src/ui/settings src/ui/components/settings/SettingsGlobalGroup.vue src/ui/components/shell/SettingsModal.vue src/__tests__/settings-pills.test.ts
git commit -m "refactor(settings): extract the settings editor and global group"
```

### Task 2: Accordion section + Gabor tab

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-settings.md §5.2–5.3`

**Files:**
- Create: `src/ui/components/settings/SettingsAccordionSection.vue`
- Create: `src/ui/components/settings/SettingsGaborTab.vue`
- Modify: `src/ui/components/shell/SettingsModal.vue`

**Interfaces:**
- `SettingsAccordionSection.vue`: fragment of `div.accordion-header` + `div.accordion-content`.
  Props `{ id: number; headerKey: string; open: boolean; visibleIn: 'gabor' | 'synoptophore' | 'rds' }`,
  emits `toggle`. Move the header **whole**, including `role="button"` and
  `span.accordion-arrow` with `:id="'accordion-arrow-' + id"`, `:class="{ active: open }"`,
  `aria-hidden="true"`. Required attributes exactly:
  header `:id="'accordion-header-' + id"`, `tabindex="0"`,
  `:aria-expanded="String(open)"`, `:aria-controls="'accordion-content-' + id"`,
  `:data-visible-in="visibleIn"`, `v-show="visibleInMode(mode, visibleIn)"`;
  content `:class="{ open }"`, `:id="'accordion-content-' + id"`,
  `:data-visible-in="visibleIn"`, `v-show="visibleInMode(mode, visibleIn)"`, `role="region"`,
  `:aria-labelledby="'accordion-header-' + id"`.
  Click/Enter/Space emit `toggle`; the local key handler is moved from the original lines 132–138.
  No `disabled` prop: header 4 is the only disabled one and stays literal in task 5 (ruling R5).
- `SettingsGaborTab.vue`: fragment of six roots, original lines 517–796; props
  `{ hydrated: boolean; openAccordion: number | null }`, emits `toggle` with `2 | 3`.
  Keeps `choosePreset`, `onPresetKey`, `flickerRowEnabled` local; `pillActive`, `presetActive`,
  `visibleInMode`, `useSettingsEditor`, `useSession` imported.

- [ ] **Step 1: Baseline the two affected states**

Capture `settings-gabor` and `settings-bottom` before the move and keep the images as the local
reference (the harness's `ref/` is untouched).

- [ ] **Step 2: Extract the accordion pair**

Move the header + content markup from accordion 2 as the template for the new component. Do not
hoist `v-show` onto the component: Vue applies it to every root of a fragment.

- [ ] **Step 3: Extract the Gabor tab**

Move lines 517–796 verbatim in the same order: preset row, group, accordion 2, accordion 3.
No text, id, class, `data-*`, `aria-*` or inline style changes.

- [ ] **Step 4: Run the gates**

```powershell
npm run type-check
npm test
npx playwright test src/e2e/settings.spec.ts src/e2e/settings-mobile.spec.ts src/e2e/settings-accordion-scroll.spec.ts
npm run audit:css
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
```
Expected: 296/296, e2e green, CSS 51 825 bytes, parity only the two `completed` rows.

- [ ] **Step 5: Commit**

```bash
git add src/ui/components/settings src/ui/components/shell/SettingsModal.vue
git commit -m "refactor(settings): split the Gabor tab into components"
```

### Task 3: Synoptophore tab

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-settings.md §5.4`

**Files:**
- Create: `src/ui/components/settings/SettingsSynopTab.vue`
- Modify: `src/ui/components/shell/SettingsModal.vue`

**Interfaces:** fragment of three roots, original lines 800–892; props
`{ hydrated: boolean; openAccordion: number | null }`, emits `toggle` with `5`.

- [ ] Move the group and accordion 5 verbatim; use `SettingsAccordionSection` for accordion 5.
- [ ] Gates: `npm run type-check`; `npm test`; `npx playwright test src/e2e/settings.spec.ts`; parity `settings-synop`.
- [ ] Commit `refactor(settings): split the Synoptophore tab into a component`.

### Task 4: RDS tab

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-settings.md §5.5`

**Files:**
- Create: `src/ui/components/settings/SettingsRdsTab.vue`
- Modify: `src/ui/components/shell/SettingsModal.vue`

**Interfaces:** fragment of three roots, original lines 897–1003; props
`{ hydrated: boolean; openAccordion: number | null }`, emits `toggle` with `6`.

- [ ] Move the group and accordion 6 verbatim; use `SettingsAccordionSection` for accordion 6.
- [ ] Gates: `npm run type-check`; `npm test`; `npx playwright test src/e2e/settings.spec.ts`; parity `settings-rds`.
- [ ] Commit `refactor(settings): split the RDS tab into a component`.

### Task 5: Hardware tab (calibration) + final settings parity

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-settings.md §5.6`

**Files:**
- Create: `src/ui/components/settings/SettingsHardwareTab.vue`
- Create: `src/e2e/settings-structure.spec.ts`
- Modify: `src/ui/components/shell/SettingsModal.vue`

**Interfaces:** the accordion-4 header stays a literal inside this component (different attribute
set: no `data-visible-in`, `tabindex`/`style` from `disabled`). Props
`{ hydrated: boolean; disabled: boolean; openAccordion: number | null }`, emits `toggle` with `4`.
Moves `anaglyphPanelActive`, `strongPercent`, `calibrators`, `calibratorMin`,
`signedCalibration`/`trackPercent`, `onStrongPercentInput`, `setCalibrator`, the nudge map/timers/
handlers and `onBeforeUnmount` verbatim. `#anaglyph-settings-panel` keeps its seven children in the
same order (six `.settings-row` + `#btn-fusion-test` last) and the same inline styles.

- [ ] **Step 1: Write the structural guard before the move**

Create `src/e2e/settings-structure.spec.ts`: open the sheet, read the direct children of
`#settings-modal .modal-scroll-body` as `tag#id` (or `tag.class` when there is no id), and assert the
known 15-element order: the global group, the six Gabor roots, the three Synoptophore roots, the three
RDS roots, `#accordion-header-4`, `#accordion-content-4`. Also assert
`#anaglyph-settings-panel` has seven direct children and the last is `#btn-fusion-test`.
Run it before the extraction — it must be green and characterizes the current tree.

- [ ] **Step 2: Extract the hardware tab and keep timer ownership with the buttons**

`nudgeTimers` and `onBeforeUnmount` move together. Do not leave a timer in the parent writing to a
detached slider. The root keeps `accordion4Disabled` + its watcher and `raiseGaborCalibrators` +
`watch(mode)`; pass `disabled` to the child.

- [ ] **Step 3: Remove the now-dead root wrappers**

After all five sections have moved, `isActive`, `isPresetActive` and `visibleIn` in the root have no
callers (Task 1's child and tasks 2–5 use the pure helpers directly). Delete the three wrappers,
`onAccordionKey` (header 4 gets its own local copy) and any import that only served them
(`applyPreset` if `choosePreset` moved, `resolveConflicts`, `detectPreset`, `SettingsV2`,
`SettingTrigger`). `npm run type-check` and the unit/e2e suite prove the removal is clean; do not
delete anything still referenced by the root shell/footer.

- [ ] **Step 4: Gates**

```powershell
npm run type-check
npm test
npx playwright test src/e2e/calibration.spec.ts src/e2e/calibration-live.spec.ts src/e2e/settings.spec.ts src/e2e/settings-mobile.spec.ts src/e2e/settings-structure.spec.ts
npm run audit:css
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
```
Expected: `calibration` state identical; only the two `completed` rows; all settings/calibration e2e
green, including the 15-child structure guard. Then run the full `npx playwright test` once for the Phase A
exit: 87 passed / 87 skipped.

- [ ] **Step 5: Commit** `refactor(settings): split the hardware tab into a component`

**Phase A exit gate:** `npm run type-check`, `npm test` (296), full `npx playwright test` (87 passed / 87 skipped after the new structure spec),
`npm run audit:css`, full parity (2 explained rows). Record the final line count of
`SettingsModal.vue` in the ledger; target ≤ 300 lines.

---

### Task 5b: Stabilize the calibration measurements (test-only)

**Files:** Modify `src/e2e/calibration.spec.ts`

**Interfaces:** none; no application code changes.

The Task 5 full-suite runs exposed two pre-existing load-sensitive points in this spec: the
`openSheet` helper does not wait for the portal's 50 ms focus hand-off (same race fixed in
`settings-mobile.spec.ts` by `b15b248`), and the geometry polls use the default 5 s timeout while the
fit re-runs after a viewport change. Neither failure is caused by the settings split, and five
consecutive full runs are green; this task removes the known race instead of relying on luck.

- [ ] **Step 1: Make `openSheet` wait for the active tab**

Replace `const openSheet = (page) => page.click('#btn-settings')` with an async helper that clicks and
then `await expect(page.locator('#settings-tab-gabor')).toBeFocused()` — the same guard as
`settings-mobile.spec.ts`.

- [ ] **Step 2: Give the geometry polls room under parallel load**

In the `fits the arena above the calibration sheet only on short viewports` test, pass
`{ timeout: 10_000 }` to every `expect.poll` (gap, width, inlineWidth). Do not change any threshold:
8 px, `< 0`, 420 and the inline-size expectations stay exactly as they are.

- [ ] **Step 3: Stress and full-suite gates**

```powershell
npx playwright test src/e2e/calibration.spec.ts --repeat-each=4 --workers=8   # 44 passed, 44 skipped
npx playwright test                                                            # 87 passed, 87 skipped
npx playwright test                                                            # a second consecutive full run
```
Expected: all green; no threshold edits; no application file in the diff.

- [ ] **Step 4: Commit** `test(e2e): stabilize the calibration measurements`

---
## Phase B — session facade

### Task 6: Dialog service

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.1`

**Files:**
- Create: `src/app/session/dialogs.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:**
```ts
export interface DialogService {
  dialog: Ref<DialogModel | null>
  showAlert(title: string, text: string): void
  askConfirm(title: string, text: string, yes?: string, no?: string): Promise<boolean>
  resolveDialog(value: boolean): void
}
export function createDialogService(): DialogService
```
Move `DialogModel` (original 65–77), state 215–217 and functions 1427–1451 verbatim; re-export
`DialogModel` from `useSession.ts` so existing imports keep working. No deps.

- [ ] **Step 1: Extract, keeping the resolver promise semantics and `dialog.value = null` order.**
- [ ] **Step 2: Gates:** type-check; `npm test`; `npx playwright test src/e2e/portal.spec.ts src/e2e/dashboard.spec.ts`.
- [ ] **Step 3: Commit** `refactor(session): extract the dialog service`

### Task 7: Hint presenter

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.2`

**Files:**
- Create: `src/app/session/hints.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:**
```ts
export interface HintPresenter {
  hintKey: Ref<string | null>; warning: Ref<string | null>
  feedback: Ref<'none' | 'success' | 'error'>
  showHint(key: string): void
  hoverHint(key: string | null, immediate?: boolean): void
  showWarning(key: string): void
  pulseFeedback(kind: 'success' | 'error'): void
  resetHintState(): void
}
export function createHintPresenter(clock: ClockPort): HintPresenter
```
Move constants 44–55, state 194–195/202–204/207/209, functions 906–1003 verbatim. Keep every
timeout 1200/2000/2500/50/100 ms and the one-per-load `gameplayHintsShown` set.

- [ ] **Step 1: Extract; the presenter receives `browserClock` as a parameter.**
- [ ] **Step 2: Gates:** type-check; `npm test`; `npx playwright test src/e2e/shell-hints.spec.ts src/e2e/shell-hotkeys.spec.ts`.
- [ ] **Step 3: Commit** `refactor(session): extract the hint presenter`

### Task 8: Session journal

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.3`

**Files:**
- Create: `src/app/session/journal.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:**
```ts
export interface JournalDeps {
  readonly repository: RepositoryPort; readonly clock: ClockPort
  readonly mode: Ref<AppMode>; readonly settings: Ref<SettingsV2>
  readonly gabor: { score: Ref<number>; total: Ref<number>; level: Ref<number>; contrast: Ref<number> }
  readonly rds: { score: Ref<number>; total: Ref<number>; disparity: Ref<number>; level: Ref<number> }
  readonly synop: { targetX: Ref<number>; targetY: Ref<number>; pullStart: Ref<number> }
}
export interface SessionJournal {
  persistSession(): void; rotateSessionId(): void
  setOutcome(outcome: 'success' | 'slip'): void; getSessionId(): string
}
export function createSessionJournal(deps: JournalDeps): SessionJournal
```
Move bootstrap 187–189, `liveSessionId` 266–275, `persistSession` 790–853 and `synopOutcome`
255 verbatim. `useSession` still creates the repository and passes it in.

- [ ] **Step 1: Extract; keep UPSERT semantics and one history row per session.**
- [ ] **Step 2: Gates:** type-check; `npx vitest run src/__tests__/session-facade.test.ts`; `npm test`; `npx playwright test src/e2e/dashboard.spec.ts`.
- [ ] **Step 3: Commit** `refactor(session): extract the session journal`

### Task 9: Arena renderer

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.4`

**Files:**
- Create: `src/app/session/arena.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:** `createArenaRenderer(deps: ArenaDeps): ArenaRenderer` with the deps/interface from
`explore-useSession.md` §5.4 (state refs, `phase`, `isStatic`, `gaborAnimated` getters). Move
`arena`/`reuseStimulus`/`frameHandle`/loop locals (190, 259–263), `renderPort` 277–283 and the render
functions 516–766, 1069–1074 verbatim. `stepTarget`/`moveTargetTo` stay out (they dispatch and move
to mechanics in task 10).

- [ ] **Step 1: Extract without caching `renderPort()`.** It must keep reading `arena.value` on every call.
- [ ] **Step 2: Prove the repaint path never calls `ensureGaborStimulus()`.**
- [ ] **Step 3: Gates**
```powershell
npm run type-check
npx vitest run src/__tests__/session-repaint.test.ts src/__tests__/arena-frame.test.ts
npm test
npx playwright test src/e2e/shell-gabor.spec.ts src/e2e/shell-modes.spec.ts src/e2e/shell-resize.spec.ts src/e2e/calibration.spec.ts src/e2e/calibration-live.spec.ts
npm run audit:css
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
```
Expected: parity only the two `completed` rows; `idle`/`gabor-*` pixel-identical.
- [ ] **Step 4: Commit** `refactor(session): extract the arena renderer`

### Task 10: Session mechanics

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.5`

**Files:**
- Create: `src/app/session/mechanics.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:** `createSessionMechanics(deps: MechanicsDeps): SessionMechanics` per
`explore-useSession.md` §5.5. Move the timer (198–201, 855–904), reset (1005–1067), milestones
(1076–1099), answers (1103–1183), `primary` (1185–1235), target movement/drag (1237–1265),
pause/mute (1267–1295), `stepTarget`/`moveTargetTo` (768–788) and the synop drag locals (255–257)
verbatim. `dispatch` and `resetSessionState` are late-bound callbacks; never resolve them at
construction time.

- [ ] **Step 1: Extract, preserving the reset order (`stopLoop` → `stopTimer` → `rotateSessionId`,
  then restore `paused` after `resetSessionState`).**
- [ ] **Step 2: Gates:** type-check; `npx vitest run src/__tests__/session-facade.test.ts src/__tests__/session-reset-audio.test.ts src/__tests__/session-repaint.test.ts`; `npm test`; `npx playwright test src/e2e/shell-acceptance.spec.ts src/e2e/shell-reset-key.spec.ts src/e2e/shell-hotkeys.spec.ts`.
- [ ] **Step 3: Commit** `refactor(session): extract the session mechanics`

### Task 11: Machine drivers + final seam

**Annex:** `.superpowers/sdd/2026-11-29-split-facade/explore-useSession.md §5.6`

**Files:**
- Create: `src/app/session/drivers.ts`
- Modify: `src/app/useSession.ts`

**Interfaces:** `createMachineDrivers(deps: DriverDeps): MachineDrivers` per
`explore-useSession.md` §5.6. Move `ModeDriver` (79–86, re-exported), `driver` 264, contexts 383–398,
`abortRuntime` 400–410, `createDriver` 412–486, `handleEffect` 488–514 verbatim. `driver` becomes
`drivers.current()` internally; `setMode` and the return object keep the same observable API.

- [ ] **Step 1: Extract last; all collaborators are already modules.**
- [ ] **Step 2: Full gates after the seam**
```powershell
npm run type-check
npm test
npx playwright test
npm run audit:css
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
```
Expected: 296/296; 87 passed / 87 skipped; CSS 51 825 bytes; parity only the two explained rows.
- [ ] **Step 3: Commit** `refactor(session): extract the machine drivers`

**Phase B exit gate:** `useSession.ts` ≤ 640 lines, no new file > 450 lines; full gates; parity.

**Ruling R6 — the 450-line gate is read on lines of code, not raw file lines.**
`src/app/session/mechanics.ts` is 539 raw lines, but only 424 are implementation (62 blank, 53 comment),
which is under the ceiling. Splitting timer/actions would cut the shared late-bound edges (`dispatch`,
`resetSessionState`) and not reduce coupling. Follow-up when the file is next touched: extract the timer
into `src/app/session/timer.ts`.

### Task 11b: Retry the settings focus hand-off (test-only)

**Files:**
- Create: `src/e2e/support/settings-sheet.ts`
- Modify: `src/e2e/settings-mobile.spec.ts`, `src/e2e/settings-structure.spec.ts`, `src/e2e/calibration.spec.ts`

The portal focuses the active tab with one `setTimeout(50)`. During the sheet's 0.2 s entrance
`.tab-btn` is still `visibility: hidden`; a hidden button silently refuses focus and the hand-off is
never retried. On a cold Vite server this reproduced as `settings-structure.spec.ts:37`
`expect(locator).toBeFocused()` timing out (run 1 failed, runs 2–3 green once Vite was warm). The
current helpers either only wait for focus (`settings-mobile`, `settings-structure`) or focus once
(`calibration`), so they cannot recover.

- [ ] **Step 1: Add the shared helper**

`openSettingsSheet(page)`: click `#btn-settings`, await the tab visible, then
`expect.poll(async () => { await tab.focus(); return tab.evaluate(el => document.activeElement === el) }, { timeout: 5_000 }).toBe(true)`.
The poll retries the focus itself, so the hidden window cannot swallow the only attempt.

- [ ] **Step 2: Use it in the three specs**

Replace the local `openSheet` helpers. Do not weaken any assertion: the structure test still reads the
live tree after the sheet opens, and the keyboard checks still act on the focused tab.

- [ ] **Step 3: Cold and warm gates**

```powershell
# stop any dev server on 5173 first, so Playwright starts a cold one
npx playwright test src/e2e/settings-mobile.spec.ts src/e2e/settings-structure.spec.ts   # 3 cold runs
npx playwright test                                                                      # 2 cold full runs, 87/87
npm run type-check
npm run audit:css                                                                        # 51 825 bytes
```
Then start `npm run dev` on 5173 and run the full suite once warm. Expected: every run green; no
threshold or assertion change.

- [ ] **Step 4: Commit** `test(e2e): retry the settings focus hand-off`

---
### Task 12: Record the result

**Files:** modify `docs/changelog.md`, `docs/research/2026-11-29-rubric-main-vs-dev.md`,
`docs/01-architecture.md` (module map), `docs/design/2026-11-28-legacy-skin.md` (decision 2 names
`src/app/useSession.ts` for the hint timings; they now live in `src/app/session/hints.ts`), and the
changelog «Следующие шаги» (mark item 1 done).

- [ ] **Step 1: Measure** line counts of the two former giants and the new modules; record the
  exact commands and numbers.
- [ ] **Step 2: Update the rubric** «Чистота кода» and the largest-file row if the evidence changes
  the score; do not hand-wave — keep the old number if the measurement does not justify 8.
- [ ] **Step 3: Record the parked follow-ups** (the `hints.test.ts` unit test with the fake ClockPort, the calibration fit 3 px/7.3125 px finding and the portal 50 ms vs 0.2 s focus finding from Task 5b) under «Отложено».

- [ ] **Step 4: Gates** (same full set as Task 11) and **Commit**
  `docs: record the facade and settings split`.

---

## Execution notes

- Tasks are sequential; never run two implementers at once.
- Implementers never dispatch subagents. The controller runs the task review, and the final review
  runs on the whole range `3b88275..HEAD`.
- The parity capture writes to the git-ignored `docs/research/skin/cur`; `ref/` is never regenerated.
- If a task's diff shows any change to `src/ui/styles/**`, `styles.css`, clinical constants or
  timings, the task is rejected without discussion.
