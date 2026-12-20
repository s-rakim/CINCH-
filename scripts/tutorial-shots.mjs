// Captures the crops used on the "How Wellbeing works" tour from the real screens and demo data.
// Usage: npm run build && node scripts/tutorial-shots.mjs && npm run build
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const PORT = 4181
const BASE = `http://127.0.0.1:${PORT}`
const OUT = new URL('../public/tutorial/', import.meta.url)
const W = 390
const H = 380

const server = await preview({ preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'silent' })
await mkdir(OUT, { recursive: true })
const browser = await chromium.launch()

/** Screenshot a 390 x 380 window of the page starting at `top`, saved as WebP at 2x. */
async function crop(page, name, top) {
  await page.mouse.move(W - 1, 1)
  await page.waitForTimeout(150)
  const png = await page.screenshot({ clip: { x: 0, y: top, width: W, height: H } })
  const webp = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    c.getContext('2d').drawImage(img, 0, 0)
    return c.toDataURL('image/webp', 0.9).split(',')[1]
  }, png.toString('base64'))
  await writeFile(new URL(`${name}.webp`, OUT), Buffer.from(webp, 'base64'))
  console.log(`  ${name}.webp`)
}

// Fixed chrome would sit on top of the crop; the crop is about the content.
const HIDE = '.toast-region,.dock,.navbar{display:none!important} .page{padding-bottom:100vh!important} *{transition:none!important;animation:none!important}'

for (const theme of ['light', 'dark']) {
  // A few steps from Eleanor Pruitt's door, so the clock-in lands inside the geofence.
  const ctx = await browser.newContext({
    // Exactly the app bar plus one crop, so any part of a page can be scrolled to the top.
    viewport: { width: W, height: 64 + H },
    deviceScaleFactor: 2,
    colorScheme: theme,
    geolocation: { latitude: 40.0934, longitude: -83.018 },
    permissions: ['geolocation'],
  })
  const page = await ctx.newPage()
  await page.goto(BASE)
  await page.getByRole('button', { name: 'Caregiver' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.locator('.weekbar').waitFor()
  // The demo account starts with two alerts; the tour shows the schedule on an ordinary day.
  await page.addStyleTag({ content: HIDE + '.banners{display:none}' })
  await page.mouse.move(0, 0)

  // 1. The week strip and today's next visit, opened with its Clock in button.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.locator('.focus').waitFor()
  const completed = page.locator('.day').first().locator('.visit[data-status="completed"]')
  if (await completed.count()) await completed.evaluateAll((els) => els.forEach((el) => (el.style.display = 'none')))
  await crop(page, `week-${theme}`, 64)

  // 2. Clock in, then the time record with the stamp.
  await page.locator('.focus').getByRole('button', { name: 'Clock in' }).click()
  await page.locator('dialog[open]').getByRole('button', { name: 'Clock in now' }).click()
  await page.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {})
  await page.waitForTimeout(400)
  await page.locator('.focus .visit').click()
  await page.locator('.stamp').waitFor()
  await page.evaluate(() => {
    const h = [...document.querySelectorAll('.section-head')].find((x) => x.textContent?.includes('Time record'))
    window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 64 - 8)
  })
  await crop(page, `clock-${theme}`, 64)

  // 3. Log tasks: three done, one not done with a reason, one still to do.
  const tasks = page.locator('button.row.task')
  for (const [i, state, note] of [
    [0, 'Done', ''],
    [1, 'Done', 'Ate about half the oatmeal'],
    [2, 'Done', ''],
    [3, 'Not done', 'Ran short on time, told the office'],
  ]) {
    await tasks.nth(i).click()
    const sheet = page.locator('dialog[open]')
    await sheet.getByRole('button', { name: state, exact: true }).click()
    if (note) await sheet.locator('textarea').fill(note)
    await sheet.getByRole('button', { name: 'Save task' }).click()
    await sheet.waitFor({ state: 'detached' }).catch(() => {})
    await page.waitForTimeout(250)
  }
  await page.evaluate(() => {
    const h = [...document.querySelectorAll('.section-head')].find((x) => x.textContent?.startsWith('Tasks'))
    window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 64 - 8)
  })
  await crop(page, `tasks-${theme}`, 64)

  // 4. An open shift Maya can ask for.
  await page.goto(`${BASE}/#/open-shifts`)
  await page.addStyleTag({ content: HIDE })
  const day = page.locator('.day', { has: page.getByRole('button', { name: 'Request shift' }) }).first()
  await day.evaluate((el) => {
    // Start at the day heading when its first shift is the one to ask for, else at that shift.
    const item = [...el.querySelectorAll('.open-item')].find((x) => x.textContent?.includes('Request shift'))
    const anchor = item === el.querySelector('.open-item') ? el : item
    window.scrollTo(0, anchor.getBoundingClientRect().top + window.scrollY - 64)
  })
  await crop(page, `open-${theme}`, 64)

  await ctx.close()
}

await browser.close()
await server.close()
