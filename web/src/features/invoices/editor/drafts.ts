// Unsaved editor changes kept in this browser, so a refresh, crash or closed tab does not lose work. A draft is
// a convenience copy only: the server stays the source of truth, and a draft is offered back, never applied
// silently. Storage can be unavailable (private mode, blocked site data), so every access is guarded.
import type { InvoiceFormValues } from './form'

export interface InvoiceDraft {
  values: InvoiceFormValues
  savedAt: string
  /** The invoice's lock_version when the draft was taken; differs if the invoice was saved since. */
  baseLockVersion: number | null
}

const PREFIX = 'invoice-maker.draft'

/** One draft per user and invoice; unsaved new invoices share the "new" slot. */
export function draftKey(userId: number, invoiceId: number | null): string {
  return `${PREFIX}.${userId}.${invoiceId ?? 'new'}`
}

export function readDraft(key: string): InvoiceDraft | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const draft = JSON.parse(raw) as InvoiceDraft
    return draft && typeof draft === 'object' && draft.values && typeof draft.savedAt === 'string' ? draft : null
  } catch {
    return null
  }
}

export function writeDraft(key: string, draft: InvoiceDraft): void {
  try {
    localStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Storage full or blocked: the editor still works, only recovery is unavailable.
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing to clear.
  }
}

/** Whether a draft holds anything the form does not already show. */
export function draftDiffers(draft: InvoiceDraft, values: InvoiceFormValues): boolean {
  return JSON.stringify(draft.values) !== JSON.stringify(values)
}
