// Вход пакета реализации user для корня сборки (ARC-07, D-52): фабрика
// модуля и репозитории. UC, ER и Job снаружи не видны.
export { LivePeopleFile } from './infra/live-people-file';
export { type RowsFile, UserJsonRepo, UserRows } from './infra/user.json-repo';
export type { UserRepo } from './user/user.repo';
export { createUserModule, type UserDeps } from './user.module';
// gen:exports
