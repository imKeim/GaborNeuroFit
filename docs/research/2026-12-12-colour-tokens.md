# Палитра → токены (CSS operation 2, задача 3)

Дата: 2026-12-12. Ветка: `refactor/css-gate` (база `b233436`, после удаления мёртвых
правил). Модули: `src/ui/styles/02-reset.css` … `14-tabs.css`; для таблицы стилей
единственный источник цвета — блок Colour в `src/ui/styles/01-tokens.css`. Ворота —
`npm run audit:styles` (16 состояний, точное сравнение вычисленных значений).

## Зачем

14 модулей были механической нарезкой `main@a77e82e:styles.css` и несли 94
уникальных сырых значения цвета в 196 вхождениях: 26 hex (92 вхождения) и 68
`rgba()` (104 вхождения). Задача — свести их в одну таблицу семантических
кастомных свойств, не изменив ни одного разрешённого значения (D4: ворота
сравнивают вычисленные строки, имена токенов невидимы).

## Метод

Инвентарь снят заново после задачи 2, а не из старой оценки 19/62 + 68/106:
мёртвые правила унесли часть литералов, а прежний счётчик считал объявления, а
не вхождения (в градиентах и в дублирующихся fallback-ах `var()` один литерал
встречается дважды). Скан — обход CSS по блокам с разбором объявлений; в
градиентах и `var(…, <fallback>)` каждый литерал считается отдельно.

Требование «точное форматирование» соблюдено: hex остался hex, `rgba()` остался
`rgba()` с той же записью альфы. Два совпадающих по смыслу написания
(`#fff` / `#ffffff`) сведены к одному токену `--color-ink-inverse`; два
написания `rgba(0,0,0,0.5)` (со пробелами и без) остались двумя токенами с
разными ролями (затемнение подложки и тень ползунка), но дают одну и ту же
вычисленную строку.

## Именование

- Базовая палитра — `--color-<роль>`, оттенки одной роли — суффиксом:
  `--color-surface`, `--color-surface-raised`, `--color-ink`, `--color-ink-muted`,
  `--color-accent`, `--color-accent-strong`, `--color-danger`.
- Альфа-семейства — `<роль>-a<альфа × 100>`: `--color-white-a05` = 5 % белого,
  `--color-accent-a45` = 45 % акцента. Ноль пишется `a00`.
- `--overlay-scrim` — затемнение подложки модалок; `--color-black-a50` — тот же
  чёрный 50 % для тени ползунка (семантический алиас, одна и та же строка).

## Инвентарь и соответствие

Всего 94 уникальных литерала, 196 вхождений → 93 токена.

### Поверхности

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#131a26` | `--color-surface` | 5 | 05-dock.css:153 background, 10-settings-forms.css:37 background, 10-settings-forms.css:105 background, 13-dashboard.css:61 background, 14-tabs.css:8 background |
| `rgba(19, 26, 38, 0.4)` | `--color-surface-a40` | 2 | 10-settings-forms.css:68 background, 14-tabs.css:108 background |
| `rgba(19, 26, 38, 0.6)` | `--color-surface-a60` | 1 | 14-tabs.css:163 background |
| `#1a222f` | `--color-surface-raised` | 4 | 04-header.css:12 background-color, 05-dock.css:196 background, 07-anchors.css:27 -webkit-text-stroke, 08-reinforcement.css:93 background-color |
| `#1c2331` | `--color-surface-dialog` | 1 | 09-portal.css:110 background |
| `#1a233a` | `--color-surface-pressed` | 1 | 10-settings-forms.css:62 background |
| `rgba(26, 35, 58, 0.3)` | `--color-surface-pressed-a30` | 1 | 04-header.css:95 background |
| `#384560` | `--color-surface-button-pressed` | 1 | 09-portal.css:193 background (`.close-btn:active`) |
| `#242b35` | `--color-surface-control` | 2 | 05-dock.css:365 background, 05-dock.css:391 background |
| `#1a1f26` | `--color-surface-control-deep` | 1 | 05-dock.css:365 background |
| `#2e3745` | `--color-surface-control-hover` | 1 | 05-dock.css:391 background |
| `rgba(44, 52, 64, 0.85)` | `--color-surface-glass` | 1 | 05-dock.css:16 background |
| `rgba(11, 15, 24, 0.3)` | `--color-surface-inset` | 3 | 05-dock.css:169 background, 13-dashboard.css:7 background, 13-dashboard.css:26 background |
| `rgba(13, 26, 38, 0.2)` | `--color-surface-inset-deep` | 1 | 05-dock.css:179 background |

