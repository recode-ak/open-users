import type { Identified } from 'dmg-core';
import { ApiApp, CommandEndpoint } from 'dmg-core/app';
import { testAppContext } from 'dmg-core/testing';
import { createUserModule } from '../backend/user';
import { UserRepoFake } from '../backend/user/user/user.repo.fake';
import {
  ExternalUserModuleDef,
  GetUsersByIdsUcDef,
  UserModuleDef,
} from '../platform/domain/user/contract';
import { stored } from '../platform/domain/user/testing';

type Person = Parameters<typeof stored>[0];
type Around = (run: () => Promise<Response>) => Promise<Response>;

/** Операция запроса; у списка — и сколько uuid спросили. */
async function nameOf(request: Request): Promise<string> {
  const { uc, input } = (await request.json()) as {
    uc: string;
    input: { userIds: string[] };
  };
  return uc === GetUsersByIdsUcDef.name ? `${uc}:${input.userIds.length}` : uc;
}

/** Сервис людей за настоящим HTTP: включается, выключается, теряет людей. */
export class LiveService {
  /** Дошедшие запросы по порядку. */
  readonly requests: string[] = [];
  /** Вмешаться в ответ: задержать, испортить, оборвать. */
  around: Around = (run) => run();
  private server: ReturnType<typeof Bun.serve> | undefined;
  private port = 0;

  constructor(...people: Person[]) {
    this.up(...people);
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Включить с этими людьми — на прежнем адресе. */
  up(...people: Person[]): void {
    const context = testAppContext().app;
    const userRepo = new UserRepoFake();
    userRepo.seed(...people.map((person) => stored(person)));
    const api = new ApiApp<Identified>(context, [
      {
        def: UserModuleDef,
        create: (deps) => createUserModule({ ...deps, userRepo }),
      },
    ]);
    const endpoint = new CommandEndpoint(
      api,
      [ExternalUserModuleDef],
      context.logger,
    );
    this.server = Bun.serve({
      hostname: '127.0.0.1',
      port: this.port,
      fetch: async (request) => {
        this.requests.push(await nameOf(request.clone()));
        return this.around(() => endpoint.handle(request));
      },
    });
    this.port = this.server.port ?? 0;
  }

  async down(): Promise<void> {
    await this.server?.stop(true);
  }
}
