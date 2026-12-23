import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { Identified } from 'dmg-core';
import { ApiApp, Trace } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  testAppContext,
  testTrace,
  testUuid,
  useTempDir,
} from 'dmg-core/testing';
import { RenameUserUcDef, UserModuleDef } from 'open-users';
import {
  type UsersSource,
  users,
  Visitors,
  type VisitorsSpec,
} from 'open-users/connect';
import { LiveService } from './live-service.fixture';

// Приложение без заготовки ролей: права — свои, из `subject`.

const ANNA = { uuid: testUuid(1), name: 'Анна', telegramId: 1, nick: 'anna' };
type AppUser = Identified & { readonly title: string };

const dir = useTempDir('open-users-visitors-');
let service: LiveService;

beforeEach(() => {
  service = new LiveService(ANNA);
});
afterEach(() => service.down());

function start(
  source: Partial<UsersSource> = {},
  subject?: VisitorsSpec<AppUser>['subject'],
) {
  const { app, logs } = testAppContext();
  const api = new ApiApp<AppUser>(app, [
    users({ url: service.url, app: 'bot', ...source }),
  ]);
  const visitors = new Visitors<AppUser>({
    api,
    logger: app.logger,
    subject:
      subject ?? (({ uuid, name }) => ({ uuid, title: `Мастер ${name}` })),
  });
  return { api, visitors, logs };
}
const known = { register: false };
const anyone = { register: true };

describe('Visitors.byId', () => {
  it('знакомый — субъект приложения и запись из сервиса', async () => {
    const { visitors } = start();
    const visitor = expectOk(await visitors.byId(ANNA.uuid, testTrace()));

    expect(visitor.caller.subject()).toEqual({
      uuid: ANNA.uuid,
      title: 'Мастер Анна',
    });
    expect(visitor.user).toMatchObject(ANNA);
  });

  it('нет uuid — гость без запроса; сервис такого не знает — гость', async () => {
    const { visitors } = start();

    const nobody = expectOk(await visitors.byId(undefined, testTrace()));
    expect(nobody.caller.kind).toBe('guest');
    expect(service.requests).toEqual([]);

    const unknown = expectOk(await visitors.byId(testUuid(9), testTrace()));
    expect(unknown.caller.kind).toBe('guest');
    expect(unknown.user).toBeUndefined();
  });

  it('сервис недоступен — отказ, а не гость', async () => {
    const { visitors } = start();
    await service.down();
    expectErr(
      await visitors.byId(ANNA.uuid, testTrace()),
      'SERVICE_UNAVAILABLE',
    );
  });

  it('поломка — исключение, а не «недоступен»', async () => {
    const { visitors } = start();
    service.around = async () => Response.json({ ok: true, value: {} });
    await expect(visitors.byId(ANNA.uuid, testTrace())).rejects.toMatchObject({
      message: expect.stringContaining('SERVER_INTERNAL'),
      cause: { code: 'SERVER_INTERNAL' },
    });
  });
});

describe('subject приложения', () => {
  it('другой uuid — исключение', async () => {
    const { visitors } = start({}, () => ({ uuid: testUuid(5), title: '' }));
    await expect(visitors.byId(ANNA.uuid, testTrace())).rejects.toThrow(
      'не тот uuid',
    );
  });

  it('после сверки ника видит новый', async () => {
    const { visitors } = start({}, ({ uuid, nick = '' }) => ({
      uuid,
      title: nick,
    }));
    const visitor = expectOk(
      await visitors.byTelegram(
        { telegramId: 1, nick: 'new' },
        testTrace(),
        known,
      ),
    );
    expect(visitor.caller.subject()?.title).toBe('new');
  });
});

describe('Visitors.byTelegram', () => {
  it('знакомый с тем же ником — человек, ничего не правится', async () => {
    const { visitors } = start();

    const visitor = expectOk(
      await visitors.byTelegram(
        { telegramId: 1, name: 'Другое', nick: ' anna ' },
        testTrace(),
        anyone,
      ),
    );

    expect(visitor.user).toMatchObject(ANNA);
    expect(service.requests).toEqual(['getUserByTelegramId']);
  });

  it('незнакомый: без регистрации — гость, с ней — заведён', async () => {
    const { visitors } = start();
    const sender = { telegramId: 7, name: '@', nick: 'vera' };

    const guest = expectOk(
      await visitors.byTelegram(sender, testTrace(), known),
    );
    expect(guest.caller.kind).toBe('guest');

    const made = expectOk(
      await visitors.byTelegram(sender, testTrace(), anyone),
    );
    expect(made.caller.kind).toBe('user');
    expect(made.user).toMatchObject({
      telegramId: 7,
      name: 'Без имени',
      nameSource: 'default',
      nick: 'vera',
    });
  });

  it('имя годится — остаётся; пустой ник — это «ника нет», сверять нечего', async () => {
    const { visitors } = start();
    const sender = { telegramId: 7, name: 'Вера', nick: ' ' };

    for (const mode of [anyone, known]) {
      const { user } = expectOk(
        await visitors.byTelegram(sender, testTrace(), mode),
      );
      expect(user?.name).toBe('Вера');
      expect(user?.nick).toBeUndefined();
    }
    expect(service.requests).not.toContain('syncNick');
  });

  it.each([
    { title: 'сменился', nick: 'new_anna', expected: 'new_anna' },
    { title: 'пропал', nick: undefined, expected: undefined },
  ])(
    'ник $title — сверен, и правка с тем же номером запроса проходит',
    async ({ nick, expected }) => {
      const { api, visitors } = start();
      const trace = Trace.fromRequest({ requestId: crypto.randomUUID() });

      const visitor = expectOk(
        await visitors.byTelegram({ telegramId: 1, nick }, trace, known),
      );
      expect(visitor.user?.nick).toBe(expected);

      const renamed = await api.dispatch(
        UserModuleDef,
        RenameUserUcDef.command({ name: 'Аня' }),
        visitor.caller,
        trace,
      );
      expect(expectOk(renamed).nick).toBe(expected);
    },
  );

  it('ник не сверился — вход не сорван, запись в журнал', async () => {
    const { visitors, logs } = start();
    service.around = async (run) =>
      service.requests.at(-1) === 'syncNick' ? new Response('обрыв') : run();

    const visitor = expectOk(
      await visitors.byTelegram(
        { telegramId: 1, nick: 'new' },
        testTrace(),
        known,
      ),
    );

    expect(visitor.user).toMatchObject(ANNA);
    expect(logs).toContainEqual(
      expect.objectContaining({ level: 'warn', message: 'Ник не сверен' }),
    );
  });

  it('сервис недоступен: знакомого узнаёт копия, незнакомый — отказ, а не гость', async () => {
    const { visitors } = start({ copy: dir().file('copy.json') });
    expectOk(await visitors.byId(ANNA.uuid, testTrace()));
    await service.down();

    const visitor = expectOk(
      await visitors.byTelegram(
        { telegramId: 1, nick: 'anna' },
        testTrace(),
        anyone,
      ),
    );
    expect(visitor.user).toMatchObject(ANNA);

    for (const mode of [known, anyone]) {
      expectErr(
        await visitors.byTelegram({ telegramId: 7 }, testTrace(), mode),
        'SERVICE_UNAVAILABLE',
      );
    }
  });
});
