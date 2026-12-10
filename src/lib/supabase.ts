import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

export type Profile = { id: string; username: string; avatar: string }

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'
export type Mood = 'idle' | 'happy' | 'excited' | 'sleepy' | 'chaotic'
export type ReactionType = 'love' | 'fire' | 'laugh'

export type Creature = {
  id: string
  creator_id: string
  name: string
  species: string
  prompt: string
  vibe: string | null
  description: string
  personality: string
  mood: Mood
  ability: string
  habitat: string
  rarity: Rarity
  pupusa_says: string | null
  image_path: string
  thumb_path: string | null
  tags: string[]
  position_x: number
  position_y: number
  love_count: number
  fire_count: number
  laugh_count: number
  popularity: number
  hp: number
  ko_until: string | null
  wins: number
  losses: number
  xp: number
  catchphrases: string[]
  created_at: string
  creator?: { username: string; avatar: string } | null
}

export type Battle = {
  id: string
  attacker_id: string
  defender_id: string
  attacker_user_id: string
  winner_id: string
  move: string
  damage: number
  knocked_out: boolean
  narration: string | null
  created_at: string
}

export const isKO = (c: Creature) => !!c.ko_until && new Date(c.ko_until).getTime() > Date.now()

/** A knockout that already ended means the creature is back to full health. */
export const currentHp = (c: Creature) => (c.ko_until && !isKO(c) ? 100 : c.hp)

/** Columns the world needs; the creator's public profile is joined in. */
export const CREATURE_SELECT = '*, creator:profiles(username, avatar)'

export const imageUrl = (path: string) => supabase.storage.from('creatures').getPublicUrl(path).data.publicUrl

/** Light image for lists and the world; the full image is for the creature card. */
export const thumbUrl = (c: Pick<Creature, 'image_path' | 'thumb_path'>) => imageUrl(c.thumb_path ?? c.image_path)

export const RARITY_STYLE: Record<Rarity, { label: string; bg: string }> = {
  common: { label: 'Common', bg: '#B8CCA4' },
  uncommon: { label: 'Uncommon', bg: '#9FD0CF' },
  rare: { label: 'Rare', bg: '#B9A6E8' },
  epic: { label: 'Epic', bg: '#F2A39C' },
  legendary: { label: 'Legendary', bg: '#F3C969' },
}

export const shareUrl = (id: string) => `${window.location.origin}/c/${id}`
