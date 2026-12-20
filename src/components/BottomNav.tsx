import { NavLink } from 'react-router-dom'
import { AirplaneTilt, CalendarBlank, CalendarPlus, DotsThreeCircle, GraduationCap, HeartStraight, Users } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { useDb, useNow, useSession } from '../lib/store'

interface Dest {
  to: string
  label: string
  icon: Icon
  count?: number
}

export const CAREGIVER_TABS = ['/shifts', '/open-shifts', '/clients', '/training', '/more']
export const ADMIN_TABS = ['/manage', '/open-shifts', '/clients', '/time-off', '/more']
export const CLIENT_TABS = ['/care', '/care/team', '/more']

/** Material 3 navigation bar: labels always on, filled icon and indicator on the current tab. */
export function BottomNav() {
  const user = useSession()!
  const now = useNow()
  const admin = user.role === 'admin'
  const openCount = useDb((db) =>
    db.shifts.filter((s) => s.status === 'open' && new Date(s.start).getTime() > now && (admin ? s.requests.length > 0 : !s.requests.includes(user.id))).length,
  )
  const pendingTimeOff = useDb((db) => db.timeOff.filter((t) => t.status === 'pending').length)
  const trainingDue = useDb((db) => {
    const done = new Set(db.progress[user.id] ?? [])
    return db.training.filter((m) => m.due && m.lessons.some((l) => !done.has(l.id))).length
  })

  const dests: Dest[] = user.role === 'client'
    ? [
        { to: '/care', label: 'Visits', icon: CalendarBlank },
        { to: '/care/team', label: 'Care team', icon: HeartStraight },
        { to: '/more', label: 'More', icon: DotsThreeCircle },
      ]
    : admin
    ? [
        { to: '/manage', label: 'Schedule', icon: CalendarBlank },
        { to: '/open-shifts', label: 'Open shifts', icon: CalendarPlus, count: openCount },
        { to: '/clients', label: 'Clients', icon: Users },
        { to: '/time-off', label: 'Time off', icon: AirplaneTilt, count: pendingTimeOff },
        { to: '/more', label: 'More', icon: DotsThreeCircle },
      ]
    : [
        { to: '/shifts', label: 'Schedule', icon: CalendarBlank },
        { to: '/open-shifts', label: 'Open shifts', icon: CalendarPlus, count: openCount },
        { to: '/clients', label: 'Clients', icon: Users },
        { to: '/training', label: 'Training', icon: GraduationCap, count: trainingDue },
        { to: '/more', label: 'More', icon: DotsThreeCircle },
      ]

  return (
    <nav className="navbar" aria-label="Main">
      {dests.map(({ to, label, icon: I, count }) => (
        <NavLink key={to} to={to} end className="nav-item">
          {({ isActive }) => (
            <>
              <span className="nav-ind">
                <I size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />
                {!!count && (
                  <span className="nav-badge num" aria-hidden="true">
                    {count}
                  </span>
                )}
              </span>
              <span className="nav-label">
                {label}
                {!!count && <span className="sr-only">, {count} new</span>}
              </span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
