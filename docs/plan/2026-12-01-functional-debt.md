# Functional debt plan (01.12.2026)

> **For agentic workers:** execute task by task with a fresh implementer subagent and a
> separate review per task. Steps use `- [ ]`. One task = one local commit; the controller
> pushes and runs the Windows demos.
>
> **Status (12.12.2026):** tasks 1–5, 3b, 3c, 6a and 6b are shipped on `dev`; the functional
> debt wave is closed. The CSS cleanup (operation 2) is deferred to a separate branch behind a
> semantic gate (computed styles on the 16 states + pixel parity).

**Goal:** close the functional debt left after the Code Clean refactor without moving a single
pixel except where the user has explicitly approved a demo.

**Architecture:** behaviour fixes stay inside the existing seams — `session/mechanics.ts` owns
session state, `useHotkeys.ts` owns the key table, `AppShell.vue` owns the award dialog,
`ui/portal.ts` owns focus, `ui/calibration-fit.ts` owns the short-viewport fit. No new module
unless a task says so.

**Tech stack:** Vue 3 + TypeScript, Vitest, Playwright, byte-exact `audit:css` gate.

**Spec:** this file plus `docs/research/2026-11-29-rubric-main-vs-dev.md` §5, `docs/changelog.md`
«Отложено», and `.superpowers/sdd/2026-11-29-split-facade/HANDOFF.md`.

## Decisions (approved 01.12.2026)

- **D1 — WASD is mandatory.** In `synoptophore`/`aligning` the movement keys take precedence:
  arrows, `w/a/s/d` and `ц/ф/ы/в`, with `main`'s hold loop (immediate step, 250 ms delay,
  then 20 Hz, 2D).
- **D2 — the stats sheet moves from `s` to `c`.** `c`/`с` is free on both layouts and is the
  first letter of *Chart* and *Статистика*. The label becomes `[C]` in both locales.
- **D3 — Pomodoro ends with the `main` alert** (`titlePomodoro` + `sessionTimerCompleted`);
  shown live before the commit.
- **D4 — the portal keeps its one-shot 50 ms frame** but retries until the target is really
  focusable (max ~500 ms). Final pixels unchanged.
- **D5 — calibration fit:** measure the transition, not a container offset (the 3 px hypothesis
  was disproved); demo before commit.
- **D6 — the CSV format stays frozen, its time zone is interpreted correctly.** The export stays
  zone-less UTC (`toISOString`) with the same 19 headers; the import reads the app's canonical
  `YYYY-MM-DD HH:mm:ss` as UTC, and a value carrying `Z`/`±hh:mm` is parsed as-is. No time-zone
  column is added. Re-importing a pre-fix export can duplicate rows (its `sessionId` embeds the
  timestamp the old import shifted); new exports round-trip.

## Global constraints

- No visual change without a live demo on `http://localhost:5199/` and the user's verdict.
- Gates for every task: `npm run type-check`, `npm test`, `npm run audit:css` (51 825 bytes).
  Full `npx playwright test` for anything touching executable code.
- Parity harness after any UI/arena change: capture 16 states + diff, two explained `completed`
  rows allowed.
- No `<style>` in components, no `@layer`, CSS layers stay byte-identical (`audit:css`).
- Conventional Commits in English, one commit per task, no push (R3).
- `main` is not touched; PR #7 is merged only on a separate command.

## Review focus

- A held key must not survive blur, overlay, pause or a mode switch (no stuck movement).
- `s`/`ы` must never open the dashboard again; `c`/`с` must work on both layouts.
- Movement must not answer a Gabor/RDS trial outside `synoptophore`/`aligning`.
- The Pomodoro alert must not appear for `limit`/`mastered`, and the award alert must not
  appear for `timer`; the synoptophore still has no award.
- R40 fix must not clear a completed session or a paused flag by accident.
- Portal retries must not steal focus after the user already moved it inside the dialog.

---

### Task 1: clear stale phase refs on a mode switch (R40)

**Files:** modify `src/app/session/mechanics.ts` (`resetSessionState`), test
`src/__tests__/session-phase-reset.test.ts` (new) or extend `session-facade.test.ts`.

**Interfaces:** no new public names. `SessionSnapshot.phase` is the observable.

- [ ] **Step 1: Reproduce on the current tree.** In a test using the `boot()` pattern from
  `session-facade.test.ts` with fake timers: `session.primary()` (Gabor `exposing`) →
  `session.setMode('rds')` → `session.setMode('gabor')` → `session.snapshot.value.phase` is
  still `exposing`; `session.primary()` does nothing. Record the observed value in the report.
