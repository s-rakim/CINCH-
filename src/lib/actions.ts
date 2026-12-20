/**
 * Every change the app can make to its data, written once.
 *
 * The phone runs these against its own copy in demo mode, and the server
 * runs the very same functions against Postgres-backed state. Each action
 * checks its input against the current data, then edits the draft in place.
 * Throwing leaves the draft untouched by the caller, so a failed check never
 * half-applies.
 */
import type { Availability, BillMethod, Db, Punch, Recurrence, Settings, Shift, StoredStatus, TaskState, TimeOff, User } from './types'

export class ApiError extends Error {
  field?: string
  status: number
  constructor(message: string, field?: string, status = 400) {
    super(message)
    this.field = field
    this.status = status
  }
}

export interface Ctx {
  /** Who is asking. Left out in demo mode, where one phone plays every role. */
  actor?: User
  /** Server time. When set, punches use it instead of the phone's clock. */
  now?: Date
}

export const defaultSettings: Settings = { theme: 'system', simulateGps: false, seenTutorial: false }

export function uid(prefix: string) {
  const c = globalThis.crypto as Crypto | undefined
  const raw = c?.randomUUID ? c.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
  return `${prefix}_${raw.slice(0, 12)}`
}

const denied = () => new ApiError('You don’t have access to do that.', undefined, 403)

function need(ctx: Ctx, ...roles: User['role'][]) {
  if (ctx.actor && !roles.includes(ctx.actor.role)) throw denied()
}

/** Caregivers may only touch their own visits. The office may touch any. */
function ownVisit(ctx: Ctx, s: Shift) {
  if (!ctx.actor) return
  if (ctx.actor.role === 'admin') return
  if (ctx.actor.role === 'caregiver' && s.caregiverId === ctx.actor.id) return
  throw denied()
}

/** The user an action is about: yourself, unless the office acts for you. */
function self(db: Db, ctx: Ctx, userId: string) {
  if (ctx.actor && ctx.actor.role !== 'admin' && ctx.actor.id !== userId) throw denied()
  if (!db.users.some((u) => u.id === userId)) throw new ApiError('That person isn’t on file.', undefined, 404)
  return userId
}

const bad = () => new ApiError('Something in that request didn’t look right. Refresh and try again.')
const isStr = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function checkPunch(p: unknown): asserts p is Punch {
  const x = p as Punch
  if (!x || typeof x !== 'object' || !isStr(x.at, 40) || Number.isNaN(Date.parse(x.at))) throw bad()
  if (!(x.lat === null || isNum(x.lat)) || !(x.lng === null || isNum(x.lng))) throw bad()
  if (!(x.distanceFt === null || isNum(x.distanceFt)) || !isStr(x.reason, 200)) throw bad()
}

/** Photos and signatures arrive as data URLs. Keep them to a sane size. */
const isImage = (v: unknown) => v === null || (isStr(v, 3_000_000) && v.startsWith('data:image/'))

function shiftIn(db: Db, id: string) {
  const s = db.shifts.find((x) => x.id === id)
  if (!s) throw new ApiError('This shift no longer exists. Pull to refresh your schedule.', undefined, 404)
  return s
}

function stamp(ctx: Ctx, p: Punch): Punch {
  return ctx.now ? { ...p, at: ctx.now.toISOString() } : p
}

const live = (s: Shift) => !s.status.startsWith('cancelled')

export function overlapIn(db: Db, userId: string, s: Pick<Shift, 'id' | 'start' | 'end'>) {
  return db.shifts.find((x) => x.id !== s.id && x.caregiverId === userId && live(x) && x.start < s.end && x.end > s.start)
}

export interface ClockOutInput {
  punch: Punch
  mileage: number
  comments: string
  conditions: string[]
  photo: string | null
  signature: string | null
}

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

const freshTasks = (db: Db, clientId: string) =>
  db.clients.find((c) => c.id === clientId)!.carePlan.taskTemplates.map((t) => ({ id: uid('tk'), ...t, state: 'todo' as const, note: '' }))

