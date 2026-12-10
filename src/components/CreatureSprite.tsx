import { AnimatePresence, motion, useAnimate, useReducedMotion, type TargetAndTransition } from 'motion/react'
import { memo, useEffect, useState } from 'react'
import type { Effect, Fight, Interaction } from '../hooks/useWorld'
import { currentHp, imageUrl, isKO, RARITY_STYLE, thumbUrl, type Creature } from '../lib/supabase'
import { isBlocked } from '../lib/world'

const LOOP = { repeat: Infinity, ease: 'easeInOut' } as const
/** Total length of the duel choreography, in seconds. Keep FightFx delays in sync. */
export const DUEL_SECONDS = 5.6

const MOOD_LOOP: Record<string, TargetAndTransition> = {
  idle: { scaleY: [1, 1.045, 1], scaleX: [1, 0.98, 1], y: 0, rotate: 0, transition: { duration: 3, ...LOOP } },
  happy: { y: [0, -10, 0], scaleY: [1, 1.03, 1], rotate: 0, transition: { duration: 1.25, ...LOOP } },
  excited: { y: [0, -20, 0, -9, 0], rotate: [0, -4, 4, 0, 0], transition: { duration: 1, repeatDelay: 0.7, ...LOOP } },
  sleepy: { scaleY: [1, 0.95, 1], y: [2, 4, 2], rotate: -5, transition: { duration: 4, ...LOOP } },
  chaotic: { rotate: [0, -8, 8, -6, 6, 0], x: [0, -5, 5, -3, 3, 0], y: 0, transition: { duration: 0.9, repeatDelay: 1.2, ...LOOP } },
  ko: { rotate: -78, y: 22, x: 0, scaleX: 1, scaleY: 1, transition: { type: 'spring', bounce: 0.5, duration: 0.8 } },
}

type Reaction = Interaction | 'hit' | 'win'

const REACTION: Record<Reaction, TargetAndTransition> = {
  hit: { x: [0, -12, 12, -9, 9, 0], rotate: [0, -10, 8, -4, 0], scale: [1, 0.9, 1], transition: { duration: 0.55 } },
  win: { y: [0, -34, 0, -22, 0, -10, 0], rotate: [0, -6, 6, -4, 0, 0, 0], transition: { duration: 1.3 } },
  love: { y: [0, -48, 0, -14, 0], scale: [1, 1.14, 1, 1.04, 1], rotate: 0, transition: { duration: 0.9 } },
  fire: { x: [0, -7, 7, -7, 7, 0], scale: [1, 1.14, 1.14, 1.14, 1.14, 1], transition: { duration: 0.65 } },
  laugh: { rotate: [0, -12, 12, -12, 12, -6, 0], transition: { duration: 0.8 } },
  pet: { scaleY: [1, 0.76, 1.12, 0.96, 1], scaleX: [1, 1.2, 0.94, 1.02, 1], transition: { duration: 0.7 } },
  wakeup: { y: [0, -36, 0], scale: [1, 1.12, 1], rotate: [0, 0, 0], transition: { duration: 0.6 } },
  sleep: { scaleY: [1, 0.88, 0.95], rotate: [0, -8, -5], transition: { duration: 0.8 } },
}

const PARTICLE: Record<Interaction, string> = { love: '💗', fire: '🔥', laugh: '😂', pet: '✨', wakeup: '❗', sleep: '💤' }

export type DuelMove = Fight & { dx: number; dy: number; lunge: number }

type Props = {
  creature: Creature
  home: { x: number; y: number }
  effect?: Effect
  sleeping?: boolean
  /** Offset from home to the plaza: new creatures appear there and walk home. */
  spawnFrom?: { dx: number; dy: number }
  /** Offset from home to this creature's spot in the arena, plus the lunge toward its rival. */
  duel?: DuelMove
  bubble?: { text: string; nonce: number }
  selected: boolean
  mine: boolean
  onSelect: (c: Creature) => void
}

