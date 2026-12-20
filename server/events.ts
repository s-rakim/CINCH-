/**
 * Who should hear about an action as it happens.
 *
 * Events carry ids only. Each phone writes the message itself from its own
 * copy of the data, so times read in the person's own time zone.
 */
import type { Db, Shift, User } from '../src/lib/types.ts'

export interface LiveEvent {
  kind: string
  actorId: string
  shiftId?: string
  timeOffId?: string
}

export interface Outgoing {
  to: Set<string>
  event: LiveEvent
}

const admins = (db: Db) => db.users.filter((u) => u.role === 'admin').map((u) => u.id)
const family = (db: Db, clientId: string) => db.users.filter((u) => u.role === 'client' && u.clientId === clientId).map((u) => u.id)

export function eventsFor(name: string, args: Record<string, unknown>, before: Db, after: Db, actor: User, result: unknown): Outgoing[] {
  const out: Outgoing[] = []
  const send = (to: (string | null | undefined)[], event: Omit<LiveEvent, 'actorId'>) => {
    const ids = new Set(to.filter((x): x is string => !!x && x !== actor.id))
    if (ids.size) out.push({ to: ids, event: { ...event, actorId: actor.id } })
  }
  const shift = (db: Db, id: unknown) => db.shifts.find((s) => s.id === id) as Shift | undefined

  switch (name) {
    case 'clockIn':
    case 'clockOut': {
      const s = shift(after, args.id)
      if (s) send([...admins(after), ...family(after, s.clientId)], { kind: name, shiftId: s.id })
      break
    }
    case 'requestOpenShift':
    case 'confirmShift':
    case 'declineShift': {
      const s = shift(after, args.id)
      if (s) send(admins(after), { kind: name, shiftId: s.id })
      break
    }
    case 'assignShift': {
      const s = shift(after, args.id)
      if (s) {
        send([s.caregiverId], { kind: 'assigned', shiftId: s.id })
        send(family(after, s.clientId), { kind: 'assigned', shiftId: s.id })
      }
      break
    }
    case 'saveShift': {
      const ids = (result as string[]) ?? []
      const first = shift(after, ids[0])
      if (!first) break
      const existed = !!shift(before, ids[0])
      if (existed) {
        send([first.caregiverId], { kind: 'shiftChanged', shiftId: first.id })
      } else if (first.caregiverId) {
        send([first.caregiverId], { kind: 'shiftAdded', shiftId: first.id })
      } else {
        const loc = after.clients.find((c) => c.id === first.clientId)?.locationId
        const nearby = after.users.filter((u) => u.role === 'caregiver' && (!loc || u.locationIds.includes(loc))).map((u) => u.id)
        send(nearby, { kind: 'openShift', shiftId: first.id })
      }
      break
    }
    case 'setShiftStatus': {
      const s = shift(after, args.id)
      const was = shift(before, args.id)
      if (s && String(args.status).startsWith('cancelled')) send([was?.caregiverId, ...family(after, s.clientId)], { kind: 'shiftCancelled', shiftId: s.id })
      break
    }
    case 'requestTimeOff':
      send(admins(after), { kind: 'timeOffRequested', timeOffId: result as string })
      break
    case 'decideTimeOff': {
      const t = after.timeOff.find((x) => x.id === args.id)
      if (t) send([t.userId], { kind: 'timeOffDecided', timeOffId: t.id })
      break
    }
  }
  return out
}
