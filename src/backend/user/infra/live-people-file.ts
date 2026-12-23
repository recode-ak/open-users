import * as v from 'valibot';
import { type RowsFile, UserRows } from './user.json-repo';

const EMPTY =
  'людей нет: сначала приём, а если данные потеряны — восстановление из снимка';

/**
 * Файл людей живого сервиса. Пустой справочник принял бы каждого за
 * незнакомого и завёл бы ему второй uuid, поэтому нет файла или людей в нём —
 * отказ. Отказ — до перезапуска: вернувшийся файл сначала сверяют с копиями
 * приложений, а не отдают их затереть.
 */
export class LivePeopleFile implements RowsFile {
  private lost = false;

  constructor(private readonly file: RowsFile) {}

  /** Перед запуском: файл читается целиком; ответ — сколько людей. */
  async check(): Promise<number> {
    const parsed = v.safeParse(UserRows, await this.read());
    if (parsed.success) return parsed.output.length;
    // Только места: в замечаниях и значениях — номера и имена людей.
    const places = parsed.issues.map((issue) => v.getDotPath(issue));
    throw new Error(
      `файл людей испорчен: ${places.map((place) => place ?? 'повтор uuid или номера').join(', ')}`,
    );
  }

  async read(): Promise<unknown> {
    this.refuseLost();
    let rows: unknown;
    try {
      rows = await this.file.read();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      this.lost = true;
      throw new Error('файл людей испорчен: не JSON');
    }
    if (rows === undefined || (Array.isArray(rows) && rows.length === 0)) {
      this.lost = true;
      throw new Error(EMPTY);
    }
    return rows;
  }

  async write(rows: unknown): Promise<void> {
    this.refuseLost();
    await this.file.write(rows);
  }

  private refuseLost(): void {
    if (this.lost) {
      throw new Error('файл людей терялся: сервис отказывает до перезапуска');
    }
  }
}
