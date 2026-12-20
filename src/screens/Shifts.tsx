import { useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Coffee, List } from 'lucide-react'
import { AppBar, Empty } from '../components/ui'
import { ShiftCard } from '../components/ShiftCard'
import { deriveStatus } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { addDays, dayKey, fmtDate, fromDayKey, sameDay, startOfDay, startOfWeek } from '../lib/time'
import type { Shift } from '../lib/types'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function Shifts() {
  const user = useSession()!
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const selected = params.get('d') ? fromDayKey(params.get('d')!) : startOfDay(new Date(now))
  const view = params.get('view') === 'month' ? 'month' : 'week'
  const mine = useDb((db) => db.shifts.filter((s) => s.caregiverId === user.id))
  const clientName = useDb((db) => (id: string) => {
    const c = db.clients.find((x) => x.id === id)
    return c ? `${c.firstName} ${c.lastName}` : ''
  })

  const byDay = useMemo(() => {
    const m = new Map<string, Shift[]>()
    for (const s of mine) {
      const k = dayKey(s.start)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(s)
    }
    return m
  }, [mine])

  const missed = mine.filter((s) => deriveStatus(s, now) === 'missed_clock_out')
  const toConfirm = mine.filter((s) => s.status === 'pending_confirmation' && new Date(s.end).getTime() > now)

  const select = (d: Date, v: 'week' | 'month' = view) => {
    const next = new URLSearchParams(params)
    next.set('d', dayKey(d))
    if (v === 'month') next.set('view', 'month')
    else next.delete('view')
    setParams(next, { replace: true })
  }

  const isToday = sameDay(selected, new Date(now))

  return (
    <>
      <AppBar
        title="Shifts"
        actions={
          <>
            {!isToday && (
              <button className="bar-text" onClick={() => select(new Date(now))}>
                Today
              </button>
            )}
            <button
              className="icon-btn"
              onClick={() => select(selected, view === 'month' ? 'week' : 'month')}
              aria-label={view === 'month' ? 'Show week list' : 'Show month calendar'}
            >
              {view === 'month' ? <List size={22} /> : <CalendarDays size={22} />}
            </button>
          </>
        }
      />
      <main className="page">
        {(missed.length > 0 || toConfirm.length > 0) && (
          <div className="banner-stack">
            {missed.map((s) => (
              <div className="banner tone-danger" key={s.id} role="alert">
                <AlertTriangle size={20} aria-hidden="true" />
                <div>
                  <strong>You didn’t clock out of {clientName(s.clientId)}’s visit</strong>
                  <span>{fmtDate(s.start)}. Clock out now so your hours are paid correctly.</span>
                  <div className="actions">
                    <Link className="btn btn-secondary" to={`/shifts/${s.id}/clock-out`}>
                      Clock out
                    </Link>
                  </div>
                </div>
              </div>
            ))}
            {toConfirm.length > 0 && (
              <div className="banner tone-warn">
                <CalendarRange size={20} aria-hidden="true" />
                <div>
                  <strong>
                    {toConfirm.length === 1 ? '1 shift needs' : `${toConfirm.length} shifts need`} your confirmation
                  </strong>
                  <div className="actions">
                    <Link className="btn btn-secondary" to={`/shifts/${toConfirm[0].id}`}>
                      Review {toConfirm.length === 1 ? 'shift' : 'first shift'}
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {view === 'week' ? (
          <WeekView selected={selected} now={now} byDay={byDay} onSelect={(d) => select(d)} />
        ) : (
          <MonthView selected={selected} now={now} byDay={byDay} onPick={(d) => select(d, 'week')} onMove={(d) => select(d, 'month')} />
        )}
      </main>
    </>
  )
}

// ── week: pill-organizer strip + agenda ─────────────────────────────────

function WeekView({ selected, now, byDay, onSelect }: { selected: Date; now: number; byDay: Map<string, Shift[]>; onSelect: (d: Date) => void }) {
  const weekStart = startOfWeek(selected)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const dayRefs = useRef<Record<string, HTMLElement | null>>({})
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = dayRefs.current[dayKey(selected)]
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - 190
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' as ScrollBehavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey(selected)])

  const weekLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(addDays(weekStart, 3))

  return (
    <>
      <div
        className="week-head"
        onPointerDown={(e) => (touch.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const t = touch.current
          touch.current = null
          if (!t) return
          const dx = e.clientX - t.x
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - t.y) * 1.5) onSelect(addDays(selected, dx < 0 ? 7 : -7))
        }}
      >
        <div className="week-title">
          <button className="icon-btn on-paper" onClick={() => onSelect(addDays(selected, -7))} aria-label="Previous week">
            <ChevronLeft size={22} />
          </button>
          <h2 aria-live="polite">{weekLabel}</h2>
          <button className="icon-btn on-paper" onClick={() => onSelect(addDays(selected, 7))} aria-label="Next week">
            <ChevronRight size={22} />
          </button>
        </div>
        <div className="pillbox" role="tablist" aria-label="Days of the week">
          {days.map((d, i) => {
            const k = dayKey(d)
            const n = byDay.get(k)?.filter((s) => !s.status.startsWith('cancelled')).length ?? 0
            const sel = sameDay(d, selected)
            const today = sameDay(d, new Date(now))
            return (
              <button
                key={k}
                role="tab"
                aria-selected={sel}
                className={`pill-cell ${today ? 'is-today' : ''}`}
                onClick={() => onSelect(d)}
                aria-label={`${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${n === 0 ? 'no visits' : n === 1 ? '1 visit' : `${n} visits`}`}
              >
                <span className="pill-lid">{DOW[i][0]}</span>
                <span className="pill-date num">{d.getDate()}</span>
                <span className="pill-dots" aria-hidden="true">
                  {Array.from({ length: Math.min(n, 3) }, (_, j) => (
                    <i key={j} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="agenda">
        {days.map((d) => {
          const k = dayKey(d)
          const list = byDay.get(k) ?? []
          const today = sameDay(d, new Date(now))
          return (
            <section key={k} className={`agenda-day ${sameDay(d, selected) ? 'is-selected' : ''}`} ref={(el) => void (dayRefs.current[k] = el)} aria-label={fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}>
              <div className={`agenda-date ${today ? 'is-today' : ''}`} aria-hidden="true">
                <span className="num">{d.getDate()}</span>
                <span>{DOW[d.getDay()]}</span>
              </div>
              <div className="agenda-list">
                {list.length === 0 ? (
                  <p className="agenda-none">No visits</p>
                ) : (
                  list.map((s) => <ShiftCard key={s.id} shift={s} to={`/shifts/${s.id}`} />)
                )}
              </div>
            </section>
          )
        })}
        {days.every((d) => !(byDay.get(dayKey(d))?.length)) && (
          <Empty icon={<Coffee size={26} />} title="Nothing scheduled this week">
            Pick up extra hours from open shifts, or check the next week.
          </Empty>
        )}
      </div>
    </>
  )
}

// ── month grid ──────────────────────────────────────────────────────────

function MonthView({ selected, now, byDay, onPick, onMove }: { selected: Date; now: number; byDay: Map<string, Shift[]>; onPick: (d: Date) => void; onMove: (d: Date) => void }) {
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1)
  const gridStart = startOfWeek(first)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(first)
  const monthShifts = [...byDay.entries()].filter(([k]) => k.startsWith(dayKey(first).slice(0, 7))).flatMap(([, v]) => v)
  const active = monthShifts.filter((s) => !s.status.startsWith('cancelled'))
  const hours = active.reduce((a, s) => a + (new Date(s.end).getTime() - new Date(s.start).getTime()) / 3600000, 0)

  return (
    <div className="month">
      <div className="week-title">
        <button className="icon-btn on-paper" onClick={() => onMove(new Date(first.getFullYear(), first.getMonth() - 1, 1))} aria-label="Previous month">
          <ChevronLeft size={22} />
        </button>
        <h2 aria-live="polite">{label}</h2>
        <button className="icon-btn on-paper" onClick={() => onMove(new Date(first.getFullYear(), first.getMonth() + 1, 1))} aria-label="Next month">
          <ChevronRight size={22} />
        </button>
      </div>
      <p className="month-sum num">
        {active.length === 1 ? '1 visit' : `${active.length} visits`}, {Math.round(hours * 10) / 10} hours scheduled
      </p>
      <div className="month-grid" role="grid" aria-label={label}>
        {DOW.map((d) => (
          <span key={d} className="month-dow" role="columnheader">
            {d[0]}
            <span className="sr-only">{d.slice(1)}</span>
          </span>
        ))}
        {cells.map((d) => {
          const k = dayKey(d)
          const n = byDay.get(k)?.filter((s) => !s.status.startsWith('cancelled')).length ?? 0
          const out = d.getMonth() !== first.getMonth()
          return (
            <button
              key={k}
              role="gridcell"
              className={`month-cell ${out ? 'is-out' : ''} ${sameDay(d, new Date(now)) ? 'is-today' : ''} ${sameDay(d, selected) ? 'is-selected' : ''}`}
              onClick={() => onPick(d)}
              aria-label={`${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${n === 0 ? 'no visits' : n === 1 ? '1 visit' : `${n} visits`}`}
            >
              <span className="num">{d.getDate()}</span>
              {n > 0 && <span className="month-count num">{n}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
