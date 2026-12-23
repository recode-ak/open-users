import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { MemberArDef, MemberView } from '../member.ar';
import { MemberPolicy } from '../member.policy';
import { MemberRole, MemberState } from '../member.state';

/**
 * Общих людей не спрашивает: снять роль можно и при их сбое. Заместителю
 * закрыто, как и выдача.
 */
export const RevokeRoleUcDef = UseCaseDef.define({
  name: 'revokeRole',
  label: 'Снять роль',
  description: 'Снимает у человека роль; её нет — ничего не меняется.',
  type: 'command',
  aggregate: MemberArDef,
  callers: ['user', 'system'],
  personal: true,
  policy: MemberPolicy.rules.canManageRoles,
  input: v.object({ userId: MemberState.entries.uuid, role: MemberRole }),
  output: MemberView,
  errors: [],
});
