import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { API_ENV, E2E_DATABASE } from './env'

const api = fileURLToPath(new URL('../../api', import.meta.url))
const env = { ...process.env, ...API_ENV }

function artisan(...args: string[]) {
  execFileSync('php', ['artisan', ...args], { cwd: api, stdio: 'inherit', env })
}

/**
 * Starts every run from an empty e2e database with the built-in templates loaded, and a queue worker for it.
 * `migrate --force` creates the database when it does not exist yet; `migrate:fresh` then clears whatever the
 * previous run left behind. The returned function stops the worker when the run ends.
 */
export default function globalSetup() {
  if (!E2E_DATABASE.endsWith('_e2e')) throw new Error(`Refusing to reset "${E2E_DATABASE}": the e2e database name must end in _e2e.`)
  artisan('migrate', '--force', '--no-interaction')
  artisan('migrate:fresh', '--force', '--no-interaction')
  artisan('app:sync-templates', '--no-interaction')

  const worker = spawn('php', ['artisan', 'queue:work', '--sleep=1', '--timeout=150', '--no-interaction'], { cwd: api, env, stdio: 'ignore' })
  return () => {
    worker.kill()
  }
}
