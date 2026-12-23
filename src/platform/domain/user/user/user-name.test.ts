import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { USER_NAME_DEFAULT, UserName } from './user-name';

// Единственное место правила имени (чистка, пригодность, границы): Ar и UC
// проверяют только проводку (TST-09).

const parse = (raw: string) => v.safeParse(UserName, raw);

/** Выход схемы — очищенное имя; непригодное имя — исключение теста. */
const cleaned = (raw: string): string => {
  const res = parse(raw);
  if (!res.success) throw new Error(`имя не пригодно: ${JSON.stringify(raw)}`);
  return res.output;
};

describe('UserName — чистка', () => {
  it.each([
    { title: 'управляющий символ (Cc)', raw: 'Ма\u0007рия' },
    { title: 'нулевая ширина (Cf, U+200B)', raw: 'Ма\u200Bрия' },
    { title: 'смена направления (Cf, U+202E)', raw: 'Ма\u202Eрия' },
    { title: 'хангыльский заполнитель U+3164', raw: 'Ма\u3164рия' },
    { title: 'хангыльский заполнитель U+115F', raw: 'Ма\u115Fрия' },
    { title: 'хангыльский заполнитель U+1160', raw: 'Ма\u1160рия' },
    { title: 'полуширинный заполнитель U+FFA0', raw: 'Ма\uFFA0рия' },
  ])('невидимый символ удаляется: $title', ({ raw }) => {
    expect(cleaned(raw)).toBe('Мария');
  });

  it.each([
    { title: 'перевод строки', raw: 'Мария\nИванова' },
    { title: 'табуляция', raw: 'Мария\tИванова' },
  ])(
    'пробельный управляющий становится пробелом, слова не склеиваются: $title',
    ({ raw }) => {
      expect(cleaned(raw)).toBe('Мария Иванова');
    },
  );

  it('пробелы схлопываются, края обрезаются', () => {
    expect(cleaned('  Мария    Иванова  ')).toBe('Мария Иванова');
  });

  it('пробелы вокруг удалённого невидимого символа схлопываются после удаления', () => {
    expect(cleaned('Мария \u200B Иванова')).toBe('Мария Иванова');
  });

  it('пунктуация, регистр и комбинируемые знаки остаются', () => {
    expect(cleaned("О'Нил-мл.")).toBe("О'Нил-мл.");
    expect(cleaned('ИВАН иван')).toBe('ИВАН иван');
    expect(cleaned('И\u0306ван')).toBe('И\u0306ван');
  });
});

describe('UserName — пригодные имена', () => {
  it.each(['Ли', 'Марина', 'Анна-Мария', "О'Нил", 'fxgpp', '1_c00l'])(
    '«%s» пригодно, выход — как есть',
    (raw) => {
      expect(cleaned(raw)).toBe(raw);
    },
  );
});

describe('UserName — непригодные имена', () => {
  it.each([
    { title: 'одна точка', raw: '.' },
    { title: 'пустая строка', raw: '' },
    { title: 'одни пробелы', raw: '   ' },
    { title: 'одна буква', raw: 'Л' },
    { title: 'буква и цифра', raw: 'А1' },
    { title: 'только невидимые', raw: '\u200B\u3164\u115F\u1160\uFFA0\u0007' },
    { title: 'буква и невидимый заполнитель', raw: 'Л\u3164' },
    { title: 'сто цифр', raw: '1'.repeat(100) },
  ])('$title — не пригодно', ({ raw }) => {
    expect(parse(raw).success).toBe(false);
  });
});

describe('UserName — ссылки и адреса в имени', () => {
  it.each([
    { title: '@ в середине', raw: 'Иван @ivan' },
    { title: '@ в начале', raw: '@ivan_u7' },
    { title: 'адрес со схемой', raw: 'Иван https://example.com' },
    { title: 't.me/ без схемы', raw: 'Иван t.me/ivan' },
    { title: 't.me/ в регистре верхнем', raw: 'Иван T.ME/ivan' },
    { title: 'telegram.me/ без схемы', raw: 'Иван telegram.me/ivan' },
    { title: 'telegram.me/ в регистре верхнем', raw: 'Иван TELEGRAM.ME/ivan' },
    {
      title: 'ссылка, склеенная невидимым символом',
      raw: 'Иван t.\u200Bme/ivan',
    },
  ])('$title — не пригодно', ({ raw }) => {
    expect(parse(raw).success).toBe(false);
  });

  it.each(['Иван И. Петров', 'St. John', 'Иван (младший)'])(
    'обычная пунктуация пригодна: «%s»',
    (raw) => {
      expect(cleaned(raw)).toBe(raw);
    },
  );
});

describe('UserName — границы', () => {
  it('60 знаков — пригодно, 61 — нет', () => {
    expect(cleaned('а'.repeat(60))).toBe('а'.repeat(60));
    expect(parse('а'.repeat(61)).success).toBe(false);
  });

  it('длина считается после чистки: 60 букв с невидимыми — пригодно', () => {
    expect(cleaned('а\u200B'.repeat(60))).toBe('а'.repeat(60));
  });

  it('длина считается в знаках (code points), а не в единицах UTF-16', () => {
    expect(cleaned('\u{1D400}'.repeat(60))).toBe('\u{1D400}'.repeat(60));
    expect(parse('\u{1D400}'.repeat(61)).success).toBe(false);
  });
});

describe('USER_NAME_DEFAULT', () => {
  it('имя по умолчанию само проходит схему', () => {
    expect(cleaned(USER_NAME_DEFAULT)).toBe(USER_NAME_DEFAULT);
  });
});
