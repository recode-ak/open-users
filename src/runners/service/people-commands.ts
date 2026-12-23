import { parseArgs } from 'node:util';
import {
  type IntakeSummary,
  type PeopleComparison,
  PeopleFiles,
} from '../assembly/people-files';
import { EXIT_OK, EXIT_REJECTED, EXIT_USAGE } from '../cli/runner-cli';

export const USAGE = [
  'Использование: APP_DATA_DIR=<каталог> bun src/runners/service/main.ts <команда>',
  '  start — запустить сервис; нужен APP_PORT',
  '  import <файл людей> [--skip <uuid>]… [--write] — принять людей; без --write — предпросмотр',
  '  compare <копия или файл людей>… [--skip <uuid>]… — чем сервис с ними расходится; код 2 — расхождения или отказ',
].join('\n');

/**
 * Команды оператора над людьми сервиса. В выводе — uuid, числа и имена полей;
 * имён и номеров людей нет: он остаётся в истории терминала.
 */
export class PeopleCommands {
  private readonly files: PeopleFiles;

  constructor(
    dataDir: string,
    private readonly out: (line: string) => void,
  ) {
    this.files = new PeopleFiles(dataDir);
  }

  /** Код выхода; причина отказа — в выводе. */
  async run([command, ...rest]: readonly string[]): Promise<number> {
    const args = PeopleCommands.parse(rest);
    try {
      if (command === 'import' && args?.files.length === 1) {
        return await this.import(args.files[0] ?? '', args.skip, args.write);
      }
      if (command === 'compare' && args?.files.length && !args.write) {
        return await this.compare(args.files, args.skip);
      }
    } catch (error) {
      this.out(error instanceof Error ? error.message : String(error));
      return EXIT_REJECTED;
    }
    this.out(USAGE);
    return EXIT_USAGE;
  }

  private static parse(args: string[]) {
    try {
      const { values, positionals } = parseArgs({
        args,
        allowPositionals: true,
        options: {
          write: { type: 'boolean', default: false },
          skip: { type: 'string', multiple: true, default: [] },
        },
      });
      return { files: positionals, write: values.write, skip: values.skip };
    } catch {
      return undefined;
    }
  }

  private async import(
    source: string,
    skip: readonly string[],
    write: boolean,
  ): Promise<number> {
    const intake = await this.files.intake(source, skip);
    if (!intake.ok) {
      this.out('Принять нельзя:');
      for (const problem of intake.error) this.out(`- ${problem}`);
      return EXIT_REJECTED;
    }
    const { summary } = intake.value;
    this.summary(summary);
    await this.files.refuseUsed();
    if (!write) {
      this.out('Ничего не записано. Записать — то же с --write');
      return EXIT_OK;
    }
    await this.files.save(intake.value);
    this.out(`Записано и сверено: ${summary.people}`);
    return EXIT_OK;
  }

  private summary(sum: IntakeSummary): void {
    this.out(`Людей: ${sum.people}`);
    this.out(
      `С ником: ${sum.withNick}, с поясом: ${sum.withTimeZone}, «Без имени»: ${sum.nameless}`,
    );
    this.out(`Регистрация: ${day(sum.firstDay)} — ${day(sum.lastDay)}`);
    if (sum.cleaned.length > 0) {
      this.out(`Имя очищено: ${sum.cleaned.join(', ')}`);
    }
    if (sum.unfit.length > 0) {
      this.out(`Имя непригодно, станет «Без имени»: ${sum.unfit.join(', ')}`);
    }
    const dropped = Object.entries(sum.dropped);
    if (dropped.length > 0) {
      const fields = dropped.map(([field, count]) => `${field} — у ${count}`);
      this.out(`Отброшено: ${fields.join(', ')}`);
    }
    if (sum.skipped.length > 0) {
      this.out(`Пропущены: ${sum.skipped.join(', ')}`);
    }
  }

  private async compare(
    files: readonly string[],
    skip: readonly string[],
  ): Promise<number> {
    let same = true;
    for (const file of files) {
      const found = await this.files.compare(file, skip);
      const kind = found.source === 'copy' ? 'копия приложения' : 'файл людей';
      this.out(`${file}: ${kind}, ${found.people}`);
      if (!this.differences(found)) same = false;
    }
    return same ? EXIT_OK : EXIT_REJECTED;
  }

  /** Печатает расхождения; `true` — их нет. */
  private differences(found: PeopleComparison): boolean {
    const { missing, onlyInService, differs, clashes, renamed, broken } = found;
    const lines: string[] = [];
    if (renamed.length > 0) {
      this.out(`Имя приведено при приёме: ${renamed.join(', ')}`);
    }
    if (broken.length > 0) lines.push(`Не разобрать: ${broken.join(', ')}`);
    if (missing.length > 0) lines.push(`Нет в сервисе: ${missing.join(', ')}`);
    if (onlyInService.length > 0) {
      // Копия знает лишь тех, о ком приложение спрашивало.
      if (found.source === 'copy') {
        this.out(`Приложение не спрашивало: ${onlyInService.length}`);
      } else {
        lines.push(`Только в сервисе: ${onlyInService.join(', ')}`);
      }
    }
    for (const { uuid, fields, seenAt, updatedAt } of differs) {
      const seen = seenAt === undefined ? 'дата неизвестна' : moment(seenAt);
      lines.push(
        `Другие поля у ${uuid}: ${fields.join(', ')}; файл — ${seen}, правка в сервисе — ${moment(updatedAt)}`,
      );
    }
    for (const { inFile, inService } of clashes) {
      lines.push(
        `Один номер, разные uuid: в файле ${inFile}, в сервисе ${inService}`,
      );
    }
    for (const line of lines) this.out(line);
    if (lines.length === 0) this.out('Расхождений нет');
    return lines.length === 0;
  }
}

const moment = (time: number): string => new Date(time).toISOString();
const day = (time: number): string => moment(time).slice(0, 10);
