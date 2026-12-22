// "Search or jump to" (Ctrl K), adapted from dailywork-pro's components/layout/CommandPalette.tsx:
// search invoices and notes, run an action, or open any page.
import { useQuery } from '@tanstack/react-query'
import { Command } from 'cmdk'
import { Bookmark, CornerDownLeft, FilePlus2, FileText, Moon, Plus, StickyNote, Sun, Users, type LucideIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { openNotes } from '@/components/notes/StickyNotes'
import { Spinner } from '@/components/ui/feedback'
import { api } from '@/lib/api'
import { isDark, setTheme } from '@/lib/theme'
import { NAV_GROUPS, type NavGroup, type NavItem } from './navigation'
import { usePins } from './pins'

interface SearchResult {
  type: 'invoice' | 'contact' | 'note'
  id: number | string
  title: string
  subtitle: string | null
  link: string | null
}

const TYPES: { type: SearchResult['type']; label: string; icon: LucideIcon }[] = [
  { type: 'invoice', label: 'Invoices', icon: FileText },
  { type: 'contact', label: 'Contacts', icon: Users },
  { type: 'note', label: 'Notes', icon: StickyNote },
]

function useDebounced(value: string, delay: number): string {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function pages(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((group) => [...group.items, ...pages(group.children ?? [])])
}

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { pins } = usePins()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const term = useDebounced(search.trim(), 200)

  const { data: results = [], isFetching } = useQuery({
    queryKey: ['search', term],
    queryFn: ({ signal }) => api.get<{ data: SearchResult[] }>(`/search?q=${encodeURIComponent(term)}`, { signal }).then((r) => r.data),
    enabled: open && term.length >= 2,
    staleTime: 30_000,
  })

  const close = () => {
    onOpenChange(false)
    setSearch('')
  }
  const run = (action: () => void) => {
    close()
    action()
  }
  const searching = term.length >= 2
  const dark = isDark()

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade" />
        <DialogPrimitive.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-surface shadow-xl data-[state=open]:animate-in">
          <DialogPrimitive.Title className="sr-only">Search or jump to</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Search invoices and notes, or open a page.</DialogPrimitive.Description>
          <Command shouldFilter={!searching} loop className="flex flex-col">
            <div className="flex items-center border-b border-border px-3">
              <Command.Input
                value={search}
                onValueChange={setSearch}
                placeholder="Search invoices, notes, or jump to a page…"
                className="h-11 flex-1 bg-transparent text-sm text-text outline-none placeholder:text-text-muted"
              />
              {isFetching && <Spinner className="size-3.5" />}
            </div>
            <Command.List className="scrollbar-thin max-h-[55vh] overflow-y-auto p-1.5 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-text-muted [&_[cmdk-group-heading]]:uppercase">
              <Command.Empty className="px-3 py-6 text-center text-sm text-text-muted">{searching && !isFetching ? 'No results.' : 'Type at least two characters to search.'}</Command.Empty>

              {searching &&
                TYPES.map(({ type, label, icon: Icon }) => {
                  const items = results.filter((result) => result.type === type)
                  if (items.length === 0) return null
                  return (
                    <Command.Group key={type} heading={label}>
                      {items.map((result) => (
                        <PaletteItem key={`${result.type}-${result.id}`} value={`${result.type}-${result.id}`} onSelect={() => run(() => (result.link ? navigate(result.link) : openNotes()))}>
                          <Icon className="size-3.5 shrink-0 text-text-muted" />
                          <span className="min-w-0 flex-1 truncate">{result.title}</span>
                          {result.subtitle && <span className="max-w-[40%] truncate text-xs text-text-muted">{result.subtitle}</span>}
                        </PaletteItem>
                      ))}
                    </Command.Group>
                  )
                })}

              {!searching && (
                <>
                  <Command.Group heading="Actions">
                    <PaletteItem value="new invoice create" onSelect={() => run(() => navigate('/invoices/new'))}>
                      <FilePlus2 className="size-3.5 text-text-muted" />
                      <span className="flex-1">New invoice</span>
                    </PaletteItem>
                    <PaletteItem value="new sticky note write" onSelect={() => run(() => openNotes({ create: true }))}>
                      <Plus className="size-3.5 text-text-muted" />
                      <span className="flex-1">New note</span>
                    </PaletteItem>
                    <PaletteItem value="open sticky notes" onSelect={() => run(() => openNotes())}>
                      <StickyNote className="size-3.5 text-text-muted" />
                      <span className="flex-1">Open notes</span>
                    </PaletteItem>
                    <PaletteItem value="toggle theme dark light mode" onSelect={() => run(() => setTheme(dark ? 'light' : 'dark'))}>
                      {dark ? <Sun className="size-3.5 text-text-muted" /> : <Moon className="size-3.5 text-text-muted" />}
                      <span className="flex-1">{dark ? 'Switch to light mode' : 'Switch to dark mode'}</span>
                    </PaletteItem>
                  </Command.Group>
                  {pins.length > 0 && (
                    <Command.Group heading="Bookmarks">
                      {pins.map((pin) => (
                        <PaletteItem key={pin.to} value={`bookmark ${pin.label} ${pin.to}`} onSelect={() => run(() => navigate(pin.to))}>
                          <Bookmark className="size-3.5 text-text-muted" />
                          <span className="flex-1 truncate">{pin.label}</span>
                        </PaletteItem>
                      ))}
                    </Command.Group>
                  )}
                  <Command.Group heading="Go to">
                    {pages(NAV_GROUPS).map((page) => (
                      <PaletteItem key={page.to} value={`go ${page.label} ${page.to}`} onSelect={() => run(() => navigate(page.to))}>
                        <page.icon className="size-3.5 text-text-muted" />
                        <span className="flex-1">{page.label}</span>
                      </PaletteItem>
                    ))}
                  </Command.Group>
                </>
              )}
            </Command.List>
            <div className="flex items-center gap-3 border-t border-border px-3 py-1.5 text-[11px] text-text-muted">
              <span className="flex items-center gap-1">
                <CornerDownLeft className="size-3" /> open
              </span>
              <span>↑↓ navigate</span>
              <span>esc close</span>
            </div>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function PaletteItem({ value, onSelect, children }: { value: string; onSelect: () => void; children: ReactNode }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="flex h-8 cursor-default items-center gap-2 rounded px-2 text-sm text-text select-none data-[selected=true]:bg-surface-hover">
      {children}
    </Command.Item>
  )
}
