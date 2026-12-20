import { useSearchParams } from 'react-router-dom'
import { CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react'
import { deriveStatus, STATUS_META } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { addDays, dayKey, fmtDate, fromDayKey, sameDay, startOfWeek } from '../lib/time'
import { AppBar, Empty } from '../components/ui'
import { ShiftCard } from '../components/ShiftCard'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

export function ClientCalendars() {
  const user = useSession()!
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const clients = useDb((db) => {
    if (user.role === 'admin') return db.clients
    const ids = new Set(db.shifts.filter((s) => s.caregiverId === user.id).map((s) => s.clientId))
    return db.clients.filter((c) => ids.has(c.id))
  })
  const clientId = params.get('client') ?? clients[0]?.id ?? ''
  const day = params.get('d') ? fromDayKey(params.get('d')!) : new Date(now)
  const shifts = useDb((db) => db.shifts.filter((s) => s.clientId === clientId))

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([k, v]) => next.set(k, v))
    setParams(next, { replace: true })
  }

  if (!clients.length) {
    return (
      <>
        <AppBar title="Client calendars" />
        <Empty icon={<CalendarX2 size={26} />} title="No client calendars yet">
          Calendars show up for clients you’re scheduled with.
        </Empty>
      </>
    )
  }

  const first = new Date(day.getFullYear(), day.getMonth(), 1)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(startOfWeek(first), i))
  const forDay = shifts.filter((s) => sameDay(s.start, day))
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(first)

  return (
    <>
      <AppBar title="Client calendars" />
      <main className="page">
        <div className="section">
          <label className="label" htmlFor="cal-client">
            Client
          </label>
          <select id="cal-client" className="select" value={clientId} onChange={(e) => set({ client: e.target.value })} style={{ marginTop: '0.375rem' }}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName}
              </option>
            ))}
          </select>
        </div>
        <div className="month">
          <div className="week-title">
            <button className="icon-btn on-paper" onClick={() => set({ d: dayKey(new Date(first.getFullYear(), first.getMonth() - 1, 1)) })} aria-label="Previous month">
              <ChevronLeft size={22} />
            </button>
            <h2 aria-live="polite">{label}</h2>
            <button className="icon-btn on-paper" onClick={() => set({ d: dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 1)) })} aria-label="Next month">
              <ChevronRight size={22} />
            </button>
          </div>
          <div className="month-grid" role="grid" aria-label={label}>
            {DOW.map((d, i) => (
              <span key={i} className="month-dow" role="columnheader">
                {d}
              </span>
            ))}
            {cells.map((d) => {
              const list = shifts.filter((s) => sameDay(s.start, d))
              const out = d.getMonth() !== first.getMonth()
              return (
                <button
                  key={dayKey(d)}
                  role="gridcell"
                  className={`month-cell ${out ? 'is-out' : ''} ${sameDay(d, new Date(now)) ? 'is-today' : ''} ${sameDay(d, day) ? 'is-selected' : ''}`}
                  onClick={() => set({ d: dayKey(d) })}
                  aria-label={`${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${list.length === 0 ? 'no visits' : list.length === 1 ? '1 visit' : `${list.length} visits`}`}
                >
                  <span className="num">{d.getDate()}</span>
                  <span className="cal-ticks" aria-hidden="true">
                    {list.slice(0, 3).map((s) => (
                      <i key={s.id} className={`tone-${STATUS_META[deriveStatus(s, now)].tone}`} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">{fmtDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          {forDay.length === 0 ? (
            <div className="panel">
              <p className="prose">No visits this day.</p>
            </div>
          ) : (
            <div className="card-stack">
              {forDay.map((s) => (
                <ShiftCard key={s.id} shift={s} to={`/shifts/${s.id}`} show="caregiver" />
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  )
}
