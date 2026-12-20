export type Role = 'caregiver' | 'admin' | 'client'

export interface User {
  id: string
  email: string
  password: string
  firstName: string
  lastName: string
  role: Role
  phone: string
  locationIds: string[]
  /** Client accounts only: whose care this person follows. */
  clientId?: string
  /** Client accounts only: how they're related, such as "Daughter". Empty when it's the client. */
  relation?: string
}

export interface Location {
  id: string
  name: string
}

export interface CarePlan {
  summary: string
  diagnoses: string[]
  allergies: string[]
  diet: string
  mobility: string
  entry: string
  emergencyContact: { name: string; relation: string; phone: string }
  taskTemplates: { name: string; category: TaskCategory }[]
}

export interface Client {
  id: string
  firstName: string
  lastName: string
  address: string
  city: string
  lat: number
  lng: number
  phone: string
  locationId: string
  birthDate: string
  carePlan: CarePlan
}

export type TaskCategory = 'Personal care' | 'Meals' | 'Medication' | 'Household' | 'Mobility' | 'Companionship'

export type TaskState = 'todo' | 'done' | 'not_done'

export interface ShiftTask {
  id: string
  name: string
  category: TaskCategory
  state: TaskState
  note: string
}

/** Stored statuses. "Missed" states are derived from the clock. */
export type StoredStatus =
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'open'
  | 'cancelled_client'
  | 'cancelled_caregiver'
  | 'tentative'
  | 'pending_confirmation'

export type ShiftStatus = StoredStatus | 'missed_clock_in' | 'missed_clock_out' | 'attention'

export interface Punch {
  at: string
  lat: number | null
  lng: number | null
  distanceFt: number | null
  reason: string
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'biweekly'
export type BillMethod = 'Hourly' | 'Per visit' | 'Live-in'

export interface Shift {
  id: string
  clientId: string
  caregiverId: string | null
  start: string
  end: string
  status: StoredStatus
  tasks: ShiftTask[]
  clockIn: Punch | null
  clockOut: Punch | null
  mileage: number
  comments: string
  conditions: string[]
  photo: string | null
  signature: string | null
  requiresConfirmation: boolean
  billMethod: BillMethod
  billRate: number
  payRate: number
  recurrence: Recurrence
  seriesId: string | null
  requests: string[]
  instructions: string
}

export interface TimeOff {
  id: string
  userId: string
  start: string
  end: string
  reason: string
  status: 'pending' | 'approved' | 'declined'
}

export interface DayAvailability {
  available: boolean
  from: string
  to: string
}

export interface Availability {
  userId: string
  hoursWanted: number
  week: DayAvailability[]
}

export interface Lesson {
  id: string
  title: string
  body: string[]
  minutes: number
}

export interface TrainingModule {
  id: string
  title: string
  description: string
  due: string | null
  lessons: Lesson[]
}

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  simulateGps: boolean
  seenTutorial: boolean
}

export interface Db {
  version: number
  agency: { name: string; geofenceFt: number; phone?: string }
  users: User[]
  locations: Location[]
  clients: Client[]
  shifts: Shift[]
  timeOff: TimeOff[]
  availability: Availability[]
  training: TrainingModule[]
  progress: Record<string, string[]>
  settings: Record<string, Settings>
}
