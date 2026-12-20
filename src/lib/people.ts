import type { Db, User } from './types'

export const fullName = (u: Pick<User, 'firstName' | 'lastName'>) => `${u.firstName} ${u.lastName}`

/** What someone is to the agency, in a few words. */
export function roleLine(user: User, db: Db) {
  return `${user.role === 'admin' ? 'Office admin' : 'Caregiver'} at ${db.agency.name}`
}
