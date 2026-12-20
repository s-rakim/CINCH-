/**
 * End-to-end check of the backend against a real Postgres.
 *
 *   DATABASE_URL=postgres://… node test/live.test.ts
 *
 * Wipes that database, starts the server, signs in a caregiver, the office
 * and a client's family member at once, and checks that each change reaches
 * the right people, and only them, as it happens.
 */
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import WebSocket from 'ws'
import type { Db, Shift } from '../../src/lib/types.ts'

const DATABASE_URL = process.env.DATABASE_URL ?? 'postgres://wellbeing:wellbeing@127.0.0.1:5432/wellbeing_test'
const PORT = 18000 + Math.floor(Math.random() * 1000)
const BASE = `http://127.0.0.1:${PORT}`
const serverDir = fileURLToPath(new URL('..', import.meta.url))

let server: ChildProcess | null = null

async function startServer() {
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'index.ts'], {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL, PORT: String(PORT), SEED_DEMO: 'true', TZ: 'America/New_York' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  server.stdout!.on('data', (d) => (log += d))
  server.stderr!.on('data', (d) => (log += d))
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`)
      if (r.ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error('Server did not start:\n' + log)
}

async function stopServer() {
  if (!server) return
  const p = new Promise((r) => server!.once('exit', r))
  server.kill('SIGTERM')
  await p
  server = null
}

async function post(path: string, body: unknown, token?: string) {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  return { status: r.status, body: (await r.json()) as Record<string, any> }
}

const act = (token: string, name: string, args: unknown) => post(`/api/actions/${name}`, { args }, token)

async function login(email: string) {
  const r = await post('/api/auth/login', { email, password: 'demo1234', remember: true })
  assert.equal(r.status, 200, JSON.stringify(r.body))
  return r.body as { token: string; db: Db; rev: number; user: { id: string } }
}

/** A live connection that records everything it hears. */
class Phone {
  ws: WebSocket
  hello!: { db: Db; rev: number }
  msgs: any[] = []
  closed: number | null = null
  private waiters: { test: (m: any) => boolean; done: (m: any) => void }[] = []

  constructor(token: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`)
    this.ws.on('open', () => this.ws.send(JSON.stringify({ t: 'auth', token })))
    this.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw))
      if (m.t === 'hello') this.hello = m
      this.msgs.push(m)
      for (const w of [...this.waiters]) if (w.test(m)) {
        this.waiters.splice(this.waiters.indexOf(w), 1)
        w.done(m)
      }
    })
    this.ws.on('close', (code) => (this.closed = code))
  }

  next(test: (m: any) => boolean, ms = 3000): Promise<any> {
    const seen = this.msgs.find(test)
    if (seen) return Promise.resolve(seen)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for a message')), ms)
      this.waiters.push({ test, done: (m) => (clearTimeout(timer), resolve(m)) })
    })
  }

  ready() {
    return this.next((m) => m.t === 'hello')
  }

  /** The newest version of a shift this phone was sent. */
  shift(id: string): Shift | undefined {
    let found: Shift | undefined = this.hello.db.shifts.find((s) => s.id === id)
    for (const m of this.msgs) {
      if (m.t !== 'patch') continue
      const put = m.changes.put?.shifts?.find(([k]: [string]) => k === id)
      if (put) found = put[1]
      if (m.changes.del?.shifts?.includes(id)) found = undefined
    }
    return found
  }

  reset() {
    this.msgs = this.msgs.filter((m) => m.t === 'hello')
  }
}

const punch = (distanceFt: number | null, reason = '') => ({ at: '2001-01-01T00:00:00.000Z', lat: 40.0931, lng: -83.018, distanceFt, reason })

