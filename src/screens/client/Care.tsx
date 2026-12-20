/**
 * The client and family side: who is coming, who is there now, what got done.
 * Everything here updates live as the caregiver works.
 */
import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarBlank, CaretRight, Phone, UserCircle } from '@phosphor-icons/react'
import { AppBar, Empty, Section, Status } from '../../components/ui'
import { TimeRecord } from '../../components/TimeRecord'
import { VisitRow } from '../../components/VisitRow'
import { TaskRow } from '../ShiftDetail'
import { fullName, shortName } from '../../lib/people'
import { deriveStatus } from '../../lib/shifts'
import { useDb, useNow, useSession } from '../../lib/store'
import { dayKey, fmtDate, fmtRange, fmtTime, relativeDay } from '../../lib/time'
import type { Shift, User } from '../../lib/types'

const DAY = 86400000
const live = (s: Shift) => !s.status.startsWith('cancelled')

function useMyClient() {
  const me = useSession()!
  const client = useDb((db) => db.clients.find((c) => c.id === me.clientId))
  const shifts = useDb((db) => db.shifts.filter((s) => s.clientId === me.clientId))
  return { me, client, shifts }
}

function useCaregiver(id: string | null) {
  return useDb((db) => (id ? (db.users.find((u) => u.id === id) ?? null) : null))
}

function TaskProgress({ shift }: { shift: Shift }) {
  const done = shift.tasks.filter((t) => t.state !== 'todo').length
  return (
    <span className="course-meta num">
      <span className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={shift.tasks.length} aria-valuenow={done} aria-label={`${done} of ${shift.tasks.length} tasks done`}>
        <span style={{ width: `${shift.tasks.length ? (done / shift.tasks.length) * 100 : 0}%` }} />
      </span>
      {done} of {shift.tasks.length} tasks done
    </span>
  )
}

/** The visit happening now, or the next one. */
function NowCard({ shift, now, firstName }: { shift: Shift; now: number; firstName: string }) {
  const caregiver = useCaregiver(shift.caregiverId)
  const here = shift.status === 'in_progress' && shift.clockIn
  const who = caregiver ? caregiver.firstName : 'Your caregiver'
  let headline: string
  let note: string
  if (here) {
    headline = `${who} is with ${firstName} now`
    note = `Arrived at ${fmtTime(shift.clockIn!.at)}. The visit ends at ${fmtTime(shift.end)}.`
  } else {
    const when = relativeDay(shift.start, new Date(now))
    headline = caregiver ? `${caregiver.firstName} ${caregiver.lastName.charAt(0)}. comes next` : 'Next visit'
    note = `${when}, ${fmtRange(shift.start, shift.end)}${caregiver ? '' : '. The office is finding a caregiver.'}`
  }
  return (
    <Link to={`/care/visits/${shift.id}`} className="now-card" data-live={here ? 'yes' : 'no'}>
      <span className="now-head">
        {here ? <Status status="in_progress" label="Visit in progress" /> : <span className="now-kicker">Next visit</span>}
        <CaretRight size={20} aria-hidden="true" />
      </span>
      <span className="now-title">{headline}</span>
      <span className="now-note num">{note}</span>
      {here && <TaskProgress shift={shift} />}
    </Link>
  )
}

export function CareHome() {
  const { client, shifts } = useMyClient()
  const now = useNow()

  const { current, upcoming, earlier } = useMemo(() => {
    const sorted = shifts.filter(live).sort((a, b) => a.start.localeCompare(b.start))
    const current = sorted.find((s) => s.status === 'in_progress') ?? sorted.find((s) => new Date(s.end).getTime() > now && s.status !== 'completed')
    const upcoming = sorted.filter((s) => s !== current && new Date(s.start).getTime() > now && new Date(s.start).getTime() < now + 14 * DAY)
    const earlier = shifts
      .filter((s) => s !== current && new Date(s.end).getTime() <= now && new Date(s.start).getTime() > now - 14 * DAY)
      .sort((a, b) => b.start.localeCompare(a.start))
      .slice(0, 8)
    return { current, upcoming, earlier }
  }, [shifts, now])

  const byDay = useMemo(() => {
    const m = new Map<string, Shift[]>()
    for (const s of upcoming) {
      const k = dayKey(s.start)
      m.set(k, [...(m.get(k) ?? []), s])
    }
    return [...m.entries()]
  }, [upcoming])

  if (!client) {
    return (
      <>
        <AppBar title="Visits" />
        <main className="page with-nav">
          <Empty icon={UserCircle} title="Your account isn’t linked to a client yet">
            Ask the office to link it. Visits show up here once they do.
          </Empty>
        </main>
      </>
    )
  }

  return (
    <>
      <AppBar title={`${client.firstName}’s visits`} />
      <main className="page with-nav">
        {current ? (
          <div className="pad">
            <NowCard shift={current} now={now} firstName={client.firstName} />
          </div>
        ) : (
          <Empty icon={CalendarBlank} title="No visits on the calendar">
            The office adds visits here. Call them if you expected one.
          </Empty>
        )}

        {!!byDay.length && (
          <Section title="Coming up">
            {byDay.map(([k, list]) => (
              <div key={k}>
                <h3 className="day-head">{relativeDay(list[0].start, new Date(now))}</h3>
                <div className="list">
                  {list.map((s) => (
                    <VisitRow key={s.id} shift={s} to={`/care/visits/${s.id}`} show="caregiver" />
                  ))}
                </div>
              </div>
            ))}
          </Section>
        )}

        {!!earlier.length && (
          <Section title="Earlier">
            <div className="list">
              {earlier.map((s) => (
                <VisitRow key={s.id} shift={s} to={`/care/visits/${s.id}`} show="caregiver" dated />
              ))}
            </div>
          </Section>
        )}
      </main>
    </>
  )
}

