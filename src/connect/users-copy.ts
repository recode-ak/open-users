import { existsSync, readFileSync } from 'node:fs';
import { serializeError } from 'dmg-core';
import { type AppContext, JsonFile } from 'dmg-core/app';
import * as v from 'valibot';
import { UserView } from '../platform/domain/user/contract';

/** Человек и когда о нём ответил сервис; `0` — ответу больше не верим. */
const Entry = v.object({ user: UserView, at: v.number() });
const Entries = v.array(Entry);

type Entry = v.InferOutput<typeof Entry>;

/**
 * Сколько после правки ответы чтений не считаются свежими: оборванная по
 * тайм-ауту правка может исполниться и после чтения.
 */
export const SETTLE = 60_000;

/**
 * Копия людей приложения: всё, что ответил сервис, — в памяти и в файле. Битый
 * файл — исключение, и он не перезаписывается: по копиям восстанавливают людей.
 * Файл — одному процессу. Не записался — ошибка в журнал, ответ не страдает.
 */
export class UsersCopy {
  private readonly file: JsonFile;
  private loaded: Promise<Map<string, Entry>> | undefined;
  private writing = Promise.resolve();
  /** Счётчик правок и какая из них была у человека последней. */
  private edits = 0;
  private readonly editedAt = new Map<string, number>();
  /** До какого времени человека считаем правленым только что. */
  private readonly settlesAt = new Map<string, number>();

  constructor(
    path: string,
    private readonly maxAge: number,
    private readonly app: Pick<AppContext, 'clock' | 'logger'>,
  ) {
    this.file = new JsonFile(path);
    this.check(path);
  }

  /** При сборке: иначе приложение поднялось бы и никого не узнавало. */
  private check(path: string): void {
    if (!existsSync(path)) return;
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) throw this.broken('не JSON');
      throw error;
    }
    this.parse(raw);
  }

  async byId(uuid: string): Promise<Entry | undefined> {
    return (await this.entries()).get(uuid);
  }

  async byTelegramId(telegramId: number): Promise<Entry | undefined> {
    const entries = [...(await this.entries()).values()];
    return entries.find(({ user }) => user.telegramId === telegramId);
  }

  isFresh({ at }: Entry): boolean {
    const age = this.app.clock() - at;
    return at > 0 && age >= 0 && age < this.maxAge;
  }

  /** Отметка перед чтением: ответ, который обогнала правка, копию не меняет. */
  mark(): number {
    return this.edits;
  }

  /** Ответ чтения, начатого на отметке `since`. */
  async keepRead(users: readonly UserView[], since: number): Promise<void> {
    const now = this.app.clock();
    await this.put(
      users.filter(({ uuid }) => (this.editedAt.get(uuid) ?? 0) <= since),
      ({ uuid }) => (now < (this.settlesAt.get(uuid) ?? 0) ? 0 : now),
    );
  }

  /**
   * Ответ удачной правки — на случай сбоя: он мог устареть, пока шёл (вторая
   * правка разом, повтор запроса), поэтому следующее чтение идёт к сервису.
   */
  async keepEdit(user: UserView): Promise<void> {
    this.touch(user.uuid);
    await this.put([user], () => 0);
  }

  /** Человека правят, и записалось ли — неизвестно: следующее чтение идёт к сервису. */
  async doubt(uuid: string): Promise<void> {
    this.touch(uuid);
    const entries = await this.entries();
    const entry = entries.get(uuid);
    if (entry === undefined || entry.at === 0) return;
    entries.set(uuid, { ...entry, at: 0 });
    await this.save(entries);
  }

  private touch(uuid: string): void {
    this.editedAt.set(uuid, ++this.edits);
    this.settlesAt.set(uuid, this.app.clock() + SETTLE);
  }

  private async put(
    users: readonly UserView[],
    at: (user: UserView) => number,
  ): Promise<void> {
    if (users.length === 0) return;
    const entries = await this.entries();
    for (const user of users) entries.set(user.uuid, { user, at: at(user) });
    await this.save(entries);
  }

  private entries(): Promise<Map<string, Entry>> {
    this.loaded ??= this.load().catch((error: unknown) => {
      this.loaded = undefined;
      throw error;
    });
    return this.loaded;
  }

  private async load(): Promise<Map<string, Entry>> {
    const raw = await this.file.read();
    return this.parse(raw === undefined ? [] : raw);
  }

  private parse(raw: unknown): Map<string, Entry> {
    const parsed = v.safeParse(Entries, raw);
    if (!parsed.success) {
      // Только пути: в значениях — номера и имена людей, а это уйдёт в журнал.
      const paths = parsed.issues.map((issue) => v.getDotPath(issue) ?? '—');
      throw this.broken(paths.join(', '));
    }
    return new Map(parsed.output.map((entry) => [entry.user.uuid, entry]));
  }

  private broken(what: string): Error {
    return new Error(
      `open-users: файл копии ${this.file.path} испорчен: ${what}`,
    );
  }

  /** По очереди: иначе более старая запись легла бы поверх новой. */
  private save(entries: Map<string, Entry>): Promise<void> {
    this.writing = this.writing
      .then(() => this.file.write([...entries.values()]))
      .catch((error: unknown) => {
        this.app.logger.error(
          'open-users',
          'Копия людей не записана в файл',
          serializeError(error),
        );
      });
    return this.writing;
  }
}
