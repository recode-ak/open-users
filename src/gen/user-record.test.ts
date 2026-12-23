import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const LIMIT = 30_000;
const APP = '// gen:imports\nconst modules = [\n      // gen:modules\n];\n';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'user-record-'));
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(ROOT, join(dir, 'node_modules/open-users'));
  for (const name of ['dmg-core', 'valibot', '@biomejs']) {
    symlinkSync(
      join(ROOT, 'node_modules', name),
      join(dir, 'node_modules', name),
    );
  }
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const project = async (gen: object = {}) => {
  await Bun.write(
    join(dir, '.dmg/config.json'),
    JSON.stringify({ providers: ['open-users'], gen }),
  );
  await Bun.write(join(dir, 'package.json'), '{"name":"shop"}');
};

const run = (...cmd: string[]) => {
  const res = Bun.spawnSync(['bun', ...cmd], { cwd: dir, stdin: 'ignore' });
  return { code: res.exitCode, out: `${res.stdout}${res.stderr}` };
};
const gen = (...args: string[]) =>
  run(join(ROOT, 'node_modules/.bin/dmg-core'), 'gen', ...args);
const read = (path: string) => readFileSync(join(dir, path), 'utf8');
const files = (root: string) =>
  readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .sort();

describe('gen user-record', () => {
  it(
    'после gen module — ровно образец record/, и форматировать нечего',
    async () => {
      await project();
      await Bun.write(join(dir, 'src/runners/assembly/app.ts'), APP);
      expect(gen('module', 'member', '--write').code).toBe(0);
      const res = gen('user-record', 'member', '--write');

      expect(res.out).not.toContain('вручную');
      expect(res.code).toBe(0);
      for (const layer of ['platform/domain/member', 'backend/member']) {
        const sample = join(ROOT, 'record', layer);
        expect(files(join(dir, 'src', layer))).toEqual(files(sample));
        for (const file of files(sample)) {
          expect(`${file}\n${read(join('src', layer, file))}`).toBe(
            `${file}\n${readFileSync(join(sample, file), 'utf8')}`,
          );
        }
      }
      expect(read('src/platform/domain/user/contract.ts')).toBe(
        "export * from 'open-users';\n",
      );
    },
    LIMIT,
  );

  it(
    'своё имя и пакеты: имя — в каждом написании, импорты — по раскладке',
    async () => {
      await project({
        domain: 'platform/domain/src/{m}',
        backend: 'backend/{m}/src',
        kernel: 'platform/kernel/src',
        domainImport: '@shop/domain/{m}',
        package: '@shop/be-{m}',
        assembly: 'runners/assembly/src',
        appDef: 'platform/domain/src/shop.app.ts',
      });
      await Bun.write(join(dir, 'runners/assembly/src/app.ts'), APP);
      await Bun.write(
        join(dir, 'platform/domain/src/user/contract.ts'),
        "export * from 'open-users'; // своё\n",
      );
      gen('module', 'club-member', '--write');
      const res = gen('user-record', 'club-member', '--write');
      expect(res.code).toBe(0);

      const uc = read(
        'backend/club-member/src/club-member/uc/grant-role.uc.ts',
      );
      expect(uc).toContain("from '@shop/domain/club-member'");
      expect(uc).toContain("from '@shop/domain/user/contract'");
      expect(uc).toContain('{ clubMemberRepo } = this.resolve');
      expect(
        read('platform/domain/src/club-member/club-member/uc/grant-role.uc.ts'),
      ).toContain("from '../../../user/contract'");
      const app = read('runners/assembly/src/app.ts');
      expect(app).toContain('  ClubMemberJsonRepo,\n');
      expect(app).toContain("} from '@shop/be-club-member';");
      expect(app).toContain(
        "join(env.dataDir, 'club-member.club-member.json')",
      );
      // Чужой файл людей не тронут.
      expect(read('platform/domain/src/user/contract.ts')).toContain('своё');
      for (const root of ['platform', 'backend']) {
        for (const file of files(join(dir, root))) {
          const text = read(join(root, file)).replaceAll(
            /club-member|clubMember|ClubMember|CLUB_MEMBER/g,
            '',
          );
          expect(`${file}: ${text.match(/.*member.*/i)?.[0]}`).toBe(
            `${file}: undefined`,
          );
        }
      }
    },
    LIMIT,
  );

  it.each([
    ['нет модуля', ['member'], 'сначала dmg-core gen module member'],
    ['нет имени', [], 'одно имя модуля'],
    ['лишнее', ['member', 'x'], 'одно имя модуля'],
    ['не kebab', ['../Member'], 'kebab-case'],
    ['слово с цифры', ['team-2'], 'kebab-case'],
    ['путь правил слоёв', ['state'], 'правилами слоёв'],
    ['общие люди', ['user'], 'модуль общих людей'],
  ])(
    '%s — отказ, ничего не записано',
    async (_, args, text) => {
      await project();
      const res = gen('user-record', ...args, '--write');

      expect(res.code).toBe(1);
      expect(res.out).toContain(text);
      expect(existsSync(join(dir, 'src'))).toBe(false);
    },
    LIMIT,
  );
});
