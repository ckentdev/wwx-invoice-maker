<p align="center">
  <img src="web/public/readme-banner.svg" alt="Invoice Maker — Design, duplicate and export invoices" width="880" />
</p>

# Invoice Maker

Invoice Maker is a per-account app for designing invoices, duplicating them, exporting PDFs, emailing clients, and running recurring and scheduled sending.

The Laravel JSON API lives at the repository root. The React SPA lives in [`web/`](web/).

## Features

| Feature | What you can do |
| --- | --- |
| Invoice editor | Design invoices on a live page, preview the export, and download a PDF. The preview matches the exported document. |
| Templates | Start from seven built-in layouts (Minimal Professional, Modern Business, Corporate, Elegant, Compact, Creative, and Receipt) or save your own. |
| Contacts | Keep client details, import them from CSV, and reuse them when you bill someone. |
| Email | Send an invoice now or schedule it, attach the PDF, review delivery history, and retry or cancel a send. Each account can use its own SMTP server or the app mailer. |
| Recurring invoices and automations | Repeat invoices on a schedule, review generated invoices before they go out, manage scheduled emails, and inspect automation history. |
| Settings | Configure invoice numbering, account defaults, email, automation, and appearance. |
| Accounts | Register and sign in. Invoices, contacts, templates, and settings stay private to each account. |

## Design

The interface is a document editor. The invoice is the main object on screen; the chrome around it stays quiet. Full visual and interaction rules live in [design.md](design.md).

### Principles

| Principle | How it shows up |
| --- | --- |
| Document first | The invoice page is the focus. Surfaces are white and light grey, text is dark, and one accent colour marks primary actions. |
| Actions in view | Save state, undo and redo, preview, and export stay in the editor toolbar. |
| Inline editing | Fields, line items, and text blocks are edited where they sit. Dialogs are for destructive confirmations and for choices that replace content, such as applying a template. |
| Same as export | Edit and preview modes render the same document model as the PDF. Editor-only chrome never reaches the exported page. |

### Application shell

```
┌────┬──────────────┬───────────────────────────────────────────────┐
│Rail│ Context nav  │ Topbar: breadcrumb · search · bookmark · notes│
│    │ Invoices     │        · notifications · theme · New invoice  │
│    │ Contacts     ├───────────────────────────────────────────────┤
│    │ Automations  │ Page content                                  │
│    │ Settings     │                                               │
└────┴──────────────┴───────────────────────────────────────────────┘
```

| Area | Role |
| --- | --- |
| Rail and context nav | Lists Invoices, Contacts, Automations, and Settings, plus bookmarked pages. |
| Topbar | Holds breadcrumb, Ctrl/Cmd+K search, sticky notes, notifications, theme, and **New invoice**. |
| Below 900px | A bottom tab bar replaces the rail, and the full menu opens in a drawer. |

### Invoice editor

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Invoices  INV-2026-0001 [Draft]  Saved │ undo redo │ zoom │ Edit|Preview │ Save │ Export PDF │
├────────────┬───────────────────────────────────────────┬─────────────┤
│ Tools      │                                           │ Properties  │
│ Elements   │              invoice page                 │ Content     │
│ Layout     │           (fixed mm sheet)                │ Style       │
│ Style      │                                           │             │
│ Page       │                                           │             │
└────────────┴───────────────────────────────────────────┴─────────────┘
```

| Region | Role |
| --- | --- |
| Tools | Elements, Layout, Style, and Page. |
| Centre | The invoice sheet at its true size in millimetres, scaled by zoom. |
| Properties | Content and Style for the selected element. |
| Edit mode | Shows selection, snapping, and guides. |
| Preview mode | Shows what will export. |

### Visual system

| Item | Detail |
| --- | --- |
| Tokens | Live in [`web/src/index.css`](web/src/index.css). |
| UI type | Instrument Sans for the interface; JetBrains Mono for invoice numbers and codes. |
| Appearance | Each account can set the accent colour and light or dark mode in Settings → Appearance. |
| Dark mode | Applies to the interface only. The invoice page keeps its own document colours. |
| Pages | A4 or US Letter, portrait or landscape, with millimetre margins. |
| Document fonts | Self-hosted and used both on screen and in the PDF. |

## Architecture

```mermaid
flowchart LR
  Browser[React SPA web] -->|REST /api/v1| Api[Laravel API]
  Api --> Mysql[(MySQL)]
  Api --> Queue[Queue worker]
  Api --> Pdf[Headless Chrome PDF]
  Scheduler[Scheduler] --> Queue
