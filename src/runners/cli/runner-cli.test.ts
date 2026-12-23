import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryLogger } from 'dmg-core/testing';
import { App } from '../assembly/app';
import { RunnerCli, USAGE } from './runner-cli';
import type { CliIo } from './runner-cli.types';

// CLI-раннер: argv → резолвер Caller → вывод; коды выхода. Вывод — в буфер
// io, данные — во временном каталоге.

const USER = '5e3d1c2b-7a6f-4e8d-b9c0-a1f2e3d4c5b6';
const PRINCIPAL = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'runner-cli-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Буфер вывода: строки stdout и stderr. */
class BufferIo implements CliIo {
  readonly stdout: string[] = [];
  readonly stderr: string[] = [];
  out(line: string): void {
    this.stdout.push(line);
  }
  err(line: string): void {
    this.stderr.push(line);
  }
}

async function run(...argv: string[]) {
  const io = new BufferIo();
  const app = new App(
    { mode: 'test', dataDir: dir },
    { logger: new MemoryLogger() },
  );
  const code = await new RunnerCli(app).run(argv, io);
  return { code, io };
}

describe('RunnerCli: whoami', () => {
  it('без --user — гость, код 0', async () => {
    const res = await run('whoami');

    expect(res.code).toBe(0);
    expect(res.io.stdout).toEqual(['{"kind":"guest"}']);
  });

  it('--user — пользователь (резолвер без модуля пользователей), код 0', async () => {
    const res = await run('whoami', '--user', USER);

    expect(res.code).toBe(0);
    expect(res.io.stdout).toEqual(['{"kind":"user"}']);
  });

  it('--user без значения — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual(['whoami: нет значения у --user', USAGE]);
  });

  it('--user не uuid — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user', 'admin');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual(['--user: не uuid — admin', USAGE]);
  });
});

describe('RunnerCli: делегирование', () => {
  it('заявка при заглушке резолвера — DELEGATION_DENIED disabled в stdout, код 2', async () => {
    const res = await run(
      'whoami',
      '--user',
      USER,
      '--on-behalf',
      PRINCIPAL,
      '--delegation',
      'del-1',
    );

    expect(res.code).toBe(2);
    expect(res.io.stderr).toEqual([]);
    expect(JSON.parse(res.io.stdout.join(''))).toMatchObject({
      ok: false,
      error: { code: 'DELEGATION_DENIED', payload: { reason: 'disabled' } },
    });
  });

  it('одна из двух опций — ошибка ввода, код 1', async () => {
    const res = await run('whoami', '--user', USER, '--on-behalf', PRINCIPAL);

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual([
      '--on-behalf и --delegation задаются вместе',
      USAGE,
    ]);
  });
});

describe('RunnerCli: call', () => {
  it('модуль не подключён — Result OPERATION_NOT_FOUND в stdout, код 2', async () => {
    const res = await run(
      'call',
      'missing.create',
      '--input',
      '{"title":"Хлеб"}',
      '--user',
      USER,
    );

    expect(res.code).toBe(2);
    expect(res.io.stderr).toEqual([]);
    expect(JSON.parse(res.io.stdout.join(''))).toMatchObject({
      ok: false,
      error: {
        code: 'OPERATION_NOT_FOUND',
        payload: { module: 'missing', uc: 'create' },
      },
    });
  });

  it('без адреса — ошибка ввода, код 1', async () => {
    const res = await run('call');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual([
      'call: нужен адрес <module>.<operation>',
      USAGE,
    ]);
  });

  it('адрес без операции — ошибка ввода, код 1', async () => {
    const res = await run('call', 'todo');

    expect(res.code).toBe(1);
    expect(res.io.stderr).toEqual([
      'call: адрес «todo» — ожидается <module>.<operation>',
      USAGE,
    ]);
  });

  it('--input не JSON — ошибка ввода, код 1', async () => {
    const res = await run('call', 'todo.createTask', '--input', '{title}');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr[0]).toStartWith('call: --input — не JSON');
  });

  it('неизвестная или повторная опция — ошибка ввода, код 1', async () => {
    const unknown = await run('call', 'todo.createTask', '--title', 'Хлеб');
    const twice = await run('call', 'a.b', '--user', USER, '--user', USER);

    expect(unknown.code).toBe(1);
    expect(unknown.io.stderr).toEqual([
      'call: неизвестная опция --title',
      USAGE,
    ]);
    expect(twice.io.stderr).toEqual(['call: --user указан дважды', USAGE]);
  });
});

describe('RunnerCli', () => {
  it('без команды — справка в stdout, код 0', async () => {
    const res = await run();

    expect(res.code).toBe(0);
    expect(res.io.stdout).toEqual([USAGE]);
    expect(res.io.stderr).toEqual([]);
  });

  it('--help — справка, код 0', async () => {
    expect((await run('--help')).code).toBe(0);
  });

  it('неизвестная команда — stderr, код 1', async () => {
    const res = await run('drop-all');

    expect(res.code).toBe(1);
    expect(res.io.stdout).toEqual([]);
    expect(res.io.stderr).toEqual(['неизвестная команда: drop-all', USAGE]);
  });
});
