import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { BookOpen, Compass, Lock, PawPrint, Swords, X } from 'lucide-react'
import { ACHIEVEMENTS, creatureLevel, levelFor } from '../lib/progression'
import { CREATURE_SELECT, currentHp, imageUrl, isKO, RARITY_STYLE, supabase, type Creature, type Profile, type Rarity } from '../lib/supabase'
import { Pupusa } from './Pupusa'

type Props = {
  profile: Profile
  /** Live explorer XP, kept fresh by the parent. */
  xp: number
  onClose: () => void
  onOpen: (c: Creature) => void
}
type Tab = 'mine' | 'journal'
type Sort = 'newest' | 'loved' | 'name'
type Stats = { created: number; duels: number; discovered: number }

const RARITIES = Object.keys(RARITY_STYLE) as Rarity[]

const SORTS: { id: Sort; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'loved', label: 'Most loved' },
  { id: 'name', label: 'Name' },
]

const TABS = [
  { id: 'mine', label: 'My creatures', Icon: PawPrint },
  { id: 'journal', label: 'Journal', Icon: BookOpen },
] as const

const STAT_ITEMS = [
  { key: 'created', label: 'Created', Icon: PawPrint },
  { key: 'duels', label: 'Duels', Icon: Swords },
  { key: 'discovered', label: 'Discovered', Icon: Compass },
] as const

const EMPTY: Record<Tab, { title: string; line: string }> = {
  mine: {
    title: 'Create your first creature',
    line: 'This page is emptier than my food bowl. Bring something weird to life and it gets a spot here.',
  },
  journal: {
    title: 'Open creatures in the world to fill your journal',
    line: "Every creature you meet from other explorers lands here. I'd do it myself, but no thumbs.",
  },
}

// Rows created before creature XP existed count as level 1.
const levelOf = (c: Creature & { xp?: number }) => creatureLevel(c.xp ?? 0)

const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })

