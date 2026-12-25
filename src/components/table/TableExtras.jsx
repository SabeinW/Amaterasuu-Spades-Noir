import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Check, Layers, LogOut, Palette, Send, Shuffle, Trees, User, Volume2, VolumeX, BookOpen, GraduationCap } from 'lucide-react'
import { SHUFFLES } from '../../lib/shuffle'
import { AMBIENCES } from '../../lib/sound'
import Sheet from '../ui/Sheet'
import { EmotePicker } from './EmotePicker'

export function TableMenu({ open, onClose, muted, onToggleMute, onDeck, onTable, onProfile, onRules, onLeave, code, deckName, tableName, coachOn, onToggleCoach, ambience, onAmbience, shuffle, onShuffle }) {
  const row = 'flex items-center gap-3 w-full rounded-2xl px-4 py-3.5 text-left transition-colors hover:bg-white/5'
  return (
    <Sheet open={open} onClose={onClose} eyebrow={code ? `Table ${code}` : 'Practice table'} title="Table menu">
      <div className="flex flex-col gap-1">
        <button className={row} onClick={onToggleMute}>
          {muted ? <VolumeX className="w-5 h-5 text-gold" /> : <Volume2 className="w-5 h-5 text-gold" />}
          <span className="flex-1 font-semibold">Sound</span>
          <span className="text-faint text-sm">{muted ? 'Off' : 'On'}</span>
        </button>
        {onAmbience && (
          <button className={row} onClick={onAmbience}>
            <Trees className="w-5 h-5 text-gold" />
            <span className="flex-1 font-semibold">
              Table sound
              <span className="block text-[12px] text-faint font-normal">A real place, quietly under the cards</span>
            </span>
            <span className="text-faint text-sm">{muted ? 'Muted' : AMBIENCES.find((a) => a.id === ambience)?.name}</span>
          </button>
        )}
        {onShuffle && (
          <button className={row} onClick={onShuffle}>
            <Shuffle className="w-5 h-5 text-gold" />
            <span className="flex-1 font-semibold">
              Shuffle
              <span className="block text-[12px] text-faint font-normal">How the dealer shuffles before each hand</span>
            </span>
            <span className="text-faint text-sm">{SHUFFLES.find((s) => s.id === shuffle)?.name}</span>
          </button>
        )}
        {onToggleCoach && (
          <button className={row} onClick={onToggleCoach}>
            <GraduationCap className="w-5 h-5 text-gold" />
            <span className="flex-1 font-semibold">
              Coach tips
              <span className="block text-[12px] text-faint font-normal">Suggests every bid and card, and says why</span>
            </span>
            <span className="text-faint text-sm">{coachOn ? 'On' : 'Off'}</span>
          </button>
        )}
        <button className={row} onClick={onDeck}>
          <Layers className="w-5 h-5 text-gold" />
          <span className="flex-1 font-semibold">Deck</span>
          <span className="text-faint text-sm truncate max-w-[45%]">{deckName}</span>
        </button>
        <button className={row} onClick={onTable}>
          <Palette className="w-5 h-5 text-gold" />
          <span className="flex-1 font-semibold">Table</span>
          <span className="text-faint text-sm truncate max-w-[45%]">{tableName}</span>
        </button>
        <button className={row} onClick={onRules}>
          <BookOpen className="w-5 h-5 text-gold" />
          <span className="flex-1 font-semibold">Rules at this table</span>
        </button>
        {onProfile && (
          <button className={row} onClick={onProfile}>
            <User className="w-5 h-5 text-gold" />
            <span className="flex-1 font-semibold">Edit profile</span>
          </button>
        )}
        <div className="gold-rule my-2" />
        <button className={`${row} text-verm-hi`} onClick={onLeave}>
          <LogOut className="w-5 h-5" />
          <span className="flex-1 font-semibold">Leave table</span>
        </button>
      </div>
    </Sheet>
  )
}

