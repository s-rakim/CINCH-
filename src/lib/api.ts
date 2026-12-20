/**
 * Every screen talks to data through here.
 *
 * Demo mode runs the shared actions against this phone's copy after a
 * realistic pause. Server mode sends the same action to the backend, which
 * runs the same code against Postgres and pushes the result to everyone
 * who can see it.
 */
import { ApiError, runAction, overlapIn } from './actions'
import type { ActionArgs, ActionName, ActionResult, ClockOutInput, ShiftDraft } from './actions'
import { SERVER } from './config'
import * as remote from './remote'
import { commit, getDb, resetDemo, setSession } from './store'
import type { Availability, Punch, Settings, Shift, StoredStatus, TaskState, TimeOff } from './types'

export { ApiError }
export type { ClockOutInput, ShiftDraft }

let latencyMs = 350
export function setLatency(ms: number) {
  latencyMs = ms
}

const wait = () => new Promise((r) => setTimeout(r, latencyMs * (0.6 + Math.random() * 0.8)))

async function run<N extends ActionName>(name: N, args: ActionArgs<N>): Promise<ActionResult<N>> {
  if (SERVER) return remote.call(name, args)
  await wait()
  let result!: ActionResult<N>
  commit((db) => {
    result = runAction(db, name, args, {})
  })
  return result
}

// ── auth ────────────────────────────────────────────────────────────────

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function checkEmail(email: string) {
  const e = email.trim().toLowerCase()
  if (!EMAIL.test(e)) throw new ApiError('Enter an email like name@agency.com.', 'email')
  if (SERVER) return remote.checkEmail(e)
  await wait()
  const user = getDb().users.find((u) => u.email === e)
  if (!user) throw new ApiError('No account uses that email. Check the spelling or ask your office to invite you.', 'email')
  return { firstName: user.firstName }
}

export async function signIn(email: string, password: string, remember: boolean) {
  if (SERVER) return remote.signIn(email.trim().toLowerCase(), password, remember)
  await wait()
  const user = getDb().users.find((u) => u.email === email.trim().toLowerCase())
  if (!user || user.password !== password) throw new ApiError('That password doesn’t match. Try again or reset it.', 'password')
  setSession(user.id, remember)
  return user
}

export function signOut() {
  if (SERVER) void remote.signOut()
  else setSession(null)
}

export async function requestPasswordReset(email: string) {
  if (SERVER) return remote.requestPasswordReset(email.trim().toLowerCase())
  await wait()
  return { sentTo: email.trim().toLowerCase() }
}

// ── caregiver: visits ───────────────────────────────────────────────────

/** The caregiver's own visit that overlaps this one, if any. */
export function overlapFor(userId: string, s: Pick<Shift, 'id' | 'start' | 'end'>) {
  return overlapIn(getDb(), userId, s)
}

export const confirmShift = (id: string) => run('confirmShift', { id })
export const declineShift = (id: string, reason: string) => run('declineShift', { id, reason })
export const clockIn = (id: string, punch: Punch) => run('clockIn', { id, punch })
export const setTask = (shiftId: string, taskId: string, state: TaskState, note: string) => run('setTask', { shiftId, taskId, state, note })
export const clockOut = (id: string, input: ClockOutInput) => run('clockOut', { id, input })
export const requestOpenShift = (id: string, userId: string) => run('requestOpenShift', { id, userId })
export const withdrawRequest = (id: string, userId: string) => run('withdrawRequest', { id, userId })

// ── availability and time off ───────────────────────────────────────────

export const saveAvailability = (availability: Availability) => run('saveAvailability', { availability })
export const requestTimeOff = (request: Omit<TimeOff, 'id' | 'status'>) => run('requestTimeOff', { request })
export const cancelTimeOff = (id: string) => run('cancelTimeOff', { id })
export const decideTimeOff = (id: string, status: 'approved' | 'declined') => run('decideTimeOff', { id, status })

// ── training ────────────────────────────────────────────────────────────

export const completeLesson = (userId: string, lessonId: string) => run('completeLesson', { userId, lessonId })

// ── settings ────────────────────────────────────────────────────────────

/** Settings apply at once. In server mode they save in the background. */
export function updateSettings(userId: string, patch: Partial<Settings>) {
  if (!SERVER) {
    commit((db) => {
      runAction(db, 'updateSettings', { userId, patch }, {})
    })
    return
  }
  const draft = structuredClone(getDb().settings[userId] ? { [userId]: getDb().settings[userId] } : {})
  const db = { ...getDb(), settings: draft }
  runAction(db, 'updateSettings', { userId, patch }, {})
  remote.optimistic({ put: { settings: [[userId, db.settings[userId]]] } })
  remote.call('updateSettings', { userId, patch }).catch(() => {
    /* the next sync puts the server's copy back */
  })
}

// ── office: scheduling ──────────────────────────────────────────────────

export const saveShift = (draft: ShiftDraft) => run('saveShift', { draft })
export const setShiftStatus = (id: string, status: StoredStatus) => run('setShiftStatus', { id, status })
export const assignShift = (id: string, caregiverId: string) => run('assignShift', { id, caregiverId })
/** Office fix for a forgotten punch. */
export const adjustPunch = (id: string, which: 'clockIn' | 'clockOut', atIso: string) => run('adjustPunch', { id, which, at: atIso })

// ── sample data ─────────────────────────────────────────────────────────

/** Put the sample data back: on this phone in demo mode, for everyone on a demo server. */
export async function resetSampleData() {
  if (SERVER) return remote.resetServerDemo()
  resetDemo()
}
