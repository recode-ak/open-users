import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';
import { TimeZoneVo } from './time-zone';

/** Откуда имя: `default` — подставлено «Без имени», `given` — задал сам человек. */
export const UserNameSourceName = F.picklist(
  ['default', 'given'],
  'Источник имени: default — имя по умолчанию, временное; given — задано самим человеком. Нет поля — имя из Telegram, пригодное',
);

/**
 * Текст: края обрезаются. Описание стоит до преобразования — JSON Schema
 * обрывается на первом `transform`.
 */
const trimmed = (label: string) =>
  v.pipe(
    v.string(),
    v.description(label),
    v.transform((value) => value.trim()),
    v.nonEmpty(`${label} не может быть пустым`),
  );

/** Entity человека — единственное место структуры состояния. */
export const UserState = v.object({
  ...BaseEntityFields,
  /** Мягкая схема: правило имени (`UserName`) — на вводе, переехавшие записи читаются. */
  name: trimmed('Имя человека'),
  telegramId: v.pipe(
    F.int('Номер Telegram человека'),
    v.minValue(1, 'Номер Telegram должен быть положительным'),
  ),
  nick: v.optional(trimmed('Ник в Telegram')),
  /** Нет поля — не задан: каждое приложение берёт свой. */
  timeZone: v.optional(TimeZoneVo),
  /** Нет поля — имя из Telegram, пригодное. */
  nameSource: v.optional(UserNameSourceName),
});

export type UserState = v.InferOutput<typeof UserState>;
