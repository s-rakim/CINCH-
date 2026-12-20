import { useEffect, useState } from 'react'
import { Check, Minus, Plus, Question, X } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { ApiError, cancelTimeOff, requestTimeOff, saveAvailability } from '../lib/api'
import { useDb, useSession } from '../lib/store'
import { dayKey, fmtDate, WEEKDAYS } from '../lib/time'
import type { Availability } from '../lib/types'
import { AppBar, Button, FieldError, Section, Sheet, useToast } from '../components/ui'


const TONE = { pending: 'warn', approved: 'ok', declined: 'danger' } as const
const LABEL = { pending: 'Waiting for approval', approved: 'Approved', declined: 'Declined' } as const
const ICON: Record<keyof typeof TONE, Icon> = { pending: Question, approved: Check, declined: X }

export function AvailabilityScreen() {
  const user = useSession()!
  const saved = useDb((db) => db.availability.find((a) => a.userId === user.id))
  const timeOff = useDb((db) => db.timeOff.filter((t) => t.userId === user.id).sort((a, b) => b.start.localeCompare(a.start)))
  const [draft, setDraft] = useState<Availability | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (saved && !draft) setDraft(structuredClone(saved))
  }, [saved, draft])

  if (!draft) return null
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const weeklyHours = draft.week.reduce((a, d) => {
    if (!d.available) return a
    const [fh, fm] = d.from.split(':').map(Number)
    const [th, tm] = d.to.split(':').map(Number)
    return a + Math.max(0, th + tm / 60 - (fh + fm / 60))
  }, 0)

  const setDay = (i: number, patch: Partial<Availability['week'][number]>) =>
    setDraft((d) => d && { ...d, week: d.week.map((w, j) => (j === i ? { ...w, ...patch } : w)) })

  return (
    <>
      <AppBar title="Hours and time off" back />
      <main className={`page ${dirty ? 'with-dock' : ''}`}>
        <Section title="Hours you want each week">
          <div className="stepper pad">
            <button className="icon-btn is-outlined" aria-label="Fewer hours" onClick={() => setDraft({ ...draft, hoursWanted: Math.max(0, draft.hoursWanted - 1) })}>
              <Minus size={22} />
            </button>
            <label className="stepper-value">
              <input
                className="num"
                inputMode="numeric"
                value={draft.hoursWanted}
                onChange={(e) => setDraft({ ...draft, hoursWanted: Math.min(80, Number(e.target.value.replace(/\D/g, '')) || 0) })}
                aria-label="Hours wanted each week"
              />
              <span>hours</span>
            </label>
            <button className="icon-btn is-outlined" aria-label="More hours" onClick={() => setDraft({ ...draft, hoursWanted: Math.min(80, draft.hoursWanted + 1) })}>
              <Plus size={22} />
            </button>
          </div>
          <p className="hint pad num section-hint">
            The days below leave room for up to {Math.round(weeklyHours)} hours a week.
          </p>
        </Section>

        <Section title="When you can work">
          <div className="list">
            {draft.week.map((d, i) => (
              <div className={`avail ${d.available ? '' : 'is-off'}`} key={i}>
                <label className="avail-day">
                  <span className="avail-name">{WEEKDAYS[i]}</span>
                  {!d.available && <span className="avail-off">Not available</span>}
                  <input type="checkbox" className="switch" checked={d.available} onChange={(e) => setDay(i, { available: e.target.checked })} />
                </label>
                {d.available && (
                  <div className="avail-times">
                    <input className="input num" type="time" value={d.from} onChange={(e) => setDay(i, { from: e.target.value })} aria-label={`${WEEKDAYS[i]} from`} />
                    <span aria-hidden="true">to</span>
                    <input className="input num" type="time" value={d.to} onChange={(e) => setDay(i, { to: e.target.value })} aria-label={`${WEEKDAYS[i]} to`} />
                  </div>
                )}
              </div>
            ))}
          </div>
          {error && (
            <div className="pad">
              <FieldError id="avail-err">{error}</FieldError>
            </div>
          )}
        </Section>

        <Section title="Time off">
          {timeOff.length === 0 ? (
            <p className="prose muted">Nothing requested yet. Ask at least two weeks ahead so the office can find cover.</p>
          ) : (
            <div className="list">
              {timeOff.map((t) => {
                const I = ICON[t.status]
                return (
                  <div className="row" key={t.id}>
                    <span className="row-body">
                      <span className="row-title num">
                        {fmtDate(t.start, { weekday: 'short', month: 'short', day: 'numeric' })}
                        {dayKey(t.start) !== dayKey(t.end) && ` – ${fmtDate(t.end, { weekday: 'short', month: 'short', day: 'numeric' })}`}
                      </span>
                      {t.reason && <span className="row-sub">{t.reason}</span>}
                      <span className={`status tone-${TONE[t.status]}`}>
                        <I size={16} weight="bold" aria-hidden="true" />
                        {LABEL[t.status]}
                      </span>
                    </span>
                    {t.status === 'pending' && (
                      <Button
                        variant="text"
                        size="sm"
                        onClick={async () => {
                          await cancelTimeOff(t.id)
                          toast('Time-off request cancelled')
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <div className="pad section-foot">
            <Button variant="secondary" onClick={() => setSheet(true)}>
              <Plus size={18} aria-hidden="true" /> Request time off
            </Button>
          </div>
        </Section>
      </main>
      {dirty && (
        <div className="dock">
          <div className="dock-row">
            <Button variant="secondary" onClick={() => saved && setDraft(structuredClone(saved))}>
              Discard
            </Button>
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true)
                setError(null)
                try {
                  await saveAvailability(draft)
                  toast('Availability saved')
                } catch (e) {
                  setError((e as ApiError).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Save availability
            </Button>
          </div>
        </div>
      )}
      <TimeOffSheet open={sheet} onClose={() => setSheet(false)} userId={user.id} />
    </>
  )
}

function TimeOffSheet({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: string }) {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const today = dayKey(new Date())

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Request time off"
      footer={
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await requestTimeOff({
                userId,
                start: start ? new Date(start + 'T00:00').toISOString() : '',
                end: (end || start) ? new Date((end || start) + 'T23:59').toISOString() : '',
                reason: reason.trim(),
              })
              toast('Time off requested')
              setStart('')
              setEnd('')
              setReason('')
              onClose()
            } catch (e) {
              setError((e as ApiError).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Send request
        </Button>
      }
    >
      <div className="two-col">
        <div className="field">
          <label className="label" htmlFor="to-start">
            First day off
          </label>
          <input id="to-start" className="input" type="date" min={today} value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={!!error} />
        </div>
        <div className="field">
          <label className="label" htmlFor="to-end">
            Last day off
          </label>
          <input id="to-end" className="input" type="date" min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={!!error} />
        </div>
      </div>
      <FieldError id="to-err">{error}</FieldError>
      <div className="field sheet-field">
        <label className="label" htmlFor="to-reason">
          Reason <span className="opt">(optional)</span>
        </label>
        <textarea id="to-reason" className="textarea" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Family trip to Dayton" />
      </div>
    </Sheet>
  )
}
