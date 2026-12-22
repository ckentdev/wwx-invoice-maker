import { InlineAlert } from '@/components/ui/feedback'
import { useAutomationStatus } from './api'

/**
 * Says so when the scheduler or the queue worker is not running, since automations then silently do nothing:
 * no recurring invoices are made and no scheduled emails go out.
 */
export function HealthBanner() {
  const status = useAutomationStatus()
  if (!status.data) return null
  const { scheduler_running, worker_running } = status.data

  return (
    <>
      {!scheduler_running && (
        <InlineAlert tone="warning">
          The scheduler is not running, so recurring invoices are not made and scheduled emails are not sent. Start it with <code className="font-mono">php artisan schedule:work</code> (or a cron entry running{' '}
          <code className="font-mono">php artisan schedule:run</code> every minute).
        </InlineAlert>
      )}
      {worker_running === false && (
        <InlineAlert tone="warning">
          Work is waiting in the background queue: the queue worker seems to be stopped. Start it with <code className="font-mono">php artisan queue:work</code>.
        </InlineAlert>
      )}
    </>
  )
}
