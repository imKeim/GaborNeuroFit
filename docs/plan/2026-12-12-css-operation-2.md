# CSS cleanup — operation 2 (12.12.2026)

> **For agentic workers:** execute task by task with a fresh implementer subagent and a
> separate review per task. Steps use `- [ ]`. One task = one local commit (docs may add a
> commit of their own); the controller pushes and runs the Windows demos.
>
> **Status (13.12.2026):** operation 2 is closed in code. PR 1 (semantic gate → dead rules →
> tokens) merged into `dev` as `ba5299c`. PR 2 (`!important` → `z-index`) is code-complete on
> `refactor/css-debt` at `d83be4d` plus this docs commit, target `dev` (base `ba5299c`); the
> controller pushes and opens PR 2. PR #7 (`dev → main`) stays open and separate; merge only on
> command.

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

**Done (13.12.2026).** Branch `refactor/css-gate` off `6d893d7`, head `d4af495`.

| Task | Commit(s) |
|---|---|
| 1 — computed-style gate | `fdb89ab` |
| 2 — dead rules | `980cff1` |
| 2b — retry on a flaky capture | `b233436` |
| 3 — colour tokens (six batches) | `8d433e0`, `1279711`, `fabbc44`, `0bf09e5`, `3ae759d`, `bb939a5` |
| 3b — state-scoped retry, inventory, token names | `df2ac7f`, `a969260`, `d4af495` |
| 4 — close-out (docs) | this commit |

### Task 1 — computed-style gate

- [x] Extend the parity harness so one capture pass emits a compact `styles.json` per state in
  addition to the screenshot and DOM snapshot. Reuse the existing state recipes and
  determinism (fake clock, seeded storage, reduced motion, DPR 1); do not duplicate the state
  driver. Compare resolved computed values for a fixed property list (colors, backgrounds,
  borders, typography, box metrics, display/position, opacity, shadows, filters, transforms,
  `z-index`, `overflow`, `visibility`) plus `::before`/`::after` for content/colors/typography.
- [x] Add `scripts/audit/skin/styles-diff.mjs`: exact comparison, one line per difference as
  `state / path / property / expected / actual`, exit 1 on any difference, `--only` to scope a
  state.
- [x] Capture the baseline on the untouched branch point and commit it under
  `docs/research/skin/css-ref/` with a short README (how to run, what is compared, why custom
  properties are excluded).
- [x] Prove sensitivity without editing the repo: inject one runtime style change in the
  capture (or a throwaway override file) so the diff fails, then remove it and show the diff
  green. Record both runs in the report.
- [x] npm scripts `audit:styles:capture` / `audit:styles:diff`; document that a warm
  `127.0.0.1:5199` server is required, like the existing captures.
- [x] Gates: styles diff green on the untouched tree, pixel parity 16/16, type-check, unit,
  full e2e. Byte `audit:css` still passes (no CSS edits yet).
- [x] Doc: `docs/research/2026-12-12-semantic-css-gate.md` — scope, property list, runbook,
  why the byte gate is demoted, known blind spots (hover/focus/DPR).
- [x] Commit: `feat(audit): gate the CSS with computed-style snapshots`.

### Task 2 — dead rules

- [x] `scripts/audit/skin/dead-rules.mjs`: parse the 14 modules, test every selector against
  the committed DOM snapshots of all 16 states; strip pseudo-classes for matching and mark
  those rules `manual`; `@media`/`@supports` rules are `conditional`. Output
  `docs/research/2026-12-12-dead-rules.md` with `file:line`, selector, verdict, reason.
- [x] Review the candidate list before deleting anything; a selector is dead only when it
  matches no element in any state and no dynamic class/binding in `src/` produces it.
- [x] Delete in batches (by module or theme), running the semantic gate + parity + full e2e
  after each; keep a short ledger line per batch (rules removed, gates).
- [x] Leave the documented exceptions alone (calibration `overflow: hidden !important`,
  decision 17; anything required by inline JS styles).
- [x] Rerun `dead-rules.mjs` at the end: the remaining list is only manual/conditional rules
  with a stated reason.
- [x] Commit: `refactor(css): drop the dead rules` (one or a few commits, each green).

### Task 3 — tokens

- [x] Inventory the 19 unique hex values and 68 unique `rgba()` values; give each a semantic
  token in `01-tokens.css` (surface/text/border/accent/shadow/overlay groups), derived from
  the current value, not invented.
- [x] Replace declarations module by module; resolved computed values must stay identical
  (D4). No `color-mix()` or new syntax — plain custom properties.
- [x] Gates after each module batch: styles diff green, parity 16/16, e2e. Any visual delta
  means a wrong mapping — fix the token, never the baseline.
- [x] Commit: `refactor(css): route the colours through tokens`.

**Inventory note (13.12.2026).** The 19/62 + 68/106 figures above were counted as declarations,
before the dead-rule pass. The fresh inventory after Task 2 is 94 unique literals in 196
occurrences (26 hex / 92, 68 `rgba()` / 104) → 93 tokens; the mapping is in
`docs/research/2026-12-12-colour-tokens.md`.

