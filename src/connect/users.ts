import type { Identified } from 'dmg-core';
import type { ModuleFactory } from 'dmg-core/app';
import { createUserModule, UserJsonRepo } from '../backend/user';
import {
  ExternalUserModuleDef,
  type UserFullView,
} from '../platform/domain/user/contract';
import { PeopleFile } from './people-file';

/** Откуда люди. Без сервиса: тот же модуль в процессе приложения. */
export type UsersSource = {
  /** С кем начать: свои примеры, `person({ … })`. */
  readonly people: readonly UserFullView[];
  /**
   * Помнить людей между запусками; файл есть — верен он, а не `people`. Файл —
   * одному приложению в одном процессе: двое на одном файле теряют записи.
   */
  readonly file?: string;
};

/** Люди для сборки приложения: строка в списке модулей `ApiApp`. */
export function users<U extends Identified>(
  source: UsersSource,
): ModuleFactory<U> {
  return {
    def: ExternalUserModuleDef,
    create: (deps) => {
      if (deps.app.mode === 'production') {
        throw new Error(
          'open-users: люди в памяти — не для production, нужен адрес сервиса',
        );
      }
      const userRepo = new UserJsonRepo(
        new PeopleFile(source.people, source.file),
      );
      return createUserModule({ ...deps, userRepo }, ExternalUserModuleDef);
    },
  };
}
