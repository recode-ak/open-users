# Мутации

Строки дописывает `dmg-core mutate --report` — после последней строки таблицы; «Пробелы» — пропущенные командой файлы, таймауты, неразобранные и пробелы исполнителя, «Ложных» — исполнитель при сдаче фазы. Работа с этим файлом при закрытии подаёт платформе заявку «к сведению» (D-143).

| Дата | Коммит | База | Мутантов | Убито | Выжило | Отсеяно типами | Ложных | Пробелы | Время, с | dmg-core |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-23 | 9202fb6 | main | 131 | 102 | 24 | 4 |  | пропущено: src/backend/user/user/own-user.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/get-user-by-telegram-id.uc.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/get-users-by-ids.uc.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/register-by-telegram.uc.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/rename-user.uc.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/set-time-zone.uc.ts — нет тестов; пропущено: src/platform/domain/user/user/uc/sync-nick.uc.ts — нет тестов; не разобрано: 1 | 17.8 | 0.29.0 |
