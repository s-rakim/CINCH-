import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowCounterClockwise, CalendarX, CaretRight, Check, CheckCircle, Circle, ClipboardText, ClockCountdown, DotsThreeVertical, Key, MapPin,
  Note, PencilSimple, Phone, Prohibit, Repeat, User, UserMinus, XCircle,
} from '@phosphor-icons/react'
import { ApiError, adjustPunch, clockIn, confirmShift, declineShift, requestOpenShift, setShiftStatus, setTask, withdrawRequest } from '../lib/api'
import { directionsUrl } from '../lib/geo'
import { canClockIn, clockInOpensAt, deriveStatus } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { fmtDate, fmtHours, fmtRange, fmtTime, hoursBetween, relativeDay, toLocalInput, fromLocalInput } from '../lib/time'
import type { Client, Shift, ShiftTask, TaskState } from '../lib/types'
import { AppBar, Button, Empty, FieldError, Section, Sheet, Status, useToast } from '../components/ui'
import { LocationPanel, useLocationCheck } from '../components/LocationCheck'
import { TimeRecord } from '../components/TimeRecord'

export function ShiftDetail() {
  const { id } = useParams()
  const user = useSession()!
  const now = useNow()
  const shift = useDb((db) => db.shifts.find((s) => s.id === id))
  const client = useDb((db) => db.clients.find((c) => c.id === shift?.clientId))
  const caregiver = useDb((db) => db.users.find((u) => u.id === shift?.caregiverId))
  const [task, setTaskOpen] = useState<ShiftTask | null>(null)
  const [clockOpen, setClockOpen] = useState(false)
  const [declineOpen, setDeclineOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  if (!shift || !client) {
    return (
      <>
        <AppBar title="Visit" back />
        <Empty icon={CalendarX} title="This visit isn’t on the schedule anymore" action={<Link className="btn btn-primary" to="/">Back to schedule</Link>}>
          The office may have moved or cancelled it.
        </Empty>
      </>
    )
  }

  const admin = user.role === 'admin'
  const mine = shift.caregiverId === user.id
  const status = deriveStatus(shift, now)
  const inProgress = shift.status === 'in_progress'
  const done = shift.tasks.filter((t) => t.state !== 'todo').length
  const editableTasks = mine && inProgress
  const showClockIn = mine && canClockIn(shift, now)
  const tooEarly = mine && shift.status === 'scheduled' && !shift.clockIn && now < clockInOpensAt(shift).getTime()
  const pending = mine && shift.status === 'pending_confirmation'
  const canRequest = !admin && shift.status === 'open' && new Date(shift.start).getTime() > now
  const requested = shift.requests.includes(user.id)
  const hasDock = showClockIn || tooEarly || pending || (mine && inProgress) || admin || canRequest

  return (
    <>
      <AppBar
        title={`${client.firstName} ${client.lastName}`}
        back
        actions={
          admin && (
            <button className="icon-btn" onClick={() => setAdminOpen(true)} aria-label="Shift actions">
              <DotsThreeVertical size={24} weight="bold" />
            </button>
          )
        }
      />
      <main className={`page ${hasDock ? 'with-dock' : ''}`}>
        <header className="visit-head">
          {status === 'scheduled' ? <p className="visit-day">{relativeDay(shift.start, new Date(now))}</p> : <Status status={status} />}
          <p className="visit-range num">{fmtRange(shift.start, shift.end)}</p>
          <p className="visit-when num">
            {fmtDate(shift.start, { weekday: 'long', month: 'long', day: 'numeric' })}, {fmtHours(hoursBetween(shift.start, shift.end))}
          </p>
          {shift.recurrence !== 'none' && (
            <p className="visit-repeat">
              <Repeat size={16} aria-hidden="true" />
              {shift.recurrence === 'daily' ? 'Repeats every day' : shift.recurrence === 'weekly' ? 'Repeats every week' : 'Repeats every other week'}
            </p>
          )}
        </header>

        <div className="list facts">
          <div className="row">
            <span className="row-icon">
              <MapPin size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title">{client.address}</span>
              <span className="row-sub">{client.city}</span>
            </span>
            <a className="btn btn-secondary btn-sm" href={directionsUrl(`${client.address}, ${client.city}`)} target="_blank" rel="noreferrer">
              Directions
            </a>
          </div>
          <div className="row">
            <span className="row-icon">
              <Phone size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title num">{client.phone}</span>
            </span>
            <a className="btn btn-secondary btn-sm" href={`tel:${client.phone.replace(/\D/g, '')}`}>
              Call
            </a>
          </div>
          {admin && (
            <div className="row">
              <span className="row-icon">
                <User size={22} aria-hidden="true" />
              </span>
              <span className="row-body">
                <span className="row-sub">Caregiver</span>
                <span className="row-title">{caregiver ? `${caregiver.firstName} ${caregiver.lastName}` : <span className="muted">No caregiver yet</span>}</span>
              </span>
            </div>
          )}
          {mine && !shift.clockOut && (
            <div className="row">
              <span className="row-icon">
                <Key size={22} aria-hidden="true" />
              </span>
              <span className="row-body">
                <span className="row-sub">Getting in</span>
                <span className="row-title">{client.carePlan.entry}</span>
              </span>
            </div>
          )}
          {shift.instructions && (
            <div className="row">
              <span className="row-icon tone-info">
                <Note size={22} weight="fill" aria-hidden="true" />
              </span>
              <span className="row-body">
                <span className="row-sub">Note from the office</span>
                <span className="row-title">{shift.instructions}</span>
              </span>
            </div>
          )}
          <Link className="row" to={`/shifts/${shift.id}/care-plan`}>
            <span className="row-icon">
              <ClipboardText size={22} aria-hidden="true" />
            </span>
            <span className="row-body">
              <span className="row-title">Care plan</span>
              <span className="row-sub">Health, diet, allergies and usual tasks</span>
            </span>
            <span className="row-trail">
              <CaretRight size={20} aria-hidden="true" />
            </span>
          </Link>
        </div>

        <Section title="Time record">
          <TimeRecord shift={shift} now={now} />
        </Section>

        <Section title="Tasks" aside={`${done} of ${shift.tasks.length} logged`}>
          {!editableTasks && mine && !shift.clockIn && <p className="hint pad section-hint">Clock in to start logging tasks.</p>}
          <div className="list">
            {shift.tasks.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={editableTasks ? () => setTaskOpen(t) : undefined} />
            ))}
          </div>
        </Section>

        {shift.status === 'completed' && <VisitSummary shift={shift} />}
      </main>

      {hasDock && (
        <div className="dock">
          {pending && (
            <>
              <p className="dock-note">The office asked you to confirm you can take this visit.</p>
              <div className="dock-row">
                <Button variant="secondary" onClick={() => setDeclineOpen(true)}>
                  Decline
                </Button>
                <Button
                  loading={busy}
                  onClick={async () => {
                    setBusy(true)
                    await confirmShift(shift.id)
                    setBusy(false)
                    toast('Shift confirmed')
                  }}
                >
                  Confirm shift
                </Button>
              </div>
            </>
          )}
          {canRequest &&
            (requested ? (
              <>
                <p className="dock-note">You asked for this shift. The office will let you know.</p>
                <Button
                  variant="secondary"
                  size="lg"
                  block
                  loading={busy}
                  onClick={async () => {
                    setBusy(true)
                    await withdrawRequest(shift.id, user.id)
                    setBusy(false)
                    toast('Request withdrawn')
                  }}
                >
                  Withdraw request
                </Button>
              </>
            ) : (
              <Button
                size="lg"
                block
                loading={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    await requestOpenShift(shift.id, user.id)
                    toast('Shift requested')
                  } catch (e) {
                    toast((e as ApiError).message)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Request shift
              </Button>
            ))}
          {tooEarly && (
            <Button size="lg" block disabled>
              <ClockCountdown size={20} aria-hidden="true" />
              Clock in opens at {fmtTime(clockInOpensAt(shift))}
            </Button>
          )}
          {showClockIn && (
            <Button size="lg" block onClick={() => setClockOpen(true)}>
              Clock in
            </Button>
          )}
          {mine && inProgress && (
            <>
              <p className="dock-note num">
                {done === shift.tasks.length
                  ? 'All tasks logged'
                  : shift.tasks.length - done === 1
                    ? '1 task left to log'
                    : `${shift.tasks.length - done} tasks left to log`}
              </p>
              <Button size="lg" block onClick={() => navigate(`/shifts/${shift.id}/clock-out`)}>
                Clock out
              </Button>
            </>
          )}
          {admin && !mine && (
            <Button size="lg" block onClick={() => navigate(`/manage/${shift.id}/edit`)}>
              <PencilSimple size={20} aria-hidden="true" />
              Edit shift
            </Button>
          )}
        </div>
      )}

      {task && <TaskSheet shift={shift} task={task} onClose={() => setTaskOpen(null)} />}
      {mine && <ClockInSheet open={clockOpen} onClose={() => setClockOpen(false)} shift={shift} client={client} />}
      <DeclineSheet open={declineOpen} onClose={() => setDeclineOpen(false)} shift={shift} />
      {admin && <AdminSheet open={adminOpen} onClose={() => setAdminOpen(false)} shift={shift} now={now} />}
    </>
  )
}

