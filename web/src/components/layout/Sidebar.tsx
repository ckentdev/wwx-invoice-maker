// Workspace rail + context navigation, adapted from dailywork-pro's components/layout/Sidebar.tsx:
// the same widths, colors, active markers, app header and user menu.
import { Bookmark, LogOut, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Sun, SwatchBook, X } from 'lucide-react'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthProvider'
import { LogoMark } from '@/components/brand/Logo'
import { DropdownMenu, MenuItem, MenuLabel, MenuSeparator, Tooltip } from '@/components/ui/menu'
import { getThemeChoice, setTheme, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { locate, NAV_GROUPS, type NavGroup, type NavItem } from './navigation'
import { usePins } from './pins'

const SUBMENU_KEY = 'invoice-maker.sidebar.submenu'

interface NavMenuValue {
  groups: NavGroup[]
  activeId: string
  openGroup: (id: string) => void
  submenuOpen: boolean
  toggleSubmenu: () => void
}

const NavMenuContext = createContext<NavMenuValue | null>(null)

function useNavMenu() {
  const value = useContext(NavMenuContext)
  if (!value) throw new Error('Navigation is unavailable')
  return value
}

export function NavMenuProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const groups = NAV_GROUPS
  const routeGroup = locate(pathname, groups)?.root.id ?? groups[0].id
  const [opened, setOpened] = useState<{ id: string; path: string } | null>(null)
  const [submenuOpen, setSubmenuOpen] = useState(() => {
    try {
      return localStorage.getItem(SUBMENU_KEY) !== 'hidden'
    } catch {
      return true
    }
  })
  const activeId = opened?.path === pathname ? opened.id : routeGroup

  const remember = (open: boolean) => {
    try {
      localStorage.setItem(SUBMENU_KEY, open ? 'shown' : 'hidden')
    } catch {
      // The menu still toggles for this visit.
    }
  }

  return (
    <NavMenuContext.Provider
      value={{
        groups,
        activeId,
        openGroup: (id) => {
          setOpened({ id, path: pathname })
          setSubmenuOpen(true)
          remember(true)
        },
        submenuOpen,
        toggleSubmenu: () =>
          setSubmenuOpen((open) => {
            remember(!open)
            return !open
          }),
      }}
    >
      {children}
    </NavMenuContext.Provider>
  )
}

const itemClass =
  'relative flex h-control w-full items-center justify-start gap-2.5 rounded-md px-2.5 text-left text-sm text-text hover:bg-surface-hover aria-[current=page]:bg-primary-subtle aria-[current=page]:font-semibold aria-[current=page]:text-primary aria-[current=page]:hover:bg-primary-subtle aria-[current=page]:before:absolute aria-[current=page]:before:top-1.5 aria-[current=page]:before:bottom-1.5 aria-[current=page]:before:-left-3 aria-[current=page]:before:w-[3px] aria-[current=page]:before:rounded-r-[3px] aria-[current=page]:before:bg-primary aria-[current=page]:before:content-[""] [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.8px]'

function SideHeading({ children, first = false }: { children: ReactNode; first?: boolean }) {
  return <p className={cn('mb-1 px-2.5 text-xs font-semibold tracking-wide text-text uppercase', !first && 'mt-3.5')}>{children}</p>
}

function PageLink({ item, current, onClose }: { item: NavItem; current: boolean; onClose: () => void }) {
  return (
    <Link to={item.to} aria-current={current ? 'page' : undefined} onClick={onClose} className={itemClass}>
      <item.icon aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </Link>
  )
}

function MenuGroup({ group, currentTo, onClose, first = false }: { group: NavGroup; currentTo: string | undefined; onClose: () => void; first?: boolean }) {
  return (
    <div>
      {/* A parent with no pages of its own lists only its sections, each under its own heading. */}
      {group.items.length > 0 && (
        <>
          <SideHeading first={first}>{group.label}</SideHeading>
          <ul>
            {group.items.map((item) => (
              <li key={item.to}>
                <PageLink item={item} current={item.to === currentTo} onClose={onClose} />
              </li>
            ))}
          </ul>
        </>
      )}
      {group.children?.map((child, index) => (
        <MenuGroup key={child.id} group={child} currentTo={currentTo} onClose={onClose} first={first && group.items.length === 0 && index === 0} />
      ))}
    </div>
  )
}

