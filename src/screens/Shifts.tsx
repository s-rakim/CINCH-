import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarBlank, CaretLeft, CaretRight, Coffee, ListBullets, Question, WarningCircle } from '@phosphor-icons/react'
import { AppBar, Button, Empty } from '../components/ui'
import { VisitRow } from '../components/VisitRow'
import { canClockIn, clockInOpensAt, deriveStatus } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { addDays, dayKey, fmtDate, fmtDuration, fmtRange, fmtTime, fromDayKey, relativeDay, sameDay, startOfDay, startOfWeek } from '../lib/time'
import type { Client, Shift } from '../lib/types'
import { ClockInSheet } from './ShiftDetail'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const isCancelled = (s: Shift) => s.status.startsWith('cancelled')

export function Shifts() {
  const user = useSession()!
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const selected = params.get('d') ? fromDayKey(params.get('d')!) : startOfDay(new Date(now))
  const view = params.get('view') === 'month' ? 'month' : 'week'
  const mine = useDb((db) => db.shifts.filter((s) => s.caregiverId === user.id))
  const clients = useDb((db) => db.clients)
  const clientOf = (id: string) => clients.find((c) => c.id === id)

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
        title="Schedule"
        flat={view === 'week'}
        actions={
          <>
            {!isToday && (
              <Button variant="text" size="sm" onClick={() => select(new Date(now))}>
                Today
              </Button>
            )}
            <button
              className="icon-btn"
              onClick={() => select(selected, view === 'month' ? 'week' : 'month')}
              aria-label={view === 'month' ? 'Show week list' : 'Show month'}
            >
              {view === 'month' ? <ListBullets size={24} /> : <CalendarBlank size={24} />}
            </button>
          </>
        }
      />
      {view === 'week' ? (
        <WeekView
          selected={selected}
          now={now}
          byDay={byDay}
          onSelect={(d) => select(d)}
          clientOf={clientOf}
          banners={
            (missed.length > 0 || toConfirm.length > 0) && (
              <div className="banners">
                {missed.map((s) => {
                  const c = clientOf(s.clientId)
                  return (
                    <div className="banner tone-danger" key={s.id} role="alert">
                      <WarningCircle size={20} weight="fill" aria-hidden="true" />
                      <div className="banner-text">
                        <strong>You didn’t clock out of {c ? `${c.firstName} ${c.lastName}’s` : 'a'} visit</strong>
                        <span className="num">
                          {relativeDay(s.start, new Date(now))}, {fmtRange(s.start, s.end)}. Clock out so the hours are paid right.
                        </span>
                      </div>
                      <Link className="btn btn-secondary btn-sm" to={`/shifts/${s.id}/clock-out`}>
                        Clock out
                      </Link>
                    </div>
                  )
                })}
                {toConfirm.length > 0 && (
                  <div className="banner tone-warn">
                    <Question size={20} weight="fill" aria-hidden="true" />
                    <div className="banner-text">
                      <strong>{toConfirm.length === 1 ? '1 visit needs' : `${toConfirm.length} visits need`} your confirmation</strong>
                      <span>The office is holding {toConfirm.length === 1 ? 'it' : 'them'} until you answer.</span>
                    </div>
                    <Link className="btn btn-secondary btn-sm" to={`/shifts/${toConfirm[0].id}`}>
                      Review
                    </Link>
                  </div>
                )}
              </div>
            )
          }
        />
      ) : (
        <main className="page with-nav">
          <MonthView selected={selected} now={now} byDay={byDay} onPick={(d) => select(d, 'week')} onMove={(d) => select(d, 'month')} />
        </main>
      )}
    </>
  )
}

// ── week: day strip + agenda ────────────────────────────────────────────

