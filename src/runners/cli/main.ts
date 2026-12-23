#!/usr/bin/env bun
/**
 * Точка входа раннера (D-50): окружение → `App`, реакции, одна команда CLI,
 * код выхода; `process` — только здесь (ARC-09).
 *
 *   APP_DATA_DIR=data bun src/runners/cli/main.ts whoami --user <uuid>
 */

import { App } from '../assembly/app';
import type { AppEnv } from '../assembly/app.types';
import { DataDirLock } from '../assembly/data-dir-lock';
import { EXIT_CONFIG, RunnerCli } from './runner-cli';
import { RunnerEnv } from './runner-env';

// Ошибка окружения — ошибка конфигурации запуска: сообщение без стека и
// EXIT_CONFIG. Прочие исключения не ловятся — это сбой, нужен стек.
let env: AppEnv | undefined;
let lock: DataDirLock | undefined;
try {
  env = new RunnerEnv(process.env).toAppEnv();
  // Сервис работает на этом каталоге — второй писатель терял бы людей.
  if (process.argv[2] === 'call') lock = DataDirLock.take(env.dataDir);
} catch (error) {
  env = undefined;
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_CONFIG;
}

if (env !== undefined) {
  const app = new App(env);
  const stop = app.start();
  try {
    process.exitCode = await new RunnerCli(app).run(process.argv.slice(2), {
      out: (line) => console.log(line),
      err: (line) => console.error(line),
    });
  } finally {
    stop();
    lock?.release();
  }
}
