/** Вход `open-users/dmg-core`: виды `dmg-core gen`. */
import type { GenProvider } from 'dmg-core/gen';
import { userRecord } from './user-record';

export const gen: GenProvider = { kinds: [userRecord] };
