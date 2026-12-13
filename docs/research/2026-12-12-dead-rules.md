# Мёртвые правила CSS (operation 2)

Дата: 2026-12-12. Ветка: `refactor/css-gate`. Инструмент:
`scripts/audit/skin/dead-rules.mjs`. Модули: `src/ui/styles/01-tokens.css` …
`14-tabs.css`. Снимки: `docs/research/skin/ref/` (16 состояний).

## Как считается вердикт

- **live** — селектор (без псевдоклассов состояния и псевдоэлементов)
  совпал хотя бы с одним узлом в снятом состоянии, где применим его `@media`.
- **dead** — совпадений нет ни в одном применимом состоянии, атрибуты селектора
  входят в DOM-снимок, и ни один его класс/id/значение `data-*` не встречается
  в `src/**/*.{vue,ts}` или `index.html`. Сюда же относится каскадный дубликат:
  блок с тем же селектором и тем же `@media` ниже в файле объявляет все его
  свойства заново, поэтому более ранний блок не влияет на вид никогда.
- **manual** — живучесть зависит от `:hover`/`:focus`/`:active`/`:disabled`,
  от атрибутов вне DOM-снимка (`[type]`, `[tabindex]`, `[role]`, `[aria-*]`),
  либо класс/id/значение собирается в `src/` динамически. Вычисленные стили
  эти состояния не снимают, поэтому правило не удаляется.
- **conditional** — правило стоит внутри `@media`/`@supports`, условие которого
  нельзя доказать на трёх снятых вьюпортах (1280×900, 390×844, 844×390).

Псевдоклассы состояния снимаются только для проверки совпадения; `:not(...)`,
`:is(...)`, `:where(...)` и структурные псевдоклассы (`:last-child`,
`:nth-child`) вычисляются jsdom по снимку. Список селекторов режется по
запятым только верхнего уровня: запятые внутри скобок и кавычек не считаются.

## Сводка

| вердикт | селекторов |
| --- | ---: |
| live | 190 |
| dead | 0 |
| manual | 72 |
| conditional | 0 |
| **всего** | **262** |

## Удалено в этой задаче (сравнение с `fdb89ab`)

| файл | строка в базе | селектор | @media | вердикт в базе |
| --- | ---: | --- | --- | --- |
| 05-dock.css | 185 | `#controls-layout` | — | dead |
| 05-dock.css | 319 | `#mode-status-bar > span:first-child` | — | manual |
| 07-anchors.css | 132 | `#container[data-session-completed="true"] ~ #action-buttons .action-btn` | — | manual |
| 09-portal.css | 142 | `.modal-content.modal-transitioning` | — | dead |
| 12-calibration.css | 32 | `#desc-mode-explanation` | `@media (max-width: 529px)` | dead |
| 12-calibration.css | 56 | `#settings-modal.calibration-mode #accordion-content-4 > p` | — | manual |

Правила с вердиктом manual в базе проверены вручную по шаблонам Vue и
снимкам всех 16 состояний: элемент или связь, которую требует селектор,
не существует и не создаётся кодом.

- `#mode-status-bar > span:first-child` — у бара только два `div`-ребёнка
  (`.status-content` и `#status-hint`), прямых `span` нет ни в одном состоянии.
- `#container[data-session-completed="true"] ~ #action-buttons .action-btn`
  — `#container` живёт в `#workspace` (компонент `Arena`), `#action-buttons`
  — в `#controls-layout` (компонент `ControlsDock`); соседство невозможно.
- `#settings-modal.calibration-mode #accordion-content-4 > p` — у панели
  только `div`-дети (`#row-anaglyph-toggle`, `#anaglyph-settings-panel`).

Рантайм-правила с `:hover`/`:focus`/`:active`/`:disabled` и состояния вне
снимков остались в дереве.

Итого удалено 6 правил; селекторов было 268, осталось 262.

## Кандидаты (dead / manual / conditional)

### 04-header.css — 10

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 55 | `.control-btn:active` | — | manual | интерактивный псевдокласс: :active |
| 64 | `.control-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 64 | `.action-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 64 | `#btn-start:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 64 | `.tab-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 70 | `.control-btn:hover` | `@media (hover: hover)` | manual | интерактивный псевдокласс: :hover |
| 75 | `.tab-btn:not(.active):hover` | `@media (hover: hover)` | manual | интерактивный псевдокласс: :hover |
| 81 | `.pill-btn:not(.active):hover` | `@media (hover: hover)` | manual | интерактивный псевдокласс: :hover |
| 87 | `.preset-card:not(.active):hover` | `@media (hover: hover)` | manual | интерактивный псевдокласс: :hover |
| 93 | `.accordion-header:hover` | `@media (hover: hover)` | manual | интерактивный псевдокласс: :hover |

