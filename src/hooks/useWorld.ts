import type { RealtimeChannel } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PUPUSA_QUIPS, pick } from '../lib/copy'
import { CREATURE_SELECT, supabase, type Battle, type Creature, type Profile } from '../lib/supabase'

export const MAX_CREATURES = 60

export type Interaction = 'love' | 'fire' | 'laugh' | 'pet' | 'sleep' | 'wakeup'
const KINDS: Interaction[] = ['love', 'fire', 'laugh', 'pet', 'sleep', 'wakeup']

/** Broadcast event per interaction. Reactions share one event; care actions have their own. */
const EVENT_OF: Record<Interaction, string> = {
  love: 'creature.react',
  fire: 'creature.react',
  laugh: 'creature.react',
  pet: 'creature.pet',
  sleep: 'creature.sleep',
  wakeup: 'creature.wakeup',
}
const EVENTS = [...new Set(Object.values(EVENT_OF))]

type Actor = { id: string; username: string; avatar: string }
type InteractionPayload = { creatureId: string; kind: Interaction; by: Actor }

export type PresenceUser = Actor & { status: 'exploring' | 'creating' | 'interacting' }
export type Effect = { kind: Interaction; nonce: number; by: string }
export type ActivityItem = { id: string; emoji: string; text: string }
/** One side of a duel, as seen by a creature sprite. `took` is the damage this creature received. */
export type Fight = { nonce: number; role: 'attacker' | 'defender'; opponentId: string; took: number; ko: boolean }

const VERB: Record<Interaction, [string, string]> = {
  love: ['💗', 'sent love to'],
  fire: ['🔥', 'is hyped about'],
  laugh: ['😂', 'laughed with'],
  pet: ['🐾', 'petted'],
  sleep: ['💤', 'tucked in'],
  wakeup: ['⏰', 'woke up'],
}

function isInteraction(event: string, p: unknown): p is InteractionPayload {
  const x = p as InteractionPayload
  return (
    !!x &&
    typeof x.creatureId === 'string' &&
    KINDS.includes(x.kind) &&
    EVENT_OF[x.kind] === event &&
    !!x.by &&
    typeof x.by.username === 'string' &&
    x.by.username.length <= 24 &&
    typeof x.by.avatar === 'string' &&
    x.by.avatar.length <= 16
  )
}

