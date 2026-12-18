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

18.12.2026 (кольцо фокуса у Default Patient, `44a7cbb`): пересняты все 16
`*.styles.json` — у `.modal-scroll-body` изменились только `height`, `margin-top`
и `padding-top` (+4 px к высоте и клипу сверху); контент модалок не сдвинулся.
После `76668b0` (удаление всех `!important`) эталон не переснимался: `audit:styles`
зелёный без расхождений.
