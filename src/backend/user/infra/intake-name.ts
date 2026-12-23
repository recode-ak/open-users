import * as v from 'valibot';
import {
  USER_NAME_DEFAULT,
  type UserArDef,
  UserName,
} from '../../../platform/domain/user';

type Row = v.InferOutput<(typeof UserArDef)['state']>;

/**
 * Имя принимаемого человека — правилом операций: иначе его чтение роняло бы
 * приложения. Непригодное становится «Без имени», как при регистрации.
 */
export const withIntakeName = (row: Row): Row => {
  const name = v.safeParse(UserName, row.name);
  return name.success
    ? { ...row, name: name.output }
    : { ...row, name: USER_NAME_DEFAULT, nameSource: 'default' };
};
