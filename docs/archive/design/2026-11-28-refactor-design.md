# GaborNeuroFit — проект рефакторинга (design)

> **Архив.** Документ описывает прошлое состояние проекта и не является инструкцией. Актуальное — [../../README.md](../../README.md).

Дата: 2026-11-28
Статус: на согласовании
Ветка: `dev` (main не трогаем)
Автор: инженерная сессия по живой проверке приложения

---

## 1. Зачем это делается

Приложение работает, но состояние принадлежит двум владельцам одновременно: старому DOM-слою (`app.ts`, `ViewController`, контроллеры с прямыми `getElementById`) и Vue/Pinia. Следствия, подтверждённые запуском 2026-11-28:

- одна и та же кнопка Start имеет два обработчика и два источника текста («Старт вспышки» на скрытой кнопке, «Start» на видимой);
- клик по Vue-Start в Synoptophore переводит FSM в `align`, но UI не синхронизируется: занавес закрыт, мишени не видны;
- выбор пресета «3D Flicker» меняет `Store`, но модалка показывает прежние значения (анаглиф/краудинг остаются `Off`);
- «Reset Session» в Gabor и RDS запускает новый стимул вместо сброса; в Synoptophore кнопка отправляет событие без слушателя;
- при удалении старой модалки потеряны реальные функции: L/R Alignment Test, выбор ведущего/ленивого глаза, язык, стартовый уровень, Static/Flicker/Fusion Lock, synop-калибровка.

Цель — вернуть единственность источника истины и сделать поведение кнопок выводимым из состояния, а не размазанным по четырём местам. Клиническая логика (порог контраста, ступени, тайминги, рендер) должна остаться неизменной по поведению.

## 2. Что является успехом

1. Любое состояние интерфейса можно объяснить одной функцией от состояния сессии. Вопрос «почему кнопка серая» отвечается чтением `hud-model.ts` и теста к нему.
2. Ни один модуль ядра не обращается к DOM, `window`, `document`, `localStorage`, `AudioContext`, `canvas`.
3. Все тайминги стимула отменяемы одним вызовом `dispose()`; после переключения режима не остаётся «зомби»-колбэков.
4. Настройки читаются/пишутся одним объектом с версией и валидацией; битый `localStorage` не роняет приложение.
5. Паритет с `main` по функциям: все настройки и L/R Alignment Test доступны. Язык переключается.
6. `npm run type-check`, `npm test`, `npm run test:e2e` зелёные; визуальный паритет подтверждён эталонными скриншотами.

## 3. Что НЕ входит в задачу

- Изменение клинических алгоритмов: 1-up/3-down, пороги 0.01/0.05, окно 20 испытаний и 85 %, шаги уровней, частоты 10 Гц и 18 Гц, геометрия целей.
- Новые режимы тренировки, геймификация, «пакманы».
- Смена рендер-движков (`engine/*`) и аудио-синтеза (`engine/audio.ts`). Они используются как есть за портами.
- Смена репозитория и формата БД (кроме адаптера под порт).
- Редизайн внешнего вида. Стили переезжают, но визуал не переосмысливается.

## 4. Принятые решения (ADR-стиль)

### ADR-0001. Замена оболочки, а не постепенная миграция
Выбран вариант C из обсуждения: ядро выносится в чистый TS, Vue становится единственным владельцем UI, старый UI удаляется одним переключением после паритетной проверки. Отвергнуты: послойная миграция (долгая двойная правда) и вертикальные срезы по режимам (общая обвязка дольше живёт в двух видах).
Практика: во время разработки новый шелл доступен по `?shell=next`, старый остаётся дефолтом до задачи переключения. В production одновременно работает только один шелл.

### ADR-0002. FSM как чистая функция, а не класс с DOM
Три машины (`gabor`, `rds`, `synop`) описываются таблицей переходов и функцией `reduce(state, event) → { state, effects[] }`. Класс с таймерами и `classList` отвергнут: его нельзя протестировать без браузера.
XState отвергнут: для трёх машин с миллисекундными таймингами и уже написанной математикой он добавляет парадигму и вес, не решая ни одной нашей проблемы.

### ADR-0003. Время отделено от рендера
Семантика переходов принадлежит машине. Реальные часы принадлежат `Scheduler` (обёртка над `setTimeout`/`requestAnimationFrame` с отменой). Непрерывная анимация (10 Гц фликер, 18 Гц шум, плавное ведение) считается в rAF-цикле как функция от времени и текущего состояния, но не порождает переходов. Переход «вспышка закончилась» планируется одним отложенным событием.
Следствие: пауза — это остановка часов, а не набор флагов в контроллере.

