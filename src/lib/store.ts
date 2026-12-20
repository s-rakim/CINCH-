import { useRef, useSyncExternalStore } from 'react'
import { createSeed } from './seed'
import type { Db, Settings } from './types'

const KEY = 'wellbeing.db.v1'
const SESSION_KEY = 'wellbeing.session'

/** Storage can be missing or throw (private mode, sandboxed frames). Never let that stop the app. */
const safe = {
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
const local = () => localStorage
const session = () => sessionStorage

type Listener = () => void
const listeners = new Set<Listener>()

function load(): Db {
  try {
    const raw = safe.get(local, KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Db
      if (parsed.version === 1) return parsed
    }
  } catch {
    /* fall through to a fresh seed */
  }
  const fresh = createSeed()
  persist(fresh)
  return fresh
}

function persist(db: Db) {
  // If storage is full (large photos) or blocked, keep working in memory.
  safe.set(local, KEY, JSON.stringify(db))
}

let state: Db = load()

export function getDb(): Db {
  return state
}

/** Replace state immutably and notify subscribers. */
export function commit(mutate: (draft: Db) => void) {
  const next = structuredClone(state)
  mutate(next)
  state = next
  persist(state)
  listeners.forEach((l) => l())
}

export function resetDemo() {
  state = createSeed()
  persist(state)
  listeners.forEach((l) => l())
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
  listeners.forEach((l) => l())
}

export function useSession() {
  const id = useSyncExternalStore(subscribe, () => sessionUserId)
  const user = useDb((db) => db.users.find((u) => u.id === id) ?? null)
  return user
}

export const defaultSettings: Settings = { theme: 'system', simulateGps: false, seenTutorial: false }

export function useSettings(): Settings {
  const id = useSyncExternalStore(subscribe, () => sessionUserId)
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
