import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import { UserErrors } from '../../../platform/domain/user';
import type { UserRepo } from './user.repo';

/**
 * Человек, от чьего имени вызов, — для правок своей записи. Система без
 * человека — `UNAUTHORIZED`: иначе ошибка приложения стала бы внутренним сбоем
 * и выглядела бы как недоступный сервис.
 */
export async function ownUser(users: UserRepo, caller: Caller<Identified>) {
  const uuid = caller.subject()?.uuid;
  if (uuid === undefined) {
    return CoreErrors.UNAUTHORIZED.err({ callerKind: caller.kind });
  }
  const user = await users.findById(uuid);
  return user ? ok({ user }) : UserErrors.NOT_FOUND.err({ uuid });
}
