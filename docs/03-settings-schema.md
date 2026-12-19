# Схема настроек

Источник истины для `SettingsV2` — `src/core/settings/schema.ts`. Значения, границы и семантика
исторически сняты с `main@a77e82e:src/store.ts` (`loadSettings`, `saveSettings`, `updateState`) и
`index.html` эталона; в `main` этот файл ещё есть, в `dev` его нет. При переносе значения не
«улучшаются»: любое изменение — отдельное решение с ADR.

## 0. Хранение

| Ключ | Формат | Когда пишется |
|---|---|---|
| `gnf.settings.v2` | JSON `SettingsV2` с `version: 2` | при каждом изменении настроек |
| `gabor_*` (55 ключей) | строки | только читаются при миграции, не удаляются |
| записи сессий | прежний репозиторий | как сейчас |

Правила миграции:
1. Если `gnf.settings.v2` существует и валиден — используется он, legacy игнорируется.
2. Если нет — объект собирается из legacy-ключей, валидируется, сохраняется.
3. Если значение не проходит валидацию — берётся дефолт, факт фиксируется в `console.warn`, приложение не падает.
4. Legacy-ключи остаются на месте (страховка при откате на `main`).

## 1. `system`

| Поле | Тип | Дефолт | Примечание |
|---|---|---|---|
| `lang` | `'en' \| 'ru'` | из `navigator.language`, иначе `'en'` | legacy `gabor_lang` |
| `muted` | boolean | `false` | legacy `gabor_muted === 'true'` |
| `monoAudio` | boolean | `false` | legacy `gabor_mono_audio === 'true'` |

## 2. `hardware`

| Поле | Тип / границы | Дефолт | Legacy |
|---|---|---|---|
| `anaglyph` | boolean | `true` | `gabor_anaglyph !== 'false'` |
| `redEyeSide` | `'left' \| 'right'` | `'left'` | `gabor_red_side` |
| `lazyEyeSide` | `'left' \| 'right'` | `'left'` | `gabor_lazy_side` |
| `strongEyeContrastFactor` | 0.1–1.0, шаг слайдера 5 % | `0.3` | `gabor_strong_factor` |
| `calibrators.r` | 0–255, целое | `255` | `gabor_calib_left_r` |
| `calibrators.g` | 0–255, целое | `255` | `gabor_calib_right_g` |
| `calibrators.b` | 0–255, целое | `255` | `gabor_calib_right_b` |
| `synopCalibrators.r/g/b` | 0–255, целое | `255` | `gabor_synop_calib_*` |

## 3. `gabor`

| Поле | Тип / границы | Дефолт | Legacy |
|---|---|---|---|
| `preset` | `occlusion \| binocular \| flicker \| peripheral \| blitz \| custom` | `occlusion` | `gabor_preset_mode` |
| `startLevel` | 1–5 | `1` | `gabor_start_level` |
| `sessionLimit` | 0 / 40 / 80 / 120 | `80` | `gabor_limit` |
| `flashDuration` | `adaptive \| 100 \| 200 \| 350` | `adaptive` | `gabor_flash_mode` |
| `autoAdvance` | boolean | `true` | `gabor_autonext !== 'false'` |
| `stageAdvance` | boolean | `true` | `gabor_stage_advance !== 'false'` |
| `timerLimitMinutes` | 0 / 5 / 10 / 15 | `0` | `gabor_timer_limit` |
| `permanentCross` | boolean | `false` | `gabor_permanent_cross` |
| `lowContrast` | boolean | `false` | `gabor_low_contrast` |
| `dynamicLevelDrift` | boolean | `false` | `gabor_dynamic_level_drift` |
| `densityVariance` | boolean | `false` | `gabor_density_variance` |
| `shapeVariance` | boolean | `false` | `gabor_shape_variance` |
| `peripheral` | boolean | `false` | `gabor_peripheral` |
| `static` | boolean | `false` | `gabor_static` |
| `flicker` | boolean | `false` | `gabor_flicker` |
| `fusionLock` | boolean | `true` | `gabor_fusion_lock !== 'false'` |
| `crowding.enabled` | boolean | `false` | `gabor_crowding` |
| `crowding.mode` | `vertical \| horizontal \| all` | `vertical` | `gabor_crowding_mode` |
| `crowding.flankerDistance` | 2 или 4 | `2` | `gabor_flanker_distance_coeff` (4 → 4, иначе 2) |
| `crowding.orthogonal` | boolean | `false` | `gabor_orthogonal` |
| `crowding.dynamic` | boolean | `false` | `gabor_dynamic_flankers` |