### ADR-0004. Настройки — один версионированный объект
`SettingsV2` с полем `version`, Zod-схемой, границами и миграциями из 40 legacy-ключей. Отдельно — runtime-состояние сессии (счёт, порог, история), которое не персистится.
Отвергнуто: сохранение 40 ключей по отдельности (невозможно валидировать и мигрировать).

### ADR-0005. Паритет с main по функциям
Все настройки, существовавшие в `main`, возвращаются в Vue-модалку, включая L/R Alignment Test. «Мы это не используем» не принимается как основание для удаления: решение принимает владелец продукта, а не миграция.

### ADR-0006. Приёмка по трём уровням
1. Unit (Vitest): машины, лестница контраста, схема настроек и миграции, `hud-model`.
2. E2E (Playwright): три режима, настройки, пауза, сброс, язык, Fusion Test, отсутствие ошибок в консоли.
3. Визуальные эталоны: скриншоты ключевых экранов до/после, сравнение глазами + попиксельный допуск для статичных участков.

### ADR-0007. Язык интерфейса — через vue-i18n, без хардкода
Строки только из `public/i18n/{en,ru}.json`. Тест паритета ключей обязателен. Английские литералы в компонентах запрещены (кроме технических `aria-*`, если они не переводятся).

## 5. Целевая архитектура

### 5.1 Слои и правило зависимостей

```
ui/        Vue-компоненты, Pinia только для UI-состояния (модалки, табы)
  ↓
app/       composables: связывают ядро, порты и Pinia
  ↓
core/      чистый TS: типы, настройки, FSM, психометрия, hud-model
  ↓ (только через интерфейсы)
ports/     RenderPort, AudioPort, RepositoryPort, ClockPort, StoragePort
  ↑
adapters/  canvas, audio, localStorage, repository — единственное место с DOM/API
engine/    существующие рендеры и синтез (не менять, кроме обёрток)
```

Правило: `core` не импортирует ничего из `ui`, `app`, `adapters`, `engine`. Проверяется тестом-линтером на импорты (см. задачу 1).

### 5.2 Структура файлов

```
src/
  core/
    types/
      clinical.ts          доменные литералы (AppMode, EyeSide, пресеты, режимы)
      settings.ts          SettingsV2 + секции
      runtime.ts           SessionSnapshot, TrialPhase, HudModel
      sessions.ts          записи сессий (перенос из types/clinical.ts)
    settings/
      schema.ts            zod-схема, границы, дефолты
      migrate.ts           legacy keys → SettingsV2
      repository.ts        чтение/запись через StoragePort, версия, ошибки
    fsm/
      machine.ts           createMachine: таблица + reduce + guards + effects
      gabor.machine.ts     фазы вспышки
      rds.machine.ts       фазы стереограммы
      synop.machine.ts     фазы вергенции
      effects.ts           типы эффектов (schedule, cancel, play, persist)
    psychometrics/
      gabor-staircase.ts   1-up/3-down + уровни + окно 20/15
      rds-staircase.ts     шаг диспаратности 1..8 + уровень 1..5
    hud/
      hud-model.ts         единая функция «состояние → модель кнопок»
      labels.ts            ключи i18n для кнопок и статусов
    session/
      session-runtime.ts   исполняет эффекты, владеет Scheduler, отдаёт snapshot
  ports/
    render.port.ts         GaborRenderer / RdsRenderer / SynopRenderer
    audio.port.ts          play(cue), setMuted, setMono
    repository.port.ts     сессии и профили
    storage.port.ts        get/set/remove
    clock.port.ts          now(), setTimeout, setInterval, rAF
  adapters/
    canvas/gabor.adapter.ts
    canvas/rds.adapter.ts
    canvas/synop.adapter.ts
    audio.adapter.ts
    storage.local.adapter.ts
    repository.adapter.ts
  app/
    useSession.ts          склейка: настройки + машина + runtime + порты
    usePause.ts            правила паузы и заморозки арены
    useHotkeys.ts          клавиатура/свайпы/удержание (нормализация ввода)
    usePersistence.ts      автосохранение настроек, миграция при старте
  ui/
    components/
      AppShell.vue
      TopBar.vue
      Arena.vue
      Curtain.vue
      FixationCross.vue
      ScoreBoard.vue
      ModeStatusBar.vue
      ControlsDock.vue
      modals/
        ModalHost.vue
        SettingsModal.vue
        SettingsSection.vue
        InfoModal.vue
        StatsModal.vue
        AlertDialog.vue
        ConfirmDialog.vue
        FusionTestOverlay.vue
    stores/
      ui.store.ts          открытые модалки, активный таб, фокус
    i18n/
      index.ts
  engine/                  без изменений
```

### 5.3 Модель состояния

Разделяем три вещи, которые сейчас смешаны в `Store.state` (87 полей):

