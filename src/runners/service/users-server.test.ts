import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Identified, ok, SystemCaller } from 'dmg-core';
import {
  type EndpointApi,
  HttpCommandTransport,
  ModuleApi,
  Trace,
} from 'dmg-core/app';
import { expectErr, expectOk, MemoryLogger } from 'dmg-core/testing';
import {
  ExternalUserModuleDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
} from '../../platform/domain/user/contract';
import { stored, USER } from '../../platform/domain/user/testing';
import { App } from '../assembly/app';
import { UsersServer } from './users-server';

const SYSTEM = new SystemCaller<Identified>({
  kind: 'app',
  module: 'test',
  name: 'test',
});
const trace = () => Trace.fromRequest({ requestId: crypto.randomUUID() });

let dir: string;
let people: string;
let server: UsersServer | undefined;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'server-'));
  people = join(dir, 'user.user.json');
});
afterEach(async () => {
  await server?.stop();
  server = undefined;
  rmSync(dir, { recursive: true, force: true });
});

/** Клиент ядра — то, на чём стоит подключение пакета. */
function clientOf(url: string) {
  const logger = new MemoryLogger();
  const api = new ModuleApi(
    ExternalUserModuleDef,
    new HttpCommandTransport({ url, app: 'shop', logger }),
    logger,
  );
  return {
    read: () =>
      api.dispatch(
        GetUsersByIdsUcDef.command({ userIds: [USER] }),
        SYSTEM,
        trace(),
      ),
    register: () =>
      api.dispatch(
        RegisterByTelegramUcDef.command({ telegramId: 777, name: 'Борис' }),
        SYSTEM,
        trace(),
      ),
  };
}

/** Живой сервис на временном каталоге. */
async function live() {
  await Bun.write(people, JSON.stringify([stored()]));
  const logger = new MemoryLogger();
  const app = new App({ mode: 'production', dataDir: dir }, { logger });
  server = UsersServer.start(app, 0, logger);
  return { url: server.url, ...clientOf(server.url) };
}

describe('где слушает', () => {
  it('отвечает на 127.0.0.1 и ни на каком другом адресе машины', async () => {
    const { url, read } = await live();
    const { port } = new URL(url);
    const others = Object.values(networkInterfaces())
      .flatMap((list) => list ?? [])
      .filter(({ family, internal }) => family === 'IPv4' && !internal)
      .map(({ address }) => address);

    expect(url).toBe(`http://127.0.0.1:${port}`);
    expect(expectOk(await read()).users).toHaveLength(1);
    for (const address of ['127.0.0.2', ...others]) {
      await expect(
        fetch(`http://${address}:${port}/health`, {
          signal: AbortSignal.timeout(2000),
        }),
      ).rejects.toThrow();
    }
  });
});

describe('файл людей пропал при работе', () => {
  it('недоступен; регистрация нового файла не заводит', async () => {
    const { read, register } = await live();
    rmSync(people);

    expectErr(await read(), 'SERVICE_UNAVAILABLE');
    expectErr(await register(), 'SERVICE_UNAVAILABLE');
    expect(await Bun.file(people).exists()).toBe(false);
  });
});

describe('/health', () => {
  it('люди читаются — 200, файл пропал — 503; данных в ответе нет', async () => {
    const { url } = await live();

    const alive = await fetch(`${url}/health`);
    expect([alive.status, await alive.text()]).toEqual([200, 'жив']);
    rmSync(people);
    const broken = await fetch(`${url}/health`);
    expect([broken.status, await broken.text()]).toEqual([503, 'людей нет']);
  });
});

describe('остановка', () => {
  it('дожидается начатого запроса', async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const api: EndpointApi = {
      dispatchByName: async () => {
        entered.resolve();
        await finish.promise;
        return ok({ users: [], unavailable: [] });
      },
    };
    const slow = UsersServer.start(
      { api, checkPeople: async () => 1 },
      0,
      new MemoryLogger(),
    );
    const answer = clientOf(slow.url).read();
    await entered.promise;
    let stopped = false;
    const stopping = slow.stop().then(() => {
      stopped = true;
    });
    await Bun.sleep(50);

    expect(stopped).toBe(false);
    finish.resolve();
    expectOk(await answer);
    await stopping;
  });
});