### 05-dock.css — 6

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 294 | `#mode-status-bar.hint-swap-out #status-hint` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 300 | `#mode-status-bar.hint-swap-in #status-hint` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 340 | `#btn-start:not(:disabled):active` | — | manual | интерактивный псевдокласс: :active |
| 345 | `#btn-start:disabled` | — | manual | интерактивный псевдокласс: :disabled |
| 390 | `.action-btn:active` | — | manual | интерактивный псевдокласс: :active |
| 396 | `.action-btn:disabled` | — | manual | интерактивный псевдокласс: :disabled |

### 06-workspace.css — 2

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 46 | `#container:not(.disabled):active` | — | manual | интерактивный псевдокласс: :active |
| 46 | `#container.dragging` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |

### 07-anchors.css — 8

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 69 | `#container[data-app-mode="synoptophore"][data-cross-state="visible"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 81 | `#container[data-app-mode="gabor"][data-level="3"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 82 | `#container[data-app-mode="gabor"][data-level="4"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 83 | `#container[data-app-mode="gabor"][data-level="5"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 100 | `#container[data-cross-state="dimmed"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 104 | `#container[data-cross-state="white-halo"] #cross` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 115 | `#container[data-app-mode="synoptophore"][data-synop-state="pulling"]` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 128 | `#container[data-app-mode="synoptophore"][data-synop-state="align"]` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |

### 08-reinforcement.css — 24

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 17 | `#flash-overlay.flash-success` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 18 | `#flash-overlay.flash-error` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 19 | `#flash-overlay.fade-out` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 27 | `.success-pulse` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 42 | `.error-shake` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 51 | `.success-pulse` | `@media (prefers-reduced-motion: reduce)` | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 51 | `.error-shake` | `@media (prefers-reduced-motion: reduce)` | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 61 | `button:focus` | — | manual | интерактивный псевдокласс: :focus |
| 61 | `input:focus` | — | manual | интерактивный псевдокласс: :focus |
| 61 | `select:focus` | — | manual | интерактивный псевдокласс: :focus |
| 61 | `[tabindex="0"]:focus` | — | manual | атрибут не входит в DOM-снимок: [tabindex] |
| 68 | `.control-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.tab-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.dash-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.dash-input:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.pill-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.preset-card:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.close-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.accordion-header:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `.nudge-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 68 | `input[type="range"]:focus-visible` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 68 | `input[type="checkbox"]:focus-visible` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 75 | `.action-btn:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 75 | `#btn-start:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |

### 09-portal.css — 2

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 192 | `.close-btn:active` | — | manual | интерактивный псевдокласс: :active |
| 197 | `.close-btn:disabled` | — | manual | интерактивный псевдокласс: :disabled |

