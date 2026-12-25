// The December premium pass, in a real browser against the LOCAL stack:
// landing title on desktop, bigger desktop table + hand-by-hand panel, hand
// replay, the match story, keyboard play, and the partners/rivals card.
//   node scripts/ui-premium.mjs [baseUrl]
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import { KEY, URL as SB_URL, emailFor, storageKey, usernameFor, PROD } from './test-target.mjs'

if (PROD) throw new Error('Local stack only.')
const base = process.argv[2] ?? 'http://localhost:5197'
const out = 'scripts/shots/premium'
fs.mkdirSync(out, { recursive: true })
const service = execSync('npx -y supabase@latest status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?/m)[1]
const admin = createClient(SB_URL, service, { auth: { persistSession: false } })
let failed = 0
const ok = (label, cond, extra = '') => {
  if (!cond) failed++
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${extra ? ` (${extra})` : ''}`)
}

// A signed-in player with some history: games with a partner, and games
// against Malik & Jada.
const c = createClient(SB_URL, KEY, { auth: { persistSession: false } })
const mk = async (label) => {
  const email = emailFor(label)
  const { data, error } = await c.auth.signUp({ email, password: 'test-password-123' })
  if (error) throw error
  await admin.from('profiles').upsert({ id: data.user.id, email, username: usernameFor(label) })
  return data
}
const me = await mk('prem')
const wife = await mk('premwife')
const meId = me.user.id
await admin.from('match_history').insert([
  { user_id: meId, won: true, your_score: 518, opponent_score: 319, rounds: 9, partner_id: wife.user.id },
  { user_id: meId, won: true, your_score: 542, opponent_score: 384, rounds: 14, partner_id: wife.user.id },
  { user_id: meId, won: false, your_score: 249, opponent_score: 528, rounds: 9, partner_id: wife.user.id },
])
const { data: bots } = await admin.from('bot_accounts').select('id, persona')
const people = [{ id: meId, name: 'prem', side: 'opponent' }, { id: wife.user.id, name: 'wife', side: 'opponent' }]
await admin.from('bot_games').insert(
  ['malik', 'jada'].flatMap((p) => [
    { bot_id: bots.find((b) => b.persona === p).id, won: false, us: 384, them: 542, rounds: 14, people },
    { bot_id: bots.find((b) => b.persona === p).id, won: true, us: 510, them: 470, rounds: 12, people },
    { bot_id: bots.find((b) => b.persona === p).id, won: false, us: 300, them: 505, rounds: 10, people },
  ])
)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true })
const errors = []
async function open(viewport, mobile, settings) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile })
  await ctx.addInitScript(([key, value, prefs]) => {
    localStorage.setItem(key, value)
    localStorage.setItem('amaterasuu-noir-spades:preferences', JSON.stringify({ gameSettings: prefs }))
  }, [storageKey, JSON.stringify(me.session), settings])
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.waitForTimeout(1500)
  return page
}

async function playUntil(page, done, limit = 400) {
  for (let i = 0; i < limit; i++) {
    if (await done()) return true
    const look = page.getByRole('button', { name: /Look at cards/ })
    if (await look.isVisible().catch(() => false)) {
      await look.click()
      continue
    }
    const bid = page.getByRole('button', { name: /^Bid \d/ })
    if (await bid.isVisible().catch(() => false)) {
      await bid.click().catch(() => {})
      await page.waitForTimeout(500)
      continue
    }
    // keyboard play: focus a playable card and press Enter
    const card = page.locator('[data-card][aria-label$=", playable"]').first()
    if (await card.isVisible().catch(() => false)) {
      await card.focus().catch(() => {})
      await page.keyboard.press('Enter')
      await page.waitForTimeout(450)
      continue
    }
    await page.waitForTimeout(300)
  }
  return false
}

// 1. Desktop landing title
const desk = await open({ width: 1600, height: 900 }, false, { jokers: true, winScore: 500 })
await desk.screenshot({ path: `${out}/01-desktop-landing.png` })

// 2. Desktop table: bigger cards and, after a hand, the hand-by-hand panel
await desk.getByRole('button', { name: /Practice vs AI/ }).click()
await desk.waitForTimeout(7500) // shuffle, cut and deal take about 6.6 s
const cardBox = await desk.locator('[data-card]').first().boundingBox()
ok('desktop hand cards are bigger than before (108px)', (cardBox?.width ?? 0) > 112, `${Math.round(cardBox?.width ?? 0)}px`)
const keyed = await playUntil(desk, () => desk.getByRole('button', { name: /Deal next round/ }).isVisible().catch(() => false))
ok('a whole hand plays with the keyboard alone', keyed)
await desk.waitForTimeout(800)
await desk.screenshot({ path: `${out}/02-desktop-round-summary.png` })

// 3. Replay this hand
await desk.getByRole('button', { name: /Replay this hand/ }).click()
await desk.getByText('Trick 1 of 13').waitFor({ timeout: 5000 })
ok('the replay opens on trick 1', true)
await desk.waitForTimeout(900)
await desk.screenshot({ path: `${out}/03-replay-trick1.png` })
for (let i = 0; i < 4; i++) await desk.getByRole('button', { name: 'Next trick' }).click()
await desk.waitForTimeout(900)
ok('next steps through the tricks', await desk.getByText('Trick 5 of 13').isVisible())
await desk.screenshot({ path: `${out}/04-replay-trick5.png` })
await desk.keyboard.press('Escape')
await desk.waitForTimeout(500)
await desk.getByRole('button', { name: /Deal next round/ }).click()
await desk.waitForTimeout(2500)
ok('the hand-by-hand panel shows on a wide screen', await desk.getByLabel('Score, hand by hand').isVisible().catch(() => false))
await desk.screenshot({ path: `${out}/05-desktop-table-rail.png` })

// 4. Match story: a short practice game (to 50) on a phone
const phone = await open({ width: 393, height: 852 }, true, { jokers: true, winScore: 50, losingScore: -50 })
await phone.getByRole('button', { name: /Practice vs AI/ }).click()
await phone.waitForTimeout(3000)
const over = await playUntil(phone, async () => {
  if (await phone.getByText('The story').isVisible().catch(() => false)) return true
  const next = phone.getByRole('button', { name: /Deal next round/ })
  if (await next.isVisible().catch(() => false)) await next.click().catch(() => {})
  return false
}, 900)
ok('the match summary shows the story', over)
await phone.waitForTimeout(1200)
await phone.screenshot({ path: `${out}/06-phone-match-story.png`, fullPage: false })
ok('…with the score race chart', await phone.getByRole('img', { name: /Score race/ }).isVisible().catch(() => false))

// 5. Partners and rivals on the profile
const prof = await open({ width: 393, height: 852 }, true, { jokers: true })
await prof.getByRole('button', { name: 'Profile' }).first().click()
await prof.getByText('Rivals').waitFor({ timeout: 8000 }).catch(() => {})
ok('the profile shows partners', await prof.getByText(/^With /).first().isVisible().catch(() => false))
ok('…and the rivals record vs Malik & Jada', await prof.getByText('Malik & Jada').isVisible().catch(() => false))
ok('…as a couple, 2–1 to you', (await prof.locator('li', { hasText: 'Malik & Jada' }).innerText()).replace(/\s/g, '').includes('2–1'))
await prof.getByText('Rivals').scrollIntoViewIfNeeded().catch(() => {})
await prof.waitForTimeout(500)
await prof.screenshot({ path: `${out}/07-profile-rivals.png` })

ok('no page errors', errors.length === 0, errors.join(' | '))
await browser.close()
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
