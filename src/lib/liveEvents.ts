/**
 * Turns a live event into a sentence for the person who receives it.
 * Written on the phone, from the phone's own data, so dates and times
 * read in the person's own time zone.
 */
import type { LiveEvent } from './remote'
import { fullName } from './people'
import { fmtDate, fmtRange, fmtTime } from './time'
import type { Db, User } from './types'

const day = (iso: string) => fmtDate(iso, { weekday: 'short', month: 'short', day: 'numeric' })

export function describeEvent(e: LiveEvent, db: Db, me: User): string | null {
  const actor = db.users.find((u) => u.id === e.actorId)
  const who = actor ? (me.role === 'admin' ? fullName(actor) : actor.firstName) : 'Someone'
  const s = e.shiftId ? db.shifts.find((x) => x.id === e.shiftId) : undefined
  const client = s ? db.clients.find((c) => c.id === s.clientId) : undefined
  const caregiver = s?.caregiverId ? db.users.find((u) => u.id === s.caregiverId) : undefined
  const family = me.role === 'client'

  switch (e.kind) {
    case 'clockIn':
      if (!s || !client) return null
      return family ? `${who} arrived for ${client.firstName}’s visit at ${fmtTime(s.clockIn?.at ?? new Date())}` : `${who} clocked in with ${fullName(client)}`
    case 'clockOut':
      if (!s || !client) return null
      return family ? `${who} finished ${client.firstName}’s visit at ${fmtTime(s.clockOut?.at ?? new Date())}` : `${who} clocked out at ${fullName(client)}’s`
    case 'requestOpenShift':
      return s && client ? `${who} asked for the ${day(s.start)} shift with ${fullName(client)}` : null
    case 'confirmShift':
      return s && client ? `${who} confirmed ${day(s.start)} with ${fullName(client)}` : null
    case 'declineShift':
      return s && client ? `${who} turned down ${day(s.start)} with ${fullName(client)}. It’s an open shift now.` : null
    case 'assigned':
      if (!s || !client) return null
      if (family) return caregiver ? `${caregiver.firstName} will visit on ${day(s.start)}, ${fmtRange(s.start, s.end)}` : null
      return `New visit: ${fullName(client)}, ${day(s.start)} at ${fmtTime(s.start)}`
    case 'shiftAdded':
      return s && client ? `New visit: ${fullName(client)}, ${day(s.start)} at ${fmtTime(s.start)}` : null
    case 'openShift':
      return s && client ? `New open shift: ${fullName(client)}, ${day(s.start)}` : null
    case 'shiftChanged':
      return s && client ? `The office changed your visit with ${fullName(client)} on ${day(s.start)}` : null
    case 'shiftCancelled':
      if (!s || !client) return null
      return family ? `The visit on ${day(s.start)} was cancelled` : `Your visit with ${fullName(client)} on ${day(s.start)} was cancelled`
    case 'timeOffRequested':
      return `${who} asked for time off`
    case 'timeOffDecided': {
      const t = db.timeOff.find((x) => x.id === e.timeOffId)
      if (!t) return null
      const range = day(t.start) === day(t.end) ? day(t.start) : `${day(t.start)} – ${day(t.end)}`
      return `Your time off for ${range} was ${t.status === 'approved' ? 'approved' : 'declined'}`
    }
  }
  return null
}
