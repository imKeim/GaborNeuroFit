# CSS cleanup — operation 2 (12.12.2026)

> **For agentic workers:** execute task by task with a fresh implementer subagent and a
> separate review per task. Steps use `- [ ]`. One task = one local commit (docs may add a
> commit of their own); the controller pushes and runs the Windows demos.
>
> **Status (12.12.2026):** PR 1 (semantic gate → dead rules → tokens) is being built on
> `refactor/css-gate` off `6d893d7`, target `dev`. PR 2 (`!important` → `z-index`) follows
> after PR 1 merges. PR #7 (`dev → main`) stays open; merge only on command.

**Goal:** pay down the CSS debt left by the mechanical slice of `main@a77e82e:styles.css`
without moving a pixel, and replace the byte-exact `audit:css` gate with a semantic one that
proves the look is unchanged while the source is allowed to change.

**Starting debt (measured 12.12.2026 on `6d893d7`):** 72 `!important`, 251 rules,
62 hex declarations (19 unique), 106 `rgba()` (68 unique), 13 `z-index`.

**Architecture:** `styles.css` at the repo root keeps the `main` header plus 14 `@import`s in
order; the rules live in `src/ui/styles/01-tokens.css` … `14-tabs.css`. The 14 modules stay as
modules — operation 2 edits their contents but never re-cuts or reorders them. The look is
frozen by `scripts/audit/skin/`: 16 deterministic states (`states.mjs`), screenshots + DOM
(`capture.mjs`), pixel/DOM diff (`diff.mjs`). Operation 2 adds a computed-style layer to the
same harness.

**Spec:** this file, `docs/changelog.md` «Следующие шаги», `docs/research/2026-11-29-rubric-main-vs-dev.md`
§5, `docs/design/2026-11-28-legacy-skin.md` decisions 14–17.

## Global constraints

- **No visual change to the 16 reference states.** Pixel parity 16/16 (only the two explained
  `completed` rows of decision 9) and computed styles exactly equal to the operation-2 baseline.
  Any visible change needs a live demo and the owner's verdict before the commit.
- **Shape:** `styles.css` keeps the `main` header and the 14 `@import`s in order; no `<style>`
  block in components; no `@layer`.
- **Gates after every CSS batch:** type-check, `npm test`, full Playwright e2e, the new
  computed-style diff, pixel parity. The byte-exact `audit:css` stays runnable as a reference,
  but it is no longer a merge gate once Task 1 lands (cleaning CSS must break byte equality).
- **Commits:** Conventional Commits in English, one per logical step; working tree clean except
  `INITIAL_PROMPT.md`. No pushes from implementers; the controller pushes.
- **Windows/PowerShell, no bash.** Dev server `npx vite --host --port 5199`, open
  `http://127.0.0.1:5199/` (`localhost` may resolve to `::1`).
- **Scope:** CSS + harness + docs only. Do not touch behaviour, i18n, renderer, or `main`.

## Decisions (approved 12.12.2026)

