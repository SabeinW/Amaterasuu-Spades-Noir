// The "ghost card": when your turn timer runs out the server plays a card
// for you, and the hand on screen used to keep showing it. Plays an online
// table (you + 3 table bots) in a real browser against the LOCAL stack, bids,
// then sits out a play turn until the timer runs out, and checks the hand on
// screen matches what the server says you hold.
//   node scripts/ui-ghost-card.mjs [baseUrl]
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
const email = emailFor('ghost')
const { data, error } = await c.auth.signUp({ email, password: 'test-password-123' })
if (error) throw error
await c.from('profiles').insert({ id: data.user.id, email, username: usernameFor('ghost') })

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
  await page.screenshot({ path: 'scripts/shots/online/ghost-card-no-start.png' })
  console.log('table rows:', JSON.stringify((await admin.from('rooms').select('code, status').eq('host_id', data.user.id)).data), 'errors:', errors)
  process.exit(1)
}
const mySeat = roomRow.players.find((p) => p.id === data.user.id).seat
const pubNow = async () => (await admin.from('rooms').select('game_state').eq('id', roomRow.id).single()).data.game_state

// Bid when asked, then wait for a play turn and do nothing.
for (let i = 0; i < 120; i++) {
  const look = page.getByRole('button', { name: /Look at cards/ })
  if (await look.isVisible().catch(() => false)) await look.click()
  const bid = page.getByRole('button', { name: /^Bid / })
  if (await bid.isVisible().catch(() => false)) await bid.click()
  const pub = await pubNow()
  if (pub.phase === 'playing' && pub.turn === mySeat) break
  await page.waitForTimeout(500)
}
const atTurn = await pubNow()
ok('it\'s my turn to play', atTurn.phase === 'playing' && atTurn.turn === mySeat)
const heldBefore = atTurn.counts[mySeat]
console.log(`holding ${heldBefore}; waiting out the 30 s timer…`)
for (let i = 0; i < 60; i++) {
  const pub = await pubNow()
  if (pub.counts[mySeat] < heldBefore) break
  await page.waitForTimeout(1000)
}
const after = await pubNow()
ok('the server played a card for me when time ran out', after.counts[mySeat] === heldBefore - 1, `${heldBefore} → ${after.counts[mySeat]}`)
await page.waitForTimeout(4000)
const onScreen = await page.locator('[data-card]').count()
const server = (await pubNow()).counts[mySeat]
ok('the hand on screen matches the server (no ghost card)', onScreen === server, `screen ${onScreen}, server ${server}`)
await page.screenshot({ path: 'scripts/shots/online/ghost-card-after-timeout.png' })
ok('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
