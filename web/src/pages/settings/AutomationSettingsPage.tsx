import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { ErrorState, InlineAlert, PageLoader } from '@/components/ui/feedback'
import { Checkbox, Field, Input, Select } from '@/components/ui/form'
import { useAutomationSettings, useSaveAutomationSettings } from '@/features/automation/api'
import { HealthBanner } from '@/features/automation/HealthBanner'
import type { AutomationSettings } from '@/features/automation/types'
import { browserTimeZone, timeZones } from '@/features/recurring/schedule'
import { ApiError, errorMessage } from '@/lib/api'

export function AutomationSettingsPage() {
  const settings = useAutomationSettings()

  return (
    <div className="w-full max-w-3xl space-y-4">
      <div>
        <h1 className="text-headline-lg">Automation</h1>
        <p className="mt-1 text-body-md text-text-muted">Your time zone for send times, what sends invoices on its own, and when you are told about it.</p>
      </div>
      <HealthBanner />
      {settings.isPending ? <PageLoader /> : settings.isError ? <ErrorState error={settings.error} onRetry={() => void settings.refetch()} /> : <SettingsForm initial={settings.data} />}
    </div>
  )
}

function SettingsForm({ initial }: { initial: AutomationSettings }) {
  const save = useSaveAutomationSettings()
  // Until the settings are saved, suggest this browser's time zone rather than the stored default.
  const [values, setValues] = useState(() => ({ ...initial, timezone: initial.saved ? initial.timezone : browserTimeZone(), finalize_send_delay: String(initial.finalize_send_delay), catch_up_days: String(initial.catch_up_days) }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) => setValues((current) => ({ ...current, [key]: value }))

  const submit = () => {
    const next: Record<string, string> = {}
    if (!/^\d+$/.test(values.finalize_send_delay) || Number(values.finalize_send_delay) > 1440) next.finalize_send_delay = 'Use 0 to 1440 minutes.'
    if (!/^\d+$/.test(values.catch_up_days) || Number(values.catch_up_days) < 1 || Number(values.catch_up_days) > 365) next.catch_up_days = 'Use 1 to 365 days.'
    setErrors(next)
    if (Object.keys(next).length) return
    setFormError(null)
    save.mutate(
      {
        timezone: values.timezone,
        send_on_finalize: values.send_on_finalize,
        finalize_send_delay: Number(values.finalize_send_delay),
        catch_up_days: Number(values.catch_up_days),
        notify_review: values.notify_review,
        notify_failures: values.notify_failures,
        notify_by_email: values.notify_by_email,
      },
      {
        onSuccess: () => toast.success('Automation settings saved'),
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) setErrors(Object.fromEntries(Object.entries(error.errors).map(([key, messages]) => [key, messages[0]])))
          setFormError(errorMessage(error))
        },
      },
    )
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
      {!initial.saved && <InlineAlert tone="info">These are the defaults. Save them to use {values.timezone.replaceAll('_', ' ')} for send times.</InlineAlert>}

      <Card>
        <CardHeader title="Time zone" />
        <CardBody>
          <Field label="Time zone" error={errors.timezone} hint="Scheduled emails and the automation history are shown in this time zone, and new recurring invoices start in it.">
            <Select value={values.timezone} onChange={(event) => set('timezone', event.target.value)}>
              {timeZones(values.timezone).map((zone) => (
                <option key={zone} value={zone}>
                  {zone.replaceAll('_', ' ')}
                </option>
              ))}
            </Select>
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sending" />
        <CardBody className="space-y-4">
          <label className="flex items-start gap-2 text-body-md">
            <Checkbox className="mt-0.5" checked={values.send_on_finalize} onCheckedChange={(checked) => set('send_on_finalize', checked === true)} />
            <span>
              Email invoices to the client when I finalize them
              <span className="block text-body-sm text-text-muted">Uses your default email template with the PDF attached. Saving a draft never sends anything, and each invoice is sent this way only once.</span>
            </span>
          </label>
          {values.send_on_finalize && (
            <Field label="Wait before sending (minutes)" error={errors.finalize_send_delay} hint="Time to stop it in Automated sending. 0 sends at once." className="max-w-xs">
              <Input inputMode="numeric" value={values.finalize_send_delay} onChange={(event) => set('finalize_send_delay', event.target.value)} />
            </Field>
          )}
          <Field label="Make up missed recurring dates from the last (days)" error={errors.catch_up_days} hint="If the scheduler was stopped, dates older than this are skipped and recorded instead of making invoices late." className="max-w-xs">
            <Input inputMode="numeric" value={values.catch_up_days} onChange={(event) => set('catch_up_days', event.target.value)} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Notifications" />
        <CardBody className="space-y-3">
          <label className="flex items-center gap-2 text-body-md">
            <Checkbox checked={values.notify_review} onCheckedChange={(checked) => set('notify_review', checked === true)} />
            When an invoice is waiting for my review
          </label>
          <label className="flex items-center gap-2 text-body-md">
            <Checkbox checked={values.notify_failures} onCheckedChange={(checked) => set('notify_failures', checked === true)} />
            When an automated invoice or email fails
          </label>
          <label className="flex items-start gap-2 text-body-md">
            <Checkbox className="mt-0.5" checked={values.notify_by_email} onCheckedChange={(checked) => set('notify_by_email', checked === true)} />
            <span>
              Also email these notifications to me
              <span className="block text-body-sm text-text-muted">They always appear under the bell at the top of the page.</span>
            </span>
          </label>
        </CardBody>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save automation settings
        </Button>
      </div>
    </form>
  )
}
