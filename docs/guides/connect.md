# Подключить людей

**Назначение:** как приложению на `dmg-core` подключить общих людей: установка, сборка, узнавание пришедшего, сбой, тесты. Что сервис обещает — [договор](../contract.md).

---

## Установка

1. Сначала `dmg-core` не ниже `0.30.0` и `valibot`: у пакета они `peerDependencies`, без них `bun install` ищет `dmg-core` в npm и падает.
2. Пакет — по тегу, в `dependencies` каждого пакета, который его импортирует: домена, сборки и раннера, если источник собирает он (профиль `single` — одна строка):

```json
"open-users": "git+ssh://git@github.com/recode-ak/open-users.git#v0.3.0"
```

3. `biome.json`, правило ARC-02: строка `"!open-users"` — в списки импортов **обеих** секций домена. Без неё линтер запретит импорт. Вход `open-users/connect` домену закрыт: он для сборки.
4. `<домен>/user/contract.ts` — одна строка `export * from 'open-users';`.

Свой модуль `user` не нужен, а два рядом — отказ сборки «Модуль user подключён дважды». Есть свой — удали его реализацию, в домене оставь только `contract.ts`; подробнее — `node_modules/dmg-core/docs/guides/external-service.md`, § 8.

## Сборка

1. Поле окружения сборки, `app.types.ts`: `readonly users: UsersSource;` в `AppEnv` (тип — из `open-users/connect`).
2. Источник собирает раннер, `runner-env.ts`, в `toAppEnv()` — например, из своей переменной `USERS_URL`:

```ts
users: url
  ? { url, app: 'shop', copy: join(dataDir, 'users-copy.json') }
  : { people: [person({ uuid: '…', name: 'Анна', telegramId: 1 })], file: join(dataDir, 'users.json') },
```

3. Строка в списке модулей `ApiApp`, `app.ts`: `users(env.users)`.
4. Тесты сборки и раннера, которые строят `AppEnv`, — с `users: { people: [] }`.

| Источник | Когда |
|---|---|
| `{ people: [person({ uuid, name, telegramId })] }` | тесты; каждый запуск — с примеров |
| `{ people: […], file }` | разработка: люди помнятся. Файл есть — верен он, а не примеры; начать заново — удалить его |
| `{ url, app, copy }` | живой сервис; `app` — имя приложения в журнале сервиса |

- **Живой сервис** на своей машине — вторым процессом из репозитория `open-users`: команда — в его `docs/guides/commands.md`.
- Переход на живой сервис — смена источника, код тот же. Люди, заведённые в памяти, не переезжают.
- В production люди в памяти — отказ сборки.
- **`file` и `copy` — свой у каждого процесса:** двое на одном файле теряют записи. Место — каталог данных приложения, вне git: внутри номера Telegram.
- **`file` можно править руками:** это список записей. Обязательны `uuid`, `name`, `telegramId` и `createdAt` (мс); `person()` ставит последнее сам, а файл — нет. Необязательны `nick`, `timeZone`, `nameSource`.
- **Адрес проверяет раннер.** Негодный `url` роняет сборку исключением `Invalid URL`: разбери переменную в `runner-env.ts` и откажи с её именем.
- `copyMaxAge` — сколько копия отвечает без запроса, мс; без него — час. Без `copy` любой сбой — `SERVICE_UNAVAILABLE`.

## Вызов

Из операции — как любой модуль: `UserModuleDef` в `dependsOn` своего модуля, операция — в `calls`, затем `this.call(GetUsersByIdsUcDef, { userIds }, caller, trace)`. Из раннера — `api.dispatch(UserModuleDef, …)`; зовёт только раннер — впиши `UserModuleDef` в `AppDef.modules`.

- Список — любой длины. Кого нет ни в `users`, ни в `unavailable`, того сервис не знает.
- `getUserByTelegramId` и `registerByTelegram` зовёт только система (`SystemCaller`): от человека — `UNAUTHORIZED`. Для входа их зовёт `Visitors`.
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
- **Резолвер каркаса** (`app-caller-resolver.ts`) — заглушка: uuid не из CLI для него — исключение. Замени её тело на `byId`, а в тип ответа добавь `UsersUnavailable` из `open-users/connect`:

```ts
const res = await this.visitors.byId(uuid, trace);
return res.ok ? ok(res.value.caller) : res;
```

  Тесты каркаса про заглушку («модуля пользователей нет», `whoami --user`, человек на мире тестов) после этого красные: перепиши их на людей из `users: { people: [person({ … })] }`.

- `telegramId` — номер отправителя, а не чата. Ноль, отрицательный номер и uuid не по формату — исключение, а не гость.
- `subject` возвращает тот же `uuid`, что у человека; другой — исключение.
- `nick` передавай всегда, как прислал Telegram: нет его — ник снимется.
- `user.nameSource === 'default'` — имени пригодного не было: попроси назваться и зови `renameUser`.
- Ответ не по договору, битый `file` или `copy` и прочая поломка — исключение, а не отказ. Ловит его раннер: каркасный CLI выйдет со стеком, бот — по своему правилу сбоев. Ошибка файла называет сам файл и место в нём.
- Роли — в приложении: `subject` читает их у себя — есть [заготовка](./roles.md).

## Сбой

| Отказ | Что показать |
|---|---|
| `SERVICE_UNAVAILABLE` на чтении | «попробуй позже», а не «нет такого» |
| `unavailable` в списке | остальных — как обычно, этих — без имени |
| `SERVICE_UNAVAILABLE` на правке | записалось ли — неизвестно; повторить можно, правка безопасна для повтора. Сама она не отложена |
| `VERSION_CONFLICT` на правке | повторить сразу |
| `REQUEST_CONFLICT` на повторе правки | первая ещё исполняется: подождать или повторить с новым `requestId` |

Зависший сервис задерживает одно чтение на 3 секунды, затем 10 секунд чтения отвечают сразу: знакомый — из `copy`, незнакомый — `SERVICE_UNAVAILABLE`. Подробно — договор, § 5. Без `copy` ждёт каждый запрос. Чья правка имени или пояса осталась без ответа, того минуту спрашивают у сервиса и в паузу: его чтения и списки с ним ждут срока.

**Копию можно наполнить заранее** — одним `getUsersByIds` со всеми своими uuid через подключение с `copy`; проверь, что в `users` пришёл каждый: кого сервис не знает, того нет и в `unavailable`. Проверяй по самому ответу или файлу: повторное чтение при сбое ответит из копии и с `copyMaxAge: 0`. Делает это тот процесс, чей файл копии, или скрипт до его запуска.

В журнале «Сервис не знает людей, которые есть в копии» — сервис потерял данные: файл копии не удаляй, по нему людей возвращают.

`HTTP_PROXY` в окружении уводит и запрос на `127.0.0.1` — задай `NO_PROXY=127.0.0.1`.

## Тесты

- Сборка целиком — `users({ people })`.
- Своя операция — `StubFacade(UserModuleDef)` из `dmg-core/testing`; сбой — случай `CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' })`.
