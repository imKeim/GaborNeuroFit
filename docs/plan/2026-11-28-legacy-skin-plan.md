# План возврата старого вида (legacy skin)

> **Для исполнителя:** обязательный навык — `executing-plans` (работа в этой сессии). Отмечайте шаги чекбоксами по мере выполнения.

**Цель:** интерфейс снова выглядит как `main@a77e82e`, при этом логика остаётся в новом ядре; паритет доказывается сравнением DOM и скриншотов, а не на глаз.

**Архитектура:** разметка и `styles.css` переносятся из `main` дословно в существующие Vue-компоненты. Сам CSS механически режется на 14 модулей по существующим блокам `main` и собирается Vite в одну таблицу, поэтому каскад не меняется. Слой интерфейса остаётся пассивным: `useSession()` даёт состояние, компоненты пишут его в те же id, классы и `data-*` атрибуты, что были в `main`. Ядро (`src/core`) не меняется ни в одной задаче.

**Стек:** Vue 3 + vue-i18n, Vite 8, Vitest, Playwright, sharp (уже в devDependencies).

**Спецификация:** `docs/design/2026-11-28-legacy-skin.md`

## Глобальные ограничения

- Ветка `dev`. `main` не меняется.
- Источник вида: `main@a77e82e`, `index.html` (`8c5d380`), `styles.css` (`883bde0`), `public/i18n/ru.json` (`80d91f0`).
- Ни одного нового CSS-правила, кроме случаев, где экран без него не работает; такой случай оформляется отдельным коммитом с объяснением.
- CSS живёт только в `src/ui/styles/` — 14 модулей, нарезанных по блокам `main:styles.css`, без правок содержимого. Корневой `styles.css` — только 14 `@import` в порядке номеров; порядок импорта — часть контракта. `<style>` внутри компонентов запрещён: с задачи 2 в `src/ui/components` нет ни одного `<style>`. Проверка — `npm run audit:css`. Операция 2 (13.12.2026) сняла байтовую заморозку с роли гейта: слияние держат computed styles 16 состояний и пиксельный паритет, а `audit:css` остаётся справочным (решение 18 в `docs/design/2026-11-28-legacy-skin.md`).
- `useSession` меняется только в презентационных таймингах подсказок (решение 2 дизайна); клинические поля, машины состояний и пороги не трогаются.
- Спеки `settings.spec.ts` и `dashboard.spec.ts` остаются красными до задач 3 и 7: их селекторы обновляются там. «Затронутые тесты» задачи 2 — `shell-*`.
- Клинические значения (пороги, тайминги, шаги лестницы, 10 Гц, 18 Гц) не меняются.
- Тексты берутся из существующего словаря `src/i18n`; новых ключей не добавлять — все 173 ключа и 42 пояснения `help*` уже есть.
- Коммиты: Conventional Commits на английском, один коммит на задачу, дерево чистое (кроме `INITIAL_PROMPT.md`).
- Каждая задача заканчивается зелёными `npm run type-check` и затронутыми тестами.

## Фокус проверки

Пять мест, где перенос разметки ломается чаще всего. У каждого — тест в своей задаче.

1. **Шторка настроек на телефоне (390×844).** Она должна прокручиваться внутри себя, кнопка OK остаётся доступной, страница под ней не едет. Тест — E2E в задаче 3.
2. **Аккордеоны.** Открытие и закрытие не обрезает строки, `aria-expanded` совпадает с видимым состоянием, открытый аккордеон переживает переключение вкладки. Тест — задача 3.
3. **Калибровка.** Скрытые строки действительно скрыты, «−/+» меняют значение шагом 5 %, значение не выходит за 10–100 %, ползунок баланса пишет в поле текущего режима. Тест — задача 6.
4. **Статус-бар с подсказками.** Быстрая смена «подсказка → режим/скорость» не оставляет пустую строку и не застревает в анимации. Тест — задача 2.
5. **Длинные русские подписи.** В шторке с русским языком подписи не вылезают за пилюли и не ломают строку. Тест — скриншот `ru` в задаче 4.
6. **Порядок CSS.** Если модули собраны не в том порядке или в модуль попала правка, вид уезжает целиком, хотя каждый файл выглядит разумно. Проверка — `npm run audit:css` в задаче 2 и в задаче 9.

---

### Задача 1: Инструмент сравнения

Без него «паритет» снова будет мнением. Инструмент создаётся первым и используется всеми следующими задачами.

**Файлы:**
- Создать: `scripts/audit/skin/states.mjs` — реестр состояний (имя, подготовка, действие, ожидание).
- Создать: `scripts/audit/skin/capture.mjs` — снимает скриншот и DOM-слепок состояния в каталог.
- Создать: `scripts/audit/skin/diff.mjs` — сравнивает два каталога: слепок DOM и пиксели скриншотов.
- Создать: `docs/research/skin/` — эталоны (`ref/`) и текущие снимки (`cur/`).

**Интерфейсы:**
- `capture.mjs` принимает `--url`, `--out`, `--states` (имена через запятую или `all`).
- Слепок: `{ state, tree: { tag, id, class: string[], data: Record<string,string>, children: [...] } }`, текст, содержимое canvas и `style` не входят.
- `diff.mjs --ref <dir> --cur <dir>` печатает список расхождений вида `state / node-path / что изменилось` и код возврата 1 при непустом списке; `--only-dom` и `--only-pixels` ограничивают проверку.
- Если селектор состояния не найден, `capture.mjs` не падает: пишет `{ state, error: 'selector not found' }`, а `diff.mjs` показывает это как расхождение. Благодаря этому тот же реестр работает и на новом шелле до переноса разметки.

**Шаги:**

- [ ] **Шаг 1.** Создать временный checkout `main`: `git worktree add "$env:TEMP\gnf-main" a77e82e`, в нём `npm install`, `npx vite --port 5300 --strictPort`.
- [ ] **Шаг 2.** Написать `states.mjs` с состояниями: `idle`, `stimulus`, `awaiting`, `paused`, `completed`, `settings-gabor`, `settings-synop`, `settings-rds`, `settings-bottom`, `calibration`, `stats`, `info`, `alert`, `confirm`, `mobile-portrait`, `mobile-landscape`.
- [ ] **Шаг 3.** Написать `capture.mjs`: Playwright Chromium, `viewport 1280×900`, отключённые анимации (`page.emulateMedia({ reducedMotion: 'reduce' })`), заполнение `localStorage` детерминированными данными (язык `ru`, модуль `gabor`, три сессии), ожидание `networkidle` плюс 400 мс.
- [ ] **Шаг 4.** Написать `diff.mjs`: сравнение слепков (множества тегов/классов/`data-*` по путям) и пиксельное сравнение через `sharp` (raw RGBA, порог 0.1 %, маска зон canvas).
- [ ] **Шаг 5.** Снять эталон: `node scripts/audit/skin/capture.mjs --url http://localhost:5300/ --out docs/research/skin/ref --states all`.
- [ ] **Шаг 6.** Проверить инструмент на самом себе: `node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/ref` → «расхождений нет», код 0.
- [ ] **Шаг 7.** Убрать временный checkout: `git worktree remove "$env:TEMP\gnf-main" --force`.
- [ ] **Шаг 8.** Коммит: `test(parity): add a DOM and pixel comparison harness`.

