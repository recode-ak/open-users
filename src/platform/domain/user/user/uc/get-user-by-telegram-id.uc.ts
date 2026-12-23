import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserView } from '../user.ar';
import { UserErrors } from '../user.errors';
import { UserState } from '../user.state';

/** Только системе: так приложение узнаёт, кто пишет боту. */
export const GetUserByTelegramIdUcDef = UseCaseDef.define({
  name: 'getUserByTelegramId',
  label: 'Человек по номеру Telegram',
  description: 'Человек с этим номером; нет такого — USER_TELEGRAM_NOT_FOUND.',
  type: 'query',
  aggregate: UserArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.object({ telegramId: UserState.entries.telegramId }),
  output: UserView,
  errors: [UserErrors.TELEGRAM_NOT_FOUND],
});
