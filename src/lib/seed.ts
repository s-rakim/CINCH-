import type { Client, Db, Shift, ShiftTask, TaskCategory, TrainingModule, User } from './types'

export const DEMO_PASSWORD = 'demo1234'

/** Small deterministic PRNG so the demo data is the same on every fresh install. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

const users: User[] = [
  { id: 'u_maya', email: 'maya@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Maya', lastName: 'Okafor', role: 'caregiver', phone: '(614) 555-0142', locationIds: ['l_north'] },
  { id: 'u_luis', email: 'luis@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Luis', lastName: 'Ferreira', role: 'caregiver', phone: '(614) 555-0177', locationIds: ['l_north', 'l_river'] },
  { id: 'u_priya', email: 'priya@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Priya', lastName: 'Raman', role: 'caregiver', phone: '(614) 555-0119', locationIds: ['l_river'] },
  { id: 'u_tomas', email: 'tomas@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Tomás', lastName: 'Lindgren-Abernathy', role: 'caregiver', phone: '(614) 555-0163', locationIds: ['l_river'] },
  { id: 'u_jordan', email: 'admin@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Jordan', lastName: 'Ellis', role: 'admin', phone: '(614) 555-0100', locationIds: ['l_north', 'l_river'] },
  { id: 'u_carol', email: 'carol@wellbeing.test', password: DEMO_PASSWORD, firstName: 'Carol', lastName: 'Pruitt', role: 'client', phone: '(614) 555-0188', locationIds: ['l_north'], clientId: 'c_eleanor', relation: 'Daughter' },
]

const T = (name: string, category: TaskCategory) => ({ name, category })

const clients: Client[] = [
  {
    id: 'c_eleanor', firstName: 'Eleanor', lastName: 'Pruitt', address: '418 Larkspur Lane', city: 'Worthington, OH', lat: 40.0931, lng: -83.0180,
    phone: '(614) 555-0181', locationId: 'l_north', birthDate: '1938-04-12',
    carePlan: {
      summary: 'Lives alone with a cat named Biscuit. Prefers a slow start to the morning and tea before breakfast. Hard of hearing on the left side, so speak from her right.',
      diagnoses: ['Congestive heart failure', 'Osteoarthritis, both knees'],
      allergies: ['Penicillin', 'Shellfish'],
      diet: 'Low sodium. No added salt at the table. Thickened liquids are not needed.',
      mobility: 'Walker at all times. Standby assist for the shower bench.',
      entry: 'Key in the lockbox by the side door, code 4471. Ring the bell before you enter.',
      emergencyContact: { name: 'Carol Pruitt-Haines', relation: 'Daughter', phone: '(614) 555-0122' },
      taskTemplates: [T('Shower with standby assist', 'Personal care'), T('Prepare breakfast', 'Meals'), T('Medication reminder, 9 AM', 'Medication'), T('Light housekeeping', 'Household'), T('Walk to mailbox', 'Mobility')],
    },
  },
  {
    id: 'c_walter', firstName: 'Walter', lastName: 'Huang', address: '2290 Bexley Park Rd', city: 'Columbus, OH', lat: 39.9651, lng: -82.9365,
    phone: '(614) 555-0156', locationId: 'l_north', birthDate: '1944-11-02',
    carePlan: {
      summary: 'Retired machinist, loves talking about baseball. Early-stage dementia: keep routines the same and use short sentences.',
      diagnoses: ['Alzheimer’s disease, early stage', 'Type 2 diabetes'],
      allergies: ['None known'],
      diet: 'Diabetic. Check the meal plan on the fridge. No juice unless blood sugar is low.',
      mobility: 'Independent indoors. Hand-hold assist outdoors.',
      entry: 'Wife Lin will let you in. Use the front door.',
      emergencyContact: { name: 'Lin Huang', relation: 'Wife', phone: '(614) 555-0157' },
      taskTemplates: [T('Blood sugar check before lunch', 'Medication'), T('Prepare lunch', 'Meals'), T('Memory activity or puzzle', 'Companionship'), T('Escort on short walk', 'Mobility'), T('Laundry', 'Household')],
    },
  },
  {
    id: 'c_rosa', firstName: 'Rosa', lastName: 'Delgado', address: '77 Mill Run Ct', city: 'Hilliard, OH', lat: 40.0334, lng: -83.1583,
    phone: '(614) 555-0133', locationId: 'l_river', birthDate: '1951-07-19',
    carePlan: {
      summary: 'Recovering from a hip replacement in October. Speaks Spanish and English. Enjoys cooking with you rather than being cooked for.',
      diagnoses: ['Right hip replacement, post-op', 'Hypertension'],
      allergies: ['Latex'],
      diet: 'Regular diet. Encourage fluids.',
      mobility: 'Walker. Follow hip precautions: no bending past 90°, no crossing legs.',
      entry: 'Garage keypad 1958, then the mudroom door.',
      emergencyContact: { name: 'Marco Delgado', relation: 'Son', phone: '(614) 555-0134' },
      taskTemplates: [T('Sponge bath', 'Personal care'), T('Home exercise program', 'Mobility'), T('Cook dinner together', 'Meals'), T('Evening medication reminder', 'Medication'), T('Tidy kitchen', 'Household')],
    },
  },
  {
    id: 'c_james', firstName: 'James', lastName: 'Okonkwo-Barrett', address: '1503 Henderson Rd, Apt 4B', city: 'Upper Arlington, OH', lat: 40.0512, lng: -83.0602,
    phone: '(614) 555-0190', locationId: 'l_north', birthDate: '1949-02-28',
    carePlan: {
      summary: 'Former choir director. Uses a wheelchair after a stroke. Can feed himself with adaptive utensils. Likes the radio on during care.',
      diagnoses: ['CVA with left-side weakness', 'Dysphagia, mild'],
      allergies: ['Sulfa drugs'],
      diet: 'Soft foods, cut small. Sit fully upright for meals and 30 minutes after.',
      mobility: 'Wheelchair. Two-person transfer with the Hoyer lift. Never transfer alone.',
      entry: 'Building buzzer 4B. Concierge has your name on the list.',
      emergencyContact: { name: 'Adaeze Barrett', relation: 'Niece', phone: '(614) 555-0191' },
      taskTemplates: [T('Morning hygiene and dressing', 'Personal care'), T('Breakfast setup', 'Meals'), T('Reposition every 2 hours', 'Mobility'), T('Medication reminder, 8 AM', 'Medication'), T('Read the paper together', 'Companionship')],
    },
  },
  {
    id: 'c_grace', firstName: 'Grace', lastName: 'Lindqvist', address: '960 Oxbow Trail', city: 'Dublin, OH', lat: 40.0992, lng: -83.1141,
    phone: '(614) 555-0128', locationId: 'l_river', birthDate: '1935-09-30',
    carePlan: {
      summary: 'Sharp and independent; mostly needs company and help with errands. Very particular about how towels are folded.',
      diagnoses: ['Macular degeneration'],
      allergies: ['None known'],
      diet: 'Regular. She keeps a list of groceries by the phone.',
      mobility: 'Cane. Independent.',
      entry: 'She answers the door herself. Knock loudly.',
      emergencyContact: { name: 'Erik Lindqvist', relation: 'Grandson', phone: '(614) 555-0129' },
      taskTemplates: [T('Grocery run', 'Household'), T('Read mail aloud', 'Companionship'), T('Prepare lunch', 'Meals'), T('Fold laundry', 'Household')],
    },
  },
  {
    id: 'c_harold', firstName: 'Harold', lastName: 'Fitch', address: '33 Cedar Bluff Dr', city: 'Westerville, OH', lat: 40.1262, lng: -82.9291,
    phone: '(614) 555-0145', locationId: 'l_north', birthDate: '1941-05-06',
    carePlan: {
      summary: 'Veteran, Korea era. Lives with his son who works nights, so keep noise down until noon.',
      diagnoses: ['COPD', 'Parkinson’s disease'],
      allergies: ['Codeine'],
      diet: 'Small frequent meals. High calorie shakes twice daily.',
      mobility: 'Walker. Freezing episodes: count steps out loud with him.',
      entry: 'Back door, key under the green planter.',
      emergencyContact: { name: 'Dale Fitch', relation: 'Son', phone: '(614) 555-0146' },
      taskTemplates: [T('Oxygen tubing check', 'Medication'), T('Assist with shave', 'Personal care'), T('Prepare shake', 'Meals'), T('Range-of-motion exercises', 'Mobility')],
    },
  },
]

const training: TrainingModule[] = [
  {
    id: 't_evv', title: 'Using Wellbeing on a visit', description: 'Clocking in and out, logging tasks, and what to do when GPS fails.', due: null,
    lessons: [
      { id: 't_evv_1', title: 'Before you leave home', minutes: 3, body: ['Open Shifts and check today’s visits. Tap a visit to see the address, entry instructions and task list.', 'Use Directions to open your maps app. Mileage between clients is logged at clock-out.'] },
      { id: 't_evv_2', title: 'Clocking in at the door', minutes: 4, body: ['Clock in when you arrive, not from the car down the street. The app checks that you are within the agency’s distance of the client’s address.', 'If GPS is off or you are farther away, you can still clock in. Pick a reason so the office knows why.'] },
      { id: 't_evv_3', title: 'Tasks, notes and clock-out', minutes: 5, body: ['Mark each task done or not done as you go. If something wasn’t done, say why in a sentence.', 'At clock-out, add mileage, comments and any change in condition. Ask the client to sign on your screen.'] },
    ],
  },
  {
    id: 't_infection', title: 'Infection control', description: 'Hand hygiene, gloves, and keeping clients safe during cold and flu season.', due: 'in-14',
    lessons: [
      { id: 't_inf_1', title: 'Hand hygiene', minutes: 4, body: ['Wash for at least 20 seconds with soap and running water, including between fingers and under nails.', 'Use sanitizer when hands are not visibly dirty. Wash with soap after helping with toileting.'] },
      { id: 't_inf_2', title: 'Gloves and PPE', minutes: 5, body: ['Gloves are single use. Change them between tasks, and wash hands after removing them.', 'Wear a mask if you or the client has cough or fever symptoms, and tell the office before your visit.'] },
    ],
  },
  {
    id: 't_falls', title: 'Safe transfers and fall prevention', description: 'Body mechanics, transfer belts and clearing the walking path.', due: 'in-30',
    lessons: [
      { id: 't_falls_1', title: 'Your back comes first', minutes: 4, body: ['Bend at the knees, keep the client close to your body, and pivot with your feet rather than twisting.', 'Never do a two-person transfer alone. Call the office if a second caregiver has not arrived.'] },
      { id: 't_falls_2', title: 'Clear the path', minutes: 3, body: ['Look for loose rugs, cords and poor lighting. Report hazards in your general comments.', 'Keep the walker within reach and brakes on for wheelchairs before every transfer.'] },
      { id: 't_falls_3', title: 'If a fall happens', minutes: 4, body: ['Do not lift the client. Check for injury, keep them warm and call 911 if they are hurt or cannot get up.', 'Call the office right after, and check “Fall or slip” under change in condition at clock-out.'] },
    ],
  },
  {
    id: 't_condition', title: 'Spotting a change in condition', description: 'Small changes that can signal a bigger problem.', due: null,
    lessons: [
      { id: 't_cond_1', title: 'What to watch for', minutes: 5, body: ['New confusion, sleepiness, less talking, pain, not eating or drinking, or trouble walking can all be early warning signs.', 'You know the client’s normal. If something feels off, it counts.'] },
      { id: 't_cond_2', title: 'How to report it', minutes: 3, body: ['Check the matching boxes at clock-out and add a sentence in comments.', 'For anything urgent, call the office during the visit rather than waiting for clock-out.'] },
    ],
  },
]

const ISO = (d: Date) => d.toISOString()

function at(base: Date, dayOffset: number, hour: number, minute = 0) {
  const d = new Date(base)
  d.setDate(d.getDate() + dayOffset)
  d.setHours(hour, minute, 0, 0)
  return d
}

let taskSeq = 0
function tasksFor(client: Client, state: 'todo' | 'done' = 'todo', rand?: () => number): ShiftTask[] {
  return client.carePlan.taskTemplates.map((t) => {
    const notDone = state === 'done' && rand && rand() < 0.08
    return {
      id: `tk_${++taskSeq}`,
      name: t.name,
      category: t.category,
      state: state === 'done' ? (notDone ? 'not_done' : 'done') : 'todo',
      note: notDone ? 'Client declined today.' : '',
    }
  })
}

let shiftSeq = 0
function makeShift(p: Partial<Omit<Shift, 'start' | 'end'>> & { clientId: string; start: Date; end: Date }, rand: () => number): Shift {
  const client = clients.find((c) => c.id === p.clientId)!
  const status = p.status ?? 'scheduled'
  const completed = status === 'completed'
  const startIso = ISO(p.start)
  const endIso = ISO(p.end)
  return {
    id: `s_${++shiftSeq}`,
    caregiverId: null,
    tasks: tasksFor(client, completed ? 'done' : 'todo', rand),
    clockIn: completed || status === 'in_progress'
      ? { at: new Date(p.start.getTime() + Math.round(rand() * 6 - 2) * 60000).toISOString(), lat: client.lat, lng: client.lng, distanceFt: Math.round(20 + rand() * 120), reason: '' }
      : null,
    clockOut: completed
      ? { at: new Date(p.end.getTime() + Math.round(rand() * 6 - 3) * 60000).toISOString(), lat: client.lat, lng: client.lng, distanceFt: Math.round(20 + rand() * 120), reason: '' }
      : null,
    mileage: completed ? Math.round(rand() * 140) / 10 : 0,
    comments: completed ? '' : '',
    conditions: [],
    photo: null,
    signature: null,
    requiresConfirmation: false,
    billMethod: 'Hourly',
    billRate: 32,
    payRate: 19.5,
    recurrence: 'none',
    seriesId: null,
    requests: [],
    instructions: '',
    ...p,
    status,
    start: startIso,
    end: endIso,
  } as Shift
}

export function createSeed(now = new Date()): Db {
  taskSeq = 0
  shiftSeq = 0
  const rand = rng(20261220)
  const shifts: Shift[] = []
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)

  // Maya's regular week: Eleanor mornings, Walter middays, Harold some afternoons.
  for (let d = -14; d <= 28; d++) {
    const day = at(today, d, 0)
    const dow = day.getDay()
    if (dow === 0) continue
    const past = d < 0
    if (dow !== 6) {
      shifts.push(makeShift({ clientId: 'c_eleanor', caregiverId: 'u_maya', start: at(today, d, 8), end: at(today, d, 11), status: past ? 'completed' : 'scheduled', recurrence: 'weekly' }, rand))
      shifts.push(makeShift({ clientId: 'c_walter', caregiverId: 'u_maya', start: at(today, d, 12), end: at(today, d, 15, 30), status: past ? 'completed' : 'scheduled', recurrence: 'weekly' }, rand))
    }
    if (dow === 2 || dow === 4 || dow === 6) {
      shifts.push(makeShift({ clientId: 'c_harold', caregiverId: 'u_maya', start: at(today, d, 16), end: at(today, d, 18), status: past ? 'completed' : 'scheduled' }, rand))
    }
    // Other caregivers, for the admin board.
    if (dow !== 6) {
      shifts.push(makeShift({ clientId: 'c_rosa', caregiverId: 'u_priya', start: at(today, d, 17), end: at(today, d, 20), status: past ? 'completed' : 'scheduled' }, rand))
      shifts.push(makeShift({ clientId: 'c_james', caregiverId: 'u_luis', start: at(today, d, 7), end: at(today, d, 11), status: past ? 'completed' : 'scheduled' }, rand))
    }
    if (dow === 1 || dow === 3 || dow === 5) {
      shifts.push(makeShift({ clientId: 'c_grace', caregiverId: 'u_tomas', start: at(today, d, 13), end: at(today, d, 16), status: past ? 'completed' : 'scheduled' }, rand))
    }
  }

  // Make today's demo interesting regardless of the hour: a visit starting shortly, one later.
  const nowH = now.getHours()
  const todays = shifts.filter((s) => s.caregiverId === 'u_maya' && new Date(s.start).toDateString() === now.toDateString())
  shifts.splice(0, shifts.length, ...shifts.filter((s) => !todays.includes(s)))
  const soon = new Date(now)
  soon.setMinutes(Math.ceil((now.getMinutes() + 10) / 15) * 15, 0, 0)
  const startSoon = soon
  shifts.push(makeShift({ clientId: 'c_eleanor', caregiverId: 'u_maya', start: startSoon, end: new Date(startSoon.getTime() + 3 * 3600000), status: 'scheduled', instructions: 'Carol asked us to check the smoke detector battery this week.' }, rand))
  const later = new Date(startSoon.getTime() + 4 * 3600000)
  shifts.push(makeShift({ clientId: 'c_walter', caregiverId: 'u_maya', start: later, end: new Date(later.getTime() + 2.5 * 3600000), status: 'pending_confirmation', requiresConfirmation: true }, rand))
  if (nowH >= 6) {
    const early = at(today, 0, Math.max(0, nowH - 5))
    shifts.push(makeShift({ clientId: 'c_grace', caregiverId: 'u_maya', start: early, end: new Date(early.getTime() + 2 * 3600000), status: 'completed', comments: 'Grace was in good spirits. Picked up groceries from her list.' }, rand))
  }

  // Yesterday: a visit where the caregiver forgot to clock out (shows "Missed clock-out").
  const y = at(today, -1, 18)
  shifts.push(makeShift({ clientId: 'c_rosa', caregiverId: 'u_maya', start: y, end: new Date(y.getTime() + 2 * 3600000), status: 'in_progress' }, rand))

  // Open shifts anyone can request.
  const openSlots: [string, number, number, number][] = [
    ['c_rosa', 1, 9, 3], ['c_grace', 2, 10, 2], ['c_james', 3, 14, 4], ['c_harold', 5, 9, 3], ['c_walter', 6, 18, 2], ['c_eleanor', 8, 13, 2],
  ]
  for (const [cid, d, h, len] of openSlots) {
    const st = at(today, d, h)
    shifts.push(makeShift({ clientId: cid, caregiverId: null, start: st, end: new Date(st.getTime() + len * 3600000), status: 'open' }, rand))
  }
  // A cancellation and a tentative shift so every status shows up somewhere.
  const c1 = at(today, 2, 19)
  shifts.push(makeShift({ clientId: 'c_harold', caregiverId: 'u_luis', start: c1, end: new Date(c1.getTime() + 2 * 3600000), status: 'cancelled_client', comments: 'Family visiting.' }, rand))
  const t1 = at(today, 4, 19)
  shifts.push(makeShift({ clientId: 'c_grace', caregiverId: 'u_tomas', start: t1, end: new Date(t1.getTime() + 2 * 3600000), status: 'tentative' }, rand))

  shifts.sort((a, b) => a.start.localeCompare(b.start))

  const resolveDue = (due: string | null) => {
    if (!due?.startsWith('in-')) return due
    const d = at(today, Number(due.slice(3)), 23, 59)
    return ISO(d)
  }

  return {
    version: 1,
    agency: { name: 'Harbor Lane Home Care', geofenceFt: 500, phone: '(614) 555-0100' },
    users: users.map((u) => ({ ...u })),
    locations: [
      { id: 'l_north', name: 'North office' },
      { id: 'l_river', name: 'Riverside office' },
    ],
    clients,
    shifts,
    timeOff: [
      { id: 'to_1', userId: 'u_maya', start: ISO(at(today, 18, 0)), end: ISO(at(today, 19, 23, 59)), reason: 'Daughter’s graduation', status: 'approved' },
    ],
    availability: users
      .filter((u) => u.role === 'caregiver')
      .map((u) => ({
        userId: u.id,
        hoursWanted: 32,
        week: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ available: d !== 0, from: '07:00', to: '19:00' })),
      })),
    training: training.map((m) => ({ ...m, due: resolveDue(m.due) })),
    progress: { u_maya: ['t_evv_1', 't_evv_2', 't_evv_3', 't_inf_1'] },
    settings: {},
  }
}
