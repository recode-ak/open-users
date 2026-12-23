import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserView } from '../user.ar';
import { UserState } from '../user.state';

/**
 * Предела длины у входа нет намеренно: схема проверяется раньше, чем вызов
 * дойдёт до подключения, а делит список оно.
 */
export const GetUsersByIdsUcDef = UseCaseDef.define({
  name: 'getUsersByIds',
  label: 'Люди по списку uuid',
  description:
    'Люди без номера Telegram, в порядке входа и без повторов. Кого нет ни в users, ни в unavailable, того сервис не знает.',
  type: 'query',
  aggregate: UserArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: v.object({
    userIds: v.pipe(
      v.array(UserState.entries.uuid),
      v.description('О ком спрашивают; длина любая'),
    ),
  }),
  output: v.object({
    users: v.pipe(v.array(UserView), v.description('Известные люди')),
    unavailable: v.pipe(
      v.array(UserState.entries.uuid),
      v.description(
        'О ком спросить не у кого: сервис недоступен, в копии их нет. При работающем сервисе — пусто',
      ),
    ),
  }),
  errors: [],
});
