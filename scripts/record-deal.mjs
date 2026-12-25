// Records a phone-size video of each shuffle style (practice table, LOCAL
// dev server) for a preview, with a corner marker that turns white the
// frame the deal starts, so sound can be laid in exactly. The marker sits
// in the bottom 6 px, which the preview crops off.
//   node scripts/record-deal.mjs [baseUrl]  →  scripts/shots/deal/raw/<style>.webm
import { chromium } from 'playwright'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:5197'
const dir = 'scripts/shots/deal/raw'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/google-chrome', headless: true })
const cuts = {}
for (const style of ['riffle', 'overhand', 'table']) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, recordVideo: { dir, size: { width: 393, height: 852 } } })
  await ctx.addInitScript((s) => {
    localStorage.setItem('amaterasuu-noir-spades:shuffle', s)
    const tick = () => {
      let d = document.getElementById('__dm')
      if (!d && document.body) {
        d = document.createElement('div')
        d.id = '__dm'
        d.style.cssText = 'position:fixed;left:0;bottom:0;width:16px;height:6px;z-index:2147483647;pointer-events:none;background:#000'
        document.body.appendChild(d)
      }
      if (d) d.style.background = document.querySelector('[data-deal]') ? '#fff' : '#000'
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, style)
  const page = await ctx.newPage()
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: /Practice vs AI/ }).click()
  await page.locator('[data-deal]').waitFor({ timeout: 8000 })
  cuts[style] = 2000 + ((await page.getByRole('button', { name: 'Cut the deck' }).count()) ? 420 : 160)
  await page.waitForTimeout(8500)
  const v = page.video()
  await ctx.close()
  renameSync(await v.path(), `${dir}/${style}.webm`)
}
writeFileSync(`${dir}/cuts.json`, JSON.stringify(cuts))
await browser.close()
console.log('recorded', cuts)
