# Invoice Maker: Design System

This document describes the visual system, the editor layout, the components, the interactions and the responsive behaviour of Invoice Maker. The frontend lives in `web/`. Its shell and components were carried over from an earlier app and stripped down to what an invoice tool needs. Anything new should be built from these pieces, not alongside them.

## 1. Principles

- **A document editor, not a dashboard.** The invoice is the main object on screen. The interface around it is quiet: white and light-grey surfaces, dark text, one accent colour.
- **Keep common actions in view.** Save state, undo and redo, preview and export always sit in the editor toolbar. On the invoice list, row actions are visible on hover and focus, not hidden behind a menu.
- **Prefer inline editing to dialogs.** Fields, line items and text blocks are edited where they sit. Dialogs are only for destructive confirmations and for choices that replace content, such as applying a template over a custom layout.
- **What you see is what exports.** Edit and preview modes render the same document model as the PDF. Editor-only chrome never reaches the document.

## 2. Tokens

All tokens are CSS variables in [`web/src/index.css`](web/src/index.css). Tailwind v4 exposes them through `@theme`. Components use the token classes and never raw colours.

| Group | Tokens | Notes |
|---|---|---|
| Surfaces | `canvas`, `surface`, `surface-hover`, `overlay` | `canvas` is the light-grey workspace. `surface` is panels and the page. |
| Text | `text`, `text-muted` | Body text must meet a contrast ratio of at least 4.5:1 on `surface`. |
| Lines | `border` | 1px borders. Use a shadow only for floating layers such as menus, dialogs and the page sheet. |
| Accent | `primary`, `primary-hover`, `primary-subtle`, `on-primary` | Set per account from Settings → Appearance (`lib/brand.ts`). |
| Status | `danger`, `warning`, plus the `Badge` tones `neutral`, `info`, `success`, `warning`, `danger` | `Draft` is neutral and `Finalized` is success. |
| Type scale | `headline-lg`, `headline-md`, `body-md`, `body-sm`, `label-md` | The UI font is Instrument Sans. Codes and numbers use JetBrains Mono. |
| Sizing | `control` 34px, `control-mobile`, `sidebar` 244px, `rail` 56px, `modal` 560px | Touch targets are `control-mobile` below 900px. |

Dark mode applies a `.dark` class to the interface only. **The invoice page always renders in its own document colours**, because an invoice is a printed artefact.

## 3. Application shell

```
┌────┬──────────────┬───────────────────────────────────────────────┐
│Rail│ Context nav  │ Topbar: breadcrumb · search · bookmark · notes│
│    │ Invoices     │        · 🔔 · theme · [New invoice]           │
│ ▦  │  All invoices├───────────────────────────────────────────────┤
│    │  Scheduled … │ Page content                                  │
│    │ Contacts     │                                               │
│    │  All contacts│                                               │
│    │ Automations  │                                               │
│    │  Recurring   │                                               │
│    │  Sending     │                                               │
│    │  History     │                                               │
│    │ Settings     │                                               │
│    │  Numbering   │                                               │
│    │  General     │                                               │
│ 👤 │  Appearance  │                                               │
└────┴──────────────┴───────────────────────────────────────────────┘
```

- **Rail** (`WorkspaceRail`): one parent menu, *Invoice Maker*, plus the menu toggle and the account menu. Its child menu lists every module as a section: Invoices (All invoices, Create invoice, Drafts, Scheduled, Sent, Emails, Templates), Contacts (All contacts, Add contact), Automations (Recurring invoices, Automated sending, Automation history) and Settings (Numbering, Email, Automation, General, Appearance).
- **Context nav** (`ContextNav`): every section with its pages, plus bookmarked pages. It can be collapsed on desktop, and below 900px it becomes an off-canvas drawer.
- **Topbar**: breadcrumb, Ctrl/Cmd+K search, bookmark, sticky notes, the notification bell (unread count; invoices ready for review and automation failures, each linking to where to act), theme toggle and the primary **New invoice** action. It can be hidden on desktop.
- **Mobile** (below 900px): a bottom tab bar (Invoices, Templates, Contacts, Settings, More), with the full menu in a drawer.
- The navigation is defined in one place: [`web/src/components/layout/navigation.ts`](web/src/components/layout/navigation.ts).

