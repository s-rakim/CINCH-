// End-to-end check of the main caregiver and office flows.
// Usage: npm run build && npm run e2e   (first time: npx playwright install chromium)
import { chromium } from 'playwright'
import { preview } from 'vite'

const PORT = 4179
const BASE = process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`
const server = process.env.BASE_URL ? null : await preview({ preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'silent' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failed = 0

async function step(name, fn) {
  try {
    await fn()
    console.log(`  ok  ${name}`)
  } catch (e) {
    failed++
    console.log(`  FAIL ${name}\n       ${String(e.message).split('\n')[0]}`)
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg)
}

try {
  const browser = await chromium.launch()
  // Half a mile from the first client, so the geofence asks for a reason.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 40.101, longitude: -83.018 }, permissions: ['geolocation'] })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  console.log('Caregiver')
  await step('signs in and sees the tutorial', async () => {
    await page.goto(BASE)
    await page.getByLabel('Email', { exact: true }).fill('maya@wellbeing.test')
    await page.getByLabel('Password', { exact: true }).fill('demo1234')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.getByRole('heading', { name: 'Schedule' }).waitFor()
  })
  await step('warns about the missed clock-out', async () => {
    expect(await page.getByText('You didn’t clock out of Rosa Delgado’s visit').isVisible(), 'banner missing')
  })
  await step('clocks in away from the address with a reason', async () => {
    await page.locator('.visit', { hasText: 'Eleanor' }).first().click()
    await page.getByRole('button', { name: 'Clock in', exact: true }).click()
    await page.getByLabel('Reason for clocking in here').selectOption({ index: 1 })
    await page.getByRole('button', { name: 'Clock in now' }).click()
    await page.locator('.stamp').first().waitFor()
  })
  await step('requires every task before clock-out', async () => {
    await page.getByRole('button', { name: 'Clock out' }).click()
    await page.getByRole('button', { name: 'Clock out' }).last().click()
    await page.getByText(/Mark 5 tasks done or not done/).waitFor()
  })
  await step('logs tasks, signs and clocks out', async () => {
    const rows = page.locator('.clockout button.row.task')
    for (let i = 0; i < (await rows.count()); i++) {
      await rows.nth(i).click()
      await page.getByRole('button', { name: 'Save task' }).click()
      await page.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {})
      await sleep(500)
    }
    await page.getByLabel('Mileage').fill('3.4')
    await page.getByText('No changes noted').click()
    const canvas = page.locator('.sigpad canvas')
    await canvas.scrollIntoViewIfNeeded()
    const box = await canvas.boundingBox()
    await page.mouse.move(box.x + 30, box.y + 90)
    await page.mouse.down()
    for (let i = 0; i < 25; i++) await page.mouse.move(box.x + 30 + i * 10, box.y + 90 - Math.sin(i / 3) * 25)
    await page.mouse.up()
    await page.getByLabel('Reason for clocking out here').selectOption({ index: 1 })
    await page.getByRole('button', { name: 'Clock out' }).last().click()
    await page.getByText('Visit notes').waitFor()
    expect(await page.getByAltText('Client signature').isVisible(), 'signature not saved')
  })
  await step('moves between tabs with the bottom bar', async () => {
    await page.goto(`${BASE}/#/shifts`)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Clients/ }).click()
    await page.getByRole('heading', { name: 'Clients' }).waitFor()
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /More/ }).click()
    await page.getByRole('link', { name: /Hours and time off/ }).waitFor()
  })
  await step('requests an open shift', async () => {
    await page.goto(`${BASE}/#/open-shifts`)
    await page.getByRole('button', { name: 'Request shift' }).first().click()
    await page.getByText('Requested', { exact: true }).first().waitFor()
  })
  await step('asks for time off', async () => {
    await page.goto(`${BASE}/#/availability`)
    await page.getByRole('button', { name: 'Request time off' }).click()
    const d = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10)
    await page.getByLabel('First day off').fill(d)
    await page.getByRole('button', { name: 'Send request' }).click()
    await page.getByText('Waiting for approval').waitFor()
  })

  console.log('Office')
  await step('signs in as the office admin', async () => {
    await page.goto(`${BASE}/#/profile`)
    await page.getByRole('button', { name: 'Sign out' }).last().click()
    await page.getByLabel('Email', { exact: true }).fill('admin@wellbeing.test')
    await page.getByLabel('Password', { exact: true }).fill('demo1234')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.getByRole('heading', { name: 'Schedule' }).waitFor()
    await page.getByRole('link', { name: 'Add shift' }).waitFor()
  })
  await step('assigns the requested open shift', async () => {
    await page.goto(`${BASE}/#/open-shifts`)
    await page.locator('.open-item[data-requests="1"]').getByRole('button', { name: 'Assign' }).click()
    await page.getByText(/Assigned to Maya/).waitFor()
  })
  await step('approves the time-off request', async () => {
    await page.goto(`${BASE}/#/time-off`)
    await page.getByRole('button', { name: 'Approve' }).click()
    await page.getByText(/Approved Maya’s time off/).waitFor()
  })
  await step('rejects a shift with no client, then posts an open shift', async () => {
    await page.goto(`${BASE}/#/manage/new`)
    await page.getByRole('button', { name: 'Post open shift' }).click()
    await page.getByText('Choose a client.').waitFor()
    await page.getByLabel('Client', { exact: true }).selectOption({ label: 'Lindqvist, Grace' })
    await page.getByRole('button', { name: 'Post open shift' }).click()
    await page.getByRole('heading', { name: 'Schedule' }).waitFor()
  })
  await step('no uncaught errors', async () => expect(errors.length === 0, errors.join(' | ')))
  await browser.close()
} finally {
  await server?.close()
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed')
process.exit(failed ? 1 : 0)
