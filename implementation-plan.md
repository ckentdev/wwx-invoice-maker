# Invoice Maker: Technical Implementation Plan

This plan covers the stack, architecture decisions, milestones and acceptance criteria. Visual and interaction rules are in [design.md](design.md).

## 1. Stack and repository

| Area | Choice |
|---|---|
| `web/` | React 19, TypeScript, Vite 8, Tailwind 4, TanStack Query, React Router 7, Radix UI, React Hook Form, Zod |
| `api/` | Laravel 13 on PHP 8.3, Sanctum (personal access tokens), MySQL 8.4. Tests run on SQLite in memory, and the concurrency test runs on MySQL. |
| API style | REST under `/api/v1`, JSON resources, Form Requests, policies, and service classes for domain logic |
| Auth | The SPA stores a Sanctum bearer token in `sessionStorage` and sends `Authorization: Bearer …`. During development, Vite proxies `/api` to `127.0.0.1:8000`. |

## 2. Key decisions

### 2.1 Layout model: bands and flow
A layout made only of freely placed elements cannot paginate and lets content overlap or get clipped. A pure flow layout cannot place a logo freely. The layout is therefore split into three regions:

| Region | Behaviour | Typical elements |
|---|---|---|
| **Header band** (first page; height adjustable) | **Free placement.** Each element has `x, y, w, h` in millimetres. Elements are clamped inside the band and snap to the margins, the centre line and the edges of other elements. | Logo, business name, invoice title, invoice number and dates, sender, recipient, reference details, custom text, dividers |
| **Body flow** | **Ordered stack.** Blocks are reordered by dragging and have spacing and style settings. Content flows onto further pages; table rows never split and the table header repeats. | Introduction, line-item table, totals (subtotal, discount, tax, extra charges, total), notes, payment instructions, terms, signature, custom text, dividers |
| **Footer band** (every page) | Free placement inside a fixed-height band | Footer text, page number |

`layout_config` is versioned JSON. The contract lives in `shared/layout-spec.json`, with the starting design in `shared/default-layout.json`. `App\Support\Layout\LayoutValidator` enforces it on the server and reports each problem under its own path (for example `layout_config.header.elements.0.x`). `web/src/features/designer/spec.ts` reads the same files:

```jsonc
{
  "version": 1,
  "page": { "size": "A4", "orientation": "portrait", "margins": { "top": 15, "right": 15, "bottom": 15, "left": 15 }, "pageNumbers": true },
  "theme": { "fontFamily": "Inter", "baseSize": 10, "textColor": "#111827", "accentColor": "#4F46E5" },
  "header": { "height": 80, "elements": [ { "id": "logo", "type": "logo", "x": 0, "y": 0, "w": 40, "h": 20, "visible": true, "style": { … }, "props": { "align": "left" } } ] },
  "body":   { "blocks":   [ { "id": "items", "type": "line_items", "visible": true, "style": { … }, "props": { "columns": ["description","quantity","unit_price","line_total"] } } ] },
  "footer": { "height": 12, "elements": [ … ] }
}
```

Element types, style keys and allowed values come from an allow-list. Values are never interpreted as CSS or HTML, so user-written styles and markup cannot reach the renderer.

### 2.2 Drag and drop (as built in Phase 3)
- **Header and footer elements** are moved and resized with direct pointer handling in `EditableBand.tsx`, not dnd-kit:
  - Free placement needs millimetre maths at any zoom, snapping and live guides. dnd-kit is built for moving items between containers and adds nothing here.
  - Pixel movement is converted to millimetres at the current zoom.
  - Elements snap within 1.5mm to the margins, the centre line and other elements' edges, with guides drawn. Alt turns snapping off.
  - Elements are clamped inside their band. Logos keep their aspect ratio when resized, and Shift locks it for any other element.
  - Arrow keys nudge by 1mm (5mm with Shift).
  - A whole drag is one undo step.
- **Body blocks** are reordered with `@dnd-kit/sortable` in the Layout tab, using pointer, touch and keyboard sensors. The properties panel also has move up and move down buttons.
- **Undo and redo** keep up to 100 layout snapshots (`history.ts`). Rapid edits to the same control, such as dragging through a colour picker, are merged into one step.
- **Below 900px** the side panels become drawers and dragging is off. Position is then set in the properties fields.

### 2.3 PDF rendering (as built in Phase 4)
- **Pipeline:**
  - `App\Services\Pdf\InvoicePdf` renders the saved invoice and its layout to HTML with Blade (`resources/views/pdf`).
  - `ChromePdfRenderer` then prints it with headless Chrome or Edge through `resources/pdf/render.mjs`, which uses `puppeteer-core` 24, the newest line that still supports Node 20.
- **Why not chrome-php:** it needs PHP's `sockets` extension, and enabling that would mean changing the shared PHP install.
- **Browser:** taken from `PDF_BROWSER_PATH`, or found automatically in the usual Chrome, Chromium and Edge locations.
- **What matches the editor:**
  - The Blade templates and `LayoutCss` mirror the editor's `render.tsx`, including millimetres, points and colours.
  - The header band opens page 1. The footer band is Chromium's footer template, repeated on every page with real page numbers; Chromium's default 0.4cm footer padding is removed.
  - Table rows and paragraphs never split across pages, and the table header repeats.
  - The editor's paginator charges block gaps the way Chromium breaks pages. A side-by-side check of a 30-row invoice showed identical page breaks, fonts and positions.
- **Fonts:** the 8 curated families are self-hosted in `api/public/fonts`, written there once by `php artisan app:download-fonts`. That covers every weight and the Latin, Latin Extended, Cyrillic, Greek and Vietnamese subsets, 1.5 MB in total. The PDF embeds them as data URIs and the editor loads the same files from `/fonts/fonts.css`.
- **Formatting:** `InvoiceFormatter` (PHP ICU) and `web/src/lib/format.ts` (browser `Intl`) are both tested against `shared/formatting-cases.json`. Amounts are assembled from decimal strings, so no digits are lost.
- **Safety:**
  - JavaScript is disabled during rendering.
  - Every request except inline `data:` URLs is blocked.
  - Each render uses a throwaway browser profile inside its job folder, which is deleted afterwards.
  - Renders time out after `PDF_TIMEOUT` seconds.
  - Failures are logged and the client gets a plain 503 message.
  - All user text is escaped by Blade, and all layout values were allow-listed by `LayoutValidator`.
