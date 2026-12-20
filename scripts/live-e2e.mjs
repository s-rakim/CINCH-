/**
 * Three people, three phones, one server.
 *
 *   docker compose up -d
 *   node scripts/live-e2e.mjs http://localhost:8080
 *
 * Signs in a caregiver, the office and a family member at once and checks
 * that what the caregiver does shows up on the other two screens without a
 * reload. Run it against a freshly seeded server.
 */
import { chromium } from 'playwright'

const BASE = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '')
const shots = process.argv[3]
let failed = 0

async function step(name, fn) {
  try {
    await fn()
    console.log(`  ok  ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL  ${name}\n        ${String(err.message).split('\n')[0]}`)
  }
}

const browser = await chromium.launch()
const errors = []

async function phone(label) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: shots ? 2 : 1,
    geolocation: { latitude: 40.0931, longitude: -83.018 },
    permissions: ['geolocation'],
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`${label}: ${m.text()}`))
  await page.goto(BASE + '/')
  await page.getByRole('button', { name: label, exact: true }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  return page
}

console.log(`Live check against ${BASE}`)
const [care, office, family] = await Promise.all([phone('Caregiver'), phone('Office admin'), phone('Family')])

await step('everyone signs in to the same server', async () => {
  await care.getByRole('button', { name: 'Skip' }).click()
  await office.getByRole('button', { name: 'Skip' }).click()
  await care.getByRole('heading', { name: 'Schedule' }).waitFor()
  await family.getByRole('heading', { name: 'Eleanor’s visits' }).waitFor()
  await family.getByText('comes next').waitFor()
})

await step('the family sees the caregiver arrive, live', async () => {
  await care.locator('.focus').getByRole('button', { name: 'Clock in' }).click()
  await care.locator('dialog[open]').getByRole('button', { name: 'Clock in now' }).click()
  await family.getByText('Maya is with Eleanor now').waitFor({ timeout: 8000 })
  await family.locator('.toast', { hasText: 'arrived for Eleanor’s visit' }).waitFor({ timeout: 8000 })
})

await step('the office hears about it too', async () => {
  await office.locator('.toast', { hasText: 'Maya Okafor clocked in with Eleanor Pruitt' }).waitFor({ timeout: 8000 })
})

await step('task progress streams to the family', async () => {
  await care.locator('.focus .visit').click()
  await care.locator('button.row.task').first().click()
  await care.getByRole('button', { name: 'Save task' }).click()
  await family.getByText('1 of 5 tasks done').waitFor({ timeout: 8000 })
  if (shots) await family.screenshot({ path: `${shots}/family-live.png` })
})

await step('the family can open the visit and see the arrival stamp', async () => {
  await family.locator('.now-card').click()
  await family.getByText('Arrived', { exact: true }).waitFor()
  await family.getByText('What got done').waitFor()
  if (shots) await family.screenshot({ path: `${shots}/family-visit.png` })
})

await step('the office posts an open shift and the caregiver gets it at once', async () => {
  await office.getByRole('link', { name: 'Add shift' }).click()
  await office.locator('#f-client').selectOption('c_eleanor')
  await office.getByRole('button', { name: 'Post open shift' }).click()
  await care.locator('.toast', { hasText: 'New open shift' }).waitFor({ timeout: 8000 })
})

await step('no errors on any screen', async () => {
  if (errors.length) throw new Error(errors.join(' | '))
})

await browser.close()
console.log(failed ? `\n${failed} failed` : '\nAll live checks passed')
process.exit(failed ? 1 : 0)
