import { ok } from 'dmg-core';
import { type ParsedInputOf, UseCaseFromDef } from 'dmg-core/app';
import {
  GetMemberUcDef,
  type MemberAr,
  type MemberModuleDef,
} from '../../../../platform/domain/member';
import type { MemberDeps } from '../../member.module';

type Input = ParsedInputOf<typeof GetMemberUcDef>;

type Loaded = { readonly known: MemberAr | undefined };

export class GetMemberUc extends UseCaseFromDef<
  typeof GetMemberUcDef,
  MemberDeps,
  Loaded
> {
  constructor(deps: MemberDeps, module: typeof MemberModuleDef) {
    super(GetMemberUcDef, deps, module);
  }

  protected async load({ userId }: Input) {
    return ok({ known: await this.resolve.memberRepo.findById(userId) });
  }

  protected async execute({ userId }: Input, { known }: Loaded) {
    return ok(known?.view() ?? { uuid: userId, roles: [] });
  }
}