export function Passport({ profile, xp, onClose, onOpen }: Props) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [unlocked, setUnlocked] = useState<Map<string, string>>(new Map())
  const [lists, setLists] = useState<Record<Tab, Creature[] | null>>({ mine: null, journal: null })
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('mine')
  const [rarity, setRarity] = useState<Rarity | null>(null)
  const [sort, setSort] = useState<Sort>('newest')
  const lvl = levelFor(xp)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Everything is fetched once per explorer; filters and sorting work on these pages.
  useEffect(() => {
    let alive = true
    const id = profile.id
    const count = (table: string, column: string) => supabase.from(table).select('*', { count: 'exact', head: true }).eq(column, id)
    Promise.all([
      count('creatures', 'creator_id'),
      count('battles', 'attacker_user_id'),
      count('discoveries', 'user_id'),
      supabase.from('achievements').select('code, unlocked_at').eq('user_id', id),
      supabase.from('creatures').select(CREATURE_SELECT).eq('creator_id', id).order('created_at', { ascending: false }).limit(60),
      supabase
        .from('discoveries')
        .select('discovered_at, creature:creatures(*, creator:profiles(username, avatar))')
        .eq('user_id', id)
        .order('discovered_at', { ascending: false })
        .limit(60),
    ]).then(([created, duels, discovered, badges, mine, journal]) => {
      if (!alive) return
      setFailed([created, duels, discovered, badges, mine, journal].some((r) => r.error))
      setStats({ created: created.count ?? 0, duels: duels.count ?? 0, discovered: discovered.count ?? 0 })
      setUnlocked(new Map(((badges.data as { code: string; unlocked_at: string }[] | null) ?? []).map((b) => [b.code, b.unlocked_at])))
      const pages = (journal.data as unknown as { creature: Creature | null }[] | null) ?? []
      setLists({
        mine: (mine.data as Creature[] | null) ?? [],
        // A discovered creature may have been deleted since; skip the empty join.
        journal: pages.flatMap((d) => (d.creature ? [d.creature] : [])),
      })
    })
    return () => {
      alive = false
    }
  }, [profile.id])

  const list = lists[tab]
  const shown = (list ?? []).filter((c) => !rarity || c.rarity === rarity)
  if (sort === 'loved') shown.sort((a, b) => b.popularity - a.popularity)
  if (sort === 'name') shown.sort((a, b) => a.name.localeCompare(b.name))

  return (
    <motion.div
      className="fixed inset-0 z-[2000] flex items-end justify-center bg-coffee/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="passport-title"
        className="sticker relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-b-none p-5 sm:rounded-b-[22px] sm:p-6"
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 60, opacity: 0 }}
        transition={{ type: 'spring', bounce: 0.3, duration: 0.5 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button autoFocus onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full hover:bg-beige/40">
          <X size={22} strokeWidth={3} />
        </button>

        <header className="flex items-center gap-4 pr-10">
          <div className="grid h-20 w-20 shrink-0 -rotate-3 place-items-center rounded-2xl border-3 border-coffee bg-gold text-5xl shadow-sticker-sm" aria-hidden="true">
            {profile.avatar}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] opacity-60">Explorer Passport</p>
            <h2 id="passport-title" className="truncate font-display text-3xl font-black leading-tight">
              {profile.username}
            </h2>
            <p className="mt-0.5 flex items-center gap-2 font-bold">
              <span className="rounded-full border-2 border-coffee bg-pink px-2 text-sm font-extrabold">Lv {lvl.level}</span>
              {lvl.title}
            </p>
          </div>
        </header>

        <div className="mt-4">
          <div
            className="h-4 overflow-hidden rounded-full border-2 border-coffee bg-white"
            role="progressbar"
            aria-label="Explorer XP"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(lvl.progress * 100)}
            aria-valuetext={lvl.next ? `${xp} of ${lvl.next.min} XP` : 'Max level'}
          >
            <motion.div className="h-full bg-gold" initial={{ width: 0 }} animate={{ width: `${lvl.progress * 100}%` }} transition={{ duration: 0.8 }} />
          </div>
          <p className="mt-1 flex justify-between gap-2 text-sm font-extrabold tabular-nums">
            <span>{lvl.next ? `${xp} / ${lvl.next.min} XP` : 'Max level'}</span>
            {lvl.next && <span className="opacity-60">Next: {lvl.next.title}</span>}
          </p>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-2">
          {STAT_ITEMS.map(({ key, label, Icon }) => (
            <div key={key} className="rounded-2xl border-3 border-coffee bg-white px-2 py-2.5 text-center shadow-sticker-sm">
              <dt className="flex items-center justify-center gap-1 text-xs font-extrabold opacity-70">
                <Icon size={14} strokeWidth={2.75} aria-hidden="true" /> {label}
              </dt>
              <dd className="font-display text-2xl font-black tabular-nums">{stats ? stats[key] : '–'}</dd>
            </div>
          ))}
        </dl>

        {failed && (
          <p role="alert" className="mt-4 rounded-2xl border-2 border-coffee bg-pink/40 px-4 py-3 text-sm font-bold">
            A few pages got stuck in the mail. Close the passport and open it again.
          </p>
        )}

        <section className="mt-6" aria-labelledby="stamps-title">
          <h3 id="stamps-title" className="font-display text-xl font-black">
            Stamps{' '}
            <span className="text-sm font-extrabold opacity-60">
              {unlocked.size}/{Object.keys(ACHIEVEMENTS).length}
            </span>
          </h3>
          <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Object.entries(ACHIEVEMENTS).map(([code, a], i) => {
              const at = unlocked.get(code)
              return (
                <li
                  key={code}
                  className={`flex flex-col items-center rounded-2xl border-3 p-2.5 text-center ${
                    at ? `border-coffee bg-white shadow-sticker-sm ${i % 2 ? 'rotate-1' : '-rotate-1'}` : 'border-dashed border-coffee/30'
                  }`}
                >
                  <span className={`text-3xl ${at ? '' : 'opacity-40 grayscale'}`} aria-hidden="true">
                    {a.emoji}
                  </span>
                  <span className={`mt-1 flex items-center gap-1 font-display text-sm font-bold leading-tight ${at ? '' : 'opacity-60'}`}>
                    {!at && <Lock size={12} strokeWidth={3} aria-label="Locked" />}
                    {a.title}
                  </span>
                  <span className="mt-0.5 text-xs font-bold opacity-65">{at ? `Stamped ${shortDate(at)}` : a.description}</span>
                  <span className={`mt-1.5 rounded-full px-2 text-xs font-extrabold ${at ? 'bg-gold' : 'bg-coffee/10'}`}>+{a.xp} XP</span>
                </li>
              )
            })}
          </ul>
        </section>

        <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl border-3 border-coffee bg-beige/30 p-1" role="group" aria-label="Collection">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl font-display font-bold transition ${
                tab === id ? 'bg-coffee text-cream' : 'hover:bg-white/60'
              }`}
            >
              <Icon size={18} strokeWidth={2.75} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filter by rarity">
            {[null, ...RARITIES].map((r) => {
              const active = rarity === r
              return (
                <button
                  key={r ?? 'all'}
                  aria-pressed={active}
                  onClick={() => setRarity(r)}
                  className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-extrabold ${
                    active ? 'border-coffee shadow-sticker-sm' : 'border-coffee/30 bg-white/70'
                  }`}
                  style={active ? { background: r ? RARITY_STYLE[r].bg : '#fff' } : undefined}
                >
                  {r && <span className="h-2.5 w-2.5 rounded-full border border-coffee" style={{ background: RARITY_STYLE[r].bg }} aria-hidden="true" />}
                  {r ? RARITY_STYLE[r].label : 'All'}
                </button>
              )
            })}
          </div>
          <label className="flex items-center gap-1.5 text-sm font-extrabold">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="min-h-11 rounded-xl border-2 border-coffee bg-white px-2 font-bold"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {list === null ? (
          <p className="mt-4 text-sm font-bold opacity-60" aria-live="polite">
            Pupusa is flipping through your pages…
          </p>
        ) : list.length === 0 ? (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border-3 border-dashed border-coffee/40 p-4">
            <Pupusa size={56} />
            <div>
              <p className="font-display text-lg font-black leading-tight">{EMPTY[tab].title}</p>
              <p className="mt-1 text-sm font-bold opacity-75">{EMPTY[tab].line}</p>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <p className="mt-4 text-sm font-bold opacity-70">
            No {rarity && RARITY_STYLE[rarity].label.toLowerCase()} creatures on these pages. I checked twice. With my nose.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((c) => (
              <li key={c.id}>
                <Tile creature={c} showCreator={tab === 'journal'} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        )}
      </motion.div>
    </motion.div>
  )
}

