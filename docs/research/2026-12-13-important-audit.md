# `!important` audit — operation 2, task 5

Base: `refactor/css-debt` at `ba5299c` (PR 1 merge). Gate: `npm run audit:styles`
(16 states, exact computed-style diff) plus pixel parity against
`docs/research/skin/ref/`. Hover / focus / active are not in the 16 snapshots;
they were checked live with Playwright (see the report).

## Pre-edit measurement

- **68 occurrences on 64 lines in 41 rule blocks.** (The brief's figure is exact;
  the earlier 64 count was matching lines, not occurrences.)
- Per module: `03` 2, `04` 4, `05` 10, `07` 3, `08` 9, `09` 5, `10` 3, `11` 2,
  `12` 16, `13` 1, `14` 13.
- Byte `audit:css` is a reference run, red by design; it was not used as a gate.

## Classification

Categories: **A** inline JS/template style; **B** specificity or source order;
**C** portal/overlay; **D** state or media lock; **E** animation/transition
override; **F** unknown.

| # | File:line | Rule block | Property | Cat | Verdict |
|---|---|---|---|---|---|
| 1 | 03-shell.css:51 | `body.modal-is-open #app-wrapper` | `-webkit-backdrop-filter` | C | remove — `(1,1,1)` already beats the base `(1,0,0)` |
| 2 | 03-shell.css:52 | `body.modal-is-open #app-wrapper` | `backdrop-filter` | C | remove — same cascade |
| 3 | 04-header.css:88 | `.preset-card:not(.active):hover` | `border-color` | D | remove — hover rule outranks its base by specificity |
| 4 | 04-header.css:89 | `.preset-card:not(.active):hover` | `background` | D | remove — same |
| 5 | 04-header.css:94 | `.accordion-header:hover` | `border-color` | D | remove — same |
| 6 | 04-header.css:95 | `.accordion-header:hover` | `background` | D | remove — same |
| 7 | 05-dock.css:217 | `#container.paused-state.calibration-active > canvas` | `opacity` | D | remove — `(2,2,0)` beats the paused `(2,1,0)` |
| 8 | 05-dock.css:218 | same | `filter` | D | remove — same |
| 9 | 05-dock.css:222 | `#container.paused-state #cross` | `opacity` | D | **keep** — ties `[data-cross-state="dimmed"]` `(2,1,0)`; module 07 wins by order |
| 10 | 05-dock.css:223 | same | `visibility` | D | remove — no later rule sets `visibility` during a non-calibration pause |
| 11 | 05-dock.css:227 | `#container.paused-state.calibration-active #cross` | `opacity` | D | **keep** — the paused cross lock is `!important`; restoring the override (gate red) |
| 12 | 05-dock.css:228 | same | `visibility` | D | remove — same |
| 13 | 05-dock.css:232 | `#container.calibration-active #pause-watermark` | `opacity` | D | remove — id selector beats `#pause-watermark.active` |
| 14 | 05-dock.css:233 | same | `visibility` | D | remove — same |
| 15 | 05-dock.css:234 | same | `display` | D | remove — only declaration of `display` for the watermark |
| 16 | 05-dock.css:303 | `#mode-status-bar.hint-swap-in #status-hint` | `transition` | E | remove — later than `hint-swap-out`, same specificity |
| 17 | 07-anchors.css:92 | cross size for calibration / RDS / synop | `font-size` | D | remove — `[data-app-mode]` added to the calibration selector ties the per-level rule and wins by order |
| 18 | 07-anchors.css:124 | `#container[data-paused="true"]` | `cursor` | D | remove — the per-mode pointer rules already cover it |
| 19 | 07-anchors.css:129 | synoptophore `align` state | `cursor` | D | remove — `(1,2,0)` still beats the pause pointer rule once both lose `!important` |
| 20 | 08-reinforcement.css:19 | `#flash-overlay.fade-out` | `opacity` | D | remove — declared after `flash-success` / `flash-error`, same specificity |
| 21 | 08-reinforcement.css:52 | `@media (prefers-reduced-motion)` pulses | `animation` | E | remove — media rule is later than `.success-pulse` |
| 22 | 08-reinforcement.css:53 | same | `transform` | E | remove — only the cancelled keyframes competed |
| 23 | 08-reinforcement.css:56 | `@media (prefers-reduced-motion)` flash | `transition` | E | remove — id rule later in source |
| 24 | 08-reinforcement.css:62 | `button:focus, input:focus, …` | `outline` | D | **keep** — the live focus check showed the transparent 2 px outline otherwise replacing the ring (restored) |
| 25 | 08-reinforcement.css:69 | `.control-btn:focus-visible, …` | `box-shadow` | D | **keep** — must beat `.preset-card.active`'s later `box-shadow` (14-tabs) |
| 26 | 08-reinforcement.css:70 | same | `outline` | D | remove the flag, keep `outline: none` — UA ring only |
| 27 | 08-reinforcement.css:77 | `.action-btn:focus-visible, #btn-start:focus-visible` | `box-shadow` | D | **keep** — the keyboard ring must survive `#btn-start:active` |
| 28 | 08-reinforcement.css:104 | landscape phone blocker | `display` | D | remove — id selector later than `#app-wrapper` |
| 29 | 09-portal.css:41 | `.modal.modal-open` | `-webkit-backdrop-filter` | C | remove — `(0,2,0)` beats the base `(0,1,0)` |
| 30 | 09-portal.css:42 | same | `backdrop-filter` | C | remove — same |
| 31 | 09-portal.css:104 | `.modal.modal-clear-backdrop` | `background-color` | C | remove — later than `.modal`, higher specificity |
| 32 | 09-portal.css:105 | same | `-webkit-backdrop-filter` | C | remove — later than `modal-open`, same specificity |
| 33 | 09-portal.css:106 | same | `backdrop-filter` | C | remove — same |
| 34 | 10-settings-forms.css:9 | `.tab-btn` | `border-radius` | B | remove — only declaration of the property |
| 35 | 10-settings-forms.css:34 | `.tab-btn.active` | `background` | D | remove — active selector outranks the base |
| 36 | 10-settings-forms.css:34 | `.tab-btn.active` | `color` | D | remove — same |
| 37 | 11-sliders.css:49 | `::-webkit-slider-thumb` | `background` | B | remove — only declaration on the pseudo-element |
| 38 | 11-sliders.css:60 | `::-moz-range-thumb` | `background` | B | remove — same |
| 39 | 12-calibration.css:6 | `#settings-modal.calibration-mode` | `background` | C | remove — id selector beats `.modal` |
| 40 | 12-calibration.css:7 | same | `backdrop-filter` | C | remove — id selector beats `modal-open` even without importance |
| 41 | 12-calibration.css:8 | same | `-webkit-backdrop-filter` | C | remove — same |
| 42 | 12-calibration.css:15 | `.modal-content` | `max-height` | B | remove — `(1,2,0)` beats `.modal-content` |
| 43 | 12-calibration.css:22 | `.modal-content` | `overflow` | B | remove — base `.modal-content` already sets `hidden` |
| 44 | 12-calibration.css:26 | `.modal-scroll-body` | `overflow` | D | **keep** — decision 17: the 3 px ring clip depends on this body clip |
| 45 | 12-calibration.css:36 | `.modal-scroll-body > *` | `display` | D | remove — the unhide rule outranks it once both are normal |
| 46 | 12-calibration.css:40 | `#settings-mode-bar` | `display` | B | remove — only `display` declaration |
| 47 | 12-calibration.css:45 | `#accordion-content-4` | `display` | D | remove — unhide outranks the hide-all selector |
| 48 | 12-calibration.css:58 | hidden rows / heading / close button | `display` | D | remove — no competing `display` declaration |
| 49 | 12-calibration.css:62 | `.settings-help` in strong attenuation | `display` | B | remove — no competing declaration |
| 50 | 12-calibration.css:65 | `#anaglyph-settings-panel` | `display` | A | remove — drop the redundant inline `display: block` in `SettingsHardwareTab.vue` |
| 51 | 12-calibration.css:65 | same | `flex-direction` | B | remove — no competing declaration |
| 52 | 12-calibration.css:66 | `#btn-fusion-test` | `order` | B | remove — id selector beats `.close-btn` |
| 53 | 12-calibration.css:66 | same | `margin` | B | remove — same |
| 54 | 12-calibration.css:66 | same | `padding` | B | remove — same |
| 55 | 13-dashboard.css:35 | `.leaderboard-list` | `padding` | B | **keep** — must beat `.modal-content ul { padding-left: 20px }` (gate red) |
| 56 | 14-tabs.css:75 | `@media (max-width: 480px) .pill-group` | `width` | B | remove — no inline `width` competes |
| 57 | 14-tabs.css:76 | same | `max-width` | A | **keep** — must beat the inline `max-width: 45–65 %` on each pill group |
| 58 | 14-tabs.css:87 | `.pill-btn.active` | `background` | D | remove — active outranks the base |
| 59 | 14-tabs.css:88 | `.pill-btn.active` | `color` | D | remove — same |
| 60 | 14-tabs.css:152 | `.preset-card.active` | `border-color` | D | remove — active outranks the base |
| 61 | 14-tabs.css:153 | `.preset-card.active` | `background` | D | remove — same |
| 62 | 14-tabs.css:203 | `#btn-start.victory-pulse` | `background` | D | remove — state class outranks `#btn-start` |
| 63 | 14-tabs.css:204 | same | `border-color` | D | remove — same |
| 64 | 14-tabs.css:224 | `#btn-start.start-pulse` | `background` | D | remove — same |
| 65 | 14-tabs.css:225 | same | `border-color` | D | remove — same |
| 66 | 14-tabs.css:233 | `.no-transition, .no-transition *` | `transition` | E | **keep** — must override id-level transitions during focus return |
| 67 | 14-tabs.css:234 | same | `animation` | E | **keep** — same |
| 68 | 14-tabs.css:235 | same | `will-change` | E | **keep** — same |

