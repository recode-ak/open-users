<!-- dmg-core docs gen — не править -->

# Пользователи

Карта графа: что есть и кто с кем связан. Логики внутри узлов (ветвления, порядок проверок), значений (сроки, лимиты), текстов интерфейса, вызовов вне графа (скрипты) и тестов здесь нет — они в коде, путь — строка «Код:».

Вид: Модуль (`module`) · id: `open-users/user`

Кто этот человек: uuid, имя, Telegram, часовой пояс. Ролей и прав здесь нет — их ведёт приложение.

Код: `src/platform/domain/user/user.module.ts`, `src/backend/user/user.module.ts`

## Состав

| Вид | Узлов |
|---|---|
| Агрегат | 1 |
| UC | 6 |
| [Ошибка](errors.md) | 2 |

## Агрегат

| Узел | Описание | Свойства |
|---|---|---|
| [Пользователь](user.md) `user` | Человек: имя, часовой пояс и вход через Telegram. |  |

## UC

| Узел | Описание | Свойства |
|---|---|---|
| [Человек по номеру Telegram](getUserByTelegramId.md) `getUserByTelegramId` | Человек целиком, с номером; нет такого — USER_TELEGRAM_NOT_FOUND. | type: query; callers: system |
| [Люди по списку uuid](getUsersByIds.md) `getUsersByIds` | Люди без номера Telegram, в порядке входа и без повторов. Кого нет ни в users, ни в unavailable, того сервис не знает. | type: query; callers: guest, user, system |
| [Зарегистрировать по Telegram](registerByTelegram.md) `registerByTelegram` | Человек с этим номером: есть — он же, без изменений; нет — новый. Непригодное или пустое имя становится «Без имени». Повтор и одновременный второй запрос получают того же человека. | type: command; callers: system |
| [Сменить имя](renameUser.md) `renameUser` | Человек задаёт своё имя: оно очищается и проверяется, источник становится given. То же имя, уже заданное человеком, ничего не меняет. Система без человека — UNAUTHORIZED. | type: command; callers: user, system |
| [Сменить часовой пояс](setTimeZone.md) `setTimeZone` | Человек задаёт свой часовой пояс; нет поля — «не задан», приложение берёт свой. Тот же пояс ничего не меняет. Система без человека — UNAUTHORIZED. | type: command; callers: user, system |
| [Сверить ник](syncNick.md) `syncNick` | Записывает ник человека из Telegram; пустой или нет — ник снят. Тот же ник ничего не меняет. Система без человека — UNAUTHORIZED. | type: command; callers: user, system |