export function TaskRow({ task, onOpen }: { task: ShiftTask; onOpen?: () => void }) {
  const icon =
    task.state === 'done' ? (
      <span className="task-icon tone-ok">
        <CheckCircle size={24} weight="fill" aria-hidden="true" />
        <span className="sr-only">Done: </span>
      </span>
    ) : task.state === 'not_done' ? (
      <span className="task-icon tone-danger">
        <XCircle size={24} weight="fill" aria-hidden="true" />
        <span className="sr-only">Not done: </span>
      </span>
    ) : (
      <span className="task-icon is-todo">
        <Circle size={24} aria-hidden="true" />
        <span className="sr-only">To do: </span>
      </span>
    )
  const body = (
    <>
      {icon}
      <span className="row-body">
        <span className="row-title">{task.name}</span>
        <span className="row-sub">{task.category}</span>
        {task.note && <span className="task-note">“{task.note}”</span>}
      </span>
      {onOpen && (
        <span className="row-trail">
          <CaretRight size={20} aria-hidden="true" />
        </span>
      )}
    </>
  )
  return onOpen ? (
    <button className="row task" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="row task">{body}</div>
  )
}

export function TaskSheet({ shift, task, onClose }: { shift: Shift; task: ShiftTask; onClose: () => void }) {
  const [state, setState] = useState<TaskState>(task.state === 'todo' ? 'done' : task.state)
  const [note, setNote] = useState(task.note)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const id = useId()

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await setTask(shift.id, task.id, state, note)
      toast(state === 'done' ? `“${task.name}” marked done` : `“${task.name}” marked not done`)
      onClose()
    } catch (e) {
      setError((e as ApiError).message)
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={task.name}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy}>
            Save task
          </Button>
        </>
      }
    >
      <p className="hint sheet-lede">{task.category}</p>
      <div className="segmented" role="group" aria-label="Task result">
        <button aria-pressed={state === 'done'} onClick={() => setState('done')}>
          {state === 'done' && <Check size={18} weight="bold" aria-hidden="true" />} Done
        </button>
        <button aria-pressed={state === 'not_done'} onClick={() => setState('not_done')}>
          {state === 'not_done' && <Check size={18} weight="bold" aria-hidden="true" />} Not done
        </button>
      </div>
      <div className="field sheet-field">
        <label className="label" htmlFor={id}>
          {state === 'not_done' ? (
            'Why wasn’t it done?'
          ) : (
            <>
              Note <span className="opt">(optional)</span>
            </>
          )}
        </label>
        <textarea
          id={id}
          className="textarea"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={state === 'not_done' ? 'Declined today, wants to shower tomorrow morning' : 'Ate about half the oatmeal'}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        <FieldError id={`${id}-e`}>{error}</FieldError>
      </div>
    </Sheet>
  )
}

