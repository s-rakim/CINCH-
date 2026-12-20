import { useState } from 'react'
import { ArrowCounterClockwise, Check, SignOut } from '@phosphor-icons/react'
import { signOut, updateSettings } from '../lib/api'
import { fmtDistance } from '../lib/geo'
import { resetDemo, useDb, useSession, useSettings } from '../lib/store'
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
  const [confirm, setConfirm] = useState(false)
  const toast = useToast()

  return (
    <>
      <AppBar title="Profile and settings" back />
      <main className="page">
        <header className="person-head">
          <p className="person-name">
            {user.firstName} {user.lastName}
          </p>
          <p className="person-meta">
            {user.role === 'admin' ? 'Office admin' : 'Caregiver'} at {agency.name}
          </p>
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
          <div>
            <dt>{locations.length === 1 ? 'Office' : 'Offices'}</dt>
            <dd>{locations.join(', ')}</dd>
          </div>
        </dl>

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

        <Section title="Demo">
          <div className="list">
            <label className="switch-row">
              <span>
                <span className="row-title">Pretend I’m at the client’s home</span>
                <span className="row-sub">
                  Clock-in uses a spot next to the client instead of your real location. Real GPS has to be within {fmtDistance(agency.geofenceFt)}.
                </span>
              </span>
              <input type="checkbox" className="switch" checked={settings.simulateGps} onChange={(e) => updateSettings(user.id, { simulateGps: e.target.checked })} />
            </label>
            <button className="row" onClick={() => setConfirm(true)}>
              <span className="row-icon">
                <ArrowCounterClockwise size={22} aria-hidden="true" />
              </span>
              <span className="row-body">
                <span className="row-title">Reset demo data</span>
                <span className="row-sub">Puts every shift, note and setting back how it started</span>
              </span>
            </button>
          </div>
        </Section>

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
        title="Reset all demo data?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Keep my changes
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                resetDemo()
                setConfirm(false)
                toast('Demo data reset')
              }}
            >
              Reset data
            </Button>
          </>
        }
      >
        <p>Clock-ins, task notes, signatures, availability and any shifts you added are erased. You stay signed in. This can’t be undone.</p>
      </Sheet>
    </>
  )
}
