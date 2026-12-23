// Вход пакета реализации member для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { MemberJsonRepo } from './infra/member.json-repo';
export type { MemberRepo } from './member/member.repo';
export { createMemberModule, type MemberDeps } from './member.module';
// gen:exports
