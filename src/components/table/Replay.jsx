// Replay the hand that just ended, trick by trick. Every card is face up by
// the end of a hand, so this only shows what the whole table already saw,
// rebuilt from the public play-by-play (pub.events).
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import Sheet from '../ui/Sheet'
import Card from '../cards/Card'
import { evaluateTrick } from '../../lib/engine'

// The bids and tricks of one hand: [{ bids: [..4], tricks: [{ leader, cards: [{seat, card}], winner }] }]
export function handReplay(events = [], round) {
  let start = -1
  for (let i = events.length - 1; i >= 0; i--) {
    if (events[i].t === 'deal' && events[i].round === round) {
      start = i
      break
    }
  }
  if (start < 0) return null
  const bids = [null, null, null, null]
  const tricks = []
  let current = []
  for (let i = start + 1; i < events.length; i++) {
    const ev = events[i]
    if (ev.t === 'deal' || ev.t === 'rematch') break
    if (ev.t === 'bid') bids[ev.seat] = ev.bid
    else if (ev.t === 'play') current.push({ seat: ev.seat, card: ev.card })
    else if (ev.t === 'trick') {
      tricks.push({ cards: ev.cards ?? current, winner: ev.winner })
      current = []
    }
  }
  return tricks.length === 13 ? { bids, tricks } : null
}

// Where each seat's card sits around the little table, from my point of view.
const SPOT = [
  { x: 0, y: 34 },
  { x: -58, y: 0 },
  { x: 0, y: -34 },
  { x: 58, y: 0 },
]

export function ReplaySheet({ open, onClose, replay, players, mySeat, deck, jd }) {
  const [step, setStep] = useState(0)
  const [auto, setAuto] = useState(false)
  useEffect(() => {
    if (open) {
      setStep(0)
      setAuto(false)
    }
  }, [open])
  useEffect(() => {
    if (!auto) return
    if (step >= 12) {
      setAuto(false)
      return
    }
    const t = setTimeout(() => setStep((n) => n + 1), 1600)
    return () => clearTimeout(t)
  }, [auto, step])
  const taken = useMemo(() => {
    const t = [0, 0, 0, 0]
    replay?.tricks.slice(0, step + 1).forEach((tr) => t[tr.winner]++)
    return t
  }, [replay, step])
  if (!replay) return null
  const trick = replay.tricks[step]
  const winner = trick.winner ?? evaluateTrick(trick.cards, jd)
  const name = (s) => (s === mySeat ? 'You' : players.find((p) => p.seat === s)?.name ?? `Seat ${s + 1}`)
  const rel = (s) => (s - mySeat + 4) % 4

  return (
    <Sheet open={open} onClose={onClose} eyebrow="Replay" title={`Trick ${step + 1} of 13`} z={70}>
      <div className="relative mx-auto my-2 h-[210px] w-full max-w-[320px] rounded-[28px]" style={{ background: 'radial-gradient(60% 60% at 50% 50%, rgb(241 210 138 / 0.12), rgb(0 0 0 / 0.35))', border: '1px solid rgb(212 166 74 / 0.25)' }}>
        <AnimatePresence mode="popLayout">
          {trick.cards.map(({ seat, card }, i) => {
            const spot = SPOT[rel(seat)]
            const won = seat === winner
            return (
              <motion.div
                key={`${step}-${card.id}`}
                className="absolute left-1/2 top-1/2"
                style={{ zIndex: won ? 10 : i + 1 }}
                initial={{ opacity: 0, scale: 0.7, x: `calc(-50% + ${spot.x * 1.8}px)`, y: `calc(-50% + ${spot.y * 1.8}px)` }}
                animate={{ opacity: 1, scale: won ? 1.08 : 1, x: `calc(-50% + ${spot.x}px)`, y: `calc(-50% + ${spot.y}px)` }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ delay: i * 0.12, type: 'spring', stiffness: 320, damping: 26 }}
              >
                <div className="rounded-[8px]" style={{ boxShadow: won ? '0 0 0 2px #f1d28a, 0 0 18px 4px rgb(241 210 138 / 0.45)' : undefined }}>
                  <Card card={card} deck={deck} width={46} still />
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
        {[0, 1, 2, 3].map((s) => {
          const spot = SPOT[rel(s)]
          const lead = trick.cards[0]?.seat === s
          return (
            <div
              key={s}
              className="absolute text-[11px] whitespace-nowrap text-center pointer-events-none"
              style={{ left: `calc(50% + ${spot.x * 2.25}px)`, top: `calc(50% + ${spot.y * 2.6}px)`, transform: 'translate(-50%, -50%)' }}
            >
              <span className={`font-semibold ${s === winner ? 'text-gold-hi' : 'text-paper/80'}`}>{name(s)}</span>
              <span className="block text-faint tabular-nums">
                {taken[s]}/{replay.bids[s] === 0 ? 'Nil' : replay.bids[s]}
                {lead ? ' · led' : ''}
              </span>
            </div>
          )
        })}
      </div>
      <p className="text-center text-[13px] text-muted min-h-[20px]" aria-live="polite">
        {name(winner)} took it{winner === mySeat || (winner + 2) % 4 === mySeat ? ' for us' : ''}.
      </p>
      <div className="flex items-center justify-center gap-2 mt-3">
        <button className="btn btn-ghost btn-icon" onClick={() => setStep((n) => Math.max(0, n - 1))} disabled={step === 0} aria-label="Previous trick">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button className="btn btn-gold !min-h-11 !px-5" onClick={() => (step >= 12 ? (setStep(0), setAuto(true)) : setAuto((a) => !a))}>
          {auto ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />} {auto ? 'Pause' : step >= 12 ? 'Watch again' : 'Play'}
        </button>
        <button className="btn btn-ghost btn-icon" onClick={() => setStep((n) => Math.min(12, n + 1))} disabled={step === 12} aria-label="Next trick">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>
      <div className="flex justify-center gap-1 mt-3" aria-hidden="true">
        {replay.tricks.map((tr, i) => (
          <button
            key={i}
            onClick={() => setStep(i)}
            tabIndex={-1}
            className="h-1.5 rounded-full transition-all"
            style={{ width: i === step ? 18 : 8, background: i <= step ? ((tr.winner + 4 - mySeat) % 2 === 0 ? '#f1d28a' : '#ff8a72') : 'rgb(243 234 219 / 0.15)' }}
          />
        ))}
      </div>
      <div aria-hidden="true" style={{ height: 'var(--safe-b)' }} />
    </Sheet>
  )
}
