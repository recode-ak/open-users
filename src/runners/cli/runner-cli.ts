import { err, F, ok, type Result } from 'dmg-core';
import { type DelegationClaim, Trace } from 'dmg-core/app';
import * as v from 'valibot';
import type { App } from '../assembly/app';
import type { CliIo } from './runner-cli.types';

/**
 * Коды выхода процесса: 0 — успех, 1 — ошибка ввода (argv), 2 — отказ
 * операции (`Err` из `call`, в том числе неизвестная операция и вход не
 * по схеме), 3 — ошибка окружения: `EXIT_CONFIG` ставит `main.ts`, до CLI
 * дело не доходит.
 */
export const EXIT_OK = 0;
export const EXIT_USAGE = 1;
export const EXIT_REJECTED = 2;
export const EXIT_CONFIG = 3;

export const USAGE = [
  'Использование: APP_DATA_DIR=data bun src/runners/cli/main.ts <команда>',
  "  call <module>.<operation> [--input '<json>'] [--user <uuid>] — вызов UC",
  '  whoami [--user <uuid>] — вид вызывающего',
  '  Делегирование: --user — заместитель, плюс --on-behalf <uuid> --delegation <id> (вместе).',
].join('\n');

type CliCommand = 'call' | 'whoami';

/** Значения опций `--<имя> <значение>` любой команды. */
type CliOptions = {
  input?: string;
  user?: string;
  'on-behalf'?: string;
  delegation?: string;
};

/**
 * Опции, разрешённые команде (проверка в рантайме); `--user` — общая,
 * без неё вызов от гостя. `--on-behalf` и `--delegation` — заявка на
 * делегирование (D-89), вместе.
 */
const OPTIONS: Record<CliCommand, readonly (keyof CliOptions)[]> = {
  call: ['input', 'user', 'on-behalf', 'delegation'],
  whoami: ['user', 'on-behalf', 'delegation'],
};

const USER_ID = F.uuid('пользователя');

/** Разобранная команда CLI. */
type CliRequest =
  | {
      readonly command: 'whoami';
      readonly user?: string;
      readonly claim?: DelegationClaim;
    }
  | {
      readonly command: 'call';
      readonly module: string;
      readonly uc: string;
      readonly input: unknown;
      readonly user?: string;
      readonly claim?: DelegationClaim;
    };

/**
 * CLI-раннер — транспорт: argv → `Trace` (канал `cli`, новый `requestId`)
 * → `Caller` от резолвера по `--user` → печать результата. `call
 * <module>.<operation>` — любой UC (`--input` — JSON входа), `whoami` —
 * вид вызывающего. Своя команда — по образцу учебного раннера dmg-core.
 */
export class RunnerCli {
  constructor(private readonly app: App) {}

  async run(argv: readonly string[], io: CliIo): Promise<number> {
    const [command] = argv;
    if (command === undefined || command === '--help') {
      io.out(USAGE);
      return EXIT_OK;
    }
    const parsed = RunnerCli.parse(argv);
    if (!parsed.ok) {
      io.err(parsed.error);
      io.err(USAGE);
      return EXIT_USAGE;
    }
    const request = parsed.value;
    const trace = Trace.fromRequest({
      requestId: crypto.randomUUID(),
      channel: { name: 'cli' },
    });
    const resolved = await this.app.callers.resolve(
      request.user,
      trace,
      request.claim,
    );
    if (!resolved.ok) {
      io.out(JSON.stringify(resolved));
      return EXIT_REJECTED;
    }
    const caller = resolved.value;
    if (request.command === 'whoami') {
      io.out(JSON.stringify({ kind: caller.kind }));
      return EXIT_OK;
    }
    const res = await this.app.api.dispatchByName(
      request.module,
      { uc: request.uc, input: request.input },
      caller,
      trace,
    );
    io.out(JSON.stringify(res));
    return res.ok ? EXIT_OK : EXIT_REJECTED;
  }

  /** argv → запрос; ошибка ввода — текст для stderr. */
  private static parse(argv: readonly string[]): Result<CliRequest, string> {
    const [command, ...rest] = argv;
    if (!RunnerCli.isCommand(command)) {
      return err(`неизвестная команда: ${command}`);
    }
    const address = command === 'call' ? rest[0] : undefined;
    const args = command === 'call' ? rest.slice(1) : rest;
    const parsed = RunnerCli.options(command, args);
    if (!parsed.ok) return parsed;
    const { input, user } = parsed.value;
    if (user !== undefined && !v.is(USER_ID, user)) {
      return err(`--user: не uuid — ${user}`);
    }
    const claim = RunnerCli.claim(parsed.value);
    if (!claim.ok) return claim;
    if (command === 'whoami') return ok({ command, user, claim: claim.value });
    return RunnerCli.call(address, input, user, claim.value);
  }

  /** `--on-behalf` и `--delegation` — обе или ни одной; заместитель — `--user`. */
  private static claim(
    options: CliOptions,
  ): Result<DelegationClaim | undefined, string> {
    const principalId = options['on-behalf'];
    const delegationId = options.delegation;
    if (principalId === undefined && delegationId === undefined) {
      return ok(undefined);
    }
    if (principalId === undefined || delegationId === undefined) {
      return err('--on-behalf и --delegation задаются вместе');
    }
    if (!v.is(USER_ID, principalId)) {
      return err(`--on-behalf: не uuid — ${principalId}`);
    }
    // Без `--user` заявка заведомо отклоняется резолвером (заместитель не назван).
    return ok({ principalId, actorId: options.user ?? '', delegationId });
  }

  /** Адрес `<module>.<operation>` и JSON входа → запрос `call`. */
  private static call(
    address: string | undefined,
    raw: string | undefined,
    user: string | undefined,
    claim: DelegationClaim | undefined,
  ): Result<CliRequest, string> {
    if (address === undefined || address.startsWith('--')) {
      return err('call: нужен адрес <module>.<operation>');
    }
    const [module, uc, ...extra] = address.split('.');
    if (!module || !uc || extra.length > 0) {
      return err(`call: адрес «${address}» — ожидается <module>.<operation>`);
    }
    let input: unknown = {};
    if (raw !== undefined) {
      try {
        input = JSON.parse(raw);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return err(`call: --input — не JSON: ${reason}`);
      }
    }
    return ok({ command: 'call', module, uc, input, user, claim });
  }

  private static isCommand(name: string | undefined): name is CliCommand {
    return name !== undefined && Object.hasOwn(OPTIONS, name);
  }

  /** Пары `--имя значение` из разрешённых для команды, каждая — один раз. */
  private static options(
    command: CliCommand,
    args: readonly string[],
  ): Result<CliOptions, string> {
    const options: CliOptions = {};
    for (let i = 0; i < args.length; i += 2) {
      const flag = args[i] ?? '';
      const value = args[i + 1];
      const name = OPTIONS[command].find((option) => `--${option}` === flag);
      if (name === undefined) {
        return err(`${command}: неизвестная опция ${flag}`);
      }
      if (options[name] !== undefined) {
        return err(`${command}: ${flag} указан дважды`);
      }
      if (value === undefined) {
        return err(`${command}: нет значения у ${flag}`);
      }
      options[name] = value;
    }
    return ok(options);
  }
}
