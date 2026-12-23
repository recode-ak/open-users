import * as v from 'valibot';

/** Имя записи, у которой пригодного имени нет (`nameSource: 'default'`). */
export const USER_NAME_DEFAULT = 'Без имени';

/** Минимум букв (`\p{L}`) после чистки. */
const MIN_LETTERS = 2;

/** Максимум знаков (code points) после чистки. */
const MAX_LENGTH = 60;

/** Пробельные управляющие (U+0009–U+000D, U+0085): становятся пробелом, слова не склеиваются. */
const CONTROL_SPACES = /[\t\n\v\f\r\u0085]/gu;

/**
 * Невидимое: форматные (`Cf`), прочие управляющие (`Cc`) и хангыльские
 * заполнители — они буквы (`Lo`), но пустые на экране и обходили бы минимум букв.
 */
const INVISIBLE = /[\p{Cf}\p{Cc}\u3164\u115F\u1160\uFFA0]/gu;

/** Ссылка или адрес: `@`, любая схема `://`, `t.me/` и `telegram.me/` — проверяется на очищенном имени (невидимое не склеивает обход). */
const LINK = /@|:\/\/|(?:t|telegram)\.me\//iu;

const SPACES = /\s+/gu;

const LETTER = /\p{L}/gu;

/** Чистка: невидимое удаляется, пробелы схлопываются, края обрезаются; пунктуация, `\p{M}` и регистр остаются. */
const clean = (raw: string): string =>
  raw
    .replace(CONTROL_SPACES, ' ')
    .replace(INVISIBLE, '')
    .replace(SPACES, ' ')
    .trim();

/**
 * Имя пользователя — единственное место правила имени: выход — очищенное
 * имя. Вход `renameUser` (непригодное — `INPUT_VALIDATION`), регистрация и
 * приведение записей — `v.safeParse`. Описание — до `transform`: JSON Schema
 * на нём обрывается (MAN-03). Случаи правила — `user-name.test.ts`.
 */
export const UserName = v.pipe(
  v.string(),
  v.description('Имя пользователя, как его видят другие'),
  v.transform(clean),
  v.check(
    (name) => (name.match(LETTER)?.length ?? 0) >= MIN_LETTERS,
    `Имя — хотя бы ${MIN_LETTERS} буквы`,
  ),
  v.check(
    (name) => [...name].length <= MAX_LENGTH,
    `Имя — не больше ${MAX_LENGTH} знаков`,
  ),
  v.check((name) => !LINK.test(name), 'Имя — без ссылок и @'),
);
