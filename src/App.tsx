import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ADMIN_TABS, BottomNav, CAREGIVER_TABS, CLIENT_TABS } from './components/BottomNav'
import { Connecting, LinkBar, LiveEvents } from './components/Live'
import { ToastProvider } from './components/ui'
import { isRemote } from './lib/config'
import { hasToken } from './lib/remote'
import { useSession, useSessionId, useSettings } from './lib/store'
import { Login } from './screens/Login'
import { Shifts } from './screens/Shifts'
import { ShiftDetail } from './screens/ShiftDetail'
import { ClockOut } from './screens/ClockOut'
import { CarePlanScreen } from './screens/CarePlan'
import { Clients, ClientDetail } from './screens/Clients'
import { OpenShifts } from './screens/OpenShifts'
import { ClientCalendars } from './screens/ClientCalendars'
import { AvailabilityScreen } from './screens/Availability'
import { Training, TrainingModuleScreen } from './screens/Training'
import { Tutorial } from './screens/Tutorial'
import { Profile } from './screens/Profile'
import { More } from './screens/More'
import { ShiftManagement } from './screens/admin/ShiftManagement'
import { ShiftForm } from './screens/admin/ShiftForm'
import { TimeOffRequests } from './screens/admin/TimeOffRequests'
import { CareHome, CareTeam, ClientVisit } from './screens/client/Care'

function useTheme() {
  const { theme } = useSettings()
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

const TABS = { admin: ADMIN_TABS, caregiver: CAREGIVER_TABS, client: CLIENT_TABS }
const HOME = { admin: '/manage', caregiver: '/shifts', client: '/care' }

export function App() {
  const user = useSession()
  const sessionId = useSessionId()
  const settings = useSettings()
  const location = useLocation()
  useTheme()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  if (!user && isRemote && sessionId && hasToken()) {
    return (
      <ToastProvider>
        <div className="shell">
          <Connecting />
        </div>
      </ToastProvider>
    )
  }

  if (!user) {
    return (
      <ToastProvider>
        <div className="shell">
          <Routes>
            <Route path="*" element={<Login />} />
          </Routes>
        </div>
      </ToastProvider>
    )
  }

  const home = HOME[user.role]
  const firstRun = user.role !== 'client' && !settings.seenTutorial && location.pathname !== '/tutorial'
  const showNav = TABS[user.role].includes(location.pathname)

  if (user.role === 'client') {
    return (
      <ToastProvider>
        <LiveEvents />
        <div className="shell">
          <Routes>
            <Route path="/care" element={<CareHome />} />
            <Route path="/care/visits/:id" element={<ClientVisit />} />
            <Route path="/care/team" element={<CareTeam />} />
            <Route path="/clients/:id/care-plan" element={<CarePlanScreen />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/more" element={<More />} />
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
          {showNav && <BottomNav />}
          <LinkBar />
        </div>
      </ToastProvider>
    )
  }

  return (
    <ToastProvider>
      <LiveEvents />
      <div className="shell">
        <Routes>
          <Route path="/" element={<Navigate key={location.key} to={firstRun ? '/tutorial' : home} replace />} />
          <Route path="/shifts" element={<Shifts />} />
          <Route path="/shifts/:id" element={<ShiftDetail />} />
          <Route path="/shifts/:id/clock-out" element={<ClockOut />} />
          <Route path="/shifts/:id/care-plan" element={<CarePlanScreen />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/clients/:id" element={<ClientDetail />} />
          <Route path="/clients/:id/care-plan" element={<CarePlanScreen />} />
          <Route path="/open-shifts" element={<OpenShifts />} />
          <Route path="/calendars" element={<ClientCalendars />} />
          <Route path="/availability" element={<AvailabilityScreen />} />
          <Route path="/training" element={<Training />} />
          <Route path="/training/:id" element={<TrainingModuleScreen />} />
          <Route path="/tutorial" element={<Tutorial />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/more" element={<More />} />
          {user.role === 'admin' && (
            <>
              <Route path="/manage" element={<ShiftManagement />} />
              <Route path="/manage/new" element={<ShiftForm />} />
              <Route path="/manage/:id/edit" element={<ShiftForm />} />
              <Route path="/time-off" element={<TimeOffRequests />} />
            </>
          )}
          <Route path="*" element={<Navigate to={home} replace />} />
        </Routes>
        {showNav && <BottomNav />}
        <LinkBar />
      </div>
    </ToastProvider>
  )
}
