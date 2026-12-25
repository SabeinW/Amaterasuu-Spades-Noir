// The deal, played out like a real dealer at the table:
//   1. the dealer shuffles in front of their seat (riffle and bridge,
//      overhand, or a casino table riffle; see lib/shuffle.js),
//   2. the player on the dealer's right cuts: the top half slides off toward
//      them, the bottom half goes on top, and the deck slides back. When the
//      cut is yours you tap the deck (or it cuts itself after a moment),
//   3. the dealer flicks the cards out one at a time, clockwise from their
//      left, each spinning a little as it flies.
// Your own 13 cards fly into your hand from the same deck (see HandFan).
// It's all show: the server already shuffled the cards fairly, and the cut
// doesn't change who gets what.
//
// Every element follows a timeline in ms from the start of the deal, and
// only moves, turns, scales and fades (transform/opacity), so phones stay
// smooth.
import { motion } from 'motion/react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CardBack } from '../cards/Card'
import { DEAL_FLIGHT, DEAL_STAGGER, DEAL_START, dealSpot, seatAnchor, slotOf } from './geometry'
import { T } from '../../game/timing'
import { playSound } from '../../lib/sound'

// Keyframes [{t, x, y, r, s, o}] (t in ms from the start of the deal; x/y
// offsets from the deck spot; unset values carry over from the point
// before) → motion props. `now` is how far into the deal this render is,
// so a timeline built later (the cut) still lands on the right moment.
function track(points, at, now = 0, ease = 'easeInOut') {
  const full = []
  let prev = { x: 0, y: 0, r: 0, s: 1, o: 1 }
  for (const p of points) {
    prev = { ...prev, ...p }
    full.push(prev)
  }
  const t0 = full[0].t
  const dur = Math.max(1, full[full.length - 1].t - t0)
  const first = full[0]
  return {
    initial: { x: at.x + first.x, y: at.y + first.y, rotate: first.r, scale: first.s, opacity: first.o },
    animate: {
      x: full.map((p) => at.x + p.x),
      y: full.map((p) => at.y + p.y),
      rotate: full.map((p) => p.r),
      scale: full.map((p) => p.s),
      opacity: full.map((p) => p.o),
    },
    transition: { delay: Math.max(0, t0 - now) / 1000, duration: dur / 1000, times: full.map((p) => (p.t - t0) / dur), ease },
  }
}

function Fly({ tr, z = 1, children }) {
  return (
    <motion.div className="absolute left-0 top-0" style={{ zIndex: z, willChange: 'transform, opacity' }} initial={tr.initial} animate={tr.animate} transition={tr.transition}>
      {children}
    </motion.div>
  )
}

// A few backs stacked a hair apart, so a half deck has some thickness.
function Stack({ cw, deck, layers = 3 }) {
  return (
    <div style={{ position: 'relative', width: cw, height: cw * 1.4 }}>
      {Array.from({ length: layers }, (_, k) => (
        <CardBack key={k} width={cw} deck={deck} style={{ position: 'absolute', left: k * 0.9, top: -k * 0.9 }} />
      ))}
    </div>
  )
}

const SHOW = 1950 // the plain deck takes over from the shuffle here
const HIDE = T.shuffle + 20 // ...and the shuffle's pieces go just after

function riffle(u) {
  const half = (side) => [
    { t: 0, x: 0, y: 0, r: 0, s: 0.7, o: 0 },
    { t: 200, s: 1, o: 1 },
    { t: 350, x: side * 0.55 * u, r: side * 7 },
    { t: 1250 },
    { t: 1450, x: side * 0.34 * u, y: -0.07 * u, r: -side * 12, s: 1.04 }, // the bridge: both halves arch
    { t: 1880, x: 0, y: 0, r: 0, s: 1 }, // ...and cascade together
    { t: HIDE - 1 },
    { t: HIDE, o: 0 },
  ]
  const els = [
    { key: 'L', z: 2, layers: 3, pts: half(-1) },
    { key: 'R', z: 2, layers: 3, pts: half(1) },
  ]
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1
    const ts = 360 + i * 66
    els.push({
      key: `c${i}`,
      z: 3,
      layers: 1,
      pts: [
        { t: ts - 1, x: side * 0.5 * u, y: -0.04 * u, r: side * 7, o: 0 },
        { t: ts, o: 1 },
        { t: ts + 120, x: side * (0.03 + (i % 3) * 0.02) * u, y: 0, r: side * (1 + (i % 2)) },
        { t: 1450 },
        { t: 1880, x: 0, r: 0 },
        { t: HIDE - 1 },
        { t: HIDE, o: 0 },
      ],
    })
  }
  return els
}

