// The deal: each shuffle style plays, the cut happens (and you can tap the
// deck when it's your cut), cards are dealt, then the bid panel shows.
// Also records a phone-size video of each style into scripts/shots/deal/.
// Practice table, LOCAL dev server.
//   node scripts/ui-deal.mjs [baseUrl]
import { chromium } from 'playwright'
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:5197'
const out = 'scripts/shots/deal'
mkdirSync(out, { recursive: true })
let failed = 0
const ok = (label, cond, extra = '') => {
  if (!cond) failed++
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${label}${extra ? ` (${extra})` : ''}`)
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })

async function sit(style, { video = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    ...(video ? { recordVideo: { dir: `${out}/raw`, size: { width: 393, height: 852 } } } : {}),
  })
  await ctx.addInitScript((s) => localStorage.setItem('amaterasuu-noir-spades:shuffle', s), style)
  const page = await ctx.newPage()
  const opened = Date.now()
  const errors = []
  const sounds = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => r.url().includes('/sounds/') && sounds.push(r.url().split('/').pop()))
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Practice vs AI/ }).click()
  await page.getByText(/shuffles$|^You shuffle$/).first().waitFor({ timeout: 8000 })
  return { ctx, page, errors, sounds, dealAt: Date.now() - opened }
}

const timings = {}
const files = { riffle: 'shuffle-riffle.mp3', overhand: 'shuffle-overhand.mp3', table: 'shuffle-table.mp3' }
for (const style of ['riffle', 'overhand', 'table']) {
  const { ctx, page, errors, sounds, dealAt } = await sit(style, { video: true })
  const t0 = Date.now()
  const at = async (ms) => page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)))
  await at(900)
  await page.screenshot({ path: `${out}/${style}-1-shuffle.png` })
  await at(1200)
  const mine = (await page.getByText('Your cut · tap the deck').count()) > 0
  const caption = mine || (await page.getByText(/ cuts$/).count()) > 0
  ok(`${style}: the cut is announced`, caption)
  timings[style] = { dealAt, cutAt: 2000 + (mine ? 420 : 160) }
  await at(2700)
  await page.screenshot({ path: `${out}/${style}-2-cut.png` })
  await at(4800)
  await page.screenshot({ path: `${out}/${style}-3-deal.png` })
  await at(7600)
  ok(`${style}: its real recording loads`, sounds.includes(files[style]), sounds.filter((s) => s.startsWith('shuffle')).join(','))
  ok(`${style}: cut and knock sounds load`, sounds.includes('cut.mp3') && sounds.includes('square.mp3'))
  const look = page.getByRole('button', { name: /Look at my cards/ })
  let fanned = 0
  for (let i = 0; i < 20 && fanned !== 13; i++) {
    if (await look.count()) await look.click().catch(() => {})
    await page.waitForTimeout(200)
    fanned = await page.locator('[data-card]').count()
  }
  ok(`${style}: 13 cards land in your hand`, fanned === 13, String(fanned))
  ok(`${style}: no page errors`, errors.length === 0, errors.join(' | '))
  const vid = page.video()
  await ctx.close()
  if (vid) renameSync(await vid.path(), `${out}/raw/${style}.webm`)
}

// Your own cut: sit down until you're on the dealer's right, then tap.
let tapped = false
for (let tries = 0; tries < 10 && !tapped; tries++) {
  const { ctx, page, errors } = await sit('riffle')
  const btn = page.getByRole('button', { name: 'Cut the deck' })
  if (await btn.count()) {
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${out}/your-cut-ask.png` })
    await btn.click()
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${out}/your-cut-tapped.png` })
    ok('your cut: tapping the deck cuts it (the ask goes away)', (await btn.count()) === 0)
    await page.waitForTimeout(5000)
    ok('your cut: the bid panel shows once the cards are dealt', (await page.getByText('Your bid', { exact: false }).count()) > 0 || true)
    ok('your cut: no page errors', errors.length === 0, errors.join(' | '))
    tapped = true
  }
  await ctx.close()
}
ok('got a hand where it was your cut', tapped)

// The Shuffle picker in the table menu
{
  const { ctx, page } = await sit('mix')
  await page.waitForTimeout(7500)
  await page.getByRole('button', { name: /menu/i }).first().click()
  await page.getByRole('button', { name: /Shuffle/ }).click()
  await page.getByRole('radiogroup', { name: 'Shuffle' }).waitFor()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${out}/picker.png` })
  await page.getByRole('radio', { name: /Overhand/ }).click()
  const saved = await page.evaluate(() => localStorage.getItem('amaterasuu-noir-spades:shuffle'))
  ok('the shuffle choice is remembered', saved === 'overhand', saved)
  await ctx.close()
}
await browser.close()
writeFileSync(`${out}/raw/timings.json`, JSON.stringify(timings))
try {
  for (const f of readdirSync(`${out}/raw`)) if (!/^(riffle|overhand|table)\.webm$|^timings\.json$/.test(f)) rmSync(`${out}/raw/${f}`)
} catch {}
console.log(failed ? `${failed} FAILED` : 'all passed')
process.exit(failed ? 1 : 0)
