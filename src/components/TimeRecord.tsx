import { fmtDistance } from '../lib/geo'
import { fmtDuration } from '../lib/time'
import type { Punch, Shift } from '../lib/types'

const stampTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const stampDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

/** The time-clock imprint: a double-ruled box like a punch on a paper time card. */
function Punched({ label, punch }: { label: string; punch: Punch | null }) {
  if (!punch) {
    return (
      <div className="tr-cell">
        <span className="tr-label">{label}</span>
        <span className="stamp-blank">Not yet</span>
      </div>
    )
  }
  const fresh = Date.now() - new Date(punch.at).getTime() < 4000
  return (
    <div className="tr-cell">
      <span className="tr-label">{label}</span>
      <span className={`stamp ${fresh ? 'is-fresh' : ''}`}>
        <span className="stamp-time num">{stampTime.format(new Date(punch.at)).replace(' AM', ' am').replace(' PM', ' pm')}</span>
        <span className="stamp-date num">{stampDate.format(new Date(punch.at))}</span>
      </span>
      <span className="tr-meta num">{punch.distanceFt !== null ? `${fmtDistance(punch.distanceFt)} from the address` : 'No location recorded'}</span>
      {punch.reason && <span className="tr-meta">{punch.reason}</span>}
    </div>
  )
}

/** family: plain words for clients and relatives ("Arrived", "Left") instead of time-clock terms. */
export function TimeRecord({ shift, now, family }: { shift: Shift; now: number; family?: boolean }) {
  const worked = shift.clockIn
    ? (shift.clockOut ? new Date(shift.clockOut.at).getTime() : now) - new Date(shift.clockIn.at).getTime()
    : 0
  return (
    <div className="timerec">
      <div className="tr-grid">
        <Punched label={family ? 'Arrived' : 'Clock in'} punch={shift.clockIn} />
        <Punched label={family ? 'Left' : 'Clock out'} punch={shift.clockOut} />
      </div>
      {shift.clockIn && (
        <p className="tr-total num">
          {shift.clockOut ? (family ? 'Visit lasted' : 'Worked') : family ? 'Here for' : 'On the clock for'} <strong>{fmtDuration(worked)}</strong>
        </p>
      )}
    </div>
  )
}
