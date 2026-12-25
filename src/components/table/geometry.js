import { T } from '../../game/timing'

// Table layout maths. Seats are numbered 0..3 by the server; on screen your
// own seat is always at the bottom and the rest follow clockwise.
export const SLOTS = ['bottom', 'left', 'top', 'right']

export function slotOf(seat, mySeat) {
  return SLOTS[(seat - mySeat + 4) % 4]
}

// Phones keep their sizes; a big computer screen gets bigger cards so the
// table fills it instead of floating small in the middle.
export function tableCardWidth(w, h) {
  const big = w >= 900 && h >= 560
  return Math.round(Math.max(46, Math.min(w * 0.15, h * (big ? 0.135 : 0.11), big ? 112 : 92)))
}

export function handCardWidth(vw, vh) {
  const landscape = vw > vh
  const big = landscape && vw >= 1200 && vh >= 760
  return Math.round(Math.max(56, Math.min(vw * (landscape ? (big ? 0.085 : 0.075) : 0.17), vh * 0.15, big ? 128 : 108)))
}

// Where a seat's cards come from / go to, in stage pixels.
export function seatAnchor(slot, w, h, cw) {
  const ch = cw * 1.4
  switch (slot) {
    case 'bottom':
      return { x: w / 2, y: h + ch * 0.55 }
    case 'top':
      return { x: w / 2, y: ch * 0.35 }
    case 'left':
      return { x: cw * 0.35, y: h * 0.46 }
    case 'right':
      return { x: w - cw * 0.35, y: h * 0.46 }
    default:
      return { x: w / 2, y: h / 2 }
  }
}

// Where a won trick's stack lands: just beside each seat's nameplate.
export function pileAnchor(slot, w, h, cw) {
  const ch = cw * 1.4
  switch (slot) {
    case 'bottom':
      return { x: w / 2, y: h - ch * 0.2 }
    case 'top':
      return { x: w / 2, y: ch * 0.7 }
    case 'left':
      return { x: cw * 0.9, y: h * 0.46 }
    case 'right':
      return { x: w - cw * 0.9, y: h * 0.46 }
    default:
      return { x: w / 2, y: h / 2 }
  }
}

export function tableCenter(w, h) {
  return { x: w / 2, y: h * 0.48 }
}

// Resting place of each seat's card in the current trick (centre offsets).
export function trickSlot(slot, cw) {
  const ch = cw * 1.4
  switch (slot) {
    case 'bottom':
      return { x: 0, y: ch * 0.4, r: 0 }
    case 'top':
      return { x: 0, y: -ch * 0.4, r: 0 }
    case 'left':
      return { x: -cw * 0.66, y: 0, r: -6 }
    case 'right':
      return { x: cw * 0.66, y: 0, r: 6 }
    default:
      return { x: 0, y: 0, r: 0 }
  }
}

// Small, stable jitter per card so a trick looks hand-placed, not gridded.
export function jitter(id, amount = 1) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return (((h % 1000) / 1000) * 2 - 1) * amount
}

// Arrival time (ms after the deal starts) of the k-th card a seat receives.
// The shuffle and the cut come first, so the first card leaves at DEAL_START.
export const DEAL_STAGGER = T.dealStagger
export const DEAL_FLIGHT = T.dealFlight
export const DEAL_START = T.shuffle + T.cut
export function dealArrival(seat, k, dealer) {
  const offset = (seat - dealer - 1 + 8) % 4
  return DEAL_START + (k * 4 + offset) * DEAL_STAGGER + DEAL_FLIGHT
}

// Where the dealer shuffles and deals from: in front of the dealer, a third
// of the way from the middle of the table toward their seat.
export function dealSpot(dealer, mySeat, w, h, cw) {
  const c = tableCenter(w, h)
  const a = seatAnchor(slotOf(dealer, mySeat), w, h, cw)
  // (less far toward your own seat, so the deck stays clear of your hand)
  const k = slotOf(dealer, mySeat) === 'bottom' ? 0.2 : 0.34
  return { x: c.x + (a.x - c.x) * k, y: c.y + (a.y - c.y) * k * 0.9 }
}
