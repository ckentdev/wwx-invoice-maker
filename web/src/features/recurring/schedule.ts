// The schedule form's state and how it maps to the API. Pure, so it is easy to test.
import type { RecurrenceType, RecurrenceUnit, RecurringRule, ScheduleInput } from './types'

export interface ScheduleState {
  recurrence_type: RecurrenceType
  interval: string
  unit: RecurrenceUnit
  time: string
  /** '' means the start date's day. */
  day_of_month: string
  timezone: string
  start_at: string
  ends: 'never' | 'date' | 'count'
  end_at: string
  end_after_count: string
}

export const FREQUENCIES: { value: RecurrenceType; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'every_two_weeks', label: 'Every two weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'every_two_months', label: 'Every two months' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'every_six_months', label: 'Every six months' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Custom interval' },
]

/** Whether the schedule repeats by months or years, where the day of the month matters. */
export function usesDayOfMonth(state: Pick<ScheduleState, 'recurrence_type' | 'unit'>): boolean {
  return ['monthly', 'every_two_months', 'quarterly', 'every_six_months', 'yearly'].includes(state.recurrence_type) || (state.recurrence_type === 'custom' && (state.unit === 'month' || state.unit === 'year'))
}

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export function timeZones(current: string): string[] {
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return zones.includes(current) ? zones : [current, ...zones]
}

export function defaultSchedule(today: string, timezone = browserTimeZone()): ScheduleState {
  return { recurrence_type: 'monthly', interval: '1', unit: 'month', time: '09:00', day_of_month: '', timezone, start_at: today, ends: 'never', end_at: '', end_after_count: '12' }
}

export function scheduleFromRule(rule: RecurringRule): ScheduleState {
  return {
    recurrence_type: rule.recurrence_type,
    interval: String(rule.recurrence_interval || 1),
    unit: rule.unit ?? 'month',
    time: rule.time,
    day_of_month: rule.day_of_month ? String(rule.day_of_month) : '',
    timezone: rule.timezone,
    start_at: rule.start_at,
    ends: rule.end_at ? 'date' : rule.end_after_count ? 'count' : 'never',
    end_at: rule.end_at ?? '',
    end_after_count: rule.end_after_count ? String(rule.end_after_count) : '12',
  }
}

export function toScheduleInput(state: ScheduleState): ScheduleInput {
  const custom = state.recurrence_type === 'custom'
  return {
    recurrence_type: state.recurrence_type,
    recurrence_interval: custom ? Number(state.interval) : null,
    unit: custom ? state.unit : null,
    time: state.time,
    day_of_month: usesDayOfMonth(state) && state.day_of_month ? Number(state.day_of_month) : null,
    timezone: state.timezone,
    start_at: state.start_at,
    end_at: state.ends === 'date' ? state.end_at : null,
    end_after_count: state.ends === 'count' ? Number(state.end_after_count) : null,
  }
}

/** Problems to fix before saving, by field. */
export function scheduleErrors(state: ScheduleState): Partial<Record<keyof ScheduleState, string>> {
  const errors: Partial<Record<keyof ScheduleState, string>> = {}
  if (state.recurrence_type === 'custom' && !/^\d+$/.test(state.interval)) errors.interval = 'Enter a whole number.'
  else if (state.recurrence_type === 'custom' && (Number(state.interval) < 1 || Number(state.interval) > 365)) errors.interval = 'Use 1 to 365.'
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(state.time)) errors.time = 'Use a time such as 09:00.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(state.start_at)) errors.start_at = 'Pick the first date.'
  if (state.ends === 'date' && !(state.end_at >= state.start_at)) errors.end_at = 'The end date cannot be before the start date.'
  if (state.ends === 'count' && !(/^\d+$/.test(state.end_after_count) && Number(state.end_after_count) >= 1 && Number(state.end_after_count) <= 1000)) errors.end_after_count = 'Use 1 to 1000.'
  return errors
}

/** A run time in the schedule's time zone, e.g. "Nov 1, 2026, 9:00 AM". */
export function formatRunTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso))
}
