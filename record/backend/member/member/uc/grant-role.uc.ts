import { type Caller, CoreErrors, type Identified, ok } from 'dmg-core';
import {
  type ParsedInputOf,
  type Trace,
  type UnitOfWork,
  UseCaseFromDef,
} from 'dmg-core/app';
import {
  GrantRoleUcDef,
  MemberAr,
  type MemberModuleDef,
} from '../../../../platform/domain/member';
import {
  GetUsersByIdsUcDef,
  UserErrors,
  UserModuleDef,
} from '../../../../platform/domain/user/contract';
import type { MemberDeps } from '../../member.module';

type Input = ParsedInputOf<typeof GrantRoleUcDef>;

type Loaded = {
  /** Чья роль меняется. */
  readonly known: MemberAr | undefined;
  /** Кто зовёт. */
  readonly actor: MemberAr | undefined;
};

export class GrantRoleUc extends UseCaseFromDef<
  typeof GrantRoleUcDef,
  MemberDeps,
  Loaded
> {
  constructor(deps: MemberDeps, module: typeof MemberModuleDef) {
    super(GrantRoleUcDef, deps, module);
  }

  protected async load({ userId }: Input, caller: Caller<Identified>) {
    const { memberRepo } = this.resolve;
    const by = caller.subject()?.uuid;
    return ok({
      known: await memberRepo.findById(userId),
      actor: by === undefined ? undefined : await memberRepo.findById(by),
    });
  }

  /** Система без человека — без права: так выдают первую роль. */
  protected override checkPolicy(loaded: Loaded, caller: Caller<Identified>) {
    if (caller.kind === 'system' && !caller.subject()) return ok();
    return super.checkPolicy(loaded, caller);
  }

  /** Есть ли человек — после права: иначе ответ узнал бы и посторонний. */
  protected override async fetch(
    { userId }: Input,
    _loaded: Loaded,
    caller: Caller<Identified>,
    trace: Trace,
  ) {
    const res = await this.call(
      GetUsersByIdsUcDef,
      { userIds: [userId] },
      caller,
      trace,
    );
    if (!res.ok) return res;
    if (res.value.users.length > 0) return ok({});
    return res.value.unavailable.length > 0
      ? CoreErrors.SERVICE_UNAVAILABLE.err({ service: UserModuleDef.name })
      : UserErrors.NOT_FOUND.err({ uuid: userId });
  }

  protected async execute(
    { userId, role }: Input,
    { known }: Loaded,
    uow: UnitOfWork,
  ) {
    const at = this.now();
    const record = known ? ok(known) : MemberAr.create({ uuid: userId }, at);
    if (!record.ok) return record;
    const granted = record.value.grantRole(role, at);
    if (!granted.ok) return granted;
    uow.register(record.value, this.resolve.memberRepo);
    return ok(record.value.view());
  }
}
