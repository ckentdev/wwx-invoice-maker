import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Send, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm, useWatch, type Path } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { useAuth } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { ErrorState, InlineAlert, PageLoader } from '@/components/ui/feedback'
import { Field, Input, Select } from '@/components/ui/form'
import { LinkTabs, Segmented } from '@/components/ui/menu'
import { useEmailSettings, useSaveEmailSettings, useSendTestEmail } from '@/features/email/api'
import type { EmailSettings } from '@/features/email/types'
import { ApiError, errorMessage } from '@/lib/api'

const optionalEmail = z.union([z.literal(''), z.email('Enter a valid email address.')])

const schema = z
  .object({
    provider: z.enum(['system', 'smtp']),
    from_name: z.string().max(100),
    from_email: optionalEmail,
    reply_to: optionalEmail,
    smtp_host: z.string().max(255),
    smtp_port: z.string(),
    smtp_encryption: z.enum(['tls', 'ssl', 'none']),
    smtp_username: z.string().max(255),
    smtp_password: z.string().max(500),
  })
  .superRefine((values, ctx) => {
    if (values.provider !== 'smtp') return
    if (!values.smtp_host.trim()) ctx.addIssue({ code: 'custom', path: ['smtp_host'], message: 'Enter your mail server, e.g. smtp.example.com.' })
    if (!values.from_email) ctx.addIssue({ code: 'custom', path: ['from_email'], message: 'Enter the address emails are sent from.' })
  })

type Values = z.infer<typeof schema>

export const EMAIL_TABS = [
  { to: '/settings/email', label: 'Sending', end: true },
  { to: '/settings/email/templates', label: 'Templates' },
]

function toValues(settings: EmailSettings): Values {
  return {
    provider: settings.provider,
    from_name: settings.from_name ?? '',
    from_email: settings.from_email ?? '',
    reply_to: settings.reply_to ?? '',
    smtp_host: settings.smtp_host ?? '',
    smtp_port: String(settings.smtp_port ?? 587),
    smtp_encryption: settings.smtp_encryption ?? 'tls',
    smtp_username: settings.smtp_username ?? '',
    smtp_password: '',
  }
}

export function EmailSettingsPage() {
  const settings = useEmailSettings()
  if (settings.isPending) return <PageLoader />
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
  return <EmailSettingsForm settings={settings.data} />
}