- **Endpoints:**
  - `GET /invoices/{id}/pdf` returns a fresh render for the owner.
  - `POST /invoices/{id}/pdf` returns 5-minute signed links (view and download) for the preview iframe, printing and download links.
  - Both are limited to 20 per minute per user.
- **Deployment requirements:**
  - Node 20 or newer and Chrome, Chromium or Edge on the server. Set `PDF_NO_SANDBOX=true` when running as root in a container.
  - If the API runs on a different host from the SPA, serve `/fonts` with `Access-Control-Allow-Origin` for the SPA's origin.
  - The renderer passes `PATH` and a temp folder explicitly, because web servers often start PHP with a reduced environment. This was found and fixed while testing under `php artisan serve`.
- **Audit note:** `npm audit` still lists `extract-zip`, which is used only by puppeteer's browser-download tooling. This setup never downloads a browser. `zod` and `basic-ftp` are pinned to patched versions through `overrides`.

### 2.3a Duplication and templates (as built in Phase 5)
- **Duplicating an invoice:** `POST /invoices/{id}/duplicate` (`InvoiceDuplicator`) goes through `InvoiceWriter::create`. So the copy gets an atomically allocated number (the same deadlock-safe path as normal creation), server-recalculated totals and brand-new line items. The original is only read.
  - Copied: parties, lines, discounts, tax settings, extra charges, text, hidden fields, formatting, design and template.
  - Reset: the status goes back to draft, and the copy gets a new id and `duplicated_from_id`.
  - Dates follow the account's settings: the invoice date is either today (the client sends its local date) or the original's. The due date is either recalculated from the payment terms or keeps the original's gap. No due date stays no due date.
  - A number typed for the copy is accepted and checked for uniqueness.
- **Built-in templates:** the six built-in templates live in `shared/templates/*.json`: Minimal Professional, Modern Business, Corporate, Elegant, Compact and Creative.
  - `php artisan app:sync-templates` (also `db:seed`) installs or updates them as read-only rows, and refuses an invalid layout. **Run it on every deploy, after migrating.**
  - A test checks that all six are valid layouts.
- **Template endpoints:**
  - `GET /templates` lists built-ins first, then the user's own.
  - `POST /templates` saves a design.
  - `PATCH /templates/{id}` renames or redesigns a custom template; built-ins answer 403.
  - `DELETE /templates/{id}` deletes a custom template; invoices keep their design.
  - `POST /templates/{id}/duplicate` makes an editable copy, recording `based_on`.
  - `POST /templates/{id}/restore` resets a copy to its built-in's current design.
- **Using templates with invoices:**
  - A template is applied in the designer: after confirmation, the invoice's `layout_config` is replaced and `template_id` is set. This is one undo step, and the invoice content is untouched.
  - `GET /invoices/defaults?template_id=` starts a new invoice from a template.
  - An invoice can only reference a built-in template or one of the user's own.

### 2.4 Money and calculations
- **Storage and arithmetic:**
  - Quantities and prices are `DECIMAL(18,4)`, rates are `DECIMAL(9,4)` and totals are `DECIMAL(19,4)`.
  - The backend does all arithmetic with **bcmath** strings, never floats.
  - Results are rounded half-up to the invoice's `decimal_places` (0–4) at the line level and again at the totals.
- **Order of calculation:**
  1. Line subtotal = quantity × unit price.
  2. Line discount (percentage or fixed amount).
  3. Line tax: either *exclusive* (added on top) or *inclusive* (extracted from the price).
  4. Invoice-level discount, applied before tax or after tax, as configured.
  5. Extra charges, each with an optional tax rate.
  6. Grand total.
- The frontend mirrors the same rules for instant preview, using string-decimal maths. **The backend recalculates on every save and PDF export, and ignores any totals the client sends.**

### 2.5 Invoice numbering
- `invoice_number_settings` holds one row per user: prefix, padding, segment (none, year or year-month), separator, reset period, suffix and `start_number` (where each new period begins).
- `invoice_number_sequences` holds one row per user and period key (`all`, `2026` or `2026-10`), each with its own `next_number`.
- **Allocating a number:** the period's sequence row is created first, in its own short auto-commit (`ensureSequence()`), so the invoice transaction never upgrades a shared lock, which MySQL turns into a deadlock. Inside the transaction, `InvoiceNumberService::allocate()` does `SELECT … FOR UPDATE` on that row, formats the number and increments the counter, skipping any number already used. The writer also retries the transaction on deadlock. `InvoiceNumberConcurrencyTest` (MySQL group) proves this with 6 parallel processes.
- **Uniqueness** is guaranteed by `UNIQUE(user_id, invoice_number)` on `invoices`. A clash on manual entry returns a 422 error on the field.
- **Manual numbers:** a manually entered number is saved as-is, with `number_is_manual = true`, and never overwritten. If a manual number matches the next automatic one, the sequence moves past it.
- **Previewing:** `POST /invoice-numbers/preview` formats the next number without reserving it.

### 2.6 Ownership and security
- Every record that belongs to a user carries `user_id`.
- Policies return **404 instead of 403** for records owned by someone else, so the response doesn't reveal that the record exists.
- Built-in templates (`user_id` null, `is_system = true`) can be read by everyone and changed by no one.
- Uploads (Phase 2/3):
  - PNG and JPEG images are re-encoded with GD.
  - SVG files are sanitised with an allow-list (`enshrined/svg-sanitize`).
  - Files are stored on a private disk and served through short-lived signed URLs.
- Rate limits: login, register and PDF export are rate-limited.

