import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarDots, CaretRight, ClipboardText, MagnifyingGlass, MapPin, Phone, UserCircle, Users } from '@phosphor-icons/react'
import { directionsUrl } from '../lib/geo'
import { dayKey, fmtDate, fmtTime, relativeDay } from '../lib/time'
import { useDb, useNow, useSession } from '../lib/store'
import { AppBar, Empty, Section } from '../components/ui'
import { VisitRow } from '../components/VisitRow'
import type { Shift } from '../lib/types'

function age(birth: string, now: number) {
  const b = new Date(birth)
  const n = new Date(now)
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return a
}

function nextLabel(iso: string, now: number) {
  const r = relativeDay(iso, new Date(now))
  const day = r === 'Today' || r === 'Tomorrow' ? r.toLowerCase() : fmtDate(iso, { weekday: 'short', month: 'short', day: 'numeric' })
  return `${day}, ${fmtTime(iso)}`
}

export function Clients() {
  const user = useSession()!
  const now = useNow()
  const [q, setQ] = useState('')
  const admin = user.role === 'admin'
  const clients = useDb((db) => {
    if (admin) return db.clients
    // Caregivers see the clients they visit.
    const ids = new Set(db.shifts.filter((s) => s.caregiverId === user.id).map((s) => s.clientId))
    return db.clients.filter((c) => ids.has(c.id))
  })
  const shifts = useDb((db) => db.shifts)
  const nextVisit = (cid: string) =>
    shifts
      .filter((s) => s.clientId === cid && (admin || s.caregiverId === user.id) && new Date(s.start).getTime() > now && !s.status.startsWith('cancelled'))
      .sort((a, b) => a.start.localeCompare(b.start))[0]
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return [...clients]
      .filter((c) => !t || `${c.firstName} ${c.lastName} ${c.address} ${c.city}`.toLowerCase().includes(t))
      .sort((a, b) => a.lastName.localeCompare(b.lastName))
  }, [clients, q])

  return (
    <>
      <AppBar title="Clients" />
      <main className="page with-nav">
        <div className="search pad">
          <MagnifyingGlass size={20} aria-hidden="true" />
          <input
            className="input"
            type="search"
            placeholder="Search by name or street"
            aria-label="Search clients"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {list.length === 0 ? (
          q ? (
            <Empty
              icon={MagnifyingGlass}
              title={`No clients match “${q.trim()}”`}
              action={
                <button className="btn btn-secondary" onClick={() => setQ('')}>
                  Clear search
                </button>
              }
            >
              Try part of a last name or a street.
            </Empty>
          ) : (
            <Empty icon={Users} title="No clients yet">
              Clients show up here once you’re scheduled with them.
            </Empty>
          )
        ) : (
          <>
            <p className="list-count pad num">{list.length === 1 ? '1 client' : `${list.length} clients`}</p>
            <div className="list">
              {list.map((c) => {
                const n = nextVisit(c.id)
                return (
                  <Link className="row" key={c.id} to={`/clients/${c.id}`}>
                    <span className="row-body">
                      <span className="row-title">
                        {c.firstName} {c.lastName}
                      </span>
                      <span className="row-sub num">{n ? `Next visit ${nextLabel(n.start, now)}` : `${c.address}, ${c.city.split(',')[0]}`}</span>
                    </span>
                    <span className="row-trail">
                      <CaretRight size={20} aria-hidden="true" />
                    </span>
                  </Link>
                )
              })}
            </div>
          </>
        )}
      </main>
    </>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const user = useSession()!
  const now = useNow()
  const admin = user.role === 'admin'
  const client = useDb((db) => db.clients.find((c) => c.id === id))
  const location = useDb((db) => db.locations.find((l) => l.id === client?.locationId)?.name)
  const upcoming = useDb((db) =>
    db.shifts
      .filter((s) => s.clientId === id && new Date(s.end).getTime() > now && (admin || s.caregiverId === user.id))
      .sort((a, b) => a.start.localeCompare(b.start))
      .slice(0, 6),
  )
  if (!client) {
    return (
      <>
        <AppBar title="Client" back />
        <Empty icon={UserCircle} title="Client not found" action={<Link className="btn btn-primary" to="/clients">See clients</Link>} />
      </>
    )
  }
  const ec = client.carePlan.emergencyContact
  const days = new Map<string, Shift[]>()
  for (const s of upcoming) {
    const k = dayKey(s.start)
    if (!days.has(k)) days.set(k, [])
    days.get(k)!.push(s)
  }

  return (
    <>
      <AppBar title={`${client.firstName} ${client.lastName}`} back />
      <main className="page">
        <header className="person-head">
          <p className="person-meta num">
            {age(client.birthDate, now)} years old, {location}
          </p>
        </header>
        <div className="list facts">
          <div className="row">
            <span className="row-icon">
              <MapPin size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title">{client.address}</span>
              <span className="row-sub">{client.city}</span>
            </span>
            <a className="btn btn-secondary btn-sm" href={directionsUrl(`${client.address}, ${client.city}`)} target="_blank" rel="noreferrer">
              Directions
            </a>
          </div>
          <div className="row">
            <span className="row-icon">
              <Phone size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title num">{client.phone}</span>
            </span>
            <a className="btn btn-secondary btn-sm" href={`tel:${client.phone.replace(/\D/g, '')}`}>
              Call
            </a>
          </div>
          <div className="row">
            <span className="row-icon">
              <UserCircle size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-sub">Emergency contact</span>
              <span className="row-title">
                {ec.name}, {ec.relation.toLowerCase()}
              </span>
              <span className="row-sub num">{ec.phone}</span>
            </span>
            <a className="btn btn-secondary btn-sm" href={`tel:${ec.phone.replace(/\D/g, '')}`} aria-label={`Call ${ec.name}`}>
              Call
            </a>
          </div>
          <Link className="row" to={`/clients/${client.id}/care-plan`}>
            <span className="row-icon">
              <ClipboardText size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title">Care plan</span>
              <span className="row-sub">Health, diet, allergies and usual tasks</span>
            </span>
            <span className="row-trail">
              <CaretRight size={20} aria-hidden="true" />
            </span>
          </Link>
          <Link className="row" to={`/calendars?client=${client.id}`}>
            <span className="row-icon">
              <CalendarDots size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title">Calendar</span>
              <span className="row-sub">Every visit {client.firstName} has, by month</span>
            </span>
            <span className="row-trail">
              <CaretRight size={20} aria-hidden="true" />
            </span>
          </Link>
        </div>

        <Section title={admin ? 'Coming up' : 'Your visits coming up'}>
          {upcoming.length === 0 ? (
            <p className="prose muted">Nothing on the schedule.</p>
          ) : (
            [...days.entries()].map(([k, list]) => (
              <div key={k} className="day">
                <h3 className="day-head is-tight">
                  <span>{relativeDay(list[0].start, new Date(now))}</span>
                </h3>
                <div className="list">
                  {list.map((s) => (
                    <VisitRow key={s.id} shift={s} to={`/shifts/${s.id}`} show={admin ? 'caregiver' : 'time'} />
                  ))}
                </div>
              </div>
            ))
          )}
        </Section>
      </main>
    </>
  )
}
