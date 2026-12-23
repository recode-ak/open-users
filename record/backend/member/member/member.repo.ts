import type { Repository } from 'dmg-core/app';
import type { MemberAr } from '../../../platform/domain/member';

/** Порт репозитория: принимает и возвращает Ar (API-03). */
export type MemberRepo = Repository<MemberAr> & {
  findById(uuid: string): Promise<MemberAr | undefined>;
};
