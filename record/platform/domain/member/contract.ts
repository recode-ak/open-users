/**
 * Контракт модуля member (D-45) — вход для остального кода: паспорт модуля,
 * Def внешних операций, события и ошибки. Ar, Policy, DCS/DQS, ArDef и
 * схемы entity сюда не входят.
 */

/** Кто: сборка приложения. Зачем: роли пользователя — в `subject` узнавания. */
export { GetMemberUcDef } from './member/uc/get-member.uc';
/** Кто: сборка — первую роль, экраны и команды — остальные. Зачем: выдать роль. */
export { GrantRoleUcDef } from './member/uc/grant-role.uc';
/** Кто: экраны и команды. Зачем: снять роль. */
export { RevokeRoleUcDef } from './member/uc/revoke-role.uc';
/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */
export { MemberModuleDef } from './member.module';
