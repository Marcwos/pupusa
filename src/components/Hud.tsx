import { AnimatePresence, motion, useMotionValueEvent } from 'motion/react'
import { useEffect, useState } from 'react'
import { Activity, ChevronDown, Compass, Home, LocateFixed, Map as MapIcon, Minus, Plus, Swords, Trophy, WifiOff, X } from 'lucide-react'
import type { useCamera } from '../hooks/useCamera'
import { CHEERS, type ActiveDuel, type ActivityItem, type PresenceUser } from '../hooks/useWorld'
import { levelFor } from '../lib/progression'
import { CREATURE_SELECT, imageUrl, RARITY_STYLE, supabase, type Creature, type Profile } from '../lib/supabase'
import { POND, RIVER, shoreX, WORLD_H, WORLD_W, ZONES, type Zone } from '../lib/world'
import { PHASE_EMOJI, PHASE_LABEL, type Phase } from './DayCycle'
import { Pupusa } from './Pupusa'

type Camera = ReturnType<typeof useCamera>

const rel = (at: number) => {
  const s = Math.round((Date.now() - at) / 1000)
  if (s < 45) return 'now'
  if (s < 3600) return `${Math.round(s / 60)}m`
  return `${Math.round(s / 3600)}h`
}

export function IconButton({ label, active, onClick, className = '', children }: { label: string; active?: boolean; onClick: () => void; className?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`sticker press grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${active ? 'bg-pink!' : ''} ${className}`}
    >
      {children}
    </button>
  )
}

export function Header(props: {
  connected: boolean
  online: PresenceUser[]
  profile: Profile
  xp: number | null
  panel: string | null
  setPanel: (p: 'ranking' | 'activity' | 'presence' | null) => void
  onPassport: () => void
}) {
  const { connected, online, profile, xp, panel, setPanel, onPassport } = props
  const lvl = levelFor(xp ?? 0)
  const toggle = (p: 'ranking' | 'activity' | 'presence') => setPanel(panel === p ? null : p)
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-[1200] flex items-start justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
      <div className="sticker pointer-events-auto flex items-center gap-2 py-1 pl-1.5 pr-4">
        <Pupusa size={44} />
        <div className="max-sm:hidden">
          <p className="font-display text-2xl font-black leading-none">Pupusa</p>
          <p className="hidden text-xs font-bold opacity-70 sm:block">Born in Manta. Created by everyone.</p>
        </div>
      </div>
      <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
        {!connected && (
          <span className="sticker flex items-center gap-1.5 px-3 py-2 text-sm font-extrabold">
            <WifiOff size={16} /> Reconnecting
          </span>
        )}
        <button
          onClick={() => toggle('presence')}
          aria-pressed={panel === 'presence'}
          aria-label={`${online.length} explorers online`}
          className="sticker press flex h-12 items-center gap-2 rounded-2xl pl-2 pr-3"
        >
          <span className="flex -space-x-2 max-sm:hidden">
            {online.slice(0, 4).map((u) => (
              <span key={u.id} className="grid h-8 w-8 place-items-center rounded-full border-2 border-coffee bg-white text-base">
                {u.avatar}
              </span>
            ))}
          </span>
          <span className="text-sm font-extrabold">
            <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[#5fae5a] align-middle" />
            {online.length}
          </span>
        </button>
        <button onClick={onPassport} aria-label={`Explorer passport, level ${lvl.level}`} className="sticker press flex h-12 items-center gap-2 rounded-2xl pl-1.5 pr-3">
          <span className="relative grid h-9 w-9 place-items-center rounded-full bg-white text-xl" style={{ background: `conic-gradient(#F2A39C ${lvl.progress * 360}deg, #fff 0deg)` }}>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-cream">{profile.avatar}</span>
          </span>
          <span className="text-left leading-tight">
            <span className="block text-xs font-extrabold opacity-70">Lv {lvl.level}</span>
            <span className="hidden max-w-28 truncate text-sm font-extrabold sm:block">{lvl.title}</span>
          </span>
        </button>
        <IconButton label="Activity" active={panel === 'activity'} onClick={() => toggle('activity')} className="lg:hidden">
          <Activity size={20} strokeWidth={2.75} />
        </IconButton>
        <IconButton label="Rankings" active={panel === 'ranking'} onClick={() => toggle('ranking')}>
          <Trophy size={20} strokeWidth={2.75} />
        </IconButton>
      </div>
    </header>
  )
}

