# Invoice Maker

Invoice Maker is a per-account app for designing invoices, duplicating them, exporting PDFs, emailing clients, and running recurring and scheduled sending.

The Laravel JSON API lives at the repository root. The React SPA lives in [`web/`](web/).

## Features

- **Invoice editor.** Design invoices on a live page, preview the export, and download a PDF. The preview matches the exported document.
- **Templates.** Start from seven built-in layouts (Minimal Professional, Modern Business, Corporate, Elegant, Compact, Creative, and Receipt) or save your own.
- **Contacts.** Keep client details, import them from CSV, and reuse them when you bill someone.
- **Email.** Send an invoice now or schedule it, attach the PDF, review delivery history, and retry or cancel a send. Each account can use its own SMTP server or the app mailer.
- **Recurring invoices and automations.** Repeat invoices on a schedule, review generated invoices before they go out, manage scheduled emails, and inspect automation history.
- **Settings.** Configure invoice numbering, account defaults, email, automation, and appearance.
- **Accounts.** Register and sign in. Invoices, contacts, templates, and settings stay private to each account.

## Architecture

```mermaid
flowchart LR
  Browser[React SPA web] -->|REST /api/v1| Api[Laravel API]
  Api --> Mysql[(MySQL)]
  Api --> Queue[Queue worker]
  Api --> Pdf[Headless Chrome PDF]
  Scheduler[Scheduler] --> Queue
```

- **API:** PHP 8.3, Laravel 13, Sanctum bearer tokens, MySQL
- **SPA:** React 19, TypeScript, Vite 8, Tailwind 4, React Router 7
- **PDF:** Blade HTML printed by Node, puppeteer-core, and Chrome, Chromium, or Edge
- **Shared contracts:** [`shared/`](shared/) holds the layout spec, currencies, and built-in templates

## Requirements

- PHP 8.3 or newer, Composer, Node 20 or newer, and MySQL
- Chrome, Chromium, or Edge for PDF export
- A queue worker and the scheduler for email and recurring invoices

## Local setup

1. Copy the environment file and set your MySQL credentials. The example database name is `invoice_generator`.

   ```bash
   cp .env.example .env
   ```

2. Install PHP dependencies, generate an app key, migrate, and seed the built-in templates:

   ```bash
   composer install
   php artisan key:generate
   php artisan migrate
   php artisan db:seed
   ```

3. Install the PDF renderer dependencies at the repository root:

   ```bash
   npm install
   ```

4. Install the SPA dependencies:

   ```bash
   cd web
   npm install
   ```

Invoice fonts are committed in [`public/fonts`](public/fonts). If those files are missing, run `php artisan app:download-fonts`.

There is no default user. Create an account on the sign-in page after the app is running.

## Running locally

Use two terminals.

Start the API, queue worker, and scheduler:

```bash
composer dev
```

`composer dev` runs `php artisan dev`, which includes `schedule:work`.

Start the SPA:

```bash
cd web
npm run dev
```

Open [http://127.0.0.1:5174](http://127.0.0.1:5174). Vite proxies `/api` and `/fonts` to `http://127.0.0.1:8000`.

Local mail uses `MAIL_MAILER=log`, so messages are written to the log. Recurring invoices and scheduled emails need the scheduler and a queue worker.

## Tests

API tests (SQLite in memory):

```bash
php artisan test
```

SPA unit tests, lint, and typecheck:

```bash
cd web
npm run test
npm run lint
npm run typecheck
```

End-to-end tests:

```bash
cd web
npm run e2e
```

Playwright starts its own API and Vite servers against the `invoice_generator_e2e` database and runs in Microsoft Edge. Create that database before the first e2e run. Development data on ports 8000 and 5174 is left alone.

## Project layout

```
app/                      Laravel API, domain services, and PDF rendering
routes/api.php            REST routes under /api/v1
web/                      React SPA
shared/                   Layout spec, currencies, and built-in templates
resources/pdf/            Headless Chrome PDF renderer
public/fonts/             Invoice fonts used by the editor and the PDF
design.md                 UI and interaction design
implementation-plan.md    Architecture, PDF, numbering, email, and deployment
```

## Further reading

- [design.md](design.md) — visual system, editor layout, and interaction rules
- [implementation-plan.md](implementation-plan.md) — stack, architecture decisions, and deployment
