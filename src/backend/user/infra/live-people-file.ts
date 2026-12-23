import type { JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import { type RowsFile, UserRows } from './user.json-repo';

/**
 * Файл людей живого сервиса. Пустой справочник принял бы каждого за
 * незнакомого и завёл бы ему второй uuid, поэтому нет файла или людей в нём,
 * он испорчен или людей стало меньше (их не удаляют: файл подменили старым) —
 * отказ. Отказ — до перезапуска: вернувшийся файл сначала сверяют с копиями
 * приложений, а не отдают их затереть.
 */
export class LivePeopleFile implements RowsFile {
  private lost = false;
  /** Больше всего людей, что здесь видели. */
  private most = 0;

  constructor(private readonly file: JsonFile) {}

  /** Перед запуском: файл читается целиком; ответ — сколько людей. */
  async check(): Promise<number> {
    await this.read();
    return this.most;
  }

  async read(): Promise<unknown> {
    this.refuseLost();
    // До чтения: запись рядом могла добавить человека, которого оно не застало.
    const { most } = this;
    let raw: unknown;
    try {
      raw = await this.file.read();
    } catch (error) {
      if (error instanceof SyntaxError) throw this.broken('не JSON');
      throw error;
    }
    if (raw === undefined) throw this.empty();
    if (!Array.isArray(raw)) throw this.broken('не список');
    if (raw.length === 0) throw this.empty();
    const parsed = v.safeParse(UserRows, raw);
    if (!parsed.success) {
      // Только места: в замечаниях и значениях — номера и имена людей.
      const places = parsed.issues.map((issue) => v.getDotPath(issue));
      throw this.broken(
        places.map((place) => place ?? 'повтор uuid или номера').join(', '),
      );
    }
    if (raw.length < most) {
      throw this.lose(`людей стало меньше (${raw.length} из ${most})`);
    }
    this.most = Math.max(this.most, raw.length);
    return raw;
  }

  async write(rows: unknown): Promise<void> {
    this.refuseLost();
    await this.file.write(rows);
    if (Array.isArray(rows)) this.most = Math.max(this.most, rows.length);
  }

  private empty(): Error {
    return this.lose(
      'людей нет: сначала приём, а если данные потеряны — восстановление из снимка',
    );
  }

  private broken(what: string): Error {
    return this.lose(`файл людей испорчен: ${what}`);
  }

  private lose(reason: string): Error {
    this.lost = true;
    return new Error(`${reason} — ${this.file.path}`);
  }

  private refuseLost(): void {
    if (this.lost) {
      throw new Error('файл людей терялся: сервис отказывает до перезапуска');
    }
  }
}
