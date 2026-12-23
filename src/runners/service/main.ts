#!/usr/bin/env bun
/**
 * Точка входа сервиса людей (D-50): окружение → замок каталога → люди на
 * месте → порт. Остановка — по сигналу, начатые запросы дорабатывают.
 *
 *   APP_DATA_DIR=data APP_PORT=4520 bun src/runners/service/main.ts start
 */

import { ConsoleLogger } from 'dmg-core/app';
import { App } from '../assembly/app';
import { DataDirLock } from '../assembly/data-dir-lock';
import { EXIT_CONFIG, EXIT_USAGE } from '../cli/runner-cli';
import { ServiceEnv } from './service-env';
import { UsersServer } from './users-server';

const USAGE =
  'Использование: APP_DATA_DIR=<каталог> APP_PORT=<порт> bun src/runners/service/main.ts start';

async function start(): Promise<void> {
  const vars = new ServiceEnv(process.env);
  const env = vars.toAppEnv();
  const port = vars.port();
  const lock = DataDirLock.take(env.dataDir);
  try {
    const logger = new ConsoleLogger();
    const app = new App(env, { logger });
    const people = await app.checkPeople();
    const unsubscribe = app.start();
    const server = UsersServer.start(app, port, logger);
    const stop = async () => {
      await server.stop();
      unsubscribe();
      lock.release();
      process.exit(0);
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    const state =
      people === undefined ? `режим ${env.mode}` : `людей — ${people}`;
    console.log(`open-users: ${server.url}, ${state}`);
  } catch (error) {
    lock.release();
    throw error;
  }
}

if (process.argv[2] === 'start' && process.argv.length === 3) {
  // Не запустился — причина настройки или данных: сообщение без стека.
  try {
    await start();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = EXIT_CONFIG;
  }
} else {
  console.error(USAGE);
  process.exitCode = EXIT_USAGE;
}
