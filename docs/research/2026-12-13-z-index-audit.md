# `z-index` audit — operation 2, task 6

Base: `refactor/css-debt` at `8188ce6` (after task 5). Gate: `npm run
audit:styles` (16 states, exact computed-style diff) plus pixel parity against
`docs/research/skin/ref/`. Byte `audit:css` is a reference run, red by design.

## Starting measurement

- 13 `z-index` declarations in `src/ui/styles/01-tokens.css` … `14-tabs.css`.
- 10 already used the `--z-*` scale, 3 were raw integers: `10` (focus ring),
  `3000` (`.modal--alert`), `3010` (`.modal--confirm`).
- The topology block also defines `--z-base: 0` and `--z-modal-content: 2010`;
  neither is referenced by a `z-index` declaration (checked across `src/`).
  Both stay: they document the scale and `--z-modal-content` names the
  normal modal layer that the system dialogs sit above.

No resolved value changed: the three new tokens carry the exact old integers.

## Layer map

Three nesting levels matter, not one. `#app-wrapper` is a stacking context:
`03-shell.css:17-18` sets `backdrop-filter: blur(16px) saturate(120%)`, `:34`
`opacity: 0` before `.loaded`, and `:36` `will-change: opacity, transform`; rows
1–2 live directly in it. Its child `#container` is a second stacking context:
`06-workspace.css:13-14` `position: relative`, `:32` `will-change: transform,
box-shadow`, `:34` `transform: translateZ(0)`, with `z-index: auto`; rows 3–7
compete only inside it. The focus ring (row 9) is local by design: it competes
inside whichever ancestor owns the control (the shell or an open dialog) and
only has to beat its siblings. In the root context only the portaled dialogs
(rows 11–13, children of the static `#modal-layer`) and the flash overlay /
rotation blocker (direct children of `body`) compete. Consequence for future
work: a `z-index` raised on an arena child is capped by `#container`; it can
never lift the arena above a shell layer or a dialog through stacking alone.

| # | File:line | Selector | Token | Resolved | Layer |
|---|---|---|---|---|---|
| 1 | 04-header.css:5 | `#top-bar` | `--z-topbar` | 100 | app shell intent (static today) |
| 2 | 05-dock.css:5 | `#bottom-dock` | `--z-dock` | 100 | app shell intent (static today) |
| 3 | 06-workspace.css:67 | `#gaborCanvas` | `--z-canvas-gpu` | 10 | stimulus canvas |
| 4 | 06-workspace.css:72 | `#overlayCanvas` | `--z-canvas-hud` | 20 | HUD canvas over the stimulus |
| 5 | 07-anchors.css:5 | `#calibration-curtain` | `--z-curtain` | 40 | hides the renderers during transitions |
| 6 | 07-anchors.css:22 | `#pause-watermark` | `--z-watermark` | 50 | "PAUSED" over the curtain |
| 7 | 07-anchors.css:49 | `#cross` | `--z-foveal-cross` | 30 | fixation cross over the canvases |
| 8 | 08-reinforcement.css:5 | `#flash-overlay` | `--z-flash-overlay` | 9000 | global success/error flash |
| 9 | 08-reinforcement.css:75 | `.control-btn:focus-visible, …` | `--z-focus-ring` | 10 | keyboard ring, local context |
| 10 | 08-reinforcement.css:91 | `#rotation-blocker` | `--z-rotation-blocker` | 9999 | landscape-phone hard stop |
| 11 | 09-portal.css:14 | `.modal` | `--z-modal-backdrop` | 2000 | regular modal / backdrop |
| 12 | 09-portal.css:30 | `.modal.modal--alert` | `--z-modal-alert` | 3000 | system alert |
| 13 | 09-portal.css:34 | `.modal.modal--confirm` | `--z-modal-confirm` | 3010 | system confirm |

### What each layer must sit above / below

Rows 1–2 are `position: static` in all 16 captured states (checked in
`docs/research/skin/cur/*.styles.json`), so `z-index: 100` is inert today: the
header and dock are laid out by flex order, not by stacking. The tokens record
the intended layer; the value would take effect only if either element became
positioned.

