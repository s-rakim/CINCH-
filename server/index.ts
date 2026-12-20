/**
 * Wellbeing Assistance and Care: live backend.
 *
 *   node index.ts
 *
 * Reads settings from the environment (see config.ts and .env.example).
 */
import { createServer } from 'node:http'
import { config } from './config.ts'
import { Store } from './db.ts'
import { createHandler } from './http.ts'
import { Hub } from './live.ts'
import { Agency } from './state.ts'

const store = new Store(config.databaseUrl)
await store.connect()
await store.migrate()

const agency = new Agency(store)
await agency.boot()

const hub = new Hub(agency, store)
const server = createServer(createHandler(agency, store, hub))
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url ?? '/', 'http://local').pathname === '/ws') hub.upgrade(req, socket, head)
  else socket.destroy()
})
server.requestTimeout = 30_000

server.listen(config.port, () => {
  console.log(`Wellbeing server on port ${config.port} for ${agency.db.agency.name}${config.demo ? ' (sample data)' : ''}`)
})

let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  console.log('Shutting down…')
  hub.close()
  server.close()
  await store.close()
  process.exit(0)
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
