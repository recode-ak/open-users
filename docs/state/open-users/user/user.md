<!-- dmg-core docs gen — не править -->

# Пользователь

Вид: Агрегат (`aggregate`) · id: `open-users/user/user`

Человек: имя, часовой пояс и вход через Telegram.

Код: `src/platform/domain/user/user/user.ar.ts`

## Связи

- ← Работает с агрегатом: [Человек по номеру Telegram](getUserByTelegramId.md), [Люди по списку uuid](getUsersByIds.md), [Зарегистрировать по Telegram](registerByTelegram.md), [Сменить имя](renameUser.md), [Сменить часовой пояс](setTimeZone.md), [Сверить ник](syncNick.md)

## Состав

| Вид | Узлов |
|---|---|
| [Ошибка](errors.md) | 2 |

## Свойства

### `state`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `uuid` | string (uuid) | да | Идентификатор сущности |
| `createdAt` | integer | да | Время создания |
| `updatedAt` | integer | да | Время изменения |
| `version` | integer | нет | Версия сущности (оптимистичная блокировка) |
| `name` | string | да | Имя человека |
| `telegramId` | integer | да | Номер Telegram человека |
| `nick` | string | нет | Ник в Telegram |
| `timeZone` | string | нет | Часовая зона (имя IANA) |
| `nameSource` | "default" \| "given" | нет | Источник имени: default — имя по умолчанию, временное; given — задано самим человеком. Нет поля — имя из Telegram, пригодное |
