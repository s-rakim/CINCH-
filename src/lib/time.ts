const tzName = (() => {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(new Date())
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? ''
  } catch {
    return ''
  }
})()

export const TZ = tzName

const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })

/** "9:45 AM" → "9:45 am" reads quieter in dense lists. */
export function fmtTime(iso: string | Date) {
  return timeFmt.format(new Date(iso)).replace(' AM', ' am').replace(' PM', ' pm')
}

/** Times never break inside themselves ("10:00 am"); a long range wraps at the dash. */
export function fmtRange(start: string, end: string) {
  return `${fmtTime(start).replace(' ', '\u00a0')} – ${fmtTime(end).replace(' ', '\u00a0')}`
}

export function hoursBetween(start: string, end: string) {
  return (new Date(end).getTime() - new Date(start).getTime()) / 3600000
}

export function fmtHours(h: number) {
  const r = Math.round(h * 100) / 100
  return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(2).replace(/0$/, '')} ${r === 1 ? 'hour' : 'hours'}`
}

export function fmtDuration(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000))
  const h = Math.floor(m / 60)
  return h ? `${h} h ${m % 60} min` : `${m} min`
}

export function fmtDate(iso: string | Date, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', opts).format(new Date(iso))
}

export function startOfDay(d: Date) {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export function addDays(d: Date, n: number) {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function startOfWeek(d: Date) {
  const x = startOfDay(d)
  x.setDate(x.getDate() - x.getDay())
  return x
}

export function sameDay(a: Date | string, b: Date | string) {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

export function dayKey(d: Date | string) {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

export function fromDayKey(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(iso: string | Date) {
  const d = new Date(iso)
  const off = d.getTimezoneOffset() * 60000
  return new Date(d.getTime() - off).toISOString().slice(0, 16)
}

export function fromLocalInput(v: string) {
  return new Date(v).toISOString()
}

export function relativeDay(d: Date | string, now = new Date()) {
  const diff = Math.round((startOfDay(new Date(d)).getTime() - startOfDay(now).getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' })
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