export const CreatureSprite = memo(function CreatureSprite({ creature, home, effect, sleeping, spawnFrom, duel, bubble, selected, mine, onSelect }: Props) {
  const reduce = useReducedMotion()
  const ko = isKO(creature)
  const hp = currentHp(creature)
  const isAsleep = !ko && (sleeping ?? creature.mood === 'sleepy')
  const baseMood = ko ? 'ko' : isAsleep ? 'sleepy' : creature.mood === 'sleepy' ? 'happy' : creature.mood
  const [reacting, setReacting] = useState<Reaction | null>(null)
  const [wander, setWander] = useState({ x: 0, y: 0, flip: false })
  const [dueling, setDueling] = useState(false)
  const [scope, animate] = useAnimate()
  const [, revive] = useState(0)

  useEffect(() => {
    if (!effect) return
    setReacting(effect.kind)
    const t = setTimeout(() => setReacting(null), 1100)
    return () => clearTimeout(t)
  }, [effect])

  // Re-render when a knockout ends so the creature gets back up.
  useEffect(() => {
    if (!ko || !creature.ko_until) return
    const t = setTimeout(() => revive((n) => n + 1), new Date(creature.ko_until).getTime() - Date.now() + 200)
    return () => clearTimeout(t)
  }, [ko, creature.ko_until])

  // Duel choreography: walk to the arena, face off, lunge, react, walk home.
  useEffect(() => {
    if (!duel) return
    const timers: ReturnType<typeof setTimeout>[] = []
    const at = (s: number, fn: () => void) => timers.push(setTimeout(fn, s * 1000))
    setDueling(true)
    setWander({ x: 0, y: 0, flip: duel.role === 'defender' })
    if (!reduce) {
      const { dx, dy, lunge } = duel
      const path =
        duel.role === 'attacker'
          ? { x: [0, dx, dx, dx + lunge, dx, dx, 0], y: [0, dy, dy, dy - 24, dy, dy, 0], times: [0, 0.22, 0.38, 0.44, 0.52, 0.8, 1] }
          : { x: [0, dx, dx, 0], y: [0, dy, dy, 0], times: [0, 0.22, 0.8, 1] }
      animate(scope.current, { x: path.x, y: path.y }, { duration: DUEL_SECONDS, times: path.times, ease: 'easeInOut' })
    }
    if (duel.took > 0) {
      at(2.5, () => setReacting('hit'))
      at(3.1, () => setReacting(null))
    }
    if (duel.won) {
      at(3.1, () => setReacting('win'))
      at(4.4, () => setReacting(null))
    }
    at(DUEL_SECONDS, () => setDueling(false))
    return () => timers.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- replay only for a new duel
  }, [duel?.nonce])

  // Local, non-networked strolls around home that avoid water and obstacles.
  useEffect(() => {
    if (isAsleep || ko || reduce || dueling) return
    let timer: ReturnType<typeof setTimeout>
    const step = () => {
      setWander((w) => {
        for (let i = 0; i < 5; i++) {
          const x = Math.round((Math.random() - 0.5) * 220)
          const y = Math.round((Math.random() - 0.5) * 110)
          if (!isBlocked(home.x + x, home.y + y)) return { x, y, flip: x < w.x }
        }
        return { x: 0, y: 0, flip: w.flip }
      })
      timer = setTimeout(step, 5000 + Math.random() * 7000)
    }
    timer = setTimeout(step, 800 + Math.random() * 5000)
    return () => clearTimeout(timer)
  }, [isAsleep, ko, reduce, dueling, home.x, home.y])

  const rarity = RARITY_STYLE[creature.rarity]
  const shiny = creature.rarity === 'legendary' || creature.rarity === 'epic'
  const pose = reduce ? undefined : reacting ? REACTION[reacting] : MOOD_LOOP[baseMood]

  return (
    <div
      className="absolute -translate-x-1/2 -translate-y-full"
      style={{ left: home.x, top: home.y, zIndex: dueling ? 1800 : selected ? 1850 : home.y }}
    >
      <motion.div
        initial={spawnFrom ? { x: spawnFrom.dx, y: spawnFrom.dy, scale: 0, opacity: 0 } : { scale: 0.6, opacity: 0 }}
        animate={spawnFrom ? { x: [spawnFrom.dx, spawnFrom.dx, 0], y: [spawnFrom.dy, spawnFrom.dy, 0], scale: [0, 1.3, 1], opacity: 1 } : { scale: 1, opacity: 1 }}
        transition={
          spawnFrom
            ? { x: { duration: 4, times: [0, 0.35, 1], ease: 'easeInOut' }, y: { duration: 4, times: [0, 0.35, 1], ease: 'easeInOut' }, scale: { duration: 0.9 }, opacity: { duration: 0.3 } }
            : { duration: 0.4, delay: Math.random() * 0.6 }
        }
      >
        <div ref={scope}>
          <motion.div animate={{ x: wander.x, y: wander.y }} transition={{ duration: 3.4, ease: 'easeInOut' }}>
            <button
              type="button"
              onClick={() => onSelect(creature)}
              aria-label={`${creature.name}, ${creature.species}${mine ? ', yours' : ''}`}
              className="group relative flex cursor-pointer flex-col items-center outline-none"
            >
              {spawnFrom && <SpawnRing />}
              {selected && (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute left-1/2 top-[78%] h-10 w-32 -translate-x-1/2 rounded-[50%] border-4 border-gold"
                  animate={{ scale: [1, 1.12, 1], opacity: [0.9, 0.5, 0.9] }}
                  transition={{ duration: 1.6, ...LOOP }}
                />
              )}
              {shiny && (
                <motion.div
                  aria-hidden
                  className="absolute left-1/2 top-[45%] h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full blur-xl"
                  style={{ background: rarity.bg }}
                  animate={{ opacity: [0.35, 0.75, 0.35], scale: [0.9, 1.08, 0.9] }}
                  transition={{ duration: 2.4, ...LOOP }}
                />
              )}
              <div className="transition-transform duration-200 group-hover:-translate-y-1.5 group-hover:scale-110 group-focus-visible:scale-110">
                <motion.div
                  // A fresh element per state: interrupting Motion's looping keyframes mid-flight throws.
                  key={reduce ? 'still' : (reacting ?? baseMood)}
                  className="relative"
                  style={{ transformOrigin: '50% 100%', filter: ko ? 'grayscale(0.85)' : undefined }}
                  animate={pose}
                >
                  <img
                    src={thumbUrl(creature)}
                    onError={(e) => {
                      const full = imageUrl(creature.image_path)
                      if (e.currentTarget.src !== full) e.currentTarget.src = full
                    }}
                    alt=""
                    draggable={false}
                    decoding="async"
                    className={`creature-cutout h-[120px] w-[120px] select-none object-contain ${wander.flip ? '-scale-x-100' : ''}`}
                  />
                </motion.div>
              </div>
              <div className="-mt-3 h-3 w-16 rounded-[50%] bg-coffee/25" aria-hidden />
              <span
                className={`mt-1 flex max-w-40 items-center gap-1 truncate rounded-full border-2 border-coffee px-2 py-0.5 font-display text-xs font-bold leading-tight shadow-sticker-sm transition-colors group-hover:bg-coffee group-hover:text-cream ${
                  selected ? 'bg-coffee text-cream' : 'bg-cream/95'
                }`}
                style={shiny && !selected ? { background: rarity.bg } : undefined}
              >
                {mine && <span className="text-[10px] text-pink" aria-hidden>●</span>}
                {creature.name}
              </span>
              <span className="pointer-events-none mt-0.5 hidden max-w-40 truncate rounded-full bg-coffee/80 px-2 text-[10px] font-bold text-cream group-hover:block">
                {creature.species}
              </span>
              {(hp < 100 || ko) && <HpBar hp={hp} />}
              {isAsleep && <Zzz />}
              {ko && <Dizzy />}
              <AnimatePresence>{effect && <Burst key={effect.nonce} effect={effect} />}</AnimatePresence>
              {duel && <FightFx key={duel.nonce} fight={duel} />}
              <AnimatePresence>{bubble && <Bubble key={bubble.nonce} text={bubble.text} />}</AnimatePresence>
            </button>
          </motion.div>
        </div>
      </motion.div>
    </div>
  )
})

