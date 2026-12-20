import { useRef, useSyncExternalStore } from 'react'
import { isRemote } from './config'
import { createSeed } from './seed'
import { applyChanges, emptyDb } from './sync'
import type { Changes } from './sync'
import type { Db, Settings } from './types'
import { defaultSettings } from './actions'

export { defaultSettings }

/** Demo mode keeps its own data. Server mode keeps a copy of what the server sent, for a fast, offline-friendly start. */
const KEY = isRemote ? 'wellbeing.mirror.v1' : 'wellbeing.db.v1'
const SESSION_KEY = 'wellbeing.session'

/** Storage can be missing or throw (private mode, sandboxed frames). Never let that stop the app. */
export const safe = {
  get(store: () => Storage, key: string) {
    try {
      return store().getItem(key)
    } catch {
      return null
    }
  },
  set(store: () => Storage, key: string, value: string | null) {
    try {
      if (value === null) store().removeItem(key)
      else store().setItem(key, value)
    } catch {
      /* ignore */
    }
  },
}
export const local = () => localStorage
export const session = () => sessionStorage

type Listener = () => void
const listeners = new Set<Listener>()
const notify = () => listeners.forEach((l) => l())

function load(): Db {
  try {
    const raw = safe.get(local, KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Db
      if (parsed.version === 1) return parsed
    }
  } catch {
    /* fall through */
  }
  if (isRemote) return emptyDb()
  const fresh = createSeed()
  persist(fresh)
  return fresh
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
function persist(db: Db) {
  // If storage is full (large photos) or blocked, keep working in memory.
  if (!isRemote) return safe.set(local, KEY, JSON.stringify(db))
  // The server copy changes often while live. Write it at most once a second.
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    if (sessionUserId) safe.set(local, KEY, JSON.stringify(state))
  }, 1000)
}

let state: Db = load()

export function getDb(): Db {
  return state
}

/** Demo mode: replace state immutably and notify subscribers. */
export function commit(mutate: (draft: Db) => void) {
  const next = structuredClone(state)
  mutate(next)
  state = next
  persist(state)
  notify()
}

/** Server mode: take a full copy from the server. */
export function replaceState(db: Db) {
  state = db
  persist(state)
  notify()
}

/** Server mode: apply the pieces that changed. */
export function patchState(c: Changes) {
  state = applyChanges(state, c)
  persist(state)
  notify()
}

export function clearState() {
  state = isRemote ? emptyDb() : state
  if (isRemote) safe.set(local, KEY, null)
  notify()
}

export function resetDemo() {
  state = createSeed()
  persist(state)
  notify()
}

function subscribe(l: Listener) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/**
 * Select from the store. The result is cached per (state, selector) pair so
 * selectors that build new arrays don't make React re-render forever.
 */
export function useDb<T>(select: (db: Db) => T): T {
  const cache = useRef<{ s: Db; f: (db: Db) => T; v: T } | null>(null)
  return useSyncExternalStore(subscribe, () => {
    const c = cache.current
    if (c && c.s === state && c.f === select) return c.v
    const v = select(state)
    cache.current = { s: state, f: select, v }
    return v
  })
}

// ── session ──────────────────────────────────────────────────────────────

let sessionUserId: string | null = safe.get(local, SESSION_KEY) ?? safe.get(session, SESSION_KEY)

export function getSessionUserId() {
  return sessionUserId
}

export function setSession(userId: string | null, remember = true) {
  sessionUserId = userId
  safe.set(local, SESSION_KEY, null)
  safe.set(session, SESSION_KEY, null)
  if (userId) safe.set(remember ? local : session, SESSION_KEY, userId)
  notify()
}

export function useSessionId() {
  return useSyncExternalStore(subscribe, () => sessionUserId)
}

export function useSession() {
  const id = useSessionId()
  return useDb((db) => db.users.find((u) => u.id === id) ?? null)
}

export function useSettings(): Settings {
  const id = useSessionId()
  return useDb((db) => (id && db.settings[id]) || defaultSettings)
}

// ── live clock (minute resolution) for derived statuses ─────────────────

let now = Date.now()
const clockListeners = new Set<Listener>()
setInterval(() => {
  now = Date.now()
  clockListeners.forEach((l) => l())
}, 30_000)

export function useNow() {
  return useSyncExternalStore(
    (l) => {
      clockListeners.add(l)
      return () => clockListeners.delete(l)
    },
    () => now,
  )
}