1. **SettingsV2** — то, что пользователь настроил и что переживает перезагрузку.
2. **SessionSnapshot** — то, что происходит сейчас: режим, фаза, счёт, порог, история, флаги паузы и завершения.
3. **UIState** — какие модалки открыты, какой таб активен, какая подсказка показана.

`AppState` из `types/clinical.ts` расформировывается: настройки → `SettingsV2`, счётчики и фазы → `SessionSnapshot`, `isPaused`/`isSessionCompleted` → явные поля снапшота, `currentLang`/`isMuted` → настройки.

### 5.4 FSM: Gabor

Состояния: `idle`, `cueing`, `exposing`, `awaiting`, `feedback`, `advancing`, `completed`.

| Из | Событие | Guard | В | Эффекты |
|---|---|---|---|---|
| idle | START | canStart | cueing | play(cue), schedule 180ms → CUE_DONE, заморозить кнопку |
| cueing | CUE_DONE | — | exposing | render(stimulus), schedule flashDuration → EXPOSURE_DONE |
| exposing | EXPOSURE_DONE | !static | awaiting | clearCanvas, cross(on) |
| exposing | EXPOSURE_DONE | static | awaiting | (стимул остаётся, rAF) |
| awaiting | ANSWER | — | feedback | staircase(apply), play(result), schedule 300ms → FEEDBACK_DONE, persist |
| feedback | FEEDBACK_DONE | milestone | completed | play(award), curtain(on) |
| feedback | FEEDBACK_DONE | autoAdvance | advancing | schedule 900ms → ADVANCE_DONE |
| feedback | FEEDBACK_DONE | !autoAdvance | idle | — |
| advancing | ADVANCE_DONE | — | cueing | play(cue) |
| completed | RESET | — | idle | resetSession |
| любой | ABORT | — | idle | cancelAll |

Инварианты (тесты):
- `awaiting` достижимо только из `exposing`;
- в `feedback` и `cueing` ответ игнорируется;
- `autoAdvance=false` не оставляет таймер;
- `RESET` из `completed` не запускает вспышку.

### 5.5 FSM: RDS

`idle → cueing(180ms) → exposing → awaiting → feedback(300ms) → advancing(900ms) → cueing`.
Отличие: цель рисуется сразу в `exposing`, ответ принимается только в `awaiting`, `Reset Session` в `completed` очищает сессию, а не запускает стереограмму.

### 5.6 FSM: Synoptophore

`idle → aligning → pulling → result` (результат — `success` или `slip`), затем `idle`.
- `aligning`: перетаскивание/стрелки двигают цель; `LOCK` при расстоянии < 3 px отклоняется (guard `isTooClose`).
- `pulling`: интервал `pullSpeed` сдвигает на 1 px к центру; `SLIP` считается как процент удержания.
- `pause` во время `pulling` не ставит на паузу, а завершает попытку как `slip` (клиническое правило сохраняется).
- `RESET` в `completed` действительно сбрасывает сессию.

### 5.7 hud-model: одно место для кнопок

```ts
export function buildHudModel(input: {
  mode: AppMode;
  phase: TrialPhase;
  settings: SettingsV2;
  session: SessionSnapshot;
  overlayOpen: boolean;
  locale: 'en' | 'ru';
}): HudModel
```

`HudModel`:
```ts
interface ButtonModel { labelKey: string; disabled: boolean; visible: boolean; }
interface HudModel {
  primary: ButtonModel;
  left: ButtonModel;
  right: ButtonModel;
  reset: ButtonModel;
  pause: ButtonModel;
  mute: ButtonModel;
  settings: ButtonModel;
  stats: ButtonModel;
  info: ButtonModel;
  hintKey: string | null;
}
```

Правила, которые сейчас размазаны, живут здесь и покрыты табличными тестами: «серая при auto-advance», «серая при static+awaiting», «Reset Session в completed», «нельзя ставить паузу в exposing», «Synoptophore: Lock Fusion только в aligning».

### 5.8 Пауза и модалки

Один компонент-провайдер `usePause`:
- открытие любой модалки → снимок «было на паузе», постановка на паузу, заморозка `Scheduler`;
- закрытие → восстановление ровно прежнего состояния;
- Fusion Test — отдельный оверлей: модалка становится прозрачной, арена остаётся живой, занавес скрыт, watermark скрыт;
- `Esc` закрывает верхний слой и восстанавливает паузу.

### 5.9 Настройки: схема

