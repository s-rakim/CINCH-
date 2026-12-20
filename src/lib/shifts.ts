import type { Shift, ShiftStatus } from './types'

export const GRACE_MIN = 15
/** How early a caregiver may clock in. */
export const EARLY_CLOCK_IN_MIN = 120

export function deriveStatus(s: Shift, now: number): ShiftStatus {
  const start = new Date(s.start).getTime()
  const end = new Date(s.end).getTime()
  if ((s.status === 'scheduled' || s.status === 'pending_confirmation') && !s.clockIn && now > start + GRACE_MIN * 60000) {
    return now > end ? 'missed_clock_in' : 'attention'
  }
  if (s.status === 'in_progress' && now > end + 60 * 60000) return 'missed_clock_out'
  return s.status
}

export type Tone = 'info' | 'warn' | 'ok' | 'danger' | 'neutral' | 'accent'

export const STATUS_META: Record<ShiftStatus, { label: string; tone: Tone }> = {
  scheduled: { label: 'Scheduled', tone: 'neutral' },
  in_progress: { label: 'In progress', tone: 'info' },
  completed: { label: 'Completed', tone: 'ok' },
  missed_clock_in: { label: 'Missed clock-in', tone: 'danger' },
  missed_clock_out: { label: 'Missed clock-out', tone: 'danger' },
  attention: { label: 'Late to clock in', tone: 'warn' },
  open: { label: 'Open shift', tone: 'accent' },
  cancelled_client: { label: 'Cancelled by client', tone: 'neutral' },
  cancelled_caregiver: { label: 'Cancelled by caregiver', tone: 'neutral' },
  tentative: { label: 'Tentative', tone: 'neutral' },
  pending_confirmation: { label: 'Needs your confirmation', tone: 'warn' },
}

/** Admin filter list mirrors every status a scheduler might look for. */
export const FILTER_STATUSES: ShiftStatus[] = [
  'scheduled', 'in_progress', 'completed', 'missed_clock_in', 'missed_clock_out', 'open',
  'cancelled_client', 'cancelled_caregiver', 'tentative', 'pending_confirmation', 'attention',
]

export function adminLabel(status: ShiftStatus) {
  if (status === 'pending_confirmation') return 'Pending confirmation'
  if (status === 'attention') return 'Attention required'
  return STATUS_META[status].label
}

export function canClockIn(s: Shift, now: number) {
  if (s.clockIn) return false
  if (!['scheduled', 'pending_confirmation'].includes(s.status)) return false
  if (s.status === 'pending_confirmation') return false
  const start = new Date(s.start).getTime()
  const end = new Date(s.end).getTime()
  return now >= start - EARLY_CLOCK_IN_MIN * 60000 && now <= end + 60 * 60000
}

export function clockInOpensAt(s: Shift) {
  return new Date(new Date(s.start).getTime() - EARLY_CLOCK_IN_MIN * 60000)
}

export const CLOCK_REASONS = [
  'GPS was off or not working',
  'Met the client at another location',
  'Client’s building blocks the signal',
  'Running errands for the client',
  'Other (explain in comments)',
]

export const CONDITIONS = [
  'Seems different than usual',
  'Less talkative or alert',
  'New agitation, confusion or sleepiness',
  'Signs of pain',
  'Change in mobility',
  'Trouble standing or walking',
  'Fall or slip',
  'Change in eating or drinking',
  'Change in toileting',
  'Skin changes, redness or wounds',
]

export function initials(first: string, last: string) {
  return `${first[0] ?? ''}${last[0] ?? ''}`.toUpperCase()
}
