# Машины состояний

Три машины, один движок. Переходы описаны таблицей, проверяются Vitest, не зависят от DOM и времени. Реальные таймеры исполняет `SessionRuntime` по эффектам `schedule`.

## 0. Движок и эффекты

```ts
type Effect =
  | { type: 'schedule'; delayMs: number; event: string }
  | { type: 'cancelScheduled' }
  | { type: 'render'; kind: 'stimulus' | 'idle' | 'feedback' | 'calibration'; mode: AppMode }
  | { type: 'play'; cue: 'cue' | 'success' | 'error' | 'slip' | 'levelUp' | 'levelDown' | 'gold' | 'silver' | 'reset' }
  | { type: 'persistSession' }
  | { type: 'completeSession'; reason: 'limit' | 'mastered' | 'timer' }
  | { type: 'announce'; key: string }
```

`reduce(machine, state, event, context)` возвращает `{ state, effects, blocked }`. Запрещённый переход не меняет состояние и возвращает `blocked: true`. Эффекты возвращаются массивом в порядке объявления.

## 1. Gabor

Состояния: `idle`, `cueing`, `exposing`, `awaiting`, `feedback`, `advancing`, `completed`.

| Из | Событие | Условие | В | Эффекты |
|---|---|---|---|---|
| idle | START | `canStart` | cueing | `play(cue)`, `schedule(180, CUE_DONE)` |
| cueing | CUE_DONE | — | exposing | `render(stimulus)`, `schedule(flashMs, EXPOSURE_DONE)` |
| exposing | EXPOSURE_DONE | `!static` | awaiting | `render(idle)`, `render(feedback)` |
| exposing | EXPOSURE_DONE | `static` | awaiting | — (стимул остаётся) |
| awaiting | ANSWER | — | feedback | `schedule(300, FEEDBACK_DONE)`, `persistSession` |
| feedback | FEEDBACK_DONE | `milestone !== 'none'` | completed | `play(gold|silver)`, `completeSession`, `render(idle)` |
| feedback | FEEDBACK_DONE | `autoAdvance` | advancing | `schedule(900, ADVANCE_DONE)` |
| feedback | FEEDBACK_DONE | `!autoAdvance` | idle | `render(idle)` |
| advancing | ADVANCE_DONE | — | cueing | `play(cue)`, `schedule(180, CUE_DONE)` |
| completed | RESET | — | idle | `resetSession` |
| любое | ABORT | — | idle | `cancelScheduled`, `render(idle)` |

Инварианты:
1. `awaiting` достижимо только из `exposing`.
2. В `cueing`, `exposing`, `feedback` событие `ANSWER` игнорируется.
3. `autoAdvance=false` не оставляет запланированного `ADVANCE_DONE`.
4. `RESET` из `completed` возвращает в `idle` и не планирует вспышку.
5. Двойной `START` в течение 180 мс не создаёт второй таймер.

## 2. RDS

Состояния те же. Отличия:

| Из | Событие | Условие | В | Эффекты |
|---|---|---|---|---|
| idle | START | — | cueing | `play(cue)`, `schedule(180, CUE_DONE)` |
| cueing | CUE_DONE | — | awaiting | `render(stimulus)` — цель нарисована, ввод разрешён |
| awaiting | ANSWER | — | feedback | `schedule(300, FEEDBACK_DONE)`, `persistSession` |
| feedback | FEEDBACK_DONE | `milestone` | completed | как в Gabor |
| feedback | FEEDBACK_DONE | `autoAdvance` | advancing | `schedule(900, ADVANCE_DONE)` |
| advancing | ADVANCE_DONE | — | cueing | `play(cue)`, `schedule(180, CUE_DONE)` |
| completed | RESET | — | idle | `cancelScheduled`, `resetSession`, `render(idle)` |

Инварианты: ответ принимается только в `awaiting`; `Reset Session` не запускает стереограмму; шумовой цикл останавливается на `idle`, `feedback`, `completed` и паузе.

Верхняя панель на старте RDS заблокирована 420 мс от `START` (`ADR-0028`):
`pause` / `settings` / `stats` / `info` недоступны в `cueing` и в начале
`awaiting` (240 мс, пока идёт 300-мс серый переход), затем удержание снимается
сразу при ответе, сбросе, смене режима, паузе или завершении. Это UI-удержание в
`useSession.ts`, а не фаза FSM; тайминги `cueing` (180 мс) и `feedback` (300 мс)
не меняются.

## 3. Synoptophore

Состояния: `idle`, `aligning`, `pulling`, `completed`.

| Из | Событие | Условие | В | Эффекты |
|---|---|---|---|---|
| idle | START | — | aligning | `render(synop)`, `play(cue)`, снять занавес |
| aligning | MOVE | — | aligning | `render(synop)` |
| aligning | LOCK | `distance >= 3` | pulling | `play(cue)`, `schedule(pullSpeed, PULL_STEP)` |
| aligning | LOCK | `distance < 3` | aligning | `announce('synop.warnOffset')`, `play(error)` |
| pulling | PULL_STEP | — | pulling | `schedule(pullSpeed, PULL_STEP)`; шаг 1 px выполняет runtime |
| pulling | TARGET_REACHED | — | completed | `play(success)`, `persistSession` |
| pulling | SLIP | — | completed | `play(slip)`, `persistSession` |
| completed | RESET | — | idle | `resetSession`, `render(idle)` |

Особое правило: в `pulling` пауза недоступна — кнопка погашена, клавиша `P` молчит вместе с ней. Попытку завершает только primary («Сорвалось (сброс)» → `SLIP`) или мишень, дошедшая до центра (`TARGET_REACHED`). Так же записано в `04-ui-map.md`. Формулировка «пауза = слип» осталась от старого билда, где отдельной кнопки срыва не было.

## 4. Временные константы (не менять)

| Константа | Значение |
|---|---:|
| Pre-cue до вспышки | 180 мс |
| Вспышка: adaptive по уровням 1–5 | 240 / 200 / 170 / 140 / 110 мс |
| Вспышка: режимы 100 / 200 / 350 | 100 / 200 / 350 мс |
| Обратная связь | 300 мс |
| Авто-переход | 900 мс |
| Фликер | 10 Гц, коэффициент `0.062831853` |
| Шум RDS | 18 Гц, интервал 55 мс |
| Шаг вергенции | 1 px за `synopPullSpeed` (1000–5000 мс) |

## 5. Психометрия (чистые функции)

### Gabor, 1-up / 3-down

- Ошибка: `+0.08`, но при `allowStageAdvance && contrast >= 0.70 && level > 1` — уровень вниз, контраст `0.30`.
- Три подряд верных: `-0.05` с округлением до двух знаков; на полу (`0.05` или `0.01` при `allowLowContrast`) — уровень вверх, контраст `0.40`.
- Окно 20 испытаний, точность ≥ 85 % — уровень вверх, контраст `0.40`, история очищается.
- Окно 15 испытаний, точность < 60 % и `allowStageAdvance` — уровень вниз, контраст `0.50`.
- Границы: уровень 1–5, контраст 0.01/0.05–1.0.

### RDS

- Три верных подряд — диспаратность `-1` (не ниже 1).
- Ошибка — `+1` (не выше 8).
- Уровень из диспаратности: 8–7 → 1, 6–5 → 2, 4–3 → 3, 2 → 4, 1 → 5.
- История — последние 20 записей.

## 6. Что проверяет тест

Для каждой таблицы — по одному тесту на строку и по одному на инвариант. Тесты машин не используют таймеры и DOM; проверяются только `state` и `effects`.
