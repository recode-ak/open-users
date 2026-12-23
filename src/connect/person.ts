import type { UserView } from '../platform/domain/user/contract';

/**
 * Человек для примеров и тестов приложения: обязательны uuid, имя и номер. Имя
 * берётся как есть: у переехавших людей оно тоже может не подходить под `UserName`.
 */
export const person = (
  spec: Pick<UserView, 'uuid' | 'name' | 'telegramId'> & Partial<UserView>,
): UserView => ({ createdAt: 0, ...spec });
