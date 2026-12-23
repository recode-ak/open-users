import { expect, it } from 'bun:test';
import { SystemCaller, UserCaller } from 'dmg-core';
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

const ANNA = testUuid(1);
const system = new SystemCaller({ kind: 'app', module: 'app', name: 'start' });
const uc = (memberRepo: MemberRepoFake) =>
  new GetMemberUc(
    { app: testAppContext().app, facades: new ModuleFacades(), memberRepo },
    MemberModuleDef,
  );

it('записи нет — роли пусты, а не отказ', async () => {
  const res = await uc(new MemberRepoFake()).handle(
    { userId: ANNA },
    system,
    testTrace(),
  );

  expect(expectOk(res)).toEqual({ uuid: ANNA, roles: [] });
});

it('роли из записи', async () => {
  const repo = new MemberRepoFake();
  const at = Date.UTC(2026, 9, 1);
  const record = expectOk(MemberAr.create({ uuid: ANNA }, at));
  expectOk(record.grantRole('ADMIN', at));
  await repo.save(record);
  const res = await uc(repo).handle({ userId: ANNA }, system, testTrace());

  expect(expectOk(res).roles).toEqual(['ADMIN']);
});

it('человеку закрыта', async () => {
  const res = await uc(new MemberRepoFake()).handle(
    { userId: ANNA },
    new UserCaller({ uuid: ANNA }),
    testTrace(),
  );

  expectErr(res, 'UNAUTHORIZED');
});