---

### Задача 2: Слои CSS, каркас и главный экран

**Файлы:**
- Заменить: `index.html` — оболочка `<body>` как в `main:index.html` (строки 37–48).
- Создать: 14 модулей `src/ui/styles/01-tokens.css` … `14-tabs.css` — нарезка `main:styles.css` по баннерам `/* Block: ... */`, содержимое без правок. Диапазоны строк (1-based, включительно): `01` 12–44, `02` 45–101, `03` 102–172, `04` 173–271, `05` 272–692, `06` 693–768, `07` 769–917, `08` 918–1024, `09` 1025–1265, `10` 1266–1395, `11` 1396–1489, `12` 1490–1561, `13` 1562–1650, `14` 1651–1886. Модуль — текст от начала своей строки-баннера до начала следующего баннера (последний — до конца файла), поэтому он заканчивается переводом строки.
- Заменить: `styles.css` — шапка `main:styles.css` (строки 1–11) и 14 `@import` в порядке номеров; других правил в файле нет.
- Создать: `scripts/audit/skin/css-parity.mjs` — склейка модулей и сравнение с `a77e82e:styles.css`.
- Изменить: `package.json` — скрипт `"audit:css": "node scripts/audit/skin/css-parity.mjs"`.
- Заменить: `src/ui/components/shell/AppShell.vue` — `#app-wrapper` и `#modal-layer` (строки 49–178).
- Заменить: `TopBar.vue` (49–70), `Arena.vue` (71–137), `ModeStatusBar.vue` (138–146), `ControlsDock.vue` (147–176), `ScoreBoard.vue` (внутри 71–137).
- Создать: `src/ui/theme/twemoji.ts` — локальная загрузка twemoji и `parse()`.
- Удалить: `<style scoped>` из всех 13 компонентов `src/ui/components/shell/` (не только из каркаса): scoped-селекторы специфичнее глобальных, поэтому оставленные стили перебьют CSS `main` и сломают паритет даже после переноса разметки.
- Удалить: `Curtain.vue`, `FixationCross.vue`, если их разметка уходит внутрь `Arena.vue`.
- Изменить: `package.json` — добавить `twemoji` в зависимости.

**Интерфейсы:**
- `useSession()` уже отдаёт `snapshot`, `hud`, `hintKey`, `showHint`, `feedback`, `fusionTestActive`; новых полей не требуется.
- `twemoji.ts`: `export function mountTwemoji(): void` — подключает локальную сборку и вешает `watch` на обновления DOM через `MutationObserver` на `#app-wrapper` с `childList: true, subtree: true`.
- `#container` получает `:data-app-mode="snapshot.mode"`, `:data-paused`, `:data-curtain-active`, `:data-level`, `:data-synop-state`, `:data-session-completed`, `:data-start-disabled`, `:data-cross-state`; значения — те же, что вычислял `main:src/ui/view-controller.ts` (`resolveCrossState`, `isStartDisabled`).
- `#btn-start`: классы `start-pulse` (покой, не пауза, не завершено), `victory-pulse` (завершено), текст по правилам `hud.primary.labelKey`.
- `#mode-status-bar`: классы `hint-mode` при активной подсказке, `hint-swap-out` / `hint-swap-in` по 220 мс вокруг смены текста.
- `#rotation-blocker` показывается тем же медиазапросом, что в `main` (CSS уже в `styles.css`).
- `styles.css` — контракт сборки: шапка из `main` и ровно 14 `@import` в порядке `01`…`14`; порядок импорта — часть контракта, переставлять нельзя.
- `npm run audit:css` — код 0 и строка `CSS parity: 14 modules == a77e82e:styles.css (51825 bytes)`; иначе код 1: печатает найденное число импортов, список `<style>`-блоков в `src/ui` (если есть) и первое расхождение — смещение, номер строки, оба фрагмента.
- `css-parity.mjs`: прочитать `styles.css`, взять всё до первого `@import` как шапку, собрать пути импортов по порядку, проверить, что их 14, склеить `шапка + модули`, нормализовать CRLF→LF, убрать BOM и сравнить с `git show a77e82e:styles.css`.

**Шаги:**

- [ ] **Шаг 1.** Запустить сравнение: `node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states idle,stimulus,paused,completed` и `node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur`. Ожидание: FAIL, расхождения по `#app-wrapper` и всем дочерним узлам.
- [ ] **Шаг 2.** Нарезать CSS: взять `git show a77e82e:styles.css`; граница модуля — начало строки-баннера `/* ====`; шапка (строки 1–11) остаётся в корневом `styles.css`; каждый модуль пишется точным фрагментом до начала следующего баннера, без правок, перестановок и добавленных комментариев. Диапазоны — из блока «Файлы».
- [ ] **Шаг 3.** Написать `scripts/audit/skin/css-parity.mjs` по контракту из «Интерфейсов», добавить `audit:css` в `package.json`, прогнать `npm run audit:css` и `npm run build`. Ожидание: код 0 и строка `CSS parity: 14 modules == a77e82e:styles.css (51825 bytes)`; сборка кладёт один CSS-файл в `dist/assets/`.
- [ ] **Шаг 4.** Удалить `<style scoped>` из всех 13 компонентов `src/ui/components/shell/`. Ожидание после перезагрузки страницы: новый шелл временно остаётся без оформления — каркас получает CSS `main` на шаге 5, остальные экраны — в задачах 3–8. Это промежуточное состояние внутри одной задачи.
- [ ] **Шаг 5.** Перенести оболочку `index.html` (37–48) и разметку 49–176 дословно, сохранив id, классы, `data-hint`, `aria-*` и инлайновые стили; тексты — через `t()`/`t(key, {}, { escapeHtml: false })`.
- [ ] **Шаг 6.** Привязать `data-*` атрибуты `#container`, классы кнопок, занавес, крест и статус-бар с анимацией `hint-swap-*`.
- [ ] **Шаг 7.** Подключить twemoji локально; проверить, что иконки `#btn-mute`, `#btn-pause`, `#btn-settings` — картинки того же размера, что в эталоне.
- [ ] **Шаг 8.** Обновить селекторы в `src/e2e/shell-gabor.spec.ts` и `shell-modes.spec.ts` (`#shell-primary` → `#btn-start`, `#shell-arena` → `#container` и так далее).
- [ ] **Шаг 9.** Проверка: `npm run audit:css` — код 0; `node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states idle,stimulus,paused,completed` и `node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur` — 0 расхождений; `npx playwright test src/e2e/shell-gabor.spec.ts src/e2e/shell-modes.spec.ts` — зелёные.
- [ ] **Шаг 10.** Тест статус-бара: `src/e2e/shell-hints.spec.ts` — наведение на `#btn-mute` даёт `hint-mode`, текст виден, через 2.2 с класс снят и вернулся текст режима; повторное наведение во время анимации не оставляет пустую строку.
- [ ] **Шаг 11.** Коммит: `feat(ui): split the legacy stylesheet into layers and restore the frame`.