### 10-settings-forms.css — 4

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 62 | `.accordion-header:active` | — | manual | интерактивный псевдокласс: :active |
| 63 | `.accordion-arrow.active` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 77 | `.accordion-content.open` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 126 | `.settings-row select:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |

### 11-sliders.css — 9

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 4 | `.settings-row input[type="range"]` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 6 | `input[type="range"]` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 18 | `input[type="range"]::-webkit-slider-runnable-track` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 30 | `input[type="range"]::-moz-range-track` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 43 | `input[type="range"]::-webkit-slider-thumb` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 54 | `input[type="range"]::-webkit-slider-thumb:active` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 55 | `input[type="range"]::-moz-range-thumb` | — | manual | атрибут не входит в DOM-снимок: [type] |
| 85 | `.nudge-btn:active` | — | manual | интерактивный псевдокласс: :active |
| 87 | `.nudge-btn:disabled` | — | manual | интерактивный псевдокласс: :disabled |

### 13-dashboard.css — 2

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 70 | `.dash-input:focus-visible` | — | manual | интерактивный псевдокласс: :focus-visible |
| 84 | `.dash-btn:active` | — | manual | интерактивный псевдокласс: :active |

### 14-tabs.css — 5

| строка | селектор | @media | вердикт | основание |
| ---: | --- | --- | --- | --- |
| 91 | `.pill-btn:active:not(.active)` | — | manual | интерактивный псевдокласс: :active |
| 161 | `.preset-card:active:not(.active)` | — | manual | интерактивный псевдокласс: :active |
| 179 | `.control-btn:disabled` | — | manual | интерактивный псевдокласс: :disabled |
| 232 | `.no-transition` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |
| 232 | `.no-transition *` | — | manual | совпадений в 16 сост. нет, но все токены есть в src — состояние вне снимков |

## Живые правила (справочно)

Селектор совпал хотя бы с одним узлом; эти правила под удаление не попадают.

### 01-tokens.css — 1

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `:root` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 02-reset.css — 11

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `*` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 4 | `*::before` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 4 | `*::after` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 9 | `body` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 36 | `input` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 36 | `select` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 36 | `button` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 36 | `option` | — | совпадение в 3 сост.: alert, confirm, stats |
| 36 | `.badge` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 42 | `img.emoji` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 51 | `.control-btn img.emoji` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 03-shell.css — 4

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#app-wrapper` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 46 | `#app-wrapper.loaded` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 50 | `body.modal-is-open #app-wrapper` | — | совпадение в 9 сост.: alert, calibration, confirm, info, settings-bottom, settings-gabor … |
| 60 | `#app-wrapper` | `@media (min-width: 530px)` | совпадение в 15 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 04-header.css — 4

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#top-bar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 18 | `#app-title` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 30 | `#top-controls` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 37 | `.control-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 05-dock.css — 45

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#bottom-dock` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 14 | `#score-board` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 23 | `#score-text` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 31 | `#indicators` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 38 | `.badge` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 52 | `.badge img.emoji` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 60 | `.badge--danger img.emoji` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 64 | `.badge--warning img.emoji` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 69 | `.badge--success` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 75 | `.badge--info` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 81 | `.badge--warning` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 87 | `.badge--danger` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 93 | `.indicators-panel` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 99 | `.progress-container` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 110 | `.progress-bar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 118 | `.profile-select` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 123 | `.profile-form` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 129 | `.profile-input-row` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 136 | `.profile-btn-group` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 143 | `.db-actions-group` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 151 | `.modal-tab-bar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 161 | `.dashed-divider` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 168 | `.settings-group` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 178 | `.settings-group--dashed` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 184 | `.chart-legend-wrapper` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 193 | `#controls-layout` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 209 | `#controls-layout.paused-state` | — | совпадение в 10 сост.: alert, calibration, confirm, info, paused, settings-bottom … |
| 209 | `#container.paused-state > canvas` | — | совпадение в 10 сост.: alert, calibration, confirm, info, paused, settings-bottom … |
| 216 | `#container.paused-state.calibration-active > canvas` | — | совпадение в 1 сост.: calibration |
| 221 | `#container.paused-state #cross` | — | совпадение в 10 сост.: alert, calibration, confirm, info, paused, settings-bottom … |
| 226 | `#container.paused-state.calibration-active #cross` | — | совпадение в 1 сост.: calibration |
| 231 | `#container.calibration-active #pause-watermark` | — | совпадение в 1 сост.: calibration |
| 237 | `#controls-layout.paused-state` | — | совпадение в 10 сост.: alert, calibration, confirm, info, paused, settings-bottom … |
| 241 | `#mode-status-bar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 250 | `.status-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 262 | `#status-hint` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 281 | `#mode-status-bar.hint-mode .status-content` | — | совпадение в 1 сост.: stimulus |
| 286 | `#mode-status-bar.hint-mode #status-hint` | — | совпадение в 1 сост.: stimulus |
| 306 | `#val-active-mode` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 316 | `#val-active-speed` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 321 | `#btn-start` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 351 | `#action-buttons` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 357 | `.action-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 379 | `.action-btn .btn-label` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 384 | `.action-btn span` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 06-workspace.css — 5

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#workspace` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 13 | `#container` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 54 | `canvas` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 66 | `#gaborCanvas` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 71 | `#overlayCanvas` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 07-anchors.css — 22

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#calibration-curtain` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 17 | `#calibration-curtain.active` | — | совпадение в 13 сост.: alert, completed, confirm, idle, info, mobile-landscape … |
| 21 | `#pause-watermark` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 41 | `#pause-watermark.active` | — | совпадение в 9 сост.: alert, confirm, info, paused, settings-bottom, settings-gabor … |
| 48 | `#cross` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 65 | `#container[data-app-mode="synoptophore"] #cross` | — | совпадение в 1 сост.: settings-synop |
| 73 | `#container[data-app-mode="rds"] #cross` | — | совпадение в 1 сост.: settings-rds |
| 79 | `#container[data-app-mode="gabor"][data-level="1"] #cross` | — | совпадение в 13 сост.: alert, awaiting, calibration, confirm, idle, info … |
| 80 | `#container[data-app-mode="gabor"][data-level="2"] #cross` | — | совпадение в 1 сост.: completed |
| 89 | `#container.calibration-active #cross` | — | совпадение в 1 сост.: calibration |
| 89 | `#container[data-app-mode="rds"] #cross` | — | совпадение в 1 сост.: settings-rds |
| 89 | `#container[data-app-mode="synoptophore"] #cross` | — | совпадение в 1 сост.: settings-synop |
| 95 | `#container[data-cross-state="hidden"] #cross` | — | совпадение в 14 сост.: alert, completed, confirm, idle, info, mobile-landscape … |
| 109 | `#container[data-cross-state="visible"] #cross` | — | совпадение в 2 сост.: awaiting, calibration |
| 115 | `#container[data-app-mode="gabor"]` | — | совпадение в 14 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 115 | `#container[data-app-mode="rds"]` | — | совпадение в 1 сост.: settings-rds |
| 115 | `#container[data-app-mode="synoptophore"][data-synop-state="idle"]` | — | совпадение в 1 сост.: settings-synop |
| 123 | `#container[data-paused="true"]` | — | совпадение в 10 сост.: alert, calibration, confirm, info, paused, settings-bottom … |
| 132 | `.cross-line-h` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 132 | `.cross-line-v` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 142 | `.cross-line-h` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 143 | `.cross-line-v` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 08-reinforcement.css — 5

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `#flash-overlay` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 55 | `#flash-overlay` | `@media (prefers-reduced-motion: reduce)` | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 81 | `#rotation-blocker` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 86 | `#rotation-blocker` | `@media (orientation: landscape) and (max-width: 900px) and (max-height: 480px)` | совпадение в 1 сост.: mobile-landscape |
| 103 | `#app-wrapper` | `@media (orientation: landscape) and (max-width: 900px) and (max-height: 480px)` | совпадение в 1 сост.: mobile-landscape |