### Task 4 — close PR 1

- [x] Docs: `docs/changelog.md` («Сделано — операция 2, PR 1»), rubric §2 («После PR 1 операции 2»),
  design decision 18, `docs/README.md` index and status, this plan. The CSS contract lives in the
  design doc; `docs/01-architecture.md` has no CSS section, so there was nothing to update there.
- [x] PR body for PR 1 (`.superpowers/sdd/2026-12-12-css-operation-2/pr-body.md`, git-ignored):
  goal, commit list, debt before/after, gate evidence, demo note, blind spots, PR 2 scope.
- [x] Full gates on the final tree: type-check clean, 348 unit (36 files), `audit:styles` 16/16,
  pixel parity 16/16 (the two explained `completed` rows of decision 9). Full e2e last ran 90/90 on
  `d4af495` and was not re-run for this docs-only commit. The controller pushes and opens the PR
  into `dev`.

**PR 1 result (measured on `d4af495`).** 251 → 245 rules (6 dead), 94 unique colour literals in 196
occurrences → 93 tokens in `01-tokens.css` (0 raw colour declarations outside it; data-URI
exception), 72 → 68 `!important`, 13 `z-index` untouched (3 raw integers), semantic gate clean in
all 16 states. Nothing visibly changed.

## PR 2 — `!important` and `z-index`

**Done (13.12.2026).** Branch `refactor/css-debt` off `ba5299c`, head `d83be4d`.

| Task | Commit(s) |
|---|---|
| 5 — `!important` (five batches) | `7a4d325`, `c8d6c53`, `d3c99de`, `6ab7f4a`, `abe4427` |
| 5 — audit doc | `84b8a31` |
| 5 — review fix (hover/pressed regression) | `8188ce6` |
| 6 — `z-index` scale | `d83be4d` |
| 7 — close-out (docs) | this commit |

### Task 5 — `!important`

- [x] Classify all 68 (was 72; four went with the dead rules): inline JS styles (calibration pair —
  stays, decision 17), specificity / source order, portal/teleport overlays, `@media`. Write the
  classification table into the ledger before editing.
- [x] Remove in batches of 10–15, semantic gate after each; replace with specificity or order
  where possible, not with more selectors.
- [x] Every surviving `!important` gets a one-line reason comment.
- [x] Commit: `refactor(css): drop the !important overrides` — five batches `7a4d325`, `c8d6c53`,
  `d3c99de`, `6ab7f4a`, `abe4427`; the review caught two hover backgrounds losing priority over later
  `:active` rules and restored them in `8188ce6`, pressed values equal `ba5299c`. Ledger —
  `docs/research/2026-12-13-important-audit.md`.

### Task 6 — `z-index`

- [x] Introduce a `--z-*` scale in `01-tokens.css` (base/content/overlay/sheet/dialog/curtain),
  map the 13 current values (10 already use `--z-*`; 3 are raw integers: `10`, `3000`, `3010`),
  keep the stacking order identical.
- [x] Verify stacking with computed `z-index` plus captures of every overlay state (settings,
  info, stats, alert, confirm, curtain); hover/focus screenshots for the touched components.
- [x] Commit: `refactor(css): put the remaining z-index values on the scale` — `d83be4d`
  (`--z-focus-ring`, `--z-modal-alert`, `--z-modal-confirm`). Audit —
  `docs/research/2026-12-13-z-index-audit.md`.

### Task 7 — close PR 2

- [x] Docs + PR body with before/after counts (68 → 13 `!important`, 13 → 13 `z-index`, 3 raw → 0).
- [x] Full gates; controller pushes and opens the PR into `dev`. On the final tree: type-check clean,
  348 unit (36 files), `audit:styles` 16/16. Full e2e 90/90 and pixel parity 16/16 last ran before the
  final `z-index` amend, which changed only comments and the token declaration order — no CSS value
  changed.

**PR 2 result (final tree).** 68 → 13 `!important` (55 removed; 13 keeps with a reason),
13 `z-index` declarations all on the `--z-*` scale, 0 raw integers outside `01-tokens.css`, 245 rule
blocks unchanged, 93 colour tokens unchanged. Semantic gate 16/16 on the final tree; pixel parity
16/16 (the two explained `completed` rows of decision 9) and 90/90 e2e on the pre-amend tree (comment
and token-order only). Type-check clean, 348 unit (36 files). One real
interactive regression was found by review — two hover backgrounds lost to later normal `:active`
rules and the pressed colour changed — and fixed by restoring both flags; pressed values are back to
`ba5299c`. Nothing visibly changed.

## Definition of done (both PRs)

- Zero dead rules (manual/conditional remainder documented), zero colour literals outside
  `01-tokens.css`, zero `!important` without a stated reason, zero raw `z-index` outside the
  scale.
- Computed styles exactly equal to the baseline in all 16 states; pixel parity 16/16.
- `npm test` green, full e2e green, type-check clean.
- Docs updated: changelog, rubric, architecture CSS contract, gate runbook.
