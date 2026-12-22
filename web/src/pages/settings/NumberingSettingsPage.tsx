import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch, type Path } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { ErrorState, InlineAlert, PageLoader } from '@/components/ui/feedback'
import { Field, Input, Select } from '@/components/ui/form'
import { useNumberPreview, useNumberSettings, useSaveNumberSettings } from '@/features/invoices/api'
import type { NumberFormat, NumberSettings } from '@/features/invoices/types'
import { ApiError, errorMessage } from '@/lib/api'

const AFFIX = /^[A-Za-z0-9#/._-]*$/
const affixMessage = 'Use letters, numbers and # / . _ - only.'

const schema = z.object({
  prefix: z.string().max(20).regex(AFFIX, affixMessage),
  separator: z.enum(['', '-', '/', '.', '_']),
  segment: z.enum(['none', 'year', 'year_month']),
  padding_length: z.string(),
  suffix: z.string().max(20).regex(AFFIX, affixMessage),
  reset_period: z.enum(['never', 'yearly', 'monthly']),
  start_number: z.string().regex(/^[1-9]\d{0,11}$/, 'Use a whole number from 1.'),
  next_number: z.string().regex(/^[1-9]\d{0,11}$/, 'Use a whole number from 1.'),
})

type Values = z.infer<typeof schema>

function toValues(settings: NumberSettings): Values {
  return {
    prefix: settings.prefix ?? '',
    separator: (settings.separator ?? '') as Values['separator'],
    segment: settings.segment,
    padding_length: String(settings.padding_length),
    suffix: settings.suffix ?? '',
    reset_period: settings.reset_period,
    start_number: String(settings.start_number),
    next_number: String(settings.next_number),
  }
}

function toFormat(values: Values): NumberFormat {
  return {
    prefix: values.prefix,
    separator: values.separator,
    segment: values.segment,
    padding_length: Number(values.padding_length),
    suffix: values.suffix || null,
    reset_period: values.reset_period,
    start_number: Number(values.start_number) || 1,
  }
}

export function NumberingSettingsPage() {
  const settings = useNumberSettings()
  if (settings.isPending) return <PageLoader />
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
  return <NumberingForm settings={settings.data} />
}

function NumberingForm({ settings }: { settings: NumberSettings }) {
  const save = useSaveNumberSettings()
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty, dirtyFields },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: toValues(settings) })

  // Preview the format as it is edited, without saving; debounced so typing does not flood the API.
  const watched = useWatch({ control }) as Values
  const [previewFormat, setPreviewFormat] = useState<NumberFormat>(() => toFormat(toValues(settings)))
  useEffect(() => {
    const parsed = schema.safeParse(watched)
    if (!parsed.success) return
    const timer = window.setTimeout(() => setPreviewFormat(toFormat(parsed.data)), 250)
    return () => window.clearTimeout(timer)
  }, [watched])
  const preview = useNumberPreview(isDirty ? previewFormat : null)
  const shown = isDirty ? preview.data : settings.next_preview

  const submit = handleSubmit((values) => {
    setFormError(null)
    save.mutate(
      { ...toFormat(values), ...(dirtyFields.next_number ? { next_number: Number(values.next_number) } : {}) },
      {
        onSuccess: (saved) => {
          reset(toValues(saved))
          toast.success('Numbering saved')
        },
        onError: (error) => {
          if (error instanceof ApiError && error.isValidation) {
            for (const [key, messages] of Object.entries(error.errors)) setError(key as Path<Values>, { message: messages[0] })
            return
          }
          setFormError(errorMessage(error))
        },
      },
    )
  })

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-4xl space-y-4">
      <div>
        <h1 className="text-headline-lg">Invoice numbering</h1>
        <p className="mt-1 text-body-md text-text-muted">How new invoices are numbered. You can still type any number on an invoice; automatic numbering skips numbers already in use.</p>
      </div>

      <Card>
        <CardHeader title="Next invoice number" actions={isDirty ? <Badge tone="warning">Unsaved</Badge> : undefined} />
        <div className="flex flex-wrap items-center gap-4 p-4">
          <p className="font-mono text-headline-lg tracking-tight" aria-live="polite">
            {shown ?? '…'}
          </p>
          {isDirty && <span className="text-body-sm text-text-muted">Preview with your changes</span>}
        </div>
      </Card>

      {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

      <Card>
        <CardHeader title="Format" />
        <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Prefix" error={errors.prefix?.message} hint="e.g. INV">
            <Input className="font-mono" autoComplete="off" {...register('prefix')} />
          </Field>
          <Field label="Separator">
            <Select {...register('separator')}>
              <option value="-">Hyphen ( - )</option>
              <option value="/">Slash ( / )</option>
              <option value=".">Period ( . )</option>
              <option value="_">Underscore ( _ )</option>
              <option value="">None</option>
            </Select>
          </Field>
          <Field label="Date segment">
            <Select {...register('segment')}>
              <option value="year">Year (2026)</option>
              <option value="year_month">Year and month (202610)</option>
              <option value="none">None</option>
            </Select>
          </Field>
          <Field label="Minimum digits" hint="Pads with zeros, e.g. 0001.">
            <Select {...register('padding_length')}>
              {Array.from({ length: 10 }, (_, index) => index + 1).map((length) => (
                <option key={length} value={String(length)}>
                  {length} ({'1'.padStart(length, '0')})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Suffix" error={errors.suffix?.message} optional>
            <Input className="font-mono" autoComplete="off" {...register('suffix')} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Counting" />
        <div className="grid gap-4 p-4 sm:grid-cols-3">
          <Field label="Restart numbering" hint="Each period starts again at the starting number.">
            <Select {...register('reset_period')}>
              <option value="never">Never</option>
              <option value="yearly">Every year</option>
              <option value="monthly">Every month</option>
            </Select>
          </Field>
          <Field label="Starting number" error={errors.start_number?.message} hint="Where a new period begins.">
            <Input inputMode="numeric" {...register('start_number')} />
          </Field>
          <Field label="Next number" error={errors.next_number?.message} hint="Change this to continue from another system.">
            <Input inputMode="numeric" {...register('next_number')} />
          </Field>
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={!isDirty} onClick={() => reset(toValues(settings))}>
          Reset
        </Button>
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!isDirty}>
          Save numbering
        </Button>
      </div>
    </form>
  )
}
