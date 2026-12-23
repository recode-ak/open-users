import { JsonFile, type StoredRecord, VersionedRepository } from 'dmg-core/app';
import * as v from 'valibot';
import { MemberAr, MemberArDef } from '../../../platform/domain/member';
import type { MemberRepo } from '../member/member.repo';

const Rows = v.array(MemberArDef.state);

/**
 * Агрегаты в JSON-файле (D-36, D-118): массив снапшотов. Только хранение —
 * состояние разбирает схема Def, агрегат восстанавливает `MemberAr.restore`.
 * Запись — под замком: чтение → сверка версии → запись атомарны в процессе;
 * файл — через `JsonFile`.
 */
export class MemberJsonRepo
  extends VersionedRepository<MemberAr>
  implements MemberRepo
{
  readonly aggregate = MemberArDef;
  private readonly file: JsonFile;

  constructor(filePath: string) {
    super();
    this.file = new JsonFile(filePath);
  }

  async findById(uuid: string): Promise<MemberAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && MemberAr.restore(row);
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: MemberAr): Promise<void> {
    const next = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    next.push(ar.snapshot());
    await this.file.write(next);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
