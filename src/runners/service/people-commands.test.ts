import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stored, T0, T1 } from '../../platform/domain/user/testing';
import { DataDirLock } from '../assembly/data-dir-lock';
import { EXIT_OK, EXIT_REJECTED, EXIT_USAGE } from '../cli/runner-cli';
import { PeopleCommands } from './people-commands';

const id = (n: number) => `00000000-0000-4000-8000-${`${n}`.padStart(12, '0')}`;
const pupil = (n: number, more = {}) => ({
  ...stored({ uuid: id(n), telegramId: 5000 + n, name: `Анна ${n}` }),
  roles: ['GUEST'],
  ...more,
});

let dir: string;
let data: string;
let source: string;
let out: string[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'commands-'));
  data = join(dir, 'data');
  source = join(dir, 'users.json');
  mkdirSync(data);
  out = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (...argv: string[]) =>
  new PeopleCommands(data, (line) => out.push(line)).run(argv);
const give = (path: string, value: unknown) =>
  Bun.write(path, JSON.stringify(value));
const people = () => join(data, 'user.user.json');

describe('import', () => {
  it('без --write — итог, и ничего не записано', async () => {
    await give(source, [pupil(1), pupil(2, { createdAt: T1, updatedAt: T1 })]);
    const before = await Bun.file(source).text();

    expect(await run('import', source)).toBe(EXIT_OK);
    expect(out).toEqual([
      'Людей: 2',
      'С ником: 0, с поясом: 0, «Без имени»: 0',
      'Регистрация: 2026-06-01 — 2026-06-02',
      'Отброшено: roles — у 2',
      'Ничего не записано. Записать — то же с --write',
    ]);
    expect(readdirSync(dir)).toEqual(['data', 'users.json']);
    expect(readdirSync(data)).toEqual([]);
    expect(await Bun.file(source).text()).toBe(before);
  });

  it('--write и --skip: записаны все, кроме названных; источник цел', async () => {
    await give(source, [pupil(1), pupil(2), pupil(3)]);
    const before = await Bun.file(source).text();

    const code = await run(
      'import',
      source,
      '--skip',
      id(1),
      '--skip',
      id(3),
      '--write',
    );

    expect(code).toBe(EXIT_OK);
    expect(out).toContain(`Пропущены: ${id(1)}, ${id(3)}`);
    expect(out.at(-1)).toBe('Записано и сверено: 1');
    expect(await Bun.file(people()).json()).toEqual([
      stored({ uuid: id(2), telegramId: 5002, name: 'Анна 2' }),
    ]);
    expect(await Bun.file(source).text()).toBe(before);
  });

  it('имена, которые изменятся, — по uuid, самих имён нет', async () => {
    await give(source, [
      pupil(1, { name: 'Анна\nИванова' }),
      pupil(2, { name: '@anna' }),
    ]);
    await run('import', source);

    expect(out).toContain(`Имя очищено: ${id(1)}`);
    expect(out).toContain(`Имя непригодно, станет «Без имени»: ${id(2)}`);
    expect(out.join()).not.toMatch(/Анна|@anna/);
  });

  it('предпросмотр отказывает там же, где откажет запись', async () => {
    await give(source, [pupil(1)]);
    mkdirSync(join(data, 'oplog'), { recursive: true });

    expect(await run('import', source)).toBe(EXIT_REJECTED);
    expect(out).toContain('Людей: 1');
    expect(out.at(-1)).toContain('возьми чистый каталог');
  });

  it('каталога данных нет — предпросмотр отказывает, как и запись', async () => {
    await give(source, [pupil(1)]);
    rmSync(data, { recursive: true });

    expect(await run('import', source)).toBe(EXIT_REJECTED);
    expect(out.at(-1)).toBe(`Каталога данных нет: ${data}`);
  });

  it('пары — отказ, не записано даже с --write', async () => {
    await give(source, [pupil(1), pupil(2, { telegramId: 5001 })]);

    expect(await run('import', source, '--write')).toBe(EXIT_REJECTED);
    expect(out).toEqual([
      'Принять нельзя:',
      `- один номер Telegram: ${id(1)}, ${id(2)}`,
    ]);
    expect(await Bun.file(people()).exists()).toBe(false);
  });

  it('каталог занят сервисом — отказ', async () => {
    await give(source, [pupil(1)]);
    const lock = DataDirLock.take(data);
    try {
      expect(await run('import', source, '--write')).toBe(EXIT_REJECTED);
    } finally {
      lock.release();
    }
    expect(out.at(-1)).toContain('занят другим процессом');
  });

  it('второй приём — отказ', async () => {
    await give(source, [pupil(1)]);
    await run('import', source, '--write');

    expect(await run('import', source, '--write')).toBe(EXIT_REJECTED);
    expect(out.at(-1)).toBe('в сервисе уже есть люди: 1');
  });
});

