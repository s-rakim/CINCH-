/**
 * HTTP routes, plus the built web app at / so a browser can use the same server.
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { ApiError } from '../src/lib/actions.ts'
import { DUMMY_HASH, newToken, tokenHash, verifyPassword } from './auth.ts'
import { config } from './config.ts'
import type { Store } from './db.ts'
import type { Hub } from './live.ts'
import { scopeFor } from './scope.ts'
import type { Agency } from './state.ts'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_BODY = 6 * 1024 * 1024

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
}

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
}

const CSP =
  "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

/** A small fixed-window limiter for the sign-in routes. */
class Limiter {
  private hits = new Map<string, { n: number; until: number }>()
  private max: number
  private windowMs: number
  constructor(max: number, windowMs: number) {
    this.max = max
    this.windowMs = windowMs
  }
  allow(key: string) {
    const now = Date.now()
    const h = this.hits.get(key)
    if (!h || h.until < now) {
      this.hits.set(key, { n: 1, until: now + this.windowMs })
      if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.until < now) this.hits.delete(k)
      return true
    }
    h.n++
    return h.n <= this.max
  }
}

export function createHandler(agency: Agency, store: Store, hub: Hub) {
  const loginLimit = new Limiter(10, 60_000)
  const checkLimit = new Limiter(30, 60_000)

  const ip = (req: IncomingMessage) =>
    (config.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '') || req.socket.remoteAddress || '?'

  function cors(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin
    if (!origin) return
    const allowed = config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)
    if (!allowed) return
    res.setHeader('Access-Control-Allow-Origin', config.corsOrigins.includes('*') ? '*' : origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Max-Age', '600')
  }

  function json(res: ServerResponse, status: number, body: unknown) {
    const data = JSON.stringify(body)
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY })
    res.end(data)
  }

  async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > MAX_BODY) throw new ApiError('That’s too large to send. Try a smaller photo.', undefined, 413)
      chunks.push(chunk as Buffer)
    }
    if (!size) return {}
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {
      /* fall through */
    }
    throw new ApiError('Something in that request didn’t look right.')
  }

  async function signedIn(req: IncomingMessage) {
    const header = String(req.headers.authorization ?? '')
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (!token) throw new ApiError('Sign in to keep going.', undefined, 401)
    const hash = tokenHash(token)
    const user = agency.user(await store.sessionUser(hash))
    if (!user) throw new ApiError('You were signed out. Sign in again to keep going.', undefined, 401)
    return { user, hash }
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const route = `${req.method} ${url.pathname}`

    if (route === 'GET /api/health') {
      return json(res, 200, { ok: true, name: 'Wellbeing Assistance and Care', agency: agency.db.agency.name, demo: config.demo, live: hub.size })
    }

    if (route === 'POST /api/auth/check') {
      if (!checkLimit.allow(ip(req))) throw new ApiError('Too many tries. Wait a minute and try again.', undefined, 429)
      const { email } = await body(req)
      const e = String(email ?? '').trim().toLowerCase()
      if (!EMAIL.test(e)) throw new ApiError('Enter an email like name@agency.com.', 'email')
      const user = agency.userByEmail(e)
      if (!user) throw new ApiError('No account uses that email. Check the spelling or ask your office to invite you.', 'email', 404)
      return json(res, 200, { firstName: user.firstName })
    }

    if (route === 'POST /api/auth/login') {
      if (!loginLimit.allow(ip(req))) throw new ApiError('Too many tries. Wait a minute and try again.', undefined, 429)
      const { email, password, remember } = await body(req)
      const user = agency.userByEmail(String(email ?? '').trim().toLowerCase())
      const ok = await verifyPassword(String(password ?? ''), (user && agency.hashes.get(user.id)) || DUMMY_HASH)
      if (!user || !ok) throw new ApiError('That password doesn’t match. Try again or reset it.', 'password', 401)
      const token = newToken()
      await store.createSession(tokenHash(token), user.id, remember === false ? 1 : config.sessionDays)
      return json(res, 200, { token, user: scopeFor(user, agency.db).users.find((u) => u.id === user.id), db: scopeFor(user, agency.db), rev: agency.rev })
    }

    if (route === 'POST /api/auth/reset') {
      if (!checkLimit.allow(ip(req))) throw new ApiError('Too many tries. Wait a minute and try again.', undefined, 429)
      const { email } = await body(req)
      const e = String(email ?? '').trim().toLowerCase()
      // No mail service is set up yet. Answer the same way for every address.
      console.log(`Password reset asked for ${e ? 'an address' : 'a blank address'}. Set up mail to send reset links.`)
      return json(res, 200, { sentTo: e })
    }

    if (route === 'POST /api/auth/logout') {
      const header = String(req.headers.authorization ?? '')
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
      if (token) {
        const hash = tokenHash(token)
        await store.endSession(hash)
        hub.endToken(hash)
      }
      return json(res, 200, { ok: true })
    }

    if (route === 'GET /api/snapshot') {
      const { user } = await signedIn(req)
      return json(res, 200, { rev: agency.rev, db: scopeFor(user, agency.db) })
    }

    if (req.method === 'POST' && url.pathname.startsWith('/api/actions/')) {
      const { user } = await signedIn(req)
      const name = url.pathname.slice('/api/actions/'.length)
      const { args } = await body(req)
      const out = await agency.perform(user.id, name, args)
      return json(res, 200, out)
    }

    if (route === 'POST /api/admin/reset-demo') {
      const { user } = await signedIn(req)
      if (user.role !== 'admin') throw new ApiError('Only the office can reset sample data.', undefined, 403)
      await agency.resetDemo()
      return json(res, 200, { ok: true, rev: agency.rev })
    }

    throw new ApiError('Not found.', undefined, 404)
  }

  async function staticFile(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Not allowed.' })
    let rel = decodeURIComponent(url.pathname)
    if (rel === '/' || rel === '') rel = '/index.html'
    const file = path.normalize(path.join(config.webDir, rel))
    if (!file.startsWith(config.webDir + path.sep)) return json(res, 404, { error: 'Not found.' })
    let info
    try {
      info = await stat(file)
      if (!info.isFile()) throw new Error('not a file')
    } catch {
      return json(res, 404, { error: 'Not found.' })
    }
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream'
    const hashed = rel.startsWith('/assets/')
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...SECURITY,
      ...(type.startsWith('text/html') ? { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY' } : {}),
    })
    if (req.method === 'HEAD') return res.end()
    createReadStream(file).pipe(res)
  }

  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://local')
    try {
      if (url.pathname.startsWith('/api/')) {
        cors(req, res)
        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          return res.end()
        }
        return await api(req, res, url)
      }
      return await staticFile(req, res, url)
    } catch (err) {
      if (err instanceof ApiError) return json(res, err.status || 400, { error: err.message, field: err.field })
      console.error(err)
      return json(res, 500, { error: 'The server hit a problem. Try again in a moment.' })
    }
  }
}
