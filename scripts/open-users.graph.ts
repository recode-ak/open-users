/**
 * Вход `dmg-core graph` (`bun run graph`): документ графа приложения
 * `.dmg/graph.json`. Поставщиков графа сверх домена добавляй в `providers`.
 */
import type { GraphApp } from 'dmg-core/graph';
import { OpenUsersAppDef } from '../src/platform/domain/open-users.app';

export default { def: OpenUsersAppDef } satisfies GraphApp;
