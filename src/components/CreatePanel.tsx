import { motion } from 'motion/react'
import { useState } from 'react'
import { Dices, X } from 'lucide-react'
import { IDEAS, MANTA_IDEAS, surpriseIdea, VIBES, type Vibe } from '../lib/copy'
import { imageUrl, RARITY_STYLE, type Creature } from '../lib/supabase'
import { Pupusa } from './Pupusa'

type Props = {
  initialPrompt?: string
  initialVibe?: Vibe | null
  error?: string | null
  onClose: () => void
  onSubmit: (prompt: string, vibe: Vibe | null) => void
}

const IDEA_SETS = [
  { id: 'manta', label: 'Born in Manta 🌊', ideas: MANTA_IDEAS },
  { id: 'classic', label: 'Classics', ideas: IDEAS },
] as const

/** The form only: generation runs in the world, so people can keep exploring while it cooks. */
export function CreatePanel({ initialPrompt = '', initialVibe = null, error, onClose, onSubmit }: Props) {
  const [prompt, setPrompt] = useState(initialPrompt)
  const [vibe, setVibe] = useState<Vibe | null>(initialVibe)
  const [set, setSet] = useState<(typeof IDEA_SETS)[number]['id']>('manta')
  const text = prompt.trim()
  const valid = text.length >= 3 && text.length <= 280

  return (
    <Modal onClose={onClose} label="create-title">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onSubmit(text, vibe)
        }}
      >
        <div className="flex items-center gap-3 pr-10">
          <Pupusa size={56} />
          <h2 id="create-title" className="font-display text-2xl font-black leading-tight">
            Imagine a creature. Pupusa gives it life.
          </h2>
        </div>

        <div className="relative mt-4">
          <textarea
            autoFocus
            value={prompt}
            maxLength={280}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="A tiny dragon who runs a bakery and is allergic to fire"
            aria-label="Describe your creature"
            className="w-full resize-none rounded-2xl border-3 border-coffee bg-white px-4 py-3 pb-10 text-lg font-bold outline-none placeholder:text-coffee/35"
          />
          <button
            type="button"
            onClick={() => setPrompt(surpriseIdea())}
            className="press absolute bottom-3 right-2 flex min-h-9 items-center gap-1 rounded-xl border-2 border-coffee bg-gold px-2.5 text-sm font-extrabold shadow-sticker-sm"
          >
            <Dices size={16} /> Surprise me
          </button>
        </div>
        <p className="text-right text-xs font-bold opacity-60">{text.length}/280</p>

        <div className="flex gap-1.5">
          {IDEA_SETS.map((s) => (
            <button
              type="button"
              key={s.id}
              aria-pressed={set === s.id}
              onClick={() => setSet(s.id)}
              className={`min-h-9 rounded-full px-3 text-sm font-extrabold ${set === s.id ? 'bg-coffee text-cream' : 'bg-white/70'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6">
          {IDEA_SETS.find((s) => s.id === set)!.ideas.map((idea) => (
            <button
              type="button"
              key={idea}
              onClick={() => setPrompt(idea)}
              className="min-h-10 shrink-0 rounded-full border-2 border-coffee/40 bg-white/70 px-3 py-1.5 text-sm font-bold hover:border-coffee"
            >
              {idea}
            </button>
          ))}
        </div>

        <p className="mt-4 text-sm font-extrabold">Vibe</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {VIBES.map((v) => (
            <button
              type="button"
              key={v.id}
              aria-pressed={vibe === v.id}
              onClick={() => setVibe(vibe === v.id ? null : v.id)}
              className={`min-h-10 rounded-full border-2 px-3 py-1.5 text-sm font-extrabold transition ${
                vibe === v.id ? 'border-coffee bg-pink shadow-sticker-sm' : 'border-coffee/30 bg-white/70'
              }`}
            >
              {v.emoji} {v.label}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl border-2 border-coffee bg-pink/40 px-4 py-3 text-sm font-bold">
            {error}
          </p>
        )}

        <button
          disabled={!valid}
          className="press mt-5 w-full rounded-2xl border-3 border-coffee bg-coffee px-5 py-4 font-display text-xl font-bold text-cream shadow-sticker disabled:opacity-50"
        >
          {error ? 'Try again' : 'Bring it to life'}
        </button>
        <p className="mt-2 text-center text-xs font-bold opacity-60">It takes about 40 seconds. You can keep exploring while Pupusa cooks.</p>
      </form>
    </Modal>
  )
}

export function RevealModal({ creature, onMeet, onAgain, onClose }: { creature: Creature; onMeet: () => void; onAgain: () => void; onClose: () => void }) {
  const rarity = RARITY_STYLE[creature.rarity]
  return (
    <Modal onClose={onClose} label="reveal-title">
      <div className="flex flex-col items-center text-center">
        <motion.div
          className="relative mt-2 grid h-56 w-56 place-items-center rounded-full border-3 border-coffee"
          style={{ background: rarity.bg }}
          initial={{ scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', bounce: 0.55, duration: 0.9 }}
        >
          <img src={imageUrl(creature.image_path)} alt={creature.name} className="creature-cutout h-52 w-52 object-contain" />
        </motion.div>
        <span className="mt-4 rounded-full border-2 border-coffee px-3 py-0.5 text-sm font-extrabold" style={{ background: rarity.bg }}>
          {rarity.label}
        </span>
        <h2 id="reveal-title" className="mt-2 font-display text-4xl font-black leading-none">
          {creature.name}
        </h2>
        <p className="mt-1 font-bold opacity-75">{creature.species}</p>
        <p className="mt-1 text-sm font-extrabold text-[#5c7f45]">+25 XP for bringing it to life</p>
        {creature.pupusa_says && (
          <div className="mt-4 flex items-start gap-2 text-left">
            <Pupusa size={44} />
            <p className="rounded-2xl rounded-tl-none border-2 border-coffee bg-white px-3 py-2 text-sm font-bold">{creature.pupusa_says}</p>
          </div>
        )}
        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <button onClick={onAgain} className="press min-h-12 rounded-2xl border-3 border-coffee bg-white px-4 py-3 font-display font-bold shadow-sticker-sm">
            Create another
          </button>
          <button onClick={onMeet} className="press min-h-12 rounded-2xl border-3 border-coffee bg-coffee px-4 py-3 font-display font-bold text-cream shadow-sticker-sm">
            Meet {creature.name.split(' ')[0]}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Modal({ onClose, label, children }: { onClose: () => void; label: string; children: React.ReactNode }) {
  return (
    <motion.div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-coffee/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={label}
        className="sticker relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-b-[22px] sm:p-6"
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        transition={{ type: 'spring', bounce: 0.3, duration: 0.5 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full hover:bg-beige/40">
          <X size={22} strokeWidth={3} />
        </button>
        {children}
      </motion.div>
    </motion.div>
  )
}