- `--z-canvas-gpu` (10) is the bottom canvas; `--z-canvas-hud` (20) must sit
  above it; `--z-foveal-cross` (30) above both; `--z-curtain` (40) above all
  three so a transition can hide them; `--z-watermark` (50) above the curtain so
  the pause label survives it.
- `--z-topbar` and `--z-dock` (100) are meant to sit above every workspace
  layer and below any modal, so the shell stays usable but never covers a
  dialog; today both are static and do not overlap the arena — their visual
  order is flex layout, not stacking. If they did overlap, the positioned
  `#container` would paint above the static bars.
- `--z-modal-backdrop` (2000) covers the shell; system dialogs must be above it.
  `--z-modal-alert` (3000) sits above ordinary modal content (2010, unused by a
  declaration) and the regular backdrop; `--z-modal-confirm` (3010) sits above
  the alert, so a confirm opened from an alert wins.
- `--z-flash-overlay` (9000) and `--z-rotation-blocker` (9999) must sit above
  every dialog, including alert and confirm: feedback and the hard orientation
  stop are never hidden by a modal.

### Why the focus ring has its own token

`--z-focus-ring` resolves to `10`, the same value as `--z-canvas-gpu`, but the
roles are unrelated. The ring is applied to focused controls inside their own
stacking context (settings drawer, dock buttons, preset cards); the canvas
token orders the stimulus renderers. Sharing one token would couple two
unrelated layers, and a future change to either value would silently move the
other. The ring rule sets `position: relative` with `z-index: 10` so the 3 px
`box-shadow` halo paints above sibling cards, tabs and pills, whose `z-index`
is `auto`.

## Live stacking checks

Playwright, `127.0.0.1:5199`, audit fixture, Chromium 1280×900 (mobile check
844×390), reduced motion. Probe: `.superpowers/sdd/2026-12-12-css-operation-2/task-6-probe.mjs`.

| Check | Evidence |
|---|---|
| Alert above a regular modal | alert `#custom-alert-modal` 3000, dashboard `#stats-modal` 2000, both in the root stacking context; `elementFromPoint` at the alert content centre lands inside `#custom-alert-modal` |
| Confirm above alert | both forced open for the probe: confirm 3010, alert 3000; centre hit lands inside `#custom-confirm-modal` |
| Flash above both | `#flash-overlay` 9000, direct child of `body`; alert/confirm reach the root context through static `#modal-layer`, so 9000 paints above 3010 |
| Rotation blocker above both | 844×390: `#rotation-blocker` 9999, full-viewport, centre hit inside it; flash 9000 below it |
| Focus ring above siblings | Tab-through in the settings drawer: tab buttons, pills, preset cards (active and idle) and accordion headers all compute `z-index: 10`, `position: relative`, settled `box-shadow … 0 0 0 3px rgba(59,144,255,.45)`; their neighbours compute `auto` / `static` |

The alert, confirm and settings-modals states are in the 16-state gate; the
gate compares `z-index` on every node, so the alert/confirm substitutions are
covered mechanically. The focus ring is not part of the 16 states and was
verified live above.

## Gates

| Gate | Result |
|---|---|
| `npm run audit:styles` | 16/16 clean, no retry |
| Pixel parity `diff.mjs` | 16/16 states, two explained `completed` rows (decision 9: `data-level` and the score-bar pixels, RNG of the core) |
| `npm run type-check` | clean |
| `npm test` | 348/348 (36 files) |
| Playwright e2e | 90/90 |

## Files

- `01-tokens.css` — `--z-focus-ring: 10`, `--z-modal-alert: 3000`,
  `--z-modal-confirm: 3010` plus layer comments.
- `08-reinforcement.css:75` — `z-index: var(--z-focus-ring)`.
- `09-portal.css:30,34` — `var(--z-modal-alert)` / `var(--z-modal-confirm)`.

No selector, declaration order or resolved value changed. After the edit there
is no raw `z-index` outside `01-tokens.css`.