function WeekView({
  selected,
  now,
  byDay,
  onSelect,
  clientOf,
  banners,
}: {
  selected: Date
  now: number
  byDay: Map<string, Shift[]>
  onSelect: (d: Date) => void
  clientOf: (id: string) => Client | undefined
  banners: ReactNode
}) {
  const weekStart = startOfWeek(selected)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const dayRefs = useRef<Record<string, HTMLElement | null>>({})
  const head = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const today = new Date(now)

  // Today's visit that needs the caregiver next: the one on the clock, or the next one to start.
  const focus = useMemo(() => {
    const todays = (byDay.get(dayKey(today)) ?? []).filter((s) => !isCancelled(s))
    return (
      todays.find((s) => s.status === 'in_progress') ??
      todays
        .filter((s) => (s.status === 'scheduled' || s.status === 'pending_confirmation') && !s.clockIn && new Date(s.end).getTime() > now)
        .sort((a, b) => a.start.localeCompare(b.start))[0]
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byDay, dayKey(today), Math.floor(now / 60000)])

  useEffect(() => {
    const el = dayRefs.current[dayKey(selected)]
    if (!el) return
    const offset = head.current ? head.current.getBoundingClientRect().height + 64 : 180
    const top = el.getBoundingClientRect().top + window.scrollY - offset
    const isFirst = dayKey(selected) === dayKey(weekStart)
    window.scrollTo({ top: isFirst ? 0 : Math.max(0, top), behavior: 'instant' as ScrollBehavior })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey(selected)])

  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(addDays(weekStart, 3))
  const weekEmpty = days.every((d) => !(byDay.get(dayKey(d)) ?? []).length)

  return (
    <>
      <div
        className="weekbar"
        ref={head}
        onPointerDown={(e) => (touch.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const t = touch.current
          touch.current = null
          if (!t) return
          const dx = e.clientX - t.x
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - t.y) * 1.5) onSelect(addDays(selected, dx < 0 ? 7 : -7))
        }}
      >
        <div className="weekbar-nav">
          <h2 aria-live="polite">{monthLabel}</h2>
          <button className="icon-btn" onClick={() => onSelect(addDays(selected, -7))} aria-label="Previous week">
            <CaretLeft size={20} />
          </button>
          <button className="icon-btn" onClick={() => onSelect(addDays(selected, 7))} aria-label="Next week">
            <CaretRight size={20} />
          </button>
        </div>
        <div className="weekdays" role="tablist" aria-label="Days this week">
          {days.map((d, i) => {
            const k = dayKey(d)
            const n = (byDay.get(k) ?? []).filter((s) => !isCancelled(s)).length
            const sel = sameDay(d, selected)
            const isToday = sameDay(d, today)
            return (
              <button
                key={k}
                role="tab"
                aria-selected={sel}
                className={`wd ${isToday ? 'is-today' : ''}`}
                onClick={() => onSelect(d)}
                aria-label={`${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}, ${n === 0 ? 'no visits' : n === 1 ? '1 visit' : `${n} visits`}`}
              >
                <span className="wd-name">{DOW[i]}</span>
                <span className="wd-num num">{d.getDate()}</span>
                <span className={`wd-dot ${n ? 'has' : ''}`} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      </div>

      <main className="page with-nav">
        {banners}
        {weekEmpty ? (
          <Empty
            icon={Coffee}
            title="Nothing scheduled this week"
            action={
              <Link className="btn btn-secondary" to="/open-shifts">
                See open shifts
              </Link>
            }
          >
            Pick up extra hours from open shifts, or check next week.
          </Empty>
        ) : (
          days.map((d) => {
            const k = dayKey(d)
            const list = byDay.get(k) ?? []
            const isToday = sameDay(d, today)
            return (
              <section key={k} className="day" ref={(el) => void (dayRefs.current[k] = el)} aria-labelledby={`day-${k}`}>
                <h3 className="day-head" id={`day-${k}`}>
                  <span>{fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
                  {isToday && <span className="day-today">Today</span>}
                  {list.length === 0 && <span className="day-none">No visits</span>}
                </h3>
                {list.length > 0 && (
                  <div className="list">
                    {list.map((s) =>
                      focus && s.id === focus.id ? (
                        <FocusVisit key={s.id} shift={s} now={now} client={clientOf(s.clientId)} />
                      ) : (
                        <VisitRow key={s.id} shift={s} to={`/shifts/${s.id}`} />
                      ),
                    )}
                  </div>
                )}
              </section>
            )
          })
        )}
      </main>
    </>
  )
}

/** Today's next visit, opened in place with the one action that matters right now. */
function FocusVisit({ shift, now, client }: { shift: Shift; now: number; client?: Client }) {
  const [clockOpen, setClockOpen] = useState(false)
  const navigate = useNavigate()
  const start = new Date(shift.start).getTime()
  const inProgress = shift.status === 'in_progress'
  const pending = shift.status === 'pending_confirmation'
  const ready = canClockIn(shift, now)
  const opensAt = clockInOpensAt(shift)

  let note: string
  if (inProgress && shift.clockIn) note = `On the clock since ${fmtTime(shift.clockIn.at)}, ${fmtDuration(now - new Date(shift.clockIn.at).getTime())}`
  else if (pending) note = 'The office asked you to confirm this visit.'
  else if (!ready && now < opensAt.getTime()) note = `Clock in opens at ${fmtTime(opensAt)}`
  else if (start > now) note = start - now > 90 * 60000 ? `Starts at ${fmtTime(shift.start)}` : `Starts in ${fmtDuration(start - now)}`
  else note = `Started ${fmtDuration(now - start)} ago`

  return (
    <div className="focus">
      <VisitRow shift={shift} to={`/shifts/${shift.id}`} />
      <div className="focus-act">
        <p className="focus-note num">{note}</p>
        {inProgress && (
          <Button block onClick={() => navigate(`/shifts/${shift.id}/clock-out`)}>
            Clock out
          </Button>
        )}
        {ready && (
          <Button block onClick={() => setClockOpen(true)}>
            Clock in
          </Button>
        )}
        {pending && (
          <Link className="btn btn-secondary btn-block" to={`/shifts/${shift.id}`}>
            Review visit
          </Link>
        )}
      </div>
      {client && ready && <ClockInSheet open={clockOpen} onClose={() => setClockOpen(false)} shift={shift} client={client} />}
    </div>
  )
}

// ── month grid ──────────────────────────────────────────────────────────

function MonthView({ selected, now, byDay, onPick, onMove }: { selected: Date; now: number; byDay: Map<string, Shift[]>; onPick: (d: Date) => void; onMove: (d: Date) => void }) {
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1)
  const gridStart = startOfWeek(first)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(first)
  const monthShifts = [...byDay.entries()].filter(([k]) => k.startsWith(dayKey(first).slice(0, 7))).flatMap(([, v]) => v)
  const active = monthShifts.filter((s) => !isCancelled(s))
  const hours = active.reduce((a, s) => a + (new Date(s.end).getTime() - new Date(s.start).getTime()) / 3600000, 0)

  return (
    <div className="month">
      <div className="month-nav">
        <h2 aria-live="polite">{label}</h2>
        <button className="icon-btn" onClick={() => onMove(new Date(first.getFullYear(), first.getMonth() - 1, 1))} aria-label="Previous month">
          <CaretLeft size={20} />
        </button>
        <button className="icon-btn" onClick={() => onMove(new Date(first.getFullYear(), first.getMonth() + 1, 1))} aria-label="Next month">
          <CaretRight size={20} />
        </button>
      </div>
      <p className="month-sum num">
        {active.length === 1 ? '1 visit' : `${active.length} visits`}, {Math.round(hours * 10) / 10} hours
      </p>
      <MonthGrid
        label={label}
        first={first}
        cells={cells}
        now={now}
        selected={selected}
        count={(d) => (byDay.get(dayKey(d)) ?? []).filter((s) => !isCancelled(s)).length}
        onPick={onPick}
      />
    </div>
  )
}

export function MonthGrid({
  label,
  first,
  cells,
  now,
  selected,
  count,
  onPick,
}: {
  label: string
  first: Date
  cells: Date[]
  now: number
  selected: Date
  count: (d: Date) => number
  onPick: (d: Date) => void
}) {
  return (
    <div className="month-grid" role="grid" aria-label={label}>
      <div className="mg-row" role="row">
        {DOW.map((d) => (
          <span key={d} className="mg-dow" role="columnheader" aria-label={d}>
            {d[0]}
          </span>
        ))}
      </div>
      {Array.from({ length: 6 }, (_, r) => (
        <div className="mg-row" role="row" key={r}>
          {cells.slice(r * 7, r * 7 + 7).map((d) => {
            const n = count(d)
            const out = d.getMonth() !== first.getMonth()
            return (
              <button
                key={dayKey(d)}
                role="gridcell"
                aria-selected={sameDay(d, selected)}
                className={`mg-cell ${out ? 'is-out' : ''} ${sameDay(d, new Date(now)) ? 'is-today' : ''}`}
                onClick={() => onPick(d)}
                aria-label={`${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${n === 0 ? 'no visits' : n === 1 ? '1 visit' : `${n} visits`}`}
              >
                <span className="mg-num num">{d.getDate()}</span>
                <span className={`wd-dot ${n ? 'has' : ''}`} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
