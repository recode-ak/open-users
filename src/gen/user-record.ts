import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import {
  GenError,
  type GenLayout,
  type GenPlan,
  type GenProviderKind,
  type PlannedEdit,
  type PlannedFile,
} from 'dmg-core/gen';
import { RecordNames } from './record-names';

const RECORD = join(import.meta.dir, '../../record');
const DOMAIN = join(RECORD, 'platform/domain/member');
const BACKEND = join(RECORD, 'backend/member');

/** Их создаёт `gen module`, вид только дополняет. */
const OF_MODULE = ['contract.ts', 'index.ts', 'member.module.ts'];

const CONTRACT_END =
  '/** Кто: сборка приложения и `dependsOn` других модулей. Зачем: паспорт модуля. */';

const posix = (path: string) => path.split(sep).join('/');

const relativeImport = (from: string, to: string) => {
  const path = posix(relative(from, to));
  return path.startsWith('.') ? path : `./${path}`;
};

/**
 * Своя запись приложения о человеке с ролями — в модуль, который создал
 * `gen module`. Образец — живой код `record/`: его проверяют типы, линтер и
 * тесты этого репозитория; здесь меняются имя модуля и импорты.
 */
class UserRecord {
  private readonly names: RecordNames;

  constructor(
    module: string,
    private readonly layout: GenLayout,
  ) {
    this.names = new RecordNames(module);
  }

  plan(): GenPlan {
    const { module } = this.names;
    const domain = this.layout.domainDir(module);
    const backend = this.layout.backendDir(module);
    if (!existsSync(join(domain, `${module}.module.ts`))) {
      throw new GenError(
        `модуля ${module} нет — сначала dmg-core gen module ${module} --write`,
      );
    }
    return {
      files: [
        ...this.usersContract(),
        ...this.copies(DOMAIN, domain),
        ...this.copies(BACKEND, backend),
      ],
      edits: [
        ...this.domainEdits(domain),
        ...this.backendEdits(backend),
        ...this.appEdits(),
      ],
      notes: [
        'Есть в модуле другой агрегат — его репозиторий впиши в тесты заготовки (deps).',
        'Затем bun run format — порядок импортов и переносы зависят от имён.',
        `Роли впиши в ${this.names.code('MemberRole')}, дай их subject и выдай первую: node_modules/open-users/docs/guides/roles.md`,
      ],
    };
  }

  /** Людей модуль берёт из контракта домена: пакету реализации он уже виден. */
  private usersContract(): PlannedFile[] {
    const path = join(this.layout.domainDir('user'), 'contract.ts');
    return existsSync(path)
      ? []
      : [{ path, content: "export * from 'open-users';\n" }];
  }

  private copies(from: string, to: string): PlannedFile[] {
    return readdirSync(from, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !OF_MODULE.includes(file))
      .sort()
      .map((file) => {
        const path = join(to, this.names.path(file));
        const text = readFileSync(join(from, file), 'utf8');
        return { path, content: this.imports(this.names.code(text), path) };
      });
  }

  private imports(text: string, path: string): string {
    const { module } = this.names;
    const dir = dirname(path);
    const users = join(this.layout.domainDir('user'), 'contract');
    return text
      .replaceAll(
        /'(?:\.\.\/)+platform\/domain\/user\/contract'/g,
        () => `'${this.layout.domainImport('user', dir)}/contract'`,
      )
      .replaceAll(
        new RegExp(`'(?:\\.\\./)+platform/domain/${module}'`, 'g'),
        () => `'${this.layout.domainImport(module, dir)}'`,
      )
      .replaceAll(
        "'../../../user/contract'",
        () => `'${relativeImport(dir, users)}'`,
      );
  }

