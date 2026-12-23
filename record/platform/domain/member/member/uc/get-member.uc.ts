import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { MemberArDef, MemberView } from '../member.ar';
import { MemberState } from '../member.state';

/**
 * Для сборки: из ответа она строит пользователя с ролями. Записи нет — роли
 * пусты, а не отказ: проглоченный отказ молча лишил бы человека прав.
 */
export const GetMemberUcDef = UseCaseDef.define({
  name: 'getMember',
  label: 'Роли человека',
  description: 'Роли человека в приложении; записи нет — ролей нет.',
  type: 'query',
  aggregate: MemberArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.object({ userId: MemberState.entries.uuid }),
  output: MemberView,
  errors: [],
});
