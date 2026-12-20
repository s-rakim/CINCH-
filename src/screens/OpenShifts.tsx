import { useState } from 'react'
import { CalendarPlus, Check, Warning } from '@phosphor-icons/react'
import { ApiError, assignShift, requestOpenShift, withdrawRequest } from '../lib/api'
import { useDb, useNow, useSession } from '../lib/store'
import { dayKey, relativeDay } from '../lib/time'
import type { Shift } from '../lib/types'
import { AppBar, Button, Empty, useToast } from '../components/ui'
import { VisitRow } from '../components/VisitRow'

export function OpenShifts() {
  const user = useSession()!
  const now = useNow()
  const shifts = useDb((db) => db.shifts.filter((s) => s.status === 'open' && new Date(s.start).getTime() > now).sort((a, b) => a.start.localeCompare(b.start)))
  const groups = new Map<string, Shift[]>()
  for (const s of shifts) {
    const k = dayKey(s.start)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(s)
  }
  const admin = user.role === 'admin'

  return (
    <>
      <AppBar title="Open shifts" />
      <main className="page with-nav">
        {shifts.length === 0 ? (
          <Empty icon={CalendarPlus} title="No open shifts right now">
            {admin ? 'Shifts you post without a caregiver show up here.' : 'When the office posts a visit that needs cover, it shows up here.'}
          </Empty>
        ) : (
          <>
            {!admin && <p className="page-lede pad">Ask for a shift and the office confirms it with you. Asking doesn’t guarantee it’s yours.</p>}
            {[...groups.entries()].map(([k, list]) => (
              <section className="day" key={k} aria-labelledby={`open-${k}`}>
                <h2 className="day-head" id={`open-${k}`}>
                  <span>{relativeDay(list[0].start, new Date(now))}</span>
                </h2>
                <div className="list">
                  {list.map((s) => (
                    <OpenItem key={s.id} shift={s} admin={admin} userId={user.id} />
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </main>
    </>
  )
}

function OpenItem({ shift, admin, userId }: { shift: Shift; admin: boolean; userId: string }) {
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useToast()
  const requested = shift.requests.includes(userId)
  const requesters = useDb((db) => shift.requests.map((r) => db.users.find((u) => u.id === r)!).filter(Boolean))
  const caregivers = useDb((db) => db.users.filter((u) => u.role === 'caregiver'))
  const [pick, setPick] = useState('')
  const clash = useDb((db) => {
    if (admin) return null
    const x = db.shifts.find((o) => o.caregiverId === userId && !o.status.startsWith('cancelled') && o.start < shift.end && o.end > shift.start)
    return x ? (db.clients.find((c) => c.id === x.clientId) ?? null) : null
  })

  const run = async (key: string, fn: () => Promise<void>, msg: string) => {
    setBusy(key)
    try {
      await fn()
      toast(msg)
    } catch (e) {
      toast((e as ApiError).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="open-item" data-requests={shift.requests.length}>
      <VisitRow shift={shift} to={`/shifts/${shift.id}`} hideStatus="open" />
      <div className="open-act">
        {!admin &&
          (clash ? (
            <p className="open-note tone-warn">
              <Warning size={16} weight="fill" aria-hidden="true" />
              Overlaps your visit with {clash.firstName} {clash.lastName}
            </p>
          ) : requested ? (
            <div className="open-row">
              <span className="open-done">
                <Check size={18} weight="bold" aria-hidden="true" /> Requested
              </span>
              <Button variant="text" size="sm" loading={busy === 'w'} onClick={() => run('w', () => withdrawRequest(shift.id, userId), 'Request withdrawn')}>
                Withdraw
              </Button>
            </div>
          ) : (
            <Button variant="secondary" size="sm" loading={busy === 'r'} onClick={() => run('r', () => requestOpenShift(shift.id, userId), 'Shift requested')}>
              Request shift
            </Button>
          ))}
        {admin &&
          (requesters.length > 0 ? (
            <div className="assign">
              <p className="hint num">{requesters.length === 1 ? '1 request' : `${requesters.length} requests`}</p>
              {requesters.map((u) => (
                <div className="open-row" key={u.id}>
                  <span className="assign-name">
                    {u.firstName} {u.lastName}
                  </span>
                  <Button variant="secondary" size="sm" loading={busy === u.id} onClick={() => run(u.id, () => assignShift(shift.id, u.id), `Assigned to ${u.firstName}`)}>
                    Assign
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="assign">
              <p className="hint">No requests yet</p>
              <div className="open-row">
                <label className="sr-only" htmlFor={`pick-${shift.id}`}>
                  Caregiver for this shift
                </label>
                <select id={`pick-${shift.id}`} className="select select-sm" value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">Choose a caregiver</option>
                  {caregivers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
                <Button variant="secondary" size="sm" disabled={!pick} loading={busy === 'a'} onClick={() => run('a', () => assignShift(shift.id, pick), 'Shift assigned')}>
                  Assign
                </Button>
              </div>
            </div>
          ))}
      </div>
    </div>
  )
}
