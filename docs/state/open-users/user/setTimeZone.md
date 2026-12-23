<!-- dmg-core docs gen — не править -->

# Сменить часовой пояс

Вид: UC (`useCase`) · id: `open-users/user/setTimeZone` · открыт человеку

Человек задаёт свой часовой пояс; нет поля — «не задан», приложение берёт свой. Тот же пояс ничего не меняет. Система без человека — UNAUTHORIZED.

Код: `src/platform/domain/user/user/uc/set-time-zone.uc.ts`, `src/backend/user/user/uc/set-time-zone.uc.ts`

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
| `timeZone` | string | нет | Часовая зона (имя IANA) |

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
