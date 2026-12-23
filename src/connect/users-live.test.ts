import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { type Identified, SystemCaller, UserCaller } from 'dmg-core';
import { ApiApp } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  TEST_NOW,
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
import { LiveService } from './live-service.fixture';

// Приложение на живом сервисе: настоящий HTTP на этой же машине, сервис
// включают и выключают. Случаи — таблица § 5 договора.

const HOUR = 3_600_000;
const ANNA = { uuid: testUuid(1), name: 'Анна', telegramId: 1 };
const BORIS = { uuid: testUuid(2), name: 'Борис', telegramId: 2 };
const STRANGER = testUuid(9);
const system = new SystemCaller<Identified>({
  kind: 'app',
  module: 'app',
  name: 'probe',
});
const anna = new UserCaller<Identified>({ uuid: ANNA.uuid });

const dir = useTempDir('open-users-copy-');
const copyFile = () => dir().file('copy.json');
let service: LiveService;

beforeEach(() => {
  service = new LiveService(ANNA, BORIS);
});
afterEach(() => service.down());

/** Приложение-потребитель: операции людей через свой `ApiApp`. */
function start(source: UsersSource) {
  const context = testAppContext();
  const api = new ApiApp<Identified>(context.app, [users(source)]);
  return {
    logs: context.logs,
    later: (ms: number) => context.setNow(TEST_NOW + ms),
    byIds: (...userIds: string[]) =>
      api.dispatch(
        UserModuleDef,
        GetUsersByIdsUcDef.command({ userIds }),
        system,
        testTrace(),
      ),
    byNumber: (telegramId: number) =>
      api.dispatch(
        UserModuleDef,
        GetUserByTelegramIdUcDef.command({ telegramId }),
        system,
        testTrace(),
      ),
    register: (telegramId: number, name = 'Вера') =>
      api.dispatch(
        UserModuleDef,
        RegisterByTelegramUcDef.command({ telegramId, name }),
        system,
        testTrace(),
      ),
    rename: (name: string, caller = anna) =>
      api.dispatch(
        UserModuleDef,
        RenameUserUcDef.command({ name }),
        caller,
        testTrace(),
      ),
    setTimeZone: (timeZone: string) =>
      api.dispatch(
        UserModuleDef,
        SetTimeZoneUcDef.command({ timeZone }),
        anna,
        testTrace(),
      ),
    syncNick: (nick: string) =>
      api.dispatch(
        UserModuleDef,
        SyncNickUcDef.command({ nick }),
        anna,
        testTrace(),
      ),
  };
}

const direct = () => start({ url: service.url, app: 'probe' });
const copied = (copyMaxAge?: number) =>
  start({
    url: service.url,
    app: 'probe',
    copy: copyFile(),
    ...(copyMaxAge === undefined ? {} : { copyMaxAge }),
  });
const names = (res: { users: readonly { name: string }[] }) =>
  res.users.map(({ name }) => name);
const errors = (app: ReturnType<typeof start>) =>
  app.logs.filter(({ level }) => level === 'error').map((r) => r.message);

describe('смена источника', () => {
  it.each([
    {
      title: 'люди в памяти',
      source: (): UsersSource => ({ people: [person(ANNA)] }),
    },
    {
      title: 'сервис без копии',
      source: (): UsersSource => ({ url: service.url, app: 'probe' }),
    },
    {
      title: 'сервис с копией',
      source: (): UsersSource => ({
        url: service.url,
        app: 'probe',
        copy: copyFile(),
      }),
    },
  ])(
    '$title: один и тот же код, шесть операций отвечают',
    async ({ source }) => {
      const app = start(source());

      expect(expectOk(await app.byNumber(1))).toMatchObject(ANNA);
      const vera = expectOk(await app.register(3));
      expectOk(await app.rename('Аня'));
      expectOk(await app.setTimeZone('asia/oral'));
      expectOk(await app.syncNick('anya'));

      const res = expectOk(await app.byIds(vera.uuid, STRANGER, ANNA.uuid));
      expect(res.unavailable).toEqual([]);
      expect(res.users).toMatchObject([
        { name: 'Вера', telegramId: 3 },
        { name: 'Аня', timeZone: 'Asia/Oral', nick: 'anya', telegramId: 1 },
      ]);
    },
  );
});

