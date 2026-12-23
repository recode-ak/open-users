import { JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import { type RowsFile, UserRows } from '../backend/user';
import type { UserFullView } from '../platform/domain/user/contract';

/**
 * Люди без сервиса: с `path` помнятся между запусками, без него — до конца
 * процесса. Файл уже есть — верен он, а не примеры; начать заново — удалить
 * его. Непригодный пример, повтор uuid или номера — исключение при создании.
 */
export class PeopleFile implements RowsFile {
  private rows: unknown;
  private readonly disk: JsonFile | undefined;

  constructor(people: readonly UserFullView[], path?: string) {
    const parsed = v.safeParse(UserRows, people);
    if (!parsed.success) {
      const reasons = parsed.issues.map((issue) => {
        const path = v.getDotPath(issue);
        return `${path === null ? 'people' : `people.${path}`} — ${issue.message}`;
      });
      throw new Error(`open-users: негодный пример: ${reasons.join('; ')}`);
    }
    this.rows = parsed.output;
    this.disk = path === undefined ? undefined : new JsonFile(path);
  }

  async read(): Promise<unknown> {
    const saved = await this.disk?.read();
    return saved === undefined ? this.rows : saved;
  }

  async write(rows: unknown): Promise<void> {
    if (this.disk) await this.disk.write(rows);
    else this.rows = rows;
  }
}