function overhand(u) {
  const lands = [310, 620, 720, 930, 1340, 1600] // the packet drops in the recording
  const els = [
    {
      key: 'src',
      z: 1,
      layers: 3,
      pts: [
        { t: 0, x: 0.36 * u, y: 0, r: 4, s: 0.7, o: 0 },
        { t: 200, s: 1, o: 1 },
        { t: 1420 },
        { t: 1440, o: 0 }, // the last packet is the rest of the deck
      ],
    },
  ]
  lands.forEach((land, k) => {
    const jx = ((k * 37) % 7) / 7 - 0.5
    els.push({
      key: `p${k}`,
      z: 2 + k,
      layers: 2,
      pts: [
        { t: land - 200, x: 0.36 * u, y: 0, r: 4, o: 0 },
        { t: land - 199, o: 1 },
        { t: land - 90, x: 0.05 * u, y: -0.13 * u, r: -2, s: 1.05 },
        { t: land, x: (-0.38 + jx * 0.05) * u, y: 0, r: jx * 6, s: 1 },
        { t: 1650 },
        { t: 1900, x: 0, y: 0, r: 0 },
        { t: HIDE - 1 },
        { t: HIDE, o: 0 },
      ],
    })
  })
  return els
}

function tableRiffle(u) {
  const half = (side) => [
    { t: 0, x: 0, y: 0, r: 0, s: 0.7, o: 0 },
    { t: 200, s: 1, o: 1 },
    { t: 320, x: side * 0.5 * u, r: side * 18 }, // split into a V
    { t: 850, x: side * 0.14 * u, r: side * 6 }, // riffled and pushed together
    { t: 920 },
    { t: 1050, x: side * 0.5 * u, r: side * 18 }, // split again
    { t: 1600, x: side * 0.14 * u, r: side * 6 },
    { t: 1700 },
    { t: 1880, x: 0, r: 0 }, // squared
    { t: HIDE - 1 },
    { t: HIDE, o: 0 },
  ]
  const els = [
    { key: 'L', z: 2, layers: 3, pts: half(-1) },
    { key: 'R', z: 2, layers: 3, pts: half(1) },
  ]
  ;[340, 1070].forEach((start, pass) => {
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1
      const ts = start + i * 72
      els.push({
        key: `c${pass}${i}`,
        z: 3,
        layers: 1,
        pts: [
          { t: ts - 1, x: side * 0.42 * u, y: 0, r: side * 18, o: 0 },
          { t: ts, o: 1 },
          { t: ts + 140, x: side * 0.06 * u, r: side * 4 },
          { t: pass ? 1700 : 900 },
          pass ? { t: 1880, x: 0, r: 0 } : { t: 920, o: 0 },
          ...(pass ? [{ t: HIDE - 1 }, { t: HIDE, o: 0 }] : []),
        ],
      })
    }
  })
  return els
}

const STYLES = { riffle, overhand, table: tableRiffle }
const CAPTION = 'absolute left-0 top-0 text-[12px] font-semibold tracking-wide text-gold-hi whitespace-nowrap'
const INK = '0 1px 2px rgb(11 10 8 / .95), 0 0 10px rgb(11 10 8 / .8)'

