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
    this.rows = v.parse(UserRows, people);
    this.disk = path === undefined ? undefined : new JsonFile(path);
  }

  async read(): Promise<unknown> {
    return (await this.disk?.read()) ?? this.rows;
  }

  async write(rows: unknown): Promise<void> {
    if (this.disk) await this.disk.write(rows);
    else this.rows = rows;
  }
}