export function ClockInSheet({ open, onClose, shift, client }: { open: boolean; onClose: () => void; shift: Shift; client: Client }) {
  const check = useLocationCheck(client, open)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const ready = check.state.phase === 'done'

  async function go() {
    setBusy(true)
    setError(null)
    try {
      const p = check.punch(reason)
      await clockIn(shift.id, p)
      toast(`Clocked in at ${fmtTime(p.at)}`)
      onClose()
    } catch (e) {
      setError((e as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Clock in"
      footer={
        <Button size="lg" onClick={go} loading={busy} disabled={!ready}>
          Clock in now
        </Button>
      }
    >
      <LocationPanel client={client} check={check} reason={reason} setReason={setReason} error={error} verb="in" />
    </Sheet>
  )
}

function DeclineSheet({ open, onClose, shift }: { open: boolean; onClose: () => void; shift: Shift }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()
  const id = useId()
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Decline this shift?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Keep shift
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={async () => {
              setBusy(true)
              await declineShift(shift.id, reason)
              toast('Shift declined. The office will find cover.')
              navigate('/shifts')
            }}
          >
            Decline shift
          </Button>
        </>
      }
    >
      <p className="sheet-lede">The office is told right away and the visit goes back on the open shifts list.</p>
      <div className="field">
        <label className="label" htmlFor={id}>
          Reason (optional)
        </label>
        <textarea id={id} className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Doctor’s appointment that afternoon" />
      </div>
    </Sheet>
  )
}

function AdminSheet({ open, onClose, shift, now }: { open: boolean; onClose: () => void; shift: Shift; now: number }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [fix, setFix] = useState<'clockIn' | 'clockOut' | null>(null)
  const [fixAt, setFixAt] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const status = deriveStatus(shift, now)

  const act = async (key: string, fn: () => Promise<void>, msg: string) => {
    setBusy(key)
    await fn()
    setBusy(null)
    toast(msg)
    onClose()
  }

  if (fix) {
    return (
      <Sheet
        open={open}
        onClose={() => {
          setFix(null)
          onClose()
        }}
        title={fix === 'clockIn' ? 'Add clock-in time' : 'Add clock-out time'}
        footer={
          <Button
            loading={busy === 'fix'}
            disabled={!fixAt}
            onClick={() =>
              act('fix', () => adjustPunch(shift.id, fix, fromLocalInput(fixAt)), fix === 'clockIn' ? 'Clock-in time added' : 'Clock-out time added').then(() => setFix(null))
            }
          >
            Save time
          </Button>
        }
      >
        <div className="field">
          <label className="label" htmlFor="fix-at">
            Time
          </label>
          <input id="fix-at" className="input" type="datetime-local" value={fixAt} onChange={(e) => setFixAt(e.target.value)} />
          <p className="hint field-hint">Saved as “Adjusted by office” on the time record. Tasks nobody logged are marked not recorded.</p>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="Shift actions" flush>
      <div className="list">
        <button className="row" onClick={() => navigate(`/manage/${shift.id}/edit`)}>
          <span className="row-icon">
            <PencilSimple size={22} aria-hidden="true" />
          </span>
          <span className="row-body row-title">Edit shift</span>
        </button>
        {status === 'missed_clock_out' || (shift.clockIn && !shift.clockOut) ? (
          <button
            className="row"
            onClick={() => {
              setFixAt(toLocalInput(shift.end))
              setFix('clockOut')
            }}
          >
            <span className="row-icon">
              <ClockCountdown size={22} aria-hidden="true" />
            </span>
            <span className="row-body row-title">Add clock-out time</span>
          </button>
        ) : null}
        {!shift.clockIn && (status === 'missed_clock_in' || status === 'attention') && (
          <button
            className="row"
            onClick={() => {
              setFixAt(toLocalInput(shift.start))
              setFix('clockIn')
            }}
          >
            <span className="row-icon">
              <ClockCountdown size={22} aria-hidden="true" />
            </span>
            <span className="row-body row-title">Add clock-in time</span>
          </button>
        )}
        {!shift.clockIn && shift.caregiverId && (
          <button className="row" onClick={() => act('open', () => setShiftStatus(shift.id, 'open'), 'Shift moved to open shifts')}>
            <span className="row-icon">
              <UserMinus size={22} aria-hidden="true" />
            </span>
            <span className="row-body row-title">Unassign and post as an open shift</span>
            {busy === 'open' && <span className="spinner" />}
          </button>
        )}
        {!shift.clockIn && !shift.status.startsWith('cancelled') && (
          <>
            <button className="row is-danger" onClick={() => act('cc', () => setShiftStatus(shift.id, 'cancelled_client'), 'Shift cancelled for the client')}>
              <span className="row-icon">
                <Prohibit size={22} aria-hidden="true" />
              </span>
              <span className="row-body row-title">Cancel, client asked</span>
              {busy === 'cc' && <span className="spinner" />}
            </button>
            {shift.caregiverId && (
              <button className="row is-danger" onClick={() => act('cg', () => setShiftStatus(shift.id, 'cancelled_caregiver'), 'Shift cancelled for the caregiver')}>
                <span className="row-icon">
                  <Prohibit size={22} aria-hidden="true" />
                </span>
                <span className="row-body row-title">Cancel, caregiver called off</span>
                {busy === 'cg' && <span className="spinner" />}
              </button>
            )}
          </>
        )}
        {shift.status.startsWith('cancelled') && (
          <button className="row" onClick={() => act('re', () => setShiftStatus(shift.id, shift.caregiverId ? 'scheduled' : 'open'), 'Shift restored')}>
            <span className="row-icon">
              <ArrowCounterClockwise size={22} aria-hidden="true" />
            </span>
            <span className="row-body row-title">Restore shift</span>
            {busy === 're' && <span className="spinner" />}
          </button>
        )}
      </div>
    </Sheet>
  )
}

function VisitSummary({ shift }: { shift: Shift }) {
  return (
    <Section title="Visit notes">
      <dl className="list kv">
        <div>
          <dt>Mileage</dt>
          <dd className="num">{shift.mileage} mi</dd>
        </div>
        <div>
          <dt>Comments</dt>
          <dd>{shift.comments || <span className="muted">None</span>}</dd>
        </div>
        <div>
          <dt>Change in condition</dt>
          <dd>{shift.conditions.length ? shift.conditions.join(', ') : <span className="muted">No changes noted</span>}</dd>
        </div>
      </dl>
      {(shift.signature || shift.photo) && (
        <div className="summary-media">
          {shift.signature && (
            <figure>
              <img src={shift.signature} alt="Client signature" className="sig-img" />
              <figcaption>Client signature</figcaption>
            </figure>
          )}
          {shift.photo && (
            <figure>
              <img src={shift.photo} alt="Visit photo" className="photo-img" />
              <figcaption>Photo</figcaption>
            </figure>
          )}
        </div>
      )}
    </Section>
  )
}