function Tile({ creature: c, showCreator, onOpen }: { creature: Creature; showCreator: boolean; onOpen: (c: Creature) => void }) {
  const rarity = RARITY_STYLE[c.rarity]
  const ko = isKO(c)
  return (
    <button
      onClick={() => onOpen(c)}
      className="press flex w-full flex-col items-center rounded-2xl border-3 border-coffee bg-white p-2.5 text-center shadow-sticker-sm"
    >
      <span className="grid aspect-square w-full place-items-center rounded-xl" style={{ background: rarity.bg }}>
        <img
          src={imageUrl(c.image_path)}
          alt=""
          loading="lazy"
          className={`creature-cutout h-[85%] w-[85%] object-contain ${ko ? 'opacity-60 grayscale' : ''}`}
        />
      </span>
      <span className="mt-2 w-full truncate font-display font-bold leading-tight">{c.name}</span>
      {showCreator && c.creator && (
        <span className="w-full truncate text-xs font-bold opacity-60">
          by {c.creator.avatar} {c.creator.username}
        </span>
      )}
      <span className="mt-1 flex flex-wrap items-center justify-center gap-1 text-xs font-extrabold">
        <span className="rounded-full border-2 border-coffee px-1.5" style={{ background: rarity.bg }}>
          {rarity.label}
        </span>
        <span>Lv {levelOf(c)}</span>
        <span className="opacity-70">{ko ? 'KO 💫' : `${currentHp(c)} HP`}</span>
      </span>
    </button>
  )
}
