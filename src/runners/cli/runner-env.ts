import type { AppMode } from 'dmg-core/app';
import type { AppEnv } from '../assembly/app.types';
import type { EnvVars } from './runner-env.types';

const MODES: readonly AppMode[] = ['test', 'development', 'production'];

/**
 * Окружение раннера → `AppEnv` (ARC-09: окружение процесса читает только
 * точка входа и передаёт сюда словарём). Переменные: `APP_MODE` (по
 * умолчанию `development`), `APP_DATA_DIR` (обязателен). Неверный режим
 * или нет каталога — исключение (ошибка конфигурации, ERR-01).
 */
export class RunnerEnv {
  constructor(private readonly vars: EnvVars) {}

  toAppEnv(): AppEnv {
    return {
      mode: RunnerEnv.mode(this.vars.APP_MODE),
      dataDir: RunnerEnv.dataDir(this.vars.APP_DATA_DIR),
    };
  }

  private static dataDir(raw: string | undefined): string {
    if (raw === undefined || raw === '') {
      throw new Error('APP_DATA_DIR: не задан каталог данных');
    }
    return raw;
  }

  private static mode(raw: string | undefined): AppMode {
    if (raw === undefined || raw === '') return 'development';
    const mode = MODES.find((m) => m === raw);
    if (mode === undefined) {
      throw new Error(`APP_MODE: «${raw}» — ожидается ${MODES.join(' | ')}`);
    }
    return mode;
  }
}
