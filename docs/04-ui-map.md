# Карта интерфейса

Соответствие «что видит пациент → какой компонент → какое состояние → какое действие». После рефакторинга это единственный документ, по которому можно найти, где живёт поведение элемента.

## 1. Экраны

| Экран | Компонент | Состояние | Действия |
|---|---|---|---|
| Оболочка | `AppShell.vue` | `SessionSnapshot`, `HudModel` | маршрутизация ввода |
| Верхняя панель | `TopBar.vue` | `HudModel.mute/pause/settings/stats/info` | mute, pause, открыть модалку |
| Арена | `Arena.vue` | `mode`, `phase`, размеры canvas | клик = primary, drag = ответ / вергенция |
| Занавес | `shell/Arena.vue` (`#calibration-curtain`) | `curtainActive` | — |
| Крест фиксации | `shell/Arena.vue` (`#cross`) | `permanentCross`, `crossState` | — |
| Счётчики | `ScoreBoard.vue` | `score`, `total`, `contrast`, `level`, `streak`, таймер | — |
| Статус режима | `ModeStatusBar.vue` | пресет/скорость, `hintKey` | — |
| Кнопки | `ControlsDock.vue` | `HudModel.primary/left/right/reset` | dispatch |
| Настройки | `shell/SettingsModal.vue` + `settings/*` | `SettingsV2`, активный таб | изменение настроек |
| Дашборд | `shell/StatsModal.vue` | профили, сессии | CSV, профили, табы |
| Руководство | `shell/InfoModal.vue` | i18n | — |
| Алерт / подтверждение | `shell/DialogHost.vue` (`custom-alert-modal`, `custom-confirm-modal`) | очередь диалогов | OK / Yes / No |
| Калибровка | `shell/SettingsModal.vue` (`calibration-mode`) + `settings/SettingsHardwareTab.vue` | `fusionTestActive`, `strongEyeContrastFactor` | drag вверх/вниз, закрыть |

## 2. Правила кнопок (реализуются в `core/hud/hud-model.ts`)

### Gabor

| Условие | Primary | Left / Right | Pause |
|---|---|---|---|
| `sessionCompleted` | «Reset Session», активна | скрыты/недоступны | недоступна |
| `paused` | недоступна | недоступны | доступна («Resume») |
| `phase = cueing / exposing / feedback` | недоступна | недоступны | недоступна |
| `phase = advancing` (авто-переход) | недоступна | недоступны | доступна |
| `phase = awaiting`, `static` | недоступна | **доступны** | доступна |
| `phase = awaiting`, `!static` | «Re-Flash», доступна | **доступны** | доступна |
| `phase = idle`, `total = 0` | «Start Flash» | недоступны | доступна |
| `phase = idle`, `total > 0` | «Next Flash» | недоступны | доступна |
| оверлей открыт | недоступна | недоступны | недоступна |

Требование владельца: кнопка «Next» не должна гореть, пока идёт авто-переход. Строка `phase = advancing` это и обеспечивает.

### RDS

| Условие | Primary | Left / Right |
|---|---|---|
| `sessionCompleted` | «Reset Session» | недоступны |
| `phase = awaiting` | недоступна («Next Stereogram» затемнена) | доступны |
| `phase = cueing / exposing / feedback / advancing` | недоступна | недоступны |
| `phase = idle`, `total = 0` | «Start Stereogram» | недоступны |
| `phase = idle`, `total > 0` | «Next Stereogram» | недоступны |

### Synoptophore

| Условие | Primary | Reset | Pause |
|---|---|---|---|
| `sessionCompleted` | «Reset Session» | недоступен | недоступна |
| `paused` | недоступна | недоступен | доступна («Resume») |
| `phase = idle` | «Start Alignment» | недоступен | доступна |
| `phase = aligning` | «Lock Fusion» | доступен | доступна |
| `phase = pulling` | «Сорвалось (сброс)» | недоступен | недоступна: сведение нельзя поставить на паузу, срыв — только primary |

Кнопки направления скрыты во всех состояниях Synoptophore. Стрелка сброса следует `HudModel.reset` (как и остальные кнопки) и гаснет всюду, где гейт отказал бы движению: на паузе, в завершении, при открытой шторке и вне `aligning`.

## 3. Ввод

| Ввод | Действие |
|---|---|
| Клик по арене | primary; в `synoptophore.aligning` — манипуляция, тап без драга ничего не делает (и на завершённом блоке тоже) |
| Клик по Start | primary |
| `Space` / `Enter` | primary, если фокус не на другой кнопке |
| `←` / `A` / `Ф` | ответ «влево»; в `synoptophore.aligning` — шаг цели влево |
| `→` / `D` / `В` | ответ «вправо»; в `synoptophore.aligning` — шаг цели вправо |
| `↑`/`W`/`Ц`, `↓`/`S`/`Ы` | шаг цели по Y только в `synoptophore.aligning`; вне его молчат (в калибровке стрелки двигают сфокусированный слайдер) |
| Удержание стрелок/WASD | первый шаг сразу, затем 250 мс пауза и 20 Гц; только `synoptophore.aligning` без паузы и завершения |
| `H` / `Р` | Clinical Handbook |
| `C` / `С` | Patient Dashboard (`s`/`ы` шторку больше не открывают) |
| `,` / `Б` | Therapy Settings |
| `R` / `К` | сброс координат Synoptophore |
| `P` / `З` | пауза / продолжение |
| `M` / `Ь` | звук вкл/выкл |
| `Esc` | закрыть верхний слой, восстановить паузу |
| Свайп по арене | ответ, если горизонтальный, ≥ 45 px, ≤ 300 мс |

## 4. Оверлеи и пауза

| Оверлей | Арена | Пауза | Занавес | Watermark |
|---|---|---|---|---|
| Settings | заморожена | ставится | остаётся | виден |
| Stats / Info / Alert / Confirm | заморожена | ставится | остаётся | виден |
| Fusion Test | **жива** | ставится | снят | скрыт |
| Session completed | заморожена | не ставится | поднят | — |

Правило восстановления: закрытие оверлея возвращает ровно то состояние паузы, которое было до открытия.

Завершённый блок (лимит, мастерство, таймер Pomodoro) показывает занавес и замороженную арену;
в синоптофоре на выравнивании тап по арене не сбрасывает; в Gabor/RDS клик по арене сбрасывает
завершённый блок, как в `main` (pause/answer/target/drag в гейте `completed` выключены). Таймерное
завершение идёт без паузы сессии: рантайм ставится на паузу, а сброс снимает её через abort →
reset → resume.

## 5. Индикаторы

| Индикатор | Gabor | RDS | Synoptophore |
|---|---|---|---|
| Основная строка | Верно / Всего | Верно / Всего | Угол девиации (призма) |
| Бейджи | этап, контраст %, серия | этап, диспаратность px, серия | X/Y в px и Δ, счёт |
| Таймер Pomodoro | да | да | да |
| Прогресс-бар | — | — | процент удержания при `pulling` |

`1 Δ = 16 px` при рабочей дистанции 50–70 см — константа сохраняется.

## 6. Запреты

1. Компонент не читает состояние ядра напрямую и не смотрит на DOM-классы, чтобы решить, активна ли кнопка: только `HudModel`.
2. Компонент не вызывает `setTimeout` для клинических задержек.
3. Ни один обработчик не обновляет DOM напрямую (`innerHTML`, `classList`, `style.display` для логики).
4. Строки только через `t('key')`.
