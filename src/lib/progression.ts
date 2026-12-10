// Display catalog for progression. The rules and rewards live in Postgres
// (grant_xp, unlock_achievement); keep the XP values below in sync with them.

export const LEVELS = [
  { level: 1, min: 0, title: 'New Explorer' },
  { level: 2, min: 60, title: 'Creature Friend' },
  { level: 3, min: 180, title: 'Wild Discoverer' },
  { level: 4, min: 400, title: 'Chaos Keeper' },
  { level: 5, min: 800, title: 'Pupusa Guardian' },
] as const

export function levelFor(xp: number) {
  let i = 0
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].min) i++
  const current = LEVELS[i]
  const next = LEVELS[i + 1]
  const progress = next ? (xp - current.min) / (next.min - current.min) : 1
  return { ...current, next, progress, xp }
}

/** Cosmetic creature level: it never changes duel odds. */
export const creatureLevel = (xp: number) => 1 + Math.floor(xp / 60)

export const ACHIEVEMENTS: Record<string, { emoji: string; title: string; description: string; xp: number }> = {
  first_creature: { emoji: '🥚', title: 'First Creature', description: 'Bring your first creature to life.', xp: 10 },
  chaos_creator: { emoji: '🌀', title: 'Chaos Creator', description: 'Create three different creatures.', xp: 30 },
  first_duel: { emoji: '⚔️', title: 'First Duel', description: 'Fight your first friendly duel.', xp: 15 },
  animal_friend: { emoji: '🤝', title: 'Animal Friend', description: 'Discover five creatures made by others.', xp: 20 },
  coastal_explorer: { emoji: '🏖️', title: 'Coastal Explorer', description: 'Visit Murciélago Bay.', xp: 10 },
  into_the_wild: { emoji: '🌳', title: 'Into the Wild', description: 'Visit Pacoche Forest.', xp: 10 },
  soulmate_found: { emoji: '💞', title: 'Soulmate Found', description: 'Find the soulmates of a creature.', xp: 15 },
  pupusa_approved: { emoji: '🏅', title: 'Pupusa Approved', description: 'Win three duels with your creatures.', xp: 40 },
}
