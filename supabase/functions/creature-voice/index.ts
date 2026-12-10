// creature-voice: returns a creature's catchphrases. Creatures born before the
// voice feature get theirs generated once and cached in the row; after that it
// never calls the AI again for that creature.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aiConfigured, generateCatchphrases } from '../_shared/ai.ts'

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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!auth.user) return json({ error: 'Enter the world first.' }, 401)

  const body = await req.json().catch(() => ({}))
  const id = typeof body?.creature_id === 'string' ? body.creature_id : null
  if (!id) return json({ error: 'creature_id is required.' }, 400)

  const { data: c } = await admin
    .from('creatures')
    .select('id, name, species, personality, description, mood, ability, habitat, catchphrases')
    .eq('id', id)
    .maybeSingle()
  if (!c) return json({ error: 'Creature not found.' }, 404)
  if (c.catchphrases?.length) return json({ catchphrases: c.catchphrases })
  if (!aiConfigured) return json({ error: 'Voices are not configured.' }, 503)

  const facts = [
    `Name: ${clip(c.name, 60)}`,
    `Species: ${clip(c.species, 80)}`,
    `Personality: ${clip(c.personality, 200)}`,
    `Description: ${clip(c.description, 400)}`,
    `Mood: ${c.mood}`,
    `Ability: ${clip(c.ability, 160)}`,
    `Habitat: ${clip(c.habitat, 120)}`,
  ].join('\n')

  try {
    const lines = (await generateCatchphrases(facts)).map((l) => clip(l, 120)).filter(Boolean)
    // Only the first request stores lines; concurrent ones read the stored version.
    await admin.from('creatures').update({ catchphrases: lines }).eq('id', id).eq('catchphrases', '{}')
    const { data: stored } = await admin.from('creatures').select('catchphrases').eq('id', id).single()
    return json({ catchphrases: stored?.catchphrases?.length ? stored.catchphrases : lines })
  } catch (err) {
    console.error('voice failed', err)
    return json({ error: 'This creature is shy right now.' }, 502)
  }
})
