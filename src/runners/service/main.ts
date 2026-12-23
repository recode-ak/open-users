#!/usr/bin/env bun
/**
 * Точка входа сервиса людей (D-50). `start`: окружение → замок каталога → люди
 * на месте → порт; `import` и `compare` — `PeopleCommands`. Остановка — по сигналу, начатые запросы дорабатывают.
 *
 *   APP_DATA_DIR=data APP_PORT=4520 bun src/runners/service/main.ts start
 */

import { ConsoleLogger } from 'dmg-core/app';
import { App } from '../assembly/app';
import { DataDirLock } from '../assembly/data-dir-lock';
import { EXIT_CONFIG } from '../cli/runner-cli';
import { PeopleCommands } from './people-commands';
import { ServiceEnv } from './service-env';
import { UsersServer } from './users-server';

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

const argv = process.argv.slice(2);
// Не вышло — причина настройки или данных: сообщение без стека.
try {
  if (argv[0] === 'start' && argv.length === 1) {
    await start();
  } else {
    const { dataDir } = new ServiceEnv(process.env).toAppEnv();
    const out = (line: string) => console.log(line);
    process.exitCode = await new PeopleCommands(dataDir, out).run(argv);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = EXIT_CONFIG;
}