  private domainEdits(dir: string): PlannedEdit[] {
    const passport = this.at(join(dir, `${this.names.module}.module.ts`));
    const index = this.at(join(dir, 'index.ts'));
    const users = relativeImport(
      dir,
      join(this.layout.domainDir('user'), 'contract'),
    );
    return [
      {
        ...passport('// gen:defs:imports', ''),
        line: `import { UserModuleDef } from '${users}';`,
      },
      ...[
        "import { MemberArDef } from './member/member.ar';",
        "import { GetMemberUcDef } from './member/uc/get-member.uc';",
        "import { GrantRoleUcDef } from './member/uc/grant-role.uc';",
        "import { RevokeRoleUcDef } from './member/uc/revoke-role.uc';",
      ].map((line) => passport('// gen:defs:imports', line)),
      passport('// gen:defs:dependsOn', '    UserModuleDef,'),
      passport('// gen:defs:aggregates', '    MemberArDef,'),
      ...['GetMemberUcDef', 'GrantRoleUcDef', 'RevokeRoleUcDef'].map((def) =>
        passport('// gen:defs:useCases', `    ${def},`),
      ),
      ...[
        "export {\n  type CreateMember,\n  MemberAr,\n  MemberArDef,\n  type MemberRole,\n  MemberView,\n} from './member/member.ar';",
        "export { MemberErrors } from './member/member.errors';",
        "export { type MemberCtx, MemberPolicy } from './member/member.policy';",
      ].map((line) => index('// gen:exports', line)),
      this.at(join(dir, 'contract.ts'))(CONTRACT_END, this.contract()),
    ];
  }

  /** Часть образца между шапкой и паспортом: операции с их читателями. */
  private contract(): string {
    const text = readFileSync(join(DOMAIN, 'contract.ts'), 'utf8');
    const from = text.indexOf('/** Кто:');
    return text.slice(from, text.indexOf(CONTRACT_END)).trimEnd();
  }

  private backendEdits(dir: string): PlannedEdit[] {
    const module = this.at(join(dir, `${this.names.module}.module.ts`));
    const index = this.at(join(dir, 'index.ts'));
    return [
      ...[
        "import type { MemberRepo } from './member/member.repo';",
        "import { GetMemberUc } from './member/uc/get-member.uc';",
        "import { GrantRoleUc } from './member/uc/grant-role.uc';",
        "import { RevokeRoleUc } from './member/uc/revoke-role.uc';",
      ].map((line) => module('// gen:defs:imports', line)),
      module('// gen:deps', '  readonly memberRepo: MemberRepo;'),
      ...[
        '    getMember: GetMemberUc,',
        '    grantRole: GrantRoleUc,',
        '    revokeRole: RevokeRoleUc,',
      ].map((line) => module('// gen:defs:useCases', line)),
      ...[
        "export { MemberJsonRepo } from './infra/member.json-repo';",
        "export type { MemberRepo } from './member/member.repo';",
      ].map((line) => index('// gen:exports', line)),
    ];
  }

  /** Репозиторий — в фабрику модуля; импорт и строка — вместе или никак. */
  private appEdits(): PlannedEdit[] {
    const { module } = this.names;
    const assembly = this.layout.assemblyDir();
    if (assembly === undefined) return [];
    const entry =
      this.layout.package(module)?.name ??
      relativeImport(assembly, this.layout.backendDir(module));
    const app = this.at(join(assembly, 'app.ts'));
    const group = `repo:${module}`;
    return [
      {
        ...app('// gen:imports', ''),
        line: `import { ${this.names.code('MemberJsonRepo')} } from '${entry}';`,
        group,
      },
      {
        ...app(
          `// gen:repos:${module}`,
          "            memberRepo: new MemberJsonRepo(\n              join(env.dataDir, 'member.member.json'),\n            ),",
        ),
        group,
      },
    ];
  }

  private at(path: string) {
    return (marker: string, line: string): PlannedEdit => ({
      path,
      marker,
      line: this.names.code(line),
    });
  }
}

export const userRecord: GenProviderKind = {
  name: 'user-record',
  usage: '<модуль>',
  plan(args, { layout }) {
    const [module, ...rest] = args;
    if (module === undefined || rest.length > 0) {
      throw new GenError('нужно одно имя модуля: gen user-record member');
    }
    if (!RecordNames.isKebab(module)) {
      throw new GenError(
        `имя модуля — в kebab-case, каждое слово с буквы: ${module}`,
      );
    }
    // `<модуль>/state` — запретный путь для линтера приложения (DOM-01).
    if (module === 'state') {
      throw new GenError('имя state занято правилами слоёв: дай другое');
    }
    if (module === 'user') {
      throw new GenError('user — модуль общих людей: своей записи дай другое');
    }
    return new UserRecord(module, layout).plan();
  },
};