export function WorkspaceRail() {
  const { groups, activeId, openGroup, submenuOpen, toggleSubmenu } = useNavMenu()

  return (
    <nav className="hidden h-full w-rail shrink-0 flex-col items-center bg-rail py-3 min-[900px]:flex" aria-label="Workspace">
      <div className="scrollbar-thin flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        {groups.map((group, index) => {
          const active = group.id === activeId
          const divided = index > 0 && group.cluster !== groups[index - 1].cluster
          return (
            <div key={group.id} className="flex flex-col items-center">
              {divided && <div className="my-1.5 h-px w-5 bg-rail-ink/40" role="separator" />}
              <Tooltip content={group.label} side="right">
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={group.label}
                  onClick={() => openGroup(group.id)}
                  className={cn(
                    'relative grid size-[38px] place-items-center rounded-lg text-rail-ink transition-colors hover:bg-rail-hover hover:text-white',
                    active && 'bg-primary text-on-primary hover:bg-primary hover:text-on-primary',
                  )}
                >
                  <group.icon className="size-[18px]" aria-hidden />
                </button>
              </Tooltip>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex flex-col items-center gap-1">
        <Tooltip content={submenuOpen ? 'Hide menu' : 'Show menu'} side="right">
          <button
            type="button"
            aria-expanded={submenuOpen}
            aria-controls="context-nav"
            aria-label={submenuOpen ? 'Hide menu' : 'Show menu'}
            onClick={toggleSubmenu}
            className="grid size-[38px] place-items-center rounded-lg text-rail-ink transition-colors hover:bg-rail-hover hover:text-white"
          >
            {submenuOpen ? <PanelLeftClose className="size-[18px]" aria-hidden /> : <PanelLeftOpen className="size-[18px]" aria-hidden />}
          </button>
        </Tooltip>
        <UserMenu variant="mark" />
      </div>
    </nav>
  )
}

export function ContextNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pathname } = useLocation()
  const { groups, activeId, submenuOpen } = useNavMenu()
  const group = groups.find((item) => item.id === activeId) ?? groups[0]
  const current = locate(pathname, groups)

  return (
    <aside
      id="context-nav"
      aria-label={group.label}
      className={cn(
        'z-20 flex h-full w-sidebar max-[899px]:z-40 min-w-0 shrink-0 flex-col items-stretch overflow-x-hidden border-r border-border bg-surface text-left',
        'max-[899px]:fixed max-[899px]:inset-y-0 max-[899px]:right-auto max-[899px]:left-0 max-[899px]:transition-transform max-[899px]:duration-200',
        !submenuOpen && 'min-[900px]:hidden',
        open ? 'max-[899px]:translate-x-0' : 'max-[899px]:-translate-x-full',
      )}
    >
      <header className="h-13 min-w-0 shrink-0 overflow-hidden border-b border-border">
        <Link to="/invoices" onClick={onClose} className="flex h-13 w-full min-w-0 items-center gap-2.5 px-3 hover:bg-surface-hover">
          <LogoMark />
          <span className="truncate text-sm font-semibold">Invoice Maker</span>
        </Link>
      </header>
      <div className="scrollbar-hairline flex-1 overflow-y-auto p-3">
        <MenuGroup group={group} currentTo={current?.item.to} onClose={onClose} first />
      </div>
      <BookmarkList onClose={onClose} />
      <div className="border-t border-border p-3 min-[900px]:hidden">
        <UserMenu variant="row" />
      </div>
    </aside>
  )
}

const PIN_LIMIT = 7

