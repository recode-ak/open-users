import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PeopleIntake } from './people-intake';

// Люди вымышленные, записи — в виде школы v0.31.0.
const id = (n: number) => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const DAY = Date.UTC(2025, 2, 4);
const LATER = Date.UTC(2026, 10, 20);

const anna = {
  uuid: id(1),
  name: 'Анна Иванова',
  telegramId: 1001,
  nick: 'anna',
  timeZone: 'Asia/Almaty',
  nameSource: 'given',
  roles: ['GUEST', 'SUBSCRIBER'],
  directChannel: 'open',
  createdAt: DAY,
  updatedAt: LATER,
  version: 4,
};
/** Запись до `updatedAt`, `version` и источника имени. */
const boris = {
  uuid: id(2),
  name: '@boris',
  telegramId: 1002,
  roles: ['GUEST'],
  createdAt: LATER,
};
const nameless = {
  uuid: id(3),
  name: 'Без имени',
  telegramId: 1003,
  nameSource: 'default',
  roles: ['GUEST'],
  createdAt: DAY,
};

let dir: string;
let target: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'intake-'));
  target = join(dir, 'user.user.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const problems = (raw: unknown, skip: string[] = []) => {
  const res = PeopleIntake.of(raw, skip);
  if (res.ok) throw new Error('приём согласился');
  return res.error;
};
const intake = (raw: unknown, skip: string[] = []) => {
  const res = PeopleIntake.of(raw, skip);
  if (!res.ok) throw new Error(res.error.join('; '));
  return res.value;
};

describe('предпросмотр', () => {
  it('итог: числа, дни, отброшенное; непригодное имя названо', () => {
    expect(intake([anna, boris, nameless]).summary).toEqual({
      people: 3,
      withNick: 1,
      withTimeZone: 1,
      nameless: 2,
      cleaned: [],
      unfit: [id(2)],
      firstDay: DAY,
      lastDay: LATER,
      dropped: { roles: 3, directChannel: 1 },
      skipped: [],
    });
  });

  it('пропущенный назван, и его запись не разбирается', () => {
    const { summary } = intake([anna, { uuid: id(9), name: '' }], [id(9)]);

    expect([summary.people, summary.skipped]).toEqual([1, [id(9)]]);
  });
});

describe('имена — тем же правилом, что в операциях', () => {
  it('невидимое и переводы строк чистятся, источник имени прежний', async () => {
    const messy = { ...anna, name: 'Анна\nИванова\u200b' };
    const taken = intake([messy, boris]);
    await taken.save(target);

    expect(taken.summary.cleaned).toEqual([id(1)]);
    expect((await Bun.file(target).json())[0]).toMatchObject({
      name: 'Анна Иванова',
      nameSource: 'given',
    });
  });

  it('непригодное и после чистки — «Без имени», как при регистрации', async () => {
    await intake([{ ...anna, name: 't.me/anna' }]).save(target);

    expect((await Bun.file(target).json())[0]).toMatchObject({
      name: 'Без имени',
      nameSource: 'default',
    });
  });
});

describe('отказ', () => {
  it('пары с одним номером или uuid — все сразу, без номеров и имён', () => {
    const found = problems([
      anna,
      { ...boris, telegramId: 1001 },
      nameless,
      { ...anna, uuid: id(4), telegramId: 1003 },
      { ...boris, telegramId: 1005 },
    ]);

    expect(found).toEqual([
      `один uuid у нескольких записей: ${id(2)}`,
      `один номер Telegram: ${id(1)}, ${id(2)}`,
      `один номер Telegram: ${id(3)}, ${id(4)}`,
    ]);
  });

  it('битые записи — все сразу, местом и uuid', () => {
    const found = problems([
      { ...anna, telegramId: 0 },
      { ...boris, name: ' ', createdAt: 'вчера' },
      'Анна',
    ]);

    expect(found).toEqual([
      `запись 1 (${id(1)}): telegramId`,
      `запись 2 (${id(2)}): createdAt, updatedAt, name`,
      'запись 3: не запись о человеке',
    ]);
  });

  it.each([
    ['не список', { anna }],
    ['пустой список', []],
    ['все пропущены', [anna]],
  ])('%s — принимать некого', (_, raw) => {
    expect(
      problems(raw, Array.isArray(raw) && raw.length ? [id(1)] : []),
    ).toEqual(['в файле нет списка людей']);
  });

  it('под пропуск попали двое — отказ: по uuid их не разделить', () => {
    expect(
      problems([anna, boris, { ...boris, telegramId: 5 }], [id(2)]),
    ).toEqual([`пропустить нельзя, uuid ${id(2)} у записей 2, 3`]);
  });

  it('день регистрации вне календаря — место, а не сбой', () => {
    expect(problems([{ ...anna, createdAt: 9e15 }])).toEqual([
      `запись 1 (${id(1)}): createdAt`,
    ]);
  });

  it('пропустить просят того, кого в файле нет', () => {
    expect(problems([anna], [id(7)])).toEqual([
      `пропустить некого, такого uuid нет: ${id(7)}`,
    ]);
  });
});

describe('запись', () => {
  it('сохраняет всё о человеке, лишнее отбрасывает, посторонних файлов не оставляет', async () => {
    await intake([anna, boris]).save(target);

    const { roles: _r, directChannel: _d, ...kept } = anna;
    const { roles: _, ...old } = boris;
    expect(await Bun.file(target).json()).toEqual([
      kept,
      {
        ...old,
        name: 'Без имени',
        nameSource: 'default',
        updatedAt: LATER,
        version: 0,
      },
    ]);
    expect(readdirSync(dir)).toEqual(['user.user.json']);
  });

  it('остатки убитого приёма убирает', async () => {
    await Bun.write(`${target}.import.123.abc.tmp`, '[');
    await Bun.write(`${target}.import`, '[]');
    await Bun.write(join(dir, 'users.json'), '[]');
    await intake([anna]).save(target);

    expect(readdirSync(dir).sort()).toEqual(['user.user.json', 'users.json']);
  });

  it('пустой список на месте файла людей — можно', async () => {
    await Bun.write(target, '[]');
    await intake([anna]).save(target);

    expect(await Bun.file(target).json()).toHaveLength(1);
  });

  it.each([
    ['люди уже есть', JSON.stringify([{ uuid: id(8) }]), 'уже есть люди'],
    ['файл испорчен', '[{', 'не читается'],
    ['файл нулевой', '', 'не читается'],
    ['не список', '{}', 'не читается'],
  ])('%s — отказ, файл цел', async (_, text, reason) => {
    await Bun.write(target, text);

    await expect(intake([anna]).save(target)).rejects.toThrow(reason);
    expect(await Bun.file(target).text()).toBe(text);
  });

  it('сервис здесь уже работал — отказ: людей поднимают из снимка', async () => {
    mkdirSync(join(dir, 'oplog'));

    await expect(intake([anna]).save(target)).rejects.toThrow('из снимка');
    expect(await Bun.file(target).exists()).toBe(false);
  });
});
