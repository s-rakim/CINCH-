import { useState } from 'react'
import { LogOut, Monitor, Moon, RotateCcw, Sun } from 'lucide-react'
import { signOut, updateSettings } from '../lib/api'
import { fmtDistance } from '../lib/geo'
import { resetDemo, useDb, useSession, useSettings } from '../lib/store'
import { AppBar, Avatar, Button, Sheet, useToast } from '../components/ui'

export function Profile() {
  const user = useSession()!
  const settings = useSettings()
  const agency = useDb((db) => db.agency)
  const locations = useDb((db) => db.locations.filter((l) => user.locationIds.includes(l.id)).map((l) => l.name))
  const [confirm, setConfirm] = useState(false)
  const toast = useToast()

  return (
    <>
      <AppBar title="Profile and settings" />
      <main className="page">
        <div className="client-hero">
          <Avatar first={user.firstName} last={user.lastName} seed={user.id} size="lg" />
          <div>
            <p className="client-name">
              {user.firstName} {user.lastName}
            </p>
            <p className="row-meta">{user.role === 'admin' ? 'Office admin' : 'Caregiver'}, {agency.name}</p>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Account</h2>
          <div className="panel">
            <dl className="kv">
              <dt>Email</dt>
              <dd>{user.email}</dd>
              <dt>Phone</dt>
              <dd className="num">{user.phone}</dd>
              <dt>Offices</dt>
              <dd>{locations.join(', ')}</dd>
            </dl>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Appearance</h2>
          <div className="segmented" role="group" aria-label="Theme">
            {(
              [
                ['system', 'System', Monitor],
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
              ] as const
            ).map(([v, label, Icon]) => (
              <button key={v} aria-pressed={settings.theme === v} onClick={() => updateSettings(user.id, { theme: v })}>
                <Icon size={18} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Demo</h2>
          <div className="panel">
            <label className="switch-row">
              <span>
                <strong>Pretend I’m at the client’s home</strong>
                <span className="hint" style={{ display: 'block' }}>
                  Clock-in uses a spot near the client instead of your real location. Real GPS must be within {fmtDistance(agency.geofenceFt)}.
                </span>
              </span>
              <input type="checkbox" className="switch" checked={settings.simulateGps} onChange={(e) => updateSettings(user.id, { simulateGps: e.target.checked })} />
            </label>
            <button className="row" onClick={() => setConfirm(true)}>
              <RotateCcw size={20} aria-hidden="true" className="muted-icon" />
              <span className="row-body">
                <span className="row-title">Reset demo data</span>
                <span className="row-meta">Puts every shift, note and setting back to the start.</span>
              </span>
            </button>
          </div>
        </div>
        <div className="section">
          <Button variant="secondary" block onClick={signOut}>
            <LogOut size={18} aria-hidden="true" /> Sign out
          </Button>
          <p className="version num">Cinch 1.0.0</p>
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
        <p>Clock-ins, task notes, signatures, availability and shifts you added are erased. You stay signed in. This can’t be undone.</p>
      </Sheet>
    </>
  )
}
