// generate-creature: validates the request, enforces limits, asks the AI for
// an identity and an image, stores the image, and publishes the creature.
// A creature row is only inserted once every step succeeded.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { aiConfigured, embed, generateIdentity, generateImage, MOODS, ProviderError } from '../_shared/ai.ts'
import { cutout } from './cutout.ts'

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const VIBES = ['adorable', 'fantasy', 'chaotic', 'cosmic', 'wild', 'cyberpunk', 'mysterious', 'coastal', 'tropical']
const RARITY_WEIGHTS: [string, number][] = [
  ['common', 44],
  ['uncommon', 28],
  ['rare', 16],
  ['epic', 9],
  ['legendary', 3],
]
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const clip = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function rollRarity() {
  let roll = Math.random() * 100
  for (const [rarity, weight] of RARITY_WEIGHTS) {
    roll -= weight
    if (roll < 0) return rarity
  }
  return 'common'
}

function sniffImage(bytes: Uint8Array) {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { contentType: 'image/webp', ext: 'webp' }
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG') return { contentType: 'image/png', ext: 'png' }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return { contentType: 'image/jpeg', ext: 'jpg' }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  const user = auth.user
  if (!user) return json({ error: 'Pupusa does not know you yet. Enter the world first.' }, 401)

  let body: { prompt?: unknown; vibe?: unknown }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'The request body must be JSON.' }, 400)
  }
  const prompt = clip(body.prompt, 400)
  const vibe = typeof body.vibe === 'string' && VIBES.includes(body.vibe) ? body.vibe : null
  if (prompt.length < 3 || prompt.length > 280) {
    return json({ error: 'Describe your creature in 3 to 280 characters.' }, 400)
  }
  if (!aiConfigured) return json({ error: 'The creature lab is closed: the AI provider is not configured yet.' }, 503)

  const { data: requestId, error: limitError } = await admin.rpc('start_generation', {
    p_user_id: user.id,
    p_prompt: prompt,
    p_vibe: vibe,
  })
  if (limitError) {
    const isLimit = limitError.code === 'P0001'
    if (!isLimit) console.error('start_generation', limitError)
    return json({ error: isLimit ? limitError.message : 'Pupusa could not register your request.' }, isLimit ? 429 : 500)
  }

  const setStatus = (status: string, extra: Record<string, unknown> = {}) =>
    admin.from('generation_requests').update({ status, ...extra }).eq('id', requestId)

  await setStatus('processing')
  const creatureId = crypto.randomUUID()
  const uploaded: string[] = []

  try {
    const rarity = rollRarity()
    const identity = await generateIdentity(prompt, vibe, rarity)
    if (!identity.safe) {
      await setStatus('failed', { error_message: 'moderation: unsafe idea' })
      return json({ error: 'Pupusa sniffed that idea and said no. Keep the chaos adorable.' }, 422)
    }

    let image = await generateImage(clip(identity.visual_description, 900), vibe)
    let thumb: Uint8Array | null = null
    try {
      const cut = await cutout(image)
      image = cut.full
      thumb = cut.thumb
    } catch (err) {
      console.error('cutout failed, publishing the original image', err)
    }
    const format = sniffImage(image)
    if (!format || image.byteLength > MAX_IMAGE_BYTES) throw new Error(`Invalid image (${image.byteLength} bytes)`)

    const path = `${user.id}/${creatureId}.${format.ext}`
    const { error: uploadError } = await admin.storage
      .from('creatures')
      .upload(path, image, { contentType: format.contentType, cacheControl: '31536000', upsert: false })
    if (uploadError) throw uploadError
    uploaded.push(path)

    let thumbPath: string | null = null
    if (thumb) {
      const candidate = `thumbs/${creatureId}.png`
      const { error: thumbError } = await admin.storage
        .from('creatures')
        .upload(candidate, thumb, { contentType: 'image/png', cacheControl: '31536000', upsert: false })
      if (thumbError) console.error('thumbnail upload', thumbError)
      else {
        thumbPath = candidate
        uploaded.push(candidate)
      }
    }

    const tags = (Array.isArray(identity.tags) ? identity.tags : [])
      .map((t) => clip(t, 24).toLowerCase())
      .filter(Boolean)
      .slice(0, 5)

    const { data: creature, error: insertError } = await admin
      .from('creatures')
      .insert({
        id: creatureId,
        creator_id: user.id,
        prompt,
        vibe,
        rarity,
        image_path: path,
        thumb_path: thumbPath,
        name: clip(identity.name, 60) || 'Mystery Critter',
        species: clip(identity.species, 80) || 'Unknown species',
        description: clip(identity.description, 400),
        personality: clip(identity.personality, 200),
        mood: MOODS.includes(identity.mood) ? identity.mood : 'idle',
        ability: clip(identity.ability, 160),
        habitat: clip(identity.habitat, 120),
        pupusa_says: clip(identity.pupusa_says, 160) || null,
        catchphrases: (Array.isArray(identity.catchphrases) ? identity.catchphrases : []).map((l) => clip(l, 120)).filter(Boolean).slice(0, 3),
        tags,
      })
      .select('*, creator:profiles(username, avatar)')
      .single()
    if (insertError) throw insertError

    await setStatus('completed', { creature_id: creatureId })

    // Soulmates are a bonus: embedding failures never block publishing.
    const text = [creature.name, creature.species, creature.personality, creature.description, creature.ability, creature.habitat, tags.join(', ')].join('. ')
    EdgeRuntime.waitUntil(
      embed(text)
        .then((vector) => admin.from('creature_embeddings').insert({ creature_id: creatureId, embedding: JSON.stringify(vector) }))
        .then(({ error }) => error && console.error('embedding insert', error))
        .catch((err) => console.error('embedding', err)),
    )

    return json({ creature })
  } catch (err) {
    console.error('generation failed', err)
    if (uploaded.length) await admin.storage.from('creatures').remove(uploaded)
    await setStatus('failed', { error_message: clip(err instanceof Error ? err.message : err, 500) })
    const refused = err instanceof ProviderError && /moderation|safety|content_policy|blocked/i.test(err.message)
    return json(
      {
        error: refused
          ? 'Pupusa’s art department refused to paint that one. Try a friendlier idea.'
          : 'Pupusa tripped over the cables while painting. Try again in a moment.',
      },
      refused ? 422 : 502,
    )
  }
})