### Текст

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#f1f3f9` | `--color-ink` | 8 | 02-reset.css:17 color, 05-dock.css:25 color, 08-reinforcement.css:94 color, 09-portal.css:157 color, 10-settings-forms.css:106 color, 11-sliders.css:74 color, 13-dashboard.css:62 color, 14-tabs.css:127 color |
| `#cbd5e1` | `--color-ink-secondary` | 3 | 05-dock.css:246 color, 09-portal.css:66 color, 09-portal.css:158 color |
| `#8e8e93` | `--color-ink-muted` | 4 | 10-settings-forms.css:13 color, 11-sliders.css:93 color, 14-tabs.css:25 color, 14-tabs.css:139 color |
| `#fff` (2) + `#ffffff` (3) | `--color-ink-inverse` | 5 | 05-dock.css:364 color, 09-portal.css:181 color, 07-anchors.css:26 color, 11-sliders.css:49 background, 11-sliders.css:60 background |

### Акцент

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#3b90ff` | `--color-accent` | 19 | 04-header.css:22, 04-header.css:76, 04-header.css:82, 05-dock.css:76, 05-dock.css:270, 09-portal.css:156, 10-settings-forms.css:34/47/63/127, 11-sliders.css:22/34 (fallback внутри `var()`), 13-dashboard.css:70/86, 14-tabs.css:88/152/158 |
| `rgba(59, 144, 255, 0.12)` | `--color-accent-a12` | 3 | 04-header.css:96 box-shadow, 05-dock.css:78 background, 13-dashboard.css:86 background |
| `rgba(59, 144, 255, 0.15)` | `--color-accent-a15` | 3 | 04-header.css:78/84/90 box-shadow |
| `rgba(59, 144, 255, 0.2)` | `--color-accent-a20` | 2 | 10-settings-forms.css:128 box-shadow, 13-dashboard.css:70 box-shadow |
| `rgba(59, 144, 255, 0.22)` | `--color-accent-a22` | 1 | 14-tabs.css:154 box-shadow |
| `rgba(59, 144, 255, 0.25)` | `--color-accent-a25` | 2 | 06-workspace.css:48 box-shadow, 13-dashboard.css:86 border |
| `rgba(59, 144, 255, 0.3)` | `--color-accent-a30` | 1 | 05-dock.css:77 border-color |
| `rgba(59, 144, 255, 0.4)` | `--color-accent-a40` | 2 | 04-header.css:88/94 border-color |
| `rgba(59, 144, 255, 0.45)` | `--color-accent-a45` | 2 | 08-reinforcement.css:69/77 box-shadow |
| `#007aff` | `--color-accent-strong` | 3 | 05-dock.css:113 background, 05-dock.css:329 background, 14-tabs.css:224 background |
| `rgba(0, 122, 255, 0)` | `--color-accent-strong-a00` | 1 | 14-tabs.css:217 box-shadow |
| `rgba(0, 122, 255, 0.12)` | `--color-accent-strong-a12` | 1 | 04-header.css:43 background |
| `rgba(0, 122, 255, 0.15)` | `--color-accent-strong-a15` | 1 | 05-dock.css:48 border |
| `rgba(0, 122, 255, 0.18)` | `--color-accent-strong-a18` | 1 | 04-header.css:71 background-color |
| `rgba(0, 122, 255, 0.2)` | `--color-accent-strong-a20` | 3 | 04-header.css:50 border, 04-header.css:72 box-shadow, 05-dock.css:334 box-shadow |
| `rgba(0, 122, 255, 0.25)` | `--color-accent-strong-a25` | 1 | 04-header.css:56 background-color |
| `rgba(0, 122, 255, 0.3)` | `--color-accent-strong-a30` | 1 | 05-dock.css:334 box-shadow |
| `rgba(0, 122, 255, 0.35)` | `--color-accent-strong-a35` | 1 | 14-tabs.css:213 box-shadow |
| `rgba(0, 122, 255, 0.4)` | `--color-accent-strong-a40` | 2 | 05-dock.css:342 box-shadow, 14-tabs.css:225 border-color |
| `rgba(0, 122, 255, 0.7)` | `--color-accent-strong-a70` | 1 | 14-tabs.css:209 box-shadow |
| `#0056b3` | `--color-accent-deep` | 2 | 05-dock.css:329 background, 14-tabs.css:224 background |

