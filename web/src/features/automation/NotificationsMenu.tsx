import { AlertTriangle, Bell, CheckCheck, ClipboardCheck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Popover } from '@/components/ui/menu'
import { cn, timeAgo } from '@/lib/utils'
import { useMarkNotificationsRead, useNotifications } from './api'

/** The bell in the header: invoices ready for review and automation failures, each linking to where to act. */
export function NotificationsMenu() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const notifications = useNotifications()
  const markRead = useMarkNotificationsRead()
  const items = notifications.data?.data ?? []
  const unread = notifications.data?.unread ?? 0
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications'

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      className="w-[min(22rem,calc(100vw-2rem))] p-0"
      trigger={
        <Button size="icon" aria-label={label} title={label} className="relative">
          <Bell />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4 font-semibold text-white" aria-hidden>
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      }
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <p className="text-label-md">Notifications</p>
        {unread > 0 && (
          <Button size="xs" variant="ghost" onClick={() => markRead.mutate(null)}>
            <CheckCheck aria-hidden />
            Mark all read
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="px-3 py-6 text-center text-body-sm text-text-muted">Nothing yet. Invoices waiting for your review and automation problems show up here.</p>
      ) : (
        <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={cn('flex w-full gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover', !item.read_at && 'bg-primary-subtle/40')}
                onClick={() => {
                  if (!item.read_at) markRead.mutate(item.id)
                  setOpen(false)
                  navigate(item.url)
                }}
              >
                {item.kind === 'failure' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden /> : <ClipboardCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-body-sm', !item.read_at && 'font-semibold')}>{item.title}</span>
                  <span className="line-clamp-2 block text-body-sm text-text-muted">{item.message}</span>
                  <span className="block text-[11px] text-text-muted">{timeAgo(item.created_at)}</span>
                </span>
                {!item.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  )
}