**Доработка после ревью (раунд 1).**

**Файлы:** `src/app/useSession.ts` (тайминги и однократность подсказок, сигнал предупреждения синоптофора), `src/ui/components/shell/TopBar.vue` (наведение, resume, 50/100 мс), `src/ui/components/shell/ModeStatusBar.vue` (перекат 250 мс), `src/ui/components/shell/ScoreBoard.vue` (предупреждение в `#score-text`), `src/ui/theme/twemoji.ts` (второй обсервер на `#modal-layer`), `scripts/audit/skin/states.mjs`, `scripts/audit/skin/diff.mjs`, `src/e2e/shell-*.spec.ts`.

- [ ] **А.** Предупреждение анти-чита синоптофора: на эффект `announce: synopWarnAlign` `#score-text` показывает текст `synopWarnAlign` как `<span style="color:#f59e0b;font-weight:bold">`, ставит `data-warning-active="true"` на 3000 мс, затем возвращает счёт и `"false"`. В габоре и RDS атрибут равен `"false"` (так в эталоне, `main:src/ui/screen.ts:314,333`), в синоптофоре до срабатывания атрибута нет. Отдельный таймер: подсказка статус-бара предупреждение не отменяет.
- [ ] **Б.** Подсказки по `main:src/ui/hint.ts`: игровые — 1200 мс и один раз за загрузку страницы, наведение на них молчит; системные по действию — 2000 мс; по наведению — 2500 мс, задержка 50 мс, гашение через 100 мс после ухода курсора; блокировка гашения, пока висит подсказка по действию; на паузе — `hintBtnResume`; фокус с клавиатуры как наведение; перекат 250 мс.
- [ ] **В.** twemoji разбирает и `#modal-layer`, не только `#app-wrapper`.
- [ ] **Г.** Харнесс: `states.mjs` для `completed` пишет `gnf.settings.v2` с `gabor.sessionLimit = 40` и `autoAdvance = false` (легаси-ключи остаются для эталона `main`); `diff.mjs` игнорирует `<script>` и принимает `--scope "#app-wrapper"`.
- [ ] **Д.** `audit:css` дополнительно падает, если в манифесте есть что-то кроме шапки и 14 импортов (хвост после последнего импорта).
- [ ] **Е.** Тесты: повторный старт не показывает игровую подсказку; уход курсора гасит ховер-подсказку; на паузе подпись `hintBtnResume`; предупреждение синоптофора даёт `data-warning-active="true"` и через 3 с — снова счёт.
- [ ] **Ж.** Проверка: `capture --states awaiting,completed`; `diff --scope "#app-wrapper"` — 0 расхождений; пиксели — 0; полный `diff` — только 5 строк `#modal-layer` (модалки задач 3–8); `npm run audit:css`, `npm run type-check`, `shell-*` спеки — зелёные.
- [ ] **З.** Коммит: `fix(ui): restore legacy hint behaviour and the synoptophore warning`.

---

### Задача 3: Шторка настроек — оболочка, вкладки, общие строки

**Файлы:**
- Заменить: `src/ui/components/shell/SettingsModal.vue` — разметка `main:index.html` строки 179–371 плюс кнопка 796–800.
- Удалить: `SettingsRow.vue` после переноса (проверить, что импортов не осталось).

**Интерфейсы:**
- Сеттеры остаются прежними: `setGabor(patch)`, `setSynop(patch)`, `setRds(patch)`, `setHardware(patch)`, `update(next)`.
- Пилюля активна при `data-value === String(currentValue)` и получает класс `active`; клик вызывает соответствующий сеттер.
- Соответствие контролов: `select-lang` → `system.lang`; `select-session-limit` → `gabor.sessionLimit`; `select-rds-session-limit` → `rds.sessionLimit`; `select-timer-limit` → `gabor.timerLimitMinutes`; `select-mono-audio` → `system.monoAudio`; `select-preset-mode` → `gabor.preset`; `select-start-level` → `gabor.startLevel`; `select-autonext` → `gabor.autoAdvance`; `select-flash-duration` → `gabor.flashDuration`; `select-stage-advance` → `gabor.stageAdvance`; `select-static` → `gabor.static`; `select-flicker` → `gabor.flicker`.
- Вкладки `#settings-tab-gabor|synop|rds` задают видимый набор строк через `data-visible-in` и переключают `system.mode`.
- Аккордеон: `aria-expanded` на `#accordion-header-N`, класс `open` на `#accordion-content-N`, стрелка получает `open`.

**Шаги:**

- [ ] **Шаг 1.** Снять текущее состояние: `capture.mjs --states settings-gabor` и `diff.mjs`. Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести разметку 179–371 и 796–800 дословно: `.modal`, `.modal-content`, `h2#settingsTitle`, `nav#settings-mode-bar` с иконками, `.modal-scroll-body`, строки языка/лимита/таймера/моно-звука, пресеты, аккордеон 2 «Gabor & Speed».
- [ ] **Шаг 3.** Привязать пилюли к сеттерам: активный класс по совпадению значения, клик вызывает сеттер своего поля.
- [ ] **Шаг 4.** Фильтрация строк по `data-visible-in` — вычисляемое множество видимых строк по `snapshot.mode`.
- [ ] **Шаг 5.** Реализовать аккордеоны: клик и `Enter`/`Space` на заголовке, класс `open`, сохранение состояния при переключении вкладки внутри открытой шторки.
- [ ] **Шаг 6.** Обновить `src/e2e/settings.spec.ts` под новые селекторы (`#btn-close-settings` вместо `#settings-ok`).
- [ ] **Шаг 7.** Проверка: `capture.mjs --states settings-gabor,settings-synop,settings-rds,settings-bottom` и `diff.mjs --scope "#settings-modal"`. Гейт задачи 3: `settings-gabor` — пиксели 0, DOM равен эталону во всём, кроме узлов задач 4–6: аккордеоны 3–6 и группы synop/rds (`div[8]`/`div[11]`); в остальных трёх состояниях допускаются только эти же узлы и пиксели ниже уже перенесённых блоков. Полный гейт `#settings-modal` — в задаче 6. `npx playwright test src/e2e/settings.spec.ts src/e2e/settings-mobile.spec.ts` — зелёные.
- [ ] **Шаг 8.** Тест мобильной шторки: `src/e2e/settings-mobile.spec.ts` — вьюпорт 390×844, шторка открыта, `#btn-close-settings` достижим прокруткой внутри `.modal-scroll-body`, `document.scrollingElement.scrollTop` равен 0.
- [ ] **Шаг 9.** Тест аккордеона: в том же файле — `#accordion-header-2` открывает содержимое, `aria-expanded="true"`, содержимое видимо; повторный клик закрывает.
- [ ] **Шаг 10.** Коммит: `feat(ui): restore the legacy settings sheet`.

