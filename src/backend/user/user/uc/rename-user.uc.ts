import type { Caller, Identified } from 'dmg-core';
import { ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  RenameUserUcDef,
  type UserAr,
  type UserModuleDef,
} from '../../../../platform/domain/user';
import type { UserDeps } from '../../user.module';
import { ownUser } from '../own-user';

type Input = ParsedInputOf<typeof RenameUserUcDef>;

type Loaded = { readonly user: UserAr };

/** Смена своего имени: правило имени — схема входа. */
export class RenameUserUc extends UseCaseFromDef<
  typeof RenameUserUcDef,
  UserDeps,
  Loaded,
  Identified
> {
  constructor(deps: UserDeps, module: typeof UserModuleDef) {
    super(RenameUserUcDef, deps, module);
  }

  protected load(_: Input, caller: Caller<Identified>) {
    return ownUser(this.resolve.userRepo, caller);
  }

  protected async execute({ name }: Input, { user }: Loaded, uow: UnitOfWork) {
    user.rename(name, this.now());
    uow.register(user, this.resolve.userRepo);
    return ok(user.view());
  }
}
