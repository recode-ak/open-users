import { PolicyDef, type ReadonlyAr, Rule } from 'dmg-core';
import type { MemberAr } from './member.ar';

/** Запись того, кто зовёт; нет её — ролей у него нет. */
export type MemberCtx = { readonly actor: ReadonlyAr<MemberAr> | undefined };

/** Право — по записи, а не по субъекту: роли в ней всегда свежие. */
export const MemberPolicy = PolicyDef.define({
  name: 'member',
  label: 'Права на роли',
  description: 'Кто выдаёт и снимает роли приложения.',
  rules: {
    canManageRoles: Rule.of({
      name: 'canManageRoles',
      label: 'Роли выдаёт и снимает администратор',
      denyMessage: 'Роли меняет только администратор',
      check: (_subject: { readonly uuid: string }, { actor }: MemberCtx) =>
        actor?.hasRole('ADMIN') ?? false,
    }),
  },
});
