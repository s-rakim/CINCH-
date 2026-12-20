import { Link } from 'react-router-dom'
import { Briefcase, CalendarDots, CaretRight, Gear, GraduationCap, Heartbeat, PlayCircle, SignOut } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { signOut } from '../lib/api'
import { roleLine } from '../lib/people'
import { useDb, useSession } from '../lib/store'
import { AppBar } from '../components/ui'

export function More() {
  const user = useSession()!
  const role = useDb((db) => roleLine(user, db))
  const admin = user.role === 'admin'

  const items: { to: string; label: string; sub: string; icon: Icon }[] = user.role === 'client' ? [
    { to: `/clients/${user.clientId}/care-plan`, label: 'Care plan', sub: 'Health, diet and what visits include', icon: Heartbeat },
    { to: '/profile', label: 'Profile and settings', sub: 'Account and appearance', icon: Gear },
  ] : [
    { to: '/calendars', label: 'Client calendars', sub: 'Every visit for one client, by month', icon: CalendarDots },
    ...(admin
      ? [{ to: '/training', label: 'Training', sub: 'Courses caregivers take', icon: GraduationCap }]
      : [{ to: '/availability', label: 'Hours and time off', sub: 'When you can work, days you need off', icon: Briefcase }]),
    { to: '/tutorial', label: 'How Wellbeing works', sub: 'A four-step tour of the app', icon: PlayCircle },
    { to: '/profile', label: 'Profile and settings', sub: 'Account, appearance, demo options', icon: Gear },
  ]

  return (
    <>
      <AppBar title="More" />
      <main className="page with-nav">
        <header className="person-head">
          <p className="person-name">
            {user.firstName} {user.lastName}
          </p>
          <p className="person-meta">{role}</p>
        </header>
        <div className="list">
          {items.map(({ to, label, sub, icon: I }) => (
            <Link className="row" key={to} to={to}>
              <span className="row-icon">
                <I size={22} aria-hidden="true" />
              </span>
              <span className="row-body">
                <span className="row-title">{label}</span>
                <span className="row-sub">{sub}</span>
              </span>
              <span className="row-trail">
                <CaretRight size={20} aria-hidden="true" />
              </span>
            </Link>
          ))}
          <button className="row" onClick={signOut}>
            <span className="row-icon">
              <SignOut size={22} aria-hidden="true" />
            </span>
            <span className="row-body row-title">Sign out</span>
          </button>
        </div>
      </main>
    </>
  )
}
