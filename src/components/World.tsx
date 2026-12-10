import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Activity, Sparkles, Trophy, WifiOff, X } from 'lucide-react'
import { useWorld, type ActivityItem, type Interaction, type PresenceUser } from '../hooks/useWorld'
import { PUPUSA_QUIPS, pick } from '../lib/copy'
import { CREATURE_SELECT, imageUrl, RARITY_STYLE, supabase, type Creature, type Profile } from '../lib/supabase'
import { CreatePanel } from './CreatePanel'
import { CreatureSheet } from './CreatureSheet'
import { CreatureSprite } from './CreatureSprite'
import { Pupusa } from './Pupusa'
import { Scenery } from './Scenery'

const worldSize = () => ({ w: Math.max(window.innerWidth, 1400), h: Math.max(window.innerHeight, 900) })

export function World({ profile, deepLinkId }: { profile: Profile; deepLinkId: string | null }) {
  const w = useWorld(profile)
  const { creatures, setStatus, setHostLine, addCreature, interact } = w
  const scroller = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(worldSize)
  const [selected, setSelected] = useState<Creature | null>(null)
  const [creating, setCreating] = useState(false)
  const [panel, setPanel] = useState<'ranking' | 'activity' | null>(null)

  useEffect(() => {
    const onResize = () => setSize(worldSize())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useLayoutEffect(() => {
    const el = scroller.current
    if (el) el.scrollTo({ left: (el.scrollWidth - el.clientWidth) / 2, top: (el.scrollHeight - el.clientHeight) / 2 })
  }, [])

  // Pupusa keeps talking every now and then.
  useEffect(() => {
    const t = setInterval(() => setHostLine(pick(PUPUSA_QUIPS)), 22000)
    return () => clearInterval(t)
  }, [setHostLine])

  const focus = useCallback(
    (c: Creature) => {
      const el = scroller.current
      if (el) {
        el.scrollTo({
          left: (c.position_x / 100) * size.w - el.clientWidth / 2,
          top: (c.position_y / 100) * size.h - el.clientHeight / 2,
          behavior: 'smooth',
        })
      }
    },
    [size],
  )

  const open = useCallback(
    (c: Creature) => {
      setSelected(c)
      focus(c)
      window.history.replaceState(null, '', `/c/${c.id}`)
    },
    [focus],
  )

  const close = () => {
    setSelected(null)
    window.history.replaceState(null, '', '/')
  }

  // Shared links open the creature directly, even if it is older than the loaded page.
  useEffect(() => {
    if (!deepLinkId) return
    supabase
      .from('creatures')
      .select(CREATURE_SELECT)
      .eq('id', deepLinkId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return
        addCreature(data as Creature, false)
        open(data as Creature)
      })
  }, [deepLinkId, addCreature, open])

  useEffect(() => setStatus(creating ? 'creating' : selected ? 'interacting' : 'exploring'), [creating, selected, setStatus])

  const live = selected ? (creatures.find((c) => c.id === selected.id) ?? selected) : null
  const index = new Map(creatures.map((c) => [c.id, c]))
  // ponytail: fighters come from the loaded page of creatures; query the user's own if older ones matter.
  const mine = creatures.filter((c) => c.creator_id === profile.id)
  const asleep = (c: Creature) => w.sleeping[c.id] ?? c.mood === 'sleepy'

  return (
    <div className="fixed inset-0 overflow-hidden">
      <div ref={scroller} className="no-scrollbar isolate absolute inset-0 overflow-auto overscroll-none">
        <div className="relative" style={{ width: size.w, height: size.h }}>
          <Scenery />
          {creatures.map((c) => {
            const fight = w.fights[c.id]
            const foe = fight?.role === 'attacker' ? index.get(fight.opponentId) : undefined
            return (
              <CreatureSprite
                key={c.id}
                creature={c}
                effect={w.effects[c.id]}
                sleeping={w.sleeping[c.id]}
                spawn={w.spawned[c.id]}
                fight={fight}
                lunge={foe && { x: ((foe.position_x - c.position_x) / 100) * size.w, y: ((foe.position_y - c.position_y) / 100) * size.h }}
                selected={selected?.id === c.id}
                onSelect={open}
              />
            )
          })}
        </div>
      </div>

      {w.loaded && creatures.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="sticker max-w-sm p-5 text-center">
            <p className="font-display text-2xl font-black">This meadow is suspiciously quiet.</p>
            <p className="mt-1 font-bold opacity-75">Create the first creature and Pupusa will finally have someone to judge.</p>
          </div>
        </div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 z-[1200] flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="sticker pointer-events-auto flex items-center gap-2 py-1 pl-1.5 pr-4">
          <Pupusa size={44} />
          <div>
            <p className="font-display text-2xl font-black leading-none">Pupusa</p>
            <p className="hidden text-xs font-bold opacity-70 sm:block">Create creatures. Share chaos.</p>
          </div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {!w.connected && (
            <span className="sticker flex items-center gap-1.5 px-3 py-2 text-sm font-extrabold">
              <WifiOff size={16} /> Reconnecting
            </span>
          )}
          <Presence users={w.online} />
          <IconButton label="Activity" active={panel === 'activity'} onClick={() => setPanel(panel === 'activity' ? null : 'activity')} className="lg:hidden">
            <Activity size={20} strokeWidth={2.75} />
          </IconButton>
          <IconButton label="Ranking" active={panel === 'ranking'} onClick={() => setPanel(panel === 'ranking' ? null : 'ranking')}>
            <Trophy size={20} strokeWidth={2.75} />
          </IconButton>
        </div>
      </header>

      <ActivityFeed items={w.activity} className="hidden lg:block" />
      <AnimatePresence>
        {panel === 'activity' && (
          <Popover key="activity" title="What’s happening" onClose={() => setPanel(null)}>
            <ActivityList items={w.activity} />
          </Popover>
        )}
        {panel === 'ranking' && (
          <Popover key="ranking" title="Rankings" onClose={() => setPanel(null)}>
            <Ranking onPick={(c) => { setPanel(null); addCreature(c, false); open(c) }} />
          </Popover>
        )}
      </AnimatePresence>

      <HostBubble line={w.hostLine} hidden={!!selected} />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1200] flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <motion.button
          onClick={() => setCreating(true)}
          className="press pointer-events-auto flex items-center gap-2 rounded-full border-3 border-coffee bg-pink px-6 py-3.5 font-display text-xl font-black shadow-sticker"
          whileHover={{ scale: 1.04 }}
          animate={creatures.length === 0 ? { scale: [1, 1.06, 1] } : undefined}
          transition={creatures.length === 0 ? { duration: 1.4, repeat: Infinity } : undefined}
        >
          <Sparkles size={22} strokeWidth={2.75} /> Create a creature
        </motion.button>
      </div>

      <AnimatePresence>
        {live && (
          <CreatureSheet
            key={live.id}
            creature={live}
            userId={profile.id}
            sleeping={asleep(live)}
            fighters={mine}
            onBattle={w.applyBattle}
            onClose={close}
            onInteract={(kind: Interaction) => interact(live.id, kind)}
            onOpen={(c) => { addCreature(c, false); open(c) }}
          />
        )}
        {creating && (
          <CreatePanel
            key="create"
            onClose={() => setCreating(false)}
            onCreated={(c) => {
              addCreature(c, true)
              setHostLine(c.pupusa_says ?? `Welcome, ${c.name}. Behave. Or don't.`)
            }}
            onMeet={(c) => {
              setCreating(false)
              open(c)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function IconButton({ label, active, onClick, className = '', children }: { label: string; active: boolean; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`sticker press grid h-12 w-12 place-items-center rounded-2xl ${active ? 'bg-pink!' : ''} ${className}`}
    >
      {children}
    </button>
  )
}

function Presence({ users }: { users: PresenceUser[] }) {
  const shown = users.slice(0, 5)
  return (
    <div className="sticker flex h-12 items-center gap-2 rounded-2xl pl-2 pr-3" title={users.map((u) => u.username).join(', ')}>
      <div className="flex -space-x-2">
        {shown.map((u) => (
          <span key={u.id} className="relative grid h-8 w-8 place-items-center rounded-full border-2 border-coffee bg-white text-base" title={`${u.username} is ${u.status}`}>
            {u.avatar}
            {u.status === 'creating' && <span className="absolute -right-1 -top-1 text-[10px]">✨</span>}
          </span>
        ))}
      </div>
      <span className="text-sm font-extrabold">
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[#5fae5a] align-middle" />
        {users.length} <span className="hidden sm:inline">online</span>
      </span>
    </div>
  )
}

function ActivityFeed({ items, className }: { items: ActivityItem[]; className: string }) {
  return (
    <div className={`sticker absolute bottom-4 left-4 z-[1200] w-80 p-3 ${className}`}>
      <p className="mb-1 font-display text-lg font-black">What’s happening</p>
      <ActivityList items={items.slice(0, 6)} />
    </div>
  )
}

function ActivityList({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) return <p className="text-sm font-bold opacity-60">Quiet for now. Pet someone and see what happens.</p>
  return (
    <ul className="space-y-1">
      <AnimatePresence initial={false}>
        {items.map((a) => (
          <motion.li
            key={a.id}
            layout
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex gap-2 text-sm font-bold leading-snug"
          >
            <span aria-hidden>{a.emoji}</span>
            <span>{a.text}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

function Popover({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <motion.div
      className="sticker absolute right-3 top-20 z-[1300] max-h-[70dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto p-4 sm:right-4"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="font-display text-xl font-black">{title}</p>
        <button onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-beige/40">
          <X size={20} strokeWidth={3} />
        </button>
      </div>
      {children}
    </motion.div>
  )
}

function Ranking({ onPick }: { onPick: (c: Creature) => void }) {
  const [by, setBy] = useState<'popularity' | 'wins'>('popularity')
  const [top, setTop] = useState<Creature[] | null>(null)
  useEffect(() => {
    setTop(null)
    supabase
      .from('creatures')
      .select(CREATURE_SELECT)
      .order(by, { ascending: false })
      .order('created_at', { ascending: true })
      .limit(10)
      .then(({ data }) => setTop((data as Creature[]) ?? []))
  }, [by])
  const tabs = (
    <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl border-2 border-coffee p-1">
      {(['popularity', 'wins'] as const).map((t) => (
        <button
          key={t}
          onClick={() => setBy(t)}
          aria-pressed={by === t}
          className={`rounded-xl py-1.5 text-sm font-extrabold ${by === t ? 'bg-coffee text-cream' : ''}`}
        >
          {t === 'popularity' ? 'Most loved' : 'Champions'}
        </button>
      ))}
    </div>
  )
  if (!top) return <>{tabs}<p className="text-sm font-bold opacity-60">Counting…</p></>
  if (top.length === 0) return <>{tabs}<p className="text-sm font-bold opacity-60">No creatures yet. Yours could be number one.</p></>
  return (
    <>
    {tabs}
    <ol className="space-y-1.5">
      {top.map((c, i) => (
        <li key={c.id}>
          <button onClick={() => onPick(c)} className="flex w-full items-center gap-3 rounded-2xl p-1.5 text-left hover:bg-beige/30">
            <span className="w-6 text-center font-display text-lg font-black">{i + 1}</span>
            <img src={imageUrl(c.image_path)} alt="" className="h-11 w-11 object-contain" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-display font-bold leading-tight">{c.name}</span>
              <span className="block text-xs font-bold opacity-60">
                {RARITY_STYLE[c.rarity].label}, by {c.creator?.username ?? 'someone'}
              </span>
            </span>
            <span className="font-extrabold tabular-nums">{by === 'wins' ? `${c.wins} ⚔️` : `${c.popularity} 💗`}</span>
          </button>
        </li>
      ))}
    </ol>
    </>
  )
}

function HostBubble({ line, hidden }: { line: string; hidden: boolean }) {
  return (
    <div className={`pointer-events-none absolute bottom-24 right-3 z-[1200] flex items-end gap-1 sm:bottom-6 sm:right-5 ${hidden ? 'hidden sm:flex' : 'flex'}`}>
      <AnimatePresence mode="wait">
        <motion.p
          key={line}
          className="sticker mb-10 max-w-[13rem] rounded-br-none px-3 py-2 text-sm font-bold sm:max-w-[15rem]"
          initial={{ opacity: 0, y: 8, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6 }}
        >
          {line}
        </motion.p>
      </AnimatePresence>
      <motion.div animate={{ rotate: [-3, 3, -3] }} transition={{ duration: 3, repeat: Infinity }}>
        <Pupusa size={78} />
      </motion.div>
    </div>
  )
}
