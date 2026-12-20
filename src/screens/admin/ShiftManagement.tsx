import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarBlank, CaretDown, CaretLeft, CaretRight, Check, FunnelSimple, Plus, Warning } from '@phosphor-icons/react'
import { adminLabel, deriveStatus, FILTER_STATUSES } from '../../lib/shifts'
import { useDb, useNow } from '../../lib/store'
import { addDays, dayKey, fmtDate, fromDayKey, startOfWeek } from '../../lib/time'
import type { Shift, ShiftStatus } from '../../lib/types'
import { AppBar, Button, Empty, Sheet } from '../../components/ui'
import { VisitRow } from '../../components/VisitRow'

const ATTENTION: ShiftStatus[] = ['missed_clock_in', 'missed_clock_out', 'attention', 'pending_confirmation']

export function ShiftManagement() {
  const now = useNow()
  const [params, setParams] = useSearchParams()
  const [filterOpen, setFilterOpen] = useState(false)
  const weekStart = params.get('w') ? fromDayKey(params.get('w')!) : startOfWeek(new Date(now))
  const weekEnd = addDays(weekStart, 7)
  const by = params.get('by') === 'caregiver' ? 'caregiver' : 'client'
  const statuses = (params.get('st')?.split(',').filter(Boolean) ?? []) as ShiftStatus[]
  const locs = params.get('loc')?.split(',').filter(Boolean) ?? []

  const db = useDb((d) => d)
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const inWeek = useMemo(
    () => db.shifts.filter((s) => new Date(s.start) >= weekStart && new Date(s.start) < weekEnd),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.shifts, weekStart.getTime()],
  )
  const filtered = inWeek.filter((s) => {
    const st = deriveStatus(s, now)
    if (statuses.length && !statuses.includes(st)) return false
    if (locs.length) {
      const c = db.clients.find((x) => x.id === s.clientId)
      if (!c || !locs.includes(c.locationId)) return false
    }
    return true
  })
  const needAttention = inWeek.filter((s) => ATTENTION.includes(deriveStatus(s, now))).length

  const groups = new Map<string, { name: string; sort: string; shifts: Shift[] }>()
  for (const s of filtered) {
    const key = by === 'client' ? s.clientId : (s.caregiverId ?? 'none')
    if (!groups.has(key)) {
      if (by === 'client') {
        const c = db.clients.find((x) => x.id === key)!
        groups.set(key, { name: `${c.firstName} ${c.lastName}`, sort: c.lastName, shifts: [] })
      } else {
        const u = db.users.find((x) => x.id === key)
        groups.set(key, { name: u ? `${u.firstName} ${u.lastName}` : 'Open shifts', sort: u ? u.lastName : '~', shifts: [] })
      }
    }
    groups.get(key)!.shifts.push(s)
  }
  const sorted = [...groups.entries()].sort((a, b) => a[1].sort.localeCompare(b[1].sort))
  // Without an explicit choice, the first group starts open. "-" records "all closed".
  const expanded = new Set(params.has('open') ? params.get('open')!.split(',').filter((x) => x && x !== '-') : sorted.slice(0, 1).map(([k]) => k))
  const activeFilters = statuses.length + locs.length
  const attentionOnly = statuses.length === ATTENTION.length && ATTENTION.every((a) => statuses.includes(a))

  const toggleGroup = (k: string) => {
    const n = new Set(expanded)
    if (n.has(k)) n.delete(k)
    else n.add(k)
    set({ open: [...n].join(',') || '-' })
  }

  return (
    <>
      <AppBar title="Schedule" flat />
      <div className="mgmt-tools">
        <div className="weekbar-nav">
          <h2 className="num" aria-live="polite">
            {fmtDate(weekStart, { month: 'short', day: 'numeric' })} – {fmtDate(addDays(weekStart, 6), { month: 'short', day: 'numeric' })}
          </h2>
          <button className="icon-btn" onClick={() => set({ w: dayKey(addDays(weekStart, -7)) })} aria-label="Previous week">
            <CaretLeft size={20} />
          </button>
          <button className="icon-btn" onClick={() => set({ w: dayKey(addDays(weekStart, 7)) })} aria-label="Next week">
            <CaretRight size={20} />
          </button>
        </div>
        <div className="mgmt-row">
          <div className="segmented is-small" role="group" aria-label="Group by">
            <button aria-pressed={by === 'client'} onClick={() => set({ by: null, open: null })}>
              By client
            </button>
            <button aria-pressed={by === 'caregiver'} onClick={() => set({ by: 'caregiver', open: null })}>
              By caregiver
            </button>
          </div>
          <button className="chip filter-btn" data-on={activeFilters > 0} onClick={() => setFilterOpen(true)} aria-label={activeFilters ? `Filter, ${activeFilters} on` : 'Filter'}>
            <FunnelSimple size={18} aria-hidden="true" />
            <span className="filter-label">Filter</span>
            {activeFilters > 0 && <span className="num">{activeFilters}</span>}
          </button>
        </div>
        <div className="mgmt-sum">
          <span className="num">
            {filtered.length === 1 ? '1 shift' : `${filtered.length} shifts`}
            {activeFilters > 0 && ` of ${inWeek.length}`}
          </span>
          {needAttention > 0 && (
            <button className="chip attn" onClick={() => set({ st: attentionOnly ? null : ATTENTION.join(',') })} aria-pressed={attentionOnly}>
              {attentionOnly ? <Check size={16} weight="bold" aria-hidden="true" /> : <Warning size={16} weight="fill" aria-hidden="true" className="tone-warn" />}
              <span className="num">{needAttention === 1 ? '1 needs attention' : `${needAttention} need attention`}</span>
            </button>
          )}
        </div>
      </div>
      <main className="page with-fab">
        {sorted.length === 0 ? (
          activeFilters ? (
            <Empty
              icon={FunnelSimple}
              title="No shifts match these filters"
              action={
                <Button variant="secondary" onClick={() => set({ st: null, loc: null })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <Empty icon={CalendarBlank} title="Nothing scheduled this week">
              Add a shift, or move to another week.
            </Empty>
          )
        ) : (
          <div className="groups">
            {sorted.map(([k, g]) => {
              const open = expanded.has(k)
              const flags = g.shifts.filter((s) => ATTENTION.includes(deriveStatus(s, now))).length
              return (
                <section className={`group ${open ? 'is-open' : ''}`} key={k}>
                  <h2>
                    <button className="group-head" aria-expanded={open} onClick={() => toggleGroup(k)}>
                      <span className="group-text">
                        <span className="group-name">{g.name}</span>
                        <span className="group-sub num">
                          {g.shifts.length === 1 ? '1 shift' : `${g.shifts.length} shifts`}
                          {flags > 0 && (
                            <span className="tone-warn">
                              , {flags === 1 ? '1 needs attention' : `${flags} need attention`}
                            </span>
                          )}
                        </span>
                      </span>
                      <CaretDown size={20} className="group-caret" aria-hidden="true" />
                    </button>
                  </h2>
                  {open && (
                    <div className="list">
                      {g.shifts
                        .sort((a, b) => a.start.localeCompare(b.start))
                        .map((s) => (
                          <VisitRow key={s.id} shift={s} to={`/shifts/${s.id}`} show={by === 'client' ? 'caregiver' : 'client'} dated hideStatus={k === 'none' ? 'open' : undefined} />
                        ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </main>
      <Link className="fab" to={`/manage/new?d=${dayKey(weekStart.getTime() > now ? weekStart : new Date(now))}`}>
        <Plus size={24} aria-hidden="true" />
        Add shift
      </Link>
      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        statuses={statuses}
        locs={locs}
        locations={db.locations}
        onApply={(st, lc) => {
          set({ st: st.join(','), loc: lc.join(',') })
          setFilterOpen(false)
        }}
      />
    </>
  )
}

function FilterSheet({
  open,
  onClose,
  statuses,
  locs,
  locations,
  onApply,
}: {
  open: boolean
  onClose: () => void
  statuses: ShiftStatus[]
  locs: string[]
  locations: { id: string; name: string }[]
  onApply: (s: ShiftStatus[], l: string[]) => void
}) {
  const [st, setSt] = useState<ShiftStatus[]>(statuses)
  const [lc, setLc] = useState<string[]>(locs)
  const [lastOpen, setLastOpen] = useState(open)
  if (open !== lastOpen) {
    setLastOpen(open)
    if (open) {
      setSt(statuses)
      setLc(locs)
    }
  }
  const all = st.length === FILTER_STATUSES.length
  const flip = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x])

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter shifts"
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              setSt([])
              setLc([])
            }}
          >
            Clear all
          </Button>
          <Button onClick={() => onApply(st.length === FILTER_STATUSES.length ? [] : st, lc.length === locations.length ? [] : lc)}>Show shifts</Button>
        </>
      }
    >
      <fieldset className="fs">
        <legend>Status</legend>
        <div className="chips">
          <button className="chip" aria-pressed={all} onClick={() => setSt(all ? [] : [...FILTER_STATUSES])}>
            {all && <Check size={16} weight="bold" aria-hidden="true" />}
            Every status
          </button>
          {FILTER_STATUSES.map((s) => (
            <button key={s} className="chip" aria-pressed={st.includes(s)} onClick={() => setSt(flip(st, s))}>
              {st.includes(s) && <Check size={16} weight="bold" aria-hidden="true" />}
              {adminLabel(s)}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="fs">
        <legend>Office</legend>
        <div className="chips">
          {locations.map((l) => (
            <button key={l.id} className="chip" aria-pressed={lc.includes(l.id)} onClick={() => setLc(flip(lc, l.id))}>
              {lc.includes(l.id) && <Check size={16} weight="bold" aria-hidden="true" />}
              {l.name}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="hint">With nothing picked, every shift shows.</p>
    </Sheet>
  )
}
