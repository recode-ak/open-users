import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserView } from '../user.ar';
import { UserErrors } from '../user.errors';
import { UserState } from '../user.state';

/** Правится тот, от чьего имени вызов: сам человек или операция приложения от его имени. */
export const SetTimeZoneUcDef = UseCaseDef.define({
  name: 'setTimeZone',
  label: 'Сменить часовой пояс',
  description:
    'Человек задаёт свой часовой пояс; нет поля — «не задан», приложение берёт свой. Тот же пояс ничего не меняет. Система без человека — UNAUTHORIZED.',
  visible: true,
  type: 'command',
  aggregate: UserArDef,
  callers: ['user', 'system'],
  policy: allowAll,
  input: v.object({ timeZone: UserState.entries.timeZone }),
  output: UserView,
  errors: [UserErrors.NOT_FOUND],
});
