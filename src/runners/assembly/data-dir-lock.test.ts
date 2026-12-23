import { afterEach, beforeEach, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataDirLock } from './data-dir-lock';

// С каталогом данных работает один процесс: замок записи `JsonFile` — внутри
// процесса, двое на одном файле молча теряют записи друг друга.

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lock-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const HOLDER = `
  const { DataDirLock } = await import(${JSON.stringify(join(import.meta.dir, 'data-dir-lock.ts'))});
  DataDirLock.take(process.argv[1]);
  console.log('занял');
  setInterval(() => Bun.gc(true), 5);
`;

it('каталог занят — отказ; отпустили — свободен', () => {
  const lock = DataDirLock.take(dir);

  expect(() => DataDirLock.take(dir)).toThrow('занят другим процессом');
  lock.release();
  DataDirLock.take(dir).release();
});

it('каталога нет — отказ: по опечатке людей приняли бы не туда', () => {
  expect(() => DataDirLock.take(join(dir, 'new'))).toThrow(
    `Каталога данных нет: ${join(dir, 'new')}`,
  );
  expect(existsSync(join(dir, 'new'))).toBe(false);
});

it('замок не взять по другой причине — она и путь в сообщении', () => {
  mkdirSync(join(dir, '.lock'));

  expect(() => DataDirLock.take(dir)).toThrow(/не занять \(.+\): \//);
});

it('чужой процесс держит каталог, пока жив: убит — свободен', async () => {
  const holder = Bun.spawn(['bun', '-e', HOLDER, dir], { stdout: 'pipe' });
  try {
    await holder.stdout.getReader().read();
    await Bun.sleep(100);
    expect(() => DataDirLock.take(dir)).toThrow('занят другим процессом');
  } finally {
    holder.kill('SIGKILL');
    await holder.exited;
  }
  DataDirLock.take(dir).release();
}, 30_000);
