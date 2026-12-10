import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { COOKING_LINES, IDEAS, VIBES, type Vibe } from '../lib/copy'
import { imageUrl, RARITY_STYLE, supabase, type Creature } from '../lib/supabase'
import { Pupusa } from './Pupusa'

type Props = { onClose: () => void; onCreated: (c: Creature) => void; onMeet: (c: Creature) => void }

export function CreatePanel({ onClose, onCreated, onMeet }: Props) {
  const [prompt, setPrompt] = useState('')
  const [vibe, setVibe] = useState<Vibe | null>(null)
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Creature | null>(null)

  useEffect(() => {
    if (!busy) return
    const t = setInterval(() => setLine((l) => (l + 1) % COOKING_LINES.length), 2600)
    return () => clearInterval(t)
  }, [busy])

  const text = prompt.trim()
  const valid = text.length >= 3 && text.length <= 280

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    setLine(0)
    const { data, error } = await supabase.functions.invoke<{ creature: Creature }>('generate-creature', {
      body: { prompt: text, vibe },
    })
    setBusy(false)
    if (error || !data?.creature) {
      let message = 'Pupusa lost the connection to the creature lab. Check your internet and try again.'
      try {
        const body = await (error as { context?: Response }).context?.json()
        if (body?.error) message = body.error
      } catch {
        /* keep the default message */
      }
      setError(message)
      return
    }
    setResult(data.creature)
    onCreated(data.creature)
  }

  return (
    <motion.div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-coffee/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => !busy && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-title"
        className="sticker relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-5 sm:rounded-b-[22px] sm:p-6"
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        transition={{ type: 'spring', bounce: 0.3, duration: 0.5 }}
        onClick={(e) => e.stopPropagation()}
      >
        {!busy && (
          <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-full p-1 hover:bg-beige/40">
            <X size={22} strokeWidth={3} />
          </button>
        )}

        <AnimatePresence mode="wait">
          {result ? (
            <Reveal key="reveal" creature={result} onMeet={() => onMeet(result)} onAgain={() => { setResult(null); setPrompt('') }} />
          ) : busy ? (
            <motion.div key="busy" className="flex flex-col items-center py-8 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div animate={{ y: [0, -16, 0], rotate: [-6, 6, -6] }} transition={{ duration: 0.9, repeat: Infinity }}>
                <Pupusa size={120} />
              </motion.div>
              <AnimatePresence mode="wait">
                <motion.p
                  key={line}
                  className="mt-4 min-h-14 max-w-xs font-display text-xl font-bold"
                  initial={{ y: 8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -8, opacity: 0 }}
                  aria-live="polite"
                >
                  {COOKING_LINES[line]}
                </motion.p>
              </AnimatePresence>
              <div className="mt-4 h-3 w-56 overflow-hidden rounded-full border-2 border-coffee bg-white">
                <motion.div
                  className="h-full w-1/3 rounded-full bg-pink"
                  animate={{ x: ['-100%', '300%'] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                />
              </div>
              <p className="mt-3 text-sm font-bold opacity-70">Writing a personality and painting a portrait. About 20 seconds.</p>
            </motion.div>
          ) : (
            <motion.form key="form" onSubmit={create} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="flex items-center gap-3 pr-8">
                <Pupusa size={56} />
                <h2 id="create-title" className="font-display text-2xl font-black leading-tight">
                  What should Pupusa bring to life?
                </h2>
              </div>

              <textarea
                autoFocus
                value={prompt}
                maxLength={280}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="A tiny dragon who runs a bakery and is allergic to fire"
                aria-label="Describe your creature"
                className="mt-4 w-full resize-none rounded-2xl border-3 border-coffee bg-white px-4 py-3 text-lg font-bold outline-none placeholder:text-coffee/35"
              />
              <p className="text-right text-xs font-bold opacity-60">{text.length}/280</p>

              <p className="text-sm font-extrabold">Need a spark?</p>
              <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1 sm:-mx-6 sm:px-6">
                {IDEAS.map((idea) => (
                  <button
                    type="button"
                    key={idea}
                    onClick={() => setPrompt(idea)}
                    className="shrink-0 rounded-full border-2 border-coffee/40 bg-white/70 px-3 py-1.5 text-sm font-bold hover:border-coffee"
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
                    className={`rounded-full border-2 px-3 py-1.5 text-sm font-extrabold transition ${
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
                Bring it to life
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  )
}

function Reveal({ creature, onMeet, onAgain }: { creature: Creature; onMeet: () => void; onAgain: () => void }) {
  const rarity = RARITY_STYLE[creature.rarity]
  return (
    <motion.div className="flex flex-col items-center text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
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
      <h2 className="mt-2 font-display text-4xl font-black leading-none">{creature.name}</h2>
      <p className="mt-1 font-bold opacity-75">{creature.species}</p>
      {creature.pupusa_says && (
        <div className="mt-4 flex items-start gap-2 text-left">
          <Pupusa size={44} />
          <p className="rounded-2xl rounded-tl-none border-2 border-coffee bg-white px-3 py-2 text-sm font-bold">{creature.pupusa_says}</p>
        </div>
      )}
      <div className="mt-6 grid w-full grid-cols-2 gap-3">
        <button onClick={onAgain} className="press rounded-2xl border-3 border-coffee bg-white px-4 py-3 font-display font-bold shadow-sticker-sm">
          Create another
        </button>
        <button onClick={onMeet} className="press rounded-2xl border-3 border-coffee bg-coffee px-4 py-3 font-display font-bold text-cream shadow-sticker-sm">
          Meet {creature.name.split(' ')[0]}
        </button>
      </div>
    </motion.div>
  )
}
