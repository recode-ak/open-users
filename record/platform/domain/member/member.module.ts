import { ModuleDef } from 'dmg-core';
import { UserModuleDef } from '../user/contract';
import { MemberArDef } from './member/member.ar';
import { GetMemberUcDef } from './member/uc/get-member.uc';
import { GrantRoleUcDef } from './member/uc/grant-role.uc';
import { RevokeRoleUcDef } from './member/uc/revoke-role.uc';
// gen:defs:imports

export const MemberModuleDef = ModuleDef.define({
  name: 'member',
  label: 'TODO: название модуля',
  description: 'TODO: что делает модуль',
  dependsOn: [
    UserModuleDef,
    // gen:defs:dependsOn
  ],
  aggregates: [
    MemberArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    GetMemberUcDef,
    GrantRoleUcDef,
    RevokeRoleUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
});
