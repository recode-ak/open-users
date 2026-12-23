import { describe, expect, it } from 'bun:test';
import { RunnerEnv } from './runner-env';
import type { EnvVars } from './runner-env.types';

// Разбор переменных окружения раннера в AppEnv (ARC-09: читает только
// точка входа, класс получает их словарём).

const DIR = '/tmp/app';

const parse = (vars: EnvVars) => new RunnerEnv(vars).toAppEnv();

describe('RunnerEnv.toAppEnv', () => {
  it('все переменные заданы', () => {
    expect(parse({ APP_MODE: 'production', APP_DATA_DIR: DIR })).toEqual({
      mode: 'production',
      dataDir: DIR,
    });
  });

  it('по умолчанию — development', () => {
    expect(parse({ APP_DATA_DIR: DIR }).mode).toBe('development');
  });

  it('нет APP_DATA_DIR (или пустой) — исключение конфигурации', () => {
    expect(() => parse({})).toThrow('APP_DATA_DIR: не задан каталог данных');
    expect(() => parse({ APP_DATA_DIR: '' })).toThrow('APP_DATA_DIR');
  });

  it('неизвестный режим — исключение с перечнем допустимых', () => {
    expect(() => parse({ APP_DATA_DIR: DIR, APP_MODE: 'prod' })).toThrow(
      'APP_MODE: «prod» — ожидается test | development | production',
    );
  });
});
