# Подключить людей

**Назначение:** как приложению на `dmg-core` подключить общих людей: установка, сборка, узнавание пришедшего, сбой, тесты. Что сервис обещает — [договор](../contract.md).

---

## Установка

1. Сначала `dmg-core` не ниже `0.30.0` и `valibot`: у пакета они `peerDependencies`, без них `bun install` ищет `dmg-core` в npm и падает.
2. Пакет — по тегу, в `dependencies` пакета домена и пакета сборки (в одном пакете — одной строкой):

```json
"open-users": "git+ssh://git@github.com/recode-ak/open-users.git#v0.1.0"
```

3. `biome.json`, правило ARC-02: строка `"!open-users"` — в списки импортов **обеих** секций домена. Без неё линтер запретит импорт. Вход `open-users/connect` домену закрыт: он для сборки.
4. `<домен>/user/contract.ts` — одна строка `export * from 'open-users';`.

Свой модуль `user` приложению не нужен.

## Сборка

Строка в списке модулей `ApiApp`, источник — из окружения раннера:

```ts
import { users } from 'open-users/connect';

this.api = new ApiApp(context, [users(env.users), /* свои модули */]);
```

| Источник | Когда |
|---|---|
| `{ people: [person({ uuid, name, telegramId })] }` | тесты; каждый запуск — с примеров |
| `{ people: […], file }` | разработка: люди помнятся. Файл есть — верен он, а не примеры; начать заново — удалить его |
| `{ url, app, copy }` | живой сервис; `app` — имя приложения в журнале сервиса |

- Переход на живой сервис — смена источника, код тот же. Люди, заведённые в памяти, не переезжают.
- В production люди в памяти — отказ сборки.
- **`file` и `copy` — свой у каждого процесса:** двое на одном файле теряют записи. Место — каталог данных приложения, вне git: внутри номера Telegram.
- `copyMaxAge` — сколько копия отвечает без запроса, мс; без него — час. Без `copy` любой сбой — `SERVICE_UNAVAILABLE`.

## Вызов

Из операции — как любой модуль: `UserModuleDef` в `dependsOn` своего модуля, операция — в `calls`, затем `this.call(GetUsersByIdsUcDef, { userIds }, caller, trace)`. Из раннера — `api.dispatch(UserModuleDef, …)`; зовёт только раннер — впиши `UserModuleDef` в `AppDef.modules`.

- Список — любой длины. Кого нет ни в `users`, ни в `unavailable`, того сервис не знает.
- `renameUser`, `setTimeZone`, `syncNick` правят того, от чьего имени вызов; uuid на входе нет.

## Кто пришёл

```ts
import { Visitors } from 'open-users/connect';

const visitors = new Visitors<AppUser>({ api, logger, subject: (user, trace) => /* свой субъект с ролями */ });

const res = await visitors.byTelegram({ telegramId, name, nick }, trace, { register: true });
if (!res.ok) return 'Попробуй позже'; // SERVICE_UNAVAILABLE — не гость
const { caller, user } = res.value;   // незнакомый без register — гость, user нет
```

- `byId(uuid, trace)` — по uuid из своей сессии; `undefined` — гость.
- `nick` передавай всегда, как прислал Telegram: нет его — ник снимется.
- `user.nameSource === 'default'` — имени пригодного не было: попроси назваться и зови `renameUser`.
- Ответ не по договору и прочая поломка — исключение.
- Роли — в приложении: `subject` читает их у себя.

## Сбой

| Отказ | Что показать |
|---|---|
| `SERVICE_UNAVAILABLE` на чтении | «попробуй позже», а не «нет такого» |
| `unavailable` в списке | остальных — как обычно, этих — без имени |
| `SERVICE_UNAVAILABLE` на правке | записалось ли — неизвестно; повторить можно, правка безопасна для повтора. Сама она не отложена |
| `VERSION_CONFLICT` на правке | повторить сразу |

В журнале «Сервис не знает людей, которые есть в копии» — сервис потерял данные: файл копии не удаляй, по нему людей возвращают.

`HTTP_PROXY` в окружении уводит и запрос на `127.0.0.1` — задай `NO_PROXY=127.0.0.1`.

## Тесты

- Сборка целиком — `users({ people })`.
- Своя операция — `StubFacade(UserModuleDef)` из `dmg-core/testing`; сбой — случай `CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' })`.
