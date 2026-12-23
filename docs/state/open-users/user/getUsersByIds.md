<!-- dmg-core docs gen — не править -->

# Люди по списку uuid

Вид: UC (`useCase`) · id: `open-users/user/getUsersByIds`

Люди без номера Telegram, в порядке входа и без повторов. Кого нет ни в users, ни в unavailable, того сервис не знает.

Код: `src/platform/domain/user/user/uc/get-users-by-ids.uc.ts`, `src/backend/user/user/uc/get-users-by-ids.uc.ts`

## Связи

- → Работает с агрегатом: [Пользователь](user.md)

## Свойства

- `type`: query
- `callers`: guest, user, system
- `policy`: без ограничений

### `input`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `userIds` | string (uuid)[] | да | О ком спрашивают; длина любая |

### `output`

| Поле | Тип | Обязательное | Описание |
|---|---|---|---|
| `users` | object[] (поля — в Def) | да | Известные люди |
| `unavailable` | string (uuid)[] | да | О ком спросить не у кого: сервис недоступен, в копии их нет. При работающем сервисе — пусто |
