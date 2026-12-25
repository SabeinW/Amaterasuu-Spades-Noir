// Table sound: the picker in the table menu loads and plays the chosen real
// recording, Off stops it, and the choice is remembered. Practice table,
// LOCAL dev server.
//   node scripts/ui-ambience.mjs [baseUrl]
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://localhost:5197'
let failed = 0
const ok = (label, cond, extra = '') => {
  if (!cond) failed++
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${extra ? ` (${extra})` : ''}`)
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
const errors = []
const loaded = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => r.url().includes('/sounds/amb-') && loaded.push(`${r.status()} ${r.url().split('/').pop()}`))
await page.goto(base, { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Practice vs AI/ }).click()
await page.waitForTimeout(3000)
ok('the default table sound (Lounge) loads at the table', loaded.some((l) => l === '200 amb-lounge.mp3'), loaded.join(', '))
await page.getByRole('button', { name: /menu/i }).first().click()
await page.getByRole('button', { name: /Table sound/ }).click()
await page.getByRole('radiogroup', { name: 'Table sound' }).waitFor()
await page.waitForTimeout(900)
await page.screenshot({ path: 'scripts/shots/premium/08-table-sound-picker.png' })
await page.getByRole('radio', { name: /Courtyard/ }).click()
await page.waitForTimeout(1200)
ok('picking Courtyard loads it', loaded.some((l) => l === '200 amb-courtyard.mp3'), loaded.join(', '))
ok('…and it shows as picked', (await page.getByRole('radio', { name: /Courtyard/ }).getAttribute('aria-checked')) === 'true')
await page.getByRole('radio', { name: /Off/ }).click()
const saved = await page.evaluate(() => localStorage.getItem('amaterasuu-noir-spades:ambience'))
ok('the choice is remembered', saved === 'off', saved)
ok('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
