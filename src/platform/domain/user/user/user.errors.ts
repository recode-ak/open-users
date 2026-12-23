import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

/** Ошибки агрегата. Поиск по номеру отказывает своей: у неё на входе не uuid. */
export const UserErrors = ErrorDef.define('USER', {
  NOT_FOUND: {
    kind: 'not_found',
    label: 'Пользователь не найден',
    description: 'Человека с таким uuid сервис не знает.',
    payload: v.object({ uuid: F.uuid('человека') }),
  },
  TELEGRAM_NOT_FOUND: {
    kind: 'not_found',
    label: 'Пользователь не найден',
    description:
      'Человека с таким номером Telegram нет: ни одному боту он ещё не писал. Для входа это гость.',
    payload: v.object({ telegramId: F.int('Номер Telegram человека') }),
  },
});
