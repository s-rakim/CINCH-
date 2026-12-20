import { Link } from 'react-router-dom'
import { ChevronRight, MapPin, Repeat } from 'lucide-react'
import { deriveStatus } from '../lib/shifts'
import { useDb, useNow } from '../lib/store'
import { fmtDate, fmtHours, fmtRange, hoursBetween, TZ } from '../lib/time'
import type { Shift } from '../lib/types'
import { Avatar, StatusBadge } from './ui'

export function ShiftCard({ shift, to, show = 'client', dated, joined }: { shift: Shift; to: string; show?: 'client' | 'caregiver'; dated?: boolean; joined?: boolean }) {
  const now = useNow()
  const client = useDb((db) => db.clients.find((c) => c.id === shift.clientId))
  const caregiver = useDb((db) => db.users.find((u) => u.id === shift.caregiverId) ?? null)
  if (!client) return null
  const status = deriveStatus(shift, now)
  const hours = hoursBetween(shift.start, shift.end)
  const person = show === 'client' ? client : caregiver
  const cancelled = status.startsWith('cancelled')

  return (
    <Link to={to} className={`shift-card ${cancelled ? 'is-cancelled' : ''} ${joined ? 'is-joined' : ''}`} data-status={status}>
      <div className="shift-card-top">
        <StatusBadge status={status} />
        {shift.recurrence !== 'none' && (
          <span className="repeat-tag">
            <Repeat size={14} aria-hidden="true" />
            <span>Repeats</span>
          </span>
        )}
      </div>
      <div className="shift-card-main">
        <div className="shift-card-text">
          {dated && <p className="shift-date">{fmtDate(shift.start, { weekday: 'long', month: 'short', day: 'numeric' })}</p>}
          <p className="shift-time num">
            <span className="range">{fmtRange(shift.start, shift.end)}</span> <span className="tz">{TZ}</span>
          </p>
          <p className="shift-hours num">{fmtHours(hours)}</p>
          <p className="shift-who">
            {person ? `${person.firstName} ${person.lastName}` : <span className="unassigned">Unassigned</span>}
          </p>
          {show === 'client' && (
            <p className="shift-addr">
              <MapPin size={16} aria-hidden="true" />
              <span>{client.address}</span>
            </p>
          )}
        </div>
        {person ? <Avatar first={person.firstName} last={person.lastName} seed={person.id} /> : <span className="avatar avatar-empty" aria-hidden="true" />}
      </div>
      <ChevronRight className="shift-card-chev" size={20} aria-hidden="true" />
    </Link>
  )
}
