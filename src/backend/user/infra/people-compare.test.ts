import { expect, it } from 'bun:test';
import { stored, T0, T1 } from '../../../platform/domain/user/testing';
import { comparePeople } from './people-compare';

const id = (n: number) => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const person = (n: number, more = {}) =>
  stored({ uuid: id(n), telegramId: n, name: `Человек ${n}`, ...more });
/** Запись копии приложения: вид человека без служебных полей. */
const copied = (n: number, at: number, more = {}) => {
  const { updatedAt: _u, version: _v, ...user } = person(n, more);
  return { user, at };
};

it('копия приложения: потерянные, другие поля с датами; чужие — только числом', () => {
  const service = [person(1), person(2, { updatedAt: T1 }), person(5)];
  const copy = [
    copied(1, T0),
    copied(2, T0, { name: 'Борис', timeZone: 'Asia/Almaty' }),
    copied(3, 0),
  ];

  expect(comparePeople(service, copy)).toEqual({
    source: 'copy',
    people: 3,
    missing: [id(3)],
    onlyInService: [id(5)],
    differs: [
      { uuid: id(2), fields: ['name', 'timeZone'], seenAt: T0, updatedAt: T1 },
    ],
    clashes: [],
    renamed: [],
    broken: [],
  });
});

it('дата копии неизвестна — её нет', () => {
  const { differs } = comparePeople(
    [person(1)],
    [copied(1, 0, { nick: 'odin' })],
  );

  expect(differs).toEqual([
    { uuid: id(1), fields: ['nick'], seenAt: undefined, updatedAt: T0 },
  ]);
});

it('файл школы: роли не мешают; день правки — из записи', () => {
  const school = [
    { ...person(1), roles: ['GUEST'], directChannel: 'open' },
    { ...person(2, { name: 'Борис', updatedAt: T1 }), roles: ['ADMIN'] },
  ];

  expect(comparePeople([person(1), person(2), person(3)], school)).toEqual({
    source: 'people',
    people: 2,
    missing: [],
    onlyInService: [id(3)],
    differs: [{ uuid: id(2), fields: ['name'], seenAt: T1, updatedAt: T0 }],
    clashes: [],
    renamed: [],
    broken: [],
  });
});

it('один номер при разных uuid — отдельно, а не потерянный', () => {
  const res = comparePeople([person(9, { telegramId: 1 })], [copied(1, T0)]);

  expect(res).toMatchObject({
    missing: [],
    onlyInService: [],
    clashes: [{ inFile: id(1), inService: id(9) }],
  });
});

it('имя, приведённое при приёме, — не расхождение, а правка после него — да', () => {
  const school = [
    person(1, { name: 'Анна\nИванова' }),
    person(2, { name: '@boris' }),
    person(3, { name: '@vera' }),
  ];
  const service = [
    person(1, { name: 'Анна Иванова' }),
    person(2, { name: 'Без имени', nameSource: 'default' }),
    person(3, { name: 'Вера', nameSource: 'given' }),
  ];

  expect(comparePeople(service, school)).toMatchObject({
    renamed: [id(1), id(2)],
    differs: [{ uuid: id(3) }],
  });
});

it('пустой файл — исключение: сверять не с чем', () => {
  expect(() => comparePeople([person(1)], [])).toThrow('сверять не с чем');
});

it('файл не похож ни на копию, ни на людей — исключение без значений', () => {
  expect(() => comparePeople([person(1)], [{ имя: 'Анна' }])).toThrow(
    'не копия и не файл людей',
  );
});

it('битая запись названа местом, остальные сверены', () => {
  const { telegramId: _, ...noNumber } = person(2);
  const found = comparePeople(
    [person(1), person(2), person(3)],
    [person(1), noNumber, 7],
  );

  expect(found).toMatchObject({
    source: 'people',
    people: 1,
    broken: [`запись 2 (${id(2)})`, 'запись 3 (—)'],
    onlyInService: [id(3)],
    missing: [],
  });
});
