/**
 * Процесс сервиса людей под pm2 (порядок выкатки — docs/guides/deploy.md):
 *   pm2 startOrRestart pm2.config.cjs --update-env && pm2 save
 */
module.exports = {
  apps: [
    {
      name: 'open-users',
      // Свой Bun: ставит scripts/deploy.sh, версия — .bun-version.
      script: `${__dirname}/.tools/node_modules/.bin/bun`,
      args: 'src/runners/service/main.ts start',
      interpreter: 'none',
      cwd: __dirname,
      env: {
        APP_MODE: 'production',
        APP_DATA_DIR: 'data',
        APP_PORT: '4519',
      },
      // Каталог данных — одному процессу.
      instances: 1,
      exec_mode: 'fork',
      // Начатые запросы дорабатывают; недосланный держит остановку до 12 секунд.
      kill_timeout: 15_000,
      // Отказ настройки или данных: повтор не поможет, а людей сначала сверяют.
      stop_exit_codes: [3],
      max_restarts: 10,
      restart_delay: 2000,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
