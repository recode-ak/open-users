import { afterEach, beforeEach, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stored } from '../../platform/domain/user/testing';
import { EXIT_CONFIG } from '../cli/runner-cli';

// Сервис настоящим процессом: окружение, запуск, замок каталога, сигнал.
// Под нагрузкой 5 с по умолчанию мало.

const MAIN = join(import.meta.dir, 'main.ts');
const CLI = join(import.meta.dir, '../cli/main.ts');
const LIMIT = 30_000;

let dir: string;
const running: Bun.Subprocess[] = [];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'service-'));
});
afterEach(async () => {
  for (const proc of running.splice(0)) {
    proc.kill('SIGKILL');
    await proc.exited;
  }
  rmSync(dir, { recursive: true, force: true });
});

const seed = () =>
  Bun.write(join(dir, 'user.user.json'), JSON.stringify([stored()]));

function spawn(main: string, args: string[], vars: Record<string, string>) {
  const { APP_MODE: _, ...env } = process.env;
  const proc = Bun.spawn(['bun', main, ...args], {
    env: { ...env, APP_DATA_DIR: dir, APP_PORT: '0', ...vars },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  running.push(proc);
  return proc;
}

/** Процесс, который должен завершиться сам. */
async function finish(
  main: string,
  args: string[],
  vars: Record<string, string> = {},
) {
  const proc = spawn(main, args, vars);
  const stderr = await new Response(proc.stderr).text();
  return { code: await proc.exited, stderr };
}

/** Запущенный сервис: ждём строку с адресом. */
async function start(vars: Record<string, string> = {}) {
  const proc = spawn(MAIN, ['start'], vars);
  const { value } = await proc.stdout.getReader().read();
  const line = new TextDecoder().decode(value);
  return { proc, line, url: /http:\S+\d/.exec(line)?.[0] ?? '' };
}

it(
  'запуск: адрес и число людей; сигнал — выход с кодом 0',
  async () => {
    await seed();
    const { proc, line, url } = await start();

    expect(line).toContain('людей — 1');
    expect((await fetch(`${url}/health`)).status).toBe(200);
    proc.kill('SIGTERM');
    expect(await proc.exited).toBe(0);
  },
  LIMIT,
);

it(
  'режим не задан и людей нет — отказ запуска с подсказкой',
  async () => {
    const res = await finish(MAIN, ['start']);

    expect(res.code).toBe(EXIT_CONFIG);
    expect(res.stderr).toContain('людей нет: сначала приём');
    expect(res.stderr).not.toContain(' at ');
  },
  LIMIT,
);

it(
  'разработка запускается и без людей — если режим назван',
  async () => {
    const { line } = await start({ APP_MODE: 'development' });

    expect(line).toContain('режим development');
  },
  LIMIT,
);

it.each([
  ['не задан', ''],
  ['не число', 'x'],
  ['больше предела', '70000'],
])(
  'порт %s — отказ настройки',
  async (_, port) => {
    await seed();
    const res = await finish(MAIN, ['start'], { APP_PORT: port });

    expect(res.code).toBe(EXIT_CONFIG);
    expect(res.stderr).toContain('APP_PORT');
  },
  LIMIT,
);

it(
  'сервис работает: второй на другом порту и call отказывают; упал — каталог свободен',
  async () => {
    await seed();
    const { proc } = await start();

    const call = ['call', 'user.getUsersByIds', '--input', '{"userIds":[]}'];
    for (const [main, args] of [
      [MAIN, ['start']],
      [CLI, call],
    ] as const) {
      const res = await finish(main, [...args]);
      expect(res.code).toBe(EXIT_CONFIG);
      expect(res.stderr).toContain('занят другим процессом');
    }
    proc.kill('SIGKILL');
    await proc.exited;
    expect((await finish(CLI, call)).code).toBe(0);
  },
  LIMIT,
);
