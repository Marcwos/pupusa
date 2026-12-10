import { AnimatePresence, motion, useMotionValueEvent } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useCamera } from '../hooks/useCamera'
import { useWorld } from '../hooks/useWorld'
import { COOKING_LINES, pick, PUPUSA_QUIPS, type Vibe } from '../lib/copy'
import { ACHIEVEMENTS } from '../lib/progression'
import { CREATURE_SELECT, isKO, supabase, type Creature, type Profile } from '../lib/supabase'
import { ARENA, ARENA_SPOTS, registerObstacles, settleHome, SPAWN_POINT, WORLD_H, WORLD_W, zoneAt, zoneById, type Zone } from '../lib/world'
import { CreatePanel, RevealModal } from './CreatePanel'
import { CreatureSheet } from './CreatureSheet'
import { CreatureSprite } from './CreatureSprite'
import { autoPhase, DayCycle, PHASES, type Phase } from './DayCycle'
import { ActivityFeed, ActivityList, DuelBanner, Header, HostBubble, Minimap, NavCluster, Popover, PresenceList, Ranking } from './Hud'
import { Passport } from './Passport'
import { Pupusa } from './Pupusa'
import { Ambient, LANTERNS, OBSTACLES, Props, Terrain } from './Scenery'
import { Toasts, useToasts } from './Toasts'

type Gen =
  | { status: 'idle' }
  | { status: 'cooking'; prompt: string; vibe: Vibe | null; started: number }
  | { status: 'error'; prompt: string; vibe: Vibe | null; error: string }
  | { status: 'done'; creature: Creature }

const isDesktop = () => window.innerWidth >= 640

// Creatures never stand behind trees, stalls or palms, where the canopy would hide them.
registerObstacles(OBSTACLES)

