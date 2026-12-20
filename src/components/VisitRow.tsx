import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { adminLabel, deriveStatus } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { fmtDate, fmtHours, fmtRange, fmtTime, hoursBetween } from '../lib/time'
import type { Shift, ShiftStatus } from '../lib/types'
import { Status } from './ui'

/**
 * One visit as a list row: times on the left rail, who and where on the right.
 * "Scheduled" is the normal case and stays unlabeled; anything else gets a status line.
 *
 * show:    client    → client name, address
 *          caregiver → caregiver name, length of visit
 *          time      → length of visit, task count (for lists about one client)
 * dated:   the rail shows the date instead of the times.
 * hideStatus: a status the surrounding list already states (every row on Open shifts is open).
 */
export function VisitRow({
  shift,
  to,
  show = 'client',
  dated,
  hideStatus,
}: {
  shift: Shift
  to: string
  show?: 'client' | 'caregiver' | 'time'
  dated?: boolean
  hideStatus?: ShiftStatus
}) {
  const now = useNow()
  const admin = useSession()?.role === 'admin'
  const client = useDb((db) => db.clients.find((c) => c.id === shift.clientId))
  const caregiver = useDb((db) => db.users.find((u) => u.id === shift.caregiverId) ?? null)
  if (!client) return null
  const status = deriveStatus(shift, now)
  const cancelled = status.startsWith('cancelled')
  const hours = fmtHours(hoursBetween(shift.start, shift.end))
  const range = fmtRange(shift.start, shift.end)

  let title: ReactNode
  let sub: string
  if (show === 'client') {
    title = `${client.firstName} ${client.lastName}`
    sub = dated ? range : client.address
  } else if (show === 'caregiver') {
    title = caregiver ? `${caregiver.firstName} ${caregiver.lastName}` : <span className="muted">No caregiver yet</span>
    sub = dated ? range : hours
  } else {
    title = hours
    sub = dated ? range : shift.tasks.length === 1 ? '1 task' : `${shift.tasks.length} tasks`
  }

  return (
    <Link to={to} className={`visit ${cancelled ? 'is-cancelled' : ''}`} data-status={status}>
      {dated ? (
        <span className="visit-rail is-date" aria-hidden="true">
          <span className="rail-dow">{fmtDate(shift.start, { weekday: 'short' })}</span>
          <span className="rail-day num">{new Date(shift.start).getDate()}</span>
        </span>
      ) : (
        <span className="visit-rail num">
          <span className="rail-start">{fmtTime(shift.start)}</span>
          <span className="rail-end">
            <span className="sr-only">to </span>
            {fmtTime(shift.end)}
          </span>
        </span>
      )}
      <span className="visit-body">
        {dated && <span className="sr-only">{fmtDate(shift.start, { weekday: 'long', month: 'long', day: 'numeric' })}, </span>}
        <span className="visit-title">{title}</span>
        <span className={`visit-sub ${dated || show !== 'client' ? 'num' : ''}`}>{sub}</span>
        {status !== 'scheduled' && status !== hideStatus && <Status status={status} label={admin ? adminLabel(status) : undefined} />}
      </span>
    </Link>
  )
}
