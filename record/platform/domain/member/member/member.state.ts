import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Роли приложения. Впиши свои; `ADMIN` выдаёт и снимает их (`MemberPolicy`). */
export const MemberRole = F.picklist(['ADMIN'], 'Роль в приложении');

export type MemberRole = v.InferOutput<typeof MemberRole>;

/**
 * Своя запись приложения о человеке; uuid записи — uuid человека. Имя, ник,
 * номер Telegram и пояс здесь не держим: они у общих людей.
 */
export const MemberState = v.object({
  ...BaseEntityFields,
  roles: v.pipe(
    v.array(MemberRole),
    v.description('Роли в порядке выдачи; пусто — ролей нет'),
  ),
});

export type MemberState = v.InferOutput<typeof MemberState>;