- [ ] **Step 2: Write the failing test** `it('starts clean after a mode round trip')`:
  after the round trip expect `phase === 'idle'`, then `primary()` and expect
  `phase !== 'idle'` (the new run actually started).
- [ ] **Step 3: Run it and confirm it fails** for the stale phase, not for a setup error.
- [ ] **Step 4: Fix** in `resetSessionState()`: set `gabor.phase.value = 'idle'`,
  `rds.phase.value = 'idle'`, `synop.phase.value = 'idle'` next to the counters. Do not touch
  `setMode` ordering; the new driver is created after the reset and starts at `idle` too.
- [ ] **Step 5: Re-run** the new test plus `npm test` and `npm run type-check`.
- [ ] **Step 6: Commit** `fix(session): clear stale phase refs when the mode changes`.

Acceptance: the round trip starts a live run; all existing 296+ tests stay green; no pixels.

---

### Task 2: hold WASD/arrows in the synoptophore and move the dashboard to C

**Files:** `src/app/useHotkeys.ts`, `src/ui/components/shell/AppShell.vue`,
`src/i18n/en.json`, `src/i18n/ru.json`, `src/__tests__/use-hotkeys.test.ts`,
`src/e2e/shell-hotkeys.spec.ts`, `src/e2e/shell-modes.spec.ts`,
`docs/design/2026-11-28-legacy-skin.md` (decision 15), `docs/04-ui-map.md`, `docs/changelog.md`.

**Interfaces:**
- `HotkeyActions` gains `canMoveTarget(): boolean` and `moveTarget(dx: number, dy: number): void`.
- `AppShell` wires `canMoveTarget` from `snapshot`: `mode === 'synoptophore' && phase === 'aligning'
  && !paused`; `moveTarget` is the existing facade method.
- `PANEL_KEYS` stats becomes `['c', 'с']`.

- [ ] **Step 1: Write the failing unit tests** in `use-hotkeys.test.ts`:
  hold table `['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','ц','ф','ы','в']`;
  with `canMoveTarget: () => true`, a keydown fires exactly one `moveTarget` immediately; after
  `vi.advanceTimersByTime(249)` no second call, after 250 + n×50 it keeps firing at 20 Hz;
  a 2D chord (`w` + `d`) yields `moveTarget(1,-1)`; keyup stops it; `window.blur` stops it;
  with `canMoveTarget: () => false` the same keys are inert (and `a`/`d`/arrows still call
  `answer` when the target cannot move). Add `["stats", ["c","с"]]` to the panel table and
  assert `press('s')` fires nothing.
- [ ] **Step 2: Run them, confirm red.**
- [ ] **Step 3: Implement the hold loop in `useHotkeys`:** `pressed` Set, one timeout + one
  interval, first step on keydown, 250 ms delay, 50 ms tick, `keyup`/`blur` clear, unmount
  clears. `event.repeat` must not start a second loop. Movement branch runs after the text and
  overlay guards and before `answer`.
- [ ] **Step 4: Remap the stats panel** to `c`/`с` and update both labels to `[C]`.
- [ ] **Step 5: Update the e2e** panel table (`KeyC`, vkey 67, `с`), the three `press('s')`
  calls, and add one hold test in `shell-modes.spec.ts`: `ArrowUp` held ~400 ms moves
  `#badge-prism-y`, release stops it; `s` while aligning does not open `#stats-modal`.
- [ ] **Step 6: Gates + live demo** of the new label and the hold (controller runs the demo).
- [ ] **Step 7: Commit** `feat(hotkeys): hold the movement keys and move stats to C`.

Acceptance: full WASD/arrows parity with `main`; `s` never opens the sheet; Gabor/RDS answering
is unchanged; no layout or pixel change beyond the label text.

---

### Task 3: announce the end of the Pomodoro timer

**Files:** `src/ui/components/shell/AppShell.vue`, `src/ui/award.ts` (new, pure),
`src/__tests__/award.test.ts` (new), `docs/changelog.md`.

**Interfaces:** `awardFor(reason: CompletionReason, mode: AppMode, settings: SettingsV2):
{ titleKey: string; textKey: string; limit?: number } | null`.

- [ ] **Step 1: Red test** the pure selector: `limit` → silver + module limit, `mastered` → gold,
  `timer` → `titlePomodoro` / `sessionTimerCompleted` with no limit, `null` → null, and
  `synoptophore` → null for `limit`/`mastered` (unchanged).