### Состояния

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#22c55e` | `--color-success` | 4 | 05-dock.css:70 color, 05-dock.css:113 background, 13-dashboard.css:88 color, 14-tabs.css:203 background |
| `rgba(34, 197, 94, 0)` | `--color-success-a00` | 1 | 14-tabs.css:196 box-shadow |
| `rgba(34, 197, 94, 0.12)` | `--color-success-a12` | 2 | 05-dock.css:72 background, 13-dashboard.css:88 background |
| `rgba(34, 197, 94, 0.25)` | `--color-success-a25` | 1 | 13-dashboard.css:88 border |
| `rgba(34, 197, 94, 0.3)` | `--color-success-a30` | 1 | 05-dock.css:71 border-color |
| `rgba(34, 197, 94, 0.35)` | `--color-success-a35` | 1 | 14-tabs.css:192 box-shadow |
| `rgba(34, 197, 94, 0.4)` | `--color-success-a40` | 1 | 14-tabs.css:204 border-color |
| `rgba(34, 197, 94, 0.7)` | `--color-success-a70` | 1 | 14-tabs.css:188 box-shadow |
| `#15803d` | `--color-success-deep` | 1 | 14-tabs.css:203 background |
| `#0a4b5c` | `--color-success-flash` | 1 | 08-reinforcement.css:17 background-color |
| `#eab308` | `--color-warning` | 1 | 05-dock.css:82 color |
| `rgba(234, 179, 8, 0.12)` | `--color-warning-a12` | 1 | 05-dock.css:84 background |
| `rgba(234, 179, 8, 0.3)` | `--color-warning-a30` | 1 | 05-dock.css:83 border-color |
| `#ef4444` | `--color-danger` | 3 | 05-dock.css:88 color, 09-portal.css:91 color, 13-dashboard.css:87 color |
| `rgba(239, 68, 68, 0.12)` | `--color-danger-a12` | 3 | 05-dock.css:90 background, 09-portal.css:89 background, 13-dashboard.css:87 background |
| `rgba(239, 68, 68, 0.25)` | `--color-danger-a25` | 2 | 09-portal.css:90 border, 13-dashboard.css:87 border |
| `rgba(239, 68, 68, 0.3)` | `--color-danger-a30` | 1 | 05-dock.css:89 border-color |
| `#5c161b` | `--color-danger-flash` | 1 | 08-reinforcement.css:18 background-color |

### Нейтральные серые

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#7f7f7f` | `--color-neutral` | 3 | 02-reset.css:16 background, 06-workspace.css:68 background-color, 07-anchors.css:11 background-color |
| `rgba(127, 127, 127, 0.2)` | `--color-neutral-a20` | 1 | 03-shell.css:65 border-color |
| `rgba(127, 127, 127, 0.65)` | `--color-neutral-a65` | 1 | 07-anchors.css:62 box-shadow |
| `rgba(127, 127, 127, 0.66)` | `--color-neutral-a66` | 1 | 07-anchors.css:60 background-color |
| `#585858` | `--color-neutral-deep` | 1 | 02-reset.css:16 background |
| `#2c2c2c` | `--color-neutral-dark` | 1 | 07-anchors.css:137 background-color |
| `rgba(200, 200, 200, 0.8)` | `--color-silver-a80` | 1 | 07-anchors.css:139 box-shadow |
| `rgba(120, 120, 120, 0.35)` | `--color-shell` | 1 | 03-shell.css:16 background |

