import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserView } from '../user.ar';
import { UserErrors } from '../user.errors';

/** Правится тот, от чьего имени вызов: сам человек или операция приложения от его имени. */
export const SyncNickUcDef = UseCaseDef.define({
  name: 'syncNick',
  label: 'Сверить ник',
  description:
    'Записывает ник человека из Telegram; пустой или нет — ник снят. Тот же ник ничего не меняет. Система без человека — UNAUTHORIZED.',
  type: 'command',
  aggregate: UserArDef,
  callers: ['user', 'system'],
  policy: allowAll,
  input: v.object({
    nick: v.optional(
      v.pipe(
        v.string(),
        v.description('Ник в Telegram; пустой или нет — ника нет'),
      ),
    ),
  }),
  output: UserView,
  errors: [UserErrors.NOT_FOUND],
});
