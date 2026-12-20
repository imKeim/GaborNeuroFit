# Эталон вычисленных стилей (CSS operation 2)

16 файлов `<state>.styles.json` — семантический эталон вида, снятый харнессом
`scripts/audit/skin/capture.mjs` на нетронутом дереве `6d893d7` (ветка
`refactor/css-gate`, родитель `973ca3a`). Исходники CSS в операции 2 разрешено
чистить и токенизировать; вычисленные значения обязаны остаться прежними.

## Что внутри файла

Формат: `{ state, properties, pseudoProperties, values, nodes }`.

- `properties` — фиксированный список из 71 свойства: цвета и
  `background-image`, рамки и радиусы, типографика, коробочные метрики,
  `display`/`position`/`inset`, flex/grid, `overflow`, `visibility`, `opacity`,
  `z-index`, тени, `filter`, `transform`.
- `pseudoProperties` — 7 свойств для `::before`/`::after` (`content`, `color`,
  `background-color`, `font-size`, `font-weight`, `width`, `height`); запись
  появляется только когда `content !== 'none'`.
- `values` — словарь уникальных строк состояния (цвета и метрики повторяются
  десятки раз, поэтому хранятся один раз).
- `nodes` — строки `[путь, [индексы values…]]` в порядке обхода. Путь — та же
  позиционная адресация, что у `diff.mjs`: `tag#id[n] > …`, для
  псевдоэлемента — суффикс `::before`/`::after`. `script/style/link/meta` в
  снимок не входят.

Всё дерево — 4,9 МБ (16 файлов, ~305 КБ на состояние).

## Как сравнивать

Нужен тёплый dev-сервер на `127.0.0.1:5199` (`localhost` может уйти на `::1`):

```powershell
npx vite --host --port 5199

npm run audit:styles:capture   # снимает png + json + styles.json в docs/research/skin/cur
npm run audit:styles:diff      # ref: docs/research/skin/css-ref, cur: docs/research/skin/cur
```

Точечно:

```powershell
node scripts/audit/skin/styles-diff.mjs --ref docs/research/skin/css-ref --cur docs/research/skin/cur --only idle
```

Сравнение строковое и точное, без списка исключений: любое расхождение — код 1,
строка вида `state / path / property / expected / actual`. Сначала печатаются
счётчики по состояниям, затем первые 60 строк (`--max 0` — все).

## Чего здесь нет и почему

- **Имён кастомных свойств** (D4): сравниваются разрешённые значения. Переименование
  токена или замена литерала на `var(--x)` с тем же результатом невидимы — это и
  есть смысл токенизации. Объявления `--*` в снимок не попадают.
- **Текста, `aria` и inline-стилей** — это DOM/поведение, а не вычисленный вид.
- **Состояний `:hover`/`:focus`/`:active`/`:disabled` и `@media`** — харнесс снимает
  16 покоящихся состояний; см. слепые зоны в
  `docs/research/2026-12-12-semantic-css-gate.md`.

## Пересъёмка эталона

Только осознанно — после живой демонстрации и решения владельца вида. Снимите в
черновой каталог, сравните, и только потом копируйте `*.styles.json` сюда:

```powershell
node scripts/audit/skin/capture.mjs --url http://127.0.0.1:5199/ --out C:\Temp\css-baseline --states all
# просмотреть diff против текущего css-ref, затем скопировать styles-файлы
```

`--mutate` — только для проверки чувствительности ворот. Скрипт отказывается
писать с этим флагом куда-либо внутрь `docs/research/skin/`, чтобы эталон нельзя
было испортить случайно.

18.12.2026: после невидимого слоя доступности во всех 16 состояниях добавлен
скрытый узел `body > span#outcome-announcer`; вычисленные значения остальных
узлов не изменились. Пересняты только `*.styles.json`.

18.12.2026 (палитра B, `186c6df`): пересняты все 16 `*.styles.json`; сравнение
показало изменения только у `color`, `background-color`, `border-*-color` и
`text-decoration-color` (унаследованный `currentColor`). Геометрия, типографика,
тени и прочие свойства не сдвинулись.

19.12.2026: пересняты все 16 `*.styles.json` под накопленный UI-пакет (таймерная
капсула и `RollingDigits`, плашки счёта/исхода и `outcome-announcer`, чистые чипы
Габора/RDS, ореол подготовки к стимулу, SVG-крест V1 с ядром 2.4 px и контуром
4.8 px, зелёная вспышка `#0a4426` в токенах). Старый эталон относился к дереву до
этого пакета, поэтому диффы большие; после второго снятия того же дня добавлены
отступы плашки исхода 11 px и зазор 6 px, а у `#app-title` снят `overflow: hidden`
(кольцо фокуса бренда больше не обрезается); `audit:styles` — 16/16,
`audit:liquidity` — 17/17.

19.12.2026 (бытовая логика настроек, `ADR-0012`): переснят только `settings-rds` —
в обычной шторке RDS строка «Ленивый (слабый) глаз» скрыта, поэтому у её
`.settings-row` `display: flex → none`; остальные 15 состояний и узлы не изменились.
В L/R-тесте из RDS строка показывается инлайн-стилем и в эталон `calibration`
(снятый в Gabor) не попадает.

