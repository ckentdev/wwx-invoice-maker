import { CalendarClock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Spinner } from '@/components/ui/feedback'
import { Field, Input, Select } from '@/components/ui/form'
import { useSchedulePreview } from './api'
import { browserTimeZone, formatRunTime, FREQUENCIES, scheduleErrors, timeZones, toScheduleInput, usesDayOfMonth, type ScheduleState } from './schedule'

/** The schedule of a recurring invoice, with the next five run times shown as they will happen. */
export function ScheduleFields({ value, onChange, errors = {} }: { value: ScheduleState; onChange: (next: ScheduleState) => void; errors?: Partial<Record<keyof ScheduleState, string>> }) {
  const set = <K extends keyof ScheduleState>(key: K, next: ScheduleState[K]) => onChange({ ...value, [key]: next })
  const custom = value.recurrence_type === 'custom'

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Repeats" className={custom ? undefined : 'sm:col-span-2'}>
          <Select value={value.recurrence_type} onChange={(event) => set('recurrence_type', event.target.value as ScheduleState['recurrence_type'])}>
            {FREQUENCIES.map((frequency) => (
              <option key={frequency.value} value={frequency.value}>
                {frequency.label}
              </option>
            ))}
          </Select>
        </Field>
        {custom && (
          <Field label="Every" error={errors.interval}>
            <div className="flex gap-2">
              <Input inputMode="numeric" className="w-20" aria-label="Interval" value={value.interval} onChange={(event) => set('interval', event.target.value)} />
              <Select aria-label="Unit" value={value.unit} onChange={(event) => set('unit', event.target.value as ScheduleState['unit'])}>
                <option value="day">days</option>
                <option value="week">weeks</option>
                <option value="month">months</option>
                <option value="year">years</option>
              </Select>
            </div>
          </Field>
        )}
        <Field label="First date" error={errors.start_at}>
          <Input type="date" value={value.start_at} onChange={(event) => set('start_at', event.target.value)} />
        </Field>
        <Field label="Time" error={errors.time}>
          <Input type="time" value={value.time} onChange={(event) => set('time', event.target.value)} />
        </Field>
        {usesDayOfMonth(value) && (
          <Field label="Day of the month" hint="Months without this day use their last day.">
            <Select value={value.day_of_month} onChange={(event) => set('day_of_month', event.target.value)}>
              <option value="">Same as the first date</option>
              {Array.from({ length: 31 }, (_, index) => String(index + 1)).map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Time zone" className="sm:col-span-2" hint={value.timezone !== browserTimeZone() ? `Times below are in ${value.timezone}.` : undefined}>
          <Select value={value.timezone} onChange={(event) => set('timezone', event.target.value)}>
            {timeZones(value.timezone).map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ends">
          <Select value={value.ends} onChange={(event) => set('ends', event.target.value as ScheduleState['ends'])}>
            <option value="never">Never</option>
            <option value="date">On a date</option>
            <option value="count">After a number of invoices</option>
          </Select>
        </Field>
        {value.ends === 'date' && (
          <Field label="Last date" error={errors.end_at}>
            <Input type="date" min={value.start_at} value={value.end_at} onChange={(event) => set('end_at', event.target.value)} />
          </Field>
        )}
        {value.ends === 'count' && (
          <Field label="Number of invoices" error={errors.end_after_count}>
            <Input inputMode="numeric" value={value.end_after_count} onChange={(event) => set('end_after_count', event.target.value)} />
          </Field>
        )}
      </div>
      <UpcomingRuns value={value} />
    </div>
  )
}

/** The next run times for the schedule as it is being edited, asked for once typing pauses. */
function UpcomingRuns({ value }: { value: ScheduleState }) {
  const valid = Object.keys(scheduleErrors(value)).length === 0
  const key = valid ? JSON.stringify(toScheduleInput(value)) : null
  const [settled, setSettled] = useState(key)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(key), 400)
    return () => window.clearTimeout(timer)
  }, [key])
  const preview = useSchedulePreview(settled ? JSON.parse(settled) : null)

  return (
    <div className="rounded-md border border-border bg-canvas p-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-label-md">
        <CalendarClock className="size-4" aria-hidden />
        Next invoices
      </p>
      {!valid ? (
        <p className="text-body-sm text-text-muted">Fix the schedule to see when invoices are made.</p>
      ) : preview.isPending ? (
        <Spinner className="size-4" />
      ) : preview.isError ? (
        <p className="text-body-sm text-danger">This schedule could not be worked out. Check the dates.</p>
      ) : preview.data.length === 0 ? (
        <p className="text-body-sm text-text-muted">No more invoices: the schedule has ended.</p>
      ) : (
        <ol className="grid gap-x-6 gap-y-0.5 text-body-sm sm:grid-cols-2" aria-label="Next invoices">
          {preview.data.map((iso) => (
            <li key={iso} className="tabular-nums">
              {formatRunTime(iso, value.timezone)}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
