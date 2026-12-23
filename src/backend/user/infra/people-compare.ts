import * as v from 'valibot';
import { UserArDef, UserView } from '../../../platform/domain/user';
import { withIntakeName } from './intake-name';

const People = v.array(UserArDef.state);
/** Копия приложения: `UsersCopy` из `src/connect`. */
const Copy = v.array(v.object({ user: UserView, at: v.number() }));

const FIELDS = Object.keys(UserView.entries).filter(
  (field) => field !== 'uuid',
) as Exclude<keyof UserView, 'uuid'>[];

export type PeopleComparison = {
  /** Копия приложения — только те, о ком оно спрашивало; файл людей — все. */
  readonly source: 'copy' | 'people';
  readonly people: number;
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
): PeopleComparison {
  const service = parseAs(People, serviceRows);
  if (service === undefined) throw new Error('файл людей сервиса не читается');
  const { source, seen } = readSeen(file);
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
  const inFile = new Set(seen.map(({ user }) => user.uuid));
  const twins = new Set(clashes.map(({ inService }) => inService));
  return {
    source,
    people: seen.length,
    missing,
    onlyInService: service
      .map(({ uuid }) => uuid)
      .filter((uuid) => !inFile.has(uuid) && !twins.has(uuid)),
    differs,
    renamed,
    clashes,
  };
}

function readSeen(file: unknown): {
  source: PeopleComparison['source'];
  seen: readonly Seen[];
} {
  if (Array.isArray(file) && file.length === 0) {
    throw new Error('в файле никого нет: сверять не с чем');
  }
  const copy = parseAs(Copy, file);
  if (copy) {
    return {
      source: 'copy',
      // 0 — после правки: когда ответ был верен, копия не знает.
      seen: copy.map(({ user, at }) => ({ user, seenAt: at || undefined })),
    };
  }
  const people = parseAs(People, file);
  if (people === undefined) {
    throw new Error('не копия и не файл людей, либо в нём есть битые записи');
  }
  return {
    source: 'people',
    seen: people.map((user) => ({
      user,
      seenAt: user.updatedAt,
      taken: withIntakeName(user),
    })),
  };
}

/** Без замечаний схемы: в них имена и номера людей. */
function parseAs<S extends v.GenericSchema>(
  schema: S,
  raw: unknown,
): v.InferOutput<S> | undefined {
  const parsed = v.safeParse(schema, raw);
  return parsed.success ? parsed.output : undefined;
}
