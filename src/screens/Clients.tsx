import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CalendarRange, ChevronRight, ClipboardList, Info, Navigation, Phone, Search, Users } from 'lucide-react'
import { directionsUrl } from '../lib/geo'
import { fmtDate, fmtTime, relativeDay } from '../lib/time'
import { useDb, useNow, useSession } from '../lib/store'
import { AppBar, Avatar, Empty } from '../components/ui'
import { ShiftCard } from '../components/ShiftCard'

function age(birth: string, now: number) {
  const b = new Date(birth)
  const n = new Date(now)
  let a = n.getFullYear() - b.getFullYear()
  if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--
  return a
}

function nextLabel(iso: string, now: number) {
  const r = relativeDay(iso, new Date(now))
  const day = r === 'Today' || r === 'Tomorrow' ? r.toLowerCase() : fmtDate(iso)
  return `${day}, ${fmtTime(iso)}`
}

export function Clients() {
  const user = useSession()!
  const now = useNow()
  const [q, setQ] = useState('')
  const clients = useDb((db) => {
    if (user.role === 'admin') return db.clients
    // Caregivers see the clients they visit.
    const ids = new Set(db.shifts.filter((s) => s.caregiverId === user.id).map((s) => s.clientId))
    return db.clients.filter((c) => ids.has(c.id))
  })
  const nextVisit = useDb((db) => (cid: string) =>
    db.shifts.find((s) => s.clientId === cid && (user.role === 'admin' || s.caregiverId === user.id) && new Date(s.start).getTime() > now && !s.status.startsWith('cancelled')),
  )
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return [...clients]
      .filter((c) => !t || `${c.firstName} ${c.lastName} ${c.address} ${c.city}`.toLowerCase().includes(t))
      .sort((a, b) => a.lastName.localeCompare(b.lastName))
  }, [clients, q])

  return (
    <>
      <AppBar title="Clients" />
      <main className="page">
        <div className="search-wrap">
          <Search size={20} aria-hidden="true" />
          <input
            className="input search"
            type="search"
            placeholder="Search by name or street"
            aria-label="Search clients"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="section">
          {list.length === 0 ? (
            q ? (
              <Empty icon={<Search size={26} />} title={`No clients match “${q.trim()}”`} action={<button className="btn btn-secondary" onClick={() => setQ('')}>Clear search</button>} />
            ) : (
              <Empty icon={<Users size={26} />} title="No clients yet">
                Clients show up here once you’re scheduled with them.
              </Empty>
            )
          ) : (
            <div className="panel">
              {list.map((c) => {
                const n = nextVisit(c.id)
                return (
                  <Link className="row" key={c.id} to={`/clients/${c.id}`}>
                    <Avatar first={c.firstName} last={c.lastName} seed={c.id} />
                    <span className="row-body">
                      <span className="row-title">
                        {c.lastName}, {c.firstName}
                      </span>
                      <span className="row-meta">
                        {n ? `Next visit ${nextLabel(n.start, now)}` : c.city}
                      </span>
                    </span>
                    <span className="row-trail">
                      <ChevronRight size={20} aria-hidden="true" />
                    </span>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const user = useSession()!
  const now = useNow()
  const client = useDb((db) => db.clients.find((c) => c.id === id))
  const location = useDb((db) => db.locations.find((l) => l.id === client?.locationId)?.name)
  const upcoming = useDb((db) =>
    db.shifts
      .filter((s) => s.clientId === id && new Date(s.end).getTime() > now && (user.role === 'admin' || s.caregiverId === user.id))
      .slice(0, 5),
  )
  if (!client) {
    return (
      <>
        <AppBar title="Client" back />
        <Empty icon={<Info size={26} />} title="Client not found" action={<Link className="btn btn-primary" to="/clients">See clients</Link>} />
      </>
    )
  }
  return (
    <>
      <AppBar title={`${client.firstName} ${client.lastName}`} back />
      <main className="page">
        <div className="client-hero">
          <Avatar first={client.firstName} last={client.lastName} seed={client.id} size="lg" />
          <div>
            <p className="client-name">
              {client.firstName} {client.lastName}
            </p>
            <p className="row-meta num">
              Age {age(client.birthDate, now)}, {location}
            </p>
          </div>
        </div>
        <div className="quick-actions">
          <a className="qa" href={`tel:${client.phone.replace(/\D/g, '')}`}>
            <Phone size={22} aria-hidden="true" />
            Call
          </a>
          <a className="qa" href={directionsUrl(`${client.address}, ${client.city}`)} target="_blank" rel="noreferrer">
            <Navigation size={22} aria-hidden="true" />
            Directions
          </a>
          <Link className="qa" to={`/clients/${client.id}/care-plan`}>
            <ClipboardList size={22} aria-hidden="true" />
            Care plan
          </Link>
          <Link className="qa" to={`/calendars?client=${client.id}`}>
            <CalendarRange size={22} aria-hidden="true" />
            Calendar
          </Link>
        </div>
        <div className="section">
          <h2 className="section-title">Contact</h2>
          <div className="panel">
            <dl className="kv">
              <dt>Address</dt>
              <dd>
                {client.address}
                <br />
                {client.city}
              </dd>
              <dt>Phone</dt>
              <dd className="num">{client.phone}</dd>
              <dt>Emergency</dt>
              <dd>
                {client.carePlan.emergencyContact.name} ({client.carePlan.emergencyContact.relation.toLowerCase()})
                <br />
                <span className="num">{client.carePlan.emergencyContact.phone}</span>
              </dd>
            </dl>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">{user.role === 'admin' ? 'Upcoming visits' : 'Your upcoming visits'}</h2>
          {upcoming.length === 0 ? (
            <div className="panel">
              <p className="prose">Nothing on the schedule.</p>
            </div>
          ) : (
            <div className="card-stack">
              {upcoming.map((s) => (
                <ShiftCard key={s.id} shift={s} to={`/shifts/${s.id}`} show={user.role === 'admin' ? 'caregiver' : 'client'} dated />
              ))}
            </div>
          )}
        </div>
      </main>
    </>
  )
}
