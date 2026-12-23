import {
  type JsonFile,
  type StoredRecord,
  VersionConflict,
  VersionedRepository,
} from 'dmg-core/app';
import * as v from 'valibot';
import { UserAr, UserArDef } from '../../../platform/domain/user';
import type { UserRepo } from '../user/user.repo';

/** Где лежат записи: файл на диске или память. */
export type RowsFile = Pick<JsonFile, 'read' | 'write'>;

/** Первое повторившееся значение. */
const repeated = <T>(values: readonly T[]): T | undefined => {
  const seen = new Set<T>();
  return values.find((value) => seen.size === seen.add(value).size);
};

/** Записи людей: uuid и номер Telegram — у одного человека; иначе данные испорчены. */
export const UserRows = v.pipe(
  v.array(UserArDef.state),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const uuid = repeated(dataset.value.map((r) => r.uuid));
    if (uuid !== undefined) {
      addIssue({ message: `Один uuid у двух людей: ${uuid}` });
    }
    const telegramId = repeated(dataset.value.map((r) => r.telegramId));
    if (telegramId !== undefined) {
      addIssue({ message: `Один номер Telegram у двух людей: ${telegramId}` });
    }
  }),
);

/**
 * Люди массивом снапшотов (D-36, D-118), состояние разбирает схема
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
  constructor(private readonly file: RowsFile) {
    super();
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
    return raw === undefined ? [] : v.parse(UserRows, raw);
  }
}