describe('live backend', () => {
  let maya: Awaited<ReturnType<typeof login>>
  let office: Awaited<ReturnType<typeof login>>
  let carol: Awaited<ReturnType<typeof login>>
  let mayaPhone: Phone
  let officePhone: Phone
  let carolPhone: Phone
  let visit: Shift

  before(async () => {
    const db = new pg.Client({ connectionString: DATABASE_URL })
    await db.connect()
    await db.query(`drop schema public cascade; create schema public;`)
    await db.end()
    await startServer()
  })

  after(async () => {
    for (const p of [mayaPhone, officePhone, carolPhone]) p?.ws.close()
    await stopServer()
  })

  it('answers health checks and refuses a wrong password', async () => {
    const h = (await (await fetch(`${BASE}/api/health`)).json()) as { ok: boolean; demo: boolean }
    assert.equal(h.ok, true)
    assert.equal(h.demo, true)
    const bad = await post('/api/auth/login', { email: 'maya@wellbeing.test', password: 'nope' })
    assert.equal(bad.status, 401)
    assert.equal(bad.body.field, 'password')
    const none = await post('/api/actions/clockIn', { args: {} })
    assert.equal(none.status, 401)
  })

  it('gives each role only what it should see', async () => {
    ;[maya, office, carol] = await Promise.all([login('maya@wellbeing.test'), login('admin@wellbeing.test'), login('carol@wellbeing.test')])
    assert.ok(office.db.users.every((u) => u.password === ''), 'no passwords leave the server')
    assert.equal(office.db.clients.length, 6)
    assert.equal(carol.db.clients.length, 1)
    assert.equal(carol.db.clients[0].id, 'c_eleanor')
    assert.ok(carol.db.shifts.every((s) => s.clientId === 'c_eleanor' && s.payRate === 0 && s.billRate === 0))
    assert.deepEqual(carol.db.timeOff, [])
    assert.ok(maya.db.users.every((u) => u.role !== 'client'), 'caregivers never see family accounts')
    assert.ok(maya.db.timeOff.every((t) => t.userId === 'u_maya'))
    assert.ok(maya.db.shifts.every((s) => s.billRate === 0))
  })

  it('opens a live connection for each person', async () => {
    mayaPhone = new Phone(maya.token)
    officePhone = new Phone(office.token)
    carolPhone = new Phone(carol.token)
    await Promise.all([mayaPhone.ready(), officePhone.ready(), carolPhone.ready()])
    visit = mayaPhone.hello.db.shifts.find((s) => s.instructions.includes('smoke detector'))!
    assert.ok(visit, 'Maya has the visit with Eleanor coming up')
  })

  it('blocks actions outside a person’s role', async () => {
    assert.equal((await act(carol.token, 'clockIn', { id: visit.id, punch: punch(40) })).status, 403)
    const priyaShift = office.db.shifts.find((s) => s.caregiverId === 'u_priya')!
    assert.equal((await act(maya.token, 'clockIn', { id: priyaShift.id, punch: punch(40) })).status, 403)
    assert.equal((await act(maya.token, 'decideTimeOff', { id: 'to_1', status: 'approved' })).status, 403)
    assert.equal((await act(maya.token, 'nope', {})).status, 404)
    assert.equal((await act(maya.token, 'clockIn', { id: visit.id, punch: 'later' })).status, 400)
  })

  it('shows a clock-in to the office and the family as it happens, on server time', async () => {
    const before = Date.now()
    const r = await act(maya.token, 'clockIn', { id: visit.id, punch: punch(40) })
    assert.equal(r.status, 200, JSON.stringify(r.body))
    const [ev1, ev2] = await Promise.all([
      carolPhone.next((m) => m.t === 'event' && m.event.kind === 'clockIn'),
      officePhone.next((m) => m.t === 'event' && m.event.kind === 'clockIn'),
    ])
    assert.equal(ev1.event.shiftId, visit.id)
    assert.equal(ev2.event.actorId, 'u_maya')
    const seen = carolPhone.shift(visit.id)!
    assert.equal(seen.status, 'in_progress')
    assert.ok(Date.parse(seen.clockIn!.at) >= before - 1000, 'the punch uses the server clock, not the phone’s')
    assert.equal(officePhone.shift(visit.id)!.status, 'in_progress')
    assert.ok(!mayaPhone.msgs.some((m) => m.t === 'event'), 'nobody is told about their own action')
  })

  it('streams task progress to the family', async () => {
    const task = visit.tasks[0]
    await act(maya.token, 'setTask', { shiftId: visit.id, taskId: task.id, state: 'done', note: '' })
    await carolPhone.next((m) => m.t === 'patch' && m.changes.put?.shifts?.some(([k, s]: [string, Shift]) => k === visit.id && s.tasks[0].state === 'done'))
  })

  it('tells caregivers about a new open shift and the office about a request', async () => {
    const start = new Date(Date.now() + 5 * 86400000)
    start.setHours(9, 0, 0, 0)
    const end = new Date(start.getTime() + 2 * 3600000)
    const made = await act(office.token, 'saveShift', {
      draft: {
        clientId: 'c_eleanor', caregiverId: null, start: start.toISOString(), end: end.toISOString(), requiresConfirmation: false,
        recurrence: 'none', repeatUntil: null, billMethod: 'Hourly', billRate: 30, payRate: 19, instructions: '',
      },
    })
    assert.equal(made.status, 200, JSON.stringify(made.body))
    const id = made.body.result[0]
    const ev = await mayaPhone.next((m) => m.t === 'event' && m.event.kind === 'openShift')
    assert.equal(ev.event.shiftId, id)
    assert.equal(mayaPhone.shift(id)?.status, 'open')
    assert.equal(carolPhone.shift(id)?.billRate, 0, 'families never see rates')

    assert.equal((await act(maya.token, 'requestOpenShift', { id, userId: 'u_priya' })).status, 403, 'no asking on someone else’s behalf')
    assert.equal((await act(maya.token, 'requestOpenShift', { id, userId: 'u_maya' })).status, 200)
    await officePhone.next((m) => m.t === 'event' && m.event.kind === 'requestOpenShift')
    assert.deepEqual(officePhone.shift(id)!.requests, ['u_maya'])

    assert.equal((await act(office.token, 'assignShift', { id, caregiverId: 'u_maya' })).status, 200)
    await Promise.all([
      mayaPhone.next((m) => m.t === 'event' && m.event.kind === 'assigned'),
      carolPhone.next((m) => m.t === 'event' && m.event.kind === 'assigned'),
    ])
    assert.equal(carolPhone.shift(id)!.caregiverId, 'u_maya')
  })

  it('keeps everything after a restart', async () => {
    await stopServer()
    await startServer()
    const again = await login('carol@wellbeing.test')
    const s = again.db.shifts.find((x) => x.id === visit.id)!
    assert.equal(s.status, 'in_progress')
    assert.equal(s.tasks[0].state, 'done')
    const old = await fetch(`${BASE}/api/snapshot`, { headers: { Authorization: `Bearer ${maya.token}` } })
    assert.equal(old.status, 200, 'sessions survive a restart')
  })

  it('signs out and closes that phone’s connection', async () => {
    const fresh = await login('maya@wellbeing.test')
    const phone = new Phone(fresh.token)
    await phone.ready()
    await post('/api/auth/logout', {}, fresh.token)
    for (let i = 0; i < 30 && phone.closed === null; i++) await new Promise((r) => setTimeout(r, 50))
    assert.equal(phone.closed, 4401)
    const r = await fetch(`${BASE}/api/snapshot`, { headers: { Authorization: `Bearer ${fresh.token}` } })
    assert.equal(r.status, 401)
  })
})
