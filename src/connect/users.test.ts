import { describe, expect, it } from 'bun:test';
import { type Identified, SystemCaller, UserCaller } from 'dmg-core';
import { ApiApp, type AppMode } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  testAppContext,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import {
  GetUserByTelegramIdUcDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
  RenameUserUcDef,
  SetTimeZoneUcDef,
  SyncNickUcDef,
  UserModuleDef,
} from 'open-users';
import { person, type UsersSource, users } from 'open-users/connect';

// Приложение-потребитель: видит только входы пакета. Поведение операций — в
// тестах модуля; здесь — подключение и где живут люди.

const ANNA = person({ uuid: testUuid(1), name: 'Анна', telegramId: 1 });
const system = new SystemCaller<Identified>({
  kind: 'app',
  module: 'app',
  name: 'probe',
});
const anna = new UserCaller<Identified>({ uuid: ANNA.uuid });

const start = (source: UsersSource, mode?: AppMode) =>
  new ApiApp<Identified>(testAppContext(mode ? { mode } : {}).app, [
    users(source),
  ]);
const find = (api: ApiApp<Identified>, telegramId: number) =>
  api.dispatch(
    UserModuleDef,
    GetUserByTelegramIdUcDef.command({ telegramId }),
    system,
    testTrace(),
  );
const register = (api: ApiApp<Identified>, telegramId: number) =>
  api.dispatch(
    UserModuleDef,
    RegisterByTelegramUcDef.command({ telegramId, name: 'Борис' }),
    system,
    testTrace(),
  );

describe('users({ people }) — люди в памяти', () => {
  it('для приложения сервис — внешний модуль', () => {
    expect(UserModuleDef.external).toBe(true);
  });

  it('шесть операций отвечают', async () => {
    const api = start({ people: [ANNA] });

    expect(expectOk(await find(api, 1))).toEqual(ANNA);
    const boris = expectOk(await register(api, 2));
    expectOk(
      await api.dispatch(
        UserModuleDef,
        RenameUserUcDef.command({ name: 'Аня' }),
        anna,
        testTrace(),
      ),
    );
    expectOk(
      await api.dispatch(
        UserModuleDef,
        SetTimeZoneUcDef.command({ timeZone: 'Asia/Oral' }),
        anna,
        testTrace(),
      ),
    );
    expectOk(
      await api.dispatch(
        UserModuleDef,
        SyncNickUcDef.command({ nick: 'anya' }),
        anna,
        testTrace(),
      ),
    );

    const res = await api.dispatch(
      UserModuleDef,
      GetUsersByIdsUcDef.command({ userIds: [boris.uuid, ANNA.uuid] }),
      system,
      testTrace(),
    );
    expect(expectOk(res).users).toMatchObject([
      { uuid: boris.uuid, name: 'Борис' },
      { uuid: ANNA.uuid, name: 'Аня', timeZone: 'Asia/Oral', nick: 'anya' },
    ]);
  });

  it('без файла каждый запуск — с примеров', async () => {
    const source = { people: [ANNA] };
    expectOk(await register(start(source), 2));

    expectErr(await find(start(source), 2), 'USER_TELEGRAM_NOT_FOUND');
  });

  it.each([
    {
      title: 'uuid',
      value: ANNA.uuid,
      twin: { uuid: ANNA.uuid, telegramId: 2 },
    },
    { title: 'номер', value: 1, twin: { uuid: testUuid(2), telegramId: 1 } },
  ])('один $title у двух примеров — отказ сборки', ({ title, value, twin }) => {
    const people = [ANNA, person({ name: 'Двойник', ...twin })];
    expect(() => start({ people })).toThrow(
      new RegExp(`Один ${title}.* у двух людей: ${value}`),
    );
  });

  it('негодный пример — отказ сборки называет пример и поле', () => {
    const people = [
      ANNA,
      person({
        uuid: testUuid(2),
        name: 'Борис',
        telegramId: 2,
        timeZone: 'Mars/X',
      }),
    ];
    expect(() => start({ people })).toThrow(
      /open-users: негодный пример: people\.1\.timeZone — /,
    );
  });

  it('production — отказ сборки: нужен адрес сервиса', () => {
    expect(() => start({ people: [] }, 'production')).toThrow(
      'нужен адрес сервиса',
    );
  });
});

describe('users({ people, file }) — помнить между запусками', () => {
  const dir = useTempDir('open-users-people-');

  it('людей помнит файл, а примеры после первой записи не действуют', async () => {
    const file = dir().file('users.json');
    const boris = expectOk(await register(start({ people: [ANNA], file }), 2));

    const again = start({
      people: [person({ uuid: testUuid(3), name: 'Вера', telegramId: 3 })],
      file,
    });

    expect(expectOk(await find(again, 2))).toEqual(boris);
    expect(expectOk(await find(again, 1))).toEqual(ANNA);
    expectErr(await find(again, 3), 'USER_TELEGRAM_NOT_FOUND');
  });

  it('в файле null — сбой, а не примеры; файл цел', async () => {
    const file = dir().file('users.json');
    await Bun.write(file, 'null');
    const api = start({ people: [ANNA], file });

    expectErr(await register(api, 2), 'SERVER_INTERNAL');
    expect(await Bun.file(file).text()).toBe('null');
  });
});
