export const COOKING_LINES = [
  'Cooking something adorable...',
  'Pupusa is questioning your imagination.',
  'A little chaos is being created.',
  'This creature might be illegal in another universe.',
  'Sketching whiskers. Or tentacles. Hard to say.',
  'Negotiating with the laws of biology.',
  'Adding an unreasonable amount of fluff.',
]

export const PUPUSA_QUIPS = [
  'I am the host. I am also the snack inspector.',
  'Touch a creature. They like it. Probably.',
  'This world runs on chaos and belly rubs.',
  'Every creature here was somebody’s weird idea. I respect that.',
  'Make something. I dare you.',
  'No, you cannot adopt me. I adopted you.',
]

export const VIBES = [
  { id: 'adorable', label: 'Adorable', emoji: '🧸' },
  { id: 'fantasy', label: 'Fantasy', emoji: '🐉' },
  { id: 'chaotic', label: 'Chaotic', emoji: '🌀' },
  { id: 'cosmic', label: 'Cosmic', emoji: '🪐' },
  { id: 'wild', label: 'Wild', emoji: '🌿' },
  { id: 'cyberpunk', label: 'Cyberpunk', emoji: '🔌' },
  { id: 'mysterious', label: 'Mysterious', emoji: '🔮' },
] as const

export type Vibe = (typeof VIBES)[number]['id']

export const IDEAS = [
  'A samurai capybara guarding an enchanted forest',
  'An astronaut axolotl who lives on Saturn',
  'A businessman penguin obsessed with coffee',
  'A vampire cat who is afraid of the dark',
  'A philosopher frog living inside a library',
  'A hybrid of a dragon and a tortoise',
]

export const AVATARS = ['🐶', '🐱', '🦊', '🐸', '🐼', '🦄', '🐙', '🦖', '🐧', '🦦', '🐨', '🐝']

export const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]
