/**
 * Two people, two phones, one server.
 *
 *   docker compose up -d
 *   node scripts/live-e2e.mjs http://localhost:8080
 *
 * Signs in a caregiver and the office on the same sign-in screen, checks the
 * credentials decide where each lands, and that what one does shows up on
 * the other's screen without a reload. Run it against a freshly seeded server.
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

async function phone(label, email) {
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
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill('demo1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  return page
}

console.log(`Live check against ${BASE}`)
const [care, office] = await Promise.all([phone('caregiver', 'maya@wellbeing.test'), phone('office', 'admin@wellbeing.test')])

await step('one sign-in screen, and the credentials pick the role', async () => {
  await care.getByRole('button', { name: 'Skip' }).click()
  await office.getByRole('button', { name: 'Skip' }).click()
  await care.getByRole('link', { name: 'Training' }).waitFor()
  await office.getByRole('link', { name: 'Time off' }).waitFor()
})

await step('a wrong password is refused on the same screen', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await ctx.newPage()
  await p.goto(BASE + '/')
  await p.getByLabel('Email', { exact: true }).fill('maya@wellbeing.test')
  await p.getByLabel('Password', { exact: true }).fill('wrong-password')
  await p.getByRole('button', { name: 'Sign in' }).click()
  await p.getByText('That email and password don’t match').waitFor()
  await ctx.close()
})

await step('the office sees a clock-in live', async () => {
  await care.locator('.focus').getByRole('button', { name: 'Clock in' }).click()
  await care.locator('dialog[open]').getByRole('button', { name: 'Clock in now' }).click()
  await office.locator('.toast', { hasText: 'Maya Okafor clocked in with Eleanor Pruitt' }).waitFor({ timeout: 8000 })
  if (shots) await office.screenshot({ path: `${shots}/office-live.png` })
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