## 4. Screens

### Invoice list (`/invoices`)
- A compact table, not cards. Columns: Number (monospace), Client, Invoice date, Due date, Total (right-aligned, in the invoice's currency), Updated (relative time) and Actions.
- The toolbar holds search (`SearchInput`) and a sort control, with pagination in the footer.
- Row actions are Open, Preview, Duplicate, Download PDF and Delete. Delete asks for confirmation through `ConfirmDialog`.
- Empty state: "No invoices yet" with a **Create invoice** button (`EmptyState`). Loading uses `SkeletonRows`, and errors use `ErrorState` with a retry.

### Invoice editor (`/invoices/:id`)
```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Invoices  INV-2026-0001 [Draft]  Saved ✓ │ ↶ ↷ │ 100% ▾ │ A4 ▾ │ Edit|Preview │ Save │ Export PDF │
├────────────┬───────────────────────────────────────────┬─────────────┤
│ Tools      │                                           │ Properties  │
│ ─ Elements │        ┌───────────────────────┐          │ (selected   │
│ ─ Layout   │        │      invoice page     │          │  element)   │
│ ─ Style    │        │   (fixed mm sheet)    │          │             │
│ ─ Page     │        └───────────────────────┘          │ Content tab │
│            │             page 1 / 2                    │ Style tab   │
└────────────┴───────────────────────────────────────────┴─────────────┘
```
- **Left panel (tools)** has four tabs: **Elements** (blocks you can add or show again), **Layout** (block order, show and hide), **Style** (document fonts and colours) and **Page** (size, orientation, margins, page numbers).
- **Centre**: the invoice sheet at its true size in millimetres, scaled by zoom. Its printable area is outlined while editing. Pages stack vertically, with page navigation underneath.
- **Right panel (properties)**: context-sensitive controls for the selected element. A **Content** tab holds the element's fields; a **Style** tab holds font, size, weight, colour, alignment, padding, background and border.
- **Data entry** (sender, recipient, invoice details, line items, notes) is done inline on the canvas, and also through Content panels so it stays reachable on phones.
- **Edit mode** shows hover outlines, a selection frame with resize handles, alignment guides and snapping. **Preview mode** hides all of them and shows exactly what will export.
- **Save status** is shown next to the title: *Saving…*, *Saved*, *Unsaved changes* or *Save failed* (with a retry).

### Templates (`/templates`)
- A grid of thumbnail previews, built-in templates first and then the user's own.
- Actions: Apply to a new invoice, Duplicate, Rename (inline), Delete (custom templates only) and Restore (built-in).

### Contacts (`/contacts`, `/contacts/new`, `/contacts/:id`) — Phase 7
- **List**: a compact table (name, company, email, phone, invoice count, last invoice) with search across names, company and every email, sorting and pagination. Row actions: new invoice for the contact, edit, delete. **Import CSV** opens a dialog that checks every row and shows its result before importing the valid ones.
- **Contact page**: the form (individual or company, names, display name, primary and extra emails, phone, billing address, tax ID, invoice defaults, private notes) beside an Invoices card with the count, last invoice date and the invoices addressed to the contact. Possible duplicates are flagged as you type.
- **In the invoice editor**, the "Bill to" section starts with a contact picker (search by name, company or email, or add a new contact). Choosing a contact copies its details into the fields below and links it; the invoice keeps that copy. When the contact's saved details later differ, a note offers "Use the contact's current details". Unlinked recipients can be saved as a contact in place.

### Email — Phase 8
- **Send dialog** (the **Email** button in the invoice editor and on each invoice row): *To* (pre-filled from the invoice, with the linked contact's other addresses one click away), optional CC and BCC, template, subject, message and *Attach the invoice PDF*. **Review email** shows the recipient, subject, amount, attachment and the filled-in message; **Send now** queues it, and the dialog follows it until it is sent or fails (with **Retry**).
- **Emails** (`/emails`): every invoice email with invoice, recipient, subject, scheduled and sent times and status, filterable by status, date range, recipient and invoice number; retry and cancel in the row; a detail dialog shows the message, copies, attempts and the failure reason.
- **Invoice editor**: the header shows the invoice status (Finalized, Sent, Canceled); **Activity** opens a drawer with the invoice's emails (retry or cancel) and its timeline. The status field only offers allowed changes.
- **Invoice lists**: *Drafts* and *Sent* views; the latest email's status shows beside the invoice status when it is on its way or failed.
- **Settings › Email** has two tabs. *Sending*: the mail service or your own SMTP server, sender name, from and reply-to addresses, a write-only password, and a test email. *Templates*: the account's email templates with clickable placeholders, a live preview with sample values, set as default, restore the standard wording, delete.

### Recurring invoices (`/automations/recurring`, `/automations/recurring/:id`) — Phase 9
- **List**: a table of name, contact, how often it repeats, next invoice (in the rule's time zone), auto-send, status and last result, filterable by status. Row actions: pause or resume, and make one now. **New recurring invoice** opens the setup dialog with an invoice picker first.
- **Make recurring** (in the invoice editor's toolbar, which saves pending changes first, or from the list): name, how often, first date, time, day of the month (months without it use their last day), time zone, how it ends, and *Email each invoice to the client*. A **Next invoices** box shows the next five run times as the schedule is edited. Creating it opens the rule page.
- **Rule page**: the status and a one-line summary ("Monthly on day 31 at 09:00 (Asia/Manila)"), with Pause or Resume, Make one now, Duplicate, Cancel schedule and Delete (both confirmed). Below:
  - a **Schedule** card;
  - an **Invoice content** card: client (linked contact with *Update details from contact*, or link one), currency, due days, payment terms, line items and notes;
  - a **Runs** table: date, result, the invoice made (linked), its email status, the failure reason and Retry for failed runs. It refreshes while a run or its email is still in progress.

  Unsaved changes show a bar at the bottom with Discard and Save changes. An ended schedule says so and points to Duplicate.

### Automated sending, history and scheduled emails — Phase 10
- **Email dialog**: a *When* choice, *Send now* or *Schedule*, with a date and time in the account's time zone (default 09:00 tomorrow). The review step shows when it goes out, and *Schedule email* confirms with the time and a link to Automated sending. The invoice shows as **Scheduled** until the email is sent, canceled or fails.
- **Invoices › Scheduled**: invoices with an email waiting for its time.
- **Automations › Automated sending**: a warning when the scheduler or queue worker is not running, then three cards:
  - *Waiting for your review*: invoice, recurring invoice, client, amount and when it was made. **Review** opens a dialog with the recipient, amount and attachment, a *Send now / Schedule* choice, *Approve and send* (or *schedule*), *Open invoice*, and *Keep as draft, don't email*.
  - *Scheduled emails*: send time, invoice, recipient and what started it. Change, send now and cancel are each confirmed.
  - *Automatic sending*: the finalize trigger's state and where the other triggers are set.
- **Automations › Automation history**: time, outcome badge (Done, Failed, Needs you, Info), what happened, the recurring invoice and the invoice, filterable by outcome.
- **Recurring invoices**: *When an invoice is made* is a choice of three: email it automatically, make it for review and email after approval, or only make a draft. Runs waiting for review show a **Review** button.
- **Emails**: a *Scheduled* status filter, and *Change* and *Send now* on scheduled rows.
- **Background work warnings** (Phase 11): Automated sending, Automation history, Recurring invoices, Emails and Settings › Automation show a warning, naming the command to start, when the scheduler has not run in 3 minutes or no queue worker is taking jobs.

### Settings
- **Numbering**: prefix, padding, year or month segment, reset period and next number, with a live preview of the next number (for example `INV-2026-0003`).
- **General**: default currency, locale, date and number formats, payment terms, sender details and logo.
- **Automation**: time zone; *Email invoices to the client when I finalize them* with a wait in minutes; how many days of missed recurring dates to make up; notifications for reviews and failures, and whether to email them too.
- **Appearance**: the accent colour and default light/dark mode for the interface.

## 5. Component inventory

Use these before writing new markup.

| Need | Component | File |
|---|---|---|
| Buttons (primary, accent, secondary, ghost, danger, link; xs/sm/md/icon; `loading`; `asChild`) | `Button` | `components/ui/button.tsx` |
| Form controls with label, error and hint wiring | `Field`, `Input`, `Textarea`, `Select`, `Checkbox`, `SearchInput`, `TagInput` | `components/ui/form.tsx` |
| Dialogs and drawers | `Dialog`, `ConfirmDialog`, `Drawer` | `components/ui/dialog.tsx` |
| Menus, tooltips, tabs, segmented toggles | `DropdownMenu`, `MenuItem`, `Popover`, `Tooltip`, `Tabs`, `LinkTabs`, `Segmented` | `components/ui/menu.tsx` |
| Feedback | `Spinner`, `Saving`, `Skeleton(Rows)`, `EmptyState`, `ErrorState`, `PageLoader`, `InlineAlert`, toasts (`sonner`) | `components/ui/feedback.tsx` |
| Containers and status | `Card`, `CardHeader`, `Badge` | `components/ui/card.tsx`, `badge.tsx` |

Components still to build, each in its own file under `components/`:
- `DataTable`: a sortable header, keyboard-focusable rows and a pagination footer.
- `MoneyInput` and `NumberInput`: decimal-safe, locale-aware editing.
- The editor primitives: `PageSheet`, `SelectionFrame`, `SnapGuides`, `PropertiesPanel`.

## 6. Interaction rules

- **Forms** use React Hook Form with a Zod schema. The API's 422 messages are mapped onto the matching fields; anything left over appears in an `InlineAlert` above the form.
- **Icon-only buttons** always have an `aria-label` and a `Tooltip`.
- **Focus**: every interactive element shows a visible focus ring, and the canvas can be operated from the keyboard:
  - Tab moves between blocks.
  - Arrow keys nudge the selected block by 1mm, or 5mm with Shift.
  - Delete hides the selected block.
  - Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes.
- **Line items**: Tab moves across a row and then to the next row. Enter on the last row adds a new one. Numeric inputs select their contents on focus and accept the locale's decimal separator.
- **Destructive actions**: deleting an invoice or template, replacing a layout and resetting a layout always ask for confirmation. Removing a line item can be undone with Undo instead.
- **Motion**: only fades and short slides (`animate-fade`, `animate-in`). No decorative animation.
- **Unsaved work**: autosave runs after a debounce. If changes are still pending, a `beforeunload` warning appears. The last unsaved draft is kept in browser storage and offered back after a reload.

## 7. Responsive behaviour

| Width | Shell | Editor |
|---|---|---|
| 1280px and up | Rail, context nav and topbar | Tools, canvas and properties all visible |
| 900–1279px | Rail and collapsible context nav | Tools and properties become toggleable side drawers; the canvas fits to width |
| Below 900px | Bottom tab bar and menu drawer | The canvas fits to width and the tools and properties open as bottom sheets. Dragging is disabled; blocks are reordered with move up/down buttons and positioned with the Properties fields. All data entry stays available. |

The invoice table drops the Updated and Due date columns below 768px and keeps Number, Client, Total and Actions.

## 8. Invoice document styling

- **Page sizes**: A4 (210 × 297mm) and US Letter (215.9 × 279.4mm), portrait or landscape, with margins set in millimetres.
- **Document fonts** come from a curated list of embeddable families (Inter, Source Serif, IBM Plex Sans, Lora, Roboto Mono and others). The same font files are used on screen and in the PDF.
- **Colours** on the document are chosen per template and per element. They are separate from the interface accent colour.
- **Money** is formatted with `Intl.NumberFormat`, using the invoice's currency and locale settings. The stored values are never reformatted.
