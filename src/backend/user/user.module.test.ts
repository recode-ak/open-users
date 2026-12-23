import { beforeEach, describe, expect, it } from 'bun:test';
import {
  type Caller,
  type Identified,
  type StateOf,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ApiApp } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_NOW,
  testAppContext,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import {
  GetUserByTelegramIdUcDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
  RenameUserUcDef,
  SetTimeZoneUcDef,
  SyncNickUcDef,
  USER_NAME_DEFAULT,
  type UserArDef,
  UserModuleDef,
} from '../../platform/domain/user';
import { stored, USER } from '../../platform/domain/user/user/user.fixture';
import { UserRepoFake } from './user/user.repo.fake';
import { createUserModule } from './user.module';

// Операции через `ApiApp`: проводка, вызывающий и вид ответа. Правила имени и
// пояса, ветки агрегата, выборки хранилища — в своих тестах.

const SOURCE = { kind: 'app', module: 'probe', name: 'probe' } as const;
const system = new SystemCaller<Identified>(SOURCE);
const self = new UserCaller<Identified>({ uuid: USER });
/** Операция приложения, которую начал человек. */
const onBehalf = new SystemCaller<Identified>(SOURCE, self);

let repo: UserRepoFake;
let api: ApiApp<Identified>;

beforeEach(() => {
  repo = new UserRepoFake();
  api = new ApiApp<Identified>(testAppContext().app, [
    {
      def: UserModuleDef,
      create: (deps) => createUserModule({ ...deps, userRepo: repo }),
    },
  ]);
});

const seed = (over: Partial<StateOf<typeof UserArDef>> = {}) =>
  repo.seed(stored(over));
const find = (telegramId: number) =>
  api.dispatch(
    UserModuleDef,
    GetUserByTelegramIdUcDef.command({ telegramId }),
    system,
    testTrace(),
  );
const register = (input: {
  telegramId: number;
  name?: string;
  nick?: string;
}) =>
  api.dispatch(
    UserModuleDef,
    RegisterByTelegramUcDef.command(input),
    system,
    testTrace(),
  );

const EDITS = [
  {
    title: 'renameUser',
    edit: (caller: Caller<Identified>) =>
      api.dispatch(
        UserModuleDef,
        RenameUserUcDef.command({ name: ' Марина ' }),
        caller,
        testTrace(),
      ),
    changed: { name: 'Марина', nameSource: 'given' },
  },
  {
    title: 'setTimeZone',
    edit: (caller: Caller<Identified>) =>
      api.dispatch(
        UserModuleDef,
        SetTimeZoneUcDef.command({ timeZone: 'asia/oral' }),
        caller,
        testTrace(),
      ),
    changed: { timeZone: 'Asia/Oral' },
  },
  {
    title: 'syncNick',
    edit: (caller: Caller<Identified>) =>
      api.dispatch(
        UserModuleDef,
        SyncNickUcDef.command({ nick: 'new_nick' }),
        caller,
        testTrace(),
      ),
    changed: { nick: 'new_nick' },
  },
] as const;

describe('getUsersByIds', () => {
  const ask = (userIds: string[]) =>
    api.dispatch(
      UserModuleDef,
      GetUsersByIdsUcDef.command({ userIds }),
      system,
      testTrace(),
    );

  it('порядок входа без повторов, неизвестного нет нигде, номера в ответе нет', async () => {
    seed();
    seed({ uuid: testUuid(2), telegramId: 2, name: 'Мария' });

    const res = expectOk(
      await ask([testUuid(2), testUuid(9), USER, testUuid(2)]),
    );

    expect(res.users.map((u) => u.name)).toEqual(['Мария', 'Иван']);
    expect(res.unavailable).toEqual([]);
    expect(res.users.some((u) => 'telegramId' in u)).toBe(false);
  });

  it('список длиннее 100 принимается', async () => {
    seed();
    const many = Array.from({ length: 150 }, (_, i) => testUuid(i + 10));

    expect(expectOk(await ask([...many, USER])).users).toHaveLength(1);
  });
});

describe('getUserByTelegramId', () => {
  it('человек целиком, с номером', async () => {
    seed({ nick: 'ivan' });
    expect(expectOk(await find(123))).toMatchObject({
      uuid: USER,
      telegramId: 123,
      nick: 'ivan',
    });
  });

  it('нет такого — USER_TELEGRAM_NOT_FOUND', async () => {
    expectErr(await find(999), 'USER_TELEGRAM_NOT_FOUND');
  });
});

describe('registerByTelegram', () => {
  it('новый: человек целиком, записан, день регистрации — по часам', async () => {
    const made = expectOk(
      await register({ telegramId: 7, name: 'Анна', nick: 'anna' }),
    );

    expect(made).toEqual({
      uuid: made.uuid,
      name: 'Анна',
      nick: 'anna',
      telegramId: 7,
      createdAt: TEST_NOW,
    });
    expect(expectOk(await find(7))).toEqual(made);
  });

  it('имени нет — «Без имени»', async () => {
    expect(expectOk(await register({ telegramId: 7 }))).toMatchObject({
      name: USER_NAME_DEFAULT,
      nameSource: 'default',
    });
  });

  it('номер известен — тот же человек без изменений, записи нет', async () => {
    seed({ nick: 'old' });

    const res = await register({
      telegramId: 123,
      name: 'Другое',
      nick: 'new',
    });

    expect(expectOk(res)).toMatchObject({
      uuid: USER,
      name: 'Иван',
      nick: 'old',
    });
    expect(repo.saved).toEqual([]);
  });
});

describe('правка своей записи', () => {
  it.each(EDITS)(
    '$title: сам человек и операция от его имени; ответ без номера; повтор не пишет',
    async ({ edit, changed }) => {
      seed();

      const res = expectOk(await edit(self));

      expect(res).toMatchObject({ uuid: USER, ...changed });
      expect('telegramId' in res).toBe(false);
      expect(repo.restoredOrThrow(USER).snapshot()).toMatchObject(changed);
      expect(expectOk(await edit(onBehalf))).toEqual(res);
      expect(repo.saved).toHaveLength(1);
    },
  );

  it.each(EDITS)(
    '$title: система без человека — UNAUTHORIZED',
    async ({ edit }) => {
      seed();
      expectErr(await edit(system), 'UNAUTHORIZED');
    },
  );

  it.each(EDITS)('$title: человека нет — USER_NOT_FOUND', async ({ edit }) => {
    expectErr(await edit(self), 'USER_NOT_FOUND');
  });

  it('непригодное имя — INPUT_VALIDATION, записи нет', async () => {
    seed();
    const res = await api.dispatch(
      UserModuleDef,
      RenameUserUcDef.command({ name: '@ivan' }),
      self,
      testTrace(),
    );
    expectErr(res, 'INPUT_VALIDATION');
    expect(repo.saved).toEqual([]);
  });
});
