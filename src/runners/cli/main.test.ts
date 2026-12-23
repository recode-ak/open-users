import { afterEach, beforeEach, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataDirLock } from '../assembly/data-dir-lock';
import { EXIT_CONFIG } from './runner-cli';

// Точка входа целиком: окружение процесса → приложение → код выхода.
// Каждый тест запускает процесс: под нагрузкой 5 с по умолчанию мало.

const MAIN = join(import.meta.dir, 'main.ts');

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'main-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(vars: Record<string, string>, args: readonly string[]) {
  const proc = Bun.spawnSync(['bun', MAIN, ...args], {
    env: { ...process.env, ...vars },
  });
  return {
    code: proc.exitCode,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

it('--help — справка, код 0', () => {
  const res = run({ APP_DATA_DIR: dir }, ['--help']);

  expect(res.code).toBe(0);
  expect(res.stdout).toContain('Использование:');
}, 30_000);

it('whoami — вызывающий из резолвера приложения, код 0', () => {
  const res = run({ APP_DATA_DIR: dir }, ['whoami']);

  expect(res.code).toBe(0);
  expect(JSON.parse(res.stdout)).toEqual({ kind: 'guest' });
}, 30_000);

it('справка и whoami каталог не занимают', () => {
  const lock = DataDirLock.take(dir);
  try {
    expect(run({ APP_DATA_DIR: dir }, ['whoami']).code).toBe(0);
    expect(run({ APP_DATA_DIR: dir }, ['call', 'a.b']).code).toBe(EXIT_CONFIG);
  } finally {
    lock.release();
  }
}, 30_000);

it('call — Result JSON в stdout; модуль не подключён — код 2', () => {
  const res = run({ APP_DATA_DIR: dir }, ['call', 'missing.create']);

  expect(res.code).toBe(2);
  expect(JSON.parse(res.stdout)).toMatchObject({
    ok: false,
    error: { code: 'OPERATION_NOT_FOUND' },
  });
}, 30_000);

it('неизвестная команда — код 1 у процесса', () => {
  expect(run({ APP_DATA_DIR: dir }, ['drop-all'])).toMatchObject({
    code: 1,
    stdout: '',
  });
}, 30_000);

it('ошибка окружения — код EXIT_CONFIG, сообщение без стека в stderr', () => {
  const res = run({ APP_DATA_DIR: '' }, ['--help']);

  expect(res.code).toBe(EXIT_CONFIG);
  expect(res.stdout).toBe('');
  expect(res.stderr.trim()).toBe('APP_DATA_DIR: не задан каталог данных');
}, 30_000);
