import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import { UserAr, UserArDef } from '../../../platform/domain/user';
import type { UserRepo } from './user.repo';

/**
 * Фейк порта `UserRepo` для тестов UC: память базы, выборки — по ключам снимка.
 * Новую запись с занятым номером принимает: сверку номера держит тест `UserJsonRepo`.
 */
export class UserRepoFake
  extends MemoryRepo<UserAr, StateOf<typeof UserArDef>>
  implements UserRepo
{
  constructor() {
    super(UserArDef, UserAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
  findByTelegramId = async (telegramId: number) =>
    this.where((s) => s.telegramId === telegramId)[0];
  findByIds = async (uuids: readonly string[]) =>
    this.where((s) => uuids.includes(s.uuid));
}
