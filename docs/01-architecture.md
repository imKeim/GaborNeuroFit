# Архитектура

Целевая архитектура и правила, которые нельзя нарушать. Проект целиком — [design/2026-11-28-refactor-design.md](design/2026-11-28-refactor-design.md).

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

`usePause` — единственное место правила «модалка открыта → арена заморожена»:

- открытие оверлея: снимок текущего `isPaused`, постановка на паузу, `runtime.pause()`;
- закрытие: восстановление ровно прежнего состояния;
- Fusion Test: арена жива, занавес скрыт, watermark скрыт, модалка полупрозрачна;
- `Esc` закрывает верхний слой и восстанавливает паузу.

## 7. Настройки и миграция

`SettingsV2` (version 2) — один объект, Zod-валидация, границы, дефолты. При первом запуске читаются legacy-ключи `gabor_*`, объект собирается, валидируется и сохраняется. Legacy-ключи не удаляются: это страховка на случай отката. Полный инвентарь — [03-settings-schema.md](03-settings-schema.md).

## 8. Локализация

Единственный источник строк — `public/i18n/{en,ru}.json` через `vue-i18n`. Тест паритета ключей обязателен (`src/__tests__/i18n-parity.test.ts`). Литералы в шаблонах запрещены, кроме технических `aria-*` без перевода.

## 9. Что остаётся без изменений

- `src/engine/gabor-render.ts`, `rds-render.ts`, `synop-render.ts`, `calibration-render.ts`, `audio.ts`.
- `src/utils/csv.ts`, `src/store/repository.ts` (используется через адаптер).
- Клинические константы и алгоритмы: 1-up/3-down, пороги, окна, уровни, тайминги.
