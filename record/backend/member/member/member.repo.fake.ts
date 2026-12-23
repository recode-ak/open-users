import type { StateOf } from 'dmg-core';
import { MemoryRepo } from 'dmg-core/testing';
import { MemberAr, MemberArDef } from '../../../platform/domain/member';
import type { MemberRepo } from './member.repo';

/**
 * Фейк порта `MemberRepo` для тестов UC/ER/Job: запись — память базы,
 * `findById` — по uuid из памяти. Выборка порта (`find*`) со сценарием
 * в `queries` теста json-repo — `this.where` по ключам снимка и вопрос Ar,
 * как у настоящего; без сценария на фейке (`on: 'real'`) — `this.unanswered`.
 */
export class MemberRepoFake
  extends MemoryRepo<MemberAr, StateOf<typeof MemberArDef>>
  implements MemberRepo
{
  constructor() {
    super(MemberArDef, MemberAr.restore);
  }

  findById = async (uuid: string) => this.restored(uuid);
}