function Bubble({ text }: { text: string }) {
  return (
    <motion.span
      className="pointer-events-none absolute bottom-[calc(100%-8px)] left-1/2 w-max max-w-48 -translate-x-1/2 rounded-2xl rounded-bl-sm border-2 border-coffee bg-white px-2.5 py-1.5 text-left text-xs font-bold leading-snug shadow-sticker-sm"
      initial={{ opacity: 0, y: 8, scale: 0.8 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6 }}
    >
      {text}
    </motion.span>
  )
}

function HpBar({ hp }: { hp: number }) {
  const color = hp > 60 ? '#8FB07A' : hp > 30 ? '#F3C969' : '#F2A39C'
  return (
    <span className="mt-0.5 block h-2.5 w-16 overflow-hidden rounded-full border-2 border-coffee bg-white" aria-label={`${hp} HP`}>
      <span className="block h-full transition-[width] duration-700" style={{ width: `${hp}%`, background: color }} />
    </span>
  )
}

function Dizzy() {
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 text-2xl"
      animate={{ rotate: 360 }}
      transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
    >
      💫
    </motion.span>
  )
}

function FightFx({ fight }: { fight: Fight }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0">
      {fight.role === 'defender' && (
        <motion.span
          className="absolute left-1/2 top-6 -translate-x-1/2 text-5xl"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.6, 1.2], opacity: [0, 1, 0] }}
          transition={{ duration: 0.7, delay: 2.4 }}
        >
          💥
        </motion.span>
      )}
      {fight.took > 0 && (
        <motion.span
          className="absolute left-1/2 top-0 -translate-x-1/2 font-display text-3xl font-black text-[#c2453a]"
          style={{ WebkitTextStroke: '1.5px #fff' }}
          initial={{ y: 0, opacity: 0 }}
          animate={{ y: -56, opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.8, delay: 2.5, times: [0, 0.1, 0.7, 1] }}
        >
          -{fight.took}
        </motion.span>
      )}
      {fight.won && (
        <motion.span
          className="absolute -top-10 left-1/2 -translate-x-1/2 text-3xl"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.4, 1], opacity: [0, 1, 0], y: [0, -10, -30] }}
          transition={{ duration: 1.8, delay: 3.1 }}
        >
          🏆
        </motion.span>
      )}
      {fight.ko && (
        <motion.span
          className="absolute -top-12 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-coffee bg-gold px-3 font-display text-xl font-black shadow-sticker-sm"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 1.35, 1, 1], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 2.6, delay: 2.8, times: [0, 0.15, 0.3, 1] }}
        >
          KO!
        </motion.span>
      )}
    </span>
  )
}

