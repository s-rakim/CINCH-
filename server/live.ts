/**
 * Live updates over WebSocket.
 *
 * A phone opens /ws and sends its sign-in token as the first message. It gets
 * a full copy of what it may see, then, after every change anyone makes, only
 * the entries that changed for it. Each connection remembers what it was sent,
 * so a visit that leaves someone's view is removed from their phone too.
 */
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer, WebSocket } from 'ws'
import { diff, isEmpty, printsOf } from '../src/lib/sync.ts'
import type { Prints } from '../src/lib/sync.ts'
import type { User } from '../src/lib/types.ts'
import { tokenHash } from './auth.ts'
import type { Store } from './db.ts'
import { scopeFor } from './scope.ts'
import type { Agency, Published } from './state.ts'

interface Conn {
  ws: WebSocket
  userId: string
  token: string
  prints: Prints
  alive: boolean
}

export class Hub {
  private wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  private conns = new Set<Conn>()
  private agency: Agency
  private store: Store
  private beat: ReturnType<typeof setInterval>

  constructor(agency: Agency, store: Store) {
    this.agency = agency
    this.store = store
    agency.subscribe((p) => this.publish(p))
    // Drop sockets that stopped answering, so phones that lost signal reconnect cleanly.
    this.beat = setInterval(() => {
      for (const c of this.conns) {
        if (!c.alive) {
          c.ws.terminate()
          continue
        }
        c.alive = false
        c.ws.ping()
      }
    }, 25_000)
  }

  get size() {
    return this.conns.size
  }

  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.accept(ws))
  }

  private accept(ws: WebSocket) {
    let conn: Conn | null = null
    const timer = setTimeout(() => ws.close(4401, 'Sign in first'), 5000)
    ws.on('pong', () => {
      if (conn) conn.alive = true
    })
    ws.on('message', async (raw) => {
      let msg: { t?: string; token?: string }
      try {
        msg = JSON.parse(String(raw))
      } catch {
        return
      }
      if (msg.t === 'pong' && conn) {
        conn.alive = true
        return
      }
      if (msg.t !== 'auth' || conn) return
      const token = typeof msg.token === 'string' ? tokenHash(msg.token) : ''
      const userId = token ? await this.store.sessionUser(token) : null
      const user = this.agency.user(userId)
      clearTimeout(timer)
      if (!user) {
        ws.close(4401, 'Session ended')
        return
      }
      conn = { ws, userId: user.id, token, prints: new Map(), alive: true }
      this.conns.add(conn)
      this.hello(conn, user)
    })
    ws.on('close', () => {
      clearTimeout(timer)
      if (conn) this.conns.delete(conn)
    })
    ws.on('error', () => ws.terminate())
  }

  private hello(c: Conn, user: User) {
    const view = scopeFor(user, this.agency.db)
    c.prints = printsOf(view)
    send(c.ws, { t: 'hello', rev: this.agency.rev, db: view })
  }

  private publish(p: Published) {
    for (const c of this.conns) {
      const user = this.agency.user(c.userId)
      if (!user) {
        c.ws.close(4401, 'Account removed')
        continue
      }
      if (p.reset) {
        this.hello(c, user)
        continue
      }
      const after = printsOf(scopeFor(user, p.db))
      const changes = diff(c.prints, after)
      c.prints = after
      if (!isEmpty(changes) || c.userId === p.actorId) send(c.ws, { t: 'patch', rev: p.rev, changes })
    }
    for (const out of p.events) {
      for (const c of this.conns) if (out.to.has(c.userId)) send(c.ws, { t: 'event', event: out.event })
    }
  }

  /** Signing out on one phone closes that phone's socket. */
  endToken(hash: string) {
    for (const c of this.conns) if (c.token === hash) c.ws.close(4401, 'Signed out')
  }

  close() {
    clearInterval(this.beat)
    for (const c of this.conns) c.ws.close(1001, 'Server restarting')
    this.wss.close()
  }
}

function send(ws: WebSocket, msg: unknown) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
}