describe('список любой длины', () => {
  const many = Array.from({ length: 248 }, (_, i) => testUuid(i + 100));

  it.each([
    { title: 'без копии', open: direct },
    { title: 'с копией', open: copied },
  ])('$title: 250 uuid — части по 100, ответ полный', async ({ open }) => {
    const app = open();

    const res = expectOk(await app.byIds(ANNA.uuid, ...many, BORIS.uuid));

    expect(names(res)).toEqual(['Анна', 'Борис']);
    expect(service.requests).toEqual([
      'getUsersByIds:100',
      'getUsersByIds:100',
      'getUsersByIds:50',
    ]);
  });

  it.each([
    { title: 'без копии', open: direct },
    { title: 'с копией', open: copied },
  ])('$title: пустой список — пустой ответ без запроса', async ({ open }) => {
    expect(expectOk(await open().byIds())).toEqual({
      users: [],
      unavailable: [],
    });
    expect(service.requests).toEqual([]);
  });

  it('uuid с повтором — человек один раз', async () => {
    const res = expectOk(await copied().byIds(ANNA.uuid, ANNA.uuid));
    expect(names(res)).toEqual(['Анна']);
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  const failSecond = () => {
    service.around = async (run) =>
      service.requests.length === 2 ? new Response('обрыв') : run();
  };

  it('вторая часть молчит — третью не спрашивают, о них отвечает копия', async () => {
    const app = copied();
    expectOk(await app.byNumber(2));
    app.later(HOUR);
    service.requests.length = 0;
    failSecond();

    const res = expectOk(await app.byIds(ANNA.uuid, ...many, BORIS.uuid));

    expect(names(res)).toEqual(['Анна', 'Борис']);
    expect(res.unavailable).toEqual(many.slice(99));
    expect(service.requests).toHaveLength(2);
  });

  it('вторая часть молчит, копии нет — недоступен весь список', async () => {
    failSecond();
    expectErr(
      await direct().byIds(ANNA.uuid, ...many, BORIS.uuid),
      'SERVICE_UNAVAILABLE',
    );
  });
});

describe('копия при работающем сервисе', () => {
  it('моложе часа — отвечает копия, без запроса', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    app.later(HOUR - 1);

    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);
    expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it('старше часа — сервис, и ответ обновляет копию', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    expectOk(await direct().rename('Аня'));
    expect(expectOk(await app.byNumber(1)).name).toBe('Анна');

    app.later(HOUR);

    expect(expectOk(await app.byNumber(1)).name).toBe('Аня');
    await service.down();
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
  });

  it('перечитали устаревшего и спросили незнакомого — журнал чист', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    app.later(HOUR);

    expectOk(await app.byIds(ANNA.uuid, STRANGER));

    expect(errors(app)).toEqual([]);
  });

  it('часы перевели назад — копия из будущего свежей не считается', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    app.later(-1);
    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toHaveLength(2);
  });

  it('свой возраст копии — из настройки', async () => {
    const app = copied(1000);
    expectOk(await app.byIds(ANNA.uuid));
    app.later(1000);
    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toHaveLength(2);
  });

  it('удачная правка сразу в копии', async () => {
    const app = copied();
    expectOk(await app.rename('Аня'));
    await service.down();
    expect(expectOk(await app.byNumber(1)).name).toBe('Аня');
  });

  it('ответ чтения, который обогнала правка, копию не портит', async () => {
    const app = copied();
    const held = Promise.withResolvers<void>();
    const answered = Promise.withResolvers<void>();
    service.around = async (run) => {
      const response = await run();
      answered.resolve();
      await held.promise;
      return response;
    };
    const reading = app.byIds(ANNA.uuid);
    await answered.promise;
    service.around = (run) => run();
    expectOk(await app.rename('Аня'));
    held.resolve();
    await reading;

    expect(expectOk(await app.byNumber(1)).name).toBe('Аня');
  });
});

