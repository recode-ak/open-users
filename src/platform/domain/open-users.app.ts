import { AppDef } from 'dmg-core';
import { UserModuleDef } from './user/contract';
// gen:imports

/** Манифест приложения: полный состав модулей (MAN-15). */
export const OpenUsersAppDef = AppDef.define({
  name: 'open-users',
  label: 'Общий сервис людей',
  description:
    'Кто этот человек: uuid, имя, Telegram, часовой пояс — для приложений, у которых люди общие.',
  modules: [
    UserModuleDef,
    // gen:modules
  ],
});
