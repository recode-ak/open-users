import type { Caller, Identified } from 'dmg-core';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  SyncNickUcDef,
  type UserAr,
  type UserModuleDef,
} from '../../../../platform/domain/user';
import type { UserDeps } from '../../user.module';
import { ownUser } from '../own-user';

type Input = ParsedInputOf<typeof SyncNickUcDef>;

type Loaded = { readonly user: UserAr };

/** Сверка своего ника с Telegram. */
export class SyncNickUc extends UseCaseFromDef<
  typeof SyncNickUcDef,
  UserDeps,
  Loaded,
  Identified
> {
  constructor(deps: UserDeps, module: typeof UserModuleDef) {
    super(SyncNickUcDef, deps, module);
  }

  protected load(_: Input, caller: Caller<Identified>) {
    return ownUser(this.resolve.userRepo, caller);
  }

  protected async execute({ nick }: Input, { user }: Loaded, uow: UnitOfWork) {
    user.syncNick(nick, this.now());
    uow.register(user, this.resolve.userRepo);
    return ok(user.view());
  }
}
