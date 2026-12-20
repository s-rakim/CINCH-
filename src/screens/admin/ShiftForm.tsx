import { useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ApiError, saveShift } from '../../lib/api'
import type { ShiftDraft } from '../../lib/api'
import { useDb } from '../../lib/store'
import { dayKey, fmtHours, TZ } from '../../lib/time'
import type { BillMethod, Recurrence } from '../../lib/types'
import { AppBar, Button, FieldError, useToast } from '../../components/ui'

type Errors = Partial<Record<'client' | 'caregiver' | 'time' | 'recurrence' | 'rate' | 'form', string>>

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (iso: string) => {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function ShiftForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const existing = useDb((db) => (id ? db.shifts.find((s) => s.id === id) : undefined))
  const clients = useDb((db) => [...db.clients].sort((a, b) => a.lastName.localeCompare(b.lastName)))
  const caregivers = useDb((db) => db.users.filter((u) => u.role === 'caregiver'))
  const navigate = useNavigate()
  const toast = useToast()

  const [clientId, setClientId] = useState(existing?.clientId ?? params.get('client') ?? '')
  const [caregiverId, setCaregiverId] = useState(existing?.caregiverId ?? '')
  const [confirm, setConfirm] = useState(existing?.requiresConfirmation ?? false)
  const [date, setDate] = useState(existing ? dayKey(existing.start) : (params.get('d') ?? dayKey(new Date())))
  const [allDay, setAllDay] = useState(existing ? hhmm(existing.start) === '00:00' && hhmm(existing.end) === '23:59' : false)
  const [from, setFrom] = useState(existing ? hhmm(existing.start) : '09:00')
  const [to, setTo] = useState(existing ? hhmm(existing.end) : '13:00')
  const [recurrence, setRecurrence] = useState<Recurrence>('none')
  const [until, setUntil] = useState('')
  const [billMethod, setBillMethod] = useState<BillMethod>(existing?.billMethod ?? 'Hourly')
  const [billRate, setBillRate] = useState(String(existing?.billRate ?? 32))
  const [payRate, setPayRate] = useState(String(existing?.payRate ?? 19.5))
  const [instructions, setInstructions] = useState(existing?.instructions ?? '')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  const startIso = useMemo(() => new Date(`${date}T${allDay ? '00:00' : from}`).toISOString(), [date, from, allDay])
  const endIso = useMemo(() => {
    const e = new Date(`${date}T${allDay ? '23:59' : to}`)
    if (!allDay && to <= from) e.setDate(e.getDate() + 1) // overnight shift
    return e.toISOString()
  }, [date, to, from, allDay])
  const hours = (new Date(endIso).getTime() - new Date(startIso).getTime()) / 3600000
  const overnight = !allDay && to <= from

  async function submit() {
    const draft: ShiftDraft = {
      id,
      clientId,
      caregiverId: caregiverId || null,
      start: startIso,
      end: endIso,
      requiresConfirmation: !!caregiverId && confirm,
      recurrence,
      repeatUntil: recurrence === 'none' ? null : until || null,
      billMethod,
      billRate: Number(billRate) || 0,
      payRate: Number(payRate) || 0,
      instructions: instructions.trim(),
    }
    setBusy(true)
    setErrors({})
    try {
      const ids = await saveShift(draft)
      toast(id ? 'Shift updated' : ids.length > 1 ? `${ids.length} shifts added` : 'Shift added')
      if (id) navigate(-1)
      else navigate(`/manage?w=${dayKey(new Date(new Date(startIso).setDate(new Date(startIso).getDate() - new Date(startIso).getDay())))}`, { replace: true })
    } catch (e) {
      const a = e as ApiError
      setErrors({ [(a.field as keyof Errors) ?? 'form']: a.message })
      setBusy(false)
    }
  }

  return (
    <>
      <AppBar title={id ? 'Edit shift' : 'Add shift'} back />
      <main className="page with-dock form-page">
        <fieldset className="fsec">
          <legend>Client</legend>
          <label className="sr-only" htmlFor="f-client">
            Client
          </label>
          <select id="f-client" className="select" value={clientId} onChange={(e) => setClientId(e.target.value)} aria-invalid={!!errors.client} aria-describedby="e-client">
            <option value="">Choose a client</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.lastName}, {c.firstName}
              </option>
            ))}
          </select>
          <FieldError id="e-client">{errors.client}</FieldError>
        </fieldset>

        <fieldset className="fsec">
          <legend>Caregiver</legend>
          <label className="sr-only" htmlFor="f-cg">
            Caregiver
          </label>
          <select id="f-cg" className="select" value={caregiverId} onChange={(e) => setCaregiverId(e.target.value)} aria-invalid={!!errors.caregiver} aria-describedby="e-cg">
            <option value="">Nobody yet, post as an open shift</option>
            {caregivers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.firstName} {c.lastName}
              </option>
            ))}
          </select>
          <FieldError id="e-cg">{errors.caregiver}</FieldError>
          {caregiverId && (
            <label className="check-row is-bare">
              <input type="checkbox" className="check" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
              <span>Ask the caregiver to confirm</span>
            </label>
          )}
        </fieldset>

        <fieldset className="fsec">
          <legend>Time</legend>
          <div className="field">
            <label className="label" htmlFor="f-date">
              Date
            </label>
            <input id="f-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <label className="check-row is-bare">
            <input type="checkbox" className="check" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            <span>All day (live-in)</span>
          </label>
          {!allDay && (
            <div className="two-col">
              <div className="field">
                <label className="label" htmlFor="f-from">
                  Starts ({TZ})
                </label>
                <input id="f-from" className="input num" type="time" step={900} value={from} onChange={(e) => setFrom(e.target.value)} aria-invalid={!!errors.time} />
              </div>
              <div className="field">
                <label className="label" htmlFor="f-to">
                  Ends ({TZ})
                </label>
                <input id="f-to" className="input num" type="time" step={900} value={to} onChange={(e) => setTo(e.target.value)} aria-invalid={!!errors.time} />
              </div>
            </div>
          )}
          <p className="hint field-hint num">
            {fmtHours(hours)}
            {overnight && ', ends the next morning'}
          </p>
          <FieldError id="e-time">{errors.time}</FieldError>
        </fieldset>

        {!id && (
          <fieldset className="fsec">
            <legend>Repeats</legend>
            <label className="sr-only" htmlFor="f-rec">
              Repeats
            </label>
            <select id="f-rec" className="select" value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
              <option value="none">Doesn’t repeat</option>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="biweekly">Every other week</option>
            </select>
            {recurrence !== 'none' && (
              <div className="field">
                <label className="label" htmlFor="f-until">
                  Repeat until
                </label>
                <input id="f-until" className="input" type="date" min={date} value={until} onChange={(e) => setUntil(e.target.value)} aria-invalid={!!errors.recurrence} aria-describedby="e-rec" />
                <FieldError id="e-rec">{errors.recurrence}</FieldError>
              </div>
            )}
          </fieldset>
        )}

        <fieldset className="fsec">
          <legend>Billing and pay</legend>
          <div className="field">
            <label className="label" htmlFor="f-bm">
              Bill method
            </label>
            <select id="f-bm" className="select" value={billMethod} onChange={(e) => setBillMethod(e.target.value as BillMethod)}>
              <option>Hourly</option>
              <option>Per visit</option>
              <option>Live-in</option>
            </select>
          </div>
          <div className="two-col">
            <div className="field">
              <label className="label" htmlFor="f-br">
                Bill rate
              </label>
              <div className="affix has-start">
                <span className="affix-start">$</span>
                <input id="f-br" className="input num" inputMode="decimal" value={billRate} onChange={(e) => setBillRate(e.target.value.replace(/[^\d.]/g, ''))} aria-invalid={!!errors.rate} />
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="f-pr">
                Pay rate
              </label>
              <div className="affix has-start">
                <span className="affix-start">$</span>
                <input id="f-pr" className="input num" inputMode="decimal" value={payRate} onChange={(e) => setPayRate(e.target.value.replace(/[^\d.]/g, ''))} aria-invalid={!!errors.rate} />
              </div>
            </div>
          </div>
          <p className="hint field-hint">{billMethod === 'Hourly' ? 'Both rates are per hour.' : billMethod === 'Per visit' ? 'Both rates are a flat amount for the visit.' : 'Both rates are per day.'}</p>
          <FieldError id="e-rate">{errors.rate}</FieldError>
        </fieldset>

        <fieldset className="fsec">
          <legend>Note for the caregiver</legend>
          <label className="sr-only" htmlFor="f-ins">
            Note for the caregiver
          </label>
          <textarea id="f-ins" className="textarea" value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Pick up her refill at the Kroger pharmacy on Morse Rd on the way" />
        </fieldset>
        {errors.form && <FieldError id="e-form">{errors.form}</FieldError>}
      </main>
      <div className="dock">
        <Button size="lg" block onClick={submit} loading={busy}>
          {id ? 'Save changes' : caregiverId ? 'Add shift' : 'Post open shift'}
        </Button>
      </div>
    </>
  )
}
