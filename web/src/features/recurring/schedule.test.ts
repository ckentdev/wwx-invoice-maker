import { describe, expect, it } from 'vitest'
import { defaultSchedule, formatRunTime, scheduleErrors, scheduleFromRule, toScheduleInput, usesDayOfMonth, type ScheduleState } from './schedule'
import type { RecurringRule } from './types'

function state(overrides: Partial<ScheduleState> = {}): ScheduleState {
  return { ...defaultSchedule('2026-10-27'), timezone: 'Asia/Manila', ...overrides }
}

describe('recurring schedule form', () => {
  it('starts monthly from today at 9:00 and never ends', () => {
    expect(defaultSchedule('2026-10-27')).toMatchObject({ recurrence_type: 'monthly', start_at: '2026-10-27', time: '09:00', ends: 'never' })
  })

  it('sends the interval and unit only for a custom interval', () => {
    expect(toScheduleInput(state())).toMatchObject({ recurrence_type: 'monthly', recurrence_interval: null, unit: null })
    expect(toScheduleInput(state({ recurrence_type: 'custom', interval: '10', unit: 'day' }))).toMatchObject({ recurrence_interval: 10, unit: 'day' })
  })

  it('sends the day of the month only when the schedule repeats by months or years', () => {
    expect(toScheduleInput(state({ day_of_month: '31' })).day_of_month).toBe(31)
    expect(toScheduleInput(state({ recurrence_type: 'weekly', day_of_month: '31' })).day_of_month).toBeNull()
    expect(toScheduleInput(state({ recurrence_type: 'custom', unit: 'week', day_of_month: '31' })).day_of_month).toBeNull()
    expect(usesDayOfMonth({ recurrence_type: 'custom', unit: 'year' })).toBe(true)
  })

  it('sends only the chosen ending', () => {
    expect(toScheduleInput(state({ ends: 'date', end_at: '2027-10-27' }))).toMatchObject({ end_at: '2027-10-27', end_after_count: null })
    expect(toScheduleInput(state({ ends: 'count', end_at: '2027-10-27', end_after_count: '6' }))).toMatchObject({ end_at: null, end_after_count: 6 })
    expect(toScheduleInput(state({ end_at: '2027-10-27' }))).toMatchObject({ end_at: null, end_after_count: null })
  })

  it('reports problems before saving', () => {
    expect(scheduleErrors(state())).toEqual({})
    expect(scheduleErrors(state({ recurrence_type: 'custom', interval: '0' }))).toHaveProperty('interval')
    expect(scheduleErrors(state({ recurrence_type: 'custom', interval: 'x' }))).toHaveProperty('interval')
    expect(scheduleErrors(state({ time: '25:00' }))).toHaveProperty('time')
    expect(scheduleErrors(state({ ends: 'date', end_at: '2026-10-01' }))).toHaveProperty('end_at')
    expect(scheduleErrors(state({ ends: 'count', end_after_count: '0' }))).toHaveProperty('end_after_count')
  })

  it('reads a saved rule back into the form', () => {
    const rule = { recurrence_type: 'custom', recurrence_interval: 3, unit: 'week', time: '08:30', day_of_month: null, timezone: 'Europe/London', start_at: '2026-11-02', end_at: null, end_after_count: 4 } as RecurringRule
    const form = scheduleFromRule(rule)
    expect(form).toMatchObject({ interval: '3', unit: 'week', day_of_month: '', ends: 'count', end_after_count: '4' })
    expect(toScheduleInput(form)).toMatchObject({ recurrence_interval: 3, unit: 'week', time: '08:30', timezone: 'Europe/London', end_after_count: 4 })
  })

  it('shows run times in the schedule’s own time zone', () => {
    // 01:00 UTC is 09:00 in Manila.
    expect(formatRunTime('2026-11-01T01:00:00Z', 'Asia/Manila')).toMatch(/9:00/)
  })
})
