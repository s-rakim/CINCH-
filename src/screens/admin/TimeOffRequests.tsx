import { useState } from 'react'
import { AirplaneTilt, Check, Warning, X } from '@phosphor-icons/react'
import { decideTimeOff } from '../../lib/api'
import { useDb } from '../../lib/store'
import { dayKey, fmtDate } from '../../lib/time'
import type { TimeOff } from '../../lib/types'
import { AppBar, Button, Empty, Section, useToast } from '../../components/ui'

export function TimeOffRequests() {
  const requests = useDb((db) => [...db.timeOff].sort((a, b) => a.start.localeCompare(b.start)))
  const pending = requests.filter((r) => r.status === 'pending')
  const decided = requests.filter((r) => r.status !== 'pending')
  return (
    <>
      <AppBar title="Time off" />
      <main className="page with-nav">
        {requests.length === 0 && (
          <Empty icon={AirplaneTilt} title="No time-off requests">
            Requests from caregivers show up here for you to approve.
          </Empty>
        )}
        {requests.length > 0 && pending.length === 0 && (
          <p className="page-lede pad">Nothing waiting on you. New requests show up at the top.</p>
        )}
        {pending.length > 0 && (
          <Section title="Waiting on you" aside={pending.length}>
            <div className="list">
              {pending.map((r) => (
                <Request key={r.id} r={r} />
              ))}
            </div>
          </Section>
        )}
        {decided.length > 0 && (
          <Section title="Decided">
            <div className="list">
              {decided.map((r) => (
                <Request key={r.id} r={r} />
              ))}
            </div>
          </Section>
        )}
      </main>
    </>
  )
}

function Request({ r }: { r: TimeOff }) {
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
  const pending = r.status === 'pending'
  return (
    <div className="request">
      <div className="request-text">
        <span className="row-title">
          {user.firstName} {user.lastName}
        </span>
        <span className="row-sub num">{range}</span>
        {r.reason && <span className="request-reason">“{r.reason}”</span>}
        {pending && clash > 0 && (
          <span className="status tone-warn">
            <Warning size={16} weight="fill" aria-hidden="true" />
            {clash === 1 ? '1 visit in this window needs cover' : `${clash} visits in this window need cover`}
          </span>
        )}
        {!pending && (
          <span className={`status ${r.status === 'approved' ? 'tone-ok' : 'tone-danger'}`}>
            {r.status === 'approved' ? <Check size={16} weight="bold" aria-hidden="true" /> : <X size={16} weight="bold" aria-hidden="true" />}
            {r.status === 'approved' ? 'Approved' : 'Declined'}
          </span>
        )}
      </div>
      {pending && (
        <div className="request-actions">
          <Button variant="secondary" size="sm" loading={busy === 'declined'} onClick={() => decide('declined')}>
            Decline
          </Button>
          <Button size="sm" loading={busy === 'approved'} onClick={() => decide('approved')}>
            Approve
          </Button>
        </div>
      )}
    </div>
  )
}