export const actions = {
  // ── caregiver: visits ────────────────────────────────────────────────

  confirmShift(db: Db, a: { id: string }, ctx: Ctx) {
    const s = shiftIn(db, a.id)
    ownVisit(ctx, s)
    s.status = 'scheduled'
    s.requiresConfirmation = false
  },

  declineShift(db: Db, a: { id: string; reason: string }, ctx: Ctx) {
    const s = shiftIn(db, a.id)
    ownVisit(ctx, s)
    s.status = 'open'
    s.caregiverId = null
    s.comments = a.reason ? `Declined: ${a.reason}` : s.comments
  },

  clockIn(db: Db, a: { id: string; punch: Punch }, ctx: Ctx) {
    const s = shiftIn(db, a.id)
    ownVisit(ctx, s)
    checkPunch(a.punch)
    if (s.clockIn) throw new ApiError('You’re already clocked in to this visit.')
    if ((a.punch.distanceFt === null || a.punch.distanceFt > db.agency.geofenceFt) && !a.punch.reason) {
      throw new ApiError('Pick a reason for clocking in away from the client’s address.', 'reason')
    }
    s.clockIn = stamp(ctx, a.punch)
    s.status = 'in_progress'
  },

  setTask(db: Db, a: { shiftId: string; taskId: string; state: TaskState; note: string }, ctx: Ctx) {
    const s = shiftIn(db, a.shiftId)
    ownVisit(ctx, s)
    if (!['todo', 'done', 'not_done'].includes(a.state) || !isStr(a.note)) throw bad()
    if (a.state === 'not_done' && !a.note.trim()) throw new ApiError('Say why the task wasn’t done.', 'note')
    const t = s.tasks.find((k) => k.id === a.taskId)
    if (!t) throw new ApiError('That task was removed from the visit.', undefined, 404)
    t.state = a.state
    t.note = a.note.trim()
  },

  clockOut(db: Db, a: { id: string; input: ClockOutInput }, ctx: Ctx) {
    const s = shiftIn(db, a.id)
    ownVisit(ctx, s)
    const input = a.input
    if (!input || typeof input !== 'object') throw bad()
    checkPunch(input.punch)
    if (!isStr(input.comments, 5000) || !Array.isArray(input.conditions) || !input.conditions.every((c) => isStr(c, 200))) throw bad()
    if (!isImage(input.photo) || !isImage(input.signature)) throw bad()
    if (!s.clockIn) throw new ApiError('Clock in before you clock out.')
    if (s.clockOut) throw new ApiError('This visit is already clocked out.')
    const open = s.tasks.filter((t) => t.state === 'todo')
    if (open.length) throw new ApiError(`Mark ${open.length === 1 ? '1 task' : `${open.length} tasks`} done or not done first.`, 'tasks')
    if (typeof input.mileage !== 'number' || Number.isNaN(input.mileage) || input.mileage < 0 || input.mileage > 500) {
      throw new ApiError('Enter miles between 0 and 500.', 'mileage')
    }
    if ((input.punch.distanceFt === null || input.punch.distanceFt > db.agency.geofenceFt) && !input.punch.reason) {
      throw new ApiError('Pick a reason for clocking out away from the client’s address.', 'reason')
    }
    s.clockOut = stamp(ctx, input.punch)
    s.mileage = Math.round(input.mileage * 10) / 10
    s.comments = input.comments.trim()
    s.conditions = input.conditions
    s.photo = input.photo
    s.signature = input.signature
    s.status = 'completed'
  },

  requestOpenShift(db: Db, a: { id: string; userId: string }, ctx: Ctx) {
    need(ctx, 'caregiver', 'admin')
    const userId = self(db, ctx, a.userId)
    const s = shiftIn(db, a.id)
    if (s.status !== 'open') throw new ApiError('Someone else picked this shift up.', undefined, 409)
    if (overlapIn(db, userId, s)) throw new ApiError('You already have a visit at this time.', undefined, 409)
    if (!s.requests.includes(userId)) s.requests.push(userId)
  },

  withdrawRequest(db: Db, a: { id: string; userId: string }, ctx: Ctx) {
    need(ctx, 'caregiver', 'admin')
    const userId = self(db, ctx, a.userId)
    const s = shiftIn(db, a.id)
    s.requests = s.requests.filter((r) => r !== userId)
  },

  // ── availability and time off ────────────────────────────────────────

  saveAvailability(db: Db, a: { availability: Availability }, ctx: Ctx) {
    need(ctx, 'caregiver', 'admin')
    const av = a.availability
    if (!av || !isNum(av.hoursWanted) || !Array.isArray(av.week) || av.week.length !== 7) throw bad()
    if (!av.week.every((d) => typeof d.available === 'boolean' && isStr(d.from, 5) && isStr(d.to, 5))) throw bad()
    self(db, ctx, av.userId)
    if (av.hoursWanted < 0 || av.hoursWanted > 80) throw new ApiError('Enter hours between 0 and 80.', 'hours')
    for (const d of av.week) if (d.available && d.from >= d.to) throw new ApiError('End time must be after start time.', 'week')
    const clean: Availability = { userId: av.userId, hoursWanted: av.hoursWanted, week: av.week.map((d) => ({ available: d.available, from: d.from, to: d.to })) }
    const i = db.availability.findIndex((x) => x.userId === av.userId)
    if (i >= 0) db.availability[i] = clean
    else db.availability.push(clean)
  },

  requestTimeOff(db: Db, a: { request: Omit<TimeOff, 'id' | 'status'> }, ctx: Ctx) {
    need(ctx, 'caregiver', 'admin')
    const t = a.request
    if (!t || !isStr(t.start, 40) || !isStr(t.end, 40) || !isStr(t.reason, 500)) throw bad()
    self(db, ctx, t.userId)
    if (!t.start || !t.end) throw new ApiError('Pick a start and end date.', 'dates')
    if (t.end < t.start) throw new ApiError('The last day can’t be before the first day.', 'dates')
    const id = uid('to')
    db.timeOff.push({ userId: t.userId, start: t.start, end: t.end, reason: t.reason, id, status: 'pending' })
    return id
  },

  cancelTimeOff(db: Db, a: { id: string }, ctx: Ctx) {
    const t = db.timeOff.find((x) => x.id === a.id)
    if (!t) return
    self(db, ctx, t.userId)
    db.timeOff = db.timeOff.filter((x) => x.id !== a.id)
  },

  decideTimeOff(db: Db, a: { id: string; status: 'approved' | 'declined' }, ctx: Ctx) {
    need(ctx, 'admin')
    const t = db.timeOff.find((x) => x.id === a.id)
    if (t) t.status = a.status
  },

  // ── training and settings ────────────────────────────────────────────

  completeLesson(db: Db, a: { userId: string; lessonId: string }, ctx: Ctx) {
    const userId = self(db, ctx, a.userId)
    const done = db.progress[userId] ?? []
    if (!done.includes(a.lessonId)) db.progress[userId] = [...done, a.lessonId]
  },

  updateSettings(db: Db, a: { userId: string; patch: Partial<Settings> }, ctx: Ctx) {
    const userId = self(db, ctx, a.userId)
    const patch: Partial<Settings> = {}
    if (a.patch.theme === 'system' || a.patch.theme === 'light' || a.patch.theme === 'dark') patch.theme = a.patch.theme
    if (typeof a.patch.simulateGps === 'boolean') patch.simulateGps = a.patch.simulateGps
    if (typeof a.patch.seenTutorial === 'boolean') patch.seenTutorial = a.patch.seenTutorial
    db.settings[userId] = { ...defaultSettings, ...db.settings[userId], ...patch }
  },

  // ── office: scheduling ───────────────────────────────────────────────

  saveShift(db: Db, a: { draft: ShiftDraft }, ctx: Ctx) {
    need(ctx, 'admin')
    const d = a.draft
    if (!d.clientId) throw new ApiError('Choose a client.', 'client')
    if (!db.clients.some((c) => c.id === d.clientId)) throw new ApiError('That client is no longer on file.', 'client')
    if (!d.start || !d.end) throw new ApiError('Set a start and end time.', 'time')
    if (d.end <= d.start) throw new ApiError('End time must be after start time.', 'time')
    if (d.billRate < 0 || d.payRate < 0) throw new ApiError('Rates can’t be negative.', 'rate')
    if (d.recurrence !== 'none' && !d.repeatUntil) throw new ApiError('Pick when the repeat ends.', 'recurrence')
    if (d.caregiverId && !db.users.some((u) => u.id === d.caregiverId && u.role === 'caregiver')) {
      throw new ApiError('That caregiver is no longer on file.', 'caregiver')
    }

    const status: StoredStatus = !d.caregiverId ? 'open' : d.requiresConfirmation ? 'pending_confirmation' : 'scheduled'

    if (d.caregiverId) {
      const clash = overlapIn(db, d.caregiverId, { id: d.id ?? '', start: d.start, end: d.end })
      if (clash) {
        const c = db.clients.find((x) => x.id === clash.clientId)!
        throw new ApiError(`This caregiver is already with ${c.firstName} ${c.lastName} at that time.`, 'caregiver', 409)
      }
    }

    if (d.id) {
      const s = shiftIn(db, d.id)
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
      if (clientChanged) s.tasks = freshTasks(db, d.clientId)
      db.shifts.sort((x, y) => x.start.localeCompare(y.start))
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
        tasks: freshTasks(db, d.clientId),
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

    db.shifts.push(...created)
    db.shifts.sort((x, y) => x.start.localeCompare(y.start))
    return created.map((s) => s.id)
  },

  setShiftStatus(db: Db, a: { id: string; status: StoredStatus }, ctx: Ctx) {
    need(ctx, 'admin')
    const s = shiftIn(db, a.id)
    s.status = a.status
    if (a.status === 'open') s.caregiverId = null
  },

  assignShift(db: Db, a: { id: string; caregiverId: string }, ctx: Ctx) {
    need(ctx, 'admin')
    const s = shiftIn(db, a.id)
    if (overlapIn(db, a.caregiverId, s)) throw new ApiError('That caregiver already has a visit at this time.', undefined, 409)
    s.caregiverId = a.caregiverId
    s.status = 'scheduled'
    s.requests = []
  },

  /** Office fix for a forgotten punch. */
  adjustPunch(db: Db, a: { id: string; which: 'clockIn' | 'clockOut'; at: string }, ctx: Ctx) {
    need(ctx, 'admin')
    const s = shiftIn(db, a.id)
    s[a.which] = { at: a.at, lat: null, lng: null, distanceFt: null, reason: 'Adjusted by office' }
    if (a.which === 'clockOut' && s.clockIn) {
      s.status = 'completed'
      s.tasks.forEach((t) => {
        if (t.state === 'todo') {
          t.state = 'not_done'
          t.note = 'Not recorded'
        }
      })
    }
    if (a.which === 'clockIn' && !s.clockOut) s.status = 'in_progress'
  },
}

export type Actions = typeof actions
export type ActionName = keyof Actions
export type ActionArgs<N extends ActionName> = Parameters<Actions[N]>[1]
export type ActionResult<N extends ActionName> = ReturnType<Actions[N]>

export function isActionName(name: string): name is ActionName {
  return Object.prototype.hasOwnProperty.call(actions, name)
}

/** Run one action on a draft. Callers clone first and keep the draft only if this returns. */
export function runAction<N extends ActionName>(db: Db, name: N, args: ActionArgs<N>, ctx: Ctx): ActionResult<N> {
  const fn = actions[name] as (db: Db, a: ActionArgs<N>, ctx: Ctx) => ActionResult<N>
  return fn(db, args, ctx)
}
