# ADR-0025. Малые модалки: центрированная колонка иконки и Fluent-помидор

- Дата: 21.12.2026.
- Статус: принято владельцем после живой примерки на `gnf-mockup`.

## 1. Проблема

- В маленьких `alert` / `confirm` заголовок оставался простым текстом с
  inline-эмодзи. Fluent-помидор сидел чуть ниже середины строки, а в английском
  заголовок `Pomodoro Session Complete!` переносился на две строки: правило
  `.modal-title--compact` с 16 px перебивалось более специфичным
  `.modal-content h2` (до 20 px). Из-за переноса помидор оставался на верхней
  строке, и карточка становилась выше.
- В модалке Pomodoro всё ещё рисовался старый Twemoji-спрайт помидора
  `1f345.svg`, хотя в капсуле таймера уже использовался Fluent-помидор.

## 2. Решение

### Колонка иконки в заголовке

- `DialogHost.vue` делит строку заголовка через `splitLeadingEmoji` на
  `.modal-title__icon` (20 px слот, `aria-hidden`) и `.modal-title__text`.
- `.modal-content h2.modal-title--compact` получил специфичность выше общего
  правила `h2`: 16 px, `line-height: 1.25`, flex-строка с `gap: 7px`,
  `margin: 0 0 12px`. Иконка внутри слота 18 px, выровнена по центру всего
  текстового блока; для Fluent-помидора оптическая поправка
  `translateY(-1px)`. У текста `text-wrap: balance` как страховка для узких
  ширин.
- Все восемь заголовков малых модалок (`titleDanger`, `titleGold`,
  `titleGoldRDS`, `titleImportConfirm`, `titlePomodoro`, `titleSilver`,
  `titleSilverRDS`, `titleWarning`) начинаются с эмодзи. В 16 px самая длинная
  строка, EN `Pomodoro Session Complete!` (≈243 px с иконкой и зазором),
  помещается в одну строку в контенте 286 px и на 320 px.

### Fluent-помидор вместо старого спрайта

- `src/ui/theme/twemoji.ts`: для кода `1f345` (`🍅`) возвращается
  `ui/fluent-tomato-color.svg` — тот же актив, что у капсулы Pomodoro.
- Старый `public/emojis/1f345.svg` удалён, `🍅` убран из `CLINICAL_EMOJIS` в
  `scripts/generate-assets.ts`. Строки `titlePomodoro` в RU/EN сохраняют `🍅`,
  чтобы парсер Twemoji срабатывал на них и подставлял Fluent-ассет.

## 3. Проверка

- Unit `pomodoro-tomato.test.ts`: `parseEmoji` на `titlePomodoro` даёт
  `/ui/fluent-tomato-color.svg`, старого файла нет, `🍅` отсутствует в
  генераторе, у всех восьми заголовков есть ведущий эмодзи и непустой текст.
- E2E `pomodoro.spec.ts` (Fluent-помидор в заголовке совпадает с капсулой) и
  `small-modals.spec.ts` (16 px, одна строка в RU и EN, центр иконки и текста
  совпадает в пределах 1 px, confirm с тем же слотом).
- Пересняты все 16 `css-ref` (изменились DOM и стили заголовков малых модалок);
  `audit:styles` 16/16, `audit:liquidity` 17/17, `!important` — 0.