### 09-portal.css — 34

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `.modal` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 29 | `.modal.modal--alert` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 33 | `.modal.modal--confirm` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 37 | `.modal.modal-open` | — | совпадение в 9 сост.: alert, calibration, confirm, info, settings-bottom, settings-gabor … |
| 47 | `.modal-content.modal-content--compact` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 57 | `.modal-title--compact` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 64 | `.modal-scroll-body.modal-scroll-body--compact` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 74 | `.close-btn.close-btn--compact` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 79 | `.confirm-btn-group` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 85 | `.close-btn.confirm-btn-yes` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 95 | `.close-btn.confirm-btn-no` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 103 | `.modal.modal-clear-backdrop` | — | совпадение в 1 сост.: calibration |
| 109 | `.modal-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 137 | `.modal.modal-open .modal-content` | — | совпадение в 9 сост.: alert, calibration, confirm, info, settings-bottom, settings-gabor … |
| 148 | `#settings-modal:not(.calibration-mode) .modal-content` | — | совпадение в 15 сост.: alert, awaiting, completed, confirm, idle, info … |
| 148 | `#info-modal .modal-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 148 | `#stats-modal .modal-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 155 | `.modal-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 156 | `.modal-content h2` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 157 | `.modal-content h4` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 158 | `.modal-content p` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 158 | `.modal-content li` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 164 | `.modal-content h2` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 164 | `.modal-content h4` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 164 | `.modal-content p` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 164 | `.modal-content li` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 164 | `.preset-card-title` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 173 | `.modal-content ul` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 175 | `.close-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 204 | `.modal-scroll-body` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 221 | `.modal-scroll-body::-webkit-scrollbar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 222 | `.modal-scroll-body::-webkit-scrollbar-track` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 223 | `.modal-scroll-body::-webkit-scrollbar-thumb` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 228 | `.modal-scroll-body::after` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 10-settings-forms.css — 11

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `.tab-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 23 | `.tab-btn-icon` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 29 | `.tab-btn-text` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 34 | `.tab-btn.active` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 36 | `.accordion-header` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 54 | `.accordion-arrow` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 65 | `.accordion-content` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 80 | `.settings-row` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 92 | `.settings-row label` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 92 | `.settings-row .settings-label` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 102 | `.settings-row select` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 11-sliders.css — 3

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 64 | `.slider-row` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 66 | `.nudge-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 93 | `.settings-help` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 12-calibration.css — 16

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 5 | `#settings-modal.calibration-mode` | — | совпадение в 1 сост.: calibration |
| 13 | `#settings-modal.calibration-mode .modal-content` | — | совпадение в 1 сост.: calibration |
| 25 | `#settings-modal.calibration-mode .modal-scroll-body` | — | совпадение в 1 сост.: calibration |
| 32 | `#settings-modal.calibration-mode .settings-row` | — | совпадение в 1 сост.: calibration |
| 35 | `#settings-modal.calibration-mode .modal-scroll-body > *` | — | совпадение в 1 сост.: calibration |
| 39 | `#settings-modal.calibration-mode #settings-mode-bar` | — | совпадение в 1 сост.: calibration |
| 44 | `#settings-modal.calibration-mode .modal-scroll-body > #accordion-content-4` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode #row-anaglyph-toggle` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode #anaglyph-settings-panel > .settings-row:nth-child(1)` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode #anaglyph-settings-panel > .settings-row:nth-child(2)` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode #anaglyph-settings-panel > .settings-row:nth-child(4)` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode h2` | — | совпадение в 1 сост.: calibration |
| 52 | `#settings-modal.calibration-mode #btn-close-settings` | — | совпадение в 1 сост.: calibration |
| 61 | `#settings-modal.calibration-mode #row-strong-attenuation .settings-help` | — | совпадение в 1 сост.: calibration |
| 65 | `#settings-modal.calibration-mode #anaglyph-settings-panel` | — | совпадение в 1 сост.: calibration |
| 66 | `#settings-modal.calibration-mode #btn-fusion-test` | — | совпадение в 1 сост.: calibration |

