import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Каталог данных — одному процессу: замок записи `JsonFile` действует внутри
 * процесса, и двое на одном файле молча теряют людей. Держит блокировка ОС на
 * файле `.lock`: её снимает любое завершение процесса, и упавший сервис
 * поднимется сам. Данных в файле нет.
 */
export class DataDirLock {
  private constructor(private readonly db: Database) {}

  /** Занимает каталог; занят — исключение. */
  static take(dir: string): DataDirLock {
    mkdirSync(dir, { recursive: true });
    const db = new Database(join(dir, '.lock'), { create: true });
    try {
      db.run('BEGIN EXCLUSIVE');
    } catch (error) {
      db.close();
      if (!isBusy(error)) throw error;
      throw new Error(`Каталог данных занят другим процессом: ${dir}`);
    }
    return new DataDirLock(db);
  }

  release(): void {
    this.db.close();
  }
}

const isBusy = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'SQLITE_BUSY';
