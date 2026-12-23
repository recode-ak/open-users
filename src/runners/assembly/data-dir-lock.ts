import { Database } from 'bun:sqlite';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Каталог данных — одному процессу: замок записи `JsonFile` действует внутри
 * процесса, и двое на одном файле молча теряют людей. Держит блокировка ОС на
 * файле `.lock`: её снимает любое завершение процесса, и упавший сервис
 * поднимется сам. Данных в файле нет.
 */
export class DataDirLock {
  /** Взятые: без ссылки сборщик мусора закрыл бы базу и снял замок. */
  private static readonly held = new Set<DataDirLock>();

  private constructor(private readonly db: Database) {}

  /**
   * Занимает каталог; занят — исключение. Каталога нет — тоже: он создался бы
   * по опечатке, и людей приняли бы не туда.
   */
  static take(dir: string): DataDirLock {
    if (!existsSync(dir)) throw new Error(`Каталога данных нет: ${dir}`);
    let db: Database | undefined;
    try {
      db = new Database(join(dir, '.lock'), { create: true });
      db.run('BEGIN EXCLUSIVE');
    } catch (error) {
      db?.close();
      const reason = isBusy(error)
        ? 'Каталог данных занят другим процессом'
        : `Каталог данных не занять (${error instanceof Error ? error.message : error})`;
      throw new Error(`${reason}: ${dir}`);
    }
    const lock = new DataDirLock(db);
    DataDirLock.held.add(lock);
    return lock;
  }

  release(): void {
    this.db.close();
    DataDirLock.held.delete(this);
  }
}

const isBusy = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY';
