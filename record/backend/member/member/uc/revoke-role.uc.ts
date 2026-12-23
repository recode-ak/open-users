import { type Caller, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  type MemberAr,
  type MemberModuleDef,
  RevokeRoleUcDef,
} from '../../../../platform/domain/member';
import type { MemberDeps } from '../../member.module';

type Input = ParsedInputOf<typeof RevokeRoleUcDef>;

type Loaded = {
  /** Чья роль меняется. */
  readonly known: MemberAr | undefined;
  /** Кто зовёт. */
  readonly actor: MemberAr | undefined;
};

export class RevokeRoleUc extends UseCaseFromDef<
  typeof RevokeRoleUcDef,
  MemberDeps,
  Loaded
> {
  constructor(deps: MemberDeps, module: typeof MemberModuleDef) {
    super(RevokeRoleUcDef, deps, module);
  }

  protected async load({ userId }: Input, caller: Caller<Identified>) {
    const { memberRepo } = this.resolve;
    const by = caller.subject()?.uuid;
    return ok({
      known: await memberRepo.findById(userId),
      actor: by === undefined ? undefined : await memberRepo.findById(by),
    });
  }

  /** Система без человека — без права, как при выдаче. */
  protected override checkPolicy(loaded: Loaded, caller: Caller<Identified>) {
    if (caller.kind === 'system' && !caller.subject()) return ok();
    return super.checkPolicy(loaded, caller);
  }

  protected async execute(
    { userId, role }: Input,
    { known }: Loaded,
    uow: UnitOfWork,
  ) {
    if (known === undefined) return ok({ uuid: userId, roles: [] });
    const revoked = known.revokeRole(role, this.now());
    if (!revoked.ok) return revoked;
    uow.register(known, this.resolve.memberRepo);
    return ok(known.view());
  }
}
