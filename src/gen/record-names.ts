const pascal = (kebab: string) =>
  kebab.replace(/(?:^|-)([a-z0-9])/g, (_, first: string) =>
    first.toUpperCase(),
  );

/** Имя модуля вместо `member` заготовки — в каждом написании. */
export class RecordNames {
  private readonly pascal: string;
  private readonly camel: string;

  constructor(readonly module: string) {
    this.pascal = pascal(module);
    this.camel = this.pascal.charAt(0).toLowerCase() + this.pascal.slice(1);
  }

  /** Слово с цифры проверки dmg-core не сводят: `team-2` ждут как `team2`. */
  static isKebab(name: string): boolean {
    return /^[a-z][a-z0-9]*(-[a-z][a-z0-9]*)*$/.test(name);
  }

  path(path: string): string {
    return path.replaceAll('member', this.module);
  }

  /**
   * В строках (имена Def, пути импорта) — kebab, в коде — camel. Один проход:
   * второй заменил бы `member` внутри уже подставленного имени.
   */
  code(text: string): string {
    return text.replace(/'[^'\n]*'|MEMBER|Member|\bmember/g, (found) =>
      found.startsWith("'")
        ? found.replace(/MEMBER|Member|member/g, (name) =>
            this.word(name, this.module),
          )
        : this.word(found, this.camel),
    );
  }

  private word(found: string, lower: string): string {
    if (found === 'Member') return this.pascal;
    if (found === 'member') return lower;
    return this.module.toUpperCase().replaceAll('-', '_');
  }
}
