import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef, UserFullView } from '../user.ar';
import { UserState } from '../user.state';

/**
 * Только системе: за номер отвечает канал. Имя и ник — сырые из Telegram:
 * непригодное имя и пустой ник схема пропускает, решает агрегат.
 */
export const RegisterByTelegramUcDef = UseCaseDef.define({
  name: 'registerByTelegram',
  label: 'Зарегистрировать по Telegram',
  description:
    'Человек с этим номером: есть — он же, без изменений; нет — новый. Непригодное или пустое имя становится «Без имени». Повтор и одновременный второй запрос получают того же человека.',
  type: 'command',
  aggregate: UserArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.object({
    telegramId: UserState.entries.telegramId,
    name: v.optional(
      v.pipe(v.string(), v.description('Имя из Telegram как есть')),
    ),
    nick: v.optional(v.pipe(v.string(), v.description('Ник в Telegram'))),
  }),
  output: UserFullView,
  errors: [],
});
