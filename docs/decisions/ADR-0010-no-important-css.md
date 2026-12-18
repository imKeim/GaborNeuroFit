# ADR-0010. Ноль `!important` в стилях

- Дата: 2026-12-18
- Статус: принято владельцем (блокер); реализовано в `76668b0`.
- Контекст: операция 2 (13.12.2026) сократила `!important` с 68 до 13 и оставила keep-list с причинами (`docs/research/2026-12-13-important-audit.md`). После работ по палитре и обводке фокуса владелец объявил `!important` блокером: «грязная вёрстка», такие правила не должны попадать в проект. Оставшиеся 13 сидели в `04`, `05`, `08`, `12`, `13` и `14` модулях.
- Решение: в `src/ui/styles` нет ни одного `!important`; каскад решается специфичностью, порядком модулей, состоянием-атрибутом или кастомным свойством. Новый unit-тест `src/__tests__/styles-no-important.test.ts` читает все CSS-модули и роняет `npm test` при любом появлении `!important`.
- Как убраны прежние 13:
  - **Hover-фоны карточек пресетов и аккордеонов** (`04-header.css`, 2 шт.) перенесены в конец `14-tabs.css` после правил `:active`: при равной специфичности порядок модуля оставляет hover-фон на нажатой карточке/строке, как и задумано.
  - **Крест на паузе** (`05-dock.css`, 2 шт.): селекторы получили `[data-cross-state]` — `#container.paused-state[data-cross-state] #cross` и `.calibration-active[data-cross-state]`, что по специфичности выше правил `dimmed`/`visible` модуля 07.
  - **Фокус** (`08-reinforcement.css`, 3 шт.): глобальный сброс `outline: none` больше не `!important`; удалено лишнее правило прозрачной обводки из `04-header.css`; селекторы `:focus-visible` получили `:not(:disabled)` и тем самым перекрывают `.preset-card.active` и `#btn-start:not(:disabled):active`; отдельное правило `action-btn`/`btn-start` тоже задаёт `outline: none`.
  - **Калибровка** (`12-calibration.css`): `overflow: hidden` без `!important` — id-селектор `#settings-modal.calibration-mode .modal-scroll-body` уже сильнее базового.
  - **Список истории** (`13-dashboard.css`): `padding: 0` вынесен в `.leaderboard-container .leaderboard-list` и перекрывает `.modal-content ul` по специфичности; остальные свойства списка и его поля остались как были.
  - **Мобильная ширина групп пилюль** (`14-tabs.css`): инлайн `max-width: 35–65 %` в 35 группах заменён кастомным свойством `--pill-group-max`; базовое `.pill-group { max-width: var(--pill-group-max, 48%); }`, мобильное правило `@media (max-width: 480px) { .pill-group { max-width: 100%; } }` перекрывает базу обычным порядком.
  - **`no-transition`** (`14-tabs.css`, 3 шт.): класс всегда ставится только на `#mode-status-bar`; селекторы `#mode-status-bar.no-transition`, `#mode-status-bar.no-transition *` и `#mode-status-bar.no-transition #status-hint` перекрывают id- и hint-swap-переходы по специфичности и порядку модуля.
- Последствия:
  - `grep !important src/ui/styles` пуст; keep-list из аудита 13.12.2026 больше не действует;
  - `audit:styles` 16/16 **без пересъёмки эталона**: вычисленные стили в 16 состояниях не сдвинулись; кликнутые/наведённые/сфокусированные состояния проверены живьём (hover+press карточки и аккордеона, кольцо на активной карточке, `no-transition` даёт `0s` на статус-баре и подсказке, мобильная ширина группы 100%, десктопная 45%);
  - гейт: type-check чист, 488 unit (50 файлов), 130 e2e прошли (130 пропусков Mobile Safari), `npm run build` проходит;
  - первый полный прогон e2e дал тайминговый флейк `shell-cross-fade.spec.ts` ("the curtain hides the cross through a real 150 ms fade"); отдельно и в повторном полном прогоне тест зелёный, изменений в переходе креста не было.