### 2.7 Contacts and recipient snapshots (as built in Phase 7)
- **A contact is someone the user invoices.** It has a type (individual or company), first and last name, company, display name, primary email plus up to 10 more addresses, phone, a structured billing address, tax ID, invoice defaults (currency, payment terms, tax rate) and private notes.
- **Only a name is required.** The display name is derived when it isn't given: the company for a company (or when there is no person's name), else the person's name. Every email is validated. A primary email is optional at this stage; Phase 8 requires one before an invoice can be emailed to the contact.
- **One writer keeps emails consistent.** `ContactWriter` stores every address in `contact_emails` (the primary flagged) and copies the primary to `contacts.primary_email` for searching and sorting. Extra addresses never repeat the primary.
- **Invoices hold a snapshot, never a live link to the details.** Choosing a contact copies its details into the invoice's `recipient_details` and sets `invoices.contact_id`. Editing or deleting the contact afterwards does not change any invoice. When the snapshot and the contact differ, the editor says so and offers "Use the contact's current details"; nothing updates on its own.
- **Contact defaults apply only to new invoices**, at the moment the contact is chosen: currency (with its decimal places), payment terms, and the tax rate on lines that have none.
- **Deleting is a soft delete.** The contact disappears from lists and pickers; invoices keep their link and their copy of the details, and the editor notes that the contact was deleted.
- **Duplicates are flagged, not blocked.** `GET /contacts/duplicates` matches on any email address or on the name or company, ignoring case. The form shows matches as you type.
- **CSV import** (`POST /contacts/import`, `mode=preview|import`): up to 1,000 rows, comma or semicolon separated, UTF-8 with or without a byte order mark, with common heading aliases. Each row passes the same rules as the form (`ContactFields`). Rows with errors and rows whose email (or, without an email, whose name) already exists, in the account or earlier in the file, are reported and skipped. The preview runs the same checks without saving.
- **Search:** the list searches name, first and last name, company and every email address. The global search (`Ctrl+K`) includes contacts.

