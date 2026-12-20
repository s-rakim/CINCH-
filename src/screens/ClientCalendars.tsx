import { useSearchParams } from 'react-router-dom'
import { CalendarX, CaretLeft, CaretRight } from '@phosphor-icons/react'
import { useDb, useNow, useSession } from '../lib/store'
import { addDays, dayKey, fmtDate, fromDayKey, sameDay, startOfWeek } from '../lib/time'
import { AppBar, Empty, Section } from '../components/ui'
import { VisitRow } from '../components/VisitRow'
import { MonthGrid } from './Shifts'

export function ClientCalendars() {
  const user = useSession()!
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const clients = useDb((db) => {
    const list = user.role === 'admin' ? db.clients : db.clients.filter((c) => db.shifts.some((s) => s.caregiverId === user.id && s.clientId === c.id))
    return [...list].sort((a, b) => a.lastName.localeCompare(b.lastName))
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
        <AppBar title="Client calendars" back="/more" />
        <Empty icon={CalendarX} title="No client calendars yet">
          Calendars show up for clients you’re scheduled with.
        </Empty>
      </>
    )
  }

  const first = new Date(day.getFullYear(), day.getMonth(), 1)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(startOfWeek(first), i))
  const forDay = shifts.filter((s) => sameDay(s.start, day)).sort((a, b) => a.start.localeCompare(b.start))
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(first)

  return (
    <>
      <AppBar title="Client calendars" back />
      <main className="page">
        <div className="pad cal-pick">
          <label className="label" htmlFor="cal-client">
            Client
          </label>
          <select id="cal-client" className="select" value={clientId} onChange={(e) => set({ client: e.target.value })}>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName}
              </option>
            ))}
          </select>
        </div>
        <div className="month">
          <div className="month-nav">
            <h2 aria-live="polite">{label}</h2>
            <button className="icon-btn" onClick={() => set({ d: dayKey(new Date(first.getFullYear(), first.getMonth() - 1, 1)) })} aria-label="Previous month">
              <CaretLeft size={20} />
            </button>
            <button className="icon-btn" onClick={() => set({ d: dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 1)) })} aria-label="Next month">
              <CaretRight size={20} />
            </button>
          </div>
          <MonthGrid
            label={label}
            first={first}
            cells={cells}
            now={now}
            selected={day}
            count={(d) => shifts.filter((s) => sameDay(s.start, d) && !s.status.startsWith('cancelled')).length}
            onPick={(d) => set({ d: dayKey(d) })}
          />
        </div>
        <Section title={fmtDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}>
          {forDay.length === 0 ? (
            <p className="prose muted">No visits this day.</p>
          ) : (
            <div className="list">
              {forDay.map((s) => (
                <VisitRow key={s.id} shift={s} to={`/shifts/${s.id}`} show="caregiver" />
              ))}
            </div>
          )}
        </Section>
      </main>
    </>
  )
}
