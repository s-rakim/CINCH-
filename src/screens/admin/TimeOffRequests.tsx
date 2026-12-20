import { useState } from 'react'
import { Plane } from 'lucide-react'
import { decideTimeOff } from '../../lib/api'
import { useDb } from '../../lib/store'
import { dayKey, fmtDate } from '../../lib/time'
import type { TimeOff } from '../../lib/types'
import { AppBar, Avatar, Button, Empty, useToast } from '../../components/ui'

export function TimeOffRequests() {
  const requests = useDb((db) => [...db.timeOff].sort((a, b) => a.start.localeCompare(b.start)))
  const pending = requests.filter((r) => r.status === 'pending')
  const decided = requests.filter((r) => r.status !== 'pending')
  return (
    <>
      <AppBar title="Time-off requests" />
      <main className="page">
        {requests.length === 0 && (
          <Empty icon={<Plane size={26} />} title="No time-off requests">
            Requests from caregivers show up here for you to approve.
          </Empty>
        )}
        {pending.length > 0 && (
          <div className="section">
            <h2 className="section-title">Waiting on you</h2>
            <div className="card-stack">
              {pending.map((r) => (
                <Request key={r.id} r={r} />
              ))}
            </div>
          </div>
        )}
        {decided.length > 0 && (
          <div className="section">
            <h2 className="section-title">Decided</h2>
            <div className="panel">
              {decided.map((r) => (
                <Request key={r.id} r={r} flat />
              ))}
            </div>
          </div>
        )}
      </main>
    </>
  )
}

function Request({ r, flat }: { r: TimeOff; flat?: boolean }) {
  const user = useDb((db) => db.users.find((u) => u.id === r.userId))
  const clash = useDb((db) => db.shifts.filter((s) => s.caregiverId === r.userId && s.start < r.end && s.end > r.start && !s.status.startsWith('cancelled')).length)
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()
  if (!user) return null
  const range = `${fmtDate(r.start, { weekday: 'short', month: 'short', day: 'numeric' })}${dayKey(r.start) !== dayKey(r.end) ? ` – ${fmtDate(r.end, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}`
  const decide = async (s: 'approved' | 'declined') => {
    setBusy(s)
    await decideTimeOff(r.id, s)
    toast(`${s === 'approved' ? 'Approved' : 'Declined'} ${user.firstName}’s time off`)
  }
  return (
    <div className={flat ? 'req-flat' : 'panel req'}>
      <div className="row req-head">
        <Avatar first={user.firstName} last={user.lastName} seed={user.id} />
        <span className="row-body">
          <span className="row-title">
            {user.firstName} {user.lastName}
          </span>
          <span className="row-meta num">{range}</span>
          {r.reason && <span className="row-meta">“{r.reason}”</span>}
          {flat && <span className={`badge tone-${r.status === 'approved' ? 'ok' : 'danger'}`}>{r.status === 'approved' ? 'Approved' : 'Declined'}</span>}
        </span>
      </div>
      {!flat && (
        <>
          {clash > 0 && (
            <p className="req-clash">
              {clash === 1 ? '1 scheduled visit falls' : `${clash} scheduled visits fall`} in this window and will need cover.
            </p>
          )}
          <div className="req-actions">
            <Button variant="secondary" loading={busy === 'declined'} onClick={() => decide('declined')}>
              Decline
            </Button>
            <Button loading={busy === 'approved'} onClick={() => decide('approved')}>
              Approve
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
