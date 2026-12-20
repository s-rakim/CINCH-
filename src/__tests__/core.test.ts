import { beforeEach, describe, expect, it } from 'vitest'
import { distanceFt, fmtDistance } from '../lib/geo'
import { canClockIn, deriveStatus } from '../lib/shifts'
import { ApiError, assignShift, clockIn, clockOut, requestOpenShift, saveShift, setLatency, setTask, signIn } from '../lib/api'
import { getDb, resetDemo, getSessionUserId } from '../lib/store'
import type { Punch, Shift } from '../lib/types'

setLatency(0)

const at = (iso: string, distanceFt: number | null, reason = ''): Punch => ({ at: iso, lat: null, lng: null, distanceFt, reason })

function nextMayaShift(): Shift {
  const now = Date.now()
  return getDb().shifts.find((s) => s.caregiverId === 'u_maya' && s.status === 'scheduled' && new Date(s.start).getTime() > now)!
}

beforeEach(() => {
  localStorage.clear()
  resetDemo()
})

describe('geo', () => {
  it('measures short distances in feet', () => {
    const a = { lat: 40.0931, lng: -83.018 }
    const b = { lat: 40.0941, lng: -83.018 } // ~0.001° north
    expect(distanceFt(a, b)).toBeGreaterThan(350)
    expect(distanceFt(a, b)).toBeLessThan(380)
  })
  it('formats feet and miles', () => {
    expect(fmtDistance(123)).toBe('120 ft')
    expect(fmtDistance(5280 * 2.5)).toBe('2.5 mi')
  })
})

describe('shift status', () => {
  const base = { start: '2026-12-20T15:00:00.000Z', end: '2026-12-20T18:00:00.000Z', clockIn: null } as unknown as Shift
  it('flags a late clock-in, then a missed one', () => {
    const s = { ...base, status: 'scheduled' } as Shift
    expect(deriveStatus(s, Date.parse('2026-12-20T15:10:00Z'))).toBe('scheduled')
    expect(deriveStatus(s, Date.parse('2026-12-20T15:20:00Z'))).toBe('attention')
    expect(deriveStatus(s, Date.parse('2026-12-20T18:30:00Z'))).toBe('missed_clock_in')
  })
  it('flags a missed clock-out an hour after the end', () => {
    const s = { ...base, status: 'in_progress', clockIn: at('2026-12-20T15:00:00Z', 10) } as Shift
    expect(deriveStatus(s, Date.parse('2026-12-20T18:30:00Z'))).toBe('in_progress')
    expect(deriveStatus(s, Date.parse('2026-12-20T19:30:00Z'))).toBe('missed_clock_out')
  })
  it('opens clock-in two hours before the start', () => {
    const s = { ...base, status: 'scheduled' } as Shift
    expect(canClockIn(s, Date.parse('2026-12-20T12:30:00Z'))).toBe(false)
    expect(canClockIn(s, Date.parse('2026-12-20T13:30:00Z'))).toBe(true)
  })
})

describe('auth', () => {
  it('signs in with the demo password and rejects a wrong one', async () => {
    await expect(signIn('maya@wellbeing.test', 'nope', true)).rejects.toBeInstanceOf(ApiError)
    await signIn('MAYA@wellbeing.test ', 'demo1234', true)
    expect(getSessionUserId()).toBe('u_maya')
  })
})

describe('visit flow', () => {
  it('needs a reason to clock in outside the geofence', async () => {
    const s = nextMayaShift()
    await expect(clockIn(s.id, at(new Date().toISOString(), 4000))).rejects.toMatchObject({ field: 'reason' })
    await clockIn(s.id, at(new Date().toISOString(), 4000, 'GPS was off or not working'))
    expect(getDb().shifts.find((x) => x.id === s.id)!.status).toBe('in_progress')
  })

  it('blocks clock-out until every task is logged, then completes the visit', async () => {
    const s = nextMayaShift()
    await clockIn(s.id, at(new Date().toISOString(), 40))
    const input = { punch: at(new Date().toISOString(), 40), mileage: 2, comments: 'Fine', conditions: [], photo: null, signature: null }
    await expect(clockOut(s.id, input)).rejects.toMatchObject({ field: 'tasks' })
    const tasks = getDb().shifts.find((x) => x.id === s.id)!.tasks
    await expect(setTask(s.id, tasks[0].id, 'not_done', ' ')).rejects.toMatchObject({ field: 'note' })
    for (const t of tasks) await setTask(s.id, t.id, 'done', '')
    await clockOut(s.id, input)
    const done = getDb().shifts.find((x) => x.id === s.id)!
    expect(done.status).toBe('completed')
    expect(done.mileage).toBe(2)
  })
})

describe('scheduling', () => {
  it('creates a weekly series up to the end date', async () => {
    const ids = await saveShift({
      clientId: 'c_grace', caregiverId: null, start: '2027-03-01T14:00:00.000Z', end: '2027-03-01T16:00:00.000Z',
      requiresConfirmation: false, recurrence: 'weekly', repeatUntil: '2027-03-29', billMethod: 'Hourly', billRate: 30, payRate: 18, instructions: '',
    })
    expect(ids).toHaveLength(5)
    const made = getDb().shifts.filter((s) => ids.includes(s.id))
    expect(new Set(made.map((s) => s.seriesId)).size).toBe(1)
    expect(made.every((s) => s.status === 'open')).toBe(true)
  })

  it('refuses to double-book a caregiver', async () => {
    const s = nextMayaShift()
    await expect(
      saveShift({
        clientId: 'c_grace', caregiverId: 'u_maya', start: s.start, end: s.end,
        requiresConfirmation: false, recurrence: 'none', repeatUntil: null, billMethod: 'Hourly', billRate: 30, payRate: 18, instructions: '',
      }),
    ).rejects.toMatchObject({ field: 'caregiver' })
  })

  it('won’t let a caregiver request a shift that overlaps their own visit', async () => {
    const mine = nextMayaShift()
    const [id] = await saveShift({
      clientId: 'c_grace', caregiverId: null, start: mine.start, end: mine.end,
      requiresConfirmation: false, recurrence: 'none', repeatUntil: null, billMethod: 'Hourly', billRate: 30, payRate: 18, instructions: '',
    })
    await expect(requestOpenShift(id, 'u_maya')).rejects.toBeInstanceOf(ApiError)
  })

  it('lets a caregiver request an open shift and the office assign it', async () => {
    const open = getDb().shifts.find((s) => s.status === 'open' && new Date(s.start).getTime() > Date.now())!
    await requestOpenShift(open.id, 'u_priya')
    expect(getDb().shifts.find((s) => s.id === open.id)!.requests).toContain('u_priya')
    await assignShift(open.id, 'u_priya')
    const after = getDb().shifts.find((s) => s.id === open.id)!
    expect(after.caregiverId).toBe('u_priya')
    expect(after.status).toBe('scheduled')
  })
})
