<!-- dmg-core docs gen — не править -->

# Зарегистрировать по Telegram

Вид: UC (`useCase`) · id: `open-users/user/registerByTelegram`

Человек с этим номером: есть — он же, без изменений; нет — новый. Непригодное или пустое имя становится «Без имени». Повтор и одновременный второй запрос получают того же человека.

Код: `src/platform/domain/user/user/uc/register-by-telegram.uc.ts`, `src/backend/user/user/uc/register-by-telegram.uc.ts`

## Связи

- → Работает с агрегатом: [Пользователь](user.md)

## Свойства

- `type`: command
- `callers`: system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `telegramId` | integer | да | Номер Telegram человека |
| `name` | string | нет | Имя из Telegram как есть |
| `nick` | string | нет | Ник в Telegram |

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