export function Popover({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <motion.div
      className="sticker absolute right-3 top-20 z-[1300] max-h-[70dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto p-4 sm:right-4"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="font-display text-xl font-black">{title}</p>
        <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full hover:bg-beige/40">
          <X size={20} strokeWidth={3} />
        </button>
      </div>
      {children}
    </motion.div>
  )
}

const STATUS: Record<PresenceUser['status'], string> = {
  exploring: '🧭 exploring',
  creating: '✨ creating a creature',
  interacting: '🐾 with a creature',
  dueling: '⚔️ in a duel',
}

export function PresenceList({ users, me }: { users: PresenceUser[]; me: string }) {
  return (
    <ul className="space-y-1.5">
      {users.map((u) => (
        <li key={u.id} className="flex items-center gap-3 rounded-2xl bg-white/60 p-2">
          <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-coffee bg-white text-xl">{u.avatar}</span>
          <span className="min-w-0">
            <span className="block truncate font-extrabold">
              {u.username} {u.id === me && <span className="text-xs opacity-60">(you)</span>}
            </span>
            <span className="block text-xs font-bold opacity-70">{STATUS[u.status] ?? STATUS.exploring}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

export function ActivityList({ items, onGo, limit }: { items: ActivityItem[]; onGo: (target: string) => void; limit?: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  if (items.length === 0) return <p className="text-sm font-bold opacity-60">Quiet for now. Pet someone and see what happens.</p>
  return (
    <ul className="space-y-0.5">
      <AnimatePresence initial={false}>
        {items.slice(0, limit).map((a) => (
          <motion.li key={a.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}>
            <button
              disabled={!a.target}
              onClick={() => a.target && onGo(a.target)}
              className="flex w-full gap-2 rounded-xl px-1.5 py-1 text-left text-sm font-bold leading-snug enabled:hover:bg-beige/30"
            >
              <span aria-hidden>{a.emoji}</span>
              <span className="min-w-0 flex-1">
                {a.text}
                {a.count > 1 && <span className="ml-1 rounded-full bg-coffee px-1.5 text-[11px] text-cream">×{a.count}</span>}
              </span>
              <span className="shrink-0 text-xs opacity-50">{rel(a.at)}</span>
            </button>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  )
}

export function ActivityFeed({ items, onGo }: { items: ActivityItem[]; onGo: (target: string) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="sticker absolute bottom-4 left-4 z-[1200] hidden w-80 p-3 lg:block">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between">
        <span className="font-display text-lg font-black">What’s happening</span>
        <ChevronDown size={18} strokeWidth={3} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && (
        <div className="no-scrollbar mt-1 max-h-56 overflow-y-auto">
          <ActivityList items={items} onGo={onGo} limit={20} />
        </div>
      )}
    </div>
  )
}

export function Ranking({ onPick }: { onPick: (c: Creature) => void }) {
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
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl border-2 border-coffee p-1">
        {(['popularity', 'wins'] as const).map((t) => (
          <button key={t} onClick={() => setBy(t)} aria-pressed={by === t} className={`min-h-10 rounded-xl text-sm font-extrabold ${by === t ? 'bg-coffee text-cream' : ''}`}>
            {t === 'popularity' ? 'Most loved' : 'Champions'}
          </button>
        ))}
      </div>
      {!top ? (
        <p className="text-sm font-bold opacity-60">Counting…</p>
      ) : top.length === 0 ? (
        <p className="text-sm font-bold opacity-60">No creatures yet. Yours could be number one.</p>
      ) : (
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
      )}
    </>
  )
}

export function HostBubble({ line, hidden }: { line: string; hidden: boolean }) {
  return (
    <div className={`pointer-events-none absolute bottom-24 right-3 z-[1200] items-end gap-1 sm:bottom-6 sm:right-5 ${hidden ? 'hidden sm:flex' : 'flex'}`}>
      <AnimatePresence mode="wait">
        <motion.p
          key={line}
          className="sticker mb-10 max-w-[13rem] rounded-br-none px-3 py-2 text-sm font-bold sm:max-w-[16rem]"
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

export function NavCluster(props: {
  onZoom: (factor: number) => void
  onHome: () => void
  onZone: (z: Zone) => void
  onMine: () => void
  hasMine: boolean
  phase: Phase
  onPhase: () => void
  mapOpen: boolean
  onMap: () => void
}) {
  const { onZoom, onHome, onZone, onMine, hasMine, phase, onPhase, mapOpen, onMap } = props
  const [places, setPlaces] = useState(false)
  return (
    <div className="pointer-events-none absolute right-3 top-1/2 z-[1200] flex -translate-y-1/2 flex-col gap-2 sm:right-4">
      <div className="pointer-events-auto relative">
        <IconButton label="Places" active={places} onClick={() => setPlaces(!places)}>
          <Compass size={21} strokeWidth={2.75} />
        </IconButton>
        <AnimatePresence>
          {places && (
            <motion.ul
              className="sticker absolute right-14 top-0 w-64 space-y-1 p-2"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
            >
              {ZONES.map((z) => (
                <li key={z.id}>
                  <button
                    onClick={() => {
                      onZone(z)
                      setPlaces(false)
                    }}
                    className="flex w-full items-start gap-2 rounded-xl p-2 text-left hover:bg-beige/30"
                  >
                    <span className="text-xl">{z.emoji}</span>
                    <span>
                      <span className="block font-display font-bold leading-tight">{z.name}</span>
                      <span className="block text-xs font-bold opacity-65">{z.blurb}</span>
                    </span>
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
      {hasMine && (
        <IconButton label="Find my creatures" onClick={onMine} className="pointer-events-auto">
          <LocateFixed size={21} strokeWidth={2.75} />
        </IconButton>
      )}
      <IconButton label="Back to Pupusa Plaza" onClick={onHome} className="pointer-events-auto">
        <Home size={21} strokeWidth={2.75} />
      </IconButton>
      <IconButton label="Zoom in" onClick={() => onZoom(1.25)} className="pointer-events-auto max-sm:hidden">
        <Plus size={21} strokeWidth={3} />
      </IconButton>
      <IconButton label="Zoom out" onClick={() => onZoom(0.8)} className="pointer-events-auto max-sm:hidden">
        <Minus size={21} strokeWidth={3} />
      </IconButton>
      <IconButton label={`Time of day: ${PHASE_LABEL[phase]}`} onClick={onPhase} className="pointer-events-auto text-xl">
        <span aria-hidden>{PHASE_EMOJI[phase]}</span>
      </IconButton>
      <IconButton label="Minimap" active={mapOpen} onClick={onMap} className="pointer-events-auto max-sm:hidden">
        <MapIcon size={21} strokeWidth={2.75} />
      </IconButton>
    </div>
  )
}

const MAP_W = 210
const S = MAP_W / WORLD_W
const OCEAN = [
  ...Array.from({ length: 21 }, (_, i) => {
    const y = (i / 20) * WORLD_H
    return `${shoreX(y) * S},${y * S}`
  }),
  `${MAP_W},${WORLD_H * S}`,
  `${MAP_W},0`,
].join(' ')

export function Minimap({ cam, dots, duel, onJump }: { cam: Camera; dots: { id: string; x: number; y: number; mine: boolean }[]; duel: boolean; onJump: (x: number, y: number) => void }) {
  const [rect, setRect] = useState({ x: 0, y: 0, w: 0, h: 0 })
  const update = () => {
    const z = cam.z.get()
    setRect({ x: (-cam.x.get() / z) * S, y: (-cam.y.get() / z) * S, w: (cam.size.current.w / z) * S, h: (cam.size.current.h / z) * S })
  }
  useMotionValueEvent(cam.x, 'change', update)
  useMotionValueEvent(cam.y, 'change', update)
  useMotionValueEvent(cam.z, 'change', update)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(update, [])
  return (
    <motion.div
      className="sticker absolute left-3 top-[5.25rem] z-[1200] overflow-hidden p-1 sm:left-4"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
    >
      <svg
        width={MAP_W}
        height={WORLD_H * S}
        role="img"
        aria-label="Minimap. Click to move the camera."
        className="block cursor-pointer rounded-xl"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          onJump((e.clientX - r.left) / S, (e.clientY - r.top) / S)
        }}
      >
        <rect width={MAP_W} height={WORLD_H * S} fill="#A8C48F" />
        <polygon points={OCEAN} fill="#87C5D5" />
        <polyline points={RIVER.map(([x, y]) => `${x * S},${y * S}`).join(' ')} fill="none" stroke="#87C5D5" strokeWidth={4} />
        <ellipse cx={POND.x * S} cy={POND.y * S} rx={POND.rx * S} ry={POND.ry * S} fill="#87C5D5" />
        {ZONES.map((z) => (
          <text key={z.id} x={z.x * S} y={z.y * S} fontSize={11} textAnchor="middle" dominantBaseline="middle">
            {z.emoji}
          </text>
        ))}
        {dots.map((d) => (
          <circle key={d.id} cx={d.x * S} cy={d.y * S} r={d.mine ? 3.2 : 1.8} fill={d.mine ? '#e0574a' : '#49352C'} opacity={d.mine ? 1 : 0.55} />
        ))}
        {duel && <circle cx={ZONES[1].x * S} cy={ZONES[1].y * S} r={9} fill="none" stroke="#e0574a" strokeWidth={2} className="animate-ripple" />}
        <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} fill="rgba(255,255,255,0.18)" stroke="#49352C" strokeWidth={2} rx={3} />
      </svg>
    </motion.div>
  )
}

export function DuelBanner({ duel, onWatch, onCheer }: { duel: ActiveDuel; onWatch: () => void; onCheer: (e: (typeof CHEERS)[number]) => void }) {
  const [result, setResult] = useState(false)
  useEffect(() => {
    setResult(false)
    const t = setTimeout(() => setResult(true), 2700)
    return () => clearTimeout(t)
  }, [duel.battle.id])
  const { attacker, defender, battle } = duel
  const winner = battle.winner_id === attacker.id ? attacker : defender
  const loser = winner === attacker ? defender : attacker
  const side = (c: Creature, align: string) => (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${align}`}>
      <img src={imageUrl(c.image_path)} alt="" className={`h-12 w-12 shrink-0 object-contain ${result && c === loser ? 'grayscale' : ''}`} />
      <span className="min-w-0">
        <span className="block truncate font-display text-sm font-black leading-tight">{c.name}</span>
        <span className="block text-[11px] font-bold opacity-65">{RARITY_STYLE[c.rarity].label}</span>
      </span>
    </div>
  )
  return (
    <motion.div
      className="sticker pointer-events-auto w-[min(26rem,calc(100vw-1.5rem))] bg-[#fbe3d9] p-3"
      initial={{ opacity: 0, y: 30, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ type: 'spring', bounce: 0.4 }}
    >
      <div className="flex items-center gap-2">
        {side(attacker, '')}
        <motion.span className="font-display text-xl font-black text-[#c2453a]" animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 0.8, repeat: result ? 0 : Infinity }}>
          VS
        </motion.span>
        {side(defender, 'flex-row-reverse text-right')}
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={result ? 'r' : 'm'} className="mt-2 text-center text-sm font-extrabold" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
          {result ? `🏆 ${winner.name} wins! ${loser.name} −${battle.damage} HP${battle.knocked_out ? ', knocked out 💫' : ''}` : `${attacker.name} uses ${battle.move}!`}
        </motion.p>
      </AnimatePresence>
      {duel.narration && result && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs font-bold italic leading-snug opacity-80">
          <span aria-hidden>🎙️</span> {duel.narration}
        </p>
      )}
      <div className="mt-2 flex items-center gap-1.5">
        <button onClick={onWatch} className="press flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-coffee bg-coffee px-3 text-sm font-extrabold text-cream shadow-sticker-sm">
          <Swords size={16} /> Watch
        </button>
        <span className="ml-auto text-xs font-bold opacity-60">Cheer</span>
        {CHEERS.map((e) => (
          <button key={e} onClick={() => onCheer(e)} aria-label={`Cheer ${e}`} className="press grid h-10 w-10 place-items-center rounded-xl border-2 border-coffee/30 bg-white text-lg">
            {e}
          </button>
        ))}
      </div>
    </motion.div>
  )
}
