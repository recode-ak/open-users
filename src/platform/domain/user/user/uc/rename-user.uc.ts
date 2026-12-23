import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserView } from '../user.ar';
import { UserErrors } from '../user.errors';
import { UserName } from '../user-name';

/** Правится тот, от чьего имени вызов: сам человек или операция приложения от его имени. */
export const RenameUserUcDef = UseCaseDef.define({
  name: 'renameUser',
  label: 'Сменить имя',
  description:
    'Человек задаёт своё имя: оно очищается и проверяется, источник становится given. То же имя, уже заданное человеком, ничего не меняет. Система без человека — UNAUTHORIZED.',
  visible: true,
  type: 'command',
  aggregate: UserArDef,
  callers: ['user', 'system'],
  policy: allowAll,
  input: v.object({
    name: F.meaning(UserName, {
      label: 'Имя',
      hint: 'Как к тебе обращаться',
      example: 'Марина Иванова',
    }),
  }),
  output: UserView,
  errors: [UserErrors.NOT_FOUND],
});
