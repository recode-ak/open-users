import type { Caller, Identified } from 'dmg-core';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  SetTimeZoneUcDef,
  type UserAr,
  type UserModuleDef,
} from '../../../../platform/domain/user';
import type { UserDeps } from '../../user.module';
import { ownUser } from '../own-user';

type Input = ParsedInputOf<typeof SetTimeZoneUcDef>;

type Loaded = { readonly user: UserAr };

/** Смена своего часового пояса. */
export class SetTimeZoneUc extends UseCaseFromDef<
  typeof SetTimeZoneUcDef,
  UserDeps,
  Loaded,
  Identified
> {
  constructor(deps: UserDeps, module: typeof UserModuleDef) {
    super(SetTimeZoneUcDef, deps, module);
  }

  protected load(_: Input, caller: Caller<Identified>) {
    return ownUser(this.resolve.userRepo, caller);
  }

  protected async execute(
    { timeZone }: Input,
    { user }: Loaded,
    uow: UnitOfWork,
  ) {
    user.setTimeZone(timeZone, this.now());
    uow.register(user, this.resolve.userRepo);
    return ok(user.view());
  }
}