### Рамки

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `#2b354a` | `--color-border` | 16 | 05-dock.css:156/366, 09-portal.css:99/111/157/180/218/224, 10-settings-forms.css:34/38/69/107, 13-dashboard.css:63, 14-tabs.css:11/87/109 |
| `rgba(43, 53, 74, 0.15)` | `--color-border-a15` | 1 | 04-header.css:89 background |
| `rgba(43, 53, 74, 0.25)` | `--color-border-a25` | 3 | 04-header.css:77/83 background-color, 14-tabs.css:153 background |
| `rgba(43, 53, 74, 0.3)` | `--color-border-a30` | 1 | 14-tabs.css:93 background |

### Светлые заливки и рамки

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `rgba(255, 255, 255, 0.02)` | `--color-white-a02` | 1 | 05-dock.css:107 border |
| `rgba(255, 255, 255, 0.03)` | `--color-white-a03` | 2 | 05-dock.css:172 border, 14-tabs.css:51 border-bottom |
| `rgba(255, 255, 255, 0.04)` | `--color-white-a04` | 3 | 05-dock.css:181 border, 13-dashboard.css:11/30 border |
| `rgba(255, 255, 255, 0.05)` | `--color-white-a05` | 4 | 04-header.css:13 border, 05-dock.css:103 background, 05-dock.css:199 border, 10-settings-forms.css:88 border-bottom |
| `rgba(255, 255, 255, 0.06)` | `--color-white-a06` | 2 | 05-dock.css:19 border, 13-dashboard.css:52 border-bottom |
| `rgba(255, 255, 255, 0.08)` | `--color-white-a08` | 2 | 05-dock.css:163 border-top, 11-sliders.css:73 background |
| `rgba(255, 255, 255, 0.12)` | `--color-white-a12` | 1 | 11-sliders.css:72 border |
| `rgba(255, 255, 255, 0.15)` | `--color-white-a15` | 4 | 11-sliders.css:22/34 background (трек слайдера, по два стопа) |
| `rgba(255, 255, 255, 0.2)` | `--color-white-a20` | 1 | 11-sliders.css:85 background |
| `rgba(255, 255, 255, 0.25)` | `--color-white-a25` | 1 | 06-workspace.css:48 box-shadow |
| `rgba(255, 255, 255, 0.4)` | `--color-white-a40` | 1 | 10-settings-forms.css:57 color |
| `rgba(255, 255, 255, 0.65)` | `--color-white-a65` | 2 | 07-anchors.css:105 background-color, 07-anchors.css:106 box-shadow |

### Тени и затемнения

