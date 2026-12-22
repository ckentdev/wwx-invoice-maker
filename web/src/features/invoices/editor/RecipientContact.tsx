import { zodResolver } from '@hookform/resolvers/zod'
import { Link2, Link2Off, RefreshCw, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { FormProvider, useForm, useFormContext, useWatch, type Path } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/feedback'
import { useContact, useCreateContact } from '@/features/contacts/api'
import { ContactFormFields } from '@/features/contacts/ContactFormFields'
import { ContactPicker } from '@/features/contacts/ContactPicker'
import { applyContactErrors, contactFromRecipient, contactSchema, toContactInput, type ContactFormValues } from '@/features/contacts/form'
import { contactPatch, differsFromContact } from '@/features/contacts/recipient'
import type { Contact } from '@/features/contacts/types'
import type { InvoiceFormValues } from './form'

export const RECIPIENT_EMAILS_LIST = 'recipient-contact-emails'

/**
 * Links the invoice to a contact. Choosing one copies its details into the recipient fields below; after that the
 * invoice keeps its own copy, so editing the contact later never changes this invoice unless the user asks for the
 * contact's current details here.
 */
export function RecipientContact({ isNew }: { isNew: boolean }) {
  const { control, getValues, setValue } = useFormContext<InvoiceFormValues>()
  const contactId = useWatch({ control, name: 'contact_id' })
  const recipient = useWatch({ control, name: 'recipient_details' })
  const linked = useContact(contactId)
  const [picking, setPicking] = useState(false)
  const [creating, setCreating] = useState<ContactFormValues | null>(null)

  const apply = (contact: Contact, applyDefaults: boolean) => {
    const patch = contactPatch(getValues(), contact, { applyDefaults })
    for (const [key, value] of Object.entries(patch)) setValue(key as Path<InvoiceFormValues>, value as never, { shouldDirty: true, shouldValidate: key === 'recipient_details' })
    setPicking(false)
  }
  const choose = (contact: Contact) => {
    apply(contact, isNew)
    toast.success(`Billing ${contact.display_name}`, { description: isNew ? 'Their details and invoice defaults were filled in.' : 'Their details were filled in.' })
  }
  const startCreate = (text?: string) => setCreating({ ...contactFromRecipient(getValues('recipient_details')), ...(text ? splitName(text) : {}) })

  const showPicker = contactId === null || picking

  return (
    <div className="space-y-2">
      {showPicker ? (
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <ContactPicker onSelect={choose} onCreate={startCreate} autoFocus={picking} />
          </div>
          {picking ? (
            <Button variant="ghost" onClick={() => setPicking(false)}>
              Cancel
            </Button>
          ) : (
            (recipient.name.trim() || recipient.company.trim()) && (
              <Button onClick={() => startCreate()}>
                <UserPlus aria-hidden />
                Save as contact
              </Button>
            )
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-canvas px-3 py-2 text-body-sm">
          <Link2 className="size-4 text-text-muted" aria-hidden />
          <span className="min-w-0 flex-1">
            {linked.data ? (
              <>
                Linked to{' '}
                <Link to={`/contacts/${linked.data.id}`} className="font-medium text-text underline-offset-2 hover:underline">
                  {linked.data.display_name}
                </Link>
              </>
            ) : linked.isError ? (
              'The linked contact was deleted. This invoice keeps its own copy of their details.'
            ) : (
              'Linked to a contact'
            )}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
            Change
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setValue('contact_id', null, { shouldDirty: true })}>
            <Link2Off aria-hidden />
            Unlink
          </Button>
        </div>
      )}

      {!showPicker && linked.data && differsFromContact(recipient, linked.data) && (
        <InlineAlert tone="info">
          <span className="flex flex-wrap items-center gap-2">
            The details below differ from {linked.data.display_name}’s saved contact. This invoice keeps its own copy until you choose otherwise.
            <Button size="sm" onClick={() => linked.data && apply(linked.data, false)}>
              <RefreshCw aria-hidden />
              Use the contact’s current details
            </Button>
          </span>
        </InlineAlert>
      )}

      {/* Lets the email field below suggest the contact's other saved addresses. */}
      {linked.data?.emails && (
        <datalist id={RECIPIENT_EMAILS_LIST}>
          {linked.data.emails.map((row) => (
            <option key={row.id} value={row.email} label={row.label ?? (row.is_primary ? 'Primary' : undefined)} />
          ))}
        </datalist>
      )}

      {creating && <NewContactDialog initial={creating} onClose={() => setCreating(null)} onCreated={(contact) => apply(contact, false)} />}
    </div>
  )
}

function splitName(text: string): Partial<ContactFormValues> {
  const [first, ...rest] = text.trim().split(/\s+/)
  return { first_name: first ?? '', last_name: rest.join(' ') }
}

/** Create a contact without leaving the invoice; the new contact is linked straight away. */
function NewContactDialog({ initial, onClose, onCreated }: { initial: ContactFormValues; onClose: () => void; onCreated: (contact: Contact) => void }) {
  const create = useCreateContact()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<ContactFormValues>({ resolver: zodResolver(contactSchema), defaultValues: initial })

  const save = form.handleSubmit(async (values) => {
    setError(null)
    try {
      const contact = await create.mutateAsync(toContactInput(values))
      toast.success(`${contact.display_name} added to your contacts`)
      onCreated(contact)
      onClose()
    } catch (failure) {
      setError(applyContactErrors(failure, form.setError))
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      title="New contact"
      description="Saved to your contacts and linked to this invoice."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={create.isPending} onClick={() => void save()}>
            Save contact
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form
          noValidate
          onSubmit={(event) => {
            // Keep this form's submit from also submitting the invoice form it sits beside.
            event.stopPropagation()
            void save(event)
          }}
          className="space-y-4"
        >
          {error && <InlineAlert tone="danger">{error}</InlineAlert>}
          <ContactFormFields compact />
        </form>
      </FormProvider>
    </Dialog>
  )
}