### Counts

| Category | Occurrences | Removed | Kept |
|---|---|---|---|
| A — inline style | 2 | 1 | 1 |
| B — specificity / order | 13 | 12 | 1 |
| C — portal / overlay | 10 | 10 | 0 |
| D — state / media lock | 36 | 30 | 6 |
| E — animation / transition | 7 | 4 | 3 |
| **Total** | **68** | **57** | **11** |

### Removal order

1. overlays and forms — 09, 10, 11, 13 (11 declarations)
2. tabs and hover — 04, 14 (13)
3. shell, dock, anchors — 03, 05, 07 (14)
4. motion and feedback — 08, calibration chrome (12)
5. calibration body — 12 plus the inline `display` cleanup (10)

Each batch is gated on its own. A red state means the declaration was
load-bearing: restore that declaration only, add it here with the reason, and
leave the baseline untouched.

## Final state (measured on `abe4427`)

- **68 → 11 `!important` occurrences** (57 removed, 11 documented keeps), all in
  `05`, `08`, `12`, `13`, `14`.
- Every survivor has a one-line reason comment; `12-calibration.css` still holds
  decision 17's body clip.
- Computed styles match the baseline in all 16 states; pixel parity 16/16 with the
  two explained `completed` rows. Type-check clean, 348/348 unit, 90/90 e2e.