describe('сервис недоступен, копия есть', () => {
  it('человек в копии — копия любого возраста, и после перезапуска', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();
    app.later(1000 * HOUR);
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);

    const again = copied();
    again.later(1000 * HOUR);
    expect(names(expectOk(await again.byIds(ANNA.uuid)))).toEqual(['Анна']);
  });

  it('кого получили по uuid, того находят по номеру; известного не регистрируют', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();
    app.later(2 * HOUR);

    expect(expectOk(await app.byNumber(1))).toMatchObject(ANNA);
    expect(expectOk(await app.register(1))).toMatchObject(ANNA);
  });

  it('в копии не все — остальные в unavailable', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();

    const res = expectOk(await app.byIds(BORIS.uuid, ANNA.uuid));

    expect(names(res)).toEqual(['Анна']);
    expect(res.unavailable).toEqual([BORIS.uuid]);
  });

  it('в копии никого из спрошенных — SERVICE_UNAVAILABLE, а не «нет такого»', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();

    expectErr(await app.byIds(BORIS.uuid), 'SERVICE_UNAVAILABLE');
    expectErr(await app.byNumber(2), 'SERVICE_UNAVAILABLE');
  });

  it('правка и регистрация незнакомого — SERVICE_UNAVAILABLE, ничего не отложено', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    expectErr(await app.register(3), 'SERVICE_UNAVAILABLE');

    service.requests.length = 0;
    service.up(ANNA, BORIS);

    expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    expectErr(await app.byNumber(3), 'USER_TELEGRAM_NOT_FOUND');
    expect(service.requests).toEqual([
      'getUserByTelegramId',
      'getUserByTelegramId',
    ]);
  });

  it('чтение, начатое до оборванной правки, сомнений не снимает — и после перезапуска', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    app.later(HOUR);
    const held = Promise.withResolvers<void>();
    const answered = Promise.withResolvers<void>();
    service.around = async (run) => {
      const response = await run();
      answered.resolve();
      await held.promise;
      return response;
    };
    const reading = app.byIds(ANNA.uuid);
    await answered.promise;
    service.around = async (run) => {
      await run();
      return new Response('обрыв');
    };
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    service.around = (run) => run();
    held.resolve();
    await reading;

    for (const reader of [copied(), app]) {
      expect(names(expectOk(await reader.byIds(ANNA.uuid)))).toEqual(['Аня']);
    }
  });

  it('две правки, ответы в обратном порядке — читается верное, и после перезапуска', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    const held = Promise.withResolvers<void>();
    const executed = Promise.withResolvers<void>();
    service.around = async (run) => {
      const response = await run();
      executed.resolve();
      await held.promise;
      return response;
    };
    const renaming = app.rename('Аня');
    await executed.promise;
    service.around = (run) => run();
    expectOk(await app.setTimeZone('Asia/Oral'));
    held.resolve();
    expectOk(await renaming);

    for (const reader of [copied(), app]) {
      expect(expectOk(await reader.byIds(ANNA.uuid)).users).toMatchObject([
        { name: 'Аня', timeZone: 'Asia/Oral' },
      ]);
    }
  });

  it.each([
    { title: 'удалась', broken: false },
    { title: 'оборвалась', broken: true },
  ])(
    'чтение началось, пока правка шла, а она $title — старое свежим не станет',
    async ({ broken }) => {
      const app = copied();
      expectOk(await app.byIds(ANNA.uuid));
      const sent = Promise.withResolvers<void>();
      const execute = Promise.withResolvers<void>();
      const readOld = Promise.withResolvers<void>();
      const deliver = Promise.withResolvers<void>();
      service.around = async (run) => {
        if (service.requests.at(-1) === 'renameUser') {
          sent.resolve();
          await execute.promise;
          const response = await run();
          return broken ? new Response('обрыв') : response;
        }
        const response = await run();
        readOld.resolve();
        if (!broken) await deliver.promise;
        return response;
      };
      const renaming = app.rename('Аня');
      await sent.promise;
      const reading = app.byIds(ANNA.uuid);
      await readOld.promise;
      // Оборвалась — чтение успело лечь в копию; удалась — его ответ ещё в пути.
      if (broken) await reading;
      execute.resolve();
      expect((await renaming).ok).toBe(!broken);
      deliver.resolve();
      await reading;
      service.around = (run) => run();

      expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
    },
  );

  it('оборванная правка исполнилась после чтения — минуту спрашивают сервис, потом копию', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    service.around = async () => new Response('обрыв');
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    service.around = (run) => run();
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);
    expectOk(await direct().rename('Аня'));

    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);

    app.later(60_000);
    expectOk(await app.byIds(ANNA.uuid));
    service.requests.length = 0;
    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toEqual([]);
  });

  it('процесс упал, не дождавшись ответа правки, — новый переспросит сервис', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    const executed = Promise.withResolvers<void>();
    service.around = async (run) => {
      await run();
      executed.resolve();
      return new Promise<Response>(() => {});
    };
    void app.rename('Аня');
    await executed.promise;
    service.around = (run) => run();

    expect(names(expectOk(await copied().byIds(ANNA.uuid)))).toEqual(['Аня']);
  });

  it('бессрочная копия правку не прячет', async () => {
    const app = copied(Number.POSITIVE_INFINITY);
    expectOk(await app.byIds(ANNA.uuid));
    expectOk(await app.rename('Аня'));
    expectOk(await direct().rename('Анюта'));
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анюта']);
  });

  it('связь оборвалась на правке — следующее чтение идёт к сервису, хотя копия свежая', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    service.around = async (run) => {
      await run();
      return new Response('обрыв');
    };
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    service.around = (run) => run();

    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
  });
});

