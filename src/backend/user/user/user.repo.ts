import type { Repository } from 'dmg-core/app';
import type { UserAr } from '../../../platform/domain/user';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type UserRepo = Repository<UserAr> & {
  findById(uuid: string): Promise<UserAr | undefined>;

  findByTelegramId(telegramId: number): Promise<UserAr | undefined>;

  /** Неизвестные пропускаются; порядок не гарантирован — его собирает UC. */
  findByIds(uuids: readonly string[]): Promise<UserAr[]>;
};
