import type { AppEnv } from '../assembly/app.types';
import { RunnerEnv } from '../cli/runner-env';
import type { EnvVars } from '../cli/runner-env.types';

/**
 * Окружение сервиса: `APP_DATA_DIR`, `APP_PORT`, `APP_MODE`. Режим не задан —
 * `production`: забытая настройка даёт отказ запуска, а не пустой справочник.
 */
export class ServiceEnv {
  constructor(private readonly vars: EnvVars) {}

  toAppEnv(): AppEnv {
    const mode = this.vars.APP_MODE || 'production';
    return new RunnerEnv({ ...this.vars, APP_MODE: mode }).toAppEnv();
  }

  /** 0 — любой свободный: для проб. */
  port(): number {
    const raw = this.vars.APP_PORT ?? '';
    const port = Number(raw);
    if (!/^\d+$/.test(raw) || port > 65_535) {
      throw new Error(`APP_PORT: «${raw}» — ожидается номер порта`);
    }
    return port;
  }
}
