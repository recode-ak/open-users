import type { Identified } from 'dmg-core';
import {
  HttpCommandTransport,
  ModuleApi,
  type ModuleDeps,
  type ModuleFactory,
  remoteModule,
} from 'dmg-core/app';
import { createUserModule, UserJsonRepo } from '../backend/user';
import {
  ExternalUserModuleDef,
  type UserView,
} from '../platform/domain/user/contract';
import { PeopleFile } from './people-file';
import { UsersConnection } from './users-connection';
import { UsersCopy } from './users-copy';

/** Без сервиса: тот же модуль в процессе приложения. Не для production. */
export type PeopleSource = {
  /** С кем начать: свои примеры, `person({ … })`. */
  readonly people: readonly UserView[];
  /**
   * Помнить людей между запусками; файл есть — верен он, а не `people`. Файл —
   * одному приложению в одном процессе: двое на одном файле теряют записи.
   */
  readonly file?: string;
};

/** Живой сервис. */
export type ServiceSource = {
  /** Адрес сервиса на этой же машине. */
  readonly url: string;
  /** Имя приложения — видно в журнале сервиса. */
  readonly app: string;
  /**
   * Файл копии: по ней приложение отвечает, пока сервис недоступен. Нет —
   * любой сбой `SERVICE_UNAVAILABLE`. Каждому процессу — свой файл.
   */
  readonly copy?: string;
  /** Сколько копия отвечает без запроса, мс; по умолчанию час. */
  readonly copyMaxAge?: number;
};

/** Откуда люди: смена источника кода приложения не меняет. */
export type UsersSource = PeopleSource | ServiceSource;

const HOUR = 3_600_000;

/** Люди для сборки приложения: строка в списке модулей `ApiApp`. */
export function users<U extends Identified>(
  source: UsersSource,
): ModuleFactory<U> {
  return {
    def: ExternalUserModuleDef,
    create: (deps) =>
      'people' in source ? inMemory(source, deps) : live<U>(source, deps),
  };
}

function inMemory({ people, file }: PeopleSource, deps: ModuleDeps) {
  if (deps.app.mode === 'production') {
    throw new Error(
      'open-users: люди в памяти — не для production, нужен адрес сервиса',
    );
  }
  const userRepo = new UserJsonRepo(new PeopleFile(people, file));
  return createUserModule({ ...deps, userRepo }, ExternalUserModuleDef);
}

function live<U extends Identified>(source: ServiceSource, deps: ModuleDeps) {
  const { url, app, copy, copyMaxAge = HOUR } = source;
  const { logger } = deps.app;
  const service = new ModuleApi<typeof ExternalUserModuleDef, U>(
    ExternalUserModuleDef,
    new HttpCommandTransport<U>({ url, app, logger }),
    logger,
  );
  const connection = new UsersConnection<U>(
    service,
    copy === undefined ? undefined : new UsersCopy(copy, copyMaxAge, deps.app),
    deps.app,
  );
  return remoteModule<typeof ExternalUserModuleDef, U>(
    ExternalUserModuleDef,
    connection,
    deps,
  );
}