---

### Задача 3b: Семантика настроек

Ревью задачи 3 нашло два расхождения поведения; оба — в ядре, вид уже совпадает. (1) После ручной правки контрола пресет не пересчитывается, а клик по уже активной карточке затирает правки — в `main` карточка переходит в `custom`, повторный клик глушится. (2) Выключение Static при включённом Flicker — мёртвый клик; в живом `main` эта ветка не срабатывает и оставляет Static выключенным при включённом Flicker до перезагрузки. По решению 12 мы не копируем этот баг: Static off гасит Flicker.

**Файлы:**
- Создать `src/core/settings/conflicts.ts`: `export type SettingTrigger = 'peripheral' | 'crowding' | 'static' | 'flicker' | 'rdsRandomizeVertical' | 'rdsIsFloating' | null`; `export function resolveConflicts(settings: SettingsV2, trigger: SettingTrigger): SettingsV2` — дословный перенос правил `main:src/store.ts:361-390` на поля `SettingsV2`.
- Изменить `src/core/settings/presets.ts`: `export function detectPreset(settings: SettingsV2): GaborPreset` — дословный перенос `main:src/store.ts:576-584`, включая условие `gabor.crowding.flankerDistance === 2` для binocular/peripheral/flicker.
- Изменить `src/ui/components/shell/SettingsModal.vue`: `setGabor(patch, trigger?)` и `setRds(patch, trigger?)` прогоняют `resolveConflicts`, затем для одиночного контрола — `detectPreset`; клик по уже активной карточке пресета — no-op (`main:src/controller/settings.ts:404`); `onAccordionKey` игнорирует заголовок с `pointer-events: none`.
- Создать `src/__tests__/settings-semantics.test.ts`.
- Изменить `src/e2e/settings.spec.ts`: сценарии из шага 4.

**Правила (verbatim, не переосмысливать):**
```
peripheral/crowding: trigger 'peripheral' && peripheral → crowding.enabled=false;
                     trigger 'crowding' && crowding.enabled → peripheral=false;
                     иначе оба true → crowding.enabled=false.
!crowding.enabled → orthogonal=false, dynamic=false.
static/flicker:      trigger 'static' && !static → flicker=false;
                     иначе trigger 'flicker' && flicker → static=true;
                     иначе trigger=null && flicker → static=true.
rds:                 trigger 'rdsRandomizeVertical' && randomizeVertical → floating=false;
                     trigger 'rdsIsFloating' && floating → randomizeVertical=false;
                     иначе оба true → floating=false.
```
`detectPreset`: occlusion, binocular, peripheral, blitz, flicker — по полям из `main:src/store.ts:576-584`; иначе `custom`. Пересчёт идёт только в режиме `gabor` и только пока текущий пресет не `custom` (липкий `custom`, `main:src/controller/settings.ts:184,446`): ручная правка внутри `custom` не должна сама «прилипать» к шаблону. Клик по уже активной карточке — no-op.

**Шаги:**

- [ ] **Шаг 1.** Написать падающие unit-тесты: матрица `resolveConflicts` (все триггеры и значения, включая static/flicker в обе стороны), `detectPreset` (каждый шаблон распознаёт себя; любое отличие → `custom`; `flankerDistance=4` ломает binocular/peripheral/flicker).
- [ ] **Шаг 2.** Реализовать `resolveConflicts` и `detectPreset`; тесты зелёные.
- [ ] **Шаг 3.** Привязать в `SettingsModal`: смена контрола пересчитывает пресет; клик по активной карточке ничего не делает; применение пресета не пересчитывается.
- [ ] **Шаг 4.** E2E: (a) Flicker on → Static off → оба off; (b) ручная смена flash duration → активна карточка `custom`; (c) клик по активной карточке не меняет ручные правки; (d) `#row-flicker` при `static=false` имеет `opacity: 0.5` и `disabled` (закрывает слепоту гейта к inline-стилям).
- [ ] **Шаг 5.** Проверка: `npm run type-check`, unit, settings e2e; `capture settings-gabor` + `diff --scope "#settings-modal"` — пиксели 0, вид не изменился; `npm run audit:css`.
- [ ] **Шаг 6.** Коммит: `fix(settings): restore preset detection and conflict resolution`.

**Границы:** пороги, тайминги и лестницы не меняются; меняются только производные флаги настроек. Ядро трогается только этими двумя чистыми функциями (решение 11 дизайна).

---

### Задача 3c: Шаблон пресета при загрузке и входе в Gabor

`main` переприменяет шаблон активного пресета при загрузке (`main:src/store.ts:493`) и когда вкладка Gabor становится активной (`main:src/controller/settings.ts:224`, `updatePresetUI`). У нас шаблон применяется только по клику на карточку, поэтому дефолтное дерево (`preset='occlusion'` + `hardware.anaglyph=true`) и возврат из RDS (режим принудительно ставит `anaglyph=true`) дают `custom` после первой же ручной правки. Ревью 3b подтвердило: это вне границ 3b, но наследуется задачами 4–6.

**Файлы:**
- Изменить `src/core/settings/presets.ts`: `export function restorePreset(settings: SettingsV2): SettingsV2` — `preset === 'custom' ? settings : applyPreset(settings, settings.gabor.preset)`.
- Изменить `src/app/useSession.ts`: инициализация `settings` через `restorePreset(settingsRepository.load())`; в `setMode` до early-return при `next === mode.value`: если `next === 'gabor'`, применить `restorePreset(settings.value)` через `updateSettings`.
- Изменить `src/e2e/settings.spec.ts`: сценарии из шага 3.
- Тест: `src/__tests__/settings-semantics.test.ts` (дополнить).

**Шаги:**

- [ ] **Шаг 1.** Unit RED: `restorePreset` не трогает `custom`; применяет `occlusion` к дереву с `anaglyph=true` (становится `false`); идемпотентен; не меняет `sessionLimit`/`timerLimitMinutes` (они не входят в шаблон).
- [ ] **Шаг 2.** Реализовать `restorePreset` и привязку в `useSession`; unit зелёные.
- [ ] **Шаг 3.** E2E: (a) сменить лимит сессий (не шаблонное поле) → карточка остаётся `occlusion`, не `custom`; (b) Gabor → RDS → Gabor → шаблон восстановлен (`anaglyph` снова по шаблону), пресет не `custom`; (c) `custom` переживает переключение режимов.
- [ ] **Шаг 4.** Проверка: `npm run type-check`, unit, settings e2e; `capture settings-gabor` + `diff --scope "#settings-modal"` — пиксели 0; `npm run audit:css`.
- [ ] **Шаг 5.** Коммит: `fix(settings): reapply the active preset template on load and gabor entry`.

