# Архитектура

Целевая архитектура и правила, которые нельзя нарушать. Историческое обоснование проекта — в
[archive/design/2026-11-28-refactor-design.md](archive/design/2026-11-28-refactor-design.md)
(архив), принятые решения — в [decisions/](decisions/).

## 1. Слои и правило зависимостей

```
ui/         Vue-компоненты, Pinia только для UI-состояния (модалки, табы, фокус)
  ↓
app/        composables: связывают ядро, порты и Vue
  ↓
core/       чистый TS: типы, настройки, FSM, психометрия, hud-model
  ↓ только через интерфейсы
ports/      RenderPort, AudioPort, RepositoryPort, StoragePort, ClockPort
  ↑
adapters/   canvas, audio, localStorage, repository — единственное место с DOM и API браузера
engine/     рендеры и синтез; не меняются, вызываются только из adapters
```

Правило: `core` не импортирует `ui`, `app`, `adapters`, `engine` и не содержит `document`, `window`, `localStorage`, `AudioContext`, `getContext(`. Проверяется тестом `src/__tests__/core-boundaries.test.ts`.

## 2. Поток данных

```
ввод (клик, клавиша, таймер)
   → dispatch(event)
   → reduce(machine, state, event, context)      // чистая функция
   → { state, effects[] }
   → SessionRuntime исполняет эффекты            // таймеры, аудио, рендер, запись сессии
   → новый snapshot
   → buildHudModel(snapshot, settings, overlay)  // чистая функция
   → Vue отрисовывает HudModel
```

Ни один компонент не решает, доступна ли кнопка. Ни один контроллер не трогает DOM.

## 3. Кто чем владеет

| Состояние | Владелец | Живёт |
|---|---|---|
| Язык, звук, анаглиф, глаза, пресеты, лимиты | `SettingsV2` | localStorage `gnf.settings.v2` |
| Режим, фаза, счёт, порог, история, пауза, завершение | `SessionSnapshot` | память; сессии пишутся в репозиторий |
| Открытые модалки, активный таб, фокус | `ui.store.ts` (Pinia) | память |
| Позиция цели Synoptophore, дрейф RDS | `SessionSnapshot` | память |
| Завершённые сессии и профили | `DataRepository` | localStorage через адаптер |

## 4. Время

- Семантику переходов задаёт машина (например, «через 180 мс после START наступит CUE_DONE»).
- Реальные часы — `ClockPort`: `setTimeout`, `clearTimeout`, `requestAnimationFrame`, `now`.
- Один экземпляр `browserClock` — синглтон адаптера (`src/adapters/clock.browser.adapter.ts`); композиционный корень импортирует его и передаёт в `DriverDeps`, откуда те же часы получают все три рантайма. Модули не берут глобальные часы сами.
- `SessionRuntime` держит один отложенный таймер на сессию, умеет `pause()`/`resume()` с сохранением остатка и `dispose()`.
- Непрерывная анимация (10 Гц фликер, 18 Гц шум, дрейф) считается в rAF-цикле как функция от времени и текущего кадра; она не порождает переходов.
- Пауза останавливает часы и rAF, а не выставляет набор флагов в контроллерах.

## 5. Рендер

`RenderPort` — единственный контракт с canvas:

```ts
idle(mode): void
gabor(frame: GaborFrame): void        // angle, contrast, freq, sigma, offsets, phase, aspect
rds(frame: RdsFrame): void            // disparity, dotSize, density, targetSide, drift, noiseSeed
synop(frame: SynopFrame): void        // targetX/Y, type, size, grids, flickerFactor
fusionFrame(scale: number): void
fusionTest(): void                    // L/R alignment pattern
```

Адаптеры вызывают существующие `engine/*` без изменения математики. Компонент `<Arena>` владеет элементами canvas и передаёт их адаптеру.

## 6. Пауза и оверлеи

Правило «модалка открыта → арена заморожена» живёт в одном месте — `src/app/useSession.ts`
(`openOverlay` / `closeOverlay`, отдельно `toggleFusionTest`):

- открытие оверлея: запоминается текущий `paused`, сессия ставится на паузу, `driver.pause()`, rAF-цикл останавливается;
- закрытие: восстанавливается ровно прежнее состояние паузы;
- Fusion Test: арена показывает калибровочную карту и принимает перетаскивание, занавес и watermark скрыты, шторка полупрозрачна;
- `Esc` закрывает верхний слой и восстанавливает паузу.

