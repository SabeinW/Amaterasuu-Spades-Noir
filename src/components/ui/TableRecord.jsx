// Your record as a team with each partner (you and TSwizzle) and your
// head-to-head against each AI couple, from my_table_record() (see the
// 20261225 migration). Shown on your own profile only.
import { useEffect, useState } from 'react'
import { Swords, Users } from 'lucide-react'
import { supabase, supabaseEnabled } from '../../lib/supabase'
import { BOTS } from '../../lib/bots'
import Avatar from './Avatar'

// A team's own rating: everyone starts at 1200, +15 a win, -10 a loss.
const teamRating = (w, g) => 1200 + 15 * w - 10 * (g - w)

function Record({ wins, games }) {
  const losses = games - wins
  const pct = games ? wins / games : 0
  return (
    <div className="w-[104px] shrink-0 text-right">
      <p className="font-display font-extrabold text-[17px] tabular-nums leading-none">
        <span className="text-gold-hi">{wins}</span>
        <span className="text-faint mx-1">–</span>
        <span className="text-paper/80">{losses}</span>
      </p>
      <div className="mt-1.5 h-1 rounded-full overflow-hidden" style={{ background: 'rgb(255 138 114 / 0.35)' }} aria-hidden="true">
        <div className="h-full rounded-full" style={{ width: `${Math.round(pct * 100)}%`, background: 'var(--gold-leaf, #d4a64a)' }} />
      </div>
    </div>
  )
}

export default function TableRecord({ userId }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    if (!supabaseEnabled || !userId) return
    let live = true
    supabase.rpc('my_table_record').then(({ data: d }) => live && setData(d ?? { partners: [], rivals: [] }))
    return () => {
      live = false
    }
  }, [userId])
  if (!data || (!data.partners.length && !data.rivals.length)) return null

  // The two players of an AI couple come back as two rows; show the couple once.
  const couples = []
  for (const r of data.rivals) {
    const bot = BOTS[r.persona]
    if (!bot) continue
    const key = [r.persona, bot.partner].sort().join('+')
    const have = couples.find((c) => c.key === key)
    if (have) {
      have.games = Math.max(have.games, r.games)
      have.wins = Math.max(have.wins, r.wins)
    } else {
      // Always the same order as the cast list: Big Dre & Keisha, Malik & Jada.
      const order = Object.keys(BOTS)
      const personas = [r.persona, bot.partner].sort((a, b) => order.indexOf(a) - order.indexOf(b))
      couples.push({ key, personas, games: r.games, wins: r.wins, boss: !!bot.boss })
    }
  }
  couples.sort((a, b) => b.games - a.games)

  return (
    <div className="rounded-2xl p-4 flex flex-col gap-4" style={{ background: 'rgb(243 234 219 / 0.03)', border: '1px solid rgb(212 166 74 / 0.22)' }}>
      {data.partners.length > 0 && (
        <section>
          <p className="eyebrow flex items-center gap-1.5 mb-2">
            <Users className="w-3.5 h-3.5" /> Partners
          </p>
          <ul className="flex flex-col gap-2">
            {data.partners.slice(0, 3).map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar avatarUrl={p.avatar_url} name={p.name} size={38} />
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold truncate">With {p.name}</p>
                  <p className="text-[11.5px] text-faint tabular-nums">
                    Team rating <span className="text-gold-hi font-semibold">{teamRating(p.wins, p.games)}</span> · {p.games} game{p.games === 1 ? '' : 's'}
                  </p>
                </div>
                <Record wins={p.wins} games={p.games} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {couples.length > 0 && (
        <section>
          <p className="eyebrow flex items-center gap-1.5 mb-2">
            <Swords className="w-3.5 h-3.5" /> Rivals
          </p>
          <ul className="flex flex-col gap-2">
            {couples.map((c) => (
              <li key={c.key} className="flex items-center gap-3">
                <span className="flex shrink-0">
                  {c.personas.map((p, i) => (
                    <span key={p} style={{ marginLeft: i ? -12 : 0 }}>
                      <Avatar avatarUrl={JSON.stringify({ kind: 'art', src: `/art/avatars/ai-${p}.webp` })} name={BOTS[p]?.name} size={34} />
                    </span>
                  ))}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[14px] font-semibold truncate">
                    {c.personas.map((p) => BOTS[p]?.name).join(' & ')}
                  </p>
                  <p className="text-[11.5px] tabular-nums" style={{ color: c.boss ? '#ff8a72' : undefined }}>
                    {c.boss ? 'Boss level · ' : ''}
                    <span className="text-faint">
                      {c.wins > c.games - c.wins ? 'You lead' : c.wins < c.games - c.wins ? 'They lead' : 'All square'}
                    </span>
                  </p>
                </div>
                <Record wins={c.wins} games={c.games} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
