import type { Identified } from 'dmg-core';
import { type ModuleDeps, ModuleFromDef, type ModuleMap } from 'dmg-core/app';
import { UserModuleDef } from '../../platform/domain/user';
import { GetUserByTelegramIdUc } from './user/uc/get-user-by-telegram-id.uc';
import { GetUsersByIdsUc } from './user/uc/get-users-by-ids.uc';
import { RegisterByTelegramUc } from './user/uc/register-by-telegram.uc';
import { RenameUserUc } from './user/uc/rename-user.uc';
import { SetTimeZoneUc } from './user/uc/set-time-zone.uc';
import { SyncNickUc } from './user/uc/sync-nick.uc';
import type { UserRepo } from './user/user.repo';
// gen:defs:imports

/** Резолвер модуля: зависимости фреймворка (`ModuleDeps`) + репозитории. */
export type UserDeps = ModuleDeps & {
  readonly userRepo: UserRepo;
  // gen:deps
};

/** Карта «Def → класс» модуля user (API-05). */
export const userMap = {
  useCases: {
    getUserByTelegramId: GetUserByTelegramIdUc,
    getUsersByIds: GetUsersByIdsUc,
    registerByTelegram: RegisterByTelegramUc,
    renameUser: RenameUserUc,
    setTimeZone: SetTimeZoneUc,
    syncNick: SyncNickUc,
    // gen:defs:useCases
  },
  reactions: {
    // gen:defs:reactions
  },
  jobs: {
    // gen:defs:jobs
  },
} satisfies ModuleMap<typeof UserModuleDef, UserDeps, Identified>;

/**
 * Модуль user с зависимостями — для сборки приложения. `def` — описание, под
 * которым модуль подключён: `ApiApp` требует тот же объект, что в `dependsOn`.
 */
export function createUserModule(
  deps: UserDeps,
  def: typeof UserModuleDef = UserModuleDef,
) {
  return new ModuleFromDef<typeof UserModuleDef, UserDeps, Identified>(
    def,
    userMap,
    deps,
  );
}