## 7. Настройки и миграция

`SettingsV2` (version 2) — один объект, Zod-валидация, границы, дефолты. При первом запуске читаются legacy-ключи `gabor_*`, объект собирается, валидируется и сохраняется. Legacy-ключи не удаляются: это страховка на случай отката. Полный инвентарь — [03-settings-schema.md](03-settings-schema.md).

## 8. Локализация

Единственный источник строк — `src/i18n/{en,ru}.json` через `vue-i18n`. Язык первого запуска берётся из
`navigator.language` (`ru` → русский, остальное → английский), сохранённый выбор главнее (фикс `f7afa09`).
Тест паритета ключей обязателен (`src/__tests__/i18n-parity.test.ts`). Литералы в шаблонах запрещены,
кроме технических `aria-*` без перевода.

## 9. Что остаётся без изменений

- `src/engine/gabor-render.ts`, `rds-render.ts`, `synop-render.ts`, `calibration-render.ts`, `audio.ts`.
- `src/utils/csv.ts`, `src/store/repository.ts` (используется через адаптер).
- Клинические константы и алгоритмы: 1-up/3-down, пороги, окна, уровни, тайминги.

## 10. Композиция сессии

`src/app/useSession.ts` (643 строки) — композиционный корень: он владеет реактивным состоянием и отдаёт
интерфейсу `SessionFacade` из 37 ключей. Поведение живёт в `src/app/session/`, каждый модуль получает
зависимости явно:

| Модуль | Строк | Что держит |
|---|---:|---|
| `dialogs.ts` | 66 | `showAlert`, `askConfirm`, `resolveDialog`; зависимостей нет |
| `hints.ts` | 187 | подсказки статус-бара, предупреждение синоптофора, пульс обратной связи |
| `journal.ts` | 131 | идентичность блока истории, единственная запись в репозиторий |
| `arena.ts` | 435 | `RenderPort`, стимул, кадр и rAF-цикл |
| `mechanics.ts` | 516 | сброс блока, ответы, primary, цель и перетаскивание; сценарий закрытия по таймеру |
| `timer.ts` | 106 | независимый Pomodoro-таймер: остаток, дедлайн, тик, пауза |
| `drivers.ts` | 251 | три рантайма машин на часах из `DriverDeps`, наблюдатели переходов, эффекты → порты |

Правила границ:

- арена не знает драйверов: `stepTarget`/`moveTargetTo` живут в `mechanics.ts`, иначе появилось бы ребро
  `arena → driver`;
- `mechanics ↔ drivers` связаны поздними колбэками (`resetSessionState`, `stepTarget`,
  `onOutcome` приходят функциями и разрешаются в момент вызова), поэтому цикл не возникает;
- машина приходит в `mechanics` геттером: она создаётся позже модуля;
- таймер Pomodoro — самостоятельное состояние верхней панели: сброс блока и эффект
  `completeSession` его не сбрасывают и не останавливают (ADR-0014);
- открытие/закрытие оверлея и `toggleFusionTest` остались в корне (§6) — это единственное место, где
  сходятся пауза, порт и драйвер.

## 11. Жизненный цикл сессии

Один гейт вместо комбинаций флагов: `src/core/session/session-gate.ts` сводит `completed`/`paused`
в `SessionGate = 'running' | 'paused' | 'completed'` (завершение доминирует над паузой) и таблицу
`SESSION_CAPABILITIES` (`primary`: proceed/resume/reset, `answer`, `target`, `drag`). `snapshot.gate` —
единственное, из чего потребители принимают решения; сырые `paused` и `sessionCompleted` остаются
данными, их пишут рантайм и таймер.

Второй инвариант — пауза рантайма. Завершение по таймеру останавливает сессию и ставит на паузу
сам `SessionRuntime` (флаг сессии при этом не выставляется); поэтому сброс завершённого блока
выполняет `abort()` → `resetSessionState()` → `resume()`. Без `resume()` следующий START будет
проглочен. Смена режима и смена пациента сохраняют паузу явно: запоминают `paused`, сбрасывают
блок (смена режима создаёт новый рантайм, смена пациента делает `abort()`), затем восстанавливают
флаг и паузу рантайма — иначе флаг и рантайм расходятся.
