import { expect, it } from 'bun:test';
import { testUuid, useTempDir } from 'dmg-core/testing';
import { PeopleFile } from './people-file';
import { person } from './person';

// Файл людей для разработки правят и руками: ошибка должна привести к месту.

const ANNA = person({ uuid: testUuid(1), name: 'Анна', telegramId: 1 });
const dir = useTempDir('open-users-people-file-');

it.each([
  ['не JSON', '[{', 'не JSON'],
  ['нет дня регистрации', '[{"uuid":"","name":"Анна"}]', '0.createdAt'],
  [
    'чужие поля',
    JSON.stringify([
      { ...ANNA, roles: ['ADMIN'], directChannel: 'open' },
      { ...ANNA, uuid: testUuid(2), telegramId: 2, roles: [] },
    ]),
    'лишние поля roles, directChannel: первая же запись стёрла бы их',
  ],
  [
    'повтор номера',
    JSON.stringify([ANNA, { ...ANNA, uuid: testUuid(2) }]),
    'повтор uuid или номера',
  ],
])(
  'файл испорчен: %s — исключение с файлом и местом, без имён',
  async (_, text, place) => {
    const path = dir().file('users.json');
    await Bun.write(path, text);

    const error = await new PeopleFile([], path).read().then(
      () => undefined,
      (reason: Error) => reason.message,
    );
    expect(error).toContain(`${path} испорчен`);
    expect(error).toContain(place);
    expect(error).not.toContain('Анна');
  },
);
