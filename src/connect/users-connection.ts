import {
  type Caller,
  type Command,
  CoreErrors,
  type DomainError,
  type Identified,
  type OutputOf,
  ok,
  type Result,
  type Trace,
  type UseCaseErrorOf,
} from 'dmg-core';
import type { AppContext } from 'dmg-core/app';
import * as v from 'valibot';
import {
  type ExternalUserModuleDef,
  GetUserByTelegramIdUcDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
  SyncNickUcDef,
  UserErrors,
  UserView,
} from '../platform/domain/user/contract';
import { askInParts, type UsersClient } from './ask-in-parts';
import { PAUSE, ServicePause } from './service-pause';
import { SETTLE, type UsersCopy } from './users-copy';

type Operation = (typeof ExternalUserModuleDef)['useCases'][number];

type Answer = Result<unknown, DomainError>;

const unavailable = () =>
  CoreErrors.SERVICE_UNAVAILABLE.err({ service: 'user' });

const isUnavailable = (res: Answer) =>
  !res.ok && res.error.code === CoreErrors.SERVICE_UNAVAILABLE.code;

type Unanswered = {
  readonly uuid: string;
  readonly until: number;
  /** Когда о человеке последний раз пошли спрашивать после сбоя правки. */
  askedAt?: number | undefined;
};

/**
 * Связь с живым сервисом по § 5 договора: копия моложе часа отвечает без
 * запроса, при сбое — любого возраста. Без копии любой сбой — «недоступен».
 * После медленного сбоя чтения с копией какое-то время сервис не ждут
 * (`ServicePause`).
 *
 * Ответ не по схеме в копию не ложится и уходит как есть: `remoteModule`
 * сверит его сам и ответит поломкой, а не «недоступен».
 */
export class UsersConnection<U extends Identified> implements UsersClient<U> {
  private readonly service: ServicePause<U>;
  /**
   * Правки имени и пояса без ответа: чья и до какого времени она ещё может
   * исполниться. Ответ снимает только свою: повтор и другая правка о ней не
   * говорят.
   */
  private readonly unanswered = new Set<Unanswered>();

  constructor(
    service: UsersClient<U>,
    private readonly copy: UsersCopy | undefined,
    private readonly app: Pick<AppContext, 'clock' | 'logger'>,
  ) {
    this.service = new ServicePause(service, app.clock);
  }

