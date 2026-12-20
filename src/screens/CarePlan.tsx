import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, Info, Phone } from 'lucide-react'
import { useDb } from '../lib/store'
import { AppBar, Empty } from '../components/ui'

export function CarePlanScreen() {
  const { id } = useParams()
  const client = useDb((db) => {
    const viaShift = db.shifts.find((s) => s.id === id)
    return db.clients.find((c) => c.id === (viaShift ? viaShift.clientId : id))
  })
  if (!client) {
    return (
      <>
        <AppBar title="Care plan" back />
        <Empty icon={<Info size={26} />} title="Care plan not found" action={<Link className="btn btn-primary" to="/clients">See clients</Link>} />
      </>
    )
  }
  const p = client.carePlan
  const allergic = p.allergies.filter((a) => a !== 'None known')
  return (
    <>
      <AppBar title="Care plan" sub={`${client.firstName} ${client.lastName}`} back />
      <main className="page">
        {allergic.length > 0 && (
          <div className="section">
            <div className="banner tone-danger" role="note">
              <AlertTriangle size={20} aria-hidden="true" />
              <div>
                <strong>Allergies</strong>
                <span>{allergic.join(', ')}</span>
              </div>
            </div>
          </div>
        )}
        <div className="section">
          <h2 className="section-title">About {client.firstName}</h2>
          <div className="panel">
            <p className="prose">{p.summary}</p>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Health</h2>
          <div className="panel">
            <dl className="kv">
              <dt>Diagnoses</dt>
              <dd>{p.diagnoses.join(', ')}</dd>
              <dt>Allergies</dt>
              <dd>{p.allergies.join(', ')}</dd>
              <dt>Diet</dt>
              <dd>{p.diet}</dd>
              <dt>Mobility</dt>
              <dd>{p.mobility}</dd>
            </dl>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Getting in</h2>
          <div className="panel">
            <p className="prose">{p.entry}</p>
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Usual tasks</h2>
          <div className="panel">
            {p.taskTemplates.map((t) => (
              <div className="row" key={t.name}>
                <span className="row-body">
                  <span className="row-meta">{t.category}</span>
                  <span className="row-title task-name">{t.name}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="section">
          <h2 className="section-title">Emergency contact</h2>
          <div className="panel">
            <a className="row" href={`tel:${p.emergencyContact.phone.replace(/\D/g, '')}`}>
              <span className="row-body">
                <span className="row-title">{p.emergencyContact.name}</span>
                <span className="row-meta">
                  {p.emergencyContact.relation}, <span className="num">{p.emergencyContact.phone}</span>
                </span>
              </span>
              <span className="row-trail call-chip">
                <Phone size={18} aria-hidden="true" /> Call
              </span>
            </a>
          </div>
        </div>
      </main>
    </>
  )
}
