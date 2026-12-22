import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input } from '@/components/ui/form'
import { useNumberPreview } from '@/features/invoices/api'
import type { Invoice } from '@/features/invoices/types'
import { useDuplicateInvoice } from '@/features/templates/api'
import { ApiError, errorMessage } from '@/lib/api'
import { todayIso } from '@/lib/utils'

/**
 * Duplicate an invoice into a new draft. The number defaults to the next automatic one and can be typed instead.
 * `prepare` runs first (the editor uses it to save pending changes) and returns the invoice id to copy.
 */
export function DuplicateInvoiceDialog({ open, onOpenChange, invoiceNumber, prepare, onDuplicated, note }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoiceNumber: string
  prepare: () => Promise<number | null> | number | null
  onDuplicated: (copy: Invoice) => void
  note?: string
}) {
  const duplicate = useDuplicateInvoice()
  const [number, setNumber] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const preview = useNumberPreview(open ? { invoice_date: todayIso() } : null)

  const close = (next: boolean) => {
    if (!next) {
      setNumber('')
      setError(null)
    }
    onOpenChange(next)
  }

  const submit = async () => {
    setError(null)
    setBusy(true)
    try {
      const id = await prepare()
      if (id === null) return
      const copy = await duplicate.mutateAsync({ id, invoiceNumber: number.trim() || null, today: todayIso() })
      close(false)
      onDuplicated(copy)
    } catch (failure) {
      setError(failure instanceof ApiError && failure.isValidation ? (failure.errors.invoice_number?.[0] ?? failure.message) : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={`Duplicate ${invoiceNumber}`}
      description="Creates a new draft with the same client, lines, text and design. The original is not changed."
      size="sm"
      footer={
        <>
          <Button onClick={() => close(false)}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void submit()}>
            Duplicate
          </Button>
        </>
      }
    >
      <Field label="Number for the copy" error={error ?? undefined} hint={`Leave empty to use the next number${preview.data ? ` (${preview.data})` : ''}.`}>
        <Input className="font-mono" autoFocus autoComplete="off" placeholder={preview.data} value={number} onChange={(event) => setNumber(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void submit()} />
      </Field>
      {note && <p className="text-body-sm text-text-muted">{note}</p>}
    </Dialog>
  )
}
