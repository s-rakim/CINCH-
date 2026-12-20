import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Ban, Check, ChevronRight, Circle, ClipboardList, DoorOpen, Info, MoreVertical, Navigation, Pencil, Phone, UserRoundX, X,
} from 'lucide-react'
import { ApiError, adjustPunch, clockIn, confirmShift, declineShift, requestOpenShift, setShiftStatus, setTask, withdrawRequest } from '../lib/api'
import { directionsUrl } from '../lib/geo'
import { canClockIn, clockInOpensAt, deriveStatus } from '../lib/shifts'
import { useDb, useNow, useSession } from '../lib/store'
import { fmtDate, fmtHours, fmtTime, hoursBetween, relativeDay, toLocalInput, fromLocalInput } from '../lib/time'
import type { Client, Shift, ShiftTask, TaskState } from '../lib/types'
import { AppBar, Avatar, Button, Empty, FieldError, Sheet, StatusBadge, useToast } from '../components/ui'
import { LocationPanel, useLocationCheck } from '../components/LocationCheck'
import { TimeCard } from '../components/TimeCard'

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
        <Empty icon={<Info size={26} />} title="This visit isn’t on the schedule anymore" action={<Link className="btn btn-primary" to="/">Back to shifts</Link>}>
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
        sub={`${relativeDay(shift.start, new Date(now))}, ${fmtTime(shift.start)}`}
        back
        actions={
          <>
            <Link className="bar-action" to={`/shifts/${shift.id}/care-plan`}>
              <ClipboardList size={20} aria-hidden="true" />
              <span>Care plan</span>
            </Link>
            {admin && (
              <button className="icon-btn" onClick={() => setAdminOpen(true)} aria-label="More actions">
                <MoreVertical size={22} />
              </button>
            )}
          </>
        }
      />
      <main className={`page ${hasDock ? 'has-dock' : ''}`}>
        <div className="visit-head">
          <div className="visit-who">
            <Avatar first={client.firstName} last={client.lastName} seed={client.id} size="lg" />
            <div>
              <StatusBadge status={status} pill />
              <p className="visit-when num">
                {fmtDate(shift.start, { weekday: 'long', month: 'long', day: 'numeric' })}, {fmtHours(hoursBetween(shift.start, shift.end))}
              </p>
              {admin && (
                <p className="visit-cg">
                  {caregiver ? (
                    <>
                      Caregiver: <strong>{caregiver.firstName} {caregiver.lastName}</strong>
                    </>
                  ) : (
                    <strong className="unassigned">No caregiver assigned</strong>
                  )}
                </p>
              )}
            </div>
          </div>
          <div className="visit-place">
            <p className="visit-addr">
              {client.address}
              <span>{client.city}</span>
            </p>
            <div className="visit-links">
              <a className="btn btn-secondary" href={directionsUrl(`${client.address}, ${client.city}`)} target="_blank" rel="noreferrer">
                <Navigation size={18} aria-hidden="true" />
                Directions
              </a>
              <a className="btn btn-secondary" href={`tel:${client.phone.replace(/\D/g, '')}`}>
                <Phone size={18} aria-hidden="true" />
                Call
              </a>
            </div>
          </div>
        </div>

        <div className="section">
          <TimeCard shift={shift} now={now} />
        </div>

        {(shift.instructions || mine) && (
          <div className="section notes-block">
            {shift.instructions && (
              <div className="banner tone-info">
                <Info size={20} aria-hidden="true" />
                <div>
                  <strong>Note from the office</strong>
                  <span>{shift.instructions}</span>
                </div>
              </div>
            )}
            {mine && !shift.clockOut && (
              <div className="entry">
                <DoorOpen size={20} aria-hidden="true" />
                <div>
                  <strong>Getting in</strong>
                  <span>{client.carePlan.entry}</span>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="section">
          <h2 className="section-title">
            <span>Tasks</span>
            <span className="aside num">
              {done} of {shift.tasks.length} logged
            </span>
          </h2>
          {!editableTasks && mine && !shift.clockIn && <p className="hint pad-hint">Clock in to start logging tasks.</p>}
          <div className="panel">
            {shift.tasks.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={editableTasks ? () => setTaskOpen(t) : undefined} />
            ))}
          </div>
        </div>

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
                <p className="dock-note">You asked for this shift. The office will confirm.</p>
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
                    toast('Shift requested. The office will confirm.')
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
            <div className="dock-row">
              <Button variant="secondary" onClick={() => setAdminOpen(true)}>
                More actions
              </Button>
              <Button onClick={() => navigate(`/manage/${shift.id}/edit`)}>
                <Pencil size={18} aria-hidden="true" />
                Edit shift
              </Button>
            </div>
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
      <span className="task-state is-done" aria-label="Done">
        <Check size={16} strokeWidth={3} />
      </span>
    ) : task.state === 'not_done' ? (
      <span className="task-state is-not" aria-label="Not done">
        <X size={16} strokeWidth={3} />
      </span>
    ) : (
      <span className="task-state" aria-label="To do">
        <Circle size={16} />
      </span>
    )
  const body = (
    <>
      {icon}
      <span className="row-body">
        <span className="row-meta">{task.category}</span>
        <span className="row-title task-name">{task.name}</span>
        {task.note && <span className="task-note">“{task.note}”</span>}
      </span>
      {onOpen && (
        <span className="row-trail">
          <ChevronRight size={20} aria-hidden="true" />
        </span>
      )}
    </>
  )
  return onOpen ? (
    <button className="row" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="row">{body}</div>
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
      <p className="hint" style={{ marginBottom: '1rem' }}>
        {task.category}
      </p>
      <div className="segmented" role="group" aria-label="Task result">
        <button className="is-done" aria-pressed={state === 'done'} onClick={() => setState('done')}>
          <Check size={18} aria-hidden="true" /> Done
        </button>
        <button className="is-not" aria-pressed={state === 'not_done'} onClick={() => setState('not_done')}>
          <X size={18} aria-hidden="true" /> Not done
        </button>
      </div>
      <div className="field" style={{ marginTop: '1.25rem' }}>
        <label className="label" htmlFor={id}>
          {state === 'not_done' ? 'Why wasn’t it done?' : 'Note (optional)'}
        </label>
        <textarea
          id={id}
          className="textarea"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={state === 'not_done' ? 'Client declined, said she’d shower tomorrow.' : 'Ate half of the oatmeal.'}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-e` : undefined}
        />
        <FieldError id={`${id}-e`}>{error}</FieldError>
      </div>
    </Sheet>
  )
}

function ClockInSheet({ open, onClose, shift, client }: { open: boolean; onClose: () => void; shift: Shift; client: Client }) {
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
      <p style={{ marginBottom: '1rem' }}>The office gets notified and the visit goes back on the open shifts list.</p>
      <div className="field">
        <label className="label" htmlFor={id}>
          Reason (optional)
        </label>
        <textarea id={id} className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="I have a doctor’s appointment that afternoon." />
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
          <p className="hint">Saved as “Adjusted by office” on the time card. Unlogged tasks are marked not recorded.</p>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open={open} onClose={onClose} title="Shift actions">
      <div className="panel action-list">
        <button className="row" onClick={() => navigate(`/manage/${shift.id}/edit`)}>
          <Pencil size={20} aria-hidden="true" />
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
            <DoorOpen size={20} aria-hidden="true" />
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
            <DoorOpen size={20} aria-hidden="true" />
            <span className="row-body row-title">Add clock-in time</span>
          </button>
        )}
        {!shift.clockIn && shift.caregiverId && (
          <button className="row" onClick={() => act('open', () => setShiftStatus(shift.id, 'open'), 'Shift moved to open shifts')}>
            <UserRoundX size={20} aria-hidden="true" />
            <span className="row-body row-title">Unassign and post as open shift</span>
            {busy === 'open' && <span className="spinner" />}
          </button>
        )}
        {!shift.clockIn && !shift.status.startsWith('cancelled') && (
          <>
            <button className="row danger-row" onClick={() => act('cc', () => setShiftStatus(shift.id, 'cancelled_client'), 'Shift cancelled by client')}>
              <Ban size={20} aria-hidden="true" />
              <span className="row-body row-title">Cancel: client request</span>
              {busy === 'cc' && <span className="spinner" />}
            </button>
            {shift.caregiverId && (
              <button className="row danger-row" onClick={() => act('cg', () => setShiftStatus(shift.id, 'cancelled_caregiver'), 'Shift cancelled by caregiver')}>
                <Ban size={20} aria-hidden="true" />
                <span className="row-body row-title">Cancel: caregiver call-off</span>
                {busy === 'cg' && <span className="spinner" />}
              </button>
            )}
          </>
        )}
        {shift.status.startsWith('cancelled') && (
          <button className="row" onClick={() => act('re', () => setShiftStatus(shift.id, shift.caregiverId ? 'scheduled' : 'open'), 'Shift restored')}>
            <Check size={20} aria-hidden="true" />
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
    <div className="section">
      <h2 className="section-title">Visit notes</h2>
      <div className="panel">
        <dl className="kv">
          <dt>Mileage</dt>
          <dd className="num">{shift.mileage} mi</dd>
          <dt>Comments</dt>
          <dd>{shift.comments || <span className="muted">None</span>}</dd>
          <dt>Changes</dt>
          <dd>{shift.conditions.length ? shift.conditions.join(', ') : <span className="muted">No changes noted</span>}</dd>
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
      </div>
    </div>
  )
}
