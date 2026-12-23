import { CommandEndpoint, type EndpointApi, type Logger } from 'dmg-core/app';
import { ExternalUserModuleDef } from '../../platform/domain/user/contract';

/** Только своя машина (решение владельца): адрес не настраивается. */
const HOSTNAME = '127.0.0.1';

/** Что серверу нужно от приложения. */
export type ServedApp = {
  readonly api: EndpointApi;
  /** Читаются ли люди; нет — исключение. */
  checkPeople(): Promise<unknown>;
};

/** Вход сервиса по HTTP: операции договора и `/health`. */
export class UsersServer {
  private constructor(private readonly server: Bun.Server<undefined>) {}

  /** Порт 0 — любой свободный; занят — исключение. */
  static start(app: ServedApp, port: number, logger: Logger): UsersServer {
    const { handle } = new CommandEndpoint(
      app.api,
      [ExternalUserModuleDef],
      logger,
    );
    return new UsersServer(
      Bun.serve({
        hostname: HOSTNAME,
        port,
        fetch: (request) =>
          new URL(request.url).pathname === '/health'
            ? UsersServer.health(app)
            : handle(request),
      }),
    );
  }

  get url(): string {
    return `http://${HOSTNAME}:${this.server.port}`;
  }

  /** Новых запросов не берёт, начатые дорабатывает. */
  async stop(): Promise<void> {
    await this.server.stop();
  }

  private static async health(app: ServedApp): Promise<Response> {
    try {
      await app.checkPeople();
      return new Response('жив');
    } catch {
      return new Response('людей нет', { status: 503 });
    }
  }
}