```

| Layer | Stack |
| --- | --- |
| API | PHP 8.3, Laravel 13, Sanctum bearer tokens, MySQL |
| SPA | React 19, TypeScript, Vite 8, Tailwind 4, React Router 7 |
| PDF | Blade HTML printed by Node, puppeteer-core, and Chrome, Chromium, or Edge |
| Shared contracts | [`shared/`](shared/) holds the layout spec, currencies, and built-in templates |

## Requirements

| Need | Detail |
| --- | --- |
| Runtime | PHP 8.3 or newer, Composer, Node 20 or newer, and MySQL |
| PDF export | Chrome, Chromium, or Edge |
| Background work | A queue worker and the scheduler for email and recurring invoices |

## Local setup

1. Copy the environment file and set your MySQL credentials. The example database name is `invoice_generator`.

   <p align="center">
     <img src="web/public/readme-code-env.svg" alt="cp .env.example .env" width="880" />
   </p>

   <details>
   <summary>Copy commands</summary>

   ```bash
   cp .env.example .env
   ```

   </details>

2. Install PHP dependencies, generate an app key, migrate, and seed the built-in templates:

   <p align="center">
     <img src="web/public/readme-code-api.svg" alt="composer install; php artisan key:generate; php artisan migrate; php artisan db:seed" width="880" />
   </p>

   <details>
   <summary>Copy commands</summary>

   ```bash
   composer install
   php artisan key:generate
   php artisan migrate
   php artisan db:seed
   ```

   </details>

3. Install the PDF renderer dependencies at the repository root:

   <p align="center">
     <img src="web/public/readme-code-npm.svg" alt="npm install" width="880" />
   </p>

   <details>
   <summary>Copy commands</summary>

   ```bash
   npm install
   ```

   </details>

4. Install the SPA dependencies:

   <p align="center">
     <img src="web/public/readme-code-web.svg" alt="cd web; npm install" width="880" />
   </p>

   <details>
   <summary>Copy commands</summary>

   ```bash
   cd web
   npm install
   ```

   </details>

Invoice fonts are committed in [`public/fonts`](public/fonts). If those files are missing, run `php artisan app:download-fonts`.

There is no default user. Create an account on the sign-in page after the app is running.

## Running locally

Use two terminals.

| Process | Command | Address |
| --- | --- | --- |
| API, queue worker, and scheduler | `composer dev` | [http://127.0.0.1:8000](http://127.0.0.1:8000) |
| SPA | `cd web` then `npm run dev` | [http://127.0.0.1:5174](http://127.0.0.1:5174) |

<p align="center">
  <img src="web/public/readme-code-run-api.svg" alt="composer dev" width="880" />
</p>

<p align="center">
  <img src="web/public/readme-code-run-web.svg" alt="cd web; npm run dev" width="880" />
</p>

`composer dev` runs `php artisan dev`, which includes `schedule:work`. Vite proxies `/api` and `/fonts` to `http://127.0.0.1:8000`.

Local mail uses `MAIL_MAILER=log`, so messages are written to the log. Recurring invoices and scheduled emails need the scheduler and a queue worker.

## Tests

| Suite | Command |
| --- | --- |
| API | `php artisan test` |
| SPA unit tests | `cd web` then `npm run test` |
| SPA lint | `cd web` then `npm run lint` |
| SPA typecheck | `cd web` then `npm run typecheck` |
| End to end | `cd web` then `npm run e2e` |

<p align="center">
  <img src="web/public/readme-code-test-api.svg" alt="php artisan test" width="880" />
</p>

<p align="center">
  <img src="web/public/readme-code-test-web.svg" alt="cd web; npm run test; npm run lint; npm run typecheck" width="880" />
</p>

<p align="center">
  <img src="web/public/readme-code-test-e2e.svg" alt="cd web; npm run e2e" width="880" />
</p>

API tests use SQLite in memory. Playwright starts its own API and Vite servers against the `invoice_generator_e2e` database and runs in Microsoft Edge. Create that database before the first e2e run. Development data on ports 8000 and 5174 is left alone.

## Project layout

| Path | Purpose |
| --- | --- |
| `app/` | Laravel API, domain services, and PDF rendering |
| `routes/api.php` | REST routes under `/api/v1` |
| `web/` | React SPA |
| `shared/` | Layout spec, currencies, and built-in templates |
| `resources/pdf/` | Headless Chrome PDF renderer |
| `public/fonts/` | Invoice fonts used by the editor and the PDF |
| `design.md` | UI and interaction design |
| `implementation-plan.md` | Architecture, PDF, numbering, email, and deployment |

## Further reading

| Document | Contents |
| --- | --- |
| [design.md](design.md) | Visual system, editor layout, and interaction rules |
| [implementation-plan.md](implementation-plan.md) | Stack, architecture decisions, and deployment |
