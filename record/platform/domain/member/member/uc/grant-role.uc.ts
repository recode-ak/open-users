import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef, UserErrors } from '../../../user/contract';
import { MemberArDef, MemberView } from '../member.ar';
import { MemberPolicy } from '../member.policy';
import { MemberRole, MemberState } from '../member.state';

/**
 * Система без человека — тоже: первую роль выдать больше некому. Есть ли такой
 * человек, спрашиваем у общих людей: опечатка в uuid завела бы запись никого.
 * Заместителю закрыто: роль осталась бы и после отзыва доверия.
 */
export const GrantRoleUcDef = UseCaseDef.define({
  name: 'grantRole',
  label: 'Выдать роль',
  description:
    'Выдаёт человеку роль; уже есть — ничего не меняется. Нет такого человека — USER_NOT_FOUND.',
  type: 'command',
  aggregate: MemberArDef,
  callers: ['user', 'system'],
  personal: true,
  policy: MemberPolicy.rules.canManageRoles,
  calls: [GetUsersByIdsUcDef],
  input: v.object({ userId: MemberState.entries.uuid, role: MemberRole }),
  output: MemberView,
  errors: [UserErrors.NOT_FOUND],
});