describe('compare', () => {
  beforeEach(async () => {
    await give(people(), [
      stored({ uuid: id(1), telegramId: 5001, name: 'Аня', updatedAt: T1 }),
      stored({ uuid: id(4), telegramId: 5004 }),
      stored({ uuid: id(9), telegramId: 5002 }),
    ]);
  });

  it('файл школы: потерянные, новые, изменённые, заведённые заново', async () => {
    await give(source, [pupil(1), pupil(2), pupil(3)]);

    expect(await run('compare', source)).toBe(EXIT_REJECTED);
    expect(out).toEqual([
      `${source}: файл людей, 3`,
      `Нет в сервисе: ${id(3)}`,
      `Только в сервисе: ${id(4)}`,
      `Другие поля у ${id(1)}: name; файл — 2026-06-01T10:00:00.000Z, правка в сервисе — 2026-06-02T00:00:00.000Z`,
      `Один номер, разные uuid: в файле ${id(2)}, в сервисе ${id(9)}`,
    ]);
  });

  it('битая запись файла — расхождение, а не отказ сверять', async () => {
    await give(people(), [stored({ uuid: id(1), telegramId: 5001 })]);
    await give(source, [
      stored({ uuid: id(1), telegramId: 5001 }),
      { uuid: id(9), name: 'Бот' },
    ]);

    expect(await run('compare', source)).toBe(EXIT_REJECTED);
    expect(out.slice(1)).toEqual([
      `Не разобрать: запись 2 (${id(9)}), нет в сервисе`,
    ]);
  });

  it('приведённые имена названы, но это не расхождение', async () => {
    await give(people(), [
      stored({ uuid: id(1), telegramId: 5001, name: 'Анна Иванова' }),
    ]);
    await give(source, [pupil(1, { name: 'Анна\nИванова' })]);

    expect(await run('compare', source)).toBe(EXIT_OK);
    expect(out.slice(1)).toEqual([
      `Имя приведено при приёме: ${id(1)}`,
      'Расхождений нет',
    ]);
  });

  it('копия: только в сервисе — числом, это не расхождение', async () => {
    const {
      updatedAt: _u,
      version: _v,
      ...user
    } = stored({
      uuid: id(4),
      telegramId: 5004,
    });
    await give(source, [{ user, at: T0 }]);

    expect(await run('compare', source)).toBe(EXIT_OK);
    expect(out).toEqual([
      `${source}: копия приложения, 1`,
      'Приложение не спрашивало: 2',
      'Расхождений нет',
    ]);
  });
});

it.each([
  [['import']],
  [['import', 'a', 'b']],
  [['import', 'a', '--wirte']],
  [['compare']],
  [['drop']],
])('неверный вызов %p — справка', async (argv) => {
  expect(await run(...argv)).toBe(EXIT_USAGE);
  expect(out.at(-1)).toContain('Использование:');
});

it('файла нет или он не JSON — отказ без содержимого', async () => {
  expect(await run('import', source)).toBe(EXIT_REJECTED);
  expect(out).toEqual([`файл не найден: ${source}`]);
  await Bun.write(source, '[{"name":"Анна"');
  expect(await run('import', source)).toBe(EXIT_REJECTED);
  expect(out.at(-1)).toBe(`не JSON: ${source}`);
});
