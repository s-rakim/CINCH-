/**
 * The agency's data in memory, kept in step with Postgres.
 *
 * Actions run one at a time. Each runs on a copy; only once Postgres has
 * saved the changes does the copy become the live state, so a failed write
 * never leaves the server and the database disagreeing.
 */
import { ApiError, isActionName, runAction } from '../src/lib/actions.ts'
import { createSeed, DEMO_PASSWORD } from '../src/lib/seed.ts'
import { diff, isEmpty, printsOf } from '../src/lib/sync.ts'
import type { Prints } from '../src/lib/sync.ts'
import type { Db, User } from '../src/lib/types.ts'
import { hashPassword } from './auth.ts'
import { config } from './config.ts'
import type { Store } from './db.ts'
import { eventsFor } from './events.ts'
import type { Outgoing } from './events.ts'

export interface Published {
  db: Db
  rev: number
  actorId: string | null
  events: Outgoing[]
  reset?: boolean
}

export class Agency {
  db!: Db
  prints!: Prints
  rev = 1
  hashes = new Map<string, string>()
  private queue: Promise<unknown> = Promise.resolve()
  private store: Store
  private onPublish: (p: Published) => void = () => {}

  constructor(store: Store) {
    this.store = store
  }

  subscribe(fn: (p: Published) => void) {
    this.onPublish = fn
  }

  async boot() {
    if (!(await this.store.hasData())) await this.seed()
    const { db, hashes } = await this.store.load()
    this.db = db
    this.hashes = hashes
    this.prints = printsOf(db)
  }

  /** First run: the sample agency in demo mode, or one office account for a real install. */
  private async seed() {
    if (config.demo) {
      console.log('Empty database: adding the sample agency.')
      const db = createSeed()
      db.agency.name = config.agencyName
      await this.store.replaceAll(db, (u) => hashPassword(u.password || DEMO_PASSWORD))
      return
    }
    if (!config.adminEmail || config.adminPassword.length < 10) {
      throw new Error('Empty database and SEED_DEMO is off. Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters) to create the first office account.')
    }
    console.log(`Empty database: creating the office account ${config.adminEmail}.`)
    const db = createSeed()
    const admin: User = {
      id: 'u_admin', email: config.adminEmail, password: config.adminPassword, firstName: 'Office', lastName: 'Admin',
      role: 'admin', phone: '', locationIds: ['l_main'],
    }
    const blank: Db = {
      ...db,
      agency: { name: config.agencyName, geofenceFt: 500 },
      users: [admin],
      locations: [{ id: 'l_main', name: 'Main office' }],
      clients: [],
      shifts: [],
      timeOff: [],
      availability: [],
      progress: {},
      settings: {},
    }
    await this.store.replaceAll(blank, (u) => hashPassword(u.password))
  }

  user(id: string | null | undefined) {
    return id ? (this.db.users.find((u) => u.id === id) ?? null) : null
  }

  userByEmail(email: string) {
    return this.db.users.find((u) => u.email === email) ?? null
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job, job)
    this.queue = next.catch(() => {})
    return next
  }

  perform(actorId: string, name: string, args: unknown) {
    return this.serial(async () => {
      const actor = this.user(actorId)
      if (!actor) throw new ApiError('You were signed out. Sign in again to keep going.', undefined, 401)
      if (!isActionName(name)) throw new ApiError('That isn’t something the app can do.', undefined, 404)
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new ApiError('Something in that request didn’t look right.')
      const draft = structuredClone(this.db)
      let result: unknown
      try {
        result = runAction(draft, name, args as never, { actor, now: new Date() })
      } catch (err) {
        if (err instanceof ApiError) throw err
        // A malformed request tripped over missing fields. Nothing was saved.
        throw new ApiError('Something in that request didn’t look right. Refresh and try again.')
      }
      const after = printsOf(draft)
      const changes = diff(this.prints, after)
      if (!isEmpty(changes)) await this.store.save(changes)
      const before = this.db
      this.db = draft
      this.prints = after
      this.rev++
      const events = isEmpty(changes) ? [] : eventsFor(name, args as Record<string, unknown>, before, draft, actor, result)
      this.onPublish({ db: this.db, rev: this.rev, actorId: actor.id, events })
      return { result: result ?? null, rev: this.rev }
    })
  }

  /** Demo servers only: put the sample agency back for everyone. */
  resetDemo() {
    return this.serial(async () => {
      if (!config.demo) throw new ApiError('Sample data can only be reset on a demo server.', undefined, 403)
      const db = createSeed()
      db.agency.name = config.agencyName
      // Keep everyone's password, so nobody is locked out by a reset.
      const known = new Map(this.hashes)
      const hashes = await this.store.replaceAll(db, async (u) => known.get(u.id) ?? (await hashPassword(u.password || DEMO_PASSWORD)))
      const loaded = await this.store.load()
      this.db = loaded.db
      this.hashes = hashes
      this.prints = printsOf(this.db)
      this.rev++
      this.onPublish({ db: this.db, rev: this.rev, actorId: null, events: [], reset: true })
    })
  }
}