- **D1 — branch and target.** `refactor/css-gate` off `6d893d7`, PR into `dev` (stacked under
  PR #7). PR 2 branches from the updated `dev` after PR 1 merges.
- **D2 — two PRs.** PR 1: gate + dead rules + tokens. PR 2: `!important` + `z-index`. Review
  load and rollback stay manageable; each PR is visually a no-op.
- **D3 — baseline on the branch point.** The computed-style baseline is captured on `6d893d7`
  and committed under `docs/research/skin/css-ref/`. Later PRs diff against the same baseline.
- **D4 — compare resolved values, not custom-property names.** Token renames and `var()`
  rewrites are invisible when the resolved value matches; this is what makes tokenization
  verifiable. Custom property declarations themselves are not part of the snapshot.
- **D5 — node identity is the positional path** used by `diff.mjs` (`tag#id[n]`), plus
  `::before`/`::after` for a fixed property subset. No new selector language.
- **D6 — dead-rule candidates come from a selector-vs-DOM scan** over all 16 snapshots;
  `:hover`/`:focus`/`:active`/`:disabled` and `@media` rules are listed separately for manual
  review. Nothing is deleted without a reviewed list, and every removal is covered by the
  semantic gate plus e2e.
- **D7 — dead rules before tokens.** Removing a rule first means tokenization never spends
  effort on dead declarations.

## PR 1 — semantic gate, dead rules, tokens

### Task 1 — computed-style gate

- [ ] Extend the parity harness so one capture pass emits a compact `styles.json` per state in
  addition to the screenshot and DOM snapshot. Reuse the existing state recipes and
  determinism (fake clock, seeded storage, reduced motion, DPR 1); do not duplicate the state
  driver. Compare resolved computed values for a fixed property list (colors, backgrounds,
  borders, typography, box metrics, display/position, opacity, shadows, filters, transforms,
  `z-index`, `overflow`, `visibility`) plus `::before`/`::after` for content/colors/typography.
- [ ] Add `scripts/audit/skin/styles-diff.mjs`: exact comparison, one line per difference as
  `state / path / property / expected / actual`, exit 1 on any difference, `--only` to scope a
  state.
- [ ] Capture the baseline on the untouched branch point and commit it under
  `docs/research/skin/css-ref/` with a short README (how to run, what is compared, why custom
  properties are excluded).
- [ ] Prove sensitivity without editing the repo: inject one runtime style change in the
  capture (or a throwaway override file) so the diff fails, then remove it and show the diff
  green. Record both runs in the report.
- [ ] npm scripts `audit:styles:capture` / `audit:styles:diff`; document that a warm
  `127.0.0.1:5199` server is required, like the existing captures.
- [ ] Gates: styles diff green on the untouched tree, pixel parity 16/16, type-check, unit,
  full e2e. Byte `audit:css` still passes (no CSS edits yet).
- [ ] Doc: `docs/research/2026-12-12-semantic-css-gate.md` — scope, property list, runbook,
  why the byte gate is demoted, known blind spots (hover/focus/DPR).
- [ ] Commit: `feat(audit): gate the CSS with computed-style snapshots`.

### Task 2 — dead rules

- [ ] `scripts/audit/skin/dead-rules.mjs`: parse the 14 modules, test every selector against
  the committed DOM snapshots of all 16 states; strip pseudo-classes for matching and mark
  those rules `manual`; `@media`/`@supports` rules are `conditional`. Output
  `docs/research/2026-12-12-dead-rules.md` with `file:line`, selector, verdict, reason.
- [ ] Review the candidate list before deleting anything; a selector is dead only when it
  matches no element in any state and no dynamic class/binding in `src/` produces it.
- [ ] Delete in batches (by module or theme), running the semantic gate + parity + full e2e
  after each; keep a short ledger line per batch (rules removed, gates).
- [ ] Leave the documented exceptions alone (calibration `overflow: hidden !important`,
  decision 17; anything required by inline JS styles).
- [ ] Rerun `dead-rules.mjs` at the end: the remaining list is only manual/conditional rules
  with a stated reason.
- [ ] Commit: `refactor(css): drop the dead rules` (one or a few commits, each green).

### Task 3 — tokens

- [ ] Inventory the 19 unique hex values and 68 unique `rgba()` values; give each a semantic
  token in `01-tokens.css` (surface/text/border/accent/shadow/overlay groups), derived from
  the current value, not invented.
- [ ] Replace declarations module by module; resolved computed values must stay identical
  (D4). No `color-mix()` or new syntax — plain custom properties.
- [ ] Gates after each module batch: styles diff green, parity 16/16, e2e. Any visual delta
  means a wrong mapping — fix the token, never the baseline.
- [ ] Commit: `refactor(css): route the colours through tokens`.

### Task 4 — close PR 1

- [ ] Docs: `docs/changelog.md` (what the gate is, what was removed), rubric §5, CSS contract
  in `docs/01-architecture.md` (byte equality is replaced by the semantic gate; modules stay
  01–14), and a design decision entry for the gate.
- [ ] PR body for PR 1: debt before/after (rules, hex, `rgba`), gate description, evidence
  (styles diff green, parity 16/16, unit/e2e counts, sensitivity run).
- [ ] Full gates on the final tree; controller pushes and opens the PR into `dev`.

## PR 2 — `!important` and `z-index`

### Task 5 — `!important`

- [ ] Classify all 72: inline JS styles (calibration pair — stays, decision 17), specificity /
  source order, portal/teleport overlays, `@media`. Write the classification table into the
  ledger before editing.
- [ ] Remove in batches of 10–15, semantic gate after each; replace with specificity or order
  where possible, not with more selectors.
- [ ] Every surviving `!important` gets a one-line reason comment.
- [ ] Commit: `refactor(css): drop the !important overrides`.

### Task 6 — `z-index`

- [ ] Introduce a `--z-*` scale in `01-tokens.css` (base/content/overlay/sheet/dialog/curtain),
  map the 13 current values, keep the stacking order identical.
- [ ] Verify stacking with computed `z-index` plus captures of every overlay state (settings,
  info, stats, alert, confirm, curtain); hover/focus screenshots for the touched components.
- [ ] Commit: `refactor(css): put the stacking order on a scale`.

### Task 7 — close PR 2

- [ ] Docs + PR body with before/after counts (72 → N `!important`, 13 → N raw `z-index`).
- [ ] Full gates; controller pushes and opens the PR into `dev`.

## Definition of done (both PRs)

- Zero dead rules (manual/conditional remainder documented), zero colour literals outside
  `01-tokens.css`, zero `!important` without a stated reason, zero raw `z-index` outside the
  scale.
- Computed styles exactly equal to the baseline in all 16 states; pixel parity 16/16.
- `npm test` green, full e2e green, type-check clean.
- Docs updated: changelog, rubric, architecture CSS contract, gate runbook.