**Границы:** шаблоны и пороги не меняются; меняется только момент их применения.

---

### Задача 4: Настройки — Gabor & Complexity

**Файлы:**
- Изменить: `src/ui/components/shell/SettingsModal.vue` — блок `main:index.html` строки 371–488 (до `Group: Synoptophore`).

**Интерфейсы:**
- `select-permanent-cross` → `gabor.permanentCross`; `select-low-contrast` → `gabor.lowContrast`; `select-dynamic-level-drift` → `gabor.dynamicLevelDrift`; `select-density-variance` → `gabor.densityVariance`; `select-shape-variance` → `gabor.shapeVariance`; `select-peripheral` → `gabor.peripheral`; `select-crowding` → `gabor.crowding.enabled`; `select-crowding-mode` → `gabor.crowding.mode`; `select-flanker-distance` → `gabor.crowding.flankerDistance`; `select-orthogonal-flankers` → `gabor.crowding.orthogonal`; `select-dynamic-flankers` → `gabor.crowding.dynamic`.
- Строки `#row-crowding-mode`, `#row-flanker-distance`, `#row-orthogonal`, `#row-dynamic` при `crowding.enabled === false` гасятся, а не скрываются: `opacity: 0.5`, `pointer-events: none`, `disabled`, как `disableRow` в `main` (проверено на живом эталоне).

**Шаги:**

- [ ] **Шаг 1.** `diff.mjs --states settings-bottom` (шторка прокручена вниз). Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести блок 372–528 дословно и привязать перечисленные контролы.
- [ ] **Шаг 3.** Зависимые строки гасить теми же inline-стилями и `disabled`, что `disableRow` в `main` (`opacity: 0.5`, `pointer-events: none`), не скрывать.
- [ ] **Шаг 4.** Проверка: `diff.mjs --states settings-bottom` — 0; `npx playwright test src/e2e/settings.spec.ts` — зелёные; скриншот `settings-bottom` с языком `ru` без обрезанных подписей.
- [ ] **Шаг 5.** Коммит: `feat(ui): restore the crowding and gabor complexity rows`.

---

### Задача 5: Настройки — Synoptophore и Stereogram

**Файлы:**
- Изменить: `src/ui/components/shell/SettingsModal.vue` — строки 489–695 (synop-группа из адаптера, аккордеоны 5 и 6).

**Интерфейсы:**
- `select-pull-speed` → `synop.pullSpeed` (1500/2500/4000); `select-target-type` → `synop.targetType`; `select-target-size` → `synop.targetSize` (65/45/30); `select-synop-lazy-grid` → `synop.lazyGrid`; `select-synop-strong-grid` → `synop.strongGrid`; `select-synop-flicker` → `synop.flicker`; `select-synop-lock-y` → `synop.lockVertical`; `select-synop-lock-x` → `synop.lockHorizontal`.
- `select-rds-start-disparity` → `rds.startDisparity` (8/6/4/2/1); `select-rds-dot-size` → `rds.dotSize` (2/4/6); `select-rds-density` → `rds.density` (0.35/0.5/0.65); `select-rds-autonext` → `rds.autoAdvance`; `select-rds-permanent-cross` → `rds.permanentCross`; `select-rds-dynamic` → `rds.dynamic`; `select-rds-randomize-vertical` → `rds.randomizeVertical`; `select-rds-floating` → `rds.floating`; `select-rds-float-speed` → `rds.floatSpeed`.
- `#row-rds-floating-speed` виден только при `rds.floating === true`.

**Шаги:**

- [ ] **Шаг 1.** `diff.mjs --states settings-synop,settings-rds`. Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести блоки 529–698 дословно и привязать контролы из интерфейсов.
- [ ] **Шаг 3.** Проверка: `diff.mjs --states settings-synop,settings-rds` — 0; переключение вкладок меняет `system.mode` и переживает перезагрузку (`npx playwright test src/e2e/settings.spec.ts`).
- [ ] **Шаг 4.** Коммит: `feat(ui): restore the synoptophore and stereogram settings groups`.

---

### Задача 5b: Замки осей синоптофора и тестовые пробелы

`normalizeSettings` при обоих включённых замках всегда гасит вертикальный, поэтому при включённом горизонтальном клик по вертикальному — мёртвый, а при включённом вертикальном клик по горизонтальному работает. Это тот же класс, что уже убран для периферии/скученности и Static/Flicker (решение 12): инвариант «один замок» сохраняется, но побеждает последний включённый. Плюс два пробела из ревью Task 5: тест `lazyGrid` кликает уже активную «Off» (регресс On/Off не поймает), а персистентность `floatSpeed` после перезагрузки не проверена.

**Файлы:**
- Изменить `src/core/settings/conflicts.ts`: добавить `SettingTrigger` значения `'synopLockY' | 'synopLockX'`; правила: trigger `synopLockY` && lockVertical → lockHorizontal=false; trigger `synopLockX` && lockHorizontal → lockVertical=false; иначе оба true → lockVertical=false (fallback, как normalize).
- Изменить `src/ui/components/shell/SettingsModal.vue`: пилюли `select-synop-lock-y` / `select-synop-lock-x` передают свои триггеры.
- Дополнить `src/__tests__/settings-semantics.test.ts` и `src/e2e/settings.spec.ts`.

**Шаги:**

- [ ] **Шаг 1.** Unit RED: матрица замков (каждый триггер, обе стороны, fallback, сохранение чужих полей).
- [ ] **Шаг 2.** Реализовать триггеры и привязку; unit зелёные.
- [ ] **Шаг 3.** E2E: X on → Y on → X выключен; Y on → X on → Y выключен; `lazyGrid` — клик по `true`, после reload «On»; `floatSpeed` переживает reload.
- [ ] **Шаг 4.** Проверка: `npm run type-check`, unit, settings e2e; `diff --scope "#settings-modal"` — новых пиксельных расхождений нет (остаётся только полоса аккордеона 4); `npm run audit:css`.
- [ ] **Шаг 5.** Коммит: `fix(settings): let the last synoptophore axis lock win`.

**Границы:** инвариант «один замок» не меняется; `normalizeSettings` остаётся fallback-ом для загрузки.

---

### Задача 6: Binocular 3D Setup и калибровка

**Файлы:**
- Изменить: `src/ui/components/shell/SettingsModal.vue` — строки 699–795 и класс `calibration-mode`.
- Изменить: `src/app/useSession.ts` — только там, где калибровка пишет в поля режима (см. интерфейсы).
- Изменить: `scripts/audit/skin/states.mjs` — в состоянии `calibration` зеркалить `preset: 'binocular'` (и зависимые поля) в `gnf.settings.v2`, иначе фикстура снимает не тот пресет, что эталон.

