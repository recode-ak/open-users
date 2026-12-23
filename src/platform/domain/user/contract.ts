/**
 * Контракт модуля user (D-45) — вход для остального кода: паспорт модуля, Def
 * операций, виды человека, ошибки, правило имени.
 */
export { TimeZoneVo } from './user/time-zone';
export { GetUserByTelegramIdUcDef } from './user/uc/get-user-by-telegram-id.uc';
export { GetUsersByIdsUcDef } from './user/uc/get-users-by-ids.uc';
export { RegisterByTelegramUcDef } from './user/uc/register-by-telegram.uc';
export { RenameUserUcDef } from './user/uc/rename-user.uc';
export { SetTimeZoneUcDef } from './user/uc/set-time-zone.uc';
export { SyncNickUcDef } from './user/uc/sync-nick.uc';
export { UserFullView, UserView } from './user/user.ar';
export { UserErrors } from './user/user.errors';
export { USER_NAME_DEFAULT, UserName } from './user/user-name';
export { ExternalUserModuleDef, UserModuleDef } from './user.module';
