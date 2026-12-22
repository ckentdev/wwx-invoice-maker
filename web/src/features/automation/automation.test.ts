import { describe, expect, it } from 'vitest'
import { statusOptions } from '@/features/invoices/status'
import { deliveryInput, deliveryMode } from '@/features/recurring/DeliveryModeField'
import { defaultSendTime, isoToZoned, sendTimeError, zonedToIso } from './time'

describe('send times in the account’s time zone', () => {
  it('turns a wall-clock time in a zone into the moment it names', () => {
    expect(zonedToIso('2026-11-03T09:00', 'Asia/Manila')).toBe('2026-11-03T01:00:00.000Z')
    expect(zonedToIso('2026-11-03T09:00', 'UTC')).toBe('2026-11-03T09:00:00.000Z')
    expect(zonedToIso('not a time', 'UTC')).toBeNull()
  })

  it('follows daylight saving changes', () => {
    // New York is UTC−4 in summer and UTC−5 in winter.
    expect(zonedToIso('2026-07-01T09:00', 'America/New_York')).toBe('2026-07-01T13:00:00.000Z')
    expect(zonedToIso('2026-12-01T09:00', 'America/New_York')).toBe('2026-12-01T14:00:00.000Z')
  })

  it('shows a moment as the wall-clock time in a zone, and back', () => {
    expect(isoToZoned('2026-11-03T01:00:00Z', 'Asia/Manila')).toBe('2026-11-03T09:00')
    expect(isoToZoned(zonedToIso('2026-03-29T10:30', 'Europe/London')!, 'Europe/London')).toBe('2026-03-29T10:30')
  })

  it('defaults to 09:00 tomorrow in the zone', () => {
    // 23:30 UTC on 27 October is already 28 October in Manila, so tomorrow there is the 29th.
    expect(defaultSendTime('Asia/Manila', new Date('2026-10-27T23:30:00Z'))).toBe('2026-10-29T09:00')
    expect(defaultSendTime('UTC', new Date('2026-10-27T23:30:00Z'))).toBe('2026-10-28T09:00')
  })

  it('accepts only times from a minute to a year ahead', () => {
    const now = new Date('2026-10-27T08:00:00Z')
    expect(sendTimeError('2026-10-28T09:00', 'UTC', now)).toBeNull()
    expect(sendTimeError('2026-10-27T07:00', 'UTC', now)).toBe('Choose a time in the future.')
    expect(sendTimeError('2027-12-01T09:00', 'UTC', now)).toBe('Choose a time within the next year.')
    expect(sendTimeError('', 'UTC', now)).toBe('Choose a date and time.')
  })
})

describe('recurring delivery modes', () => {
  it('maps the choice to automatic sending and approval', () => {
    expect(deliveryInput('draft')).toEqual({ auto_send: false, requires_approval: false })
    expect(deliveryInput('auto')).toEqual({ auto_send: true, requires_approval: false })
    expect(deliveryInput('review')).toEqual({ auto_send: true, requires_approval: true })
    for (const mode of ['draft', 'auto', 'review'] as const) expect(deliveryMode(deliveryInput(mode))).toBe(mode)
  })
})

describe('scheduled invoices', () => {
  it('can only be canceled by hand; sending or canceling the email moves them on', () => {
    expect(statusOptions('scheduled')).toEqual(['scheduled', 'canceled'])
    expect(statusOptions('finalized')).not.toContain('scheduled')
  })
})
