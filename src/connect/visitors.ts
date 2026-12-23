import {
  CoreErrors,
  type DomainError,
  GuestCaller,
  type Identified,
  ok,
  SystemCaller,
  type Trace,
  UserCaller,
} from 'dmg-core';
import type { ApiApp, Logger } from 'dmg-core/app';
import {
  ExternalUserModuleDef,
  GetUserByTelegramIdUcDef,
  GetUsersByIdsUcDef,
  RegisterByTelegramUcDef,
  SyncNickUcDef,
  UserErrors,
  type UserView,
} from '../platform/domain/user/contract';

/** Кто пишет боту — как сообщил Telegram. */
export type TelegramSender = {
  readonly telegramId: number;
  /** Имя из Telegram как есть; непригодное станет «Без имени». */
  readonly name?: string | undefined;
  /** Нет или пустой — ника у человека нет: прежний снимется. */
  readonly nick?: string | undefined;
};

/** Кто пришёл: знакомый — с субъектом приложения и записью; иначе гость. */
export type Visitor<S extends Identified> =
  | { readonly caller: UserCaller<S>; readonly user: UserView }
  | { readonly caller: GuestCaller<S>; readonly user?: undefined };

export type VisitorsSpec<S extends Identified> = {
  readonly api: Pick<ApiApp<S>, 'dispatch'>;
  readonly logger: Pick<Logger, 'warn'>;
  /** Своё у приложения: из человека — субъект с ролями и правами; uuid — тот же. */
  readonly subject: (user: UserView, trace: Trace) => S | Promise<S>;
};

/** Сервис людей молчит, а в копии ответа нет. */
export type UsersUnavailable = ReturnType<
  typeof CoreErrors.SERVICE_UNAVAILABLE.make
>;

const FROM = { kind: 'app', module: 'open-users', name: 'visitors' } as const;

/**
 * Узнаёт пришедшего. Сервис недоступен, а в копии человека нет, — отказ
 * `SERVICE_UNAVAILABLE`, а не гость: гостем он молча потерял бы права. Прочий
 * отказ — поломка, исключение (ERR-01).
 */
export class Visitors<S extends Identified> {
  private readonly system = new SystemCaller<S>(FROM);

  constructor(private readonly spec: VisitorsSpec<S>) {}

  /** По uuid из сессии приложения; `undefined` — гость, без запроса. */
  async byId(uuid: string | undefined, trace: Trace) {
    if (uuid === undefined) return ok(this.guest());
    const res = await this.spec.api.dispatch(
      ExternalUserModuleDef,
      GetUsersByIdsUcDef.command({ userIds: [uuid] }),
      this.system,
      trace,
    );
    if (!res.ok) return this.refusal(res.error);
    const user = res.value.users[0];
    return ok(user ? await this.known(user, trace) : this.guest());
  }

  /** По номеру Telegram; `register` — незнакомого завести. Ник сверяется попутно. */
  async byTelegram(
    sender: TelegramSender,
    trace: Trace,
    { register }: { readonly register: boolean },
  ) {
    const { telegramId, name, nick } = sender;
    const res = await this.spec.api.dispatch(
      ExternalUserModuleDef,
      GetUserByTelegramIdUcDef.command({ telegramId }),
      this.system,
      trace,
    );
    if (res.ok) {
      const visitor = await this.known(res.value, trace);
      return ok(await this.syncNick(visitor, nick, trace));
    }
    if (res.error.code !== UserErrors.TELEGRAM_NOT_FOUND.code) {
      return this.refusal(res.error);
    }
    if (!register) return ok(this.guest());
    const made = await this.spec.api.dispatch(
      ExternalUserModuleDef,
      RegisterByTelegramUcDef.command({
        telegramId,
        ...(name === undefined ? {} : { name }),
        ...(nick === undefined ? {} : { nick }),
      }),
      this.system,
      trace,
    );
    return made.ok
      ? ok(await this.known(made.value, trace))
      : this.refusal(made.error);
  }

  private guest(): Visitor<S> {
    return { caller: new GuestCaller<S>() };
  }

  private async known(user: UserView, trace: Trace) {
    const subject = await this.spec.subject(user, trace);
    if (subject.uuid !== user.uuid) {
      throw new Error('open-users: subject вернул не тот uuid, что у человека');
    }
    return { caller: new UserCaller<S>(subject), user };
  }

  /**
   * От системы с человеком внутри: от него самого сверка заняла бы номер
   * запроса, и его правка отказала бы `REQUEST_CONFLICT`. Не вышло — запись в
   * журнал: вход из-за ника не срывается.
   */
  private async syncNick(
    visitor: { readonly caller: UserCaller<S>; readonly user: UserView },
    raw: string | undefined,
    trace: Trace,
  ): Promise<Visitor<S>> {
    const nick = raw?.trim() || undefined;
    if (visitor.user.nick === nick) return visitor;
    const res = await this.spec.api.dispatch(
      ExternalUserModuleDef,
      SyncNickUcDef.command(nick === undefined ? {} : { nick }),
      new SystemCaller<S>(FROM, visitor.caller),
      trace,
    );
    // Субъект — заново: приложение могло взять в него ник.
    if (res.ok) return this.known(res.value, trace);
    this.spec.logger.warn('open-users', 'Ник не сверен', {
      code: res.error.code,
    });
    return visitor;
  }

  private refusal(error: DomainError) {
    if (error.code === CoreErrors.SERVICE_UNAVAILABLE.code) {
      return CoreErrors.SERVICE_UNAVAILABLE.err({
        service: ExternalUserModuleDef.name,
      });
    }
    // Код — ещё и в `cause`: разбирать текст раннеру незачем.
    throw new Error(`open-users: кто пришёл, не узнать — ${error.code}`, {
      cause: { code: error.code },
    });
  }
}