export function World({ profile, deepLinkId }: { profile: Profile; deepLinkId: string | null }) {
  const { toasts, notify, dismiss } = useToasts()
  const viewport = useRef<HTMLDivElement>(null)
  const cam = useCamera(viewport)
  const homes = useRef(new Map<string, { x: number; y: number }>())
  const focusRef = useRef<(c: Creature) => void>(() => {})

  /** Stable home per creature: computed once, so new arrivals never make others jump. */
  const homeOf = useCallback((c: Creature) => {
    let h = homes.current.get(c.id)
    if (!h) {
      h = settleHome(c, homes.current.values())
      homes.current.set(c.id, h)
    }
    return h
  }, [])

  const w = useWorld(profile, {
    onSpawn: (c) => {
      const h = homeOf(c)
      notify({
        emoji: '✨',
        title: `${c.name} just appeared`,
        body: `A ${c.rarity} ${c.species} near ${zoneAt(h.x, h.y).name}`,
        action: { label: 'Go', onClick: () => focusRef.current(c) },
      })
    },
    onLevelUp: (l) => {
      notify({ emoji: '🎉', title: `Level ${l.level}: ${l.title}!`, body: 'Pupusa is mildly impressed. That is a lot.', tone: 'celebrate' })
      w.setHostLine(`${l.title}? Look at you. I'll allow it.`)
    },
    onAchievement: (code) => {
      const a = ACHIEVEMENTS[code]
      if (a) notify({ emoji: a.emoji, title: `Achievement: ${a.title}`, body: `${a.description} +${a.xp} XP`, tone: 'celebrate' })
    },
  })
  const { creatures, setStatus, setHostLine, addCreature, interact } = w

  const [selected, setSelected] = useState<Creature | null>(null)
  const [creating, setCreating] = useState(false)
  const [gen, setGen] = useState<Gen>({ status: 'idle' })
  const [panel, setPanel] = useState<'ranking' | 'activity' | 'presence' | null>(null)
  const [passport, setPassport] = useState(false)
  const [mapOpen, setMapOpen] = useState(isDesktop)
  const [phase, setPhase] = useState<Phase>(autoPhase)
  const [bubbles, setBubbles] = useState<Record<string, { text: string; nonce: number }>>({})
  const mineCursor = useRef(0)
  const spawnOffsets = useRef(new Map<string, { dx: number; dy: number }>())
  /** Stable object per creature, so re-renders never restart its arrival walk. */
  const spawnFor = (c: Creature, home: { x: number; y: number }) => {
    if (!w.spawned[c.id]) return undefined
    let o = spawnOffsets.current.get(c.id)
    if (!o) {
      o = { dx: SPAWN_POINT.x - home.x, dy: SPAWN_POINT.y - home.y }
      spawnOffsets.current.set(c.id, o)
    }
    return o
  }

  const say = useCallback((id: string, text: string) => {
    const nonce = performance.now()
    setBubbles((b) => ({ ...b, [id]: { text, nonce } }))
    setTimeout(
      () =>
        setBubbles((b) => {
          if (b[id]?.nonce !== nonce) return b
          const next = { ...b }
          delete next[id]
          return next
        }),
      4500,
    )
  }, [])

  /** Flies to a creature, leaving room for the sheet (side panel on desktop, bottom sheet on phones). */
  const focus = useCallback(
    (c: Creature) => {
      const h = homeOf(c)
      const z = Math.max(cam.z.get(), 0.85)
      const dx = isDesktop() ? 205 / z : 0
      const dy = isDesktop() ? -40 : (window.innerHeight * 0.26) / z
      cam.flyTo(h.x + dx, h.y - 60 + dy, z)
    },
    [cam, homeOf],
  )

  const open = useCallback(
    (c: Creature) => {
      setSelected(c)
      focus(c)
      window.history.replaceState(null, '', `/c/${c.id}`)
    },
    [focus],
  )
  useEffect(() => {
    focusRef.current = open
  }, [open])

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

  const dueling = w.duels.length > 0 && w.duels[0].battle.attacker_user_id === profile.id
  useEffect(
    () => setStatus(gen.status === 'cooking' || creating ? 'creating' : dueling ? 'dueling' : selected ? 'interacting' : 'exploring'),
    [creating, gen.status, dueling, selected, setStatus],
  )

  // Pupusa keeps talking every now and then.
  useEffect(() => {
    const t = setInterval(() => !document.hidden && setHostLine(pick(PUPUSA_QUIPS)), 24000)
    return () => clearInterval(t)
  }, [setHostLine])

  // Ambient life: creatures chat in their own voice and greet neighbours. Local only, no AI calls.
  const creaturesRef = useRef(creatures)
  useEffect(() => {
    creaturesRef.current = creatures
  }, [creatures])
  useEffect(() => {
    const t = setInterval(() => {
      const awake = creaturesRef.current.filter((c) => !isKO(c))
      if (document.hidden || awake.length === 0) return
      const a = pick(awake)
      if (Math.random() < 0.55 && a.catchphrases?.length) return say(a.id, pick(a.catchphrases))
      const ha = homeOf(a)
      const b = awake.find((o) => o.id !== a.id && Math.hypot(homeOf(o).x - ha.x, homeOf(o).y - ha.y) < 280)
      if (!b) return
      say(a.id, pick(['👋', '💞', '🎶', '🤝', '😆', '🥥']))
      setTimeout(() => say(b.id, pick(['👋', '😊', '💞', '🎶'])), 700)
    }, 6500)
    return () => clearInterval(t)
  }, [homeOf, say])

  // Exploring Murciélago Bay or Pacoche Forest unlocks their achievements (once).
  const visited = useRef(new Set<string>())
  const lastCheck = useRef(0)
  const checkZone = () => {
    const now = Date.now()
    if (now - lastCheck.current < 700) return
    lastCheck.current = now
    const c = cam.center()
    for (const id of ['bay', 'forest'] as const) {
      const z = zoneById(id)
      if (!visited.current.has(id) && Math.hypot(z.x - c.x, z.y - c.y) < 380) {
        visited.current.add(id)
        supabase.rpc('visit_zone', { p_zone: id }).then(() => {})
      }
    }
  }
  useMotionValueEvent(cam.x, 'change', checkZone)
  useMotionValueEvent(cam.y, 'change', checkZone)

  async function generate(prompt: string, vibe: Vibe | null) {
    setCreating(false)
    setGen({ status: 'cooking', prompt, vibe, started: Date.now() })
    const { data, error } = await supabase.functions.invoke<{ creature: Creature }>('generate-creature', { body: { prompt, vibe } })
    if (error || !data?.creature) {
      let message = 'Pupusa lost the connection to the creature lab. Check your internet and try again.'
      try {
        const body = await (error as { context?: Response }).context?.json()
        if (body?.error) message = body.error
      } catch {
        /* keep the default message */
      }
      setGen({ status: 'error', prompt, vibe, error: message })
      setCreating(true)
      return
    }
    addCreature(data.creature, true)
    setGen({ status: 'done', creature: data.creature })
    setHostLine(data.creature.pupusa_says ?? `Welcome, ${data.creature.name}. Behave. Or don't.`)
  }

  const goTo = (target: string) => {
    if (target === 'arena') return cam.flyTo(ARENA.x, ARENA.y + 40, 0.9)
    const c = creatures.find((x) => x.id === target)
    if (c) open(c)
  }

  const mine = creatures.filter((c) => c.creator_id === profile.id)
  const findMine = () => {
    if (!mine.length) return
    open(mine[mineCursor.current++ % mine.length])
  }

  const live = selected ? (creatures.find((c) => c.id === selected.id) ?? selected) : null
  const asleep = (c: Creature) => w.sleeping[c.id] ?? c.mood === 'sleepy'
  const index = new Map(creatures.map((c) => [c.id, c]))
  const activeDuel = w.duels[0]

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#87C5D5]">
      <div ref={viewport} className="absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing" aria-label="Pupusa world. Drag to explore, scroll or pinch to zoom.">
        <motion.div className="absolute left-0 top-0" style={{ x: cam.x, y: cam.y, scale: cam.z, width: WORLD_W, height: WORLD_H, transformOrigin: '0 0' }}>
          <Terrain />
          <Props />
          {creatures.map((c) => {
            const home = homeOf(c)
            const fight = w.fights[c.id]
            const spot = fight && (fight.role === 'attacker' ? ARENA_SPOTS.attacker : ARENA_SPOTS.defender)
            const foe = fight && index.get(fight.opponentId)
            return (
              <CreatureSprite
                key={c.id}
                creature={c}
                home={home}
                effect={w.effects[c.id]}
                sleeping={w.sleeping[c.id]}
                spawnFrom={spawnFor(c, home)}
                duel={fight && spot && foe ? { ...fight, dx: spot.x - home.x, dy: spot.y - home.y, lunge: fight.role === 'attacker' ? 110 : 0 } : undefined}
                bubble={bubbles[c.id]}
                selected={selected?.id === c.id}
                mine={c.creator_id === profile.id}
                onSelect={open}
              />
            )
          })}
          <Ambient />
          <ArenaCheers cheers={w.cheers} />
          <DayCycle phase={phase} lanterns={LANTERNS} />
        </motion.div>
      </div>

      {w.loaded && creatures.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="sticker max-w-sm p-5 text-center">
            <p className="font-display text-2xl font-black">This coast is suspiciously quiet.</p>
            <p className="mt-1 font-bold opacity-75">Create the first creature and Pupusa will finally have someone to judge.</p>
          </div>
        </div>
      )}

      <Header connected={w.connected} online={w.online} profile={profile} xp={w.xp} panel={panel} setPanel={setPanel} onPassport={() => setPassport(true)} />
      <AnimatePresence>
        {mapOpen && (
          <Minimap
            cam={cam}
            dots={creatures.map((c) => ({ id: c.id, ...homeOf(c), mine: c.creator_id === profile.id }))}
            duel={!!activeDuel}
            onJump={(x, y) => cam.flyTo(x, y)}
          />
        )}
      </AnimatePresence>
      <NavCluster
        onZoom={cam.zoomBy}
        onHome={() => cam.flyTo(SPAWN_POINT.x, SPAWN_POINT.y - 80)}
        onZone={(z: Zone) => cam.flyTo(z.x, z.y, 0.8)}
        onMine={findMine}
        hasMine={mine.length > 0}
        phase={phase}
        onPhase={() => setPhase(PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length])}
        mapOpen={mapOpen}
        onMap={() => setMapOpen(!mapOpen)}
      />
      <ActivityFeed items={w.activity} onGo={goTo} />
      <AnimatePresence>
        {panel === 'activity' && (
          <Popover key="activity" title="What’s happening" onClose={() => setPanel(null)}>
            <ActivityList
              items={w.activity}
              onGo={(t) => {
                setPanel(null)
                goTo(t)
              }}
            />
          </Popover>
        )}
        {panel === 'presence' && (
          <Popover key="presence" title={`${w.online.length} explorers online`} onClose={() => setPanel(null)}>
            <PresenceList users={w.online} me={profile.id} />
          </Popover>
        )}
        {panel === 'ranking' && (
          <Popover key="ranking" title="Rankings" onClose={() => setPanel(null)}>
            <Ranking
              onPick={(c) => {
                setPanel(null)
                addCreature(c, false)
                open(c)
              }}
            />
          </Popover>
        )}
      </AnimatePresence>

      <HostBubble line={w.hostLine} hidden={!!selected || !!activeDuel} />
      <Toasts toasts={toasts} dismiss={dismiss} />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1200] flex flex-col items-center gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence>
          {activeDuel && <DuelBanner key={activeDuel.battle.id} duel={activeDuel} onWatch={() => cam.flyTo(ARENA.x, ARENA.y + 40, 0.95)} onCheer={w.cheer} />}
        </AnimatePresence>
        <CreateButton gen={gen} empty={creatures.length === 0} onClick={() => gen.status !== 'cooking' && setCreating(true)} />
      </div>

      <AnimatePresence>
        {live && (
          <CreatureSheet
            key={live.id}
            creature={live}
            userId={profile.id}
            sleeping={asleep(live)}
            fighters={mine}
            onBattle={(b) => {
              w.applyBattle(b)
              cam.flyTo(ARENA.x + (isDesktop() ? 205 / Math.max(cam.z.get(), 0.85) : 0), ARENA.y + 40, Math.max(cam.z.get(), 0.85))
            }}
            onClose={close}
            onInteract={(kind) => interact(live.id, kind)}
            onOpen={(c) => {
              addCreature(c, false)
              open(c)
            }}
            onLocate={() => focus(live)}
            onSay={(text) => say(live.id, text)}
            onPatch={(patch) => w.patchCreature(live.id, patch)}
            notify={notify}
          />
        )}
        {creating && (
          <CreatePanel
            key="create"
            initialPrompt={gen.status === 'error' ? gen.prompt : ''}
            initialVibe={gen.status === 'error' ? gen.vibe : null}
            error={gen.status === 'error' ? gen.error : null}
            onClose={() => {
              setCreating(false)
              if (gen.status === 'error') setGen({ status: 'idle' })
            }}
            onSubmit={generate}
          />
        )}
        {gen.status === 'done' && (
          <RevealModal
            key="reveal"
            creature={gen.creature}
            onClose={() => setGen({ status: 'idle' })}
            onAgain={() => {
              setGen({ status: 'idle' })
              setCreating(true)
            }}
            onMeet={() => {
              const c = gen.creature
              setGen({ status: 'idle' })
              cam.flyTo(SPAWN_POINT.x, SPAWN_POINT.y - 60, 0.95)
              setTimeout(() => open(c), 3200) // let it walk home from the plaza first
            }}
          />
        )}
        {passport && (
          <Passport
            key="passport"
            profile={profile}
            xp={w.xp ?? 0}
            onClose={() => setPassport(false)}
            onOpen={(c) => {
              setPassport(false)
              addCreature(c, false)
              open(c)
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

function CreateButton({ gen, empty, onClick }: { gen: Gen; empty: boolean; onClick: () => void }) {
  const [line, setLine] = useState(0)
  const cooking = gen.status === 'cooking'
  useEffect(() => {
    if (!cooking) return
    const t = setInterval(() => setLine((l) => (l + 1) % COOKING_LINES.length), 2600)
    return () => clearInterval(t)
  }, [cooking])
  if (cooking) {
    return (
      <div role="status" className="sticker pointer-events-auto flex items-center gap-3 rounded-full bg-pink py-2 pl-2 pr-5">
        <motion.div animate={{ y: [0, -6, 0], rotate: [-8, 8, -8] }} transition={{ duration: 0.9, repeat: Infinity }}>
          <Pupusa size={42} />
        </motion.div>
        <div className="leading-tight">
          <p className="font-display font-black">{COOKING_LINES[line]}</p>
          <p className="text-xs font-bold opacity-70">Keep exploring. Pupusa will call you.</p>
        </div>
      </div>
    )
  }
  return (
    <motion.button
      onClick={onClick}
      className="press pointer-events-auto flex min-h-14 items-center gap-2 rounded-full border-3 border-coffee bg-pink px-7 py-3.5 font-display text-xl font-black shadow-sticker"
      whileHover={{ scale: 1.04 }}
      animate={empty ? { scale: [1, 1.06, 1] } : undefined}
      transition={empty ? { duration: 1.4, repeat: Infinity } : undefined}
    >
      <Sparkles size={22} strokeWidth={2.75} /> Create a creature
    </motion.button>
  )
}

/** Spectator cheers float above the Duel Grounds for everyone. */
function ArenaCheers({ cheers }: { cheers: { id: string; emoji: string; by: string }[] }) {
  return (
    <div className="pointer-events-none absolute" style={{ left: ARENA.x, top: ARENA.y - 40, zIndex: 1900 }}>
      <AnimatePresence>
        {cheers.map((c, i) => (
          <motion.span
            key={c.id}
            className="absolute text-3xl"
            initial={{ x: ((i * 53) % 240) - 120, y: 40, opacity: 0, scale: 0.5 }}
            animate={{ y: -120, opacity: [0, 1, 1, 0], scale: 1.2 }}
            transition={{ duration: 2.4, ease: 'easeOut' }}
          >
            {c.emoji}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  )
}