20.12.2026 (финальная узкая раскладка и щиты, `ADR-0017`): пересняты все 16
`*.styles.json` — вернулись два слоя бренда (`.brand-name__full` / `.brand-name__short`
внутри `.brand-name`), на узкой раскладке `#score-board` снова две строки с текучими
размерами и `--row-scale` у `#score-chips`, а во всех состояниях добавились
`body > div#rotation-blocker > div#rotation-mark` (с Twemoji `img.emoji`) и
`body > div#min-size-blocker` с назаром и текстом. В `mobile-landscape` у
`#rotation-blocker` изменились `flex-direction: column` и `gap: 14px`. Перед
сохранением `mobile-landscape` переснят отдельным запуском: в общем прогоне ширины
текста в настройках уходили на 1/64 px (LayoutUnit-дрожание харнесса); после
отдельного снятия `audit:styles` — 16/16.

После добавления Twemoji-ассета 💻 (`1f4bb.svg`, 1188 байт) в `#min-size-text`
пересняты все 16 `*.styles.json` ещё раз: у текста щита минимального окна появился
дочерний `img.emoji` с локальным SVG; значения остальных узлов не изменились.
`mobile-landscape` снова снят отдельным запуском, `audit:styles` — 16/16.

19.12.2026 (телефонная волна, `ADR-0016`; трёхстрочная часть отменена `ADR-0017`): переснят только `mobile-portrait`
(390×844) — 42 строки вычисленных стилей внутри `#top-bar` и `#score-board`: ширина
капсулы и её кнопок (98,42 → 112,42 px; ▶/⏸ и ↺ 24×24, значки 11 px, зазоры 2 px,
отступ 3 px), грид панели счёта (три строки на ≥790 px высоты), высота скрытой строки
исхода 24 → 0, строки прогресса и чипов. Остальные 15 эталонов не изменились
(`audit:styles` 16/16); геометрия арены, шторок и десктопа та же.

19.12.2026 (жидкие чипы и базовая линия цифр, `ADR-0013`): пересняты все 16
`*.styles.json` — изменения только внутри `#score-board` и `#timer-capsule`.
Причины: у бейджей появилась измерительная обёртка `.badge__content`, gap переехал
на неё; у чипов появились `width`/`overflow: hidden` и `transition`; сняты
`min-width` синоптофора; плашка исхода получила `width: 100%` и `overflow: hidden`;
RollingDigits переведён на `inline`/`inline-block` с `clip-path` (в таймере высота
ячейки явно 16/14 px вместо 16.52 px); у `.badge strong` снят `inline-flex`.
Арена, шторки, дашборд, шапка и высоты строк не сдвинулись; `audit:styles` 16/16.

18.12.2026 (кольцо фокуса у Default Patient, `44a7cbb`): пересняты все 16
`*.styles.json` — у `.modal-scroll-body` изменились только `height`, `margin-top`
и `padding-top` (+4 px к высоте и клипу сверху); контент модалок не сдвинулся.
После `76668b0` (удаление всех `!important`) эталон не переснимался: `audit:styles`
зелёный без расхождений.

20.12.2026 (`ADR-0022`, полировка UI): пересняты все 16 `*.styles.json` — у
`#btn-export-csv`, `#btn-import-csv` и `#btn-clear-history` появились слоты
`.icon-btn__icon` / `.icon-btn__label`, сетка `display: grid` с колонками
`16px …` и вложенные Twemoji-иконки; подписи кнопок сокращены. В
`mobile-portrait` и `mobile-landscape` дополнительно изменились ширина
`#container` и ширина псевдоэлемента `#workspace::before` из-за нового отступа
6 px под ореол. Остальные отличия — известное дрожание LayoutUnit на ширинах
`.leaderboard-item` (1/64 px). `audit:styles` — 16/16.

20.12.2026 (`ADR-0019`): переснят только `mobile-portrait.styles.json` (390×844) —
12 строк после перевода круглых кнопок на ≤480 px с `4.6dvh` на `7.8vw`: ширина
`#app-title` 68,2 → 76,2 px, ширина `#top-controls` 282,4 → 274,5 px, у пяти
`.control-btn` ширина и высота 32 → 30,4 px. Остальные 15 состояний не изменились,
`audit:styles` — 16/16.

20.12.2026 (`ADR-0020`): пересняты 13 состояний — `alert`, `awaiting`, `completed`,
`confirm`, `idle`, `info`, `mobile-landscape`, `mobile-portrait`, `paused`,
`settings-bottom`, `settings-gabor`, `stats`, `stimulus`. В Gabor-состояниях с
выключенным 3D у `#accordion-header-4` `opacity` 0.35 → 1 (заголовок больше не
блокируется, потому что мастер-переключатель 3D внутри группы). В `completed` у
закрытого `#custom-alert-title` и его `img` цвет `rgb(234, 179, 8)` → `rgb(90, 167, 255)`
(9 строк): после закрытия сохраняется цвет серебряного заголовка, а не жёлтый fallback.
`calibration`, `settings-rds`, `settings-synop` не изменились; `audit:styles` — 16/16.
