import type { Db, User } from './types'

export const fullName = (u: Pick<User, 'firstName' | 'lastName'>) => `${u.firstName} ${u.lastName}`

/** "Maya O." for people outside the office, who only need a first name and initial. */
export const shortName = (u: Pick<User, 'firstName' | 'lastName'>) => `${u.firstName} ${u.lastName.charAt(0)}.`

/** What someone is to the agency, in a few words. */
export function roleLine(user: User, db: Db) {
  if (user.role === 'admin') return `Office admin at ${db.agency.name}`
  if (user.role === 'caregiver') return `Caregiver at ${db.agency.name}`
  const client = db.clients.find((c) => c.id === user.clientId)
  if (!client) return `Client of ${db.agency.name}`
  if (!user.relation) return `Client of ${db.agency.name}`
  return `${user.relation} of ${fullName(client)}`
}