describe('пауза после сбоя: сервис завис', () => {
  /** Приложение, у которого в копии устаревшие Анна и Борис. */
  const stale = async (...known: string[]) => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid, ...known));
    let now = 2 * HOUR;
    app.later(now);
    service.requests.length = 0;
    const pass = (ms: number) => {
      now += ms;
      app.later(now);
    };
    /** Каждый ответ сервиса — обрыв после ожидания `ms`. */
    const hang = (ms = 3000) => {
      service.around = async () => {
        pass(ms);
        return new Response('обрыв');
      };
    };
    const revive = () => {
      service.around = (run) => run();
    };
    return { app, pass, hang, revive };
  };

  it('ждёт одно чтение, следующие 10 секунд отвечает копия; потом — снова сервис', async () => {
    const { app, pass, hang, revive } = await stale();
    hang();
    for (const _ of [1, 2, 3]) {
      expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);
      expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    }
    expect(service.requests).toEqual(['getUsersByIds:1']);

    revive();
    expectOk(await direct().rename('Аня'));
    service.requests.length = 0;
    pass(9999);
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);
    pass(1);
    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it('незнакомый — сразу «недоступен»; список — кто в копии, остальные в unavailable', async () => {
    const { app, hang } = await stale();
    hang();
    expectOk(await app.byIds(ANNA.uuid));

    expectErr(await app.byNumber(2), 'SERVICE_UNAVAILABLE');
    expectErr(await app.byIds(BORIS.uuid), 'SERVICE_UNAVAILABLE');
    const res = expectOk(await app.byIds(ANNA.uuid, BORIS.uuid));
    expect([names(res), res.unavailable]).toEqual([['Анна'], [BORIS.uuid]]);
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it('сверка ника — сразу «недоступен», и копия остаётся свежей', async () => {
    const { app, hang, revive } = await stale();
    expectOk(await app.byIds(ANNA.uuid));
    hang();
    expectErr(await app.byIds(BORIS.uuid), 'SERVICE_UNAVAILABLE');
    service.requests.length = 0;

    expectErr(await app.syncNick('anna'), 'SERVICE_UNAVAILABLE');
    revive();
    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toEqual([]);
  });

  it.each([
    [
      'правка',
      (app: ReturnType<typeof start>) => app.setTimeZone('Asia/Almaty'),
    ],
    ['регистрация', (app: ReturnType<typeof start>) => app.register(3)],
  ])('%s идёт к сервису, и удача снимает паузу', async (_, act) => {
    const { app, hang, revive } = await stale(BORIS.uuid);
    hang();
    expectOk(await app.byIds(BORIS.uuid));
    revive();
    expectOk(await act(app));
    service.requests.length = 0;

    expectOk(await app.byIds(BORIS.uuid));
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it.each([
    ['правка', (app: ReturnType<typeof start>) => app.rename('Аня')],
    ['регистрация', (app: ReturnType<typeof start>) => app.register(3)],
  ])('%s зависла — пауза и для чтений', async (_, act) => {
    const { app, hang } = await stale(BORIS.uuid);
    hang();
    expectErr(await act(app), 'SERVICE_UNAVAILABLE');
    service.requests.length = 0;

    expect(names(expectOk(await app.byIds(BORIS.uuid)))).toEqual(['Борис']);
    expect(service.requests).toEqual([]);
  });

  it('правка без ответа могла исполниться: минуту этого человека спрашивают и в паузу', async () => {
    const { app, hang, revive } = await stale(BORIS.uuid);
    hang();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    revive();
    expectOk(await direct().rename('Аня'));
    service.requests.length = 0;

    const res = expectOk(await app.byIds(BORIS.uuid, ANNA.uuid));
    expect(names(res)).toEqual(['Борис', 'Аня']);
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it('правка без ответа, сервис всё висит — о её человеке ждут раз в 10 секунд, а не каждое чтение', async () => {
    const { app, pass, hang } = await stale();
    hang();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    service.requests.length = 0;

    for (const _ of [1, 2, 3]) {
      expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Анна']);
      expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    }
    expect(service.requests).toEqual(['getUsersByIds:1']);

    pass(10_000);
    for (const _ of [1, 2, 3]) expectOk(await app.byNumber(1));
    expect(service.requests).toHaveLength(2);
  });

  it('после новой зависшей правки её человека спрашивают снова', async () => {
    const { app, hang, revive } = await stale();
    hang();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    expectOk(await app.byNumber(1));
    expectErr(await app.rename('Анюта'), 'SERVICE_UNAVAILABLE');
    revive();
    expectOk(await direct().rename('Анюта'));

    expect(expectOk(await app.byNumber(1)).name).toBe('Анюта');
  });

  it('чтение, пока правка ещё шла, вопроса после её сбоя не отменяет', async () => {
    const { app, pass, revive } = await stale();
    service.around = async (run) => {
      if (service.requests.at(-1) !== 'renameUser') return run();
      expectOk(await app.byNumber(1));
      pass(3000);
      return new Response('обрыв');
    };
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    revive();
    expectOk(await direct().rename('Аня'));

    expect(expectOk(await app.byNumber(1)).name).toBe('Аня');
  });

  it.each([
    ['другую правку', () => new Response(null), true],
    [
      'повтор — «первая ещё исполняется»',
      () =>
        Response.json(
          {
            ok: false,
            error: { code: 'REQUEST_CONFLICT', kind: 'conflict', payload: {} },
          },
          { status: 409 },
        ),
      false,
    ],
  ])(
    'ответ на %s не снимает сомнения с той, что без ответа',
    async (_, conflict, live) => {
      const { app, hang, revive } = await stale(BORIS.uuid);
      hang();
      expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
      if (live) revive();
      else service.around = async () => conflict();
      await (live ? app.setTimeZone('Asia/Almaty') : app.rename('Аня'));
      hang();
      expectOk(await app.byIds(BORIS.uuid));
      revive();
      expectOk(await direct().rename('Аня'));

      expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
    },
  );

  it('быстрый отказ снимает и начатую паузу: сервис уже не висит', async () => {
    const { app, hang } = await stale(BORIS.uuid);
    hang();
    expectOk(await app.byIds(BORIS.uuid));
    hang(5);
    expectErr(await app.register(3), 'SERVICE_UNAVAILABLE');
    service.requests.length = 0;

    expectOk(await app.byIds(BORIS.uuid));
    expect(service.requests).toHaveLength(1);
  });

  it('после минуты зависшей правки её человек ждёт, как все', async () => {
    const { app, pass, hang } = await stale();
    hang();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    pass(60_000);
    expectOk(await app.byNumber(1));
    service.requests.length = 0;

    expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    expect(service.requests).toEqual([]);
  });

  it('ник завис — его человек в паузу отвечает из копии', async () => {
    const { app, hang } = await stale();
    hang();
    expectErr(await app.syncNick('anna'), 'SERVICE_UNAVAILABLE');
    service.requests.length = 0;

    expectOk(await app.byNumber(1));
    expect(service.requests).toEqual([]);
  });

  it('быстрый отказ паузы не ставит', async () => {
    const { app, hang } = await stale();
    hang(999);
    expectOk(await app.byIds(ANNA.uuid));
    expectOk(await app.byIds(ANNA.uuid));

    expect(service.requests).toHaveLength(2);
  });

  it('медленный отказ договора и ответ не по схеме паузы не ставят', async () => {
    const { app, pass } = await stale();
    service.around = async (run) => {
      pass(3000);
      return run();
    };
    expectErr(await app.byNumber(9), 'USER_TELEGRAM_NOT_FOUND');
    service.around = async () => {
      pass(3000);
      return Response.json({ ok: true, value: { users: 'нет' } });
    };
    expectErr(await app.byIds(ANNA.uuid), 'SERVER_INTERNAL');
    expectErr(await app.byIds(ANNA.uuid), 'SERVER_INTERNAL');
    expect(service.requests).toHaveLength(3);
  });

  it('срок вышел — проверяет одно чтение, остальные тем временем из копии', async () => {
    const { app, pass, hang } = await stale();
    hang();
    expectOk(await app.byIds(ANNA.uuid));
    pass(10_000);
    service.requests.length = 0;
    const arrived = Promise.withResolvers<void>();
    const answer = Promise.withResolvers<void>();
    service.around = async (run) => {
      arrived.resolve();
      await answer.promise;
      return run();
    };
    const probe = app.byIds(ANNA.uuid);
    await arrived.promise;

    expectOk(await app.byIds(ANNA.uuid));
    expectOk(await app.byNumber(1));
    expect(service.requests).toEqual(['getUsersByIds:1']);
    answer.resolve();
    expectOk(await probe);
  });

  it('проверка ответила «нет такого» — сервис жив, паузы нет', async () => {
    const { app, pass, hang, revive } = await stale();
    hang();
    expectOk(await app.byIds(ANNA.uuid));
    pass(10_000);
    revive();
    expectErr(await app.byNumber(9), 'USER_TELEGRAM_NOT_FOUND');
    service.requests.length = 0;

    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toHaveLength(1);
  });

  it('запрос, начатый до удачного ответа, паузы не ставит', async () => {
    const { app, pass } = await stale(BORIS.uuid);
    const arrived = Promise.withResolvers<void>();
    const drop = Promise.withResolvers<void>();
    service.around = async () => {
      arrived.resolve();
      await drop.promise;
      return new Response('обрыв');
    };
    const old = app.byIds(ANNA.uuid);
    await arrived.promise;
    service.around = (run) => run();
    pass(3000);
    expectErr(await app.byNumber(9), 'USER_TELEGRAM_NOT_FOUND');
    drop.resolve();
    expectOk(await old);
    service.requests.length = 0;

    expectOk(await app.byIds(BORIS.uuid));
    expect(service.requests).toHaveLength(1);
  });

  it('часы перевели назад — паузу это не продлевает', async () => {
    const { app, pass, hang } = await stale();
    hang();
    expectOk(await app.byIds(ANNA.uuid));
    pass(-HOUR / 2);
    service.requests.length = 0;

    expectOk(await app.byIds(ANNA.uuid));
    expect(service.requests).toHaveLength(1);
  });

  it('регистрация знакомого — чтение: в паузу отвечает копия', async () => {
    const { app, hang } = await stale();
    hang(1000);
    expectOk(await app.byIds(ANNA.uuid));

    expect(expectOk(await app.register(1))).toMatchObject(ANNA);
    expect(service.requests).toEqual(['getUsersByIds:1']);
  });

  it('на правку ответили — в паузу её человек как все', async () => {
    const { app, hang } = await stale(BORIS.uuid);
    expectOk(await app.rename('Аня'));
    hang();
    expectOk(await app.byIds(BORIS.uuid));
    service.requests.length = 0;

    expect(names(expectOk(await app.byIds(ANNA.uuid)))).toEqual(['Аня']);
    expect(service.requests).toEqual([]);
  });

  it('срок вышел, но спрашивать не о ком — проверка остаётся следующему', async () => {
    const { app, pass, hang, revive } = await stale();
    expectOk(await app.byIds(ANNA.uuid));
    hang();
    expectErr(await app.byIds(BORIS.uuid), 'SERVICE_UNAVAILABLE');
    pass(10_000);
    revive();

    expectOk(await app.byIds(ANNA.uuid));
    expect(names(expectOk(await app.byIds(BORIS.uuid)))).toEqual(['Борис']);
  });

  it('без копии паузы нет: спрашивают каждый раз', async () => {
    const app = direct();
    let now = 0;
    service.around = async () => {
      now += 3000;
      app.later(now);
      return new Response('обрыв');
    };
    expectErr(await app.byIds(ANNA.uuid), 'SERVICE_UNAVAILABLE');
    expectErr(await app.byIds(ANNA.uuid), 'SERVICE_UNAVAILABLE');
    expect(service.requests).toHaveLength(2);
  });
});

describe('сервис потерял людей', () => {
  const lost = async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();
    service.up(BORIS);
    app.later(2 * HOUR);
    service.requests.length = 0;
    return app;
  };

  it.each([
    {
      title: 'чтение по uuid',
      read: async (app: ReturnType<typeof start>) =>
        expectOk(await app.byIds(ANNA.uuid)).users[0],
    },
    {
      title: 'чтение по номеру',
      read: async (app: ReturnType<typeof start>) =>
        expectOk(await app.byNumber(1)),
    },
    {
      title: 'регистрация',
      read: async (app: ReturnType<typeof start>) =>
        expectOk(await app.register(1)),
    },
  ])(
    '$title — копия и ошибка в журнал, заново не регистрируют',
    async ({ read }) => {
      const app = await lost();

      expect(await read(app)).toMatchObject(ANNA);

      expect(errors(app)).toEqual([expect.stringContaining('потерял данные')]);
      expect(service.requests).not.toContain('registerByTelegram');
    },
  );

  it('номер уже у другого uuid — верна копия, и ошибка в журнал', async () => {
    const app = await lost();
    expectOk(await direct().register(1, 'Анна'));

    expect(expectOk(await app.byNumber(1)).uuid).toBe(ANNA.uuid);
    expect(errors(app)).toEqual([expect.stringContaining('потерял данные')]);
  });

  it('правка — SERVICE_UNAVAILABLE и ошибка в журнал', async () => {
    const app = await lost();
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
    expect(errors(app)).toEqual([expect.stringContaining('потерял данные')]);
  });

  it('кого и копия не знает, правка — USER_NOT_FOUND', async () => {
    const stranger = new UserCaller<Identified>({ uuid: STRANGER });
    expectErr(await copied().rename('Аня', stranger), 'USER_NOT_FOUND');
  });
});

describe('копии нет', () => {
  it('любой сбой — SERVICE_UNAVAILABLE, даже если человека уже спрашивали', async () => {
    const app = direct();
    expectOk(await app.byIds(ANNA.uuid));
    await service.down();

    expectErr(await app.byIds(ANNA.uuid), 'SERVICE_UNAVAILABLE');
    expectErr(await app.byNumber(1), 'SERVICE_UNAVAILABLE');
    expectErr(await app.register(1), 'SERVICE_UNAVAILABLE');
    expectErr(await app.rename('Аня'), 'SERVICE_UNAVAILABLE');
  });
});

describe('ответ сервиса не по договору', () => {
  const nameless = { uuid: ANNA.uuid, telegramId: 1, createdAt: 0 };

  it.each([
    {
      title: 'список',
      value: { users: [nameless], unavailable: [] },
      fail: async (app: ReturnType<typeof start>) =>
        expectErr(await app.byIds(ANNA.uuid), 'SERVER_INTERNAL'),
    },
    {
      title: 'человек по номеру',
      value: nameless,
      fail: async (app: ReturnType<typeof start>) =>
        expectErr(await app.byNumber(1), 'SERVER_INTERNAL'),
    },
    {
      title: 'правка',
      value: nameless,
      fail: async (app: ReturnType<typeof start>) =>
        expectErr(await app.rename('Аня'), 'SERVER_INTERNAL'),
    },
  ])(
    '$title — поломка, а не «недоступен»; люди в копии прежние',
    async ({ value, fail }) => {
      const app = copied();
      expectOk(await app.byIds(ANNA.uuid));
      app.later(2 * HOUR);
      service.around = async () => Response.json({ ok: true, value });

      await fail(app);

      const saved = await Bun.file(copyFile()).json();
      expect(saved).toMatchObject([{ user: ANNA }]);
      await service.down();
      expect(expectOk(await app.byNumber(1)).name).toBe('Анна');
    },
  );
});

it('прочий отказ сервиса копией не прикрывается', async () => {
  const app = copied();
  expectOk(await app.byIds(ANNA.uuid));
  app.later(HOUR);
  service.around = async () =>
    Response.json({
      ok: false,
      error: {
        code: 'OPERATION_NOT_FOUND',
        kind: 'not_found',
        payload: { module: 'user', uc: 'getUserByTelegramId' },
      },
    });

  expectErr(await app.byNumber(1), 'OPERATION_NOT_FOUND');
  expectErr(await app.byIds(ANNA.uuid), 'OPERATION_NOT_FOUND');
});

describe('файл копии', () => {
  it.each([
    ['не JSON', '[{', 'не JSON'],
    ['не копия', '[{"user":{"telegramId":"777001"}}]', '0.user.telegramId'],
  ])(
    'битый до запуска: %s — сборка отказывает и называет файл, без значений',
    async (_, text, place) => {
      await Bun.write(copyFile(), text);

      expect(() => copied()).toThrow(`${copyFile()} испорчен`);
      expect(() => copied()).toThrow(place);
      expect(() => copied()).not.toThrow('777001');
      expect(await Bun.file(copyFile()).text()).toBe(text);
    },
  );

  it('битый на ходу — правка не уходит к сервису, а значения в журнал не попадают', async () => {
    const app = copied();
    await Bun.write(copyFile(), '[{"user":{"telegramId":"777001"}}]');

    expectErr(await app.rename('Аня'), 'SERVER_INTERNAL');

    expect(service.requests).toEqual([]);
    expect(JSON.stringify(app.logs)).toContain('0.user.telegramId');
    expect(JSON.stringify(app.logs)).not.toContain('777001');
  });

  it('вторая часть списка — поломка: первая в копии осталась', async () => {
    const app = copied();
    const many = Array.from({ length: 100 }, (_, i) => testUuid(i + 100));
    service.around = async (run) =>
      service.requests.length === 2
        ? Response.json({ ok: true, value: {} })
        : run();

    expectErr(await app.byIds(ANNA.uuid, ...many), 'SERVER_INTERNAL');

    expect(await Bun.file(copyFile()).json()).toMatchObject([{ user: ANNA }]);
  });

  it('битый на ходу — сбой, файл цел; починили — работает без перезапуска', async () => {
    const app = copied();
    await Bun.write(copyFile(), '[{"user":{}}]');

    expectErr(await app.byIds(ANNA.uuid), 'SERVER_INTERNAL');
    expect(await Bun.file(copyFile()).text()).toBe('[{"user":{}}]');

    await Bun.write(copyFile(), '[]');
    expectOk(await app.byIds(ANNA.uuid));
  });

  it('ответы разом — в файле все', async () => {
    const app = copied();
    const numbers = Array.from({ length: 20 }, (_, i) => i + 10);

    await Promise.all(
      numbers.map(async (n) => expectOk(await app.register(n))),
    );

    expect(await Bun.file(copyFile()).json()).toHaveLength(20);
  });

  it('не записался — ошибка в журнал, а ответ есть', async () => {
    const app = copied();
    expectOk(await app.byIds(ANNA.uuid));
    // На месте файла — каталог: заменить его записью нельзя.
    await rm(copyFile());
    await mkdir(copyFile());

    expect(names(expectOk(await app.byIds(BORIS.uuid)))).toEqual(['Борис']);

    expect(errors(app)).toEqual(['Копия людей не записана в файл']);
  });
});
