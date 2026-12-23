import type { Caller, Identified, Trace } from 'dmg-core';
import type { ModuleClient } from 'dmg-core/app';
import * as v from 'valibot';
import {
  type ExternalUserModuleDef,
  GetUsersByIdsUcDef,
  type UserView,
} from '../platform/domain/user/contract';

/** Сервис людей для подключения: клиент ядра или замена в тесте. */
export type UsersClient<U extends Identified> = ModuleClient<
  typeof ExternalUserModuleDef,
  U
>;

/** Сколько uuid уходит к сервису одним запросом. */
const PART = 100;

/**
 * Список любой длины — частями, по очереди. Первая неудачная часть (`fault`:
 * отказ или ответ не по схеме) — последняя: иначе каждая ждала бы своего срока.
 * `answered` — о ком сервис ответил, в том числе «не знаю».
 */
export async function askInParts<U extends Identified>(
  service: UsersClient<U>,
  uuids: readonly string[],
  caller: Caller<U>,
  trace: Trace,
) {
  const users: UserView[] = [];
  const answered: string[] = [];
  for (let from = 0; from < uuids.length; from += PART) {
    const part = uuids.slice(from, from + PART);
    const res = await service.dispatch(
      GetUsersByIdsUcDef.command({ userIds: part }),
      caller,
      trace,
    );
    if (!res.ok) return { users, answered, fault: res };
    const value = v.safeParse(GetUsersByIdsUcDef.output, res.value);
    if (!value.success) return { users, answered, fault: res };
    users.push(...value.output.users);
    answered.push(...part);
  }
  return { users, answered, fault: undefined };
}
