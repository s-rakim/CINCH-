import { useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Camera, Car, ClipboardList, ImagePlus, Info, MessageSquareText, ShieldAlert, Signature, SquareCheckBig, Trash2 } from 'lucide-react'
import { ApiError, clockOut } from '../lib/api'
import { CONDITIONS } from '../lib/shifts'
import { useDb, useNow } from '../lib/store'
import { fmtDuration, fmtTime } from '../lib/time'
import type { ShiftTask } from '../lib/types'
import { AppBar, Button, Empty, FieldError, useToast } from '../components/ui'
import { LocationPanel, useLocationCheck } from '../components/LocationCheck'
import { SignaturePad } from '../components/SignaturePad'
import { TaskRow, TaskSheet } from './ShiftDetail'

async function shrinkImage(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const scale = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale)
    c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.78)
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Errors = Partial<Record<'tasks' | 'mileage' | 'reason' | 'signature' | 'form', string>>

export function ClockOut() {
  const { id } = useParams()
  const now = useNow()
  const shift = useDb((db) => db.shifts.find((s) => s.id === id))
  const client = useDb((db) => db.clients.find((c) => c.id === shift?.clientId))
  const [mileage, setMileage] = useState('')
  const [comments, setComments] = useState('')
  const [noChange, setNoChange] = useState(false)
  const [conditions, setConditions] = useState<string[]>([])
  const [photo, setPhoto] = useState<string | null>(null)
  const [signature, setSignature] = useState<string | null>(null)
  const [cantSign, setCantSign] = useState(false)
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [task, setTask] = useState<ShiftTask | null>(null)
  const check = useLocationCheck(client!, !!client)
  const toast = useToast()
  const navigate = useNavigate()
  const ids = { mileage: useId(), comments: useId(), photo: useId() }
  const refs = {
    tasks: useRef<HTMLElement>(null),
    mileage: useRef<HTMLElement>(null),
    reason: useRef<HTMLElement>(null),
    signature: useRef<HTMLElement>(null),
  }

  if (!shift || !client) return <Missing />
  if (!shift.clockIn || shift.clockOut) {
    return (
      <>
        <AppBar title="Clock out" back />
        <Empty
          icon={<Info size={26} />}
          title={shift.clockOut ? `You clocked out at ${fmtTime(shift.clockOut.at)}` : 'You haven’t clocked in yet'}
          action={
            <Link className="btn btn-primary" to={`/shifts/${shift.id}`} replace>
              Back to visit
            </Link>
          }
        />
      </>
    )
  }

  const done = shift.tasks.filter((t) => t.state === 'done').length
  const notDone = shift.tasks.filter((t) => t.state === 'not_done').length
  const todo = shift.tasks.filter((t) => t.state === 'todo')

  async function submit() {
    const e: Errors = {}
    if (todo.length) e.tasks = `Mark ${todo.length === 1 ? 'the last task' : `${todo.length} tasks`} done or not done.`
    const miles = mileage.trim() === '' ? 0 : Number(mileage)
    if (Number.isNaN(miles) || miles < 0 || miles > 500) e.mileage = 'Enter miles between 0 and 500, or leave it blank for none.'
    if (check.state.phase === 'done' && !check.state.inside && !reason) e.reason = 'Pick a reason for clocking out away from the address.'
    if (!signature && !cantSign) e.signature = `Ask ${client!.firstName} to sign, or check that they couldn’t.`
    setErrors(e)
    const first = (['tasks', 'mileage', 'reason', 'signature'] as const).find((k) => e[k])
    if (first) {
      refs[first].current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    setBusy(true)
    try {
      const p = check.punch(reason)
      await clockOut(shift!.id, {
        punch: p,
        mileage: miles,
        comments: cantSign ? `${comments.trim()}${comments.trim() ? '\n' : ''}Client unable to sign.` : comments,
        conditions: noChange ? [] : conditions,
        photo,
        signature: cantSign ? null : signature,
      })
      toast(`Clocked out at ${fmtTime(p.at)}`)
      navigate(`/shifts/${shift!.id}`, { replace: true })
    } catch (err) {
      const a = err as ApiError
      setErrors({ [(a.field as keyof Errors) ?? 'form']: a.message })
      setBusy(false)
    }
  }

  return (
    <>
      <AppBar
        title="Clock out"
        sub={`${client.firstName} ${client.lastName}`}
        back
        actions={
          <Link className="bar-action" to={`/shifts/${shift.id}/care-plan`}>
            <ClipboardList size={20} aria-hidden="true" />
            <span>Care plan</span>
          </Link>
        }
      />
      <main className="page has-dock clockout">
        <section className="co-section" ref={refs.tasks} aria-labelledby="co-tasks">
          <h2 id="co-tasks" className="co-title">
            <SquareCheckBig size={20} aria-hidden="true" /> Tasks
          </h2>
          <p className="co-tally num">
            <span className={`tally ${done ? 'ok' : ''}`}>{done} done</span>
            <span className={`tally ${notDone ? 'danger' : ''}`}>{notDone} not done</span>
            {todo.length > 0 && <span className="tally">{todo.length} left</span>}
          </p>
          <div className="panel">
            {shift.tasks.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={() => setTask(t)} />
            ))}
          </div>
          <FieldError id="e-tasks">{errors.tasks}</FieldError>
        </section>

        <section className="co-section" ref={refs.mileage}>
          <h2 className="co-title">
            <Car size={20} aria-hidden="true" />
            <label htmlFor={ids.mileage}>Mileage</label>
          </h2>
          <p className="hint">Miles driven for {client.firstName} during this visit, like errands or appointments.</p>
          <div className="input-affix" style={{ maxWidth: '12rem' }}>
            <input
              id={ids.mileage}
              className="input num"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={mileage}
              onChange={(e) => setMileage(e.target.value.replace(/[^\d.]/g, ''))}
              aria-invalid={!!errors.mileage}
              aria-describedby={errors.mileage ? 'e-mileage' : undefined}
            />
            <span className="affix">mi</span>
          </div>
          <FieldError id="e-mileage">{errors.mileage}</FieldError>
        </section>

        <section className="co-section">
          <h2 className="co-title">
            <MessageSquareText size={20} aria-hidden="true" />
            <label htmlFor={ids.comments}>General comments</label>
          </h2>
          <textarea
            id={ids.comments}
            className="textarea"
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder={`How was ${client.firstName} today? Anything the next caregiver should know?`}
          />
        </section>

        <section className="co-section" aria-labelledby="co-cond">
          <h2 id="co-cond" className="co-title">
            <ShieldAlert size={20} aria-hidden="true" /> Change in condition
          </h2>
          <p className="hint">Check anything that’s different from {client.firstName}’s usual. Call the office for anything urgent.</p>
          <div className="panel">
            <label className="check-row">
              <input
                type="checkbox"
                className="check"
                checked={noChange}
                onChange={(e) => {
                  setNoChange(e.target.checked)
                  if (e.target.checked) setConditions([])
                }}
              />
              <span>
                <strong>No changes noted</strong>
              </span>
            </label>
            {CONDITIONS.map((c) => (
              <label className={`check-row ${noChange ? 'is-muted' : ''}`} key={c}>
                <input
                  type="checkbox"
                  className="check"
                  disabled={noChange}
                  checked={conditions.includes(c)}
                  onChange={(e) => setConditions((xs) => (e.target.checked ? [...xs, c] : xs.filter((x) => x !== c)))}
                />
                <span>{c}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="co-section">
          <h2 className="co-title">
            <Camera size={20} aria-hidden="true" /> Photo <span className="optional">Optional</span>
          </h2>
          {photo ? (
            <div className="photo-preview">
              <img src={photo} alt="Photo attached to this visit" />
              <Button variant="danger" onClick={() => setPhoto(null)}>
                <Trash2 size={18} aria-hidden="true" /> Remove photo
              </Button>
            </div>
          ) : (
            <label className="photo-drop" htmlFor={ids.photo}>
              <ImagePlus size={22} aria-hidden="true" />
              <span>
                <strong>Add a photo</strong>
                <span>A wound, a hazard, a receipt. Don’t photograph the client’s face.</span>
              </span>
              <input
                id={ids.photo}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (f) setPhoto(await shrinkImage(f))
                  e.target.value = ''
                }}
              />
            </label>
          )}
        </section>

        <section className="co-section" ref={refs.signature} aria-labelledby="co-sig">
          <h2 id="co-sig" className="co-title">
            <Signature size={20} aria-hidden="true" /> {client.firstName}’s signature
          </h2>
          {!cantSign && <SignaturePad label={`${client.firstName}’s signature`} onChange={setSignature} />}
          <label className="check-row bare">
            <input type="checkbox" className="check" checked={cantSign} onChange={(e) => setCantSign(e.target.checked)} />
            <span>{client.firstName} couldn’t sign today</span>
          </label>
          <FieldError id="e-sig">{errors.signature}</FieldError>
        </section>

        <section className="co-section" ref={refs.reason} aria-label="Location">
          <LocationPanel client={client} check={check} reason={reason} setReason={setReason} error={errors.reason} verb="out" />
        </section>

        {errors.form && (
          <div className="co-section">
            <FieldError id="e-form">{errors.form}</FieldError>
          </div>
        )}
      </main>
      <div className="dock">
        <p className="dock-note num">
          On the clock {fmtDuration(now - new Date(shift.clockIn.at).getTime())}, since {fmtTime(shift.clockIn.at)}
        </p>
        <Button size="lg" block onClick={submit} loading={busy} disabled={check.state.phase === 'locating'}>
          Clock out
        </Button>
      </div>
      {task && <TaskSheet shift={shift} task={task} onClose={() => setTask(null)} />}
    </>
  )
}

function Missing() {
  return (
    <>
      <AppBar title="Clock out" back />
      <Empty icon={<Info size={26} />} title="This visit isn’t on the schedule anymore" action={<Link className="btn btn-primary" to="/">Back to shifts</Link>} />
    </>
  )
}
