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
  'Welcome to the cutest chaos on the Pacific coast.',
  'The ocean is peaceful. Your creatures are not.',
  'Manta has never seen anything this weird. I love it.',
  'Even the capybaras are impressed.',
  'Drag to explore. Pinch or scroll to zoom. Bark if lost.',
  'That last duel deserves a snack. Every duel deserves a snack.',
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
  { id: 'coastal', label: 'Coastal', emoji: '🐚' },
  { id: 'tropical', label: 'Tropical', emoji: '🌴' },
] as const

export type Vibe = (typeof VIBES)[number]['id']

export const MANTA_IDEAS = [
  'A pirate pelican who guards the port of Manta',
  'A surfer sea turtle who lives in Murciélago Bay',
  'A fisherman pug wearing a paja toquilla hat',
  'A howler monkey explorer from Pacoche forest',
  'A businessman crab who sells coconuts on the beach',
  'An astronaut manta ray',
]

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

const SURPRISE = {
  who: ['capybara', 'axolotl', 'pelican', 'sea turtle', 'howler monkey', 'hedgehog', 'octopus', 'frog', 'sloth', 'crab', 'penguin', 'red panda', 'iguana', 'manta ray'],
  role: ['detective', 'pastry chef', 'lighthouse keeper', 'DJ', 'astronaut', 'librarian', 'surf instructor', 'wizard', 'mail carrier', 'pirate', 'yoga teacher', 'street musician'],
  twist: [
    'who is afraid of seagulls',
    'with a jetpack made of coconuts',
    'who only speaks in rhymes',
    'obsessed with collecting seashells',
    'who naps during every emergency',
    'that glows when it hears salsa music',
    'who sells ceviche at sunset',
    'with a tiny paja toquilla hat',
  ],
}

/** A random idea built locally: no AI call. */
export const surpriseIdea = () => {
  const who = pick(SURPRISE.who)
  return `${/^[aeiou]/.test(who) ? 'An' : 'A'} ${who} ${pick(SURPRISE.role)} ${pick(SURPRISE.twist)}`
}
