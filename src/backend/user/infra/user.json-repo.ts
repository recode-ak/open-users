import {
  JsonFile,
  type StoredRecord,
  VersionConflict,
  VersionedRepository,
} from 'dmg-core/app';
import * as v from 'valibot';
import { UserAr, UserArDef } from '../../../platform/domain/user';
import type { UserRepo } from '../user/user.repo';

/** Номер Telegram у одного человека: двое с одним номером — испорченные данные. */
const Rows = v.pipe(
  v.array(UserArDef.state),
  v.check(
    (rows) => new Set(rows.map((r) => r.telegramId)).size === rows.length,
    'Один номер Telegram у двух людей',
  ),
);

/**
 * Люди в JSON-файле (D-36, D-118): массив снапшотов, состояние разбирает схема
 * Def. Битая запись — исключение, файл не перезаписывается. Запись — под
 * замком: чтение → сверка версии → запись атомарны в процессе.
 *
 * Новая запись с занятым номером — гонка двух регистраций, обе не нашли
 * человека, — `VersionConflict`; что ответить второй, решает UC.
 */
export class UserJsonRepo
  extends VersionedRepository<UserAr>
  implements UserRepo
{
  readonly aggregate = UserArDef;
  private readonly file: JsonFile;

  constructor(filePath: string) {
    super();
    this.file = new JsonFile(filePath);
  }

  async findById(uuid: string): Promise<UserAr | undefined> {
    const row = (await this.rows()).find((r) => r.uuid === uuid);
    return row && UserAr.restore(row);
  }

  async findByTelegramId(telegramId: number): Promise<UserAr | undefined> {
    const row = (await this.rows()).find((r) => r.telegramId === telegramId);
    return row && UserAr.restore(row);
  }

  async findByIds(uuids: readonly string[]): Promise<UserAr[]> {
    const wanted = new Set(uuids);
    return (await this.rows())
      .filter((r) => wanted.has(r.uuid))
      .map((row) => UserAr.restore(row));
  }

  protected async stored(uuid: string): Promise<StoredRecord | undefined> {
    return (await this.rows()).find((r) => r.uuid === uuid);
  }

  protected async write(ar: UserAr): Promise<void> {
    const row = ar.snapshot();
    const others = (await this.rows()).filter((r) => r.uuid !== ar.uuid);
    if (others.some((r) => r.telegramId === row.telegramId)) {
      throw new VersionConflict(this.aggregate, ar.uuid);
    }
    await this.file.write([...others, row]);
  }

  private async rows() {
    const raw = await this.file.read();
    return raw === undefined ? [] : v.parse(Rows, raw);
  }
}
