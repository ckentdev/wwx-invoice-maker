// Bottom tab bar for phones, adapted from dailywork-pro's components/layout/MobileNav.tsx.
import { FileText, LayoutTemplate, Menu, SlidersHorizontal, Users } from 'lucide-react'
import { useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { Drawer } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { NAV_GROUPS, type NavGroup } from './navigation'

const tab = 'flex min-h-control-mobile flex-1 flex-col items-center justify-center gap-1 text-xs font-medium'
const tabClass = ({ isActive }: { isActive: boolean }) => cn(tab, isActive ? 'text-primary' : 'text-text-muted')

function MenuSections({ groups, onPick }: { groups: NavGroup[]; onPick: (to: string) => void }) {
  return groups.map((group) => (
    <div key={group.id}>
      {group.items.length > 0 && <p className="mb-1 px-3 text-xs font-medium text-text-muted">{group.label}</p>}
      {group.items.map((item) => (
        <button
          key={item.to}
          type="button"
          onClick={() => onPick(item.to)}
          className="flex h-control-mobile w-full items-center gap-2 rounded-md px-3 text-left text-label-md transition-colors hover:bg-surface-hover"
        >
          <item.icon className="size-[18px] text-text-muted" />
          {item.label}
        </button>
      ))}
      {group.children && group.children.length > 0 && (
        <div className={cn('space-y-4', group.items.length > 0 && 'mt-4')}>
          <MenuSections groups={group.children} onPick={onPick} />
        </div>
      )}
    </div>
  ))
}

export function MobileNav() {
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)

  return (
    <>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 flex h-14 border-t border-border bg-surface min-[900px]:hidden" aria-label="Mobile">
        <NavLink to="/invoices" className={tabClass}>
          <FileText className="size-[18px]" />
          Invoices
        </NavLink>
        <NavLink to="/templates" className={tabClass}>
          <LayoutTemplate className="size-[18px]" />
          Templates
        </NavLink>
        <NavLink to="/contacts" className={tabClass}>
          <Users className="size-[18px]" />
          Contacts
        </NavLink>
        <NavLink to="/settings/general" className={tabClass}>
          <SlidersHorizontal className="size-[18px]" />
          Settings
        </NavLink>
        <button type="button" onClick={() => setMoreOpen(true)} className={cn(tab, 'text-text-muted')}>
          <Menu className="size-[18px]" />
          More
        </button>
      </nav>

      <Drawer open={moreOpen} onOpenChange={setMoreOpen} title="Menu" header={<span className="font-semibold">Invoice Maker</span>} width="max-w-xs">
        <div className="space-y-4 p-3">
          <MenuSections
            groups={NAV_GROUPS}
            onPick={(to) => {
              setMoreOpen(false)
              navigate(to)
            }}
          />
        </div>
      </Drawer>
    </>
  )
}
