import { type Identified, ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import {
  GetUserByTelegramIdUcDef,
  type UserAr,
  UserErrors,
  type UserModuleDef,
} from '../../../../platform/domain/user';
import type { UserDeps } from '../../user.module';

type Input = ParsedInputOf<typeof GetUserByTelegramIdUcDef>;

type Loaded = { readonly user: UserAr };

export class GetUserByTelegramIdUc extends UseCaseFromDef<
  typeof GetUserByTelegramIdUcDef,
  UserDeps,
  Loaded,
  Identified
> {
  constructor(deps: UserDeps, module: typeof UserModuleDef) {
    super(GetUserByTelegramIdUcDef, deps, module);
  }

  protected async load({ telegramId }: Input) {
    const user = await this.resolve.userRepo.findByTelegramId(telegramId);
    return user
      ? ok({ user })
      : UserErrors.TELEGRAM_NOT_FOUND.err({ telegramId });
  }

  protected async execute(_: Input, { user }: Loaded) {
    return ok(user.fullView());
  }
}