export function useWorld(profile: Profile) {
  const [creatures, setCreatures] = useState<Creature[]>([])
  const [loaded, setLoaded] = useState(false)
  const [spawned, setSpawned] = useState<Record<string, true>>({})
  const [online, setOnline] = useState<PresenceUser[]>([])
  const [activity, setActivity] = useState<ActivityItem[]>([])
  const [effects, setEffects] = useState<Record<string, Effect>>({})
  const [sleeping, setSleeping] = useState<Record<string, boolean>>({})
  const [fights, setFights] = useState<Record<string, Fight>>({})
  const seenBattles = useRef(new Set<string>())
  const [connected, setConnected] = useState(true)
  const [hostLine, setHostLine] = useState(() => pick(PUPUSA_QUIPS))

  const known = useRef(new Set<string>())
  const byId = useRef(new Map<string, Creature>())
  const world = useRef<RealtimeChannel | null>(null)
  const me = useRef<PresenceUser>({ ...profile, status: 'exploring' })
  const lastSent = useRef(0)

  useEffect(() => {
    byId.current = new Map(creatures.map((c) => [c.id, c]))
  }, [creatures])

  const log = useCallback((emoji: string, text: string) => {
    setActivity((list) => [{ id: crypto.randomUUID(), emoji, text }, ...list].slice(0, 25))
  }, [])

  /** Adds a creature once; later calls only merge fresh data (realtime and the creator's own response race). */
  const addCreature = useCallback(
    (c: Creature, announce: boolean) => {
      const isNew = !known.current.has(c.id)
      known.current.add(c.id)
      setCreatures((list) => {
        const old = list.find((x) => x.id === c.id)
        if (old) return list.map((x) => (x.id === c.id ? { ...old, ...c, creator: c.creator ?? old.creator } : x))
        return [c, ...list].slice(0, MAX_CREATURES)
      })
      if (!isNew || !announce) return
      setSpawned((s) => ({ ...s, [c.id]: true }))
      const who = c.creator?.username ?? 'Someone'
      if (c.rarity === 'legendary') {
        log('👑', `${who} created a LEGENDARY creature: ${c.name}!`)
        setHostLine(`A legendary ${c.species}? In MY world? Fine. I'm impressed.`)
      } else {
        log('✨', `${who} discovered ${c.name}, a ${c.rarity} ${c.species}`)
      }
    },
    [log],
  )

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('creatures')
      .select(CREATURE_SELECT)
      .order('created_at', { ascending: false })
      .limit(MAX_CREATURES)
    if (error) return console.error(error)
    for (const c of data as Creature[]) known.current.add(c.id)
    setCreatures(data as Creature[])
    setLoaded(true)
  }, [])

  const applyInteraction = useCallback(
    (p: InteractionPayload) => {
      const creature = byId.current.get(p.creatureId)
      if (!creature) return
      setEffects((e) => ({ ...e, [p.creatureId]: { kind: p.kind, nonce: performance.now() + Math.random(), by: p.by.username } }))
      if (p.kind === 'sleep') setSleeping((s) => ({ ...s, [p.creatureId]: true }))
      if (p.kind === 'wakeup') setSleeping((s) => ({ ...s, [p.creatureId]: false }))
      const [emoji, verb] = VERB[p.kind]
      log(emoji, `${p.by.username} ${verb} ${creature.name}`)
    },
    [log],
  )

  /** Plays a duel once, whether it arrives from our own RPC response or from Postgres Changes. */
  const applyBattle = useCallback(
    (b: Battle) => {
      if (seenBattles.current.has(b.id)) return
      seenBattles.current.add(b.id)
      const nonce = performance.now() + Math.random()
      const attackerLost = b.winner_id === b.defender_id
      setFights((f) => ({
        ...f,
        [b.attacker_id]: { nonce, role: 'attacker', opponentId: b.defender_id, took: attackerLost ? b.damage : 0, ko: attackerLost && b.knocked_out },
        [b.defender_id]: { nonce, role: 'defender', opponentId: b.attacker_id, took: attackerLost ? 0 : b.damage, ko: !attackerLost && b.knocked_out },
      }))
      const a = byId.current.get(b.attacker_id)
      const d = byId.current.get(b.defender_id)
      if (!a || !d) return
      const loser = attackerLost ? a : d
      log('⚔️', `${a.name} used ${b.move} on ${d.name}. ${loser.name} lost ${b.damage} HP`)
      if (b.knocked_out) log('💫', `${loser.name} is knocked out!`)
    },
    [log],
  )

  // Persistent state: initial load + Postgres Changes.
  useEffect(() => {
    load()
    let subscribedOnce = false
    const db = supabase
      .channel('db-creatures')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'creatures' }, async ({ new: row }) => {
        if (known.current.has(row.id)) return
        const { data } = await supabase.from('creatures').select(CREATURE_SELECT).eq('id', row.id).single()
        if (data) addCreature(data as Creature, true)
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'creatures' }, ({ new: row }) => {
        const c = row as Creature
        const before = byId.current.get(c.id)
        setCreatures((list) => list.map((x) => (x.id === c.id ? { ...x, ...c, creator: x.creator } : x)))
        if (before && c.popularity > before.popularity && c.popularity % 5 === 0) {
          log('🌟', `${before.name} is getting a lot of love: ${c.popularity} reactions`)
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'battles' }, ({ new: row }) => applyBattle(row as Battle))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'battles' }, ({ new: row }) => {
        const b = row as Battle
        if (b.narration && Date.now() - new Date(b.created_at).getTime() < 90_000) {
          setHostLine(b.narration)
          log('🎙️', b.narration)
        }
      })
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED')
        if (status === 'SUBSCRIBED') {
          if (subscribedOnce) load() // recover anything missed while disconnected
          subscribedOnce = true
        }
      })
    return () => {
      supabase.removeChannel(db)
    }
  }, [load, addCreature, applyBattle, log])

  // Ephemeral state: Presence + Broadcast on the authorized "world" channel.
  useEffect(() => {
    let channel: RealtimeChannel | null = null
    let cancelled = false
    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (cancelled) return
      if (data.session) await supabase.realtime.setAuth(data.session.access_token)
      let subscribedAt = 0
      channel = supabase.channel('world', {
        config: { private: true, presence: { key: profile.id }, broadcast: { self: false } },
      })
      for (const event of EVENTS) {
        channel.on('broadcast', { event }, ({ payload }) => {
          if (isInteraction(event, payload)) applyInteraction(payload)
        })
      }
      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel!.presenceState<PresenceUser>()
          setOnline(Object.values(state).map((metas) => metas[0]))
        })
        .on('presence', { event: 'join' }, ({ key, newPresences }) => {
          const user = newPresences[0] as unknown as PresenceUser | undefined
          if (key !== profile.id && user && Date.now() - subscribedAt > 2500) {
            log('👋', `${user.username} entered the world`)
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            subscribedAt = Date.now()
            await channel!.track(me.current)
          }
        })
      world.current = channel
    })()
    return () => {
      cancelled = true
      if (channel) supabase.removeChannel(channel)
      world.current = null
    }
  }, [profile.id, applyInteraction, log])

  const interact = useCallback(
    (creatureId: string, kind: Interaction) => {
      const now = Date.now()
      if (now - lastSent.current < 350) return // keep the shared channel calm
      lastSent.current = now
      const by = { id: profile.id, username: profile.username, avatar: profile.avatar }
      const payload: InteractionPayload = { creatureId, kind, by }
      applyInteraction(payload)
      world.current?.send({ type: 'broadcast', event: EVENT_OF[kind], payload })
    },
    [profile, applyInteraction],
  )

  const setStatus = useCallback((status: PresenceUser['status']) => {
    if (me.current.status === status) return
    me.current = { ...me.current, status }
    world.current?.track(me.current)
  }, [])

  return { creatures, loaded, spawned, online, activity, effects, sleeping, fights, connected, hostLine, setHostLine, addCreature, applyBattle, interact, setStatus }
}
