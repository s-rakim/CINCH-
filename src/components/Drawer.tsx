import { useEffect, useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  BriefcaseBusiness, CalendarDays, CalendarRange, ChevronRight, Clock4, GraduationCap, LayoutList, LogOut, MonitorPlay, Plane, Settings, Users,
} from 'lucide-react'
import { signOut } from '../lib/api'
import { useDb, useNow, useSession } from '../lib/store'
import { Avatar } from './ui'

export function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useSession()
  const now = useNow()
  const location = useLocation()
  const panel = useRef<HTMLDivElement>(null)
  const agency = useDb((db) => db.agency.name)
  const openCount = useDb((db) =>
    db.shifts.filter((s) => s.status === 'open' && new Date(s.start).getTime() > now && !(user && s.requests.includes(user.id))).length,
  )
  const pendingTimeOff = useDb((db) => db.timeOff.filter((t) => t.status === 'pending').length)
  const trainingDue = useDb((db) => {
    if (!user) return 0
    const done = new Set(db.progress[user.id] ?? [])
    return db.training.filter((m) => m.due && m.lessons.some((l) => !done.has(l.id))).length
  })

  // Close on navigation.
  useEffect(() => {
    onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('a, button')]
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus()
    }
  }, [open, onClose])

  if (!user) return null
  const admin = user.role === 'admin'

  const items = admin
    ? [
        { to: '/manage', label: 'Shift management', icon: LayoutList },
        { to: '/clients', label: 'Clients', icon: Users },
        { to: '/open-shifts', label: 'Open shifts', icon: Clock4, count: openCount },
        { to: '/calendars', label: 'Client calendars', icon: CalendarRange },
        { to: '/time-off', label: 'Time-off requests', icon: Plane, count: pendingTimeOff },
        { to: '/training', label: 'Training', icon: GraduationCap },
        { to: '/tutorial', label: 'Tutorial', icon: MonitorPlay },
      ]
    : [
        { to: '/shifts', label: 'Shifts', icon: CalendarDays },
        { to: '/clients', label: 'Clients', icon: Users },
        { to: '/open-shifts', label: 'Open shifts', icon: Clock4, count: openCount },
        { to: '/calendars', label: 'Client calendars', icon: CalendarRange },
        { to: '/availability', label: 'Hours wanted and time off', icon: BriefcaseBusiness },
        { to: '/training', label: 'Training', icon: GraduationCap, count: trainingDue },
        { to: '/tutorial', label: 'Tutorial', icon: MonitorPlay },
      ]

  return (
    <div className="drawer" data-open={open} aria-hidden={!open} inert={!open}>
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <div className="drawer-panel" ref={panel} role="dialog" aria-modal="true" aria-label="Main menu">
        <NavLink to="/profile" className="drawer-head">
          <Avatar first={user.firstName} last={user.lastName} seed={user.id} size="lg" />
          <div>
            <strong>
              {user.firstName} {user.lastName}
            </strong>
            <span>{agency}</span>
          </div>
          <ChevronRight size={20} aria-hidden="true" />
        </NavLink>
        <nav aria-label="Sections">
          {items.map(({ to, label, icon: Icon, count }) => (
            <NavLink key={to} to={to} className="nav-item">
              <Icon size={22} aria-hidden="true" />
              <span>{label}</span>
              {!!count && (
                <span className="count num" aria-label={`${count} new`}>
                  {count}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="drawer-foot">
          <NavLink to="/profile" className="nav-item">
            <Settings size={22} aria-hidden="true" />
            <span>Profile and settings</span>
          </NavLink>
          <button className="nav-item" onClick={signOut}>
            <LogOut size={22} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  )
}
