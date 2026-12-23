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
    ['пустой файл', ''],
    ['оборван', '[{"name":"Анна"'],
    ['не список', '{"name":"Анна"}'],
    ['битая запись', JSON.stringify([{ name: 'Анна', telegramId: 777 }])],
    [
      'один номер у двоих',
      JSON.stringify([anna(), { ...anna(), uuid: BORIS }]),
    ],
  ])('%s — отказ без имён и номеров', async (_, text) => {
    await Bun.write(path, text);

    const error: Error = await people.check().then(
      () => new Error('проверка прошла'),
      (reason) => reason,
    );
    expect(error.message).toContain('файл людей испорчен');
    expect(error.message).not.toMatch(/Анна|777|100/);
  });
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

  it('файл испортился и починен — тоже до перезапуска', async () => {
    await Bun.write(path, '[{');
    await expect(people.read()).rejects.toThrow('не JSON');
    await Bun.write(path, JSON.stringify([anna()]));

    await expect(people.read()).rejects.toThrow('до перезапуска');
    await expect(people.write([])).rejects.toThrow('до перезапуска');
    expect(await Bun.file(path).json()).toHaveLength(1);
  });
});
