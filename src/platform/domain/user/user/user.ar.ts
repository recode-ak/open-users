import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import * as v from 'valibot';
import type { TimeZoneVo } from './time-zone';
import { UserErrors } from './user.errors';
import { UserState } from './user.state';
import { USER_NAME_DEFAULT, UserName } from './user-name';

/** Жизненного цикла и событий у человека нет: подписчиков нет (MAN-06). */
export const UserArDef = AggregateDef.define({
  name: 'user',
  label: 'Пользователь',
  description: 'Человек: имя, часовой пояс и вход через Telegram.',
  state: UserState,
  events: {},
  errors: UserErrors,
});

/** Человек без номера Telegram — ответ по uuid и на любую правку. */
export const UserView = v.pick(UserState, [
  'uuid',
  'name',
  'nameSource',
  'nick',
  'timeZone',
  'createdAt',
]);

export type UserView = v.InferOutput<typeof UserView>;

/** Человек целиком — ответ по номеру Telegram. */
export const UserFullView = v.pick(UserState, [
  'uuid',
  'name',
  'nameSource',
  'telegramId',
  'nick',
  'timeZone',
  'createdAt',
]);

export type UserFullView = v.InferOutput<typeof UserFullView>;

/** Вход создания: имя и ник — сырые, из Telegram. */
export type CreateUser = {
  readonly uuid: string;
  readonly telegramId: number;
  readonly name?: string | undefined;
  readonly nick?: string | undefined;
};

/** Края обрезаются; пустой ник — ника нет. */
const nickOf = (raw: string | undefined): string | undefined =>
  raw?.trim() || undefined;

export class UserAr extends Aggregate<typeof UserArDef, UserView> {
  private constructor(state: UserState) {
    super(UserArDef, state);
  }

  /**
   * Новый человек. Пригодное имя — очищенное, без `nameSource`; непригодное
   * или нет — «Без имени» и `default`. Пустой ник не пишется.
   */
  static create(input: CreateUser, at: Timestamp): Result<UserAr, never> {
    const name = v.safeParse(UserName, input.name ?? '');
    const nick = nickOf(input.nick);
    return ok(
      new UserAr({
        ...UserAr.newState(input.uuid, at),
        name: name.success ? name.output : USER_NAME_DEFAULT,
        telegramId: input.telegramId,
        ...(name.success ? {} : { nameSource: 'default' as const }),
        ...(nick === undefined ? {} : { nick }),
      }),
    );
  }

  static restore(snapshot: UserState): UserAr {
    return new UserAr(snapshot);
  }

  // ── Вопросы ──

  /** Без номера; необязательные поля — только если есть. */
  override view(): UserView {
    const { uuid, name, nameSource, nick, timeZone, createdAt } = this.state;
    return {
      uuid,
      name,
      ...(nameSource === undefined ? {} : { nameSource }),
      ...(nick === undefined ? {} : { nick }),
      ...(timeZone === undefined ? {} : { timeZone }),
      createdAt,
    };
  }

  /** Целиком, с номером. */
  fullView(): UserFullView {
    return { ...this.view(), telegramId: this.state.telegramId };
  }

  // ── Мутации ──

  /** Имя, заданное человеком, — очищено схемой `UserName` входа. То же при `given` — без изменений. */
  rename(name: string, at: Timestamp): Result<void, never> {
    if (this.state.name === name && this.state.nameSource === 'given') {
      return ok();
    }
    return this.change(at, (draft) => {
      draft.name = name;
      draft.nameSource = 'given';
      return ok();
    });
  }

  /** Часовой пояс; `undefined` — не задан. Тот же — без изменений. */
  setTimeZone(
    timeZone: TimeZoneVo | undefined,
    at: Timestamp,
  ): Result<void, never> {
    if (this.state.timeZone === timeZone) return ok();
    return this.change(at, (draft) => {
      if (timeZone === undefined) delete draft.timeZone;
      else draft.timeZone = timeZone;
      return ok();
    });
  }

  /** Ник из Telegram; пустой или нет — снят. Смена регистра — изменение; тот же — без изменений. */
  syncNick(nick: string | undefined, at: Timestamp): Result<void, never> {
    const next = nickOf(nick);
    if (this.state.nick === next) return ok();
    return this.change(at, (draft) => {
      if (next === undefined) delete draft.nick;
      else draft.nick = next;
      return ok();
    });
  }
}