**Интерфейсы:**
- `select-anaglyph` → `hardware.anaglyph`; `select-red-side` → `hardware.redEyeSide`; `select-lazy-side` → `hardware.lazyEyeSide`.
- `#range-strong-attenuation` (10–100, шаг 5) ↔ `hardware.strongEyeContrastFactor` (0.1–1.0): `percent = round(factor * 100)`, `factor = percent / 100`. В режиме `synoptophore` та же строка пишет в `synop.strongEyeContrastFactor` — поведение `main` сохраняется.
- `select-fusion-lock` → `gabor.fusionLock`.
- Слайдеры калибровки: `#slider-left-r` → `hardware.calibrators.r` (или `synopCalibrators.r` в режиме синоптофора), `#slider-right-g` → `.g`, `#slider-right-b` → `.b`; диапазон 0–255; значения выводятся в `#val-calib-r`, `#val-calib-g`, `#val-calib-b` в формате `main` (`R: N`).
- `#btn-fusion-test` открывает тот же оверлей калибровки, что сейчас (`fusionTestActive`), но шторка получает класс `calibration-mode`.
- Кнопки `.nudge-btn`: pointerdown сразу меняет значение на `data-nudge-step` в направлении `data-nudge-dir` с ограничением по `min`/`max`; удержание 350 мс включает автоповтор каждые 45 мс; pointerup/pointerleave снимают таймеры; Enter/Space — один шаг. После изменения — `input`-событие слайдера.
- `#anaglyph-settings-panel`: всегда `display: block`; при `!hardware.anaglyph && mode` не `synoptophore`/`rds` — `opacity: 0.4`, контролы `disabled`, `.pill-group` `pointer-events: none`; иначе `1`/`auto`.
- `#accordion-header-4`: при `!hardware.anaglyph` и пресете `occlusion`/`blitz` вне синоптофора/RDS — `opacity: 0.35`, `pointer-events: none`, `tabindex=-1`, контент закрыт, стрелка без `active`; иначе `1`/`auto`/`tabindex=0`.

**Шаги:**

- [ ] **Шаг 1.** `diff.mjs --states calibration`. Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести блок 699–795 дословно: строки анаглифа, стороны красного и ленивого глаза, баланс сильного глаза, fusion lock, панель `#anaglyph-settings-panel` с тремя слайдерами и кнопкой теста.
- [ ] **Шаг 3.** Привязать контролы и реализовать `calibration-mode`: класс на `#settings-modal`, скрытие лишних строк — существующим CSS, без новых правил.
- [ ] **Шаг 3a.** Реализовать гашение панели анаглифа и заголовка аккордеона 4 по правилам из «Интерфейсов»; проверить, что закрытый аккордеон нельзя открыть кликом и с клавиатуры.
- [ ] **Шаг 4.** Реализовать `.nudge-btn` (мгновенный шаг, автоповтор 350/45 мс, клавиатура) и связку процентов с коэффициентом, включая выбор поля по режиму.
- [ ] **Шаг 5.** Проверка: `diff.mjs --states calibration` — 0.
- [ ] **Шаг 6.** Тест: `src/e2e/calibration.spec.ts` — клавиша `#btn-fusion-test` открывает калибровку, лишние строки скрыты, «+» на `#range-strong-attenuation` даёт ровно +5 %, значение не превышает 100 %, ползунок в режиме синоптофора пишет в `synopCalibrators`, `Esc` закрывает. Вернуть покрытие fusion-теста, снятое в задаче 3: `panel--translucent` и реальная отрисовка арены (`paintedPixels > 5000`).
- [ ] **Шаг 7.** Коммит: `feat(ui): restore the calibration panel and 3d setup group`.

---

### Задача 6b: Атрибуты контейнера, переживающие смену режима

В `main` DOM статичен: `view-controller` пишет `#container[data-level]`, а счётчик габора/RDS пишет `#score-text[data-warning-active="false"]`. После переключения в синоптофор атрибуты остаются — поэтому эталоны `settings-synop` и `calibration` несут `data-level="1"` и `data-warning-active="false"` от габорного запуска. Наш реактивный шелл в синоптофоре разрешает их в `undefined` и снимает, давая две лишние строки в полном диффе.

**Файлы:** `src/app/useSession.ts` (селектор уровня и «последний» атрибут предупреждения), `src/ui/components/shell/Arena.vue`, `src/ui/components/shell/ScoreBoard.vue`, e2e настроек/калибровки.

**Правила:**
- `#container[data-level]` = `rdsLevel` в RDS, иначе `gaborLevel` (включая синоптофор) — как `main:src/ui/view-controller.ts:161`.
- `#score-text[data-warning-active]`: `"true"` пока предупреждение активно; `"false"` при каждой отрисовке счётчика габора/RDS; в синоптофоре без предупреждения значение не трогается (если габор/RDS ещё не рисовались — атрибута нет). Это воспроизводит историю, а не «всегда false».

**Шаги:**

- [ ] **Шаг 1.** E2E RED: загрузка в габоре → переключение в синоптофор → `#container[data-level="1"]`, `#score-text[data-warning-active="false"]`.
- [ ] **Шаг 2.** Реализовать селектор уровня и сохранение атрибута; тесты зелёные.
- [ ] **Шаг 3.** Проверка: `capture settings-synop,calibration` + полный `diff` — эти две строки исчезли; пиксели 0; `npm run audit:css`.
- [ ] **Шаг 4.** Коммит: `fix(ui): keep container attributes across mode switches`.

**Границы:** атрибуты — контракт CSS `main`; значения берутся из существующих ref'ов, новые клинические вычисления не вводятся.

---

### Задача 7: Дашборд

**Файлы:**
- Заменить: `src/ui/components/shell/StatsModal.vue` — строки 850–962.
- Удалить или переписать: `ProgressChart.vue`, если разметку графика даёт `main`.
- Изменить: `src/e2e/dashboard.spec.ts` под новые селекторы.

**Интерфейсы:**
- Данные остаются из `dashboard` в `useSession()`: профили, сессии по режимам, активный профиль.
- Разметка: `#stats-modal` целиком, включая `#select-active-profile`, `#form-add-profile`, `#btn-delete-profile`, `#btn-export-csv`, `#btn-import-csv`, `#btn-clear-history`, табы `#tab-gabor|synop|rds`, контейнеры графиков и лидерборды.
- График: `main` рисует SVG в `#progress-chart-container`; порт функции переносится в `src/ui/charts/progress-chart.ts` с сигнатурой `renderProgressChart(container: HTMLElement, points: { value: number }[], emptyText: string): void`.
- Три графика: Gabor (контраст, `#progress-chart-container`), Synoptophore (призменные диоптрии, `#synop-chart-container`), RDS (диспаратность, `#rds-chart-container`) — порт рендереров из `main:src/ui/screen.ts:33-200`; структура SVG (линии, круги, подписи) обязана совпасть с эталоном.
- Лидерборды: порт `updateLeaderboard` / `updateSynopLeaderboard` / `updateRdsLeaderboard` и `getCompactPresetLabel` из `main:src/ui/screen.ts:375-560`, тексты и форматирование — из словаря.
- **R3:** до задачи 8 удаление профиля и очистка истории работают двухкликовым подтверждением, как в текущем шелле; задача 8 переводит их на `askConfirm`.

