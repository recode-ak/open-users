import { existsSync } from 'node:fs';
import { readdir, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { err, ok, type Result } from 'dmg-core';
import { JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import { UserArDef } from '../../../platform/domain/user';
import { withIntakeName } from './intake-name';
import { UserRows } from './user.json-repo';

type Row = v.InferOutput<typeof UserRows>[number];

/** Что принимается. Имён и номеров нет: вывод остаётся в истории терминала. */
export type IntakeSummary = {
  readonly people: number;
  readonly withNick: number;
  readonly withTimeZone: number;
  /** Имя подставлено: бот попросит назваться. */
  readonly nameless: number;
  /** uuid тех, чьё имя очищено правилом операций. */
  readonly cleaned: readonly string[];
  /** uuid тех, чьё имя непригодно и после чистки: стало «Без имени». */
  readonly unfit: readonly string[];
  readonly firstDay: number;
  readonly lastDay: number;
  /** Чужое поле → у скольких людей отброшено. */
  readonly dropped: Readonly<Record<string, number>>;
  readonly skipped: readonly string[];
};

const RecordOf = v.record(v.string(), v.unknown());
const Known = v.object({ uuid: v.pipe(v.string(), v.uuid()) });

/** uuid записи, если он читается: по нему её найдут в файле. */
const uuidOf = (raw: unknown): string | undefined => {
  const known = v.safeParse(Known, raw);
  return known.success ? known.output.uuid : undefined;
};

/** Группы людей с одним значением `key`, где их больше одного. */
const sharing = (rows: readonly Row[], key: 'uuid' | 'telegramId') =>
  [...Map.groupBy(rows, (row) => row[key]).values()].filter(
    (group) => group.length > 1,
  );

/**
 * Приём людей другого приложения — один раз, в пустой сервис. Источник только
 * читается; uuid и день регистрации сохраняются, имя — по правилу `UserName`.
 */
export class PeopleIntake {
  private constructor(
    private readonly rows: readonly Row[],
    readonly summary: IntakeSummary,
  ) {}

  /** Разбор источника; отказ — все причины сразу, местом и uuid. */
  static of(
    raw: unknown,
    skip: readonly string[] = [],
  ): Result<PeopleIntake, readonly string[]> {
    const records = Array.isArray(raw) ? raw : [];
    const uuids = new Set(records.map(uuidOf));
    const unknown = skip.filter((uuid) => !uuids.has(uuid));
    if (unknown.length > 0) {
      return err([`пропустить некого, такого uuid нет: ${unknown.join(', ')}`]);
    }
    for (const uuid of skip) {
      const places = records.flatMap((record, index) =>
        uuidOf(record) === uuid ? [index + 1] : [],
      );
      if (places.length > 1) {
        return err([
          `пропустить нельзя, uuid ${uuid} у записей ${places.join(', ')}`,
        ]);
      }
    }
    const rows: Row[] = [];
    const cleaned: string[] = [];
    const unfit: string[] = [];
    const dropped: Record<string, number> = {};
    const problems: string[] = [];
    for (const [index, record] of records.entries()) {
      const uuid = uuidOf(record);
      if (uuid !== undefined && skip.includes(uuid)) continue;
      const place = `запись ${index + 1}${uuid ? ` (${uuid})` : ''}`;
      if (!v.is(RecordOf, record) || Array.isArray(record)) {
        problems.push(`${place}: не запись о человеке`);
        continue;
      }
      const parsed = v.safeParse(UserArDef.state, record);
      if (!parsed.success) {
        // Только места: в замечаниях схемы — значения.
        const places = parsed.issues.map((issue) => v.getDotPath(issue) ?? '—');
        problems.push(`${place}: ${[...new Set(places)].join(', ')}`);
        continue;
      }
      if (Number.isNaN(new Date(parsed.output.createdAt).getTime())) {
        problems.push(`${place}: createdAt`);
        continue;
      }
      const row = withIntakeName(parsed.output);
      rows.push(row);
      if (row.name !== parsed.output.name) {
        (row.nameSource === 'default' ? unfit : cleaned).push(row.uuid);
      }
      for (const field of Object.keys(record)) {
        if (field in UserArDef.state.entries) continue;
        dropped[field] = (dropped[field] ?? 0) + 1;
      }
    }
    for (const group of sharing(rows, 'uuid')) {
      problems.push(`один uuid у нескольких записей: ${group[0]?.uuid}`);
    }
    for (const group of sharing(rows, 'telegramId')) {
      const people = group.map(({ uuid }) => uuid).join(', ');
      problems.push(`один номер Telegram: ${people}`);
    }
    if (problems.length > 0) return err(problems);
    if (rows.length === 0) return err(['в файле нет списка людей']);
    return ok(
      new PeopleIntake(rows, {
        ...PeopleIntake.sum(rows),
        cleaned,
        unfit,
        dropped,
        skipped: [...skip],
      }),
    );
  }

  /**
   * Записывает людей в файл сервиса. Там уже есть люди, файл не читается или
   * сервис на этом каталоге работал — исключение. Файлом людей запись
   * становится после сверки прочитанного. Каталог должен быть занят
   * вызывающим (`DataDirLock`).
   */
  async save(path: string): Promise<void> {
    await PeopleIntake.refuseUsed(path);
    await PeopleIntake.removeDrafts(path);
    const draft = new JsonFile(`${path}.import`);
    try {
      await draft.write(this.rows);
      const written = v.safeParse(UserRows, await draft.read());
      if (!written.success || !Bun.deepEquals(written.output, this.rows)) {
        throw new Error('записанное не сошлось с источником: людей не принял');
      }
      await rename(draft.path, path);
    } catch (error) {
      await rm(draft.path, { force: true });
      throw error;
    }
  }

  /** Убитый на полпути приём оставляет черновик с именами и номерами. */
  private static async removeDrafts(path: string): Promise<void> {
    const dir = dirname(path);
    if (!existsSync(dir)) return;
    for (const name of await readdir(dir)) {
      if (name.startsWith(`${basename(path)}.import`))
        await rm(join(dir, name));
    }
  }

  /** Можно ли сюда принимать: предпросмотр откажет там же, где запись. */
  static async refuseUsed(path: string): Promise<void> {
    if (existsSync(join(dirname(path), 'oplog'))) {
      throw new Error(
        'на этом каталоге уже вызывали операции (oplog): потерянных людей поднимают из снимка; людей здесь ещё не было — возьми чистый каталог',
      );
    }
    let rows: unknown;
    try {
      rows = await new JsonFile(path).read();
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
    if (rows === undefined && !existsSync(path)) return;
    if (!Array.isArray(rows)) {
      throw new Error(`файл людей сервиса есть, но не читается: ${path}`);
    }
    if (rows.length > 0) {
      throw new Error(`в сервисе уже есть люди: ${rows.length}`);
    }
  }

  private static sum(
    rows: readonly Row[],
  ): Omit<IntakeSummary, 'cleaned' | 'unfit' | 'dropped' | 'skipped'> {
    const count = (match: (row: Row) => boolean) => rows.filter(match).length;
    const days = rows.map(({ createdAt }) => createdAt).sort((a, b) => a - b);
    return {
      people: rows.length,
      withNick: count(({ nick }) => nick !== undefined),
      withTimeZone: count(({ timeZone }) => timeZone !== undefined),
      nameless: count(({ nameSource }) => nameSource === 'default'),
      firstDay: days[0] ?? 0,
      lastDay: days.at(-1) ?? 0,
    };
  }
}
