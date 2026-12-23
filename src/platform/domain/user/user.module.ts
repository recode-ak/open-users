import { ModuleDef } from 'dmg-core';
import { GetUserByTelegramIdUcDef } from './user/uc/get-user-by-telegram-id.uc';
import { GetUsersByIdsUcDef } from './user/uc/get-users-by-ids.uc';
import { RegisterByTelegramUcDef } from './user/uc/register-by-telegram.uc';
import { RenameUserUcDef } from './user/uc/rename-user.uc';
import { SetTimeZoneUcDef } from './user/uc/set-time-zone.uc';
import { SyncNickUcDef } from './user/uc/sync-nick.uc';
import { UserArDef } from './user/user.ar';

// gen:defs:imports

/** Состав модуля — один на оба описания. */
const USER_MODULE = {
  name: 'user',
  label: 'Пользователи',
  description:
    'Кто этот человек: uuid, имя, Telegram, часовой пояс. Ролей и прав здесь нет — их ведёт приложение.',
  dependsOn: [
    // gen:defs:dependsOn
  ],
  aggregates: [
    UserArDef,
    // gen:defs:aggregates
  ],
  useCases: [
    GetUsersByIdsUcDef,
    GetUserByTelegramIdUcDef,
    RegisterByTelegramUcDef,
    RenameUserUcDef,
    SetTimeZoneUcDef,
    SyncNickUcDef,
    // gen:defs:useCases
  ],
  reactions: [
    // gen:defs:reactions
  ],
  jobs: [
    // gen:defs:jobs
  ],
} as const;

/** Своё описание: модуль реализован здесь. */
export const UserModuleDef = ModuleDef.define(USER_MODULE);

/** Описание для приложений: тот же модуль, но вне их кода (D-37). */
export const ExternalUserModuleDef = ModuleDef.define({
  ...USER_MODULE,
  external: true,
});
