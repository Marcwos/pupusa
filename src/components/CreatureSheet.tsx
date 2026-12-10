import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Flame, Hand, Heart, Laugh, Link2, LocateFixed, MessageCircle, MessageSquareQuote, Moon, Search, Share2, Sun, Swords, X } from 'lucide-react'
import type { Interaction } from '../hooks/useWorld'
import { creatureLevel } from '../lib/progression'
import { CREATURE_SELECT, currentHp, imageUrl, isKO, RARITY_STYLE, shareUrl, supabase, type Battle, type Creature, type ReactionType } from '../lib/supabase'
import { Pupusa } from './Pupusa'
import type { ToastInput } from './Toasts'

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
  onLocate: () => void
  onSay: (text: string) => void
  onPatch: (patch: Partial<Creature>) => void
  notify: (t: ToastInput) => void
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

/** Real affinity from shared tags; never invented. */
function affinity(a: Creature, b: Creature) {
  const shared = a.tags.filter((t) => b.tags.includes(t))
  return shared.length ? `Both share ${shared.map((t) => `#${t}`).join(' ')}` : 'A kindred soul in personality and story'
}

export function CreatureSheet(props: Props) {
  const { creature, userId, sleeping, fighters, onBattle, onClose, onInteract, onOpen, onLocate, onSay, onPatch, notify } = props
  const [mine, setMine] = useState<Set<ReactionType>>(new Set())
  const [counts, setCounts] = useState<Record<ReactionType, number> | null>(null)
  const [soulmates, setSoulmates] = useState<Creature[] | 'searching' | null>(null)
  const [line, setLine] = useState<string | null>(null)
  const [talking, setTalking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fighterId, setFighterId] = useState<string | null>(null)
  const [fighting, setFighting] = useState(false)
  const rarity = RARITY_STYLE[creature.rarity]
  const ko = isKO(creature)
  const hp = currentHp(creature)
  const isMine = creature.creator_id === userId
  const level = creatureLevel(creature.xp ?? 0)
  const levelProgress = ((creature.xp ?? 0) % 60) / 60
  const fighter = fighters.find((c) => c.id === fighterId) ?? fighters.find((c) => !isKO(c)) ?? fighters[0]

  useEffect(() => {
    setCounts(null)
    setSoulmates(null)
    setLine(null)
    setError(null)
    supabase
      .from('reactions')
      .select('reaction_type')
      .eq('creature_id', creature.id)
      .eq('user_id', userId)
      .then(({ data }) => setMine(new Set((data ?? []).map((r) => r.reaction_type as ReactionType))))
    if (creature.creator_id !== userId) {
      supabase.rpc('discover_creature', { p_creature_id: creature.id }).then(({ data }) => {
        if (data) notify({ emoji: '📖', title: `New discovery: ${creature.name}`, body: '+5 XP, added to your Journal', tone: 'success' })
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creature.id, userId])

  // Realtime updates win over the optimistic count once they arrive.
  useEffect(() => setCounts(null), [creature.love_count, creature.fire_count, creature.laugh_count])

  async function react(type: ReactionType) {
    const had = mine.has(type)
    const base = counts ?? { love: creature.love_count, fire: creature.fire_count, laugh: creature.laugh_count }
    const flip = (m: Set<ReactionType>, add: boolean) => {
      const next = new Set(m)
      if (add) next.add(type)
      else next.delete(type)
      return next
    }
    setMine((m) => flip(m, !had))
    setCounts({ ...base, [type]: Math.max(0, base[type] + (had ? -1 : 1)) })
    if (!had) onInteract(type)
    const { error } = await supabase.rpc('toggle_reaction', { p_creature_id: creature.id, p_type: type })
    if (error) {
      setError('That reaction got lost on the way. Try again.')
      setMine((m) => flip(m, had))
      setCounts(base)
    }
  }

  async function pet() {
    setError(null)
    const { error } = await supabase.rpc('pet_creature', { p_creature_id: creature.id })
    if (error) return setError(error.message)
    onInteract('pet')
  }

  async function talk() {
    if (talking) return
    let lines = creature.catchphrases ?? []
    if (!lines.length) {
      setTalking(true)
      const { data, error } = await supabase.functions.invoke<{ catchphrases: string[] }>('creature-voice', { body: { creature_id: creature.id } })
      setTalking(false)
      if (error || !data?.catchphrases?.length) return setError(`${creature.name} is shy right now. Try again in a moment.`)
      lines = data.catchphrases
      onPatch({ catchphrases: lines })
    }
    const next = lines.filter((l) => l !== line)
    const said = next[Math.floor(Math.random() * next.length)] ?? lines[0]
    setLine(said)
    onSay(said)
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

  async function findSoulmates() {
    setSoulmates('searching')
    const [{ data }] = await Promise.all([
      supabase.rpc('find_soulmates', { p_creature_id: creature.id, match_count: 3 }).select(CREATURE_SELECT),
      new Promise((r) => setTimeout(r, 1400)), // let the sniffing animation play
    ])
    const found = (data as Creature[] | null) ?? []
    setSoulmates(found)
    if (found.length) supabase.rpc('mark_soulmate', { p_creature_id: creature.id })
  }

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
    notify({ emoji: '🔗', title: 'Link copied', body: `Share ${creature.name} with anyone.`, tone: 'info' })
    setTimeout(() => setCopied(false), 1800)
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Meet ${creature.name} in Pupusa 🐶 ${shareUrl(creature.id)}`)}`

  return (
    <motion.aside
      role="dialog"
      aria-label={creature.name}
      className="sticker fixed inset-x-0 bottom-0 z-[1500] max-h-[78dvh] overflow-y-auto rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-20 sm:max-h-[calc(100dvh-6.5rem)] sm:w-[410px] sm:rounded-b-[22px]"
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ type: 'spring', bounce: 0.25, duration: 0.45 }}
    >
      {/* Collectible card header */}
      <div
        className="relative overflow-hidden rounded-[18px] border-3 border-coffee p-3"
        style={{ background: `linear-gradient(160deg, ${rarity.bg} 0%, #FAF3E7 85%)` }}
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-2 top-2 z-10 grid h-10 w-10 place-items-center rounded-full bg-cream/90 hover:bg-white">
          <X size={20} strokeWidth={3} />
        </button>
        <div className="flex items-center gap-2">
          <span className="rounded-full border-2 border-coffee bg-white/80 px-2 py-0.5 text-xs font-extrabold">{rarity.label}</span>
          <span className="rounded-full border-2 border-coffee bg-coffee px-2 py-0.5 text-xs font-extrabold text-cream">Lv {level}</span>
          {isMine && <span className="rounded-full bg-pink px-2 py-0.5 text-xs font-extrabold">Yours</span>}
        </div>
        <motion.img
          key={creature.id}
          src={imageUrl(creature.image_path)}
          alt={creature.name}
          className="creature-cutout mx-auto -my-1 h-44 w-44 object-contain"
          initial={{ scale: 0.7, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: 'spring', bounce: 0.5, duration: 0.7 }}
        />
        <h2 className="text-center font-display text-3xl font-black leading-none">{creature.name}</h2>
        <p className="mt-1 text-center font-bold opacity-75">{creature.species}</p>
        <p className="mt-0.5 text-center text-xs font-bold opacity-60">
          by {creature.creator?.avatar} {creature.creator?.username ?? 'someone'}, {ago(creature.created_at)}
        </p>
        <div className="mx-auto mt-2 h-1.5 w-40 overflow-hidden rounded-full bg-white/70" title={`Level ${level} progress`}>
          <div className="h-full rounded-full bg-coffee/70" style={{ width: `${levelProgress * 100}%` }} />
        </div>
      </div>

      {/* Vital stats */}
      <div className="mt-3 grid grid-cols-[1fr_auto_auto] items-center gap-3">
        <div className="h-4 overflow-hidden rounded-full border-2 border-coffee bg-white" aria-label={`${hp} of 100 HP`}>
          <div className="h-full transition-[width] duration-700" style={{ width: `${hp}%`, background: hp > 60 ? '#8FB07A' : hp > 30 ? '#F3C969' : '#F2A39C' }} />
        </div>
        <span className="text-sm font-extrabold tabular-nums">{ko ? 'KO 💫' : `${hp} HP`}</span>
        <span className="text-sm font-bold opacity-75 tabular-nums">
          💗 {creature.popularity} · ⚔️ {creature.wins}W {creature.losses}L
        </span>
      </div>
      {ko && (
        <p className="mt-1 text-sm font-bold opacity-75">
          Seeing stars until {new Date(creature.ko_until!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Every pet helps it recover sooner.
        </p>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={line ?? 'pupusa'} className="mt-3 flex items-start gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          {line ? (
            <>
              <img src={imageUrl(creature.image_path)} alt="" className="h-10 w-10 shrink-0 object-contain" />
              <p className="rounded-2xl rounded-tl-none border-2 border-coffee bg-white px-3 py-2 text-sm font-bold">“{line}”</p>
            </>
          ) : creature.pupusa_says ? (
            <>
              <Pupusa size={40} />
              <p className="rounded-2xl rounded-tl-none border-2 border-coffee bg-white px-3 py-2 text-sm font-bold">{creature.pupusa_says}</p>
            </>
          ) : null}
        </motion.div>
      </AnimatePresence>

      {/* Actions */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        <Action onClick={pet} label="Pet" hint="+HP" icon={<Hand size={20} strokeWidth={2.75} />} className="bg-leaf" />
        <Action onClick={talk} label={talking ? '…' : 'Talk'} icon={<MessageSquareQuote size={20} strokeWidth={2.75} />} className="bg-[#c9e6ee]" />
        <Action onClick={onLocate} label="Locate" icon={<LocateFixed size={20} strokeWidth={2.75} />} className="bg-white" />
        {sleeping ? (
          <Action onClick={() => onInteract('wakeup')} label="Wake" icon={<Sun size={20} strokeWidth={2.75} />} className="bg-gold" />
        ) : (
          <Action onClick={() => onInteract('sleep')} label="Sleep" icon={<Moon size={20} strokeWidth={2.75} />} className="bg-[#C9C1E8]" />
        )}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {REACTIONS.map(({ type, label, Icon, count }) => {
          const active = mine.has(type)
          return (
            <button
              key={type}
              onClick={() => react(type)}
              aria-pressed={active}
              className={`press flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee px-2 py-2 font-extrabold shadow-sticker-sm ${active ? 'bg-pink' : 'bg-white'}`}
            >
              <Icon size={18} strokeWidth={2.75} fill={active ? 'currentColor' : 'none'} />
              {label}
              <span className="tabular-nums opacity-70">{counts?.[type] ?? count(creature)}</span>
            </button>
          )
        })}
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-xl bg-pink/30 px-3 py-2 text-sm font-bold">
          {error}
        </p>
      )}

      {!isMine && (
        <section className="mt-4 rounded-2xl border-3 border-coffee bg-[#fbe3d9] p-3">
          <h3 className="flex items-center gap-1.5 font-display text-lg font-black">
            <Swords size={18} strokeWidth={2.75} /> Chaos Duel
          </h3>
          {fighters.length === 0 ? (
            <p className="text-sm font-bold opacity-75">Create a creature to enter the Duel Grounds.</p>
          ) : (
            <>
              <p className="text-sm font-bold opacity-75">Pick your fighter. Rarity helps, luck decides. Both walk to the Duel Grounds.</p>
              <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
                {fighters.map((m) => {
                  const down = isKO(m)
                  return (
                    <button
                      key={m.id}
                      onClick={() => setFighterId(m.id)}
                      aria-pressed={fighter?.id === m.id}
                      className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border-2 py-1 pl-1 pr-2 text-left ${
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
                className="press mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border-3 border-coffee bg-coffee px-3 py-2.5 font-display font-bold text-cream shadow-sticker-sm disabled:opacity-50"
              >
                <Swords size={18} /> {ko ? `${creature.name} is knocked out` : fighting ? 'Charging…' : `Challenge with ${fighter?.name}`}
              </button>
            </>
          )}
        </section>
      )}

      {/* Soulmates */}
      <section className="mt-4 rounded-2xl border-3 border-coffee bg-[#f6eefb] p-3">
        <h3 className="font-display text-lg font-black">💞 Soulmates</h3>
        {soulmates === null && (
          <>
            <p className="text-sm font-bold opacity-75">Pupusa sniffs out creatures with a similar soul, by personality and story.</p>
            <button onClick={findSoulmates} className="press mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border-3 border-coffee bg-white px-3 py-2 font-display font-bold shadow-sticker-sm">
              <Search size={18} /> Find soulmates
            </button>
          </>
        )}
        {soulmates === 'searching' && (
          <div className="flex items-center gap-3 py-2">
            <motion.div animate={{ x: [-6, 6, -6], rotate: [-6, 6, -6] }} transition={{ duration: 0.6, repeat: Infinity }}>
              <Pupusa size={48} />
            </motion.div>
            <p className="text-sm font-bold">Sniffing personalities across the world…</p>
          </div>
        )}
        {Array.isArray(soulmates) && soulmates.length === 0 && (
          <p className="text-sm font-bold opacity-70">No soulmates yet. Create a creature that would get along with this one.</p>
        )}
        {Array.isArray(soulmates) && soulmates.length > 0 && (
          <ul className="mt-2 space-y-2">
            {soulmates.map((s, i) => (
              <motion.li
                key={s.id}
                className="flex items-center gap-2 rounded-2xl border-2 border-coffee/30 bg-white/80 p-2"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.15 }}
              >
                <img src={imageUrl(s.image_path)} alt="" className="h-12 w-12 shrink-0 object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display font-bold leading-tight">{s.name}</span>
                  <span className="block truncate text-xs font-bold opacity-65">{affinity(creature, s)}</span>
                </span>
                <button onClick={() => onOpen(s)} className="min-h-10 shrink-0 rounded-xl border-2 border-coffee bg-cream px-3 text-sm font-extrabold">
                  Meet
                </button>
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      {/* About */}
      <p className="mt-4 leading-relaxed">{creature.description}</p>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm">
        <Fact label="Personality" value={creature.personality} wide />
        <Fact label="Special ability" value={creature.ability} wide />
        <Fact label="Habitat" value={creature.habitat} />
        <Fact label="Mood" value={ko ? 'seeing stars' : sleeping ? 'asleep' : creature.mood} />
        <Fact label="Born from" value={`“${creature.prompt}”`} wide />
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

      <div className="mt-4 grid grid-cols-3 gap-2">
        <button onClick={share} className="press col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-2xl border-3 border-coffee bg-coffee px-3 py-2.5 font-display font-bold text-cream shadow-sticker-sm">
          {copied ? <Link2 size={18} /> : <Share2 size={18} />} {copied ? 'Link copied' : 'Share'}
        </button>
        <a
          href={whatsapp}
          target="_blank"
          rel="noreferrer"
          className="press flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border-3 border-coffee bg-[#9fd8a8] px-3 py-2.5 font-display font-bold shadow-sticker-sm"
        >
          <MessageCircle size={18} /> WhatsApp
        </a>
      </div>
    </motion.aside>
  )
}

function Action({ onClick, label, hint, icon, className }: { onClick: () => void; label: string; hint?: string; icon: React.ReactNode; className: string }) {
  return (
    <button onClick={onClick} className={`press flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl border-3 border-coffee px-1 py-1.5 text-xs font-extrabold shadow-sticker-sm ${className}`}>
      {icon}
      <span>
        {label}
        {hint && <span className="ml-0.5 opacity-60">{hint}</span>}
      </span>
    </button>
  )
}

function Fact({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'col-span-2' : ''}>
      <dt className="text-xs font-extrabold opacity-60">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  )
}
