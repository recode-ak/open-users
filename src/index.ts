/**
 * Вход `open-users`: описание сервиса людей для приложений — модуль, операции,
 * виды человека, отказы. Подключение — `open-users/connect`.
 */
export {
  ExternalUserModuleDef as UserModuleDef,
  GetUserByTelegramIdUcDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
  RenameUserUcDef,
  SetTimeZoneUcDef,
  SyncNickUcDef,
  TimeZoneVo,
  USER_NAME_DEFAULT,
  UserErrors,
  UserFullView,
  UserName,
  UserView,
} from './platform/domain/user/contract';