  async dispatch<D extends Operation>(
    command: Command<D>,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Result<OutputOf<D>, UseCaseErrorOf<D>>> {
    // Операция выбирается по имени команды — это `D`.
    const answer = await this.route(command, caller, trace);
    return answer as Result<OutputOf<D>, UseCaseErrorOf<D>>;
  }

  private async route(
    command: Command<Operation>,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Answer> {
    const { copy } = this;
    if (command.uc === GetUsersByIdsUcDef.name) {
      const { userIds } = v.parse(GetUsersByIdsUcDef.input, command.input);
      const uuids = [...new Set(userIds)];
      return copy
        ? this.byIds(copy, uuids, caller, trace)
        : this.byIdsDirect(uuids, caller, trace);
    }
    if (copy === undefined)
      return this.service.dispatch(command, caller, trace);
    if (
      command.uc === GetUserByTelegramIdUcDef.name ||
      command.uc === RegisterByTelegramUcDef.name
    ) {
      return this.byTelegramId(copy, command, caller, trace);
    }
    return this.edit(copy, command, caller, trace);
  }

  private async byIdsDirect(
    uuids: readonly string[],
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Answer> {
    const asked = await askInParts(this.service, uuids, caller, trace);
    return asked.fault ?? ok({ users: asked.users, unavailable: [] });
  }

  private async byIds(
    copy: UsersCopy,
    uuids: readonly string[],
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Answer> {
    const found = new Map<string, UserView>();
    const stale: string[] = [];
    for (const uuid of uuids) {
      const entry = await copy.byId(uuid);
      if (entry) found.set(uuid, entry.user);
      if (!entry || !copy.isFresh(entry)) stale.push(uuid);
    }
    const since = copy.mark();
    const asked = await askInParts(
      this.service,
      this.worthAsking(stale),
      caller,
      trace,
    );
    await copy.keepRead(asked.users, since);

    const known = new Set(asked.users.map(({ uuid }) => uuid));
    this.reportLost(
      asked.answered.filter((uuid) => found.has(uuid) && !known.has(uuid)),
    );
    if (asked.fault && !isUnavailable(asked.fault)) return asked.fault;
    for (const user of asked.users) found.set(user.uuid, user);
    const answered = new Set(asked.answered);
    const silent = stale.filter(
      (uuid) => !answered.has(uuid) && !found.has(uuid),
    );
    if (found.size === 0 && silent.length > 0) return unavailable();
    return ok({
      users: uuids.flatMap((uuid) => found.get(uuid) ?? []),
      unavailable: silent,
    });
  }

  /**
   * Чтение по номеру и регистрация. Кто есть в копии, того не регистрируют, а
   * читают: сервис, потерявший людей, завёл бы ему второй uuid.
   */
  private async byTelegramId(
    copy: UsersCopy,
    command: Command<Operation>,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Answer> {
    const { telegramId } = v.parse(
      GetUserByTelegramIdUcDef.input,
      command.input,
    );
    const entry = await copy.byTelegramId(telegramId);
    if (entry && copy.isFresh(entry)) return ok(entry.user);
    // Прямая регистрация незнакомого идёт к сервису и в паузу.
    const reads = entry || command.uc === GetUserByTelegramIdUcDef.name;
    if (reads && this.worthAsking([entry?.user.uuid]).length === 0) {
      return entry ? ok(entry.user) : unavailable();
    }
    const since = copy.mark();
    const res: Answer = await this.service.dispatch(
      entry ? GetUserByTelegramIdUcDef.command({ telegramId }) : command,
      caller,
      trace,
    );
    if (!res.ok) {
      if (!entry) return res;
      const lost = res.error.code === UserErrors.TELEGRAM_NOT_FOUND.code;
      if (lost) this.reportLost([entry.user.uuid]);
      return lost || isUnavailable(res) ? ok(entry.user) : res;
    }
    const user = v.safeParse(UserView, res.value);
    if (!user.success) return res;
    if (entry && entry.user.uuid !== user.output.uuid) {
      this.reportLost([entry.user.uuid]);
      return ok(entry.user);
    }
    await copy.keepRead([user.output], since);
    return res;
  }

  /**
   * Правка своей записи — всегда к сервису; ничего не откладывается. Сомнение
   * ставится до отправки: процесс может упасть, не дождавшись ответа, а битая
   * копия откажет раньше, чем правка исполнится.
   */
  private async edit(
    copy: UsersCopy,
    command: Command<Operation>,
    caller: Caller<U>,
    trace: Trace,
  ): Promise<Answer> {
    const uuid = caller.subject()?.uuid;
    // Сверка ника повторится при следующем обращении: ждать её незачем.
    const nick = command.uc === SyncNickUcDef.name;
    if (nick && this.service.holds()) return unavailable();
    const now = this.app.clock();
    const sent: Unanswered = { uuid: uuid ?? '', until: now + SETTLE };
    for (const old of this.unanswered) {
      if (old.until <= now) this.unanswered.delete(old);
    }
    if (uuid !== undefined) {
      if (!nick) this.unanswered.add(sent);
      await copy.doubt(uuid);
    }
    const res: Answer = await this.service.dispatch(command, caller, trace);
    if (!isUnavailable(res)) this.unanswered.delete(sent);
    // Кто читал, пока правка шла, о её исходе не узнал.
    sent.askedAt = undefined;
    const user = v.safeParse(UserView, res.ok ? res.value : undefined);
    if (user.success) {
      await copy.keepEdit(user.output);
      return res;
    }
    if (uuid === undefined) return res;
    await copy.doubt(uuid);
    const lost =
      !res.ok &&
      res.error.code === UserErrors.NOT_FOUND.code &&
      (await copy.byId(uuid)) !== undefined;
    if (!lost) return res;
    this.reportLost([uuid]);
    return unavailable();
  }

  /**
   * О ком идти к сервису: в паузу — лишь о том, чья правка без ответа: она
   * могла исполниться, а копия показала бы прежнее. И о нём — раз за срок
   * паузы: приложение читает человека по нескольку раз на одно сообщение.
   */
  private worthAsking<T extends string | undefined>(uuids: readonly T[]): T[] {
    if (uuids.length === 0) return [];
    const held = this.service.holds();
    const now = this.app.clock();
    const due = new Set<string | undefined>();
    for (const edit of this.unanswered) {
      if (now >= edit.until || !uuids.some((uuid) => uuid === edit.uuid)) {
        continue;
      }
      const passed = now - (edit.askedAt ?? Number.NEGATIVE_INFINITY);
      if (held && passed >= 0 && passed < PAUSE) continue;
      edit.askedAt = now;
      due.add(edit.uuid);
    }
    return held ? uuids.filter((uuid) => due.has(uuid)) : [...uuids];
  }

  private reportLost(uuids: readonly string[]): void {
    if (uuids.length === 0) return;
    this.app.logger.error(
      'open-users',
      'Сервис не знает людей, которые есть в копии: он потерял данные',
      { uuids },
    );
  }
}
