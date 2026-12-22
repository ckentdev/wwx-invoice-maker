// Ports, database and environment for the end-to-end run, shared by the Playwright config, global setup and helpers.
export const API_PORT = 8010
export const WEB_PORT = 5180
export const API_URL = `http://127.0.0.1:${API_PORT}/api/v1`
export const E2E_DATABASE = 'invoice_generator_e2e'

/**
 * What the API server and the queue worker run with: the e2e database, emails kept in memory (the "array" mailer)
 * so nothing is ever delivered, and quick retries so failure paths finish within a test.
 */
export const API_ENV = {
  DB_DATABASE: E2E_DATABASE,
  APP_ENV: 'local',
  APP_DEBUG: 'false',
  FRONTEND_URL: `http://127.0.0.1:${WEB_PORT}`,
  QUEUE_CONNECTION: 'database',
  MAIL_MAILER: 'array',
  INVOICE_EMAIL_MAX_ATTEMPTS: '2',
  INVOICE_EMAIL_BACKOFF: '1',
  INVOICE_EMAIL_SMTP_TIMEOUT: '5',
}