export function ClientVisit() {
  const { id } = useParams()
  const now = useNow()
  const shift = useDb((db) => db.shifts.find((s) => s.id === id))
  const caregiver = useCaregiver(shift?.caregiverId ?? null)
  const phone = useDb((db) => db.agency.phone)

  if (!shift) {
    return (
      <>
        <AppBar title="Visit" back />
        <main className="page">
          <Empty icon={CalendarBlank} title="This visit isn’t on the calendar anymore" action={<Link className="btn btn-primary" to="/care">See all visits</Link>} />
        </main>
      </>
    )
  }

  const status = deriveStatus(shift, now)
  const started = !!shift.clockIn
  return (
    <>
      <AppBar title={fmtDate(shift.start, { weekday: 'long', month: 'long', day: 'numeric' })} back />
      <main className="page">
        <header className="visit-head">
          {status === 'scheduled' ? <p className="visit-day">{relativeDay(shift.start, new Date(now))}</p> : <Status status={status} label={familyLabel(status)} />}
          <p className="visit-range num">{fmtRange(shift.start, shift.end)}</p>
          <p className="visit-when">{caregiver ? `With ${fullName(caregiver)}` : 'The office is finding a caregiver'}</p>
        </header>

        {started && (
          <Section title="Arrival and departure">
            <TimeRecord shift={shift} now={now} family />
          </Section>
        )}

        <Section title={started ? 'What got done' : 'Planned care'} aside={started ? `${shift.tasks.filter((t) => t.state !== 'todo').length} of ${shift.tasks.length}` : undefined}>
          <div className="list">
            {shift.tasks.map((t) => (
              <TaskRow key={t.id} task={started ? t : { ...t, state: 'todo', note: '' }} />
            ))}
          </div>
        </Section>

        {shift.status === 'completed' && shift.comments && (
          <Section title={`Note from ${caregiver?.firstName ?? 'the caregiver'}`}>
            <p className="prose pad">{shift.comments}</p>
          </Section>
        )}

        {phone && (
          <Section title="Questions about this visit?">
            <div className="list">
              <a className="row" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
                <span className="row-icon">
                  <Phone size={22} aria-hidden="true" />
                </span>
                <span className="row-body">
                  <span className="row-title">Call the office</span>
                  <span className="row-sub num">{phone}</span>
                </span>
              </a>
            </div>
          </Section>
        )}
      </main>
    </>
  )
}

function familyLabel(status: ReturnType<typeof deriveStatus>) {
  if (status === 'in_progress') return 'Visit in progress'
  if (status === 'attention') return 'Running late'
  if (status === 'missed_clock_in') return 'Didn’t happen'
  if (status === 'missed_clock_out') return 'Finished, waiting on the office'
  if (status === 'open') return 'Finding a caregiver'
  if (status === 'pending_confirmation' || status === 'tentative') return 'Not confirmed yet'
  return undefined
}

export function CareTeam() {
  const { client, shifts } = useMyClient()
  const now = useNow()
  const agency = useDb((db) => db.agency)
  const people = useDb((db) => db.users)

  const team = useMemo(() => {
    const rows = new Map<string, { user: User; next: Shift | null; visits: number }>()
    for (const s of shifts) {
      if (!s.caregiverId || !live(s)) continue
      const user = people.find((u) => u.id === s.caregiverId)
      if (!user) continue
      const row = rows.get(user.id) ?? { user, next: null, visits: 0 }
      if (new Date(s.start).getTime() > now - 30 * DAY && new Date(s.end).getTime() <= now && s.status === 'completed') row.visits++
      if (new Date(s.start).getTime() > now && (!row.next || s.start < row.next.start)) row.next = s
      rows.set(user.id, row)
    }
    return [...rows.values()].sort((a, b) => (a.next?.start ?? 'z').localeCompare(b.next?.start ?? 'z'))
  }, [shifts, people, now])

  return (
    <>
      <AppBar title="Care team" />
      <main className="page with-nav">
        <Section title="Caregivers">
          {team.length ? (
            <div className="list">
              {team.map(({ user, next, visits }) => (
                <div className="row" key={user.id}>
                  <span className="row-icon">
                    <UserCircle size={24} aria-hidden="true" />
                  </span>
                  <span className="row-body">
                    <span className="row-title">{shortName(user)}</span>
                    <span className="row-sub num">
                      {next ? `Next visit ${fmtDate(next.start)}, ${fmtTime(next.start)}` : 'No visits coming up'}
                    </span>
                    {!!visits && <span className="row-sub num">{visits === 1 ? '1 visit' : `${visits} visits`} in the last 30 days</span>}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="hint pad">No caregivers yet. The office will add {client?.firstName ?? 'your'} visits soon.</p>
          )}
        </Section>
        <Section title="Office">
          <div className="list">
            <div className="row">
              <span className="row-body">
                <span className="row-title">{agency.name}</span>
                <span className="row-sub">Scheduling, billing and changes to care</span>
              </span>
            </div>
            {agency.phone && (
              <a className="row" href={`tel:${agency.phone.replace(/[^\d+]/g, '')}`}>
                <span className="row-icon">
                  <Phone size={22} aria-hidden="true" />
                </span>
                <span className="row-body">
                  <span className="row-title">Call the office</span>
                  <span className="row-sub num">{agency.phone}</span>
                </span>
              </a>
            )}
          </div>
        </Section>
      </main>
    </>
  )
}
