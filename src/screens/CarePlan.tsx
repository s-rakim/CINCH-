import { Link, useParams } from 'react-router-dom'
import { ClipboardText, Phone, WarningCircle } from '@phosphor-icons/react'
import { useDb } from '../lib/store'
import { AppBar, Empty, Section } from '../components/ui'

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
        <Empty icon={ClipboardText} title="Care plan not found" action={<Link className="btn btn-primary" to="/clients">See clients</Link>} />
      </>
    )
  }
  const p = client.carePlan
  const allergic = p.allergies.filter((a) => a !== 'None known')
  const ec = p.emergencyContact
  return (
    <>
      <AppBar title="Care plan" sub={`${client.firstName} ${client.lastName}`} back />
      <main className="page">
        {allergic.length > 0 && (
          <div className="banner tone-danger" role="note">
            <WarningCircle size={20} weight="fill" aria-hidden="true" />
            <div className="banner-text">
              <strong>Allergic to {allergic.join(', ').toLowerCase()}</strong>
            </div>
          </div>
        )}
        <Section title={`About ${client.firstName}`}>
          <p className="prose">{p.summary}</p>
        </Section>
        <Section title="Health">
          <dl className="list kv">
            <div>
              <dt>Diagnoses</dt>
              <dd>{p.diagnoses.join(', ')}</dd>
            </div>
            <div>
              <dt>Allergies</dt>
              <dd>{p.allergies.join(', ')}</dd>
            </div>
            <div>
              <dt>Diet</dt>
              <dd>{p.diet}</dd>
            </div>
            <div>
              <dt>Mobility</dt>
              <dd>{p.mobility}</dd>
            </div>
          </dl>
        </Section>
        <Section title="Getting in">
          <p className="prose">{p.entry}</p>
        </Section>
        <Section title="Usual tasks" aside={p.taskTemplates.length}>
          <ul className="list">
            {p.taskTemplates.map((t) => (
              <li className="row" key={t.name}>
                <span className="row-body">
                  <span className="row-title">{t.name}</span>
                  <span className="row-sub">{t.category}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="Emergency contact">
          <div className="list">
            <div className="row">
              <span className="row-body">
                <span className="row-title">{ec.name}</span>
                <span className="row-sub num">
                  {ec.relation}, {ec.phone}
                </span>
              </span>
              <a className="btn btn-secondary btn-sm" href={`tel:${ec.phone.replace(/\D/g, '')}`} aria-label={`Call ${ec.name}`}>
                <Phone size={18} aria-hidden="true" />
                Call
              </a>
            </div>
          </div>
        </Section>
      </main>
    </>
  )
}
