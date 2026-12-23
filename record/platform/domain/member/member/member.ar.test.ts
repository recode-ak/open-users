import { describe, expect, it } from 'bun:test';
import { expectOk, testUuid } from 'dmg-core/testing';
import { MemberAr } from './member.ar';

const T0 = Date.UTC(2026, 9, 1);
const T1 = T0 + 1;

const withAdmin = () => {
  const record = expectOk(MemberAr.create({ uuid: testUuid(1) }, T0));
  expectOk(record.grantRole('ADMIN', T0));
  return record;
};

describe('MemberAr', () => {
  it('новая запись — без ролей', () => {
    const record = expectOk(MemberAr.create({ uuid: testUuid(1) }, T0));

    expect(record.view()).toEqual({ uuid: testUuid(1), roles: [] });
  });

  it('роль выдана; повтор ничего не меняет', () => {
    const record = withAdmin();
    const before = record.snapshot();
    expectOk(record.grantRole('ADMIN', T1));

    expect(record.view().roles).toEqual(['ADMIN']);
    expect(record.snapshot()).toEqual(before);
  });

  it('роль снята; повтор ничего не меняет', () => {
    const record = withAdmin();
    expectOk(record.revokeRole('ADMIN', T1));
    const before = record.snapshot();
    expectOk(record.revokeRole('ADMIN', T1 + 1));

    expect(record.view().roles).toEqual([]);
    expect(record.snapshot()).toEqual(before);
  });
});