function EmailSettingsForm({ settings }: { settings: EmailSettings }) {
  const { user } = useAuth()
  const save = useSaveEmailSettings()
  const test = useSendTestEmail()
  const [formError, setFormError] = useState<string | null>(null)
  const [testTo, setTestTo] = useState(user?.email ?? '')
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) })
  const provider = useWatch({ control, name: 'provider' })

  const persist = (values: Values, clearPassword = false) => {
    setFormError(null)
    const smtp = values.provider === 'smtp'
    save.mutate(
      {
        provider: values.provider,
        from_name: values.from_name.trim() || null,
        from_email: values.from_email || null,
        reply_to: values.reply_to || null,
        smtp_host: smtp ? values.smtp_host.trim() : null,
        smtp_port: smtp ? Number(values.smtp_port) : null,
        smtp_encryption: smtp ? values.smtp_encryption : null,
        smtp_username: smtp ? values.smtp_username.trim() || null : null,
        smtp_password: smtp && values.smtp_password ? values.smtp_password : null,
        clear_password: clearPassword,
      },
      {
        onSuccess: (saved) => {
          reset(toValues(saved))
          setTestResult(null)
          toast.success(clearPassword ? 'Saved password removed' : 'Email settings saved')
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            for (const [key, messages] of Object.entries(error.errors)) setError(key as Path<Values>, { message: messages[0] })
            setFormError('Some fields need attention.')
          } else {
            setFormError(errorMessage(error))
          }
        },
      },
    )
  }

  return (
    <div className="w-full max-w-4xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-lg">Email</h1>
          <p className="mt-1 text-body-md text-text-muted">How invoices are emailed to your clients.</p>
        </div>
        {settings.ready ? <Badge tone="success">Ready to send</Badge> : <Badge tone="warning">Setup incomplete</Badge>}
      </div>
      <LinkTabs tabs={EMAIL_TABS} />

      <form onSubmit={handleSubmit((values) => persist(values))} noValidate className="space-y-4">
        {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}
        <Card>
          <CardHeader title="Sending" />
          <div className="space-y-4 p-4">
            <Controller
              control={control}
              name="provider"
              render={({ field }) => (
                <Segmented
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: 'system', label: 'Invoice Maker mail service' },
                    { value: 'smtp', label: 'My own SMTP server' },
                  ]}
                />
              )}
            />
            {provider === 'system' ? (
              <p className="text-body-sm text-text-muted">
                Emails are sent from <span className="font-mono">{settings.system_from_address}</span> with your name, and replies go to your reply-to address. Nothing else to set up.
              </p>
            ) : (
              <p className="flex items-start gap-1.5 text-body-sm text-text-muted">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                Your password is stored encrypted and is never shown again, here or anywhere else. Only public mail servers on the usual mail ports can be used.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sender name" error={errors.from_name?.message} optional hint="Shown as who the email is from. Defaults to your account name.">
                <Input autoComplete="organization" placeholder={user?.name} {...register('from_name')} />
              </Field>
              {provider === 'smtp' && (
                <Field label="From address" error={errors.from_email?.message} required>
                  <Input type="email" autoComplete="email" {...register('from_email')} />
                </Field>
              )}
              <Field label="Reply-to address" error={errors.reply_to?.message} optional hint={provider === 'system' ? `Defaults to ${user?.email ?? 'your account email'}.` : undefined}>
                <Input type="email" autoComplete="email" {...register('reply_to')} />
              </Field>
            </div>
          </div>
        </Card>

        {provider === 'smtp' && (
          <Card>
            <CardHeader title="SMTP server" />
            <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Server" error={errors.smtp_host?.message} required className="sm:col-span-2">
                <Input autoComplete="off" placeholder="smtp.example.com" {...register('smtp_host')} />
              </Field>
              <Field label="Port" error={errors.smtp_port?.message}>
                <Select {...register('smtp_port')}>
                  <option value="587">587 (STARTTLS)</option>
                  <option value="465">465 (SSL)</option>
                  <option value="2525">2525</option>
                  <option value="25">25</option>
                </Select>
              </Field>
              <Field label="Security" error={errors.smtp_encryption?.message}>
                <Select {...register('smtp_encryption')}>
                  <option value="tls">STARTTLS</option>
                  <option value="ssl">SSL/TLS</option>
                  <option value="none">None</option>
                </Select>
              </Field>
              <Field label="Username" error={errors.smtp_username?.message} optional className="sm:col-span-2">
                <Input autoComplete="off" {...register('smtp_username')} />
              </Field>
              <Field
                label="Password"
                error={errors.smtp_password?.message}
                optional
                className="sm:col-span-2"
                hint={settings.smtp_password_set ? 'A password is saved. Type a new one to replace it.' : 'No password saved.'}
              >
                <Input type="password" autoComplete="new-password" placeholder={settings.smtp_password_set ? '••••••••' : undefined} {...register('smtp_password')} />
              </Field>
              {settings.smtp_password_set && (
                <div className="sm:col-span-2 lg:col-span-4">
                  <Button size="sm" variant="ghost" onClick={handleSubmit((values) => persist(values, true))}>
                    Remove the saved password
                  </Button>
                </div>
              )}
            </div>
          </Card>
        )}

        <div className="flex justify-end">
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!isDirty}>
            Save email settings
          </Button>
        </div>
      </form>

      <Card>
        <CardHeader title="Test email" />
        <div className="space-y-3 p-4">
          <p className="text-body-sm text-text-muted">Sends a short email right away with the saved settings{isDirty ? ' (save your changes first)' : ''}.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Send to" className="min-w-64 flex-1">
              <Input type="email" value={testTo} onChange={(event) => setTestTo(event.target.value)} />
            </Field>
            <Button
              loading={test.isPending}
              disabled={isDirty}
              onClick={() =>
                test.mutate(testTo.trim() || null, {
                  onSuccess: (result) => setTestResult(result),
                  onError: (error) => setTestResult({ ok: false, message: errorMessage(error) }),
                })
              }
            >
              <Send aria-hidden />
              Send test email
            </Button>
          </div>
          {testResult ? (
            <InlineAlert tone={testResult.ok ? 'info' : 'danger'}>{testResult.message}</InlineAlert>
          ) : (
            settings.last_tested_at && (
              <p className="flex items-center gap-1.5 text-body-sm text-text-muted">
                {settings.last_test_succeeded ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : null}
                Last test {new Date(settings.last_tested_at).toLocaleString()}: {settings.last_test_succeeded ? 'sent' : (settings.last_test_error ?? 'failed')}
              </p>
            )
          )}
        </div>
      </Card>
    </div>
  )
}
