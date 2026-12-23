import { beforeEach, describe, expect, it } from 'bun:test';
import {
  type Caller,
  CoreErrors,
  DelegateCaller,
  type Identified,
  ok,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  StubFacade,
  testAppContext,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import { MemberAr, MemberModuleDef } from '../../../../platform/domain/member';
import {
  GetUsersByIdsUcDef,
  UserModuleDef,
} from '../../../../platform/domain/user/contract';
import { MemberRepoFake } from '../member.repo.fake';
import { GrantRoleUc } from './grant-role.uc';

const ANNA = testUuid(1);
const anna = { uuid: ANNA, name: 'Анна', telegramId: 1, createdAt: 0 };
const BOSS = testUuid(8);
const boss = new UserCaller({ uuid: BOSS });
const stranger = new UserCaller({ uuid: testUuid(9) });
const FROM = { kind: 'app', module: 'app', name: 'start' } as const;
const system = new SystemCaller(FROM);
const deputy = new DelegateCaller(
  { uuid: BOSS },
  { uuid: testUuid(9) },
  testUuid(5),
  false,
);

const seedAdmin = async (uuid: string) => {
  const at = Date.UTC(2026, 9, 1);
  const record = expectOk(MemberAr.create({ uuid }, at));
  expectOk(record.grantRole('ADMIN', at));
  await repo.save(record);
};

let repo: MemberRepoFake;
let users: StubFacade<typeof UserModuleDef>;
beforeEach(async () => {
  repo = new MemberRepoFake();
  await seedAdmin(BOSS);
  users = new StubFacade(UserModuleDef).answer(GetUsersByIdsUcDef, () =>
    ok({ users: [anna], unavailable: [] }),
  );
});

const grant = (caller: Caller<Identified>) =>
  new GrantRoleUc(
    {
      app: testAppContext().app,
      facades: new ModuleFacades([users]),
      memberRepo: repo,
    },
    MemberModuleDef,
  ).handle({ userId: ANNA, role: 'ADMIN' }, caller, testTrace());

describe('GrantRoleUc', () => {
  it('администратор выдаёт: записи не было — заводится', async () => {
    expect(expectOk(await grant(boss))).toEqual({
      uuid: ANNA,
      roles: ['ADMIN'],
    });
    expect((await repo.findById(ANNA))?.view().roles).toEqual(['ADMIN']);
  });

  it('повтор — та же роль одна', async () => {
    expectOk(await grant(boss));

    expect(expectOk(await grant(boss)).roles).toEqual(['ADMIN']);
  });

  it('система без человека выдаёт первую роль', async () => {
    expect(expectOk(await grant(system)).roles).toEqual(['ADMIN']);
  });

  it.each([
    ['не администратор', stranger],
    ['система от имени постороннего', new SystemCaller(FROM, stranger)],
  ])('%s — ACCESS_DENIED, ничего не записано', async (_, caller) => {
    expectErr(await grant(caller), 'ACCESS_DENIED');
    expect(await repo.findById(ANNA)).toBeUndefined();
  });

  it('такого человека нет — USER_NOT_FOUND, ничего не записано', async () => {
    users.answer(GetUsersByIdsUcDef, () => ok({ users: [], unavailable: [] }));

    expectErr(await grant(system), 'USER_NOT_FOUND');
    expect(await repo.findById(ANNA)).toBeUndefined();
  });

  it.each([
    [
      'сервис молчит',
      () => CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' }),
    ],
    ['человека нет в копии', () => ok({ users: [], unavailable: [ANNA] })],
  ])('%s — SERVICE_UNAVAILABLE, а не «нет человека»', async (_, answer) => {
    users.answer(GetUsersByIdsUcDef, answer);

    expectErr(await grant(system), 'SERVICE_UNAVAILABLE');
    expect(await repo.findById(ANNA)).toBeUndefined();
  });

  it('заместителю администратора закрыто', async () => {
    expectErr(await grant(deputy), 'UNAUTHORIZED');
  });
});
