// Real recorded card foley (see public/sounds/SOURCES.md) — no synthesized
// tones, no music, no bells. Samples are decoded once and played through
// Web Audio so 52 quick deal flicks don't stutter on phones.
const NAMES = {
  shuffle: ['shuffle'],
  shuffleRiffle: ['shuffle-riffle'],
  shuffleOverhand: ['shuffle-overhand'],
  shuffleTable: ['shuffle-table'],
  cut: ['cut'],
  square: ['square'],
  deal: ['deal1', 'deal2', 'deal3', 'deal4', 'deal5', 'deal6'],
  play: ['play1', 'play2', 'play3'],
  sweep: ['sweep'],
  bid: ['bid'],
  turn: ['turn'],
  win: ['win'],
  error: ['error'],
  tick: ['tick'],
}
const GAIN = {} // files are already loudness-matched (see public/sounds/SOURCES.md)
const MUTE_KEY = 'amaterasuu-noir-spades:muted'

let ctx = null
let master = null
const buffers = new Map() // file -> AudioBuffer | null (missing)
const loading = new Map()
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
})()

function audio() {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext || window.webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.9
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function load(file) {
  if (buffers.has(file)) return Promise.resolve(buffers.get(file))
  if (loading.has(file)) return loading.get(file)
  const a = audio()
  if (!a) return Promise.resolve(null)
  const p = fetch(`/sounds/${file}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((buf) => (buf ? a.decodeAudioData(buf) : null))
    .catch(() => null)
    .then((decoded) => {
      buffers.set(file, decoded)
      loading.delete(file)
      return decoded
    })
  loading.set(file, p)
  return p
}

export function preloadSounds() {
  for (const files of Object.values(NAMES)) files.forEach((f) => load(f))
}

// Sound is decoration: if the phone's audio fails, the game carries on.
export function playSound(name, opts) {
  try {
    playSoundUnsafe(name, opts)
  } catch (err) {
    console.warn('sound failed', name, err)
  }
}

function playSoundUnsafe(name, { delay = 0, volume = 1 } = {}) {
  if (muted) return
  const a = audio()
  const files = NAMES[name]
  if (!a || !files) return
  const available = files.filter((f) => buffers.get(f))
  const pick = available.length ? available[Math.floor(Math.random() * available.length)] : null
  if (!pick) {
    load(files[0])
    return
  }
  const src = a.createBufferSource()
  src.buffer = buffers.get(pick)
  src.playbackRate.value = name === 'deal' || name === 'play' ? 0.96 + Math.random() * 0.08 : 1
  const g = a.createGain()
  g.gain.value = (GAIN[name] ?? 1) * volume
  src.connect(g)
  g.connect(master)
  src.start(a.currentTime + delay / 1000)
}

export function isMuted() {
  return muted
}

export function setMuted(value) {
  muted = !!value
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {
    // ignore
  }
  syncAmbience()
}

// Browsers only allow audio after a user gesture; unlock on the first tap.
if (typeof window !== 'undefined') {
  const unlock = () => {
    audio()
    preloadSounds()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
}

// A light buzz on phones that support it (Android; iPhones ignore it), for
// your turn and a win. Follows the mute switch.
const BUZZ = { turn: 18, win: [40, 60, 40, 60, 90], error: [30, 40, 30] }
export function buzz(kind) {
  try {
    if (muted || !navigator.vibrate) return
    navigator.vibrate(BUZZ[kind] ?? 15)
  } catch {
    // not supported
  }
}

// ── Table ambience ────────────────────────────────────────────────────────
// A quiet bed of a real place under the card sounds while you're at the
// table: seamless 40 s loops of real recordings (see public/sounds/
// SOURCES.md), no music, no bells, no hiss. Each pass fades into the next
// over 3 s, so there's never a seam, whatever the browser does with MP3
// padding. Follows the mute switch and pauses while the app is hidden.
export const AMBIENCES = [
  { id: 'off', name: 'Off', desc: 'Just the cards' },
  { id: 'lounge', name: 'Lounge', desc: 'A busy room, a fountain trickling' },
  { id: 'courtyard', name: 'Courtyard', desc: 'A calm city courtyard in the evening' },
  { id: 'lake', name: 'Lakeside', desc: 'Small waves on the rocks' },
  { id: 'pond', name: 'Pond', desc: 'A still pond in a field' },
  { id: 'garden', name: 'Garden', desc: 'Birds and wind in the grass' },
]
const AMB_KEY = 'amaterasuu-noir-spades:ambience'
const AMB_LEVEL = 0.34
const AMB_FADE = 3
let ambienceId = (() => {
  try {
    const v = localStorage.getItem(AMB_KEY)
    return AMBIENCES.some((a) => a.id === v) ? v : 'lounge'
  } catch {
    return 'lounge'
  }
})()
let atTable = false
let amb = null // { id, gain, timer, sources: [] }

export const getAmbience = () => ambienceId

export function setAmbience(id) {
  if (!AMBIENCES.some((a) => a.id === id)) return
  ambienceId = id
  try {
    localStorage.setItem(AMB_KEY, id)
  } catch {
    // ignore
  }
  syncAmbience()
}

// The table calls these when it opens and closes.
export function enterTableSound() {
  atTable = true
  syncAmbience()
}
export function leaveTableSound() {
  atTable = false
  syncAmbience()
}

function stopAmbience() {
  if (!amb) return
  const { gain, timer, sources } = amb
  amb = null
  clearTimeout(timer)
  if (!ctx) return
  const t = ctx.currentTime
  gain.gain.cancelScheduledValues(t)
  gain.gain.setValueAtTime(gain.gain.value, t)
  gain.gain.linearRampToValueAtTime(0, t + 0.8)
  setTimeout(() => {
    for (const s of sources) {
      try {
        s.stop()
      } catch {
        // already stopped
      }
    }
  }, 900)
}

function syncAmbience() {
  try {
    const want = atTable && !muted && ambienceId !== 'off' && !(typeof document !== 'undefined' && document.hidden)
    if (!want) return stopAmbience()
    if (amb?.id === ambienceId) return
    stopAmbience()
    const a = audio()
    if (!a) return
    const id = ambienceId
    const gain = a.createGain()
    gain.gain.value = 0
    gain.connect(master)
    const me = { id, gain, timer: null, sources: [] }
    amb = me
    load(`amb-${id}`).then((buf) => {
      if (amb !== me || !buf) return
      gain.gain.setValueAtTime(0, a.currentTime)
      gain.gain.linearRampToValueAtTime(AMB_LEVEL, a.currentTime + 2.5)
      const pass = (at) => {
        if (amb !== me) return
        const src = a.createBufferSource()
        src.buffer = buf
        const g = a.createGain()
        const len = buf.duration
        g.gain.setValueAtTime(0, at)
        g.gain.linearRampToValueAtTime(1, at + AMB_FADE)
        g.gain.setValueAtTime(1, at + len - AMB_FADE)
        g.gain.linearRampToValueAtTime(0, at + len)
        src.connect(g)
        g.connect(gain)
        src.start(at)
        src.stop(at + len + 0.05)
        me.sources = [...me.sources.slice(-1), src]
        const next = at + len - AMB_FADE
        me.timer = setTimeout(() => pass(next), Math.max(0, (next - a.currentTime - 1) * 1000))
      }
      pass(a.currentTime + 0.05)
    })
  } catch (err) {
    console.warn('ambience failed', err)
  }
}

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => syncAmbience())
