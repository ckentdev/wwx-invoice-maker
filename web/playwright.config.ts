import { defineConfig, devices } from '@playwright/test'
import { API_ENV, API_PORT, WEB_PORT } from './e2e/env'

/**
 * End-to-end tests: the real SPA against the real API, in the installed Microsoft Edge.
 *
 * Both servers are started on their own ports and the API uses its own database (`invoice_generator_e2e`, recreated
 * by global-setup), so a run never touches development data or the dev servers on 5174/8000. Global setup also
 * starts a queue worker for that database, so emails are really processed (into the in-memory mailer).
 * The API runs on PHP's built-in server rather than `artisan serve`, which drops environment variables and would
 * fall back to the database in api/.env.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  outputDir: './e2e/.results',
  // The PHP built-in server handles one request at a time; parallel workers would only queue behind it.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  // The dev server compiles each lazily loaded page on first visit, which can take a while mid-suite.
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { outputFolder: './e2e/.report', open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      // Laravel's router script finds index.php in the working directory, so the server starts from public/.
      command: `php -S 127.0.0.1:${API_PORT} ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php`,
      cwd: '../api/public',
      url: `http://127.0.0.1:${API_PORT}/up`,
      env: API_ENV,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { VITE_BACKEND_URL: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
})
