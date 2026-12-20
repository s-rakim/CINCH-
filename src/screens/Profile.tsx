import { useState } from 'react'
import { ArrowCounterClockwise, Check, CloudCheck, DeviceMobile, SignOut } from '@phosphor-icons/react'
import { ApiError, resetSampleData, signOut, updateSettings } from '../lib/api'
import { hostOf, SERVER } from '../lib/config'
import { roleLine } from '../lib/people'
import { fmtDistance } from '../lib/geo'
import { useDb, useSession, useSettings } from '../lib/store'
import { AppBar, Button, Section, Sheet, useToast } from '../components/ui'

const THEMES = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
] as const

export function Profile() {
  const user = useSession()!
  const settings = useSettings()
  const agency = useDb((db) => db.agency)
  const locations = useDb((db) => db.locations.filter((l) => user.locationIds.includes(l.id)).map((l) => l.name))
  const role = useDb((db) => roleLine(user, db))
  const [confirm, setConfirm] = useState(false)
  const [resetting, setResetting] = useState(false)
  const toast = useToast()
  const caregiver = user.role === 'caregiver'
  const canReset = !SERVER || user.role === 'admin'

  async function reset() {
    setResetting(true)
    try {
      await resetSampleData()
      setConfirm(false)
      toast(SERVER ? 'Sample data reset for everyone' : 'Demo data reset')
    } catch (err) {
      toast((err as ApiError).message)
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <AppBar title="Profile and settings" back />
      <main className="page">
        <header className="person-head">
          <p className="person-name">
            {user.firstName} {user.lastName}
          </p>
          <p className="person-meta">{role}</p>
        </header>
        <dl className="list kv">
          <div>
            <dt>Email</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd className="num">{user.phone}</dd>
          </div>
          {user.role !== 'client' && (
            <div>
              <dt>{locations.length === 1 ? 'Office' : 'Offices'}</dt>
              <dd>{locations.join(', ')}</dd>
            </div>
          )}
        </dl>

        <Section title="Data">
          <div className="list">
            <div className="row">
              <span className="row-icon">{SERVER ? <CloudCheck size={22} aria-hidden="true" /> : <DeviceMobile size={22} aria-hidden="true" />}</span>
              <span className="row-body">
                <span className="row-title">{SERVER ? `Live from ${hostOf(SERVER)}` : 'Sample data on this phone'}</span>
                <span className="row-sub">
                  {SERVER ? 'Changes reach everyone involved as they happen.' : 'Nothing leaves this phone. Sign out to connect to your agency’s server.'}
                </span>
              </span>
            </div>
          </div>
        </Section>

        <Section title="Appearance">
          <div className="pad">
            <div className="segmented" role="group" aria-label="Theme">
              {THEMES.map(([v, label]) => (
                <button key={v} aria-pressed={settings.theme === v} onClick={() => updateSettings(user.id, { theme: v })}>
                  {settings.theme === v && <Check size={18} weight="bold" aria-hidden="true" />}
                  {label}
                </button>
              ))}
            </div>
          </div>
        </Section>

        {(caregiver || canReset) && (
          <Section title={SERVER ? 'Testing' : 'Demo'}>
            <div className="list">
              {caregiver && (
                <label className="switch-row">
                  <span>
                    <span className="row-title">Pretend I’m at the client’s home</span>
                    <span className="row-sub">
                      Clock-in uses a spot next to the client instead of your real location. Real GPS has to be within {fmtDistance(agency.geofenceFt)}.
                    </span>
                  </span>
                  <input type="checkbox" className="switch" checked={settings.simulateGps} onChange={(e) => updateSettings(user.id, { simulateGps: e.target.checked })} />
                </label>
              )}
              {canReset && (
                <button className="row" onClick={() => setConfirm(true)}>
                  <span className="row-icon">
                    <ArrowCounterClockwise size={22} aria-hidden="true" />
                  </span>
                  <span className="row-body">
                    <span className="row-title">{SERVER ? 'Reset sample data' : 'Reset demo data'}</span>
                    <span className="row-sub">{SERVER ? 'For everyone on this server' : 'Puts every shift, note and setting back how it started'}</span>
                  </span>
                </button>
              )}
            </div>
          </Section>
        )}

        <div className="section pad">
          <Button variant="secondary" block onClick={signOut}>
            <SignOut size={20} aria-hidden="true" /> Sign out
          </Button>
          <p className="version num">Wellbeing Assistance and Care 1.0.0</p>
        </div>
      </main>
      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        title={SERVER ? 'Reset sample data for everyone?' : 'Reset all demo data?'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Keep my changes
            </Button>
            <Button variant="danger" loading={resetting} onClick={reset}>
              {SERVER ? 'Reset for everyone' : 'Reset data'}
            </Button>
          </>
        }
      >
        {SERVER ? (
          <p>Every visit, note and setting on {hostOf(SERVER)} goes back to the sample data, on every phone connected to it. Passwords stay the same. This can’t be undone.</p>
        ) : (
          <p>Clock-ins, task notes, signatures, availability and any shifts you added are erased. You stay signed in. This can’t be undone.</p>
        )}
      </Sheet>
    </>
  )
}
