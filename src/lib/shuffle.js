// How the dealer shuffles before each deal. Purely for show: the cards
// themselves are always shuffled fairly on the server (crypto shuffle), so
// the style, and the cut that follows it, never change who gets what.
export const SHUFFLES = [
  { id: 'mix', name: 'Mix it up', desc: 'A different shuffle each game' },
  { id: 'riffle', name: 'Riffle and bridge', desc: 'Two halves riffled together, then arched and squared' },
  { id: 'overhand', name: 'Overhand', desc: 'Packets dropped from hand to hand' },
  { id: 'table', name: 'Table riffle', desc: 'Riffled flat on the table twice, casino style' },
]
const STYLES = ['riffle', 'overhand', 'table']
const KEY = 'amaterasuu-noir-spades:shuffle'

export function getShuffle() {
  try {
    const v = localStorage.getItem(KEY)
    return SHUFFLES.some((s) => s.id === v) ? v : 'mix'
  } catch {
    return 'mix'
  }
}

export function setShuffle(id) {
  if (!SHUFFLES.some((s) => s.id === id)) return
  try {
    localStorage.setItem(KEY, id)
  } catch {
    /* private mode: the choice just isn't remembered */
  }
}

// The style for this game: the player's pick, or for "Mix it up" one picked
// from the game's id, so it stays the same all game and changes next game.
export function shuffleStyleFor(pref, gameKey) {
  if (STYLES.includes(pref)) return pref
  let h = 0
  const s = String(gameKey ?? '')
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return STYLES[h % STYLES.length]
}

// The real recordings for each style, and when they start (ms after the
// deal begins) so the sound lines up with the cards on screen.
export const SHUFFLE_SOUNDS = {
  riffle: [['shuffleRiffle', 250]],
  overhand: [['shuffleOverhand', 300]],
  table: [
    ['shuffleTable', 300],
    ['shuffleTable', 1050],
  ],
}
