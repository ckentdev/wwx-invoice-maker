import { describe, expect, it } from 'vitest'
import { statusOptions } from '@/features/invoices/status'
import { waitingForWorker } from './DeliveryStatus'
import { insertAt, renderPlaceholders, renderSubject, unknownPlaceholders } from './placeholders'

const values = { invoice_number: 'INV-7', recipient_name: '{{sender_name}}', invoice_total: '$10.00' }

describe('email placeholders', () => {
  it('fills only known names, tolerating spaces, and never re-expands values', () => {
    expect(renderPlaceholders('Hi {{ recipient_name }}, {{invoice_number}} is {{invoice_total}} {{unknown}}', values)).toBe('Hi {{sender_name}}, INV-7 is $10.00 {{unknown}}')
  })

  it('keeps the subject on one line', () => {
    expect(renderSubject('Invoice {{invoice_number}}\r\nBcc: x@y.test ', values)).toBe('Invoice INV-7 Bcc: x@y.test')
  })

  it('lists unknown placeholders once', () => {
    expect(unknownPlaceholders('{{a}} {{invoice_number}} {{a}} {{B}}', ['invoice_number'])).toEqual(['a', 'B'])
  })

  it('inserts a placeholder over the selection and moves the cursor after it', () => {
    expect(insertAt('Hello world', 6, 11, 'recipient_name')).toEqual({ text: 'Hello {{recipient_name}}', cursor: 24 })
  })
})

describe('invoice status choices', () => {
  it('offers only the changes the server allows', () => {
    expect(statusOptions(null)).toEqual(['draft', 'finalized'])
    expect(statusOptions('draft')).toEqual(['draft', 'finalized', 'canceled'])
    expect(statusOptions('finalized')).toEqual(['finalized', 'draft', 'sent', 'canceled'])
    expect(statusOptions('sent')).toEqual(['sent', 'canceled'])
    expect(statusOptions('canceled')).toEqual(['canceled', 'draft'])
  })
})

describe('queue worker hint', () => {
  const queuedAt = '2026-10-27T10:00:00Z'
  const at = (seconds: number) => new Date(queuedAt).getTime() + seconds * 1000

  it('appears only for an email that has waited over a minute without a first attempt', () => {
    expect(waitingForWorker({ status: 'queued', queued_at: queuedAt, attempt_count: 0 }, at(30))).toBe(false)
    expect(waitingForWorker({ status: 'queued', queued_at: queuedAt, attempt_count: 0 }, at(90))).toBe(true)
    expect(waitingForWorker({ status: 'queued', queued_at: queuedAt, attempt_count: 1 }, at(90))).toBe(false)
    expect(waitingForWorker({ status: 'sent', queued_at: queuedAt, attempt_count: 1 }, at(90))).toBe(false)
  })
})
