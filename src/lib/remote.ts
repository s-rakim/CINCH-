/**
 * The phone's side of the live connection.
 *
 * Changes go up as plain HTTPS requests. Everything comes back down one
 * WebSocket: a full copy when it connects, then only the entries that
 * changed, for every person who can see them. A request resolves once this
 * phone has the change it made, so screens never show stale data after a tap.
 */
import { useSyncExternalStore } from 'react'
import { ApiError } from './actions'
import type { ActionArgs, ActionName, ActionResult } from './actions'
import { SERVER } from './config'
import { clearState, getDb, local, patchState, replaceState, safe, session, setSession } from './store'
import type { Changes } from './sync'
import type { Db, User } from './types'

const TOKEN_KEY = 'wellbeing.token'

let token: string | null = safe.get(local, TOKEN_KEY) ?? safe.get(session, TOKEN_KEY)
let rev = 0

export const hasToken = () => token !== null

// ── connection status, for the "reconnecting" bar ───────────────────────

export type Link = 'idle' | 'connecting' | 'live' | 'offline'
let link: Link = 'idle'
const linkListeners = new Set<() => void>()
function setLink(next: Link) {
  if (link === next) return
  link = next
  linkListeners.forEach((l) => l())
}
export function useLink() {
  return useSyncExternalStore(
    (l) => {
      linkListeners.add(l)
      return () => linkListeners.delete(l)
    },
    () => link,
  )
}

// ── things that happened, for toasts ────────────────────────────────────

export interface LiveEvent {
  kind:
    | 'clockIn'
    | 'clockOut'
    | 'requestOpenShift'
    | 'confirmShift'
    | 'declineShift'
    | 'assigned'
    | 'shiftAdded'
    | 'openShift'
    | 'shiftChanged'
    | 'shiftCancelled'
    | 'timeOffRequested'
    | 'timeOffDecided'
  actorId: string
  shiftId?: string
  timeOffId?: string
}
const eventListeners = new Set<(e: LiveEvent) => void>()
export function onLiveEvent(fn: (e: LiveEvent) => void) {
  eventListeners.add(fn)
  return () => {
    eventListeners.delete(fn)
  }
}

// ── requests ────────────────────────────────────────────────────────────

const offline = () => new ApiError('Can’t reach the server. Check your signal and try again.', undefined, 0)

async function request<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let res: Response
  try {
    res = await fetch(SERVER + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw offline()
  }
  let data: { error?: string; field?: string } & Record<string, unknown> = {}
  try {
    data = await res.json()
  } catch {
    /* empty or not JSON */
  }
  if (res.status === 401 && token) {
    endSession()
    throw new ApiError('You were signed out. Sign in again to keep going.', undefined, 401)
  }
  if (!res.ok) throw new ApiError(data.error ?? 'The server couldn’t do that. Try again in a moment.', data.field, res.status)
  return data as T
}

export function health() {
  return request<{ ok: boolean; name: string; agency: string; demo: boolean }>('/api/health')
}

/** Wait until this phone has seen a server revision, falling back to a full fetch. */
const revWaiters = new Set<{ rev: number; done: () => void }>()
function settleWaiters() {
  for (const w of revWaiters) if (rev >= w.rev) w.done()
}
async function waitForRev(target: number) {
  if (rev >= target) return
  await new Promise<void>((resolve) => {
    const w = {
      rev: target,
      done: () => {
        clearTimeout(timer)
        revWaiters.delete(w)
        resolve()
      },
    }
    const timer = setTimeout(async () => {
      revWaiters.delete(w)
      try {
        await refresh()
      } catch {
        /* the socket will catch up */
      }
      resolve()
    }, 2500)
    revWaiters.add(w)
  })
}

export async function call<N extends ActionName>(name: N, args: ActionArgs<N>): Promise<ActionResult<N>> {
  const out = await request<{ result: ActionResult<N>; rev: number }>(`/api/actions/${name}`, { args })
  await waitForRev(out.rev)
  return out.result
}

/** Show a change right away and send it in the background (for settings). */
export function optimistic(c: Changes) {
  patchState(c)
}

async function refresh() {
  const out = await request<{ rev: number; db: Db }>('/api/snapshot')
  take(out.db, out.rev)
}

function take(db: Db, r: number) {
  replaceState(db)
  rev = r
  settleWaiters()
}

// ── auth ────────────────────────────────────────────────────────────────

export function checkEmail(email: string) {
  return request<{ firstName: string }>('/api/auth/check', { email })
}

export async function signIn(email: string, password: string, remember: boolean): Promise<User> {
  const out = await request<{ token: string; user: User; db: Db; rev: number }>('/api/auth/login', { email, password, remember })
  token = out.token
  safe.set(local, TOKEN_KEY, null)
  safe.set(session, TOKEN_KEY, null)
  safe.set(remember ? local : session, TOKEN_KEY, token)
  take(out.db, out.rev)
  setSession(out.user.id, remember)
  connect()
  return out.user
}

export function requestPasswordReset(email: string) {
  return request<{ sentTo: string }>('/api/auth/reset', { email })
}

export async function signOut() {
  const t = token
  endSession()
  if (t) {
    try {
      await fetch(SERVER + '/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } })
    } catch {
      /* already signed out on this phone */
    }
  }
}

function endSession() {
  token = null
  safe.set(local, TOKEN_KEY, null)
  safe.set(session, TOKEN_KEY, null)
  disconnect()
  setSession(null)
  clearState()
}

export async function resetServerDemo() {
  await request('/api/admin/reset-demo', {})
  await refresh()
}

// ── live socket ─────────────────────────────────────────────────────────

let ws: WebSocket | null = null
let retry = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null
let wanted = false

export function connect() {
  if (!SERVER || !token) return
  wanted = true
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return
  setLink(getDb().users.length ? 'offline' : 'connecting')
  const url = SERVER.replace(/^http/, 'ws') + '/ws'
  const sock = new WebSocket(url)
  ws = sock
  sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', token }))
  sock.onmessage = (m) => {
    let msg: { t: string; rev?: number; db?: Db; changes?: Changes; event?: LiveEvent }
    try {
      msg = JSON.parse(String(m.data))
    } catch {
      return
    }
    if (msg.t === 'hello') {
      retry = 0
      take(msg.db!, msg.rev!)
      setLink('live')
    } else if (msg.t === 'patch') {
      patchState(msg.changes!)
      rev = Math.max(rev, msg.rev!)
      settleWaiters()
    } else if (msg.t === 'event') {
      eventListeners.forEach((l) => l(msg.event!))
    } else if (msg.t === 'ping') {
      sock.send(JSON.stringify({ t: 'pong' }))
    }
  }
  sock.onclose = (e) => {
    if (ws === sock) ws = null
    if (e.code === 4401) {
      endSession()
      return
    }
    if (!wanted) return
    setLink('offline')
    const wait = [1000, 2000, 4000, 8000, 15000][Math.min(retry++, 4)]
    retryTimer = setTimeout(connect, wait)
  }
}

export function disconnect() {
  wanted = false
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
  ws?.close(1000)
  ws = null
  setLink('idle')
}

/** Reconnect as soon as the phone is back online or the app comes to the front. */
export function startLive() {
  if (!SERVER) return
  if (token) connect()
  const nudge = () => {
    if (!wanted || !token) return
    if (!ws) {
      if (retryTimer) clearTimeout(retryTimer)
      retry = 0
      connect()
    }
  }
  window.addEventListener('online', nudge)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') nudge()
  })
}
