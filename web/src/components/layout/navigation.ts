import { Bot, CalendarSync, Clock, History, LayoutGrid, SendHorizontal, FilePen, FilePlus2, FileText, Hash, LayoutTemplate, Mail, MailCheck, Palette, ReceiptText, Send, Settings, SlidersHorizontal, UserPlus, Users, Workflow, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export interface NavGroup {
  id: string
  label: string
  icon: LucideIcon
  /** Groups in different clusters get a divider on the rail. */
  cluster: string
  items: NavItem[]
  /** Menus listed inside this group's child menu, under its own pages. */
  children?: NavGroup[]
}

// Every module, listed as a section of the one child menu.
const SECTIONS: NavGroup[] = [
  {
    id: 'invoices',
    label: 'Invoices',
    icon: ReceiptText,
    cluster: 'work',
    items: [
      { to: '/invoices', label: 'All invoices', icon: FileText },
      { to: '/invoices/new', label: 'Create invoice', icon: FilePlus2, end: true },
      { to: '/invoices/drafts', label: 'Drafts', icon: FilePen, end: true },
      { to: '/invoices/scheduled', label: 'Scheduled', icon: Clock, end: true },
      { to: '/invoices/sent', label: 'Sent', icon: MailCheck, end: true },
      { to: '/emails', label: 'Emails', icon: Send },
      { to: '/templates', label: 'Templates', icon: LayoutTemplate },
    ],
  },
  {
    id: 'contacts',
    label: 'Contacts',
    icon: Users,
    cluster: 'work',
    items: [
      { to: '/contacts', label: 'All contacts', icon: Users },
      { to: '/contacts/new', label: 'Add contact', icon: UserPlus, end: true },
    ],
  },
  {
    id: 'automations',
    label: 'Automations',
    icon: Workflow,
    cluster: 'work',
    items: [
      { to: '/automations/recurring', label: 'Recurring invoices', icon: CalendarSync },
      { to: '/automations/sending', label: 'Automated sending', icon: SendHorizontal },
      { to: '/automations/history', label: 'Automation history', icon: History },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    cluster: 'setup',
    items: [
      { to: '/settings/numbering', label: 'Numbering', icon: Hash },
      { to: '/settings/email', label: 'Email', icon: Mail },
      { to: '/settings/automation', label: 'Automation', icon: Bot },
      { to: '/settings/general', label: 'General', icon: SlidersHorizontal },
      { to: '/settings/appearance', label: 'Appearance', icon: Palette },
    ],
  },
]

// One parent menu on the rail; its child menu lists every module.
export const NAV_GROUPS: NavGroup[] = [{ id: 'app', label: 'Invoice Maker', icon: LayoutGrid, cluster: 'work', items: [], children: SECTIONS }]

function matches(pathname: string, item: NavItem): boolean {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`)
}

/** The group and page for a path (longest match wins), for the rail, context nav and breadcrumb. */
export function locate(pathname: string, groups: NavGroup[] = NAV_GROUPS): { root: NavGroup; group: NavGroup; item: NavItem } | null {
  let best: { root: NavGroup; group: NavGroup; item: NavItem } | null = null
  const visit = (root: NavGroup, group: NavGroup) => {
    for (const item of group.items) {
      if (matches(pathname, item) && (!best || item.to.length > best.item.to.length)) best = { root, group, item }
    }
    for (const child of group.children ?? []) visit(root, child)
  }
  for (const group of groups) visit(group, group)
  return best
}
