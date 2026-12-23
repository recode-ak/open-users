# Роли в приложении

**Назначение:** как приложению завести свои роли людей: заготовка `gen user-record`, роли в `subject`, первая роль. Само подключение — [connect.md](./connect.md).

---

## Когда

Нужны не всем: без них узнавание работает, у человека просто нет ролей. Нужны — возьми заготовку: своя запись о человеке с полем `roles`, выдачей и снятием. Дальше это твой код, версия пакета его не меняет.

## Завести

1. `.dmg/config.json`: `"providers": ["open-users"]`. Пакет — и в `package.json` корня: в монорепо его ищут оттуда.
2. Модуль и запись в нём; имя `member` можно взять своё:

```bash
bunx dmg-core gen module member --write
bunx dmg-core gen user-record member --write
bun install && bun run format && bun run docs:gen
```

3. Впиши свои роли в `MemberRole` (`member.state.ts`), название и описание — в `member.module.ts`. Свои поля — туда же, в `MemberState`.
4. Дай роли пользователю — `subject` в `app.ts`:

```ts
const system = new SystemCaller<AppUser>({ kind: 'app', module: 'app', name: 'roles' });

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

5. Первую роль выдаёт система — раннер при запуске, например по uuid из своей переменной; повтор ничего не меняет:

```ts
await app.api.dispatch(
  MemberModuleDef,
  GrantRoleUcDef.command({ userId, role: 'ADMIN' }),
  system,
  trace,
);
```

## Как работают

- Дальше роли выдаёт и снимает тот, у кого `ADMIN`; правило — `MemberPolicy`, правь под себя. Оно смотрит на запись зовущего, поэтому снятая роль перестаёт действовать сразу.
- Нет такого человека у общих людей — `USER_NOT_FOUND`; сервис молчит — `SERVICE_UNAVAILABLE`, роль не выдана. Снять роль можно и при его сбое.
- Снять последнего `ADMIN` ничто не мешает: вернуть роль сможет только система.
