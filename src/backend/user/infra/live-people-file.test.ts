import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonFile } from 'dmg-core/app';
import { stored } from '../../../platform/domain/user/testing';
import { LivePeopleFile } from './live-people-file';

const ANNA = '00000000-0000-4000-8000-000000000001';
const BORIS = '00000000-0000-4000-8000-000000000002';

let dir: string;
let path: string;
let people: LivePeopleFile;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'people-'));
  path = join(dir, 'user.user.json');
  people = new LivePeopleFile(new JsonFile(path));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const anna = () => stored({ uuid: ANNA, telegramId: 100, name: 'Анна' });

describe('проверка перед запуском', () => {
  it('люди есть — их число', async () => {
    await Bun.write(path, JSON.stringify([anna()]));

    expect(await people.check()).toBe(1);
  });

  it.each([
    ['файла нет', undefined],
    ['людей нет', '[]'],
  ])('%s — отказ с подсказкой', async (_, text) => {
    if (text !== undefined) await Bun.write(path, text);

    await expect(people.check()).rejects.toThrow('людей нет: сначала приём');
  });

  it.each([
    ['пустой файл', 'не JSON', ''],
    ['оборван', 'не JSON', '[{"name":"Анна"'],
    ['не список', 'не список', '{"name":"Анна"}'],
    ['null', 'не список', 'null'],
    [
      'битая запись',
      '0.uuid',
      JSON.stringify([{ name: 'Анна', telegramId: 777 }]),
    ],
    [
      'один номер у двоих',
      'повтор uuid или номера',
      JSON.stringify([anna(), { ...anna(), uuid: BORIS }]),
    ],
  ])('%s — отказ без имён и номеров', async (_, what, text) => {
    await Bun.write(path, text);

    const error: Error = await people.check().then(
      () => new Error('проверка прошла'),
      (reason) => reason,
    );
    expect(error.message).toContain(`испорчен: ${what}`);
    expect(error.message).toContain(path);
    // Починили — всё равно до перезапуска.
    await Bun.write(path, JSON.stringify([anna()]));
    await expect(people.read()).rejects.toThrow('до перезапуска');
    expect(error.message).not.toMatch(/Анна|777|: 100/);
  });
});

it('работает как файл: пишет и читает сколько угодно раз', async () => {
  await Bun.write(path, JSON.stringify([anna()]));
  await people.read();
  await people.write([{ ...anna(), name: 'Аня' }]);

  for (const _ of [1, 2]) {
    expect(await people.read()).toMatchObject([{ name: 'Аня' }]);
  }
});

describe('потеря на ходу', () => {
  it('файл пропал и вернулся — отказ до перезапуска, новый не заводится', async () => {
    await Bun.write(path, JSON.stringify([anna()]));
    expect(await people.read()).toHaveLength(1);
    rmSync(path);

    await expect(people.read()).rejects.toThrow('людей нет');
    await expect(people.write([anna()])).rejects.toThrow('до перезапуска');
    expect(await Bun.file(path).exists()).toBe(false);
    await Bun.write(path, JSON.stringify([anna()]));
    await expect(people.read()).rejects.toThrow('до перезапуска');
  });

  it('подменили старым, пока никто не читал: людей меньше — отказ', async () => {
    const boris = stored({ uuid: BORIS, telegramId: 200 });
    await Bun.write(path, JSON.stringify([anna()]));
    await people.read();
    await people.write([anna(), boris]);
    await Bun.write(path, JSON.stringify([anna()]));

    await expect(people.read()).rejects.toThrow('людей стало меньше (1 из 2)');
    await expect(people.write([])).rejects.toThrow('до перезапуска');
  });

  it('чтение, которое обогнала запись нового человека, — не потеря', async () => {
    const old = [anna()];
    const slow = new JsonFile(path);
    const started = Promise.withResolvers<void>();
    const go = Promise.withResolvers<void>();
    slow.read = async () => {
      started.resolve();
      await go.promise;
      return old;
    };
    const live = new LivePeopleFile(slow);
    const reading = live.read();
    await started.promise;
    await live.write([anna(), stored({ uuid: BORIS, telegramId: 200 })]);
    go.resolve();

    expect(await reading).toEqual(old);
  });

  it('файл испортился и починен — тоже до перезапуска', async () => {
    await Bun.write(path, '[{');
    await expect(people.read()).rejects.toThrow('не JSON');
    await Bun.write(path, JSON.stringify([anna()]));

    await expect(people.read()).rejects.toThrow('до перезапуска');
    await expect(people.write([])).rejects.toThrow('до перезапуска');
    expect(await Bun.file(path).json()).toHaveLength(1);
  });
});
