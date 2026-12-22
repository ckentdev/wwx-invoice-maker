import { Search, UserPlus } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Spinner } from '@/components/ui/feedback'
import { cn } from '@/lib/utils'
import { useContacts } from './api'
import type { Contact } from './types'

/**
 * Search the user's contacts by name, company or email and pick one. A combobox: type to filter, arrow keys to
 * move, Enter to choose, Escape to close. The last option offers to create a contact from what was typed.
 */
export function ContactPicker({ onSelect, onCreate, autoFocus = false }: { onSelect: (contact: Contact) => void; onCreate?: (text: string) => void; autoFocus?: boolean }) {
  const id = useId()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [text])

  const results = useContacts({ q: query, sort: 'name', page: 1, perPage: 8 }, open)
  const contacts = results.data?.data ?? []
  const count = contacts.length + (onCreate ? 1 : 0)
  const listId = `${id}-list`
  const optionId = (index: number) => `${id}-option-${index}`

  const choose = (index: number) => {
    if (index < contacts.length) onSelect(contacts[index])
    else onCreate?.(text.trim())
    setOpen(false)
    setText('')
  }

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <input
        role="combobox"
        aria-label="Find a contact"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && count > 0 ? optionId(active) : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder="Find a contact by name, company or email"
        className="h-control w-full rounded-md border border-border bg-surface pr-3 pl-9 text-body-md transition-colors placeholder:text-text-muted hover:border-text-muted focus:border-primary focus:outline-2 focus:outline-offset-2 focus:outline-primary max-md:h-control-mobile"
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setText(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            if (count > 0) setActive((current) => (current + (event.key === 'ArrowDown' ? 1 : count - 1)) % count)
          } else if (event.key === 'Enter' && open && count > 0) {
            event.preventDefault()
            choose(active)
          } else if (event.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label="Contacts" className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-auto rounded-md border border-border bg-surface py-1 shadow-lg">
          {results.isPending && (
            <li className="flex items-center gap-2 px-3 py-2 text-body-sm text-text-muted" role="presentation">
              <Spinner className="size-3.5" />
              Searching…
            </li>
          )}
          {!results.isPending && contacts.length === 0 && (
            <li className="px-3 py-2 text-body-sm text-text-muted" role="presentation">
              {query ? `No contacts match “${query}”.` : 'No contacts yet.'}
            </li>
          )}
          {contacts.map((contact, index) => (
            <li
              key={contact.id}
              id={optionId(index)}
              role="option"
              aria-selected={active === index}
              className={cn('cursor-pointer px-3 py-1.5', active === index && 'bg-surface-hover')}
              // Choose before the input's blur closes the list.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span className="block truncate text-body-md font-medium">{contact.display_name}</span>
              <span className="block truncate text-body-sm text-text-muted">{[contact.company_name !== contact.display_name ? contact.company_name : null, contact.primary_email].filter(Boolean).join(' · ') || 'No email'}</span>
            </li>
          ))}
          {onCreate && (
            <li
              id={optionId(contacts.length)}
              role="option"
              aria-selected={active === contacts.length}
              className={cn('flex cursor-pointer items-center gap-2 border-t border-border px-3 py-2 text-body-md text-primary', active === contacts.length && 'bg-surface-hover')}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(contacts.length)}
              onClick={() => choose(contacts.length)}
            >
              <UserPlus className="size-4" aria-hidden />
              {text.trim() ? `Add “${text.trim()}” as a new contact` : 'Add a new contact'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