### 13-dashboard.css — 12

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 4 | `.chart-card` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 18 | `.chart-card svg` | — | совпадение в 3 сост.: alert, confirm, stats |
| 24 | `.leaderboard-container` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 33 | `.leaderboard-list` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 45 | `.leaderboard-list::-webkit-scrollbar` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 49 | `.leaderboard-item` | — | совпадение в 3 сост.: alert, confirm, stats |
| 56 | `.leaderboard-item:last-child` | — | совпадение в 3 сост.: alert, confirm, stats |
| 59 | `.dash-input` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 72 | `.dash-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 86 | `.btn-ghost-blue` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 87 | `.btn-ghost-red` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 88 | `.btn-ghost-green` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |

### 14-tabs.css — 17

| строка | селектор | @media | доказательство |
| ---: | --- | --- | --- |
| 6 | `.pill-group` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 19 | `.pill-btn` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 43 | `.pill-row` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 54 | `.pill-row:last-child` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 66 | `.pill-row` | `@media (max-width: 480px)` | совпадение в 1 сост.: mobile-portrait |
| 74 | `.pill-group` | `@media (max-width: 480px)` | совпадение в 1 сост.: mobile-portrait |
| 80 | `.pill-btn` | `@media (max-width: 480px)` | совпадение в 1 сост.: mobile-portrait |
| 86 | `.pill-btn.active` | — | совпадение в 5 сост.: calibration, settings-bottom, settings-gabor, settings-rds, settings-synop |
| 97 | `.preset-grid` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 107 | `.preset-card` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 124 | `.preset-card-title` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 136 | `.preset-card-desc` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 151 | `.preset-card.active` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 157 | `.preset-card.active .preset-card-title` | — | совпадение в 16 сост.: alert, awaiting, calibration, completed, confirm, idle … |
| 172 | `#top-bar.locked-state` | — | совпадение в 1 сост.: completed |
| 201 | `#btn-start.victory-pulse` | — | совпадение в 1 сост.: completed |
| 222 | `#btn-start.start-pulse` | — | совпадение в 5 сост.: awaiting, idle, mobile-landscape, mobile-portrait, stimulus |

## Как перезапустить

```powershell
node scripts/audit/skin/dead-rules.mjs
node scripts/audit/skin/dead-rules.mjs --against fdb89ab
node scripts/audit/skin/dead-rules.mjs --only 05-dock.css --out $env:TEMP\dead.md
```

Отчёт детерминирован: один и тот же рабочий набор модулей и снимков даёт
тот же файл. Класс/id, найденный в `src/` подстрокой (даже в комментарии),
не даёт объявить правило мёртвым; `dead` без такой находки всё равно
проверяется вручную перед удалением.
