# Роли в приложении

**Назначение:** как приложению завести свои роли людей: заготовка `gen user-record`, роли в `subject`, первая роль. Само подключение — [connect.md](./connect.md).

---

## Когда

Нужны не всем: без них узнавание работает, у человека просто нет ролей. Нужны — возьми заготовку: своя запись о человеке с полем `roles`, выдачей и снятием. Дальше это твой код, версия пакета его не меняет.

## Завести

Сначала подключи людей ([connect.md](./connect.md)): без `users(…)` в сборке приложение с заготовкой не запустится.

1. `.dmg/config.json`: `"providers": ["open-users"]`. Пакет — и в `package.json` корня, затем `bun install`: в монорепо его ищут оттуда.
2. Модуль и запись в нём; имя `member` можно взять своё:

```bash
bunx dmg-core gen module member --write
bunx dmg-core gen user-record member --write
bun install && bun run format && bun run docs:gen
```

3. Впиши свои роли в `MemberRole` (`member.state.ts`), название и описание — в `member.module.ts`. Свои поля — туда же, в `MemberState`.
4. Дай роли пользователю — в `app.ts` сборки. `SystemCaller` — из `dmg-core`, `GetMemberUcDef` — из `contract` модуля, рядом с `MemberModuleDef`:

```ts
// Над классом App:
const system = new SystemCaller<AppUser>({ kind: 'app', module: 'app', name: 'roles' });

// Поле subject у new Visitors<AppUser>({ … }):
subject: async ({ uuid }, trace) => {
  const res = await this.api.dispatch(
    MemberModuleDef,
    GetMemberUcDef.command({ userId: uuid }),
    system,
    trace,
  );
  // Не «ролей нет»: сбой молча лишил бы человека прав.
  if (!res.ok) throw new Error(`Роли не прочитаны: ${res.error.code}`);
  const roles: readonly string[] = res.value.roles;
  return { uuid, hasRole: (role) => roles.includes(role) };
},
```

5. Первую роль выдаёт система — разовым скриптом, `scripts/grant-admin.ts`. Не при каждом запуске: так снятая роль возвращалась бы. Пути — для профиля `single`; в монорепо — `runners/assembly/src/app`, `runners/cli/src/runner-env` и `@<приложение>/domain/member/contract`:

```ts
/** Выдать первого администратора: APP_DATA_DIR=data bun scripts/grant-admin.ts <uuid> */
import { SystemCaller } from 'dmg-core';
import { Trace } from 'dmg-core/app';
import {
  GrantRoleUcDef,
  MemberModuleDef,
} from '../src/platform/domain/member/contract';
import { App } from '../src/runners/assembly/app';
import { RunnerEnv } from '../src/runners/cli/runner-env';

const app = new App(new RunnerEnv(process.env).toAppEnv());
const res = await app.api.dispatch(
  MemberModuleDef,
  GrantRoleUcDef.command({ userId: process.argv[2] ?? '', role: 'ADMIN' }),
  new SystemCaller({ kind: 'app', module: 'app', name: 'grant-admin' }),
  Trace.fromRequest({ requestId: crypto.randomUUID() }),
);
console.log(res.ok ? `Роли: ${res.value.roles.join(', ')}` : res.error.code);
process.exitCode = res.ok ? 0 : 1;
```

   Приложение на это время останови: двое на одном файле ролей теряют записи.

## Как работают

- Дальше роли выдаёт и снимает тот, у кого `ADMIN`; правило — `MemberPolicy`, правь под себя. Оно смотрит на запись зовущего, поэтому снятая роль перестаёт действовать со следующего вызова.
- Заместителю (делегирование) выдача и снятие закрыты: роль пережила бы отзыв доверия.
- Снять последнего `ADMIN` ничто не мешает: вернуть роль сможет только скрипт.
- **Убираешь роль из `MemberRole` — сначала сними её у людей.** Запись с неизвестной ролью не прочтётся, а с ней и весь файл: войти не сможет никто.

| Ответ | Что значит |
|---|---|
| `USER_NOT_FOUND` на выдаче | у общих людей такого нет: проверь uuid |
| `SERVICE_UNAVAILABLE` на выдаче | общие люди молчат, роль не выдана — повторить позже. Снять роль можно и при их сбое |
| `VERSION_CONFLICT` | роли этого человека меняют одновременно — повторить |
| пустые роли на снятии | роли нет либо uuid не тот: записи с ним нет |