Взаимоисключения (сохранить):
- `peripheral` и `crowding.enabled` не могут быть включены одновременно; последний включённый выигрывает.
- При выключении `crowding` сбрасываются `orthogonal` и `dynamic`.
- `flicker` требует `static = true`; выключение `static` выключает `flicker`.
- Пресет применяет шаблон целиком (см. таблицу пресетов ниже) и не трогает `startLevel`.
- Выбор другой карточки протокола начинает новый блок: счёт, история и этап
  сбрасываются, а независимый таймер Pomodoro сохраняет остаток (ADR-0014); id сессии
  меняется; при живой пробе старый патч прерывается, а новый блок после закрытия
  шторки ждёт явного «Старта» (ADR-0015). Ручная правка внутри шаблона, переводящая его в `custom`, сохраняет
  счётчики и историю (как и раньше, меняя id сессии и перезапуская текущую пробу).
- `stageAdvance = false` блокирует и повышение, и понижение этапа: окно 85% за 20 попыток,
  три верных ответа на полу контраста и понижения по точности не меняют этап.
- `hardware.anaglyph = false` в Gabor блокирует и сворачивает группу 3D-баланса независимо от
  протокола (включая `custom`); в синоптофоре и RDS группа доступна всегда.
- Изменение `startLevel` через настройки сразу задаёт текущий этап блока `gaborLevel` и следующий стимул, как привязка `currentLevel` в `main@a77e82e`; сброс блока снова берёт `startLevel`.

## 4. `synop`

| Поле | Тип / границы | Дефолт | Legacy |
|---|---|---|---|
| `pullSpeed` | 1000–5000 мс, шаг 1 | `2500` | `gabor_synop_pull_speed` |
| `targetType` | `ring-dot \| cross-square` | `ring-dot` | `gabor_synop_target_type` |
| `targetSize` | 30–65 px | `65` | `gabor_synop_target_size` |
| `lazyGrid` | boolean | `false` | `gabor_synop_lazy_grid` |
| `strongGrid` | boolean | `false` | `gabor_synop_strong_grid` |
| `flicker` | boolean | `false` | `gabor_synop_flicker_active` |
| `lockVertical` | boolean | `false` | `gabor_synop_lock_y` |
| `lockHorizontal` | boolean | `false` | `gabor_synop_lock_x` |
| `strongEyeContrastFactor` | 0.1–1.0 | `0.3` | `gabor_synop_strong_factor` |

`lockVertical` и `lockHorizontal` взаимоисключающие; включение одного обнуляет соответствующую координату цели (`synopTargetY` / `synopTargetX`).

Не персистится (runtime): `synopState`, `synopTargetX/Y`, `synopStartDistance`, `synopScore` — счёт живёт в сессии, как и сейчас (`gabor_synop_score` писался, но при старте новой сессии сбрасывался).

## 5. `rds`

| Поле | Тип / границы | Дефолт | Legacy |
|---|---|---|---|
| `startDisparity` | 1–8 px | `8` | `gabor_rds_start_disparity` |
| `dotSize` | 2 / 4 / 6 | `4` | `gabor_rds_dot_size` |
| `density` | 0.35 / 0.50 / 0.65 | `0.50` | `gabor_rds_density` |
| `autoAdvance` | boolean | `true` | `gabor_rds_autonext !== 'false'` |
| `dynamic` | boolean | `true` | `gabor_rds_dynamic !== 'false'` |
| `randomizeVertical` | boolean | `false` | `gabor_rds_randomize_vertical` |
| `floating` | boolean | `false` | `gabor_rds_floating` |
| `floatSpeed` | `slow \| medium \| fast` | `medium` | `gabor_rds_float_speed` |
| `permanentCross` | boolean | `true` | `gabor_rds_permanent_cross !== 'false'` |
| `sessionLimit` | 0 / 15 / 30 / 45 | `30` | `gabor_rds_session_limit` |

