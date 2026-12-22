// Send times are chosen and shown in the account's time zone, which need not be the browser's. A
// <input type="datetime-local"> holds a wall-clock time with no zone ("2026-11-03T09:00"); these convert between
// that and a real moment. Pure, so they are easy to test.

function parts(at: Date, timeZone: string): Record<string, number> {
  const formatted = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at)
  return Object.fromEntries(formatted.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]))
}

/** How far the zone is ahead of UTC at that moment, in milliseconds. */
function offset(at: Date, timeZone: string): number {
  const p = parts(at, timeZone)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at.getTime() / 1000) * 1000
}

/** The moment a wall-clock time in `timeZone` names, as an ISO string, or null when the text is not a time. */
export function zonedToIso(local: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local)
  if (!match) return null
  const [, year, month, day, hour, minute] = match.map(Number)
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  // The offset depends on the moment; checking twice settles it across a daylight saving change.
  let at = wall - offset(new Date(wall), timeZone)
  at = wall - offset(new Date(at), timeZone)
  return new Date(at).toISOString()
}

/** The wall-clock time of a moment in `timeZone`, for a datetime-local input. */
export function isoToZoned(iso: string, timeZone: string): string {
  const p = parts(new Date(iso), timeZone)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/** A sensible default send time: tomorrow at 09:00 in the zone. */
export function defaultSendTime(timeZone: string, now = new Date()): string {
  const tomorrow = isoToZoned(new Date(now.getTime() + 86_400_000).toISOString(), timeZone)
  return `${tomorrow.slice(0, 10)}T09:00`
}

/** A problem with the chosen send time, or null when it can be used. */
export function sendTimeError(local: string, timeZone: string, now = new Date()): string | null {
  const iso = zonedToIso(local, timeZone)
  if (iso === null) return 'Choose a date and time.'
  const at = new Date(iso).getTime()
  if (at <= now.getTime() + 60_000) return 'Choose a time in the future.'
  if (at > now.getTime() + 365 * 86_400_000) return 'Choose a time within the next year.'
  return null
}
