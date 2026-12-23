import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { JsonFile } from 'dmg-core/app';
import {
  comparePeople,
  type PeopleComparison,
  PeopleIntake,
} from '../../backend/user';
import { DataDirLock } from './data-dir-lock';

export type { IntakeSummary, PeopleComparison } from '../../backend/user';

/** Файл людей в каталоге данных. */
export const peoplePath = (dataDir: string): string =>
  join(dataDir, 'user.user.json');

/** Работа оператора с людьми мимо операций: приём и сверка. */
export class PeopleFiles {
  constructor(private readonly dataDir: string) {}

  /** Разбор источника: только читает. */
  async intake(source: string, skip: readonly string[]) {
    return PeopleIntake.of(await readJson(source), skip);
  }

  /** Примет ли каталог людей; нет — исключение. */
  async refuseUsed(): Promise<void> {
    if (!existsSync(this.dataDir)) {
      throw new Error(`Каталога данных нет: ${this.dataDir}`);
    }
    await PeopleIntake.refuseUsed(peoplePath(this.dataDir));
  }

  /** Запись — под замком каталога: сервис на нём не работает. */
  async save(intake: PeopleIntake): Promise<void> {
    const lock = DataDirLock.take(this.dataDir);
    try {
      await intake.save(peoplePath(this.dataDir));
    } finally {
      lock.release();
    }
  }

  async compare(
    file: string,
    skip: readonly string[],
  ): Promise<PeopleComparison> {
    return comparePeople(
      await readJson(peoplePath(this.dataDir)),
      await readJson(file),
      skip,
    );
  }
}

/** Содержимое в ошибку не попадает: там люди. */
async function readJson(path: string): Promise<unknown> {
  let value: unknown;
  try {
    value = await new JsonFile(path).read();
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`не JSON: ${path}`);
    throw error;
  }
  if (value === undefined) throw new Error(`файл не найден: ${path}`);
  return value;
}