export function RulesSummary({ open, onClose, rules }) {
  if (!rules) return null
  const items = [
    ['Play to', `${rules.winScore} points`],
    ['Losing floor', `${rules.losingScore} points`],
    ['Jokers & Deuces', rules.jokers ? 'On — Big Joker, Little Joker, 2♦, 2♠ top the trumps' : 'Off'],
    ['Nil', rules.nil ? `On (±${rules.nilBonus})` : 'Off'],
    ['Blind Nil', rules.blindNil ? `On (±${rules.nilBonus * 2})` : 'Off'],
    ['Double Nil', rules.doubleNil ? 'Allowed' : 'Not allowed'],
    ['Board rule', rules.boardRule ? `Team bids at least ${rules.boardMinimum}` : 'Off'],
    ['Bags', rules.bagPenalty ? `−100 every ${rules.bagLimit}` : 'No penalty'],
    ['Spades', rules.spadesBreak ? 'Must be broken before leading' : 'Lead any time'],
    ['Moon shot', rules.moonShot ? 'All 13 tricks wins instantly' : 'Off'],
    ['Turn timer', rules.timers ? '40s to bid, 30s to play' : 'Off'],
  ]
  return (
    <Sheet open={open} onClose={onClose} eyebrow="House rules" title="Rules at this table" z={70}>
      <dl className="divide-y divide-white/5">
        {items.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5 text-[13.5px]">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  )
}

export function ChatSheet({ open, onClose, messages, onSend, onEmote }) {
  const [text, setText] = useState('')
  const endRef = useRef(null)
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: 'end' })
  }, [open, messages.length])
  function submit(e) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    onSend(t.slice(0, 200))
    setText('')
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Table talk"
      title="Chat"
      footer={
        <div>
          <div className="mb-2.5">
            <EmotePicker variant="row" onPick={onEmote} />
          </div>
          <form onSubmit={submit} className="flex gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Talk your talk…" className="field" maxLength={200} />
            <button className="btn btn-gold !px-4" aria-label="Send">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      }
    >
      <div className="flex flex-col gap-2 min-h-[160px]">
        {messages.length === 0 && <p className="text-faint text-sm text-center mt-8">No messages yet.</p>}
        {messages.map((m, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13.5px] ${m.mine ? 'self-end' : 'self-start'}`} style={{ background: m.mine ? 'rgb(212 166 74 / 0.16)' : 'rgb(243 234 219 / 0.05)' }}>
            {!m.mine && <p className="text-[11px] font-bold text-gold mb-0.5">{m.author}</p>}
            {m.text}
          </motion.div>
        ))}
        <div ref={endRef} />
      </div>
    </Sheet>
  )
}

// Wide screens only: the match hand by hand, in the empty space beside the
// table. Your side first; a set shows in red, a big hand in gold.
export function HistoryRail({ history, myTeam, target }) {
  const theirs = myTeam === 'A' ? 'B' : 'A'
  const rows = history.slice(-14)
  const last = history[history.length - 1]
  return (
    <aside
      className="fixed left-[max(16px,env(safe-area-inset-left))] top-[96px] w-[212px] panel-soft rounded-2xl p-3 z-10 pointer-events-auto"
      aria-label="Score, hand by hand"
    >
      <p className="eyebrow !text-[10px] mb-2">Hand by hand · to {target}</p>
      <div className="grid grid-cols-[28px_1fr_1fr] gap-x-2 text-[11px] text-faint uppercase tracking-[0.12em] pb-1 border-b border-white/[0.06]">
        <span>#</span>
        <span className="text-right">Us</span>
        <span className="text-right">Them</span>
      </div>
      <ol className="flex flex-col">
        {rows.map((h) => {
          const us = h[myTeam]
          const them = h[theirs]
          const tone = (d) => (d < 0 ? 'text-verm-hi' : d >= 80 ? 'text-gold-hi' : 'text-paper/85')
          return (
            <li key={h.round} className="grid grid-cols-[28px_1fr_1fr] gap-x-2 py-1 text-[12.5px] tabular-nums border-b border-white/[0.04] last:border-0">
              <span className="text-faint">{h.round}</span>
              <span className={`text-right font-semibold ${tone(us)}`}>{us > 0 ? `+${us}` : us}</span>
              <span className={`text-right ${tone(them)}`}>{them > 0 ? `+${them}` : them}</span>
            </li>
          )
        })}
      </ol>
      {last && (
        <div className="grid grid-cols-[28px_1fr_1fr] gap-x-2 pt-2 mt-1 border-t border-gold/30 text-[13px] tabular-nums font-display font-bold">
          <span className="text-faint text-[11px] self-center">Σ</span>
          <span className="text-right gold-text">{last[`total${myTeam}`]}</span>
          <span className="text-right text-paper/85">{last[`total${theirs}`]}</span>
        </div>
      )}
    </aside>
  )
}

// Pick how the dealer shuffles. It's only for show: the server shuffles the
// cards fairly either way.
export function ShuffleSheet({ open, onClose, value, onPick }) {
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Shuffle" title="How should they shuffle?">
      <ul className="flex flex-col gap-1.5" role="radiogroup" aria-label="Shuffle">
        {SHUFFLES.map((s) => {
          const on = s.id === value
          return (
            <li key={s.id}>
              <button
                role="radio"
                aria-checked={on}
                onClick={() => onPick(s.id)}
                className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-white/5"
                style={{ background: on ? 'rgb(212 166 74 / 0.12)' : 'rgb(243 234 219 / 0.03)', border: `1px solid ${on ? 'rgb(241 210 138 / 0.55)' : 'rgb(243 234 219 / 0.07)'}` }}
              >
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold">{s.name}</span>
                  <span className="block text-[12.5px] text-faint">{s.desc}</span>
                </span>
                {on && <Check className="w-5 h-5 text-gold-hi shrink-0" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="text-[11.5px] text-faint mt-3">Starts with the next hand. After the shuffle, the player on the dealer's right cuts; when it's you, tap the deck. Just for show: the cards are always shuffled fairly by the server.</p>
      <div aria-hidden="true" style={{ height: 'var(--safe-b)' }} />
    </Sheet>
  )
}

// Pick the table sound. Tapping one switches to it right away, so you hear
// it before you close the sheet.
export function AmbienceSheet({ open, onClose, value, onPick, muted }) {
  return (
    <Sheet open={open} onClose={onClose} eyebrow="Table sound" title="Where are we playing?">
      {muted && <p className="text-[13px] text-verm-hi mb-3">Sound is off in the table menu, so you won't hear these until it's back on.</p>}
      <ul className="flex flex-col gap-1.5" role="radiogroup" aria-label="Table sound">
        {AMBIENCES.map((a) => {
          const on = a.id === value
          return (
            <li key={a.id}>
              <button
                role="radio"
                aria-checked={on}
                onClick={() => onPick(a.id)}
                className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-white/5"
                style={{ background: on ? 'rgb(212 166 74 / 0.12)' : 'rgb(243 234 219 / 0.03)', border: `1px solid ${on ? 'rgb(241 210 138 / 0.55)' : 'rgb(243 234 219 / 0.07)'}` }}
              >
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold">{a.name}</span>
                  <span className="block text-[12.5px] text-faint">{a.desc}</span>
                </span>
                {on && <Check className="w-5 h-5 text-gold-hi shrink-0" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="text-[11.5px] text-faint mt-3">Real recordings only: no music, no bells.</p>
      <div aria-hidden="true" style={{ height: 'var(--safe-b)' }} />
    </Sheet>
  )
}