| Литерал | Токен | Вхождений | Где |
| --- | --- | --- | --- |
| `rgba(0, 0, 0, 0.08)` | `--color-black-a08` | 1 | 03-shell.css:20 box-shadow |
| `rgba(0, 0, 0, 0.12)` | `--color-black-a12` | 1 | 03-shell.css:20 box-shadow |
| `rgba(0, 0, 0, 0.15)` | `--color-black-a15` | 1 | 05-dock.css:373 box-shadow |
| `rgba(0, 0, 0, 0.2)` | `--color-black-a20` | 3 | 05-dock.css:20/393 box-shadow, 08-reinforcement.css:77 box-shadow |
| `rgba(0, 0, 0, 0.22)` | `--color-black-a22` | 1 | 04-header.css:15 box-shadow |
| `rgba(0, 0, 0, 0.26)` | `--color-black-a26` | 1 | 05-dock.css:201 box-shadow |
| `rgba(0, 0, 0, 0.3)` | `--color-black-a30` | 2 | 06-workspace.css:28/48 box-shadow |
| `rgba(0, 0, 0, 0.4)` | `--color-black-a40` | 1 | 07-anchors.css:33 text-shadow |
| `rgba(0, 0, 0, 0.45)` | `--color-black-a45` | 1 | 09-portal.css:113 box-shadow |
| `rgba(0, 0, 0, 0.5)` | `--overlay-scrim` | 1 | 09-portal.css:15 background (подложка модалки) |
| `rgba(0,0,0,0.5)` | `--color-black-a50` | 2 | 11-sliders.css:50/61 box-shadow |
| `rgba(0,0,0,0.6)` | `--color-black-a60` | 1 | 12-calibration.css:17 box-shadow |

## Результат

- 93 токена в блоке Colour (`01-tokens.css`): 92 `--color-*` + `--overlay-scrim`.
- 0 hex и 0 `rgba()` в объявлениях модулей 02–14. Именованный литерал
  `color: white` в `#btn-start` тоже переведён на `--color-ink-inverse`.
- Одно исключение: `stroke='%233b90ff'` внутри SVG data-URI в
  `10-settings-forms.css` (стрелка селекта). `var()` не подставляется внутрь
  `url()`, поэтому литерал остаётся в URL; это не значение свойства-цвета.

## Вне таблицы стилей

«Единственный источник цвета» верно **для таблицы стилей**: и `01-tokens.css`
как источник, и нулевой счёт литералов выше относятся к `src/ui/styles`. За её
пределами сырые литералы остаются, но точное число зависит от методики:

- цифра **56 литералов / 14 уникальных** взята из ревью Task 3 и здесь не
  воспроизводится;
- статический скан hex/`rgba()` по `src` без `src/ui/styles`, тестов и e2e даёт
  **77 вхождений / 20 уникальных**; если считать ещё шаблонные строки и
  комментарии — около 86/30;
- перед follow-up число нужно перемерить по согласованному правилу (вхождение
  или уникальное значение; шаблоны и комментарии — да или нет).

Категории известны:

- inline `style="… color: #…"` в Vue-шаблонах и TS-разметке (`Settings*Tab.vue`,
  `StatsModal.vue`, `leaderboard.ts`, `progress-chart.ts`);
- атрибуты SVG-графиков (`fill=`, `stroke=`, `stop-color=`) в тех же шаблонах;
- `fillStyle` / `strokeStyle` в canvas-рендерерах (`idle.ts`,
  `calibration-render.ts`, `gabor-render.ts`);
- цветной `<span>` в строках `ru.json` / `en.json` (`synopSuccessOutcome`).

Это отдельная задача и **не** часть операции 2: литералы живут в разметке и
рантайме, а не в CSS-объявлениях, поэтому `audit:styles` их не видит и токенизация
не может быть чисто CSS-правкой. Сводить их к `var()` — значит менять разметку и
рендереры, с живой демонстрацией и отдельным решением владельца вида. До тех пор
утверждение о единственном источнике цвета ограничено таблицей стилей.

## Ворота

- `npm run audit:styles` — чисто, 16/16 состояний совпадают с
  `docs/research/skin/css-ref`.
- Пиксельный паритет — 16/16, расходятся только две объяснённые строки
  состояния `completed` (решение 9: RNG ядра в полосе счёта).
- `type-check`, `npm test` (337), полный Playwright (90 passed / 90 skipped) —
  зелёные после каждого батча.

Ворота `audit:styles` изредка ловит известный флейк харнесса: 1/64 px в ширинах
текста и производных смещениях в одном случайном состоянии (тот самый LayoutUnit,
ради которого у обёртки есть state-scoped ретраи — по умолчанию два). Совпадение
строк доказывает чистое вхождение; при красном прогоне пересъёмка повторяется,
эталон не меняется.
