// Tries each leaderboard cheat and nuisance from the December review against
// the LOCAL stack and checks it's blocked, and that normal play still works.
//   node scripts/test-cheats.mjs
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import { KEY, URL, emailFor, usernameFor, PROD } from './test-target.mjs'

if (PROD) throw new Error('Local stack only.')
const service = execSync('npx -y supabase@latest status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/^SERVICE_ROLE_KEY="?([^"\n]+)"?/m)[1]
const admin = createClient(URL, service, { auth: { persistSession: false } })
let failures = 0
const check = (cond, msg) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} — ${msg}`)
  if (!cond) failures++
}

async function person(label) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } })
  const email = emailFor(label)
  const { data, error } = await client.auth.signUp({ email, password: 'test-password-123' })
  if (error) throw error
  await client.from('profiles').insert({ id: data.user.id, email, username: usernameFor(label) })
  const call = (fn) => async (body) => {
    const { data: res, error: err } = await client.functions.invoke(fn, { body })
    if (err) {
      const e = new Error((await err.context.json().catch(() => ({}))).error ?? err.message)
      e.status = err.context?.status
      throw e
    }
    return res
  }
  return { client, id: data.user.id, game: call('game'), bots: call('bots') }
}
const status = (p) => p.then(() => 200, (e) => e.status ?? 500)
const xpOf = async (id) => (await admin.from('profiles').select('xp, wins, elo_rating').eq('id', id).single()).data

const [cheat, victim, friend, stranger] = await Promise.all(['cheat', 'victim', 'friend', 'stranger'].map(person))

// 1. Achievements: inserting the same badge in a loop pays once.
const before = await xpOf(cheat.id)
for (let i = 0; i < 20; i++) await cheat.client.from('achievements').insert({ user_id: cheat.id, badge_name: 'first_win', description: 'x' })
const afterSame = await xpOf(cheat.id)
check(afterSame.xp - before.xp === 25, `the same badge 20 times pays 25 XP once (got ${afterSame.xp - before.xp})`)
for (let i = 0; i < 30; i++) await cheat.client.from('achievements').insert({ user_id: cheat.id, badge_name: `fake_${i}`, description: 'x' })
const afterMany = await xpOf(cheat.id)
check(afterMany.xp - before.xp <= 16 * 25, `30 different badges pay at most 15 a day (got ${(afterMany.xp - before.xp) / 25} paid)`)

// 2. Practice results: a one-hand "win" is refused; spam is refused.
const p1 = await cheat.client.rpc('record_practice_result', { p_won: true, p_your: 80, p_opp: -40, p_rounds: 1 })
check(!!p1.error, 'a 1-hand practice win is refused')
const p2 = await victim.client.rpc('record_practice_result', { p_won: true, p_your: 520, p_opp: 310, p_rounds: 9 })
check(!p2.error, `a real-looking practice win counts (${p2.error?.message ?? 'ok'})`)
const p3 = await victim.client.rpc('record_practice_result', { p_won: true, p_your: 530, p_opp: 300, p_rounds: 9 })
check(!!p3.error, 'a second practice result a minute later is refused')
const p4 = await friend.client.rpc('record_practice_result', { p_won: true, p_your: 100, p_opp: 400, p_rounds: 9 })
check(!!p4.error, 'a "win" with the lower score is refused')

// 3. Friends: you can't make yourself someone's friend.
const fake = await cheat.client.from('friends').insert({ user_id: cheat.id, friend_id: victim.id, status: 'accepted' })
check(!!fake.error, 'a friend request can\'t arrive already accepted')
const real = await cheat.client.from('friends').insert({ user_id: cheat.id, friend_id: victim.id, status: 'pending' }).select('id').single()
check(!real.error, 'a normal friend request still works')
const selfAccept = await cheat.client.from('friends').update({ status: 'accepted' }).eq('id', real.data?.id).select('id')
check(!selfAccept.data?.length, 'you can\'t accept your own request')
const accept = await victim.client.from('friends').update({ status: 'accepted' }).eq('id', real.data?.id).select('id')
check(accept.data?.length === 1, 'the person asked can accept it')
const inv = await cheat.client.from('table_invites').insert({ from_user: cheat.id, to_user: stranger.id, room_code: '1234' })
check(!!inv.error, 'no invites to people who aren\'t your friends')
const { data: bots } = await admin.from('bot_accounts').select('id, persona')
const botReq = await friend.client.from('friends').insert({ user_id: friend.id, friend_id: bots[0].id, status: 'pending' }).select('status').single()
check(botReq.data?.status === 'accepted', 'AI players still accept straight away')

// 4. Rooms: a running game is hidden from strangers, and they can't sit in.
const f2 = await friend.client.from('friends').insert({ user_id: friend.id, friend_id: victim.id, status: 'pending' }).select('id').single()
await victim.client.from('friends').update({ status: 'accepted' }).eq('id', f2.data.id)
const { room } = await victim.game({ action: 'create', name: 'Victim', rules: {} })
const open = await stranger.client.from('rooms').select('id').eq('id', room.id)
check(open.data?.length === 1, 'an open table shows in the lobby')
await victim.game({ action: 'start', roomId: room.id })
const hidden = await stranger.client.from('rooms').select('id').eq('id', room.id)
check(hidden.data?.length === 0, 'a game in progress is hidden from strangers')
const seen = await victim.client.from('rooms').select('id').eq('id', room.id)
check(seen.data?.length === 1, '…but not from the people playing it')
check((await status(stranger.game({ action: 'join', code: room.code, name: 'Stranger' }))) === 403, 'a stranger with the code can\'t sit in mid-game')
check((await status(friend.game({ action: 'join', code: room.code, name: 'Friend' }))) === 200, 'a friend of someone at the table can')

// 5. A one-hand game isn't rated.
const { room: quick } = await cheat.game({ action: 'create', name: 'Cheat', rules: { losingScore: 10000 } })
check(quick.settings.losingScore <= -50, `a losing score above zero is clamped (${quick.settings.losingScore})`)
const { room: short } = await cheat.game({ action: 'create', name: 'Cheat', rules: { winScore: 50 } })
const closed = (await admin.from('rooms').select('status').eq('id', quick.id).single()).data
check(closed.status === 'closed', 'making a new table closes your other open one')
await cheat.game({ action: 'start', roomId: short.id })
const s0 = await xpOf(cheat.id)
for (let guard = 0; guard < 300; guard++) {
  const pub = (await admin.from('rooms').select('game_state').eq('id', short.id).single()).data.game_state
  if (pub.phase === 'game_over') break
  if (pub.phase === 'round_over') {
    await cheat.game({ action: 'act', roomId: short.id, move: { type: 'ready' } })
    continue
  }
  if (pub.turn !== 0) continue
  const { data: hand } = await cheat.client.rpc('get_my_hand', { p_room_id: short.id })
  const { estimateBid, minimumBid, botCard } = await import('../supabase/functions/_shared/engine.js')
  const move = pub.phase === 'bidding' ? { type: 'bid', bid: Math.max(minimumBid(pub, 0, pub.rules), estimateBid(hand, pub.rules.jokers)) } : { type: 'play', card: botCard(hand, 0, pub, pub.rules).id }
  await cheat.game({ action: 'act', roomId: short.id, move })
}
const s1 = await xpOf(cheat.id)
const over = (await admin.from('rooms').select('game_state').eq('id', short.id).single()).data.game_state.phase
check(over === 'game_over', 'the 50-point game still plays to the end')
check(s1.wins === s0.wins && s1.elo_rating === s0.elo_rating, `…but adds no win or rating (wins ${s0.wins}→${s1.wins})`)

// 6. AI players say hi once per table.
await friend.game({ action: 'leave', roomId: room.id }).catch(() => {})
const { room: t } = await friend.game({ action: 'create', name: 'Friend', rules: {} })
await friend.game({ action: 'add_bot', roomId: t.id, botId: bots[0].id })
const hi1 = await friend.bots({ roomId: t.id, trigger: 'joined', botId: bots[0].id })
const hi2 = await friend.bots({ roomId: t.id, trigger: 'joined', botId: bots[0].id })
check(hi1.replies?.length === 1 && hi2.replies?.length === 0, `the same bot says hi once (${hi1.replies?.length}, ${hi2.replies?.length})`)
const bad = await friend.bots({ roomId: t.id, trigger: 'moment', event: { type: 'cut', seat: 1, trick: '1,status.eq.x' } }).then(() => 200, (e) => e.status)
check(bad === 200, 'a junk trick number is ignored, not an error')

console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
