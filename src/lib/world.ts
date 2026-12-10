// World layout: one logical map, independent of the viewport size.
// Every coordinate in this file is in world pixels (0..WORLD_W, 0..WORLD_H).

export const WORLD_W = 2400
export const WORLD_H = 1600

export type ZoneId = 'plaza' | 'bay' | 'forest' | 'arena' | 'sunset' | 'garden'
export type Zone = { id: ZoneId; name: string; emoji: string; x: number; y: number; blurb: string }

export const ZONES: Zone[] = [
  { id: 'plaza', name: 'Pupusa Plaza', emoji: '🐶', x: 1180, y: 860, blurb: 'The heart of the world. New creatures arrive here.' },
  { id: 'arena', name: 'The Duel Grounds', emoji: '⚔️', x: 1180, y: 330, blurb: 'Friendly duels. Pillows only.' },
  { id: 'bay', name: 'Murciélago Bay', emoji: '🏖️', x: 2000, y: 980, blurb: 'Warm sand, Pacific breeze and suspicious pelicans.' },
  { id: 'forest', name: 'Pacoche Forest', emoji: '🌳', x: 420, y: 430, blurb: 'Dry forest trails, ceibos and howler monkeys.' },
  { id: 'sunset', name: 'Sunset Point', emoji: '🌅', x: 1800, y: 1400, blurb: 'Hammocks, lanterns and the best view of the Pacific.' },
  { id: 'garden', name: 'Discovery Garden', emoji: '🌺', x: 520, y: 1230, blurb: 'Rare finds and soulmates bloom here.' },
]

export const zoneById = (id: ZoneId) => ZONES.find((z) => z.id === id)!

/** The Pacific is on the east side: ocean where x > shoreX(y). Sand runs ~180px inland from it. */
export const shoreX = (y: number) => 2140 + 70 * Math.sin(y / 210) - Math.max(0, (y - 1150) * 0.35)
export const SAND_WIDTH = 180

/** A small river from the north that flows into the bay. Polyline + width. */
export const RIVER: [number, number][] = [
  [1560, -40],
  [1600, 120],
  [1700, 260],
  [1840, 380],
  [1990, 470],
  [2280, 560],
]
export const RIVER_WIDTH = 64
/** The wooden bridge crosses the river here (path from the Duel Grounds to the bay). */
export const BRIDGE = { x: 1772, y: 322, angle: 52 }

/** Pond inside the Discovery Garden. */
export const POND = { x: 600, y: 1330, rx: 150, ry: 80 }

/** Pupusa statue at the center of the plaza. */
export const STATUE = { x: 1180, y: 820, r: 80 }

/** Circular duel platform. Creatures walk to the spots during a duel. */
export const ARENA = { x: 1180, y: 330, r: 160 }
export const ARENA_SPOTS = { attacker: { x: 1075, y: 360 }, defender: { x: 1285, y: 360 } }

/** Where newly created creatures appear before walking to their home. */
export const SPAWN_POINT = { x: 1180, y: 930 }

function distToSegment(px: number, py: number, [ax, ay]: [number, number], [bx, by]: [number, number]) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function distToRiver(x: number, y: number) {
  let d = Infinity
  for (let i = 0; i < RIVER.length - 1; i++) d = Math.min(d, distToSegment(x, y, RIVER[i], RIVER[i + 1]))
  return d
}

export const isWater = (x: number, y: number) =>
  x > shoreX(y) || distToRiver(x, y) < RIVER_WIDTH / 2 || ((x - POND.x) / POND.rx) ** 2 + ((y - POND.y) / POND.ry) ** 2 < 1

let obstacles: { x: number; y: number; r: number }[] = []
/** Tall props (trees, palms, stalls...) registered by the scenery, anchored at their base. */
export function registerObstacles(list: { x: number; y: number; r: number }[]) {
  obstacles = list
}