## Keep list (final)

Every survivor carries a one-line reason next to it in the source.

| File:line | Declaration | Reason |
|---|---|---|
| 05-dock.css:223 | `opacity: 0 !important` (paused cross) | ties `[data-cross-state="dimmed"]`; module 07 would win by order |
| 05-dock.css:229 | `opacity: 1 !important` (paused calibration cross) | must beat the paused cross lock just above |
| 08-reinforcement.css:64 | `outline: none !important` (global focus) | keeps a single box-shadow ring; stops the transparent outline / forced-colors reveal |
| 08-reinforcement.css:72 | `box-shadow: … !important` (focus-visible group) | must beat `.preset-card.active`'s later shadow |
| 08-reinforcement.css:81 | `box-shadow: … !important` (action / start) | keyboard ring must survive the primary trigger's `:active` shadow |
| 12-calibration.css:27 | `overflow: hidden !important` | decision 17: the focus-ring clip depends on it |
| 13-dashboard.css:36 | `padding: 0 !important` | must beat `.modal-content ul { padding-left: 20px }` |
| 14-tabs.css:77 | `max-width: 100% !important` | must beat the inline per-row `max-width: 45–65 %` |
| 14-tabs.css:235–237 | `transition` / `animation` / `will-change` | instant status-bar swap when focus returns from a dialog |

