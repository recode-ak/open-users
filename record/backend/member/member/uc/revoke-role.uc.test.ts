import { beforeEach, describe, expect, it } from 'bun:test';
import {
  type Caller,
  DelegateCaller,
  type Identified,
  SystemCaller,
  UserCaller,
} from 'dmg-core';
import { ModuleFacades } from 'dmg-core/app';
import {
  expectErr,
  expectOk,
  testAppContext,
  testTrace,
  testUuid,
} from 'dmg-core/testing';
import { MemberAr, MemberModuleDef } from '../../../../platform/domain/member';
import { MemberRepoFake } from '../member.repo.fake';
import { GetMemberUc } from './get-member.uc';
import { RevokeRoleUc } from './revoke-role.uc';

const ANNA = testUuid(1);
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

let repo: MemberRepoFake;
beforeEach(async () => {
  repo = new MemberRepoFake();
  await seedAdmin(BOSS);
});

const deps = () => ({
  app: testAppContext().app,
  facades: new ModuleFacades(),
  memberRepo: repo,
});
const revoke = (caller: Caller<Identified>) =>
  new RevokeRoleUc(deps(), MemberModuleDef).handle(
    { userId: ANNA, role: 'ADMIN' },
    caller,
    testTrace(),
  );
const roles = async () =>
  expectOk(
    await new GetMemberUc(deps(), MemberModuleDef).handle(
      { userId: ANNA },
      system,
      testTrace(),
    ),
  ).roles;
const seedAdmin = async (uuid: string) => {
  const at = Date.UTC(2026, 9, 1);
  const record = expectOk(MemberAr.create({ uuid }, at));
  expectOk(record.grantRole('ADMIN', at));
  await repo.save(record);
};

describe('RevokeRoleUc', () => {
  it.each([
    ['администратор', boss],
    ['система без человека', system],
  ])('%s снимает роль', async (_, caller) => {
    await seedAdmin(ANNA);

    expect(expectOk(await revoke(caller)).roles).toEqual([]);
    expect(await roles()).toEqual([]);
  });

  it.each([
    ['не администратор', stranger],
    ['система от его имени', new SystemCaller(FROM, stranger)],
  ])('%s — ACCESS_DENIED, роль на месте', async (_, caller) => {
    await seedAdmin(ANNA);

    expectErr(await revoke(caller), 'ACCESS_DENIED');
    expect(await roles()).toEqual(['ADMIN']);
  });

  it('записи нет — ролей нет, и запись не заводится', async () => {
    expect(expectOk(await revoke(boss))).toEqual({
      uuid: ANNA,
      roles: [],
    });
    expect(await repo.findById(ANNA)).toBeUndefined();
  });

  it('заместителю администратора закрыто', async () => {
    expectErr(await revoke(deputy), 'UNAUTHORIZED');
  });
});