/** Places a creature cannot stand: water (with a margin), the statue, the arena floor and the map edges. */
export function isBlocked(x: number, y: number) {
  if (x < 90 || x > WORLD_W - 60 || y < 150 || y > WORLD_H - 40) return true
  if (x > shoreX(y) - 40) return true
  if (distToRiver(x, y) < RIVER_WIDTH / 2 + 40) return true
  if (((x - POND.x) / (POND.rx + 50)) ** 2 + ((y - POND.y) / (POND.ry + 40)) ** 2 < 1) return true
  if (Math.hypot(x - STATUE.x, y - STATUE.y) < STATUE.r + 40) return true
  if (Math.hypot(x - ARENA.x, y - ARENA.y) < ARENA.r + 30) return true
  // Behind a tall prop (above its base on screen) its canopy would hide the creature.
  for (const o of obstacles) {
    if (Math.abs(x - o.x) < o.r + 35 && y > o.y - o.r * 2.6 && y < o.y + 30) return true
  }
  return false
}

/** Nearest free spot, searching outward in a deterministic spiral. */
export function freeSpot(x: number, y: number) {
  if (!isBlocked(x, y)) return { x, y }
  for (let r = 40; r < 900; r += 40) {
    for (let a = 0; a < 16; a++) {
      const nx = x + Math.cos((a / 16) * Math.PI * 2 + r) * r
      const ny = y + Math.sin((a / 16) * Math.PI * 2 + r) * r
      if (!isBlocked(nx, ny)) return { x: nx, y: ny }
    }
  }
  return { x: SPAWN_POINT.x, y: SPAWN_POINT.y }
}

/**
 * Home spot of every creature, from its stored percentage position: moved out of
 * water and obstacles, then gently spread so creatures do not pile on each other.
 * Deterministic for the same input, so every client places creatures alike.
 */
export function layoutHomes(creatures: { id: string; position_x: number; position_y: number }[]) {
  const pts = creatures.map((c) => ({ id: c.id, ...freeSpot((c.position_x / 100) * WORLD_W, (c.position_y / 100) * WORLD_H) }))
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]
        const b = pts[j]
        const dx = b.x - a.x
        const dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 1
        if (d >= 120) continue
        const push = (120 - d) / 2
        const ux = (dx / d) * push
        const uy = (dy / d) * push
        if (!isBlocked(a.x - ux, a.y - uy)) Object.assign(a, { x: a.x - ux, y: a.y - uy })
        if (!isBlocked(b.x + ux, b.y + uy)) Object.assign(b, { x: b.x + ux, y: b.y + uy })
      }
    }
  }
  return new Map(pts.map((p) => [p.id, { x: Math.round(p.x), y: Math.round(p.y) }]))
}

/** Nearest zone, for messages like "a new creature appeared near Murciélago Bay". */
export function zoneAt(x: number, y: number) {
  return ZONES.reduce((best, z) => (Math.hypot(z.x - x, z.y - y) < Math.hypot(best.x - x, best.y - y) ? z : best))
}

/**
 * Home for one new creature next to already placed ones: start from its stored
 * spot, then step away from close neighbours. Existing creatures never move,
 * so a new arrival does not make everyone else jump.
 */
export function settleHome(c: { position_x: number; position_y: number }, placed: Iterable<{ x: number; y: number }>) {
  const others = [...placed]
  let p = freeSpot((c.position_x / 100) * WORLD_W, (c.position_y / 100) * WORLD_H)
  for (let iter = 0; iter < 12; iter++) {
    const near = others.find((o) => Math.hypot(o.x - p.x, o.y - p.y) < 115)
    if (!near) break
    const d = Math.hypot(p.x - near.x, p.y - near.y) || 1
    const next = { x: p.x + ((p.x - near.x) / d) * 70 + (iter % 2 ? 25 : -25), y: p.y + ((p.y - near.y) / d) * 70 }
    if (isBlocked(next.x, next.y)) p = freeSpot(next.x, next.y)
    else p = next
  }
  return { x: Math.round(p.x), y: Math.round(p.y) }
}
