import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  RegisterByTelegramUcDef,
  UserAr,
  type UserModuleDef,
} from '../../../../platform/domain/user';
import type { UserDeps } from '../../user.module';

type Input = ParsedInputOf<typeof RegisterByTelegramUcDef>;

/** Человек с этим номером, если он уже есть. */
type Loaded = { readonly known: UserAr | undefined };

export class RegisterByTelegramUc extends UseCaseFromDef<
  typeof RegisterByTelegramUcDef,
  UserDeps,
  Loaded,
  Identified
> {
  constructor(deps: UserDeps, module: typeof UserModuleDef) {
    super(RegisterByTelegramUcDef, deps, module);
  }

  /**
   * Две регистрации разом: вторая не нашла человека, а при записи номер уже
   * занят — повтор читает заново и отвечает тем же человеком.
   */
  override async handle(
    input: unknown,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const res = await super.handle(input, caller, trace);
    return !res.ok && res.error.code === CoreErrors.VERSION_CONFLICT.code
      ? super.handle(input, caller, trace)
      : res;
  }

  protected async load({ telegramId }: Input) {
    return ok({
      known: await this.resolve.userRepo.findByTelegramId(telegramId),
    });
  }

  protected async execute(input: Input, { known }: Loaded, uow: UnitOfWork) {
    if (known !== undefined) return ok(known.fullView());
    const created = UserAr.create(
      { uuid: crypto.randomUUID(), ...input },
      this.now(),
    );
    if (!created.ok) return created;
    uow.register(created.value, this.resolve.userRepo);
    return ok(created.value.fullView());
  }
}
