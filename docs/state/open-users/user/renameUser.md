<!-- dmg-core docs gen — не править -->

# Сменить имя

Вид: UC (`useCase`) · id: `open-users/user/renameUser` · открыт человеку

Человек задаёт своё имя: оно очищается и проверяется, источник становится given. То же имя, уже заданное человеком, ничего не меняет. Система без человека — UNAUTHORIZED.

Код: `src/platform/domain/user/user/uc/rename-user.uc.ts`, `src/backend/user/user/uc/rename-user.uc.ts`

## Связи

- → Отказывает ошибкой: [Пользователь не найден](errors.md#user/USER_NOT_FOUND)
- → Работает с агрегатом: [Пользователь](user.md)

## Свойства

- `type`: command
- `callers`: user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `name` | string | да | Имя пользователя, как его видят другие |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `name` | string | да | Имя человека |
| `nameSource` | "default" \| "given" | нет | Источник имени: default — имя по умолчанию, временное; given — задано самим человеком. Нет поля — имя из Telegram, пригодное |
| `telegramId` | integer | да | Номер Telegram человека |
| `nick` | string | нет | Ник в Telegram |
| `timeZone` | string | нет | Часовая зона (имя IANA) |
| `createdAt` | integer | да | Время создания |
