import { MapPin } from 'lucide-react'
import { fmtDistance } from '../lib/geo'
import { fmtDuration, fmtRange, TZ } from '../lib/time'
import type { Punch, Shift } from '../lib/types'

const stampTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const stampDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

function Stamp({ label, punch }: { label: 'In' | 'Out'; punch: Punch | null }) {
  if (!punch) {
    return (
      <div className="tc-row">
        <span className="tc-label">{label}</span>
        <span className="tc-blank" aria-label={`Not clocked ${label.toLowerCase()} yet`} />
      </div>
    )
  }
  const fresh = Date.now() - new Date(punch.at).getTime() < 4000
  return (
    <div className="tc-row">
      <span className="tc-label">{label}</span>
      <span className={`stamp ${fresh ? 'is-fresh' : ''}`}>
        <span className="stamp-time num">{stampTime.format(new Date(punch.at))}</span>
        <span className="stamp-date">{stampDate.format(new Date(punch.at))}</span>
      </span>
      <span className="tc-where">
        {punch.distanceFt !== null ? (
          <span className="tc-dist">
            <MapPin size={14} aria-hidden="true" />
            <span className="num">{fmtDistance(punch.distanceFt)}</span>
          </span>
        ) : (
          'No GPS'
        )}
      </span>
      {punch.reason && <span className="tc-reason">{punch.reason}</span>}
    </div>
  )
}

export function TimeCard({ shift, now }: { shift: Shift; now: number }) {
  const worked = shift.clockIn
    ? (shift.clockOut ? new Date(shift.clockOut.at).getTime() : now) - new Date(shift.clockIn.at).getTime()
    : 0
  return (
    <section className="timecard" aria-label="Time card">
      <div className="tc-head">
        <span>Scheduled</span>
        <span className="num">
          {fmtRange(shift.start, shift.end)} {TZ}
        </span>
      </div>
      <Stamp label="In" punch={shift.clockIn} />
      <Stamp label="Out" punch={shift.clockOut} />
      {shift.clockIn && (
        <div className="tc-foot num">
          {shift.clockOut ? 'Worked' : 'Clocked in for'} {fmtDuration(worked)}
        </div>
      )}
    </section>
  )
}
