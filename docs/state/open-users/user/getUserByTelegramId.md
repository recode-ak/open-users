<!-- dmg-core docs gen — не править -->

# Человек по номеру Telegram

Вид: UC (`useCase`) · id: `open-users/user/getUserByTelegramId`

Человек целиком, с номером; нет такого — USER_TELEGRAM_NOT_FOUND.

Код: `src/platform/domain/user/user/uc/get-user-by-telegram-id.uc.ts`, `src/backend/user/user/uc/get-user-by-telegram-id.uc.ts`

## Связи

- → Отказывает ошибкой: [Пользователь не найден](errors.md#user/USER_TELEGRAM_NOT_FOUND)
- → Работает с агрегатом: [Пользователь](user.md)

## Свойства

- `type`: query
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `telegramId` | integer | да | Номер Telegram человека |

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