**Шаги:**

- [ ] **Шаг 1.** `diff.mjs --states stats`. Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести разметку 850–962 дословно.
- [ ] **Шаг 3.** Перенести отрисовку графика и лидербордов, сохранив тексты и форматирование из `main`.
- [ ] **Шаг 4.** Проверка: `diff.mjs --states stats` — 0; `npx playwright test src/e2e/dashboard.spec.ts` — зелёные (профили, CSV, табы).
- [ ] **Шаг 5.** Коммит: `feat(ui): restore the legacy dashboard`.

---

### Задача 7b: Импорт CSV — совместимость и отказ

`main` выгружал CSV с локализованными заголовками (`csvHeaders`, в `ru` — «Дата,Режим,…»), а импортировал только по английским именам (`Date`, `Score/Total`, …), поэтому его собственный русский экспорт не читался. Новый экспорт использует канонические английские заголовки (решение 12) и сам с собой сходится. Но при импорте **старого русского файла** парсер ищет английские имена, получает пустые ячейки и молча создаёт сессии «0/0, контраст 50%, дата = сейчас» — это порча данных, а не ошибка. Ревью Task 7 зафиксировало это как Important.

**Файлы:** `src/core/dashboard/session-csv.ts`, `src/__tests__/session-csv.test.ts`, `src/ui/components/shell/StatsModal.vue` (обработать результат; сообщения — в задаче 8).

**Правила:**
- Карта заголовков: канонические английские; плюс русские алиасы из `main:public/i18n/ru.json → csvHeaders` (точные строки, 19 колонок).
- Нераспознанный набор заголовков → `{ sessions: [], error: 'headers' }`, ни одной сессии. Строка без разбираемой `Date` пропускается, как в `main`. Ноль валидных строк → `error: 'empty'`.
- API возвращает результат с ошибкой (`sessions`, `error`), а не голый массив; существующие вызовы и тесты обновляются.
- UI до задачи 8 не показывает диалог, но и не добавляет мусор: при ошибке — ничего.

**Шаги:**

- [ ] **Шаг 1.** Unit RED: русский файл-фикстура парсится в те же значения; английский round-trip сохраняется; неизвестные заголовки → `error: 'headers'` и 0 сессий; строка без даты пропускается; пустой файл → `error: 'empty'`.
- [ ] **Шаг 2.** Реализовать алиасы и результат; unit зелёные.
- [ ] **Шаг 3.** Обновить `StatsModal` под новый результат (без диалогов), dashboard e2e остаётся зелёным; добавить e2e: импорт русского файла даёт те же 3 сессии, мусорный файл не добавляет ничего.
- [ ] **Шаг 4.** Проверка: type-check, unit, dashboard e2e; `#stats-modal` 0/0 не меняется.
- [ ] **Шаг 5.** Коммит: `fix(csv): parse legacy Russian headers and reject unknown files`.

**Границы:** формат выгрузки не меняется (канонические английские заголовки); меняется только приём файлов и отказ от порчи.

---

### Задача 8: Руководство и диалоги

**Файлы:**
- Заменить: `src/ui/components/shell/InfoModal.vue` — строки 826–849.
- Создать: `src/ui/components/shell/DialogHost.vue` — разметка `#custom-alert-modal` и `#custom-confirm-modal` (строки 801–825).
- Изменить: `src/app/useSession.ts` — небольшой сервис диалогов (см. интерфейсы).

**Интерфейсы:**
- `useSession()` добавляет: `dialog: Ref<{ kind: 'alert' | 'confirm'; title: string; text: string } | null>`, `showAlert(title: string, text: string): void`, `askConfirm(title: string, text: string): Promise<boolean>`, `resolveDialog(value: boolean): void`.
- Дашборд вызывает `askConfirm(t('msgConfirmDelete'), ...)` вместо «двух кликов»; результат тот же, что раньше.
- `#info-modal` заполняется HTML из словаря (`info-gabor-list`, `info-synop-list`, `info-rds-list`, `info-safety-list`) через `v-html`, как в `main`.
- Молчаливые отказы дашборда переводятся на диалоги: пустое/повторяющееся имя профиля (`msgNameEmpty` / `msgNameExists`), попытка удалить последний профиль (`msgLastProfile`), результат импорта CSV (`msgImportSuccess` / `msgImportError`) и очистка истории.
- Тест руководства `opens the clinical handbook` (`#btn-info`) был снят в задаче 7 и возвращается здесь.
- Эталонные состояния задают точные сценарии: `alert` — сабмит `#form-add-profile` с пустым именем; `confirm` — первый клик по `#btn-clear-history`; `info` — клик по `#btn-info`. Эти же действия должны открывать диалоги в новом шелле, иначе состояния не снимутся.

**Шаги:**

- [ ] **Шаг 1.** `diff.mjs --states info,alert,confirm`. Ожидание: FAIL.
- [ ] **Шаг 2.** Перенести разметку руководства и обоих диалогов дословно.
- [ ] **Шаг 3.** Реализовать сервис диалогов и перевести удаление профиля и очистку истории на него.
- [ ] **Шаг 3a.** Перевести на диалоги молчаливые отказы дашборда (имя профиля, последний профиль, импорт CSV); вернуть e2e руководства (`#btn-info` открывает `#info-modal` с содержимым из словаря).
- [ ] **Шаг 4.** Проверка: `diff.mjs --states info,alert,confirm` — 0; `npx playwright test src/e2e/dashboard.spec.ts` — зелёные, включая подтверждение удаления и сообщения импорта.
- [ ] **Шаг 5.** Коммит: `feat(ui): restore the handbook and legacy dialogs`.

---

### Задача 8b: Подтверждение импорта CSV

`main` перед записью спрашивал «Импортировать {count} сессий в профиль «{name}»?» (`msgImportConfirm`), а новый шелл пишет сразу и сообщает результат постфактум. Импорт необратимо добавляет сессии в историю активного пациента, поэтому подтверждение — не косметика. Ревью Task 8 признало это долгом, обязательным к закрытию.

**Файлы:** `src/app/useDashboard.ts` (разделить разбор и запись), `src/ui/components/shell/StatsModal.vue`, `src/e2e/dashboard.spec.ts`.

