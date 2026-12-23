import { expect, it } from 'bun:test';
import { type Identified, SystemCaller } from 'dmg-core';
import { JsonFile, ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  testAppContext,
  testTrace,
  useTempDir,
} from 'dmg-core/testing';
import { UserModuleDef } from '../../../../platform/domain/user';
import { UserJsonRepo } from '../../infra/user.json-repo';
import { RegisterByTelegramUc } from './register-by-telegram.uc';

const dir = useTempDir('register-race-');
const system = new SystemCaller<Identified>({
  kind: 'app',
  module: 'probe',
  name: 'probe',
});

/** Первые два поиска отвечают только вместе: оба — до первой записи. */
class RacingRepo extends UserJsonRepo {
  private searches = 0;
  private readonly both = Promise.withResolvers<void>();

  override async findByTelegramId(telegramId: number) {
    const found = await super.findByTelegramId(telegramId);
    if (++this.searches === 2) this.both.resolve();
    await this.both.promise;
    return found;
  }
}

it('две регистрации с одним номером разом — обе получают одного человека', async () => {
  const file = dir().file('users.json');
  const userRepo = new RacingRepo(new JsonFile(file));
  const uc = new RegisterByTelegramUc(
    { app: testAppContext().app, facades: new ModuleFacades(), userRepo },
    UserModuleDef,
  );
  const register = () =>
    uc.handle({ telegramId: 5, name: 'Анна' }, system, testTrace());

  const [first, second] = await Promise.all([register(), register()]);

  expect(expectOk(first)).toEqual(expectOk(second));
  expect(await Bun.file(file).json()).toHaveLength(1);
});

it('прочий сбой не повторяется', async () => {
  let searches = 0;
  class BrokenRepo extends UserJsonRepo {
    override async findByTelegramId(): Promise<undefined> {
      searches++;
      throw new Error('файл испорчен');
    }
  }
  const uc = new RegisterByTelegramUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades(),
      userRepo: new BrokenRepo(new JsonFile(dir().file('users.json'))),
    },
    UserModuleDef,
  );

  const res = await uc.handle({ telegramId: 5 }, system, testTrace());

  expectErr(res, 'SERVER_INTERNAL');
  expect(searches).toBe(1);
});
