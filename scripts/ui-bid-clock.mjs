// Bid clock: the bid panel shows how long you have, the first bid of a hand
// gets the deal time on top, and the server waits a 2 s grace past 0 before
// it bids for you. Local stack only.  node scripts/ui-bid-clock.mjs [baseUrl]
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import { KEY, URL as SB_URL, emailFor, storageKey, usernameFor, PROD } from './test-target.mjs'

if (PROD) throw new Error('Local stack only.')
const base = process.argv[2] ?? 'http://localhost:5197'
const service = execSync('npx -y supabase@latest status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?/m)[1]
const admin = createClient(SB_URL, service, { auth: { persistSession: false } })
let failed = 0
const ok = (label, cond, extra = '') => {
  if (!cond) failed++
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${extra ? ` (${extra})` : ''}`)
}

const c = createClient(SB_URL, KEY, { auth: { persistSession: false } })
const email = emailFor('bidclock')
const { data, error } = await c.auth.signUp({ email, password: 'test-password-123' })
if (error) throw error
await c.from('profiles').insert({ id: data.user.id, email, username: usernameFor('bidclock') })

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), [storageKey, JSON.stringify(data.session)])
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.getByRole('button', { name: /Play online/ }).click()
await page.getByRole('button', { name: /Create table/ }).click()
await page.waitForSelector('text=Table code', { timeout: 15000 })
const code = (await page.locator('p.font-display.text-6xl').innerText()).trim()
await page.getByRole('button', { name: /Start with/ }).click()
await page.waitForSelector('text=Us', { timeout: 20000 })
let roomRow = null
for (let i = 0; i < 30 && !roomRow; i++) {
  const { data: rows } = await admin.from('rooms').select('id, players, status').eq('host_id', data.user.id).order('created_at', { ascending: false }).limit(1)
  if (rows?.[0]?.status === 'playing') roomRow = rows[0]
  else await page.waitForTimeout(500)
}
if (!roomRow) {
  await page.screenshot({ path: 'scripts/shots/online/bid-clock-no-start.png' })
  console.log('table rows:', JSON.stringify((await admin.from('rooms').select('code, status').eq('host_id', data.user.id)).data), 'errors:', errors)
  process.exit(1)
}
const mySeat = roomRow.players.find((p) => p.id === data.user.id).seat
const pubNow = async () => (await admin.from('rooms').select('game_state').eq('id', roomRow.id).single()).data.game_state

const TIMERS = { bidMs: 50_000, dealMs: 7_000, graceMs: 2_000 }

// Wait for my bid turn without touching anything.
let pub
for (let i = 0; i < 120; i++) {
  pub = await pubNow()
  if (pub.phase === 'bidding' && pub.turn === mySeat) break
  await page.waitForTimeout(500)
}
ok('my bid turn came', pub.phase === 'bidding' && pub.turn === mySeat)
const first = pub.bids.every((b) => b === null)
const given = pub.deadline - pub.at
ok(first ? 'first bidder gets 50 s plus the deal' : 'bid turn gets 50 s', Math.abs(given - (TIMERS.bidMs + (first ? TIMERS.dealMs : 0))) < 50, `${given} ms`)
const look = page.getByRole('button', { name: /Look at cards/ })
if (await look.isVisible().catch(() => false)) await look.click()
const clock = page.getByRole('timer')
await clock.waitFor({ timeout: 12000 })
const label = await clock.getAttribute('aria-label')
const secs = Number(label.match(/\d+/)?.[0])
ok('bid panel shows the time left', secs > 30 && secs <= 57, label)
await page.screenshot({ path: 'scripts/shots/online/bid-clock.png' })

// Sit it out: just past 0 the bid must still be mine to make.
while (Date.now() < pub.deadline + 700) await page.waitForTimeout(250)
const atZero = await pubNow()
ok('clock at 0 shows "Bid now!"', (await clock.getAttribute('aria-label').catch(() => '')).includes('Time is up'))
await page.screenshot({ path: 'scripts/shots/online/bid-clock-zero.png' })
ok('no auto-bid during the grace seconds', atZero.bids[mySeat] === null)
let autoAt = 0
for (let i = 0; i < 40 && !autoAt; i++) {
  const p = await pubNow()
  if (p.bids[mySeat] !== null) autoAt = Date.now()
  else await page.waitForTimeout(250)
}
const late = autoAt - pub.deadline
ok('the server bids for me 2–5 s after the clock hits 0', autoAt && late >= TIMERS.graceMs && late < 5500, `${late} ms`)
ok('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
