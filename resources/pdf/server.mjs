// Long-running PDF render service, started by `php artisan app:pdf-service`.
// Usage: node server.mjs <socket> <jobs-folder>
//
// Each connection sends one JSON line {"job": "<jobs-folder>/<id>/job.json"}; the job is printed with render.mjs and
// the reply is one JSON line {"ok": true} or {"ok": false, "error": "..."}. Jobs run one at a time, in this process,
// so the service never needs more than one browser's worth of processes and threads. Only job files inside
// <jobs-folder> are accepted, and the socket is usable by its owner only.
import { chmodSync, existsSync, readFileSync, unlinkSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { basename, resolve, sep } from 'node:path'
import { renderJob } from './render.mjs'

const socketPath = resolve(process.argv[2])
const jobsFolder = resolve(process.argv[3])

const isAcceptedJob = (path) => typeof path === 'string' && basename(path) === 'job.json' && resolve(path).startsWith(jobsFolder + sep)

const render = async (jobFile) => {
  try {
    await renderJob(JSON.parse(readFileSync(jobFile, 'utf8')))

    return { ok: true }
  } catch (exception) {
    return { ok: false, error: String(exception?.stack ?? exception).slice(0, 2000) }
  }
}

let queue = Promise.resolve()

const server = createServer((connection) => {
  let buffer = ''
  connection.setEncoding('utf8')
  connection.on('error', () => {})
  connection.on('data', (chunk) => {
    buffer += chunk
    const end = buffer.indexOf('\n')
    if (end === -1) return
    connection.removeAllListeners('data')

    let request
    try {
      request = JSON.parse(buffer.slice(0, end))
    } catch {
      request = null
    }
    if (!isAcceptedJob(request?.job)) {
      connection.end(JSON.stringify({ ok: false, error: 'Rejected job path.' }) + '\n')
      return
    }

    queue = queue.then(async () => {
      const reply = await render(resolve(request.job))
      if (!connection.destroyed) connection.end(JSON.stringify(reply) + '\n')
    })
  })
})

// A socket file left by a service that stopped is removed; one that still answers means a service is already running.
if (existsSync(socketPath)) {
  const running = await new Promise((answer) => {
    const probe = connect(socketPath, () => {
      probe.end()
      answer(true)
    })
    probe.on('error', () => answer(false))
  })
  if (running) {
    console.error(`A PDF render service is already listening on ${socketPath}.`)
    process.exit(0)
  }
  unlinkSync(socketPath)
}

server.listen(socketPath, () => {
  chmodSync(socketPath, 0o600)
  console.log(`PDF render service listening on ${socketPath}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)))
}