function Burst({ effect }: { effect: Effect }) {
  const symbol = PARTICLE[effect.kind]
  return (
    <motion.div className="pointer-events-none absolute inset-x-0 top-0" initial={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {Array.from({ length: 7 }, (_, i) => {
        const dx = (Math.random() - 0.5) * 110
        return (
          <motion.span
            key={i}
            className="absolute left-1/2 top-8 text-xl"
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
            animate={{ x: dx, y: -90 - Math.random() * 60, opacity: 0, scale: 1.2, rotate: dx / 3 }}
            transition={{ duration: 1.3 + Math.random() * 0.4, ease: 'easeOut', delay: i * 0.04 }}
          >
            {symbol}
          </motion.span>
        )
      })}
      <motion.span
        className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-coffee bg-cream px-2 py-0.5 text-[11px] font-extrabold shadow-sticker-sm"
        initial={{ y: 6, opacity: 0 }}
        animate={{ y: -6, opacity: [0, 1, 1, 0] }}
        transition={{ duration: 1.8, times: [0, 0.15, 0.75, 1] }}
      >
        {effect.by}
      </motion.span>
    </motion.div>
  )
}

function Zzz() {
  return (
    <span aria-hidden className="pointer-events-none absolute -right-2 top-0 font-display text-lg font-black text-coffee">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="absolute"
          initial={{ opacity: 0, x: 0, y: 0 }}
          animate={{ opacity: [0, 1, 0], x: [0, 10 + i * 4], y: [0, -26 - i * 8] }}
          transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8 }}
        >
          z
        </motion.span>
      ))}
    </span>
  )
}

function SpawnRing() {
  return (
    <>
      <motion.span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-gold"
        initial={{ scale: 0.2, opacity: 1 }}
        animate={{ scale: 3.2, opacity: 0 }}
        transition={{ duration: 1.4, delay: 0.2 }}
      />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2
        return (
          <motion.span
            key={i}
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 text-lg"
            initial={{ x: 0, y: 0, opacity: 0 }}
            animate={{ x: Math.cos(a) * 120, y: Math.sin(a) * 85, opacity: [0, 1, 0] }}
            transition={{ duration: 1.3, delay: 0.25 }}
          >
            ✨
          </motion.span>
        )
      })}
    </>
  )
}
