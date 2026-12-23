import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { UserArDef } from './user.ar';
import { stored } from './user.fixture';

const parse = (over: object) =>
  v.safeParse(UserArDef.state, { ...stored(), ...over });

describe('UserState', () => {
  it('имя обрезается по краям', () => {
    const res = parse({ name: '  Иван  ' });
    expect(res.success && res.output.name).toBe('Иван');
  });

  it('имя «.» читается: правило имени — на вводе, а не при чтении записи', () => {
    expect(parse({ name: '.' }).success).toBe(true);
  });

  it.each([
    { title: 'пустой ник', over: { nick: '  ' } },
    { title: 'номер 0', over: { telegramId: 0 } },
    { title: 'неизвестный пояс', over: { timeZone: 'Mars/Base' } },
  ])('отклоняет: $title', ({ over }) => {
    expect(parse(over).success).toBe(false);
  });
});
