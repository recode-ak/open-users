import * as v from 'valibot';
import { UserArDef, UserView } from '../../../platform/domain/user';
import { withIntakeName } from './intake-name';
import { UserRows } from './user.json-repo';

const Person = UserArDef.state;
/** Строка копии приложения: `UsersCopy` из `src/connect`. */
const CopyRow = v.object({ user: UserView, at: v.number() });
const WithUuid = v.object({ uuid: UserView.entries.uuid });
/** uuid битой записи: у строки копии он внутри `user`. */
const uuidOf = (raw: unknown): string | undefined =>
  parseAs(WithUuid, raw)?.uuid ??
  parseAs(v.object({ user: WithUuid }), raw)?.user.uuid;

const FIELDS = Object.keys(UserView.entries).filter(
  (field) => field !== 'uuid',
) as Exclude<keyof UserView, 'uuid'>[];

export type PeopleComparison = {
  /** Копия приложения — только те, о ком оно спрашивало; файл людей — все. */
  readonly source: 'copy' | 'people';
  readonly people: number;
  /** Записи файла, которые не разобрать: их сверяют глазами. */
  readonly broken: readonly string[];
  /** Есть в файле, сервис не знает ни uuid, ни номера. */
  readonly missing: readonly string[];
  readonly onlyInService: readonly string[];
  readonly differs: readonly {
    readonly uuid: string;
    readonly fields: readonly string[];
    /** Когда файл верил этим полям; `undefined` — неизвестно. */
    readonly seenAt: number | undefined;
    /** Последняя правка в сервисе. */
    readonly updatedAt: number;
  }[];
  /** Отличие — только имя, приведённое при приёме: расхождением не считается. */
  readonly renamed: readonly string[];
  /** Один номер Telegram при разных uuid: человека завели заново. */
  readonly clashes: readonly {
    readonly inFile: string;
    readonly inService: string;
  }[];
};

type Seen = {
  readonly user: UserView;
  readonly seenAt: number | undefined;
  /** Каким человека сделал бы приём; у копии приложения его нет. */
  readonly taken?: UserView;
};

/** Чем люди сервиса расходятся с копией приложения или файлом школы. */
export function comparePeople(
  serviceRows: unknown,
  file: unknown,
  /** Кого не принимали: их в сверке нет. */
  skip: readonly string[] = [],
): PeopleComparison {
  // С проверкой повторов: на них сервис не запустится.
  const service = parseAs(UserRows, serviceRows);
  if (service === undefined) {
    throw new Error('файл людей сервиса не читается или в нём повторы');
  }
  const { source, seen, broken } = without(readSeen(file), skip);
  const byUuid = new Map(service.map((row) => [row.uuid, row]));
  const byNumber = new Map(service.map((row) => [row.telegramId, row]));
  const missing: string[] = [];
  const clashes: PeopleComparison['clashes'][number][] = [];
  const differs: PeopleComparison['differs'][number][] = [];
  const renamed: string[] = [];
  for (const { user, seenAt, taken } of seen) {
    const row = byUuid.get(user.uuid);
    if (row === undefined) {
      const twin = byNumber.get(user.telegramId);
      if (twin) clashes.push({ inFile: user.uuid, inService: twin.uuid });
      else missing.push(user.uuid);
      continue;
    }
    const differing = (other: UserView) =>
      FIELDS.filter((field) => row[field] !== other[field]);
    const fields = differing(user);
    if (fields.length === 0) continue;
    if (taken && differing(taken).length === 0) {
      renamed.push(user.uuid);
      continue;
    }
    const { uuid, updatedAt } = row;
    differs.push({ uuid, fields, seenAt, updatedAt });
  }
  const inFile = new Set([
    ...seen.map(({ user }) => user.uuid),
    ...broken.map(({ uuid }) => uuid),
  ]);
  const twins = new Set(clashes.map(({ inService }) => inService));
  return {
    source,
    people: seen.length,
    broken: broken.map(({ place, uuid }) => {
      const where = uuid && !byUuid.has(uuid) ? ', нет в сервисе' : '';
      return `${place}${where}`;
    }),
    missing,
    onlyInService: service
      .map(({ uuid }) => uuid)
      .filter((uuid) => !inFile.has(uuid) && !twins.has(uuid)),
    differs,
    renamed,
    clashes,
  };
}

function without(file: SeenFile, skip: readonly string[]): SeenFile {
  const known = new Set([
    ...file.seen.map(({ user }) => user.uuid),
    ...file.broken.map(({ uuid }) => uuid),
  ]);
  const absent = skip.filter((uuid) => !known.has(uuid));
  if (absent.length > 0) {
    throw new Error(`пропустить некого, в файле нет ${absent.join(', ')}`);
  }
  return {
    source: file.source,
    seen: file.seen.filter(({ user }) => !skip.includes(user.uuid)),
    broken: file.broken.filter(
      ({ uuid }) => uuid === undefined || !skip.includes(uuid),
    ),
  };
}

type Broken = { readonly place: string; readonly uuid: string | undefined };

type SeenFile = {
  source: PeopleComparison['source'];
  seen: readonly Seen[];
  broken: readonly Broken[];
};

/** Битая запись не мешает сверить остальных: приём её мог пропустить. */
function readSeen(file: unknown): SeenFile {
  if (!Array.isArray(file)) throw new Error('не копия и не файл людей');
  if (file.length === 0) {
    throw new Error('в файле никого нет: сверять не с чем');
  }
  const copy = readRows(file, CopyRow, ({ user, at }) => ({
    user,
    // 0 — после правки: когда ответ был верен, копия не знает.
    seenAt: at || undefined,
  }));
  if (copy.seen.length > 0) return { source: 'copy', ...copy };
  const people = readRows(file, Person, (user) => ({
    user,
    seenAt: user.updatedAt,
    taken: withIntakeName(user),
  }));
  if (people.seen.length > 0) return { source: 'people', ...people };
  throw new Error('не копия и не файл людей');
}

function readRows<S extends v.GenericSchema>(
  file: readonly unknown[],
  schema: S,
  toSeen: (row: v.InferOutput<S>) => Seen,
) {
  const seen: Seen[] = [];
  const broken: Broken[] = [];
  for (const [index, raw] of file.entries()) {
    const row = parseAs(schema, raw);
    if (row !== undefined) {
      seen.push(toSeen(row));
      continue;
    }
    const uuid = uuidOf(raw);
    broken.push({ place: `запись ${index + 1} (${uuid ?? '—'})`, uuid });
  }
  return { seen, broken };
}

/** Без замечаний схемы: в них имена и номера людей. */
function parseAs<S extends v.GenericSchema>(
  schema: S,
  raw: unknown,
): v.InferOutput<S> | undefined {
  const parsed = v.safeParse(schema, raw);
  return parsed.success ? parsed.output : undefined;
}
