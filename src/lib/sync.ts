/**
 * Moving data between the server and phones in small pieces.
 *
 * A Db is a handful of collections. Each entry has a key (an id, or a user
 * id for per-person records). A change set lists the entries to put and
 * the keys to drop, per collection, so a phone only receives what moved.
 */
import type { Db } from './types'

export const LISTS = ['users', 'locations', 'clients', 'shifts', 'timeOff', 'availability', 'training'] as const
export const RECORDS = ['progress', 'settings'] as const
export type ListName = (typeof LISTS)[number]
export type RecordName = (typeof RECORDS)[number]
export type CollectionName = ListName | RecordName
export const COLLECTIONS: CollectionName[] = [...LISTS, ...RECORDS]

export interface Changes {
  agency?: Db['agency']
  put?: Partial<Record<CollectionName, [string, unknown][]>>
  del?: Partial<Record<CollectionName, string[]>>
}

const isRecord = (name: CollectionName): name is RecordName => (RECORDS as readonly string[]).includes(name)

export function keyOf(name: ListName, item: unknown): string {
  const x = item as { id?: string; userId?: string }
  return name === 'availability' ? x.userId! : x.id!
}

/** Every entry of one collection as [key, value] pairs. */
export function entries(db: Db, name: CollectionName): [string, unknown][] {
  if (isRecord(name)) return Object.entries(db[name] as Record<string, unknown>)
  return (db[name] as unknown[]).map((item) => [keyOf(name, item), item])
}

export function emptyDb(): Db {
  return {
    version: 1,
    agency: { name: '', geofenceFt: 500 },
    users: [],
    locations: [],
    clients: [],
    shifts: [],
    timeOff: [],
    availability: [],
    training: [],
    progress: {},
    settings: {},
  }
}

export function isEmpty(c: Changes) {
  return !c.agency && !Object.keys(c.put ?? {}).length && !Object.keys(c.del ?? {}).length
}

/**
 * A snapshot of entry fingerprints. Comparing two of these is how both the
 * server (what to save) and each live connection (what to send) find changes.
 */
export type Prints = Map<string, string>

export function printsOf(db: Db): Prints {
  const m: Prints = new Map()
  m.set('agency', JSON.stringify(db.agency))
  for (const name of COLLECTIONS) for (const [k, v] of entries(db, name)) m.set(`${name}\u0000${k}`, JSON.stringify(v))
  return m
}

/** Changes that turn the state behind `before` into `after`. */
export function diff(before: Prints, after: Prints): Changes {
  const out: Changes = {}
  for (const [id, json] of after) {
    if (before.get(id) === json) continue
    if (id === 'agency') {
      out.agency = JSON.parse(json)
      continue
    }
    const [name, key] = id.split('\u0000') as [CollectionName, string]
    ;((out.put ??= {})[name] ??= []).push([key, JSON.parse(json)])
  }
  for (const id of before.keys()) {
    if (after.has(id) || id === 'agency') continue
    const [name, key] = id.split('\u0000') as [CollectionName, string]
    ;((out.del ??= {})[name] ??= []).push(key)
  }
  return out
}

/** A new Db with the changes applied. Untouched collections keep their identity. */
export function applyChanges(db: Db, c: Changes): Db {
  const next: Db = { ...db }
  if (c.agency) next.agency = c.agency
  const touched = new Set<CollectionName>([...(Object.keys(c.put ?? {}) as CollectionName[]), ...(Object.keys(c.del ?? {}) as CollectionName[])])
  for (const name of touched) {
    const puts = c.put?.[name] ?? []
    const dels = new Set(c.del?.[name] ?? [])
    if (isRecord(name)) {
      const rec: Record<string, unknown> = { ...(db[name] as Record<string, unknown>) }
      for (const k of dels) delete rec[k]
      for (const [k, v] of puts) if (k !== '__proto__') rec[k] = v
      ;(next as unknown as Record<string, unknown>)[name] = rec
      continue
    }
    const byKey = new Map(puts)
    const list = (db[name] as unknown[]).filter((item) => !dels.has(keyOf(name, item)))
    const merged = list.map((item) => {
      const k = keyOf(name, item)
      if (!byKey.has(k)) return item
      const v = byKey.get(k)
      byKey.delete(k)
      return v
    })
    merged.push(...byKey.values())
    if (name === 'shifts') (merged as Db['shifts']).sort((a, b) => a.start.localeCompare(b.start))
    ;(next as unknown as Record<string, unknown>)[name] = merged
  }
  return next
}
