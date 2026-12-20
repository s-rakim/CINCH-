/**
 * The app's "backend". Every call goes through here, takes a realistic
 * moment to answer, validates like a server would, and writes to the
 * local store. Swapping this file for real HTTP calls is the only change
 * needed to point the app at a live service.
 */
import { commit, getDb, setSession } from './store'
import type { BillMethod, Punch, Recurrence, Settings, Shift, StoredStatus, TaskState, TimeOff, Availability } from './types'
import { defaultSettings } from './store'

export class ApiError extends Error {
  field?: string
  constructor(message: string, field?: string) {
    super(message)
    this.field = field
  }
}

let latencyMs = 350
export function setLatency(ms: number) {
  latencyMs = ms
}

const wait = () => new Promise((r) => setTimeout(r, latencyMs * (0.6 + Math.random() * 0.8)))
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`

function findShift(id: string) {
  const s = getDb().shifts.find((x) => x.id === id)
  if (!s) throw new ApiError('This shift no longer exists. Pull to refresh your schedule.')
  return s
}

// ── auth ────────────────────────────────────────────────────────────────

export async function checkEmail(email: string) {
  await wait()
  const e = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ApiError('Enter an email like name@agency.com.', 'email')
  const user = getDb().users.find((u) => u.email === e)
  if (!user) throw new ApiError('No account uses that email. Check the spelling or ask your office to invite you.', 'email')
  return { firstName: user.firstName }
}

export async function signIn(email: string, password: string, remember: boolean) {
  await wait()
  const user = getDb().users.find((u) => u.email === email.trim().toLowerCase())
  if (!user || user.password !== password) throw new ApiError('That password doesn’t match. Try again or reset it.', 'password')
  setSession(user.id, remember)
  return user
}

export function signOut() {
  setSession(null)
}

export async function requestPasswordReset(email: string) {
  await wait()
  return { sentTo: email.trim().toLowerCase() }
}

// ── caregiver: visits ───────────────────────────────────────────────────

/** The caregiver's own visit that overlaps this one, if any. */
export function overlapFor(userId: string, s: Pick<Shift, 'id' | 'start' | 'end'>) {
  return getDb().shifts.find(
    (x) => x.id !== s.id && x.caregiverId === userId && !x.status.startsWith('cancelled') && x.start < s.end && x.end > s.start,
  )
}

export async function confirmShift(id: string) {
  await wait()
  commit((db) => {
    const s = db.shifts.find((x) => x.id === id)!
    s.status = 'scheduled'
    s.requiresConfirmation = false
  })
}

export async function declineShift(id: string, reason: string) {
  await wait()
  commit((db) => {
    const s = db.shifts.find((x) => x.id === id)!
    s.status = 'open'
    s.caregiverId = null
    s.comments = reason ? `Declined: ${reason}` : s.comments
  })
}

export async function clockIn(id: string, punch: Punch) {
  await wait()
  const s = findShift(id)
  if (s.clockIn) throw new ApiError('You’re already clocked in to this visit.')
  const geofence = getDb().agency.geofenceFt
  if ((punch.distanceFt === null || punch.distanceFt > geofence) && !punch.reason) {
    throw new ApiError('Pick a reason for clocking in away from the client’s address.', 'reason')
  }
  commit((db) => {
    const x = db.shifts.find((y) => y.id === id)!
    x.clockIn = punch
    x.status = 'in_progress'
  })
}

export async function setTask(shiftId: string, taskId: string, state: TaskState, note: string) {
  await wait()
  if (state === 'not_done' && !note.trim()) throw new ApiError('Say why the task wasn’t done.', 'note')
  commit((db) => {
    const t = db.shifts.find((y) => y.id === shiftId)!.tasks.find((k) => k.id === taskId)!
    t.state = state
    t.note = note.trim()
  })
}

export interface ClockOutInput {
  punch: Punch
  mileage: number
  comments: string
  conditions: string[]
  photo: string | null
  signature: string | null
}

export async function clockOut(id: string, input: ClockOutInput) {
  await wait()
  const s = findShift(id)
  if (!s.clockIn) throw new ApiError('Clock in before you clock out.')
  const open = s.tasks.filter((t) => t.state === 'todo')
  if (open.length) throw new ApiError(`Mark ${open.length === 1 ? '1 task' : `${open.length} tasks`} done or not done first.`, 'tasks')
  if (Number.isNaN(input.mileage) || input.mileage < 0 || input.mileage > 500) throw new ApiError('Enter miles between 0 and 500.', 'mileage')
  const geofence = getDb().agency.geofenceFt
  if ((input.punch.distanceFt === null || input.punch.distanceFt > geofence) && !input.punch.reason) {
    throw new ApiError('Pick a reason for clocking out away from the client’s address.', 'reason')
  }
  commit((db) => {
    const x = db.shifts.find((y) => y.id === id)!
    x.clockOut = input.punch
    x.mileage = Math.round(input.mileage * 10) / 10
    x.comments = input.comments.trim()
    x.conditions = input.conditions
    x.photo = input.photo
    x.signature = input.signature
    x.status = 'completed'
  })
}

export async function requestOpenShift(id: string, userId: string) {
  await wait()
  const s = findShift(id)
  if (s.status !== 'open') throw new ApiError('Someone else picked this shift up.')
  if (overlapFor(userId, s)) throw new ApiError('You already have a visit at this time.')
  commit((db) => {
    const x = db.shifts.find((y) => y.id === id)!
    if (!x.requests.includes(userId)) x.requests.push(userId)
  })
}

export async function withdrawRequest(id: string, userId: string) {
  await wait()
  commit((db) => {
    const x = db.shifts.find((y) => y.id === id)!
    x.requests = x.requests.filter((r) => r !== userId)
  })
}

// ── availability & time off ─────────────────────────────────────────────

export async function saveAvailability(a: Availability) {
  await wait()
  if (a.hoursWanted < 0 || a.hoursWanted > 80) throw new ApiError('Enter hours between 0 and 80.', 'hours')
  for (const d of a.week) if (d.available && d.from >= d.to) throw new ApiError('End time must be after start time.', 'week')
  commit((db) => {
    const i = db.availability.findIndex((x) => x.userId === a.userId)
    if (i >= 0) db.availability[i] = a
    else db.availability.push(a)
  })
}

export async function requestTimeOff(t: Omit<TimeOff, 'id' | 'status'>) {
  await wait()
  if (!t.start || !t.end) throw new ApiError('Pick a start and end date.', 'dates')
  if (t.end < t.start) throw new ApiError('The last day can’t be before the first day.', 'dates')
  commit((db) => {
    db.timeOff.push({ ...t, id: uid('to'), status: 'pending' })
  })
}

export async function cancelTimeOff(id: string) {
  await wait()
  commit((db) => {
    db.timeOff = db.timeOff.filter((t) => t.id !== id)
  })
}

export async function decideTimeOff(id: string, status: 'approved' | 'declined') {
  await wait()
  commit((db) => {
    const t = db.timeOff.find((x) => x.id === id)
    if (t) t.status = status
  })
}

// ── training ────────────────────────────────────────────────────────────

export async function completeLesson(userId: string, lessonId: string) {
  await wait()
  commit((db) => {
    const done = db.progress[userId] ?? []
    if (!done.includes(lessonId)) db.progress[userId] = [...done, lessonId]
  })
}

// ── settings ────────────────────────────────────────────────────────────

export function updateSettings(userId: string, patch: Partial<Settings>) {
  commit((db) => {
    db.settings[userId] = { ...defaultSettings, ...db.settings[userId], ...patch }
  })
}

// ── admin: scheduling ───────────────────────────────────────────────────

export interface ShiftDraft {
  id?: string
  clientId: string
  caregiverId: string | null
  start: string
  end: string
  requiresConfirmation: boolean
  recurrence: Recurrence
  repeatUntil: string | null
  billMethod: BillMethod
  billRate: number
  payRate: number
  instructions: string
}

export async function saveShift(d: ShiftDraft) {
  await wait()
  if (!d.clientId) throw new ApiError('Choose a client.', 'client')
  if (!d.start || !d.end) throw new ApiError('Set a start and end time.', 'time')
  if (d.end <= d.start) throw new ApiError('End time must be after start time.', 'time')
  if (d.billRate < 0 || d.payRate < 0) throw new ApiError('Rates can’t be negative.', 'rate')
  if (d.recurrence !== 'none' && !d.repeatUntil) throw new ApiError('Pick when the repeat ends.', 'recurrence')

  const db = getDb()
  const client = db.clients.find((c) => c.id === d.clientId)!
  const status: StoredStatus = !d.caregiverId ? 'open' : d.requiresConfirmation ? 'pending_confirmation' : 'scheduled'

  // Double-booking check for the caregiver.
  if (d.caregiverId) {
    const clash = db.shifts.find(
      (s) => s.id !== d.id && s.caregiverId === d.caregiverId && !s.status.startsWith('cancelled') && s.start < d.end && s.end > d.start,
    )
    if (clash) {
      const c = db.clients.find((x) => x.id === clash.clientId)!
      throw new ApiError(`This caregiver is already with ${c.firstName} ${c.lastName} at that time.`, 'caregiver')
    }
  }

  if (d.id) {
    commit((w) => {
      const s = w.shifts.find((x) => x.id === d.id)!
      const clientChanged = s.clientId !== d.clientId
      Object.assign(s, {
        clientId: d.clientId,
        caregiverId: d.caregiverId,
        start: d.start,
        end: d.end,
        requiresConfirmation: d.requiresConfirmation,
        billMethod: d.billMethod,
        billRate: d.billRate,
        payRate: d.payRate,
        instructions: d.instructions,
      })
      if (!s.clockIn) s.status = status
      if (clientChanged) s.tasks = client.carePlan.taskTemplates.map((t) => ({ id: uid('tk'), ...t, state: 'todo' as const, note: '' }))
    })
    return [d.id]
  }

  const step = d.recurrence === 'daily' ? 1 : d.recurrence === 'weekly' ? 7 : d.recurrence === 'biweekly' ? 14 : 0
  const until = d.repeatUntil ? new Date(d.repeatUntil + 'T23:59:59').getTime() : 0
  const seriesId = step ? uid('series') : null
  const created: Shift[] = []
  let start = new Date(d.start)
  let end = new Date(d.end)
  do {
    created.push({
      id: uid('s'),
      clientId: d.clientId,
      caregiverId: d.caregiverId,
      start: start.toISOString(),
      end: end.toISOString(),
      status,
      tasks: client.carePlan.taskTemplates.map((t) => ({ id: uid('tk'), ...t, state: 'todo' as const, note: '' })),
      clockIn: null,
      clockOut: null,
      mileage: 0,
      comments: '',
      conditions: [],
      photo: null,
      signature: null,
      requiresConfirmation: d.requiresConfirmation,
      billMethod: d.billMethod,
      billRate: d.billRate,
      payRate: d.payRate,
      recurrence: d.recurrence,
      seriesId,
      requests: [],
      instructions: d.instructions,
    })
    if (!step) break
    start = new Date(start)
    start.setDate(start.getDate() + step)
    end = new Date(end)
    end.setDate(end.getDate() + step)
  } while (start.getTime() <= until && created.length < 120)

  commit((w) => {
    w.shifts.push(...created)
    w.shifts.sort((a, b) => a.start.localeCompare(b.start))
  })
  return created.map((s) => s.id)
}

export async function setShiftStatus(id: string, status: StoredStatus) {
  await wait()
  commit((db) => {
    const s = db.shifts.find((x) => x.id === id)!
    s.status = status
    if (status === 'open') s.caregiverId = null
  })
}

export async function assignShift(id: string, caregiverId: string) {
  await wait()
  const s = findShift(id)
  const clash = getDb().shifts.find(
    (x) => x.id !== id && x.caregiverId === caregiverId && !x.status.startsWith('cancelled') && x.start < s.end && x.end > s.start,
  )
  if (clash) throw new ApiError('That caregiver already has a visit at this time.')
  commit((db) => {
    const x = db.shifts.find((y) => y.id === id)!
    x.caregiverId = caregiverId
    x.status = 'scheduled'
    x.requests = []
  })
}

/** Admin fix for a forgotten punch. */
export async function adjustPunch(id: string, which: 'clockIn' | 'clockOut', atIso: string) {
  await wait()
  commit((db) => {
    const s = db.shifts.find((x) => x.id === id)!
    s[which] = { at: atIso, lat: null, lng: null, distanceFt: null, reason: 'Adjusted by office' }
    if (which === 'clockOut' && s.clockIn) {
      s.status = 'completed'
      s.tasks.forEach((t) => {
        if (t.state === 'todo') {
          t.state = 'not_done'
          t.note = 'Not recorded'
        }
      })
    }
    if (which === 'clockIn' && !s.clockOut) s.status = 'in_progress'
  })
}
