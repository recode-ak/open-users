import {
  Aggregate,
  AggregateDef,
  ok,
  type Result,
  type Timestamp,
} from 'dmg-core';
import * as v from 'valibot';
import { MemberErrors } from './member.errors';
import { type MemberRole, MemberState } from './member.state';

export type { MemberRole } from './member.state';

/** Событий нет: их некому слушать (MAN-06). */
export const MemberArDef = AggregateDef.define({
  name: 'member',
  label: 'Участник',
  description:
    'Что приложение знает о человеке сверх общего: роли. Одна запись на человека, заводит её первая выданная роль.',
  state: MemberState,
  events: {},
  errors: MemberErrors,
});

/** Участник наружу — без дат и версии записи. */
export const MemberView = v.pick(MemberState, ['uuid', 'roles']);

export type MemberView = v.InferOutput<typeof MemberView>;

export type CreateMember = {
  /** uuid человека */
  readonly uuid: string;
};

export class MemberAr extends Aggregate<typeof MemberArDef, MemberView> {
  private constructor(state: MemberState) {
    super(MemberArDef, state);
  }

  static create(
    { uuid }: CreateMember,
    at: Timestamp,
  ): Result<MemberAr, never> {
    return ok(new MemberAr({ ...MemberAr.newState(uuid, at), roles: [] }));
  }

  static restore(snapshot: MemberState): MemberAr {
    return new MemberAr(snapshot);
  }

  override view(): MemberView {
    const { uuid, roles } = this.state;
    return { uuid, roles: [...roles] };
  }

  hasRole(role: MemberRole): boolean {
    return this.state.roles.includes(role);
  }

  /** Роль уже есть — без изменений. */
  grantRole(role: MemberRole, at: Timestamp): Result<void, never> {
    if (this.hasRole(role)) return ok();
    return this.change(at, (draft) => {
      draft.roles.push(role);
      return ok();
    });
  }

  /** Роли нет — без изменений. */
  revokeRole(role: MemberRole, at: Timestamp): Result<void, never> {
    if (!this.hasRole(role)) return ok();
    return this.change(at, (draft) => {
      draft.roles = draft.roles.filter((mine) => mine !== role);
      return ok();
    });
  }
}
