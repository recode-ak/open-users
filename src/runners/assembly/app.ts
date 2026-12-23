import { join } from 'node:path';
import {
  ApiApp,
  type AppContext,
  ConsoleLogger,
  InProcEventBus,
  InProcInbox,
  InProcOutbox,
  InProcReplayStore,
  JsonFile,
  JsonlOperationLog,
  type ModuleFactory,
  systemClock,
} from 'dmg-core/app';
import {
  createUserModule,
  LivePeopleFile,
  UserJsonRepo,
} from '../../backend/user';
import { UserModuleDef } from '../../platform/domain/user/contract';
import type { AppUser } from '../../platform/kernel/app-user';
import type { AppEnv, AppPorts, CallerResolver } from './app.types';
import { AppCallerResolver } from './app-caller-resolver';
import { peoplePath } from './people-files';
// gen:imports

/**
 * Приложение — корень сборки (D-50): по окружению строит контекст и модули
 * (раскладку фасадов по `dependsOn` делает `ApiApp`), отдаёт клиент `api`
 * и резолвер `callers`. Раннер передаёт окружение, строит `Trace` и
 * вызывает `start()`.
 */
export class App {
  readonly api: ApiApp<AppUser>;
  readonly callers: CallerResolver;
  /** Только в `production`: пустой справочник годится для разработки и тестов. */
  private readonly livePeople: LivePeopleFile | undefined;

  constructor(env: AppEnv, ports: AppPorts = {}) {
    const context = App.context(env, ports);
    const file = new JsonFile(peoplePath(env.dataDir));
    this.livePeople =
      env.mode === 'production' ? new LivePeopleFile(file) : undefined;
    const people = this.livePeople ?? file;
    // Фабрики модулей — из входа пакета реализации src/backend/<m>/index.ts
    // с замыканием на репозитории. Вставляет `dmg-core gen module`
    // (Def — и в состав `AppDef`, `gen.appDef`), репозитории — `gen aggregate`.
    const modules: ModuleFactory<AppUser>[] = [
      {
        def: UserModuleDef,
        create: (deps) =>
          createUserModule({
            ...deps,
            userRepo: new UserJsonRepo(people),
            // gen:repos:user
          }),
      },
      // gen:modules
    ];
    this.api = new ApiApp(context, modules);
    this.callers = new AppCallerResolver();
  }

  /**
   * Сколько людей на месте; нет их или файл испорчен — исключение. Вне
   * `production` не проверяется — `undefined`.
   */
  async checkPeople(): Promise<number | undefined> {
    return this.livePeople?.check();
  }

  /** Подписывает реакции всех модулей; возвращает остановку. */
  start(): () => void {
    return this.api.subscribe();
  }

  private static context(env: AppEnv, ports: AppPorts): AppContext {
    const logger = ports.logger ?? new ConsoleLogger();
    const bus = ports.bus ?? new InProcEventBus(logger);
    const clock = ports.clock ?? systemClock;
    return {
      bus,
      outbox: new InProcOutbox(bus),
      inbox: new InProcInbox(),
      replay: new InProcReplayStore({ clock }),
      clock,
      logger,
      mode: env.mode,
      oplog: new JsonlOperationLog(join(env.dataDir, 'oplog')),
    };
  }
}