Особенности:
- Режим RDS принудительно включает `hardware.anaglyph = true`; выключение анаглифа в RDS игнорируется. Собственное значение 3D ручного Gabor-протокола запоминается при уходе из Габора и восстанавливается при возврате.
- `dynamic` управляет кипением шума (≈18 Гц): при `false` новая проба получает одно свежее поле и дальше не перемешивается до следующей пробы; снятие паузы/закрытие шторки поле не перемешивает. Плавающая мишень при этом продолжает двигаться.
- `hardware.redEyeSide` задаёт, какому физическому глазу соответствует красный канал RDS; второй глаз получает бирюзовые каналы G/B. `lazyEyeSide` на симметричную стереограмму RDS не влияет, поэтому строка «Ленивый (слабый) глаз» в обычной шторке RDS скрыта; при активном L/R-тесте из RDS она показывается и доступна, а также вместе с `redEyeSide` управляет каналом, ослабляемым в карточке L/R-калибровки (в Gabor/синоптофоре строка видна всегда).
- `randomizeVertical` и `floating` взаимоисключающие.
- Уровень RDS (`1–5`) всегда выводится из диспаратности и не хранится отдельно.
- Изменение `startDisparity` через настройки сразу задаёт текущую диспаратность `rdsDisparity` и пересчитывает `rdsLevel`; сброс блока снова берёт `startDisparity`.

## 6. Пресеты Gabor

| Пресет | stageAdvance | flash | peripheral | crowding | orth | dynFlank | static | flicker | anaglyph | drift | densityVar | shapeVar | fusionLock |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| occlusion | ✓ | adaptive | — | — | — | — | — | — | — | — | — | — | — |
| binocular | ✓ | adaptive | — | ✓ | — | — | — | — | ✓ | — | — | — | ✓ |
| peripheral | ✓ | 200 | ✓ | — | — | — | — | — | ✓ | — | — | — | ✓ |
| blitz | ✓ | 100 | — | — | — | — | — | — | — | ✓ | ✓ | ✓ | — |
| flicker | ✓ | adaptive | — | ✓ | — | — | ✓ | ✓ | ✓ | — | — | — | ✓ |
| custom | — | — | — | — | — | — | — | — | — | — | — | — | — |

Во всех пресетах `flankerDistance = 2`.

## 7. Потеряно при миграции на Vue (восстановлено в Task 14)

| Что | Где было | Куда |
|---|---|---|
| Выбор языка | `#select-lang` в старой модалке | `SettingsModal` → General |
| Ведущий глаз (red side) | `#select-red-side` | `SettingsModal` → Hardware |
| Ленивый глаз | `#select-lazy-side` | `SettingsModal` → Hardware |
| Стартовый уровень | `#select-start-level` | `SettingsModal` → Gabor |
| Static | `#select-static` | `SettingsModal` → Gabor |
| Flicker (10 Гц) | `#select-flicker` | `SettingsModal` → Gabor |
| Fusion Lock | `#select-fusion-lock` | `SettingsModal` → Gabor |
| Synoptophore strong balance | `#select-synop-strong` | `SettingsModal` → Synoptophore |
| Synoptophore калибровка R/G/B | `#synop-calib-*` | `SettingsModal` → Synoptophore |
| L/R Alignment Test | `#btn-fusion-test` | `FusionTestOverlay` + кнопка в Hardware |

## 8. Замечания по текущей реализации (сохранить или исправить осознанно)

1. `loadSettings()` вычисляет `rdsLevel` из `state.rdsDisparity`, но присваивает `rdsDisparity` только через `updateState` позже — фактически уровень при холодном старте всегда 1. В новой схеме уровень выводится из `startDisparity` явно.
2. `rdsDensity` при загрузке не приводится к допустимому набору; в новой схеме — приводится (`0.35/0.5/0.65`).
3. `rdsStartDisparity` клампится в `updateState`, но не при загрузке; в новой схеме — клампится в схеме.
4. Флаги «по умолчанию включено» (`autoAdvance`, `stageAdvance`, `anaglyph`, `fusionLock`, `rdsAutoAdvance`, `rdsDynamic`, `rdsPermanentCross`) используют семантику «включено, пока явно не `false`». Сохраняется.

