# Команды и гейт

**Назначение:** какой командой что проверяется в проекте и как подготовить свежую копию репозитория.

| Команда | Что делает |
|---|---|
| `bun run check` | гейт любой правки: линтер, типы, архитектура, тесты, документы, снимок состояния |
| `bun run docs:check` | проверка документов |
| `bun run lint`, `bun run format` | biome: проверка; автофикс |
| `bun run tslint` | типы |
| `bun run arch:check` | правила раскладки и зависимостей; `--strict` — заглушки `TODO` тоже нарушения |
| `bun run test` | тесты |
| `bun run graph` | граф приложения в `.dmg/graph.json` |
| `bun run docs:gen` | пересборка состояния из графа — после правки манифестов |
| `bunx dmg-core launch --check` | готов ли продукт к работе |

Свежая копия: `bun install`, затем `bun run check`.

Сервис локально: `APP_MODE=development APP_DATA_DIR=<временный каталог> APP_PORT=4519 bun src/runners/service/main.ts start` — в этом режиме людей может не быть.

Проверок сверх гейта нет. Раннер каркаса — `APP_DATA_DIR=<временный каталог> bun src/runners/cli/main.ts call <модуль>.<операция>`: пробуй на временном каталоге, а не на `data/`.

## Выпуск

Выпуск — тег репозитория: с ним пакет доходит до приложений. Выкатка сервиса на сервер — отдельный шаг с «да» владельца: [выкатка сервиса](./deploy.md).

1. `version` в `package.json`, раздел версии в `CHANGELOG.md` из «Готовится», коммит в `main`, гейт.
2. `bunx dmg-core release-tree --branch release <sha>` печатает коммит выпуска; `bunx dmg-core release-tree --verify <коммит выпуска>`.
3. Проба установки по этому коммиту в пустые проекты `dmg-core init` на `single` и `monorepo`: типы, линтер, `arch:check`, тесты, вызов операции.
4. `git tag vX.Y.Z <коммит выпуска>`, `git push origin main release vX.Y.Z`; установка по тегу с GitHub.

Отправленный тег не двигается: сломался — новая версия. Состав пакета — `files` в `package.json`.