/** Pages bookmarked from the header, as in dailywork-pro's sidebar footer. */
function BookmarkList({ onClose }: { onClose: () => void }) {
  const { pathname, search } = useLocation()
  const { pins, remove } = usePins()
  const [more, setMore] = useState(false)
  if (pins.length === 0) return null
  const shown = more ? pins : pins.slice(0, PIN_LIMIT)

  return (
    <div className="border-t border-border px-3 py-2">
      <p className="mb-1 px-2.5 text-xs font-semibold text-text-muted">Bookmarked</p>
      <ul className="scrollbar-hairline max-h-64 overflow-y-auto">
        {shown.map((pin) => {
          const Icon = locate(pin.to.split('?')[0])?.item.icon ?? Bookmark
          return (
            <li key={pin.to} className="group/pin relative">
              <Link to={pin.to} onClick={onClose} aria-current={pin.to === `${pathname}${search}` ? 'page' : undefined} className={cn(itemClass, 'pr-8')}>
                <Icon aria-hidden />
                <span className="min-w-0 flex-1 truncate">{pin.label}</span>
              </Link>
              <button
                type="button"
                onClick={() => remove(pin.to)}
                aria-label={`Remove bookmark ${pin.label}`}
                title="Remove bookmark"
                className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded text-text-muted opacity-0 group-hover/pin:opacity-100 hover:bg-surface-hover hover:text-text focus-visible:opacity-100"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
      {pins.length > PIN_LIMIT && (
        <button type="button" onClick={() => setMore((open) => !open)} className="px-2.5 py-1 text-xs font-medium text-primary">
          {more ? 'See less' : `See more (${pins.length - PIN_LIMIT})`}
        </button>
      )}
    </div>
  )
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join('') || '?'
  )
}

function UserMenu({ variant }: { variant: 'mark' | 'row' }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [choice, setChoice] = useState<Theme | null>(getThemeChoice())

  useEffect(() => {
    const sync = () => setChoice(getThemeChoice())
    window.addEventListener('invoice-maker:theme', sync)
    return () => window.removeEventListener('invoice-maker:theme', sync)
  }, [])

  if (!user) return null
  const change = (next: Theme | null) => {
    setTheme(next)
    setChoice(next)
  }

  return (
    <DropdownMenu
      align={variant === 'mark' ? 'end' : 'start'}
      side={variant === 'mark' ? 'right' : 'bottom'}
      className="w-60"
      trigger={
        variant === 'mark' ? (
          <button type="button" aria-label={`${user.name}, account menu`} className="relative grid size-[30px] place-items-center rounded-full bg-[#26383C] text-[11px] font-semibold text-white">
            {initials(user.name)}
            <span className="absolute -right-px -bottom-px size-[9px] rounded-full border-2 border-rail bg-[#22C55E]" />
          </button>
        ) : (
          <button type="button" className="flex h-control w-full items-center gap-2 rounded-md px-2 text-left hover:bg-surface-hover">
            <span className="grid size-7 place-items-center rounded-full bg-[#26383C] text-[11px] font-semibold text-white">{initials(user.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-text-muted">{user.email}</span>
            </span>
          </button>
        )
      }
    >
      <MenuLabel>{user.email}</MenuLabel>
      <MenuSeparator />
      <MenuLabel>Theme</MenuLabel>
      <MenuItem onSelect={() => change(null)} checked={choice === null}>
        Account default ({user.theme.mode})
      </MenuItem>
      <MenuItem icon={<Sun />} onSelect={() => change('light')} checked={choice === 'light'}>
        Light
      </MenuItem>
      <MenuItem icon={<Moon />} onSelect={() => change('dark')} checked={choice === 'dark'}>
        Dark
      </MenuItem>
      <MenuItem icon={<Monitor />} onSelect={() => change('system')} checked={choice === 'system'}>
        System
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={<SwatchBook />} onSelect={() => navigate('/settings/appearance')}>
        Appearance
      </MenuItem>
      <MenuItem icon={<LogOut />} onSelect={() => void logout()}>
        Sign out
      </MenuItem>
    </DropdownMenu>
  )
}