function DealLayer({ dealer, mySeat, w, h, cw, deck, style = 'riffle', canCut = false, dealerName = '', cutterName = '' }) {
  const ch = cw * 1.4
  const u = cw
  const spot = dealSpot(dealer, mySeat, w, h, cw)
  const at = { x: spot.x - cw / 2, y: spot.y - ch / 2 }
  const cutter = (dealer + 3) % 4 // the player on the dealer's right
  const ca = seatAnchor(slotOf(cutter, mySeat), w, h, cw)
  const len = Math.hypot(ca.x - spot.x, ca.y - spot.y) || 1
  const off = { x: ((ca.x - spot.x) / len) * 0.95 * u, y: ((ca.y - spot.y) / len) * 0.95 * u }

  const mounted = useRef(performance.now())
  const cutRef = useRef(null)
  const [cutAt, setCutAt] = useState(null)

  const cut = useCallback(() => {
    if (cutRef.current !== null) return
    const now = performance.now() - mounted.current
    const when = Math.max(T.shuffle, now) // a tap during the shuffle cuts as soon as it's done
    cutRef.current = when
    setCutAt({ at: when, now })
    const wait = when - now
    playSound('cut', { delay: wait })
    playSound('square', { delay: wait + 600, volume: 0.45 })
    playSound('square', { delay: wait + 850, volume: 0.28 })
  }, [])

  useEffect(() => {
    // Cuts itself if nobody taps: right away for the other seats, after a
    // short moment when it's yours.
    const t = setTimeout(cut, T.shuffle + (canCut ? 420 : 160))
    return () => clearTimeout(t)
  }, [cut, canCut])

  const dealEnd = DEAL_START + 51 * DEAL_STAGGER

  // The shuffle and the dealt cards never change after the first render, so
  // they're built once (a re-render for the cut doesn't restart them).
  const shuffle = useMemo(
    () =>
      (STYLES[style] ?? riffle)(u).map((el) => (
        <Fly key={el.key} z={el.z} tr={track(el.pts, at)}>
          <Stack cw={cw} deck={deck} layers={el.layers} />
        </Fly>
      )),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const dealt = useMemo(() => {
    const out = []
    for (let i = 0; i < 52; i++) {
      const seat = (dealer + 1 + i) % 4
      if (seat === mySeat) continue
      const slot = slotOf(seat, mySeat)
      const to = seatAnchor(slot, w, h, cw)
      const tx = to.x - spot.x
      const ty = to.y - spot.y
      const r1 = slot === 'left' ? -90 + (i % 5) * 3 : slot === 'right' ? 90 - (i % 5) * 3 : 180 + (i % 5) * 2
      const spin = (i % 2 ? 1 : -1) * (70 + (i % 3) * 25)
      // a slight arc, bowed away from the straight line to the seat
      const mx = tx * 0.5 - ty * 0.06
      const my = ty * 0.5 + tx * 0.06 - 0.08 * u
      const ts = DEAL_START + i * DEAL_STAGGER
      out.push(
        <Fly
          key={`d${i}`}
          z={10}
          tr={track(
            [
              { t: ts - 1, x: 0, y: 0, r: r1 - spin, s: 1, o: 0 },
              { t: ts, o: 1 },
              { t: ts + DEAL_FLIGHT * 0.45, x: mx, y: my, r: r1 - spin * 0.35, s: 0.82 },
              { t: ts + DEAL_FLIGHT, x: tx, y: ty, r: r1, s: 0.62 },
              { t: ts + DEAL_FLIGHT + 70, o: 0 },
            ],
            at,
            0,
            ['linear', 'easeOut', 'easeOut', 'linear'],
          )}
        >
          <CardBack width={cw} deck={deck} />
        </Fly>,
      )
    }
    return out
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The deck between the shuffle and the deal: two halves for the cut.
  // The top half is drawn twice (above the bottom half while it slides off,
  // below it once the bottom half goes on top) and swapped by opacity.
  const c = cutAt?.at
  const now = cutAt?.now ?? 0
  const endFade = [{ t: dealEnd }, { t: dealEnd + 220, s: 0.9, o: 0 }]
  const topAbove =
    c == null
      ? track([{ t: SHOW - 1, o: 0 }, { t: SHOW, o: 1 }], at)
      : track([{ t: c, x: 0, y: 0, o: 1 }, { t: c + 60, y: -0.04 * u, s: 1.03 }, { t: c + 300, x: off.x, y: off.y, s: 1 }, { t: c + 301, o: 0 }], at, now)
  const topBelow =
    c == null
      ? track([{ t: 0, o: 0 }], at)
      : track([{ t: c + 300, x: off.x, y: off.y, o: 0 }, { t: c + 301, o: 1 }, { t: c + 640 }, { t: c + 850, x: 0, y: 0 }, { t: c + 851, o: 0 }], at, now)
  const bottom =
    c == null
      ? track([{ t: SHOW - 1, o: 0 }, { t: SHOW, o: 1 }, ...endFade], at)
      : track(
          [
            { t: c, x: 0, y: 0, o: 1 },
            { t: c + 320 },
            { t: c + 380, y: -0.07 * u, s: 1.05 }, // lifted...
            { t: c + 600, x: off.x, y: off.y - 0.03 * u, s: 1.03 }, // ...onto the other half
            { t: c + 640, y: off.y, s: 1 },
            { t: c + 850, x: 0, y: 0 }, // and the squared deck slides back
            ...endFade,
          ],
          at,
          now,
        )

  const waitingForTap = canCut && c == null
  const capY = spot.y + ch * 0.62

  return (
    // above the hand (z-30) so the deck can be tapped; it lets every other touch through
    <div data-deal className="absolute inset-0 pointer-events-none" style={{ zIndex: 36 }}>
      {shuffle}
      <Fly z={4} tr={topBelow}>
        <Stack cw={cw} deck={deck} layers={2} />
      </Fly>
      <Fly z={5} tr={bottom}>
        <Stack cw={cw} deck={deck} layers={3} />
      </Fly>
      <Fly z={6} tr={topAbove}>
        <Stack cw={cw} deck={deck} layers={2} />
      </Fly>
      {dealt}

      {/* who's doing what, under the deck */}
      <motion.div
        className={CAPTION}
        style={{ x: spot.x, y: capY, translateX: '-50%', textShadow: INK, zIndex: 20 }}
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 1, 1, 0] }}
        transition={{ duration: 1.85, times: [0, 0.1, 0.9, 1], delay: 0.1 }}
      >
        {dealerName ? `${dealerName} shuffles` : 'You shuffle'}
      </motion.div>
      {waitingForTap && (
        <>
          <motion.div
            className={`${CAPTION} !text-[12.5px] !font-bold`}
            style={{ x: spot.x, y: capY + 18, translateX: '-50%', textShadow: INK, zIndex: 20 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6, duration: 0.3 }}
          >
            Your cut · tap the deck
          </motion.div>
          <motion.div
            className="absolute left-0 top-0 rounded-xl"
            style={{ x: at.x - 6, y: at.y - 6, width: cw + 12, height: ch + 12, border: '2px solid rgb(241 210 138 / .8)', zIndex: 19 }}
            initial={{ opacity: 0, scale: 1 }}
            animate={{ opacity: [0, 0.85, 0], scale: [1, 1.1, 1.16] }}
            transition={{ delay: 0.6, duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
          />
          <button
            type="button"
            aria-label="Cut the deck"
            onPointerDown={cut}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && cut()}
            className="absolute rounded-xl pointer-events-auto"
            style={{ left: spot.x - cw * 0.85, top: spot.y - ch * 0.75, width: cw * 1.7, height: ch * 1.5, zIndex: 30, background: 'transparent' }}
          />
        </>
      )}
      {!canCut && (
        <motion.div
          className={CAPTION}
          style={{ x: spot.x, y: capY, translateX: '-50%', textShadow: INK, zIndex: 20 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 1, 1, 0] }}
          transition={{ duration: T.cut / 1000, times: [0, 0.12, 0.85, 1], delay: T.shuffle / 1000 }}
        >
          {cutterName ? `${cutterName} cuts` : 'Cut'}
        </motion.div>
      )}
    </div>
  )
}

export default memo(DealLayer)
