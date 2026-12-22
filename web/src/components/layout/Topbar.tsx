// Header bar, adapted from dailywork-pro's components/layout/Topbar.tsx.
import { Bookmark, ChevronRight, ChevronUp, FilePlus2, Menu, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { NotesButton } from '@/components/notes/StickyNotes'
import { NotificationsMenu } from '@/features/automation/NotificationsMenu'
import { Button } from '@/components/ui/button'
import { isDark, setTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { locate } from './navigation'
import { usePins } from './pins'

function useCrumbs(): { label: string; to?: string }[] {
  const { pathname } = useLocation()
  const found = locate(pathname)
  if (!found) return [{ label: 'Page not found' }]
  // A page named like its group ("Invoices › Invoices") shows the name once.
  const crumbs: { label: string; to?: string }[] = [...(found.group.label === found.item.label ? [] : [{ label: found.group.label }]), { label: found.item.label, to: found.item.to }]
  if (pathname !== found.item.to) crumbs.push({ label: pathname.endsWith('/new') ? 'New' : pathname.endsWith('/edit') ? 'Edit' : pathname.endsWith('/templates') ? 'Templates' : 'Details' })
  return crumbs
}

function BookmarkButton({ label }: { label: string }) {
  const { pathname, search } = useLocation()
  const { pins, toggle } = usePins()
  const to = `${pathname}${search}`
  const pinned = pins.some((pin) => pin.to === to)
  return (
    <Button aria-label={pinned ? 'Remove bookmark' : 'Bookmark this page'} title={pinned ? 'Remove bookmark' : 'Bookmark this page'} aria-pressed={pinned} onClick={() => toggle({ to, label })}>
      <Bookmark className={cn(pinned && 'fill-current text-primary')} />
      <span className="hidden md:inline">{pinned ? 'Bookmarked' : 'Bookmark'}</span>
    </Button>
  )
}

export function Topbar({ onMenu, onHide, onSearch }: { onMenu: () => void; onHide: () => void; onSearch: () => void }) {
  const crumbs = useCrumbs()
  // "Invoices", or "Invoices · Details" on a detail page, so bookmarks read well in the menu.
  const pageLabel =
    crumbs
      .slice(1)
      .map((crumb) => crumb.label)
      .join(' · ') ||
    crumbs[0]?.label ||
    'This page'
  const [dark, setDark] = useState(() => isDark())

  useEffect(() => {
    const sync = () => setDark(isDark())
    window.addEventListener('invoice-maker:theme', sync)
    return () => window.removeEventListener('invoice-maker:theme', sync)
  }, [])

  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <header className="flex h-13 shrink-0 items-center gap-3 border-b border-border bg-surface px-3 md:px-6">
      <Button size="icon" className="min-[900px]:hidden" aria-label="Open menu" onClick={onMenu}>
        <Menu />
      </Button>

      <nav className="flex min-w-0 items-center gap-1.5 text-text-muted" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          return (
            <span key={`${crumb.label}-${index}`} className={cn('flex min-w-0 items-center gap-1.5', !last && 'max-md:hidden')}>
              {index > 0 && <ChevronRight className="size-3.5 shrink-0 max-md:hidden" aria-hidden />}
              {crumb.to && !last ? (
                <Link to={crumb.to} className="truncate hover:text-text">
                  {crumb.label}
                </Link>
              ) : (
                <span className={cn('truncate', last && 'font-medium text-text')}>{crumb.label}</span>
              )}
            </span>
          )
        })}
      </nav>

      <span className="flex-1" />

      <button
        type="button"
        onClick={onSearch}
        className="hidden h-control shrink-0 items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap hover:bg-surface-hover md:inline-flex"
      >
        <Search className="size-4 text-text-muted" aria-hidden />
        <span className="hidden xl:inline">Search or jump to</span>
        <kbd className="rounded-sm border border-border px-1.5 text-[11px] text-text-muted">Ctrl K</kbd>
      </button>
      <Button size="icon" className="md:hidden" aria-label="Search" onClick={onSearch}>
        <Search />
      </Button>

      <BookmarkButton label={pageLabel} />

      <NotesButton />

      <NotificationsMenu />

      <Button aria-label={themeLabel} title={themeLabel} onClick={() => setTheme(dark ? 'light' : 'dark')}>
        {dark ? <Sun /> : <Moon />}
        <span className="hidden md:inline">{dark ? 'Light' : 'Dark'}</span>
      </Button>

      <Button variant="primary" asChild>
        <Link to="/invoices/new" aria-label="New invoice">
          <FilePlus2 />
          <span className="hidden sm:inline">New invoice</span>
        </Link>
      </Button>

      <Button size="icon" className="hidden min-[900px]:inline-flex" aria-label="Hide header" title="Hide header" onClick={onHide}>
        <ChevronUp />
      </Button>
    </header>
  )
}