Разделы `SettingsV2` (полный список полей — в `03-settings-schema.md`, здесь верхний уровень):
`system { lang, muted, monoAudio }`, `hardware { anaglyph, redEyeSide, lazyEyeSide, strongEyeContrastFactor, calibrators { r, g, b }, synopCalibrators { r, g, b } }`, `gabor { preset, startLevel, sessionLimit, flashDuration, autoAdvance, stageAdvance, timerLimitMinutes, permanentCross, lowContrast, dynamicLevelDrift, densityVariance, shapeVariance, peripheral, crowding { enabled, mode, flankerDistance, orthogonal, dynamic }, static, flicker, fusionLock }`, `synop { pullSpeed, targetType, targetSize, lazyGrid, strongGrid, flicker, lockVertical, lockHorizontal, strongEyeContrastFactor }`, `rds { startDisparity, dotSize, density, autoAdvance, dynamic, randomizeVertical, floating, floatSpeed, permanentCross, sessionLimit }`.

Миграция: при старте читается `gnf.settings.v2`; если нет — собирается из legacy-ключей, валидируется, пишется, legacy-ключи остаются нетронутыми (страховка), затем игнорируются.

### 5.10 i18n

`vue-i18n` как единственный источник строк. Ключи кнопок (`btn.startFlash`, `btn.nextFlash`, `btn.reflash`, `btn.resetSession`, `btn.lockFusion`, `btn.slip`, `btn.startAlignment`, `btn.startStereogram`, `btn.nextStereogram`) добавляются в оба словаря. Тест паритета: множества ключей `en` и `ru` совпадают.

## 6. Этапы

| Этап | Результат | Проверка |
|---|---|---|
| 0. Страховка | baseline-скриншоты, зелёные тесты, зафиксированный список дефектов | `npm run type-check`, `npm test` |
| 1. Ядро: типы и настройки | `core/types`, `core/settings`, миграция, тесты | unit: схема, границы, миграция |
| 2. Ядро: психометрия | `gabor-staircase`, `rds-staircase`, паритет с текущей математикой | unit: таблицы значений из текущего кода |
| 3. Ядро: FSM и runtime | три машины, эффекты, `Scheduler`, fake clock | unit: все переходы и инварианты |
| 4. Порты и адаптеры | canvas/audio/repo/storage за интерфейсами | unit: адаптеры на фейках; smoke в браузере |
| 5. Новый шелл: Gabor | AppShell, TopBar, Arena, HUD, хоткеи, `?shell=next` | e2e: старт, ответ, авто-переход, пауза |
| 6. RDS и Synoptophore | обе машины в шелле | e2e: три режима |
| 7. Модалки | Settings (все поля), Stats, Info, Alert, Confirm | e2e + скриншоты |
| 8. Fusion Test | оверлей калибровки, drag-регулировка баланса | e2e + скриншот |
| 9. Переключение | новый шелл по умолчанию, старый за флагом | полный e2e |
| 10. Удаление legacy | `app.ts`, `ui/*`, `controller/*`, `store.ts`, старые сторы, мёртвый CSS | `type-check`, grep на `getElementById` |
| 11. Полировка | анимации занавеса/модалок, эталонные скриншоты | визуальная приёмка |

Критерии приёмки каждого этапа — в плане реализации, задачи 1–15.

## 7. Риски и как их снимаем

| Риск | Мера |
|---|---|
| Тайминги вспышки «поплывут» | fake clock в тестах; e2e-замер длительности через Performance API; ручная проверка 100/200/350 мс |
| Headless WebGL даёт ложные скриншоты | визуальные эталоны снимаются в headed Chromium, сравнение — только статичные зоны (HUD, модалки) |
| Потеря пользовательских настроек при миграции | миграция только читает legacy-ключи, пишет новый объект, старые не удаляет; тест на «старый localStorage → новые значения» |
| Расхождение переводов | тест паритета ключей + запрет литералов |
| Скрытые зависимости контроллеров от DOM | линтер импортов + grep в критериях этапа 10 |
| Регресс клинической логики | математика переносится с табличными тестами «вход → выход» из текущего кода, значения фиксируются до переписывания |

## 8. Что остаётся на усмотрение исполнителя

- Точные имена внутренних функций машин (кроме публичных сигнатур в плане).
- Разбиение `SettingsModal.vue` на секции, если файл превышает ~250 строк.
- Формат `aria-*` и порядок табов, если он не ломает текущий UX.
- Стиль анимаций занавеса в пределах согласованных длительностей.

## 9. Открытые вопросы (решаются по ходу, не блокируют)

1. Нужен ли экспорт настроек в файл (сейчас есть только CSV сессий). Решение по умолчанию: нет.
2. Хранить ли историю завершённых сессий в `SettingsV2` или только в репозитории. По умолчанию: только репозиторий.
3. Нужен ли `prefers-reduced-motion` для фликера. По умолчанию: нет, это клинический стимул, а не украшение.