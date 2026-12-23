import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { MemberModuleDef } from '../../platform/domain/member';
import type { MemberRepo } from './member/member.repo';
import { GetMemberUc } from './member/uc/get-member.uc';
import { GrantRoleUc } from './member/uc/grant-role.uc';
import { RevokeRoleUc } from './member/uc/revoke-role.uc';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type MemberDeps = ModuleDeps & {
  readonly memberRepo: MemberRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля member (API-05). */
export const memberMap = {
  useCases: {
    getMember: GetMemberUc,
    grantRole: GrantRoleUc,
    revokeRole: RevokeRoleUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof MemberModuleDef, MemberDeps, Identified>;

/** Модуль member с зависимостями — для сборки приложения. */
export function createMemberModule(deps: MemberDeps) {
  return new ModuleFromDef<typeof MemberModuleDef, MemberDeps, Identified>(
    MemberModuleDef,
    memberMap,
    deps,
  );
}
