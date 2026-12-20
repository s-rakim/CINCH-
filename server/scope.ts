/**
 * What each person is allowed to see.
 *
 * Office admins see the whole agency. Caregivers see the clients they visit,
 * open shifts, and their own records; pay and billing on other people's
 * visits are blanked.
 */
import type { Db, Shift, User } from '../src/lib/types.ts'

const publicUser = (u: User, full: boolean): User => ({
  ...u,
  password: '',
  email: full ? u.email : '',
  phone: full ? u.phone : '',
})

export function scopeFor(user: User, db: Db): Db {
  if (user.role === 'admin') return { ...db, users: db.users.map((u) => publicUser(u, true)) }
  return caregiverView(user, db)
}

function caregiverView(me: User, db: Db): Db {
  const clientIds = new Set<string>()
  for (const s of db.shifts) if (s.caregiverId === me.id || s.status === 'open') clientIds.add(s.clientId)
  const shifts = db.shifts
    .filter((s) => clientIds.has(s.clientId))
    .map((s): Shift => {
      const mine = s.caregiverId === me.id
      return {
        ...s,
        billRate: 0,
        payRate: mine || s.status === 'open' ? s.payRate : 0,
        photo: mine ? s.photo : null,
        signature: mine ? s.signature : null,
        requests: s.requests.filter((r) => r === me.id),
      }
    })
  return {
    ...db,
    users: db.users.map((u) => publicUser(u, u.id === me.id || u.role === 'admin')),
    clients: db.clients.filter((c) => clientIds.has(c.id)),
    shifts,
    timeOff: db.timeOff.filter((t) => t.userId === me.id),
    availability: db.availability.filter((a) => a.userId === me.id),
    progress: pick(db.progress, me.id),
    settings: pick(db.settings, me.id),
  }
}

function pick<T>(rec: Record<string, T>, key: string): Record<string, T> {
  return Object.prototype.hasOwnProperty.call(rec, key) ? { [key]: rec[key] } : {}
}
