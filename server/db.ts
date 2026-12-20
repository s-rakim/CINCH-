/**
 * Postgres storage.
 *
 * Each collection is its own table of JSON documents keyed by id, with the
 * fields people filter on (client, caregiver, start, status) pulled out into
 * indexed columns, so the office can query visits with plain SQL.
 */
import pg from 'pg'
import { COLLECTIONS, entries } from '../src/lib/sync.ts'
import type { Changes, CollectionName } from '../src/lib/sync.ts'
import type { Db, User } from '../src/lib/types.ts'

type Stored = Exclude<CollectionName, 'users'>

const TABLE: Record<Stored, string> = {
  locations: 'locations',
  clients: 'clients',
  shifts: 'shifts',
  timeOff: 'time_off',
  availability: 'availability',
  training: 'training',
  progress: 'training_progress',
  settings: 'user_settings',
}

const doc = (name: string, extra = '') => `
  create table if not exists ${name} (
    id text primary key,
    data jsonb not null,
    updated_at timestamptz not null default now()${extra}
  );`

const SCHEMA = `
  create table if not exists meta (
    key text primary key,
    value jsonb not null
  );
  create table if not exists users (
    id text primary key,
    email text not null unique,
    password_hash text not null,
    data jsonb not null,
    created_at timestamptz not null default now(),
    role text generated always as (data->>'role') stored
  );
  create table if not exists sessions (
    token_hash text primary key,
    user_id text not null references users(id) on delete cascade,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
  );
  create index if not exists sessions_user on sessions (user_id);
  ${doc('locations')}
  ${doc('clients', `,
    location_id text generated always as (data->>'locationId') stored`)}
  ${doc('shifts', `,
    client_id text generated always as (data->>'clientId') stored,
    caregiver_id text generated always as (data->>'caregiverId') stored,
    starts_at text generated always as (data->>'start') stored,
    status text generated always as (data->>'status') stored`)}
  create index if not exists shifts_caregiver on shifts (caregiver_id, starts_at);
  create index if not exists shifts_client on shifts (client_id, starts_at);
  create index if not exists shifts_status on shifts (status);
  ${doc('time_off', `,
    user_id text generated always as (data->>'userId') stored`)}
  ${doc('availability')}
  ${doc('training')}
  ${doc('training_progress')}
  ${doc('user_settings')}
`

export class Store {
  pool: pg.Pool

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 8 })
  }

  /** Postgres can take a few seconds to accept connections after the container starts. */
  async connect(tries = 30) {
    for (let i = 1; ; i++) {
      try {
        await this.pool.query('select 1')
        return
      } catch (err) {
        if (i >= tries) throw err
        console.log(`Waiting for Postgres (${i}/${tries})…`)
        await new Promise((r) => setTimeout(r, 1000))
      }
    }
  }

  async migrate() {
    await this.pool.query(SCHEMA)
  }

  async hasData() {
    const { rows } = await this.pool.query(`select exists (select 1 from users) as any`)
    return rows[0].any as boolean
  }

  /** Read everything into memory: the agency's working set is small. */
  async load(): Promise<{ db: Db; hashes: Map<string, string> }> {
    const db: Db = {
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
    const hashes = new Map<string, string>()
    const meta = await this.pool.query(`select value from meta where key = 'agency'`)
    if (meta.rows[0]) db.agency = meta.rows[0].value
    const users = await this.pool.query(`select id, email, password_hash, data from users order by created_at, id`)
    for (const r of users.rows) {
      db.users.push({ ...r.data, id: r.id, email: r.email, password: '' })
      hashes.set(r.id, r.password_hash)
    }
    for (const name of Object.keys(TABLE) as Stored[]) {
      const order = name === 'shifts' ? 'starts_at, id' : 'id'
      const { rows } = await this.pool.query(`select id, data from ${TABLE[name]} order by ${order}`)
      if (name === 'progress' || name === 'settings') {
        const rec: Record<string, unknown> = {}
        for (const r of rows) rec[r.id] = r.data
        ;(db as unknown as Record<string, unknown>)[name] = rec
      } else {
        ;(db as unknown as Record<string, unknown>)[name] = rows.map((r) => r.data)
      }
    }
    return { db, hashes }
  }

  /** Write a whole agency at once (first boot, or a demo reset). */
  async replaceAll(db: Db, hashFor: (u: User) => Promise<string>) {
    const hashes = new Map<string, string>()
    for (const u of db.users) hashes.set(u.id, await hashFor(u))
    const c = await this.pool.connect()
    try {
      await c.query('begin')
      await c.query(`truncate sessions, users, ${Object.values(TABLE).join(', ')} cascade`)
      await c.query(`insert into meta (key, value) values ('agency', $1) on conflict (key) do update set value = excluded.value`, [db.agency])
      for (const u of db.users) {
        const { password: _, ...data } = u
        await c.query(`insert into users (id, email, password_hash, data) values ($1, $2, $3, $4)`, [u.id, u.email, hashes.get(u.id), data])
      }
      for (const name of Object.keys(TABLE) as Stored[]) await upsert(c, TABLE[name], entries(db, name))
      await c.query('commit')
    } catch (err) {
      await c.query('rollback')
      throw err
    } finally {
      c.release()
    }
    return hashes
  }

  /** Save one action's changes in a single transaction. */
  async save(changes: Changes) {
    const c = await this.pool.connect()
    try {
      await c.query('begin')
      if (changes.agency) await c.query(`update meta set value = $1 where key = 'agency'`, [changes.agency])
      for (const name of COLLECTIONS) {
        if (name === 'users') continue
        const table = TABLE[name]
        const puts = changes.put?.[name]
        const dels = changes.del?.[name]
        if (puts?.length) await upsert(c, table, puts)
        if (dels?.length) await c.query(`delete from ${table} where id = any($1::text[])`, [dels])
      }
      await c.query('commit')
    } catch (err) {
      await c.query('rollback')
      throw err
    } finally {
      c.release()
    }
  }

  // ── sessions ──────────────────────────────────────────────────────────

  async createSession(hash: string, userId: string, days: number) {
    await this.pool.query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`, [hash, userId, days])
    await this.pool.query(`delete from sessions where expires_at < now()`)
  }

  async sessionUser(hash: string): Promise<string | null> {
    const { rows } = await this.pool.query(`select user_id from sessions where token_hash = $1 and expires_at > now()`, [hash])
    return rows[0]?.user_id ?? null
  }

  async endSession(hash: string) {
    await this.pool.query(`delete from sessions where token_hash = $1`, [hash])
  }

  async close() {
    await this.pool.end()
  }
}

async function upsert(c: pg.PoolClient, table: string, rows: [string, unknown][]) {
  if (!rows.length) return
  await c.query(
    `insert into ${table} (id, data)
     select * from unnest($1::text[], $2::jsonb[])
     on conflict (id) do update set data = excluded.data, updated_at = now()`,
    [rows.map(([k]) => k), rows.map(([, v]) => JSON.stringify(v))],
  )
}
