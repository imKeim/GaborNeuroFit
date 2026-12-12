# Паритет вида: снимки и сравнение

Инструмент доказывает, что восстановленный интерфейс совпадает со старым (`main@a77e82e`),
а не «выглядит похоже». Состоит из четырёх скриптов в `scripts/audit/skin/` и трёх каталогов
здесь: `ref/` — закоммиченные пиксельные и DOM-эталоны старой сборки, `cur/` — снимки
текущей сборки (не коммитятся, создаются по требованию), `css-ref/` — закоммиченный
эталон вычисленных стилей для семантических ворот операции 2.

## Команды

```powershell
# эталон (временный checkout main@a77e82e на порту 5300)
node scripts/audit/skin/capture.mjs --url http://localhost:5300/ --out docs/research/skin/ref --states all

# текущая сборка (dev-сервер на 5199)
node scripts/audit/skin/capture.mjs --url http://localhost:5199/ --out docs/research/skin/cur --states all

# сравнение; код возврата 1, если есть расхождения
node scripts/audit/skin/diff.mjs --ref docs/research/skin/ref --cur docs/research/skin/cur
node scripts/audit/skin/diff.mjs --ref ... --cur ... --only-dom
node scripts/audit/skin/diff.mjs --ref ... --cur ... --only-pixels --threshold 0.1

# семантические ворота: вычисленные стили 16 состояний
npm run audit:styles            # снимок + сверка, до двух ретраев только по разошедшимся состояниям
npm run audit:styles:capture    # ручной снимок в cur/
npm run audit:styles:diff       # ручная сверка cur/ против css-ref/
```

Подробности стилевого слоя — в `css-ref/README.md` и
`docs/research/2026-12-12-semantic-css-gate.md`.

## Что снимается

`states.mjs` — реестр из 16 состояний: `idle`, `stimulus`, `awaiting`, `paused`, `completed`,
`settings-gabor`, `settings-synop`, `settings-rds`, `settings-bottom`, `calibration`, `stats`,
`info`, `alert`, `confirm`, `mobile-portrait`, `mobile-landscape`.

На каждое состояние: `<state>.png` (скриншот), `<state>.json` со слепком
`{ state, viewport, masks, tree }` и `<state>.styles.json` с вычисленными стилями
(формат — в `css-ref/README.md`), где `tree` — `{ tag, id, class, data, children }` для `body`.
Текст и `style` в слепок не входят; `data` — это атрибуты `data-*` без префикса.
`masks` — прямоугольники `<canvas>`: их пиксели случайны по построению и в пиксельном
сравнении игнорируются.

Если селектор состояния не найден (например, новый шелл ещё без старой разметки),
скрипт не падает, а пишет `{ state, error: 'selector not found' }`; `diff.mjs` показывает
это как расхождение. Тот же реестр поэтому работает и до переноса разметки.

## Детерминизм

- Chromium, DPR 1, 1280×900 (мобильные состояния — 390×844 и 844×390), `reducedMotion: reduce`.
- `localStorage` заполняется фикстурой (язык `ru`, модуль `gabor`, один пациент, три сессии).
- `Math.random` заменён на seeded PRNG: от него зависит правильный ответ и лестница контраста.
- Часы Playwright ставятся на паузу после загрузки (`networkidle` + 400 мс), поэтому
  переходные состояния вроде `stimulus` снимаются в точный момент, а не «как повезёт».
- На время съёмки отключаются подсказки композитору (`will-change`, `backface-visibility`):
  иначе Chromium то перерисовывает слой, то фильтрует текстуру, и антиалиасинг текста
  гуляет между одинаковыми прогонами. Геометрия, цвета и раскладка не меняются.
- Часовой пояс `UTC`, локаль `ru-RU`: даты в дашборде не зависят от машины.
- Перед каждым кадром захват ждёт готовности: `document.fonts.ready`, загруженный
  `FontFace` семейства Overpass (иначе ошибка, а не кадр с подменённым шрифтом), все `<img>`
  с `complete` и непустым `naturalWidth` (twemoji), затем один `requestAnimationFrame`.
- Пиксельное сравнение: порог 0.1 % площади (без канвасов) и допуск 11/255 на канал.
  Допуск измерен, а не выбран на глаз: два кадра одной сборки с `--tolerance 0 --threshold 0`
  расходятся ровно на 10 пикселей (0.001 %) с максимальной дельтой 11 — это скруглённые углы
  боковых кнопок в `awaiting`, которые стоят на дробной позиции. Всё видимое даёт десятки
  единиц на сотнях пикселей, поэтому ни допуск, ни бюджет 0.1 % (974 пикселя) такое не скрывают.
  Переопределяется: `--threshold 0.1 --tolerance 11`; `--tolerance 0` показывает сырую разницу.

Проверка инструмента на самом себе: `diff.mjs --ref X --cur X` печатает «расхождений нет»
и возвращает 0; два независимых прогона `capture.mjs` по одному URL тоже дают 0.
