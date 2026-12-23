import { describe, expect, it } from 'bun:test';
import type { StateOf } from 'dmg-core';
import { JsonFile, VersionConflict } from 'dmg-core/app';
import { expectOk, RepoContract, testUuid, useTempDir } from 'dmg-core/testing';
import { UserAr, type UserArDef } from '../../../platform/domain/user';
import { stored, T0 } from '../../../platform/domain/user/testing';
import type { UserRepo } from '../user/user.repo';
import { UserRepoFake } from '../user/user.repo.fake';
import { UserJsonRepo } from './user.json-repo';

const U1 = testUuid(1);
const U2 = testUuid(2);
const U3 = testUuid(3);
const rows = () => [
  stored({ uuid: U1, telegramId: 1 }),
  stored({ uuid: U2, telegramId: 2 }),
  stored({ uuid: U3, telegramId: 3 }),
];
const fresh = (uuid: string, telegramId: number) =>
  expectOk(UserAr.create({ uuid, name: 'Новичок', telegramId }, T0));
const one = (ar: UserAr | undefined) => (ar ? [ar] : []);

let next = 100;
new RepoContract<UserAr, StateOf<typeof UserArDef>, UserRepo>({
  name: 'UserJsonRepo',
  real: (path) => new UserJsonRepo(new JsonFile(path)),
  fake: () => new UserRepoFake(),
  sample: (uuid) => fresh(uuid, next++),
  restore: UserAr.restore,
  queries: [
    {
      name: 'findByTelegramId',
      rows: rows(),
      ask: async (repo) => one(await repo.findByTelegramId(2)),
      expect: [U2],
    },
    {
      name: 'findByTelegramId: нет записи',
      rows: rows(),
      ask: async (repo) => one(await repo.findByTelegramId(999)),
      expect: [],
    },
    {
      name: 'findByIds',
      rows: rows(),
      ask: (repo) => repo.findByIds([U3, testUuid(9), U1]),
      expect: [U1, U3],
      order: 'any',
    },
  ],
}).describe();

describe('UserJsonRepo: один номер Telegram — один человек', () => {
  const dir = useTempDir('user-json-repo-');
  const file = () => dir().file('users.json');

  it('две новые записи с одним номером разом — вторая VersionConflict', async () => {
    const repo = new UserJsonRepo(new JsonFile(file()));

    const [first, second] = await Promise.allSettled([
      repo.save(fresh(U1, 555)),
      repo.save(fresh(U2, 555)),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({
      status: 'rejected',
      reason: expect.any(VersionConflict),
    });
    const saved = await Bun.file(file()).json();
    expect(saved.map((r: { uuid: string }) => r.uuid)).toEqual([U1]);
  });

  it.each([
    { title: 'номером', second: { uuid: U2 }, reason: 'Один номер Telegram' },
    { title: 'uuid', second: { telegramId: 2 }, reason: 'Один uuid' },
  ])(
    'в файле двое с одним $title — исключение на чтении и записи, файл цел',
    async ({ second, reason }) => {
      const twins = JSON.stringify([
        stored({ uuid: U1 }),
        stored({ uuid: U1, ...second }),
      ]);
      await Bun.write(file(), twins);
      const repo = new UserJsonRepo(new JsonFile(file()));

      await expect(repo.findById(U1)).rejects.toThrow(reason);
      await expect(repo.save(fresh(U3, 777))).rejects.toThrow(reason);
      expect(await Bun.file(file()).text()).toBe(twins);
    },
  );
});
