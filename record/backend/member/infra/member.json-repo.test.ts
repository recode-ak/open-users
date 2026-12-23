import type { StateOf } from 'dmg-core';
import { expectOk, RepoContract } from 'dmg-core/testing';
import {
  type CreateMember,
  MemberAr,
  type MemberArDef,
} from '../../../platform/domain/member';
import type { MemberRepo } from '../member/member.repo';
import { MemberRepoFake } from '../member/member.repo.fake';
import { MemberJsonRepo } from './member.json-repo';

const ID = '0b6f2c1e-8a4d-4f3b-9c2e-1d5a7b9e3f10';
const T0 = Date.UTC(2026, 9, 1);
const createInput: CreateMember = {
  uuid: ID,
};

// Выборку порта (`find*`) — сценарием в `queries`:
// node_modules/dmg-core/docs/reference/repo-contract.md
new RepoContract<MemberAr, StateOf<typeof MemberArDef>, MemberRepo>({
  name: 'MemberJsonRepo',
  real: (path) => new MemberJsonRepo(path),
  fake: () => new MemberRepoFake(),
  sample: (uuid) => expectOk(MemberAr.create({ ...createInput, uuid }, T0)),
  restore: MemberAr.restore,
}).describe();
