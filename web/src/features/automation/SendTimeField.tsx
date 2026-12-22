import { Field, Input } from '@/components/ui/form'

/** A send date and time, chosen as a wall-clock time in the account's time zone. */
export function SendTimeField({ value, onChange, timeZone, error, label = 'Send at' }: { value: string; onChange: (value: string) => void; timeZone: string; error?: string | null; label?: string }) {
  return (
    <Field label={label} error={error ?? undefined} hint={`In ${timeZone.replaceAll('_', ' ')} time. Change it in Settings › Automation.`}>
      <Input type="datetime-local" value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  )
}