### 2.8 Email delivery (as built in Phase 8)
- **Two ways to send.** Each account chooses the *Invoice Maker mail service* (the application's own mailer, `MAIL_MAILER`, sending from `MAIL_FROM_ADDRESS` with the user's name and reply-to) or *their own SMTP server* (host, port, STARTTLS or SSL, username, password, from address).
- **Credentials stay on the server.** The SMTP password is stored with Laravel's `encrypted` cast and is write-only: the API reports `smtp_password_set` and never returns the password. Leaving it out of a save keeps it; `clear_password` removes it.
- **No SSRF through SMTP settings.** `SmtpHostGuard` allows only the usual mail ports (25, 465, 587, 2525) and refuses hosts that are, or resolve to, private, loopback, link-local or reserved addresses. It runs when settings are saved and again before every send (`INVOICE_EMAIL_ALLOW_PRIVATE_SMTP_HOSTS` exists for local mail catchers only).
- **Test email.** `POST /settings/email/test` sends a short message right away with the saved settings and stores the result shown on the settings page.
- **Email templates** (`invoice_email_templates`) are separate from PDF templates. Every account starts with a *Standard* template (the brief's subject and message); exactly one template is the default; the last one cannot be deleted; *Restore* puts the standard wording back.
- **Placeholders** (`EmailPlaceholders`): `invoice_number`, `invoice_total`, `invoice_date`, `due_date` (or the payment terms, or "receipt"), `invoice_title`, `sender_name`, `recipient_name`, `recipient_company`, `payment_terms`. Substitution is plain text for known names only; unknown names are rejected on save and on send; nothing is executed; the subject is forced onto one line; the HTML email escapes everything.
- **Sending is queued and idempotent.** `POST /invoices/{id}/send` fills the placeholders from the saved invoice, stores the delivery as *queued* and dispatches `SendInvoiceEmail` after the transaction commits. The client sends one `idempotency_key` per composed email (unique per user), so a double click or a retried request returns the same delivery instead of a second email.
- **The job claims the email before sending.** Under a row lock it moves the delivery from *queued* to *sending*; a second copy of the job finds nothing to do. If an attempt dies mid-send, the next run finds it still *sending* and marks it failed with "it is not known whether the email went out", rather than risking a duplicate.
- **The PDF** is rendered from the saved invoice and attached from memory (no temporary files). If it cannot be rendered, the email is not sent and fails with that reason, so no email ever claims an attachment it lacks.
- **Failures** (`EmailFailure`): unreachable servers and 4xx replies are temporary and retried with back-off (`INVOICE_EMAIL_MAX_ATTEMPTS`, default 4; `INVOICE_EMAIL_BACKOFF`, default 60, 300, 900 seconds); refusals (5xx), bad credentials and configuration problems fail at once. Messages shown to the user are safe summaries; unexpected errors are logged and shown generically. A failed email can be retried by hand; only *failed* emails can be retried and only *queued* (or scheduled) ones canceled.
- **Statuses stay separate.** Deliveries are *pending* (scheduled, Phase 10), *queued*, *sending*, *sent* (accepted by the mail server), *delivered* (only with provider confirmation, which plain SMTP never gives), *failed* or *canceled*. Invoices are *draft*, *finalized*, *sent* or *canceled*: draft ↔ finalized; finalized → sent; any → canceled; canceled → draft. A successful email moves a draft or finalized invoice to *sent* without bumping its lock version, and a save from an editor that has not seen that yet keeps it sent. A failed email never touches the invoice.
- **Activity timeline** (`invoice_activity_logs`): created, edited (saves within 10 minutes fold into one entry), duplicated (on both invoices), status changed, PDF exported or generated for an email, email queued, sent, failed (with the reason), retried and canceled.
- **Running it.** Emails go out from the queue worker: `php artisan queue:work` (or `php artisan dev`, which starts one). Without a worker, emails stay *queued* and the UI says it is waiting for the worker after a minute. Deployments should run the worker under a process supervisor and watch the `failed_jobs` table and queue length.

### 2.9 Recurring invoices (as built in Phase 9)
- **A rule keeps its own copy of the content.** Making an invoice recurring snapshots its fields, line items, design and a `due_days` offset into `recurring_invoice_rules.invoice_config` (versioned by `config_version`). Later edits to that invoice, or to the rule, never touch each other. Contact and template changes reach the rule only when asked (`refresh_recipient`, `apply_template`). Every save checks that the content still makes a valid invoice, using the same rules as the invoice API, so a problem is reported when saving, not at the next run.
- **Schedules** (`RecurrenceSchedule`): daily, weekly, every two weeks, monthly, every two months, quarterly, every six months, yearly, or every *n* days, weeks, months or years. Runs happen at a local time in the rule's own time zone and keep that local time across daylight saving changes. Month-based steps use a chosen day of the month, or the start date's day, and fall back to the last day in shorter months (31 Jan → 28/29 Feb → 31 Mar). A schedule can end never, on a date, or after a number of invoices. Occurrence *k* is computed from the start date, never from the previous run, so rounding never drifts. A new or rescheduled rule starts at its next future date, and earlier dates are not made up.
- **Planning and generation are separate.** `recurring-invoices:dispatch` runs every minute (`withoutOverlapping`, `onOneServer`). For each due rule, `RecurringInvoicePlanner::catchUp` locks the rule, inserts one `recurring_invoice_runs` row per due date with `insertOrIgnore`, and moves `next_run_at` on. After downtime, missed dates are each made once, up to 12 per pass. A `GenerateRecurringInvoice` job is queued per run after commit.
- **Duplicates are impossible at three levels:**
  - a unique `(recurring_invoice_rule_id, scheduled_for)` on runs;
  - a unique `invoices.recurring_run_id`, so a run can only ever own one invoice;
  - the job claims its run under a lock, reuses an invoice already made for the run (even after a crash between steps), and takes locks in the order rule → run, so the scheduler and workers do not deadlock.

  The MySQL concurrency test runs six schedulers and then six workers on the same run in parallel, and gets exactly one invoice per date.
- **Numbering** goes through the existing `InvoiceNumberService`, so every generated invoice gets the next number in the user's sequence. The invoice date is the local date of the occurrence, and the due date is that date plus `due_days`.
- **Statuses.** Rules are *active*, *paused*, *completed* (reached its end) or *canceled*. Runs are *pending*, *running*, *succeeded*, *failed* or *skipped* (paused or deleted when its turn came). Resuming skips the dates missed while paused. *Make one now* creates a manual run without moving the schedule, and two clicks within a second are the same run. Only failed runs can be retried, and a run that made an invoice never runs again. Deleting a rule archives it (soft delete), and invoices it made are kept.
- **Automatic sending.** With `auto_send`, each generated invoice is emailed through the Phase 8 pipeline with the default email template and the idempotency key `recurring-run-{id}`, so a retried run never sends twice. If the recipient has no email, the run still succeeds and notes why nothing was sent. `requires_approval` is stored for Phase 10.
- **UI.**
  - *Automations → Recurring invoices* lists each rule's name, contact, frequency, next run, auto-send, status and last result, with pause/resume and *make one now*.
  - *Make recurring* in the invoice editor saves pending changes first. On the list, *New recurring invoice* picks the invoice to copy. Both show the next five run times as you edit the schedule.
  - The rule page edits the schedule and the content (contact link and refresh, recipient, currency, due days, payment terms, line items, notes). It offers pause, resume, duplicate (a paused copy), cancel and delete with confirmation, and a run history with each run's invoice, email status, error and retry. The history refreshes while a run or its email is still in progress.
- **Running it.** Generation needs both the scheduler and a queue worker: `php artisan schedule:work` in development, or a cron entry `* * * * * php artisan schedule:run` in production, plus `php artisan queue:work`. Without the scheduler no runs are planned; without the worker, runs stay *Waiting*.

### 2.10 Scheduled email automation (as built in Phase 10)
- **Scheduled emails.**
  - `POST /invoices/{id}/schedule-email` takes everything a send takes plus `send_at`: a moment with its offset, between 30 seconds and a year ahead. The browser converts the time chosen in the account's time zone.
  - The email is stored as *pending*. Its subject and message keep their placeholders (`subject_template`, `body_template`) and are filled in when it is released, so it carries the invoice's figures as they are when it goes out.
  - Until then it can be changed (`PUT /invoice-email-deliveries/{id}`), sent early (`POST …/send-now`) or canceled. Each of these, and the release itself, takes the delivery row under a lock and only acts on a pending email.
- **Releasing.** `invoice-emails:dispatch-scheduled` runs every minute (`withoutOverlapping`, `onOneServer`) and releases each due email through `InvoiceEmailService::releaseDue`. The locked status check means a doubled tick or two schedulers queue it once. From there the Phase 8 pipeline sends it: claim, PDF, send, retries with back-off, no automatic resend of an ambiguous send.
- **Invoice status Scheduled.**
  - Scheduling an email moves a draft or finalized invoice to *Scheduled*, and the delivery remembers the status before (`invoice_status_before`).
  - Sending moves it to *Sent*.
  - Canceling the email, or its final failure, moves it back to the remembered status, unless another email for it is still scheduled.
  - A user can only cancel a scheduled invoice by hand. Canceling an invoice cancels its pending and queued emails.
  - An editor that has not seen the change keeps the newer status (`InvoiceStatus::supersedes`), as it already did for Sent.
- **Review before sending.** A recurring invoice set to *review* (`auto_send` with `requires_approval`) makes each invoice as a draft and marks the run `approval_status = awaiting`. The user is notified, and the invoice waits in *Automated sending*.
  - `POST /recurring-invoices/runs/{run}/approve` queues the email, or schedules it with `send_at`, using the run's own idempotency key `recurring-run-{id}`, so approving twice never sends twice.
  - `…/dismiss` keeps the invoice as a draft without emailing it.
  - The UI offers *Email it automatically*, *Make it for review, email after I approve* and *Only make a draft*.
- **Emailing on finalize** (Settings › Automation, off by default).
  - When the user moves an invoice from draft to finalized, `SendOnFinalize` runs after the save commits. It schedules the email `finalize_send_delay` minutes later (default 10, so it can still be stopped), or queues it at once when the delay is 0.
  - The key `finalized-{invoice id}` means each invoice is sent this way at most once. Saving a draft never sends.
- **Grace period.** `catch_up_days` (default 30): when the scheduler was down, missed recurring dates older than this are skipped and recorded, instead of producing late invoices. The 12-per-pass limit still applies.
- **Automation history** (`automation_events`, `AutomationLog`) records every outcome without the user present, each with its rule, run, invoice and email:
  - invoice generated, generation failed or skipped;
  - review requested, approved or dismissed;
  - automated email scheduled, queued, sent, failed or not sent (with the reason).

  `GET /automations/history` filters by outcome (success, failure, waiting, info).
- **Notifications.** Laravel database notifications (`AutomationAlert`, queued after commit): an invoice ready for review, a failed recurring run, a failed or unsendable automated email. Each links to where it can be fixed: the rule, Emails filtered to failures, or Automated sending.
  - Settings choose review and failure notifications, and whether they are also emailed to the account.
  - The header bell shows the unread count (`GET /notifications`, mark one or all read).
- **Monitoring.** Both dispatch commands leave a heartbeat in the cache. `GET /automations/status` reports:
  - whether the scheduler has run in the last 3 minutes;
  - how long the oldest job has waited (more than 2 minutes means no worker);
  - the number of failed jobs.

  Automation pages show a warning naming the command to start when either is stopped. Deployments should also watch `failed_jobs`, the queue length and the scheduler's heartbeat.
- **Time zone.** Settings › Automation stores the account's time zone; until it is saved, the browser's is suggested. Send times are chosen and shown in it. New recurring invoices start in it, and the history and scheduled lists use it.
- **UI.**
  - *Invoices › Scheduled*.
  - *Automations › Automated sending*: review queue with an approval dialog showing recipient, amount and attachment, with send now or schedule; scheduled emails with change, send now and cancel, each confirmed; the automatic triggers.
  - *Automations › Automation history*.
  - *Settings › Automation*.
  - The email dialog's *Send now / Schedule* choice, with the time in the review step.
  - The notification bell.
  - All modules sit under one parent menu (*Invoice Maker*), and its child menu lists every section.

### 2.11 Production hardening (as built in Phase 11)
- **No job is handed to a second worker while it runs.**
  - `retry_after` is now 240 seconds for the database, Redis and Beanstalkd queues. It used to be 90, while an email job may run up to 180 seconds, so a slow mail server could have the same email handed to a second worker.
  - The email job also leaves alone an email another attempt marked "sending" less than `SENDING_GRACE_SECONDS` (210) ago.
  - An email "sending" for longer than that belonged to an attempt that died. It is marked failed as "not known whether it went out" and never resent automatically.
- **Lost jobs are recovered.** `automations:recover` runs every five minutes:
  - It re-queues recurring runs and emails saved without ever being attempted for 15 minutes (the process died between the commit and the queue push, or the queue was cleared).
  - It marks emails stuck in "sending" for 30 minutes as failed, with a notification.

  Only never-attempted work is re-queued, so retries waiting out their back-off are not doubled. Re-queuing is safe because every job claims its work under a lock.
- **Health check for monitoring.** `php artisan automations:health` exits 1 when:
  - the scheduler has not run in 3 minutes;
  - a job has waited more than 2 minutes;
  - failed jobs exceed `--max-failed`.

  `--json` prints the details. The same status is at `GET /automations/status` and in the app's warnings, which now also appear on Emails and Recurring invoices.
- **`php artisan dev`** now also starts `schedule:work`, next to the server, queue listener and Vite.
- **Tests added:**
  - *Authorization matrix:* walks every API route. Without a token, all but sign-in, registration and the two signed file links answer 401. With another account's token, every route that names a record answers 403 or 404 and changes nothing.
  - *Reliability:* a tampered rule cannot use another account's contact; a duplicate attempt leaves an email being sent alone; an abandoned send is not resent; recovery re-queues lost work once; the queue giving up fails a run or a scheduled email with a notification and restores the invoice; `retry_after` exceeds job timeouts.
  - *Time zones:* New York keeps 09:00 local across the end of daylight saving (13:00 then 14:00 UTC); an invoice made at UTC+14 is dated by the local calendar.
  - *Health command* exit codes.
  - *Multi-page attachment* (PDF group, real headless Chrome): an 80-line invoice is emailed through the real job and mail transport, and the attached PDF has every page and every line exactly once.
  - *MySQL concurrency:* six parallel dispatchers queue each due scheduled email once; six parallel approvals of one review queue one email; twelve workers on six runs of three schedules give six invoices with six distinct numbers.

## 3. Data model (Phase 1)

| Table | Key columns |
|---|---|
| `users` | Laravel defaults plus `theme_brand`, `theme_custom_color`, `theme_mode` |
| `invoices` | `user_id`, `invoice_number`, `number_is_manual`, `status` (draft or finalized), `title`, `invoice_date`, `due_date`, `currency`, `decimal_places`, `tax_mode`, `invoice_discount_type`/`_value`, `discount_applies` (before_tax or after_tax), `extra_charges` JSON, `sender_details` JSON, `recipient_details` JSON, `reference_number`, `purchase_order_number`, `payment_terms`, `introduction`, `notes`, `terms`, `payment_instructions`, `footer_text`, `hidden_fields` JSON, `subtotal`, `discount_total`, `tax_total`, `extra_charges_total`, `grand_total`, `layout_config` JSON, `layout_version`, `template_id`, `duplicated_from_id`, `lock_version`, soft deletes. Unique on `(user_id, invoice_number)`. |
| `invoice_items` | `invoice_id`, `position`, `item_code`, `description`, `quantity`, `unit`, `unit_price`, `discount_type`, `discount_value`, `tax_rate`, `line_subtotal`, `line_discount`, `line_tax`, `line_total` |
| `invoice_templates` | `user_id` (null for built-in), `name`, `description`, `layout_config` JSON, `is_system`, `system_key` |
| `invoice_number_settings` | `user_id` (unique), `prefix`, `separator`, `segment`, `padding_length`, `suffix`, `reset_period`, `start_number` |
| `invoice_number_sequences` | `user_id`, `period_key`, `next_number`. Unique on `(user_id, period_key)`. |
| `account_settings` | One row per user: default currency, decimals, tax mode and rate, payment terms, `formatting` JSON, sender details (with logo), standard texts, duplication behaviour (Phase 2) |
| `assets` | `user_id`, `kind` (logo or signature), private `disk` and `path`, `mime_type`, `size`, `width`, `height`. Served only through expiring signed URLs (Phase 2). |
| `sticky_notes` | `user_id`, `title`, `body`, `color`, `is_pinned`, `pos_x`, `pos_y`. Used by the shell's notes feature. |
| `contacts` (Phase 7) | `user_id`, `contact_type` (individual or company), `first_name`, `last_name`, `company_name`, `display_name`, `primary_email` (copy of the primary row below), `phone`, `billing_address` JSON (line1, line2, city, region, postal_code, country), `tax_id`, `default_currency`, `default_payment_terms`, `default_tax_settings` JSON, `notes`, soft deletes. Indexed on `(user_id, display_name)`, `(user_id, primary_email)` and `(user_id, company_name)`. |
| `email_settings` (Phase 8) | `user_id` (unique), `provider` (system or smtp), `from_name`, `from_email`, `reply_to`, `smtp_host`, `smtp_port`, `smtp_encryption`, `smtp_username`, `smtp_password` (encrypted), last test time, result and error. |
| `invoice_email_templates` (Phase 8) | `user_id`, `name` (unique per user), `subject`, `body`, `is_default`. |
| `invoice_email_deliveries` (Phase 8) | `user_id`, `invoice_id`, `template_id`, `recipient_email`, `cc`/`bcc` JSON, rendered `subject` and `rendered_body`, `attach_pdf`, `status`, `scheduled_at`, `queued_at`, `sending_at`, `sent_at`, `delivered_at`, `failed_at`, `canceled_at`, `provider_message_id`, `attempt_count`, `last_error`, `idempotency_key`. Unique on `(user_id, idempotency_key)`; indexed on `(user_id, status)`, `(user_id, created_at)`, `(invoice_id, created_at)`. |
| `invoice_activity_logs` (Phase 8) | `user_id`, `invoice_id`, `event_type`, `description`, `metadata` JSON, `created_at`. Indexed on `(invoice_id, id)`. |
| `recurring_invoice_rules` (Phase 9) | `user_id`, `contact_id`, `template_id`, `source_invoice_id`, `name`, `invoice_config` JSON, `config_version`, `recurrence_type`, `recurrence_interval`, `schedule_config` JSON (time, day of month, custom unit), `timezone`, `start_at`, `end_at`, `end_after_count`, `next_run_at`, `last_run_at`, `generated_count`, `auto_send`, `requires_approval`, `status`, soft deletes. |
| `recurring_invoice_runs` (Phase 9) | `recurring_invoice_rule_id`, `user_id`, `scheduled_for`, `kind` (scheduled or manual), `invoice_id`, `email_delivery_id`, `status`, `attempt_count`, `started_at`, `completed_at`, `error_message`, `note`, `idempotency_key` (unique). Unique on `(recurring_invoice_rule_id, scheduled_for)`. |
| `automation_settings` (Phase 10) | `user_id` (unique), `timezone`, `send_on_finalize`, `finalize_send_delay` (minutes), `catch_up_days`, `notify_review`, `notify_failures`, `notify_by_email`. |
| `automation_events` (Phase 10) | `user_id`, `type`, `outcome` (success, failure, waiting, info), `recurring_invoice_rule_id`, `recurring_invoice_run_id`, `invoice_id`, `email_delivery_id`, `message`, `metadata` JSON, `created_at`. Indexed on `(user_id, id)` and `(user_id, outcome, id)`. |
| `notifications` (Phase 10) | Laravel's database notifications: `id` (uuid), `type`, `notifiable`, `data` (kind, title, message, url), `read_at`. |
| `contact_emails` (Phase 7) | `contact_id`, `email`, `label`, `is_primary`. Unique on `(contact_id, email)`. |

Phase 2 added `client_name` (copied from the recipient on save, so the list can search and sort by client) and `formatting` JSON to `invoices`. `invoices.tax_mode` decides how the line `tax_rate` values apply. `lock_version` gives optimistic concurrency: each save sends the version it started from, and a mismatch returns 409.

Later additions to `invoices`: `name` (a label for finding it in the list, never printed); in Phase 7, `contact_id` (nullable, set to null if the contact row is ever hard-deleted) with an index on `(user_id, contact_id, invoice_date)`; in Phase 9, `recurring_rule_id` and a unique `recurring_run_id` linking a generated invoice to the rule and run that made it.

## 4. Milestones

| Phase | Deliverables | Done when |
|---|---|---|
| **1. Foundation** | Sanctum token auth (register, login, logout, me, appearance), rate limits, all migrations, models, enums, factories, policies, sticky notes and search API, design.md and this plan | Feature tests for auth, ownership and validation pass, and the SPA can register and sign in against the API |
| **2. Invoice CRUD** | Invoice list (search, sort, paginate), invoice form, line items, calculation service (backend and frontend), numbering service and settings, manual override, general settings, logo upload | Calculation unit tests (tax-inclusive and tax-exclusive, discounts, rounding), numbering tests including a concurrency test on MySQL, CRUD and ownership tests |
| **3. Designer** | Page canvas, the bands and flow model, dnd-kit dragging, snapping, resizing, properties panel, layout schema validation and versioning, edit and preview toggle, undo and redo | Layout schema tests, component tests for the drag, snap and edit cycle; a saved layout reloads identically |
| **4. PDF** | Blade renderer, spatie/laravel-pdf, A4 and Letter in both orientations, multi-page, page numbers, download, preview and print, rate limits | PDF tests check text content and page count on single- and multi-page invoices; manual parity check against the canvas |
| **5. Duplication and templates** | Duplicate service (new number, dates per settings, original untouched), six built-in templates, saving, applying, renaming, restoring and deleting templates | Duplication test proves the original is unchanged and the copy is independent; applying a template keeps the invoice data |
| **6. Reliability and polish** | Debounced autosave with status, optimistic locking, draft recovery after reload, `beforeunload` guard, accessibility pass, responsive pass, end-to-end tests (Playwright) | All 18 acceptance criteria from the brief are checked off |
| **7. Contacts** ✅ | Contact CRUD with extra emails and a structured address, search, sort and pagination, invoice count and last invoice, duplicate warnings, CSV import with a row-by-row preview, a contact picker in the invoice editor, "Save as contact", new invoice from a contact, recipient snapshots | Contact, import, search and snapshot feature tests; unit tests for the form mapping and snapshot rules; end-to-end tests for every contact journey and for isolation between accounts |
| **8. Email delivery** ✅ | Email settings with private credentials and a test email, email templates with placeholders and preview, PDF attachments, queued sending, delivery history, retries, separate invoice and email statuses, invoice activity timeline | Tests for rendering and escaping placeholders, attachments, failures and retries, and that credentials never reach the SPA |
| **9. Recurring invoices** ✅ | Recurrence rules (daily to yearly, custom intervals, month-end rule, time zones), scheduler and queue jobs, numbering through the existing service, run history, idempotency | Tests that a run creates exactly one invoice per occurrence even when the scheduler runs twice or concurrently, and that each gets a unique number |
| **10. Scheduled email automation** ✅ | Scheduled sending, review-before-send mode, cancelling, failure recovery, automation history | Tests for scheduling, cancelling, approval and safe retries |
| **11. Production hardening** ✅ | Concurrency, queue failure, permission, time-zone and multi-page attachment tests; queue and scheduler monitoring notes | Every expansion acceptance criterion below is checked off |

## 5. Acceptance criteria traceability

| # | Criterion | Phase | Test |
|---|---|---|---|
| 1 | Create an invoice with sender and recipient | 2 | `InvoiceControllerTest` |
| 2 | Upload, place and resize a logo, and the PDF matches | 2, 3, 4 | `LogoUploadTest`, PDF position test |
| 3 | Move headers, style text, reorder blocks | 3 | Editor component tests |
| 4 | Line-item CRUD and reordering | 2 | `InvoiceItemsTest` and component tests |
| 5 | Calculations validated by the backend | 2 | `InvoiceCalculatorTest` |
| 6–7 | Preview matches the PDF; multi-page with nothing clipped | 4 | PDF page-count and content tests |
| 8–9 | Duplicating leaves the original unchanged and gives a new number | 5 | `DuplicateInvoiceTest` |
| 10–12 | Manual numbers, concurrency safety, clear conflict errors | 2 | `InvoiceNumberServiceTest` (MySQL group) |
| 13–14 | Custom templates; applying a template keeps the data | 5 | `InvoiceTemplateTest` |
| 15 | Draft recovery | 6 | End-to-end test |
| 16 | Responsive at all sizes | 6 | Playwright viewports |
| 17 | User isolation | 1 onwards | Ownership tests on every resource |
| 18 | Critical workflows have automated tests | All | CI runs `php artisan test` and `npm run test` |

## 6. Feature expansion acceptance criteria (Phases 7–11)

| # | Criterion | Phase | Test |
|---|---|---|---|
| 1 | Create, edit, search and manage contacts | 7 ✅ | `ContactControllerTest`, `ContactImportTest`, `contacts.e2e.ts` |
| 2 | Select a contact when creating an invoice | 7 ✅ | `contacts.e2e.ts` (picker, new invoice from a contact, save as contact) |
| 3 | Editing a contact never silently rewrites historical invoices | 7 ✅ | `InvoiceControllerTest::test_an_invoice_keeps_its_recipient_snapshot_when_the_contact_changes`, `contacts.e2e.ts` |
| 4 | Create recurring invoice schedules | 9 ✅ | `RecurringInvoiceTest::test_creates_a_recurring_invoice_from_an_invoice_and_plans_its_first_run`, `…test_validates_the_schedule_the_source_and_the_content`, `recurring.e2e.ts` (make recurring from the editor, edit, pause, resume, cancel, duplicate) |
| 5 | The scheduler generates invoices at the configured times | 9 ✅ | `RecurrenceScheduleTest` (month end, custom steps, end rules, time zones and daylight saving), `RecurringInvoiceTest::test_the_scheduler_makes_one_invoice_per_due_date_with_its_own_number_dates_and_totals`, `recurring.e2e.ts` (scheduler catch-up with the real queue worker) |
| 6 | Every generated invoice gets a unique number | 9 ✅ | `RecurringInvoiceTest::test_missed_dates_each_get_one_invoice_with_consecutive_numbers_up_to_a_limit` |
| 7 | Running the scheduler twice creates no duplicates | 9 ✅, 11 ✅ | `RecurringInvoiceConcurrencyTest` (MySQL group: parallel schedulers and workers), `RecurringInvoiceTest::test_a_run_never_makes_a_second_invoice_even_when_its_job_runs_again_or_after_a_crash`, `recurring.e2e.ts` (dispatch run twice). Phase 11: twelve parallel workers on six runs of three schedules, six parallel scheduled-email dispatchers, six parallel approvals (`AutomationConcurrencyTest`); lost-job recovery re-queues once (`ReliabilityTest`) |
| 8 | Choose automatic sending or manual approval | 10 ✅ | `AutomationTest::test_an_invoice_made_for_review_waits_and_is_emailed_once_when_approved`, `…test_an_approved_invoice_can_be_scheduled_and_a_review_can_be_dismissed`, `automation.e2e.ts` (review from a notification, approve) |
| 9 | Send an invoice PDF by email | 8 ✅ | `InvoiceEmailSendingTest`, `email.e2e.ts` (real queue worker, in-memory mailer) |
| 10 | Schedule an invoice email for later | 10 ✅ | `ScheduledEmailTest` (scheduling, time rules, release once by the dispatcher with current figures, edit and send early), `AutomationTest::test_finalizing_emails_the_invoice_once_after_the_chosen_delay`, `automation.e2e.ts` |
| 11 | Customize the email subject and message | 8 ✅ | `EmailSettingsAndTemplatesTest`, `email.e2e.ts` (templates, per-email edits, placeholders) |
| 12 | Cancel a scheduled email before it is sent | 10 ✅ | `ScheduledEmailTest::test_canceling_returns_the_invoice_to_its_status_and_canceling_the_invoice_cancels_its_emails`, `automation.e2e.ts` |
| 13 | View email attempts and failure reasons | 8 ✅ | `InvoiceEmailSendingTest` (failure classification), `email.e2e.ts` (Emails page, activity timeline) |
| 14 | Retry failed deliveries safely | 8 ✅, 10 ✅ | Only failed emails retry; a claimed or interrupted send is never repeated (`InvoiceEmailSendingTest`); retry after fixing settings (`email.e2e.ts`). A failed scheduled email restores the invoice's status and notifies the user with a link to retry (`ScheduledEmailTest::test_a_failed_scheduled_email_restores_the_invoice_and_tells_the_user`) |
| 15 | Invoice and email statuses stay independent | 8 ✅ | Failed emails leave the invoice alone; only a sent email marks it sent; status transition rules (`InvoiceEmailSendingTest`) |
| 16 | Credentials stay private and the email setup can be tested | 8 ✅ | Encrypted, write-only password and private-network refusal (`EmailSettingsAndTemplatesTest`, `email.e2e.ts`) |
| 17 | Every job and endpoint enforces authorization | 7–11 ✅ | Contacts: 404 for another account's contact on every endpoint, and invoices cannot reference another account's contact (`ContactControllerTest`, `InvoiceControllerTest`, `contacts.e2e.ts`). Email: deliveries, templates, sending and history answer 404 across accounts; settings are per account (`InvoiceEmailSendingTest`, `EmailSettingsAndTemplatesTest`, `email.e2e.ts`). Recurring: rules, runs and retries answer 404 across accounts, and a rule cannot copy another account's invoice (`RecurringInvoiceTest::test_recurring_invoices_and_their_runs_are_private_to_the_account`). Automation: scheduled emails, approvals, history and notifications answer 404 or empty across accounts (`ScheduledEmailTest::test_another_account_cannot_schedule_change_or_send_its_emails`, `AutomationTest`). Every route: `AuthorizationMatrixTest` (401 without a token; 403/404 and no change for another account). Jobs: a tampered rule cannot use another account's contact (`ReliabilityTest`) |
| 18 | Tests cover generation, numbering, duplicate prevention, attachments, email failures and authorization | 7–11 ✅ | Generation and numbering: `RecurringInvoiceTest`, `RecurrenceScheduleTest`, `ReliabilityTest` (time zones). Duplicate prevention: `RecurringInvoiceConcurrencyTest`, `AutomationConcurrencyTest`, `ScheduledEmailTest`. Attachments: `InvoiceEmailSendingTest`, `MultiPageAttachmentTest` (real multi-page PDF). Email failures: `InvoiceEmailSendingTest`, `ScheduledEmailTest`, `ReliabilityTest`. Authorization: `AuthorizationMatrixTest`. End to end: `email.e2e.ts`, `recurring.e2e.ts`, `automation.e2e.ts` |

## 7. Deployment and monitoring
- **Processes.** A web server (PHP-FPM) for the API, the SPA as static files, and two background processes:
  - **Queue worker:** `php artisan queue:work --timeout=200` under a process supervisor (systemd or Supervisor) that restarts it. Keep `--timeout` below the queue's `retry_after` (240) and above the longest job (180). Run `php artisan queue:restart` after each deploy.
  - **Scheduler:** a cron entry `* * * * * cd /path/to/api && php artisan schedule:run >> /dev/null 2>&1`. It runs `recurring-invoices:dispatch` and `invoice-emails:dispatch-scheduled` every minute and `automations:recover` every five. All three use `withoutOverlapping()->onOneServer()` and are safe to run on several servers, which needs a shared cache (database or Redis) for the locks.
- **Monitoring.**
  - Call `php artisan automations:health` from the monitoring system every few minutes and alert when it exits 1. Or poll `GET /api/v1/automations/status` as a signed-in user.
  - Watch the `failed_jobs` table (`php artisan queue:failed`; retry with `queue:retry`) and the queue length.
  - Watch the log for "Recovered automation work whose queue job was lost", which means jobs are going missing, and for "Recurring invoice skipped missed occurrences".
  - Users see failures in the app (notifications, Automation history, Emails) with a retry or fix path, so most problems are recoverable without the database.
- **Configuration.** `QUEUE_CONNECTION=database` (or Redis), `DB_QUEUE_RETRY_AFTER=240`, a real `MAIL_MAILER` for the Invoice Maker mail service, `FRONTEND_URL` for links in notification emails, and the PDF renderer (Node and Chrome or Edge) on the machine that runs the queue worker, since PDFs for emails are rendered there.
- **Tests in CI.** `php artisan test` (SQLite; PDF tests need Node and a Chromium browser), the MySQL group with `DB_CONNECTION=mysql DB_DATABASE=<test db> php artisan test --group=mysql`, `npm run test`, `npm run lint`, `npm run build`, and `npx playwright test` (starts its own API server, queue worker and Vite on separate ports, against the `_e2e` database).
