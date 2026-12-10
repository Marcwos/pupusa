import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Flame, Hand, Heart, Laugh, Link2, MessageCircle, Moon, Share2, Sun, Swords, X } from 'lucide-react'
import type { Interaction } from '../hooks/useWorld'
import { CREATURE_SELECT, currentHp, imageUrl, isKO, RARITY_STYLE, shareUrl, supabase, type Battle, type Creature, type ReactionType } from '../lib/supabase'
import { Pupusa } from './Pupusa'

type Props = {
  creature: Creature
  userId: string
  sleeping: boolean
  /** The viewer's own creatures, their possible fighters. */
  fighters: Creature[]
  onBattle: (b: Battle) => void
  onClose: () => void
  onInteract: (kind: Interaction) => void
  onOpen: (c: Creature) => void
}

const REACTIONS: { type: ReactionType; label: string; Icon: typeof Heart; count: (c: Creature) => number }[] = [
  { type: 'love', label: 'Love', Icon: Heart, count: (c) => c.love_count },
  { type: 'fire', label: 'Fire', Icon: Flame, count: (c) => c.fire_count },
  { type: 'laugh', label: 'Laugh', Icon: Laugh, count: (c) => c.laugh_count },
]

const ago = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

export function CreatureSheet({ creature, userId, sleeping, fighters, onBattle, onClose, onInteract, onOpen }: Props) {
  const [mine, setMine] = useState<Set<ReactionType>>(new Set())
  const [counts, setCounts] = useState<Record<ReactionType, number> | null>(null)
  const [soulmates, setSoulmates] = useState<Creature[] | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fighterId, setFighterId] = useState<string | null>(null)
  const [fighting, setFighting] = useState(false)
  const rarity = RARITY_STYLE[creature.rarity]
  const ko = isKO(creature)
  const hp = currentHp(creature)
  const isMine = creature.creator_id === userId
  const fighter = fighters.find((c) => c.id === fighterId) ?? fighters.find((c) => !isKO(c)) ?? fighters[0]

  async function pet() {
    setError(null)
    const { error } = await supabase.rpc('pet_creature', { p_creature_id: creature.id })
    if (error) return setError(error.message)
    onInteract('pet')
  }

  async function attack() {
    if (!fighter || fighting) return
    setFighting(true)
    setError(null)
    const { data, error } = await supabase.rpc('start_battle', { p_attacker_id: fighter.id, p_defender_id: creature.id })
    setFighting(false)
    if (error) return setError(error.message)
    onBattle(data as Battle)
    // Narration is a bonus: it arrives later for everyone through Realtime.
    supabase.functions.invoke('narrate-battle', { body: { battle_id: (data as Battle).id } })
  }

  useEffect(() => {
    setCounts(null)
    setSoulmates(null)
    supabase
      .from('reactions')
      .select('reaction_type')
      .eq('creature_id', creature.id)
      .eq('user_id', userId)
      .then(({ data }) => setMine(new Set((data ?? []).map((r) => r.reaction_type as ReactionType))))
    supabase
      .rpc('find_soulmates', { p_creature_id: creature.id, match_count: 4 })
      .select(CREATURE_SELECT)
      .then(({ data }) => setSoulmates((data as Creature[] | null) ?? []))
  }, [creature.id, userId])

  async function react(type: ReactionType) {
    const had = mine.has(type)
    const base = counts ?? { love: creature.love_count, fire: creature.fire_count, laugh: creature.laugh_count }
    setMine((m) => {
      const next = new Set(m)
      if (had) next.delete(type)
      else next.add(type)
      return next
    })
    setCounts({ ...base, [type]: Math.max(0, base[type] + (had ? -1 : 1)) })
    if (!had) onInteract(type)
    const { error } = await supabase.rpc('toggle_reaction', { p_creature_id: creature.id, p_type: type })
    if (error) {
      setError('That reaction got lost on the way. Try again.')
      setMine((m) => {
        const next = new Set(m)
        if (had) next.add(type)
        else next.delete(type)
        return next
      })
      setCounts(base)
    }
  }

  // Realtime updates win over the optimistic count once they arrive.
  useEffect(() => setCounts(null), [creature.love_count, creature.fire_count, creature.laugh_count])

  async function share() {
    const url = shareUrl(creature.id)
    const text = `Meet ${creature.name}, a ${creature.rarity} ${creature.species} in Pupusa 🐶`
    if (navigator.share) {
      try {
        await navigator.share({ title: creature.name, text, url })
        return
      } catch {
        /* user cancelled: fall through to copying */
      }
    }
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Meet ${creature.name} in Pupusa 🐶 ${shareUrl(creature.id)}`)}`

  return (
    <motion.aside
      role="dialog"
      aria-label={creature.name}
      className="sticker fixed inset-x-0 bottom-0 z-[1500] max-h-[82dvh] overflow-y-auto rounded-b-none p-5 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-20 sm:max-h-[calc(100dvh-6.5rem)] sm:w-[400px] sm:rounded-b-[22px]"
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ type: 'spring', bounce: 0.25, duration: 0.45 }}
    >
      <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 z-10 rounded-full bg-cream p-1 hover:bg-beige/40">
        <X size={22} strokeWidth={3} />
      </button>

      <div className="flex items-center gap-4">
        <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full border-3 border-coffee" style={{ background: rarity.bg }}>
          <img src={imageUrl(creature.image_path)} alt={creature.name} className="creature-cutout h-28 w-28 object-contain" />
        </div>
        <div className="min-w-0 pr-6">
          <span className="rounded-full border-2 border-coffee px-2 py-0.5 text-xs font-extrabold" style={{ background: rarity.bg }}>
            {rarity.label}
          </span>
          <h2 className="mt-1.5 font-display text-3xl font-black leading-none">{creature.name}</h2>
          <p className="mt-1 font-bold opacity-75">{creature.species}</p>
          <p className="mt-1 text-sm font-bold opacity-60">
            by {creature.creator?.avatar} {creature.creator?.username ?? 'someone'}, {ago(creature.created_at)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <div className="h-4 flex-1 overflow-hidden rounded-full border-2 border-coffee bg-white" aria-label={`${hp} of 100 HP`}>
          <div
            className="h-full transition-[width] duration-700"
            style={{ width: `${hp}%`, background: hp > 60 ? '#8FB07A' : hp > 30 ? '#F3C969' : '#F2A39C' }}
          />
        </div>
        <span className="shrink-0 text-sm font-extrabold tabular-nums">{ko ? 'KO 💫' : `${hp} HP`}</span>
        <span className="shrink-0 text-sm font-bold opacity-70">
          {creature.wins}W {creature.losses}L
        </span>
      </div>
      {ko && (
        <p className="mt-1 text-sm font-bold opacity-75">
          Seeing stars until {new Date(creature.ko_until!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Every pet helps it recover sooner.
        </p>
      )}

      {creature.pupusa_says && (
        <div className="mt-4 flex items-start gap-2">
          <Pupusa size={40} />
          <p className="rounded-2xl rounded-tl-none border-2 border-coffee bg-white px-3 py-2 text-sm font-bold">{creature.pupusa_says}</p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        {REACTIONS.map(({ type, label, Icon, count }) => {
          const active = mine.has(type)
          return (
            <button
              key={type}
              onClick={() => react(type)}
              aria-pressed={active}
              className={`press flex items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee px-2 py-2.5 font-extrabold shadow-sticker-sm ${
                active ? 'bg-pink' : 'bg-white'
              }`}
            >
              <Icon size={18} strokeWidth={2.75} fill={active ? 'currentColor' : 'none'} />
              {label}
              <span className="tabular-nums opacity-70">{counts?.[type] ?? count(creature)}</span>
            </button>
          )
        })}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button onClick={pet} className="press flex items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee bg-leaf px-3 py-2.5 font-extrabold shadow-sticker-sm">
          <Hand size={18} strokeWidth={2.75} /> Pet <span className="text-xs opacity-70">+HP</span>
        </button>
        {sleeping ? (
          <button onClick={() => onInteract('wakeup')} className="press flex items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee bg-gold px-3 py-2.5 font-extrabold shadow-sticker-sm">
            <Sun size={18} strokeWidth={2.75} /> Wake up
          </button>
        ) : (
          <button onClick={() => onInteract('sleep')} className="press flex items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee bg-[#C9C1E8] px-3 py-2.5 font-extrabold shadow-sticker-sm">
            <Moon size={18} strokeWidth={2.75} /> Sleep
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm font-bold text-[#a1463c]">{error}</p>}

      {!isMine && (
        <section className="mt-4 rounded-2xl border-3 border-coffee bg-[#fbe3d9] p-3">
          <h3 className="flex items-center gap-1.5 font-display text-lg font-black">
            <Swords size={18} strokeWidth={2.75} /> Chaos Duel
          </h3>
          {fighters.length === 0 ? (
            <p className="text-sm font-bold opacity-75">Create a creature to enter the arena.</p>
          ) : (
            <>
              <p className="text-sm font-bold opacity-75">Pick your fighter. Rarity helps, luck decides.</p>
              <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
                {fighters.map((m) => {
                  const down = isKO(m)
                  return (
                    <button
                      key={m.id}
                      onClick={() => setFighterId(m.id)}
                      aria-pressed={fighter?.id === m.id}
                      className={`flex shrink-0 items-center gap-1.5 rounded-xl border-2 py-1 pl-1 pr-2 text-left ${
                        fighter?.id === m.id ? 'border-coffee bg-white shadow-sticker-sm' : 'border-coffee/25 bg-white/60'
                      } ${down ? 'opacity-50' : ''}`}
                    >
                      <img src={imageUrl(m.image_path)} alt="" className="h-9 w-9 object-contain" />
                      <span>
                        <span className="block max-w-24 truncate text-sm font-extrabold leading-tight">{m.name}</span>
                        <span className="block text-xs font-bold opacity-65">{down ? 'KO 💫' : `${currentHp(m)} HP`}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
              <button
                onClick={attack}
                disabled={!fighter || fighting || ko || isKO(fighter)}
                className="press mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border-3 border-coffee bg-coffee px-3 py-2.5 font-display font-bold text-cream shadow-sticker-sm disabled:opacity-50"
              >
                <Swords size={18} /> {ko ? `${creature.name} is knocked out` : fighting ? 'Charging…' : `Attack with ${fighter?.name}`}
              </button>
            </>
          )}
        </section>
      )}

      <p className="mt-4 leading-relaxed">{creature.description}</p>
      <dl className="mt-4 space-y-2.5 text-sm">
        <Fact label="Personality" value={creature.personality} />
        <Fact label="Special ability" value={creature.ability} />
        <Fact label="Habitat" value={creature.habitat} />
        <Fact label="Mood" value={sleeping ? 'asleep' : creature.mood} />
        <Fact label="Born from" value={`“${creature.prompt}”`} />
      </dl>
      {creature.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {creature.tags.map((t) => (
            <span key={t} className="rounded-full bg-beige/50 px-2.5 py-0.5 text-xs font-extrabold">
              #{t}
            </span>
          ))}
        </div>
      )}

      <div className="mt-5 grid grid-cols-3 gap-2">
        <button onClick={share} className="press col-span-2 flex items-center justify-center gap-2 rounded-2xl border-3 border-coffee bg-coffee px-3 py-2.5 font-display font-bold text-cream shadow-sticker-sm">
          {copied ? <Link2 size={18} /> : <Share2 size={18} />} {copied ? 'Link copied' : 'Share'}
        </button>
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="press flex items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee bg-[#9fd8a8] px-3 py-2.5 font-display font-bold shadow-sticker-sm"
        >
          <MessageCircle size={18} /> WhatsApp
        </a>
      </div>

      <section className="mt-6">
        <h3 className="font-display text-xl font-black">Soulmates</h3>
        <p className="text-sm font-bold opacity-65">Creatures with a similar soul, matched by personality and story.</p>
        {soulmates === null ? (
          <p className="mt-3 text-sm font-bold opacity-60">Pupusa is sniffing around…</p>
        ) : soulmates.length === 0 ? (
          <p className="mt-3 text-sm font-bold opacity-60">No soulmates yet. Create a creature that would get along with this one.</p>
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {soulmates.map((s) => (
              <button key={s.id} onClick={() => onOpen(s)} className="flex items-center gap-2 rounded-2xl border-2 border-coffee/30 bg-white/70 p-2 text-left hover:border-coffee">
                <img src={imageUrl(s.image_path)} alt="" className="h-12 w-12 shrink-0 object-contain" />
                <span className="min-w-0">
                  <span className="block truncate font-display font-bold leading-tight">{s.name}</span>
                  <span className="block truncate text-xs font-bold opacity-60">{s.species}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </motion.aside>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-extrabold opacity-60">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  )
}
