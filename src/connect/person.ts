import type { UserFullView } from '../platform/domain/user/contract';

/** Человек для примеров и тестов приложения: обязательны uuid, имя и номер. */
export const person = (
  spec: Pick<UserFullView, 'uuid' | 'name' | 'telegramId'> &
    Partial<UserFullView>,
): UserFullView => ({ createdAt: 0, ...spec });