- [ ] **Step 2: Extract** the current watcher logic into `award.ts`; keep `AWARD_DELAY_MS` in
  `AppShell`.
- [ ] **Step 3: Live demo** with a 1-minute timer; wait for the alert; user verdict.
- [ ] **Step 4: Gates; commit** `fix(session): announce the end of the pomodoro timer`.

Acceptance: the alert appears once, the old gold chime still plays, `limit`/`mastered` texts are
unchanged, the synoptophore still has no award.

---

### Task 4: retry the portal focus hand-off

**Files:** `src/ui/portal.ts`, `src/e2e/portal.spec.ts` (or a focused spec),
`src/e2e/support/settings-sheet.ts` (comment only if needed).

**Interfaces:** no public change. `openDialog` keeps `root.focus()` immediately and the first
50 ms attempt.

- [ ] **Step 1: Red test** a dialog whose first control is `visibility: hidden` for 100 ms:
  after open, focus must land on that control by ~300 ms. Today it stays on the dialog root.
- [ ] **Step 2: Implement** a bounded retry (50 ms steps, ≤ 500 ms) that stops when
  `document.activeElement` is the target, inside the dialog, or moved by the user; clear the
  handle in `closeDialog`.
- [ ] **Step 3: Full e2e (warm + cold), type-check, unit, audit:css.**
- [ ] **Step 4: Commit** `fix(ui): retry the dialog focus hand-off`.

Acceptance: no focus theft after a user click inside; closing still returns focus to the
trigger; the 50 ms reference frame is preserved.

---

### Task 5: calibration fit on a short viewport

**Files:** `src/ui/calibration-fit.ts`, `src/__tests__/calibration-fit.test.ts`,
possibly `src/e2e/calibration-fit` measurement helper. Investigation first.

**Obsolete as written:** the 3 px container/topbar hypothesis did not survive measurement; the
first `resize` fit lands mid-transition. Steps 2–5 below are kept for the record — the shipped
fix waits for `transitionend` instead. See the shipped note and acceptance below.

- [ ] **Step 1: Measure live** at 1280×820 with the L/R test open: arena box, workspace box,
  sheet content box, computed `available`, actual gap, DPR, borders/padding of `#container` and
  `#workspace`. Write the numbers to the report.
- [ ] **Step 2: Explain** where the 0.6875 px comes from; propose the smallest fix.
- [ ] **Step 3: Red test** the geometry helper for the corrected value (no DOM guessing: the
  helper takes measured boxes).
- [ ] **Step 4: Demo** the 3 px shift; only after the verdict: implement, gates, parity.
- [ ] **Step 5: Commit** `fix(calibration): subtract the container offset from the fit`.

**Shipped (`cdc0d15`) differently:** the fit re-runs on `transitionend` for `#app-wrapper`'s
`max-height` instead of subtracting a measured offset. At 1280×820 the card is 360 px with a
16.3125 px gap (the old 369 px / 7.3125 px sample was taken mid-transition, not a 3 px offset);
1280×900 is unchanged.

Acceptance: gap 16 px (16.3125 measured) at 1280×820; the reference viewport (1280×900) is
untouched; parity 16/16.

---

### Task 6: close the CSV round-trip and the documentation

**Files:** `docs/changelog.md`, `docs/research/2026-11-29-rubric-main-vs-dev.md` §5,
`docs/04-ui-map.md`, `src/core/dashboard/session-csv.ts`, `src/__tests__/session-csv.test.ts`.

- [x] **Step 1: Fix the round-trip** (Task 6a, `526d284`): parse the app's zone-less export as
  UTC; keep the format, the 19 headers and the RU/EN aliases; the red test covers the UTC
  round-trip, a legacy row and explicit `Z`/`+03:00` values.
- [x] **Step 2:** Changelog «Исправлено»/«Отложено» and §5 of the rubric reflect the shipped
  wave (Task 6b).
- [x] **Step 3:** D6 rewritten: the format stays frozen, the interpretation is corrected.
- [x] **Step 4: Commit** `docs: record the functional debt wave` (Task 6b).

---

## Exit gate

`type-check` clean; unit green; e2e green warm and cold; `audit:css` 51 825 bytes; parity 16/16
(two explained `completed` rows); tree clean except `INITIAL_PROMPT.md`; `dev` pushed; PR #7
body updated; new rubric row for the functional items.