**Интерфейсы:**
- `previewCsv(text): { sessions, error }` — только разбор, без записи.
- `applyImport(sessions): { imported }` — запись с дедупликацией.
- UI: файл выбран → `previewCsv`; ошибка → алерт `msgImportError`; сессии есть → `askConfirm(msgImportConfirm` с `{count}` и именем профиля`)`; «Да» → `applyImport` + `msgImportSuccess`; «Нет» → ничего не пишется.

**Шаги:**

- [ ] **Шаг 1.** Unit: preview не пишет; apply пишет и дедуплицирует; ошибки разбора не доходят до apply.
- [ ] **Шаг 2.** Реализовать разделение и подтверждение в UI.
- [ ] **Шаг 3.** E2E: выбор файла открывает confirm с числом и именем; «Нет» — история не меняется; «Да» — добавляются сессии и показывается успех.
- [ ] **Шаг 4.** Проверка: type-check, unit, dashboard e2e; паритет состояний не меняется.
- [ ] **Шаг 5.** Коммит: `fix(dashboard): confirm csv import before writing`.

---

### Задача 9: Удаление нового и приёмка

**Файлы:**
- Изменить: `src/ui/components/shell/AppShell.vue` — убрать баннер, собственный щит поворота и оверлей-обёртку.
- Изменить: `src/app/useSession.ts` — убрать `completionReason`, если он больше нигде не используется.
- Удалить: неиспользуемые компоненты и стили, оставшиеся от нового шелла.
- Создать: `docs/research/2026-11-28-skin-parity.md`.

**Шаги:**

- [x] **Шаг 1.** Удалить баннер завершения, `#shell-rotate`, `#shell-root`, `data-feedback` и прочие новые идентификаторы; завершение показывается как в `main` (`Reset Session` + `victory-pulse`).
- [x] **Шаг 1a.** Портал диалогов: фокус-ловушка Tab внутри открытого диалога и `aria-hidden="true"` на `#app-wrapper` с возвратом при закрытии, как в `main:src/ui/modal.ts`. Закрытие — фейд `modal-open` 300 мс и возврат фокуса на кнопку-триггер. Общий механизм для всех модалок, не по одному компоненту; единственный владелец `body.modal-is-open`.
- [x] **Шаг 1b.** Все модалки присутствуют в DOM постоянно, как в `main`, в порядке `settings`, `alert`, `confirm`, `info`, `stats`; служебный `div.shell-layer` удаляется, клик по фону ничего не закрывает (в `main` его нет). Открытие меняет только класс `modal-open`, закрытие — фейд, без размонтирования. Компоненты получают `open` и watch на него (фокус, прокрутка, twemoji), вместо монтирования по требованию.
- [x] **Шаг 2.** `grep`-проверка: `#shell-` в `src` и `styles.css` отсутствует; `npm run audit:css` — код 0 (14 модулей совпадают с `a77e82e:styles.css`, в `src/ui` нет ни одного `<style>`).
- [x] **Шаг 3.** Полный прогон: `npm run type-check`, `npx vitest run`, `npx playwright test`, `npm run build`.
- [x] **Шаг 3a.** `diff.mjs`: в полном прогоне (без `--scope`) состояние, снятое только с одной стороны, — ошибка с ненулевым кодом, а не `note` (R17); при `--scope` поведение прежнее.
- [x] **Шаг 4.** Снять все состояния: `capture.mjs --states all --out docs/research/skin/cur`; `diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur` → 0 необъяснённых расхождений по всему `body` (без `<script>`); `--scope` здесь не используется: модалки уже перенесены в задачах 3–8. Единственное разрешённое расхождение — данные сессии в `completed` (счёт, этап, скорость): кадр вне полосы счёта обязан совпасть попиксельно, DOM — кроме `data-level` (решение 9 дизайна).
- [x] **Шаг 5.** Написать отчёт `docs/research/2026-11-28-skin-parity.md`: таблица экранов, результат сравнения, остаток расхождений с причиной (например, другие тестовые данные).
- [x] **Шаг 6.** Обновить `docs/todo.md`, `docs/changelog.md`, `docs/README.md`.
- [x] **Шаг 7.** Коммиты: `refactor(ui): drop the redesigned shell leftovers` и `docs: record the skin parity report`.

---

### Задача 10: Адаптивная подгонка арены под калибровочную шторку

Решение 13 дизайна. На эталоне 1280×900 шторка перекрывает арену на ~19 px — это задумка `main`. На меньшей эффективной высоте (масштаб Windows/зум) арена прижата ниже и перекрытие вырастает до 60–80 px, обрезая нижние угловые маркеры. Нужно: при открытии L/R-теста, если естественное перекрытие больше эталонного, уменьшить и прижать арену к верху так, чтобы она встала над шторкой с зазором; на эталонном вьюпорте — ничего не менять.

**Файлы:**
- Создать `src/ui/calibration-fit.ts` — измерение и применение/снятие инлайн-размеров.
- Изменить `src/ui/components/shell/AppShell.vue` — вызов при `fusionTestActive` и `resize`, снятие при закрытии/размонтировании.
- Изменить `src/ui/components/shell/Arena.vue` или `useSession` — только если нужно пересчитать буфер canvas после смены размера (`session.resize()` уже есть).
- Дополнить `src/e2e/calibration.spec.ts`.

**Правила:**
- Работает только при открытом L/R-тесте (`#settings-modal.calibration-mode`).
- Измерить `#settings-modal .modal-content` (top), `#workspace` (top), `#container` (rect) после снятия прошлых инлайн-стилей и раскладки.
- Если `container.bottom − sheet.top ≤ 24`, ничего не делать (на 1280×900 перекрытие ~19–20, паритет не меняется; порог 24 берётся с запасом на метрики шрифта).
- Иначе `available = sheet.top − workspace.top − 16` (минимум 140): задать `#container` инлайн `width/height = available px` и `alignSelf = 'flex-start'`, затем вызвать `session.resize()`; после закрытия или `resize` — снять инлайн-стили и пересчитать.
- Никаких новых CSS-правил; `npm run audit:css` остаётся зелёным.

**Шаги:**

- [ ] **Шаг 1.** E2E RED при вьюпорте 1280×820: открыть калибровку, показать, что низ арены уходит под шторку (или маркеры обрезаны).
- [ ] **Шаг 2.** Реализовать фит и пересчёт canvas; тест зелёный.
- [ ] **Шаг 3.** E2E: при 1280×820 низ арены выше шторки минимум на 8 px и ширина меньше 420; при 1280×900 инлайн-стилей нет (паритет); после закрытия стили сняты, арена вернулась к 420; при ресайзе пересчитывается.
- [ ] **Шаг 4.** Проверка: `capture --states calibration` при 1280×900 — 0 DOM/0 px; скриншоты 1280×820 и 1920×830 без обрезки маркеров; type-check, unit, e2e калибровки.
- [ ] **Шаг 5.** Коммит: `fix(ui): fit the arena above the calibration sheet`.
