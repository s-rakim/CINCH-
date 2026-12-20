import { useState } from 'react'
import { Check, Clock4, Hand } from 'lucide-react'
import { ApiError, assignShift, requestOpenShift, withdrawRequest } from '../lib/api'
import { useDb, useNow, useSession } from '../lib/store'
import { dayKey, relativeDay } from '../lib/time'
import type { Shift } from '../lib/types'
import { AppBar, Avatar, Button, Empty, useToast } from '../components/ui'
import { ShiftCard } from '../components/ShiftCard'

export function OpenShifts() {
  const user = useSession()!
  const now = useNow()
  const shifts = useDb((db) => db.shifts.filter((s) => s.status === 'open' && new Date(s.start).getTime() > now))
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
      <main className="page">
        {!admin && shifts.length > 0 && (
          <p className="page-lede">Request a shift and the office will confirm it with you. Requests don’t guarantee the shift.</p>
        )}
        {shifts.length === 0 ? (
          <Empty icon={<Clock4 size={26} />} title="No open shifts right now">
            {admin ? 'Shifts you post without a caregiver show up here.' : 'When the office posts a shift that needs cover, it shows up here.'}
          </Empty>
        ) : (
          [...groups.entries()].map(([k, list]) => (
            <section className="section" key={k}>
              <h2 className="section-title">{relativeDay(list[0].start, new Date(now))}</h2>
              <div className="card-stack">
                {list.map((s) => (
                  <OpenItem key={s.id} shift={s} admin={admin} userId={user.id} />
                ))}
              </div>
            </section>
          ))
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
    return x ? db.clients.find((c) => c.id === x.clientId) ?? null : null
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
    <div className="joined-card">
      <ShiftCard shift={shift} to={`/shifts/${shift.id}`} joined />
      <div className="joined-foot">
        {!admin &&
          (clash ? (
            <p className="clash-note">
              Overlaps your visit with {clash.firstName} {clash.lastName}
            </p>
          ) : requested ? (
            <>
              <span className="requested">
                <Check size={18} aria-hidden="true" /> Requested
              </span>
              <Button variant="ghost" loading={busy === 'w'} onClick={() => run('w', () => withdrawRequest(shift.id, userId), 'Request withdrawn')}>
                Withdraw
              </Button>
            </>
          ) : (
            <Button variant="secondary" block loading={busy === 'r'} onClick={() => run('r', () => requestOpenShift(shift.id, userId), 'Shift requested. The office will confirm.')}>
              <Hand size={18} aria-hidden="true" /> Request shift
            </Button>
          ))}
        {admin && (
          <div className="assign">
            {requesters.length > 0 ? (
              <>
                <p className="hint">{requesters.length === 1 ? '1 request' : `${requesters.length} requests`}</p>
                {requesters.map((u) => (
                  <div className="assign-row" key={u.id}>
                    <Avatar first={u.firstName} last={u.lastName} seed={u.id} size="sm" />
                    <span className="row-body">
                      {u.firstName} {u.lastName}
                    </span>
                    <Button variant="secondary" loading={busy === u.id} onClick={() => run(u.id, () => assignShift(shift.id, u.id), `Assigned to ${u.firstName}`)}>
                      Assign
                    </Button>
                  </div>
                ))}
              </>
            ) : (
              <div className="assign-row">
                <label className="sr-only" htmlFor={`pick-${shift.id}`}>
                  Caregiver
                </label>
                <select id={`pick-${shift.id}`} className="select" value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">No requests yet. Assign someone…</option>
                  {caregivers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName}
                    </option>
                  ))}
                </select>
                <Button variant="secondary" disabled={!pick} loading={busy === 'a'} onClick={() => run('a', () => assignShift(shift.id, pick), 'Shift assigned')}>
                  Assign
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
