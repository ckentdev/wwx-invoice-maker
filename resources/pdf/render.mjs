// Prints invoice HTML to PDF with headless Chromium (Chrome or Edge), driven by App\Services\Pdf\ChromePdfRenderer.
// Usage: node render.mjs <job.json>. The job holds the HTML, footer template, page geometry and output path.
// server.mjs imports renderJob() to print jobs without starting a Node process for each one.
//
// The page is locked down: JavaScript is disabled, every request other than inline data: URLs is refused, and the
// browser runs with a throwaway profile. Everything the invoice needs (fonts, logo) is already inlined.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'

const mm = (value) => `${value}mm`

export async function renderJob(job) {
  const temp = dirname(job.output)
  const browser = await puppeteer.launch({
    executablePath: job.browser,
    headless: true,
    pipe: true,
    userDataDir: job.profile,
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    args: ['--disable-gpu', '--disable-extensions', '--no-first-run', '--disable-dev-shm-usage', '--font-render-hinting=none', ...(job.noSandbox ? ['--no-sandbox'] : []), ...(job.singleProcess ? ['--single-process', '--no-zygote'] : [])],
  })
  // A browser that stops answering is killed, so it cannot hold the job (or the render service) forever.
  const watchdog = setTimeout(() => browser.process()?.kill('SIGKILL'), job.timeoutMs + 5000)

  try {
    const page = await browser.newPage()
    await page.setJavaScriptEnabled(false)
    await page.setRequestInterception(true)
    page.on('request', (request) => {
      const url = request.url()
      if (url.startsWith('data:') || url === 'about:blank') request.continue()
      else request.abort('blockedbyclient')
    })

    await page.setContent(job.html, { waitUntil: 'load', timeout: job.timeoutMs })

    const pdf = await page.pdf({
      width: mm(job.width),
      height: mm(job.height),
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: job.footer,
      margin: { top: mm(job.margin.top), right: mm(job.margin.right), bottom: mm(job.margin.bottom), left: mm(job.margin.left) },
      tagged: true,
      timeout: job.timeoutMs,
    })
    writeFileSync(job.output, pdf)
  } finally {
    clearTimeout(watchdog)
    await browser.close().catch(() => browser.process()?.kill('SIGKILL'))
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await renderJob(JSON.parse(readFileSync(process.argv[2], 'utf8')))
}
