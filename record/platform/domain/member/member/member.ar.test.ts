import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { MemberAr } from './member.ar';

const T0 = Date.UTC(2026, 9, 1);
const T1 = T0 + 1;

const admin = () => {
  const member = expectOk(MemberAr.create({ uuid: testUuid(1) }, T0));
  expectOk(member.grantRole('ADMIN', T0));
  return member;
};

describe('MemberAr', () => {
  it('новая запись — без ролей', () => {
    const member = expectOk(MemberAr.create({ uuid: testUuid(1) }, T0));

    expect(member.view()).toEqual({ uuid: testUuid(1), roles: [] });
  });

  it('роль выдана; повтор ничего не меняет', () => {
    const member = admin();
    const before = member.snapshot();
    expectOk(member.grantRole('ADMIN', T1));

    expect(member.view().roles).toEqual(['ADMIN']);
    expect(member.snapshot()).toEqual(before);
  });

  it('роль снята; повтор ничего не меняет', () => {
    const member = admin();
    expectOk(member.revokeRole('ADMIN', T1));
    const before = member.snapshot();
    expectOk(member.revokeRole('ADMIN', T1 + 1));

    expect(member.view().roles).toEqual([]);
    expect(member.snapshot()).toEqual(before);
  });
});
