// narrate-battle: Pupusa comments on a duel that start_battle already decided.
// Narration is decoration: it never changes the outcome and may fail silently.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aiConfigured, narrateBattle } from '../_shared/ai.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const clip = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

type Fighter = { id: string; name: string; species: string; personality: string; ability: string }
const describe = (c: Fighter) => `${clip(c.name, 60)}, ${clip(c.species, 80)}. Personality: ${clip(c.personality, 200)}. Ability: ${clip(c.ability, 160)}`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!auth.user) return json({ error: 'Enter the world first.' }, 401)

  const body = await req.json().catch(() => ({}))
  const battleId = typeof body?.battle_id === 'string' ? body.battle_id : null
  if (!battleId) return json({ error: 'battle_id is required.' }, 400)
  if (!aiConfigured) return json({ error: 'Narration is not configured.' }, 503)

  const { data: b } = await admin
    .from('battles')
    .select(
      'id, move, damage, knocked_out, narration, created_at, winner_id, ' +
        'attacker:creatures!battles_attacker_id_fkey(id, name, species, personality, ability), ' +
        'defender:creatures!battles_defender_id_fkey(id, name, species, personality, ability)',
    )
    .eq('id', battleId)
    .maybeSingle()
  if (!b) return json({ error: 'Battle not found.' }, 404)

  const battle = b as unknown as {
    id: string; move: string; damage: number; knocked_out: boolean; narration: string | null
    created_at: string; winner_id: string; attacker: Fighter; defender: Fighter
  }
  // Only fresh, unnarrated duels: one AI call per battle at most.
  if (battle.narration || Date.now() - new Date(battle.created_at).getTime() > 120_000) {
    return json({ narration: battle.narration })
  }

  const attackerWon = battle.winner_id === battle.attacker.id
  const [winner, loser] = attackerWon ? [battle.attacker, battle.defender] : [battle.defender, battle.attacker]
  const facts = [
    `Attacker: ${describe(battle.attacker)}`,
    `Defender: ${describe(battle.defender)}`,
    `Move used by the attacker: ${battle.move}`,
    `Winner: ${winner.name}`,
    `Loser: ${loser.name}, lost ${battle.damage} HP${battle.knocked_out ? ' and is knocked out (seeing stars)' : ''}`,
  ].join('\n')

  try {
    const narration = clip(await narrateBattle(facts), 280)
    await admin.from('battles').update({ narration }).eq('id', battle.id).is('narration', null)
    return json({ narration })
  } catch (err) {
    console.error('narration failed', err)
    return json({ error: 'Pupusa lost its voice.' }, 502)
  }
})
