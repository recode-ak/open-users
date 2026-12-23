import { JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import { type RowsFile, UserRows } from '../backend/user';
import type { UserView } from '../platform/domain/user/contract';

/**
 * Люди без сервиса: с `path` помнятся между запусками, без него — до конца
 * процесса. Файл уже есть — верен он, а не примеры; начать заново — удалить
 * его. Непригодный пример, повтор uuid или номера — исключение при создании.
 */
export class PeopleFile implements RowsFile {
  private rows: unknown;
  private readonly disk: JsonFile | undefined;

  constructor(people: readonly UserView[], path?: string) {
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
    if (this.disk === undefined) return this.rows;
    const saved = await this.saved(this.disk);
    return saved === undefined ? this.rows : saved;
  }

  /** Файл правят и руками, поэтому ошибка называет его и место, без значений. */
  private async saved(disk: JsonFile): Promise<unknown> {
    const broken = (what: string) =>
      new Error(`open-users: файл людей ${disk.path} испорчен: ${what}`);
    let saved: unknown;
    try {
      saved = await disk.read();
    } catch (error) {
      if (error instanceof SyntaxError) throw broken('не JSON');
      throw error;
    }
    if (saved === undefined) return undefined;
    const parsed = v.safeParse(UserRows, saved);
    if (parsed.success) {
      const extra = lostFields(saved, parsed.output);
      if (extra.length === 0) return saved;
      throw broken(
        `лишние поля ${extra.join(', ')}: первая же запись стёрла бы их`,
      );
    }
    const places = parsed.issues.map((issue) => v.getDotPath(issue));
    throw broken(
      places
        .map((place) => place ?? 'не список, либо повтор uuid или номера')
        .join(', '),
    );
  }

  async write(rows: unknown): Promise<void> {
    if (this.disk) await this.disk.write(rows);
    else this.rows = rows;
  }
}

/** Поля, которых нет в разобранных записях: их у общих людей не бывает. */
const lostFields = (saved: unknown, rows: readonly object[]): string[] => {
  const raw = v.parse(v.array(v.record(v.string(), v.unknown())), saved);
  const lost = raw.flatMap((record, i) =>
    Object.keys(record).filter((field) => !Object.hasOwn(rows[i] ?? {}, field)),
  );
  return [...new Set(lost)];
};
