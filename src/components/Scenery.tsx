import { memo, type CSSProperties, type ReactNode } from 'react'
import { ARENA, ARENA_SPOTS, BRIDGE, POND, RIVER, RIVER_WIDTH, SAND_WIDTH, STATUE, WORLD_H, WORLD_W, ZONES, distToRiver, isWater, shoreX } from '../lib/world'
import './scenery.css'

// ---------------------------------------------------------------------------
// Palette and small helpers
// ---------------------------------------------------------------------------

const INK = '#49352C'
const WOOD = '#B98A5E'
const WOOD_LIGHT = '#D9B98F'
const WOOD_DARK = '#8A6650'
const STONE = '#CFC3B5'
const STONE_DARK = '#A99C8C'
const CORAL = '#F2A39C'
const YELLOW = '#F4D58A'
const BLUE = '#87C5D5'
const CREAM = '#FAF3E7'

type Pt = [number, number]
type Tone = { back: string; front: string; hi: string; shade: string }

const GREENS: Tone[] = [
  { back: '#6F9A5E', front: '#86AE6C', hi: '#A9C98C', shade: '#5A8150' },
  { back: '#7F9F68', front: '#8FB07A', hi: '#B8CCA4', shade: '#66874F' },
  { back: '#5F8A57', front: '#79A363', hi: '#9EC283', shade: '#4C7246' },
  { back: '#87A35C', front: '#9AB66B', hi: '#C3D69A', shade: '#6F8C4A' },
]
const GUAYACAN: Tone = { back: '#E2A93A', front: '#F0C552', hi: '#FBE3A0', shade: '#C98E2C' }

/** Deterministic PRNG so the world never changes between renders or clients. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const f = (n: number) => Math.round(n * 10) / 10
const circ = (x: number, y: number, r: number) => `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0`
const ell = (x: number, y: number, rx: number, ry: number) =>
  `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0`

/** Catmull-Rom curve through the control points, sampled every ~step px. */
function spline(pts: Pt[], step = 10): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let k = 0; k < n; k++) {
      const t = k / n
      const c = (a: number, b: number, d: number, e: number) =>
        0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (-a + 3 * b - 3 * d + e) * t * t * t)
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Smooth closed outline through points (quadratic curves between midpoints). */
function smoothClosed(pts: Pt[]) {
  const n = pts.length
  const mid = (a: Pt, b: Pt) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`
  let d = `M${mid(pts[n - 1], pts[0])}`
  for (let i = 0; i < n; i++) d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${mid(pts[i], pts[(i + 1) % n])}`
  return d + 'Z'
}

function blob(cx: number, cy: number, rx: number, ry: number, rnd: () => number, n = 9, jitter = 0.35) {
  const a0 = rnd() * Math.PI * 2
  const pts: Pt[] = []
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2
    const k = 1 - jitter / 2 + rnd() * jitter
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k])
  }
  return smoothClosed(pts)
}

/** Closed ribbon around a polyline with a varying width and rounded ends. */
function ribbon(line: Pt[], width: (i: number) => number) {
  const L: Pt[] = []
  const R: Pt[] = []
  const dir = (i: number) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
  }
  line.forEach((p, i) => {
    const [dx, dy] = dir(i)
    const w = width(i) / 2
    L.push([p[0] - dy * w, p[1] + dx * w])
    R.push([p[0] + dy * w, p[1] - dx * w])
  })
  const [sx, sy] = dir(0)
  const [ex, ey] = dir(line.length - 1)
  const s = line[0]
  const e = line[line.length - 1]
  const ws = width(0) / 2
  const we = width(line.length - 1) / 2
  return smoothClosed([[s[0] - sx * ws, s[1] - sy * ws], ...L, [e[0] + ex * we, e[1] + ey * we], ...R.reverse()])
}

/** Palm-like leaf from (x0,y0) to (x1,y1), bulging by `w` and drooping by `droop`. */
function leaf(x0: number, y0: number, x1: number, y1: number, w: number, droop = 0) {
  const mx = (x0 + x1) / 2
  const my = (y0 + y1) / 2 + droop
  const d = Math.hypot(x1 - x0, y1 - y0) || 1
  const nx = -(y1 - y0) / d
  const ny = (x1 - x0) / d
  return `M${f(x0)} ${f(y0)}Q${f(mx + nx * w)} ${f(my + ny * w)} ${f(x1)} ${f(y1)}Q${f(mx - nx * w)} ${f(my - ny * w)} ${f(x0)} ${f(y0)}Z`
}

// ---------------------------------------------------------------------------
// Paths, clear areas and placement rules
// ---------------------------------------------------------------------------

const PLAZA = { x: 1180, y: 845, r: 196 }
const bridgeEnd = (s: number): Pt => {
  const a = (-BRIDGE.angle * Math.PI) / 180
  return [BRIDGE.x + Math.cos(a) * 62 * s, BRIDGE.y + Math.sin(a) * 62 * s]
}

type Way = { pts: Pt[]; w: number }
const MAIN: Way[] = [
  { pts: [[1180, 700], [1162, 640], [1204, 575], [1186, 505], [1180, 470]], w: 48 }, // plaza → duel grounds
  { pts: [[1360, 870], [1500, 906], [1650, 872], [1790, 926], [1885, 980], [1965, 1004]], w: 48 }, // plaza → bay
  { pts: [[1010, 790], [872, 730], [742, 652], [622, 572], [522, 500], [440, 440]], w: 46 }, // plaza → forest
  { pts: [[1010, 935], [880, 1004], [742, 1040], [612, 1075], [548, 1118], [528, 1192]], w: 44 }, // plaza → garden
  { pts: [[1335, 960], [1450, 1080], [1565, 1196], [1680, 1306], [1790, 1386]], w: 44 }, // plaza → sunset
  { pts: [[1335, 346], [1470, 362], [1598, 408], [1690, 418], bridgeEnd(-1)], w: 38 }, // duel grounds → bridge
  { pts: [bridgeEnd(1), [1858, 228], [1960, 206], [2070, 226]], w: 34 }, // bridge → lighthouse
]
const TRAILS: Way[] = [
  { pts: [[540, 420], [700, 362], [860, 322], [1026, 330]], w: 26 }, // forest → duel grounds
  { pts: [[476, 1172], [336, 1010], [300, 820], [356, 624], [402, 520]], w: 24 }, // garden → forest
  { pts: [[790, 1384], [950, 1392], [1150, 1436], [1360, 1446], [1560, 1426], [1702, 1416]], w: 24 }, // garden → sunset
  { pts: [[396, 398], [300, 300], [186, 254]], w: 20 }, // forest side trails
  { pts: [[372, 472], [250, 540], [140, 624]], w: 20 },
  { pts: [[1700, 1300], [1800, 1236], [1878, 1170]], w: 20 }, // sunset → bay
]
const WAYS = [...MAIN, ...TRAILS].map((w) => ({ ...w, line: spline(w.pts, 10) }))
const WAY_SAMPLES = WAYS.flatMap((w) => w.line.map(([x, y]) => [x, y, w.w / 2] as const))
const nearWay = (x: number, y: number, m: number) => WAY_SAMPLES.some(([px, py, hw]) => (x - px) ** 2 + (y - py) ** 2 < (hw + m) ** 2)

/** Open areas kept free of scattered props, so creatures stay the protagonists. */
const CLEAR: [number, number, number][] = [
  [PLAZA.x, PLAZA.y, PLAZA.r + 110],
  [ARENA.x, ARENA.y, ARENA.r + 70],
  [2000, 980, 230],
  [1800, 1400, 100],
  [420, 430, 130],
  [520, 1230, 80],
  [1180, 600, 90],
]
const nearPond = (x: number, y: number, m: number) => ((x - POND.x) / (POND.rx + m)) ** 2 + ((y - POND.y) / (POND.ry + m * 0.7)) ** 2 < 1
const onGrass = (x: number, y: number, m = 0) =>
  x < shoreX(y) - SAND_WIDTH - m && distToRiver(x, y) > RIVER_WIDTH / 2 + 10 + m && !nearPond(x, y, 20 + m)

// ---------------------------------------------------------------------------
// TERRAIN: one flat SVG with everything that lies on the ground
// ---------------------------------------------------------------------------

const G = (() => {
  const rnd = mulberry32(7)
  // Grass tone patches.
  const patches = { light: '', dark: '', dry: '', lush: '', floor: '' }
  for (let i = 0; i < 26; i++) patches.light += blob(rnd() * WORLD_W, rnd() * WORLD_H, 90 + rnd() * 150, 60 + rnd() * 90, rnd)
  for (let i = 0; i < 22; i++) patches.dark += blob(rnd() * WORLD_W, rnd() * WORLD_H, 70 + rnd() * 120, 50 + rnd() * 70, rnd)
  for (let i = 0; i < 9; i++) patches.dry += blob(1500 + rnd() * 500, 200 + rnd() * 1300, 60 + rnd() * 80, 40 + rnd() * 50, rnd)
  for (let i = 0; i < 6; i++) patches.dry += blob(120 + rnd() * 700, 120 + rnd() * 600, 50 + rnd() * 70, 35 + rnd() * 40, rnd)
  for (let i = 0; i < 14; i++) patches.floor += blob(60 + rnd() * 760, 80 + rnd() * 680, 110 + rnd() * 120, 80 + rnd() * 80, rnd)
  patches.lush = blob(560, 1300, 330, 230, rnd, 11, 0.2) + blob(1780, 1440, 190, 120, rnd)

  // Grass tufts, clover and meadow flowers (batched into a handful of paths).
  let tufts = ''
  let tuftsLight = ''
  for (let i = 0, n = 0; i < 4000 && n < 460; i++) {
    const x = rnd() * WORLD_W
    const y = rnd() * WORLD_H
    if (!onGrass(x, y, 6) || nearWay(x, y, 8) || Math.hypot(x - PLAZA.x, y - PLAZA.y) < PLAZA.r + 8 || Math.hypot(x - ARENA.x, y - ARENA.y) < ARENA.r + 14) continue
    n++
    const s = 0.8 + rnd() * 0.6
    const t = `M${f(x)} ${f(y)}l${f(-3 * s)} ${f(-7 * s)}M${f(x + 4 * s)} ${f(y)}l0 ${f(-9 * s)}M${f(x + 8 * s)} ${f(y)}l${f(3 * s)} ${f(-7 * s)}`
    if (rnd() < 0.7) tufts += t
    else tuftsLight += t
  }
  const flowerColors = [CORAL, CREAM, YELLOW, '#C9B3E0']
  const petals = ['', '', '', '']
  let centers = ''
  const cluster = (cx: number, cy: number, spread: number, count: number, palette: number[]) => {
    for (let k = 0; k < count; k++) {
      const x = cx + (rnd() - 0.5) * spread * 2
      const y = cy + (rnd() - 0.5) * spread * 1.3
      if (!onGrass(x, y, 4) || nearWay(x, y, 4)) continue
      const c = palette[Math.floor(rnd() * palette.length)]
      const r = 2.6 + rnd() * 1.2
      petals[c] += circ(x - r, y, r) + circ(x + r, y, r) + circ(x, y - r, r) + circ(x, y + r, r)
      centers += circ(x, y, r * 0.7)
    }
  }
  for (let i = 0; i < 40; i++) {
    const x = 120 + rnd() * 1900
    const y = 160 + rnd() * 1400
    if (Math.hypot(x - PLAZA.x, y - PLAZA.y) < PLAZA.r + 30 || Math.hypot(x - ARENA.x, y - ARENA.y) < ARENA.r + 30) continue
    cluster(x, y, 26 + rnd() * 20, 5 + Math.floor(rnd() * 5), [Math.floor(rnd() * 4), Math.floor(rnd() * 4)])
  }
  // Rich beds in the garden and at Sunset Point.
  for (const [x, y, s, n] of [
    [400, 1200, 40, 16], [700, 1200, 44, 16], [360, 1430, 46, 18], [820, 1340, 40, 14], [640, 1470, 50, 18], [470, 1490, 40, 12],
    [1700, 1400, 40, 12], [1880, 1330, 34, 10], [1620, 1360, 30, 8], [1340, 1110, 30, 8], [1040, 1080, 30, 9],
  ] as const)
    cluster(x, y, s, n, [0, 1, 2, 3])

  // Fallen leaves and guayacán petals in Pacoche Forest.
  const leaves = ['', '', '']
  for (let i = 0, n = 0; i < 900 && n < 150; i++) {
    const x = 60 + rnd() * 820
    const y = 120 + rnd() * 700
    if (Math.hypot((x - 420) / 430, (y - 450) / 360) > 1 || !onGrass(x, y)) continue
    n++
    const a = rnd() * Math.PI * 2
    const l = 5 + rnd() * 4
    leaves[n % 3] += leaf(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 2.6)
  }

  // Pebbles scattered along every path edge.
  let pebbles = ''
  for (const w of WAYS) {
    for (let i = 2; i < w.line.length - 2; i += 2) {
      if (rnd() > 0.55) continue
      const [x, y] = w.line[i]
      const [x2, y2] = w.line[i + 1]
      const d = Math.hypot(x2 - x, y2 - y) || 1
      const side = rnd() < 0.5 ? -1 : 1
      const off = (w.w / 2 + 2 + rnd() * 10) * side
      pebbles += ell(x - ((y2 - y) / d) * off, y + ((x2 - x) / d) * off, 2.4 + rnd() * 2.4, 1.8 + rnd() * 1.4)
    }
  }

  // Footprints: along the beach walk and on the forest path.
  let prints = ''
  const walk = (pts: Pt[]) => {
    const line = spline(pts, 16)
    line.forEach(([x, y], i) => {
      const [x2, y2] = line[Math.min(line.length - 1, i + 1)]
      const d = Math.hypot(x2 - x, y2 - y) || 1
      const s = i % 2 ? 5 : -5
      prints += ell(x - ((y2 - y) / d) * s, y + ((x2 - x) / d) * s, 3, 4.2)
    })
  }
  walk([[1990, 1030], [2010, 1090], [1975, 1220], [1995, 1330], [1975, 1430]])
  walk([[1950, 720], [1990, 820], [2025, 900]])
  walk([[700, 640], [640, 600], [580, 560]])

  return { patches, tufts, tuftsLight, petals, centers, flowerColors, leaves, pebbles, prints }
})()

/** Shore-parallel band: from shoreX(y)+offset (with a wobble) to the east edge. */
function shoreBand(offset: number, wob: number, seed: number) {
  let d = `M${WORLD_W + 20} -20`
  for (let y = -20; y <= WORLD_H + 20; y += 16) {
    const x = shoreX(y) + offset + wob * (Math.sin(y / 47 + seed) * 0.7 + Math.sin(y / 19 + seed * 3) * 0.3)
    d += `L${f(x)} ${y}`
  }
  return d + `L${WORLD_W + 20} ${WORLD_H + 20}Z`
}
function shoreLine(offset: number, wob: number, seed: number, dx = 0) {
  let d = ''
  for (let y = -20; y <= WORLD_H + 20; y += 16) {
    const x = shoreX(y) + offset - dx + wob * (Math.sin(y / 47 + seed) * 0.7 + Math.sin(y / 19 + seed * 3) * 0.3)
    d += `${d ? 'L' : 'M'}${f(x)} ${y}`
  }
  return d
}

const RIVER_LINE = spline(RIVER, 10)
const WATER = (() => {
  const rnd = mulberry32(31)
  let sparkles = ''
  for (let i = 0; i < 46; i++) {
    const y = rnd() * WORLD_H
    const x = shoreX(y) + 50 + rnd() * 260
    if (x > WORLD_W - 10) continue
    const l = 8 + rnd() * 16
    sparkles += `M${f(x)} ${f(y)}h${f(l)}`
  }
  let flow = ''
  for (let i = 3; i < RIVER_LINE.length - 3; i += 3) {
    if (rnd() < 0.4) continue
    const [x, y] = RIVER_LINE[i]
    const [x2, y2] = RIVER_LINE[i + 1]
    const off = (rnd() - 0.5) * 30
    const d = Math.hypot(x2 - x, y2 - y) || 1
    const ux = (x2 - x) / d
    const uy = (y2 - y) / d
    flow += `M${f(x - uy * off)} ${f(y + ux * off)}l${f(ux * 12)} ${f(uy * 12)}`
  }
  const wav = (i: number) => 1 + 0.08 * Math.sin(i * 0.31) + 0.05 * Math.sin(i * 1.3)
  return {
    sparkles,
    flow,
    bankOuter: ribbon(RIVER_LINE, (i) => (RIVER_WIDTH + 34) * wav(i + 4)),
    bank: ribbon(RIVER_LINE, (i) => (RIVER_WIDTH + 12) * wav(i + 9)),
    water: ribbon(RIVER_LINE, () => RIVER_WIDTH),
    center: ribbon(RIVER_LINE, (i) => 26 * wav(i)),
  }
})()

const PATHS = (() => {
  const edge: string[] = []
  const fill: string[] = []
  const hi: string[] = []
  WAYS.forEach((w, k) => {
    const n = (i: number, s: number) => 1 + 0.1 * Math.sin(i * 0.23 + s) + 0.06 * Math.sin(i * 0.9 + s * 2)
    edge.push(ribbon(w.line, (i) => (w.w + 8) * n(i, k * 3.1)))
    fill.push(ribbon(w.line, (i) => w.w * n(i, k * 3.1 + 1.4)))
    if (w.w > 30) hi.push(ribbon(w.line.slice(2, -2), (i) => w.w * 0.36 * n(i, k * 5.7)))
  })
  return { edge: edge.join(''), fill: fill.join(''), hi: hi.join('') }
})()

const PLAZA_D = (() => {
  // Concentric tile rings with staggered radial seams, centered on the plaza.
  let seams = ''
  const rings = [64, 98, 132, 164]
  for (let k = 0; k < rings.length - 1; k++) {
    const r0 = rings[k]
    const r1 = rings[k + 1]
    const n = 10 + k * 6
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2
      seams += `M${f(PLAZA.x + Math.cos(a) * r0)} ${f(PLAZA.y + Math.sin(a) * r0)}L${f(PLAZA.x + Math.cos(a) * r1)} ${f(PLAZA.y + Math.sin(a) * r1)}`
    }
  }
  const outer = 164
  for (let i = 0; i < 44; i++) {
    const a = ((i + 0.5) / 44) * Math.PI * 2
    seams += `M${f(PLAZA.x + Math.cos(a) * outer)} ${f(PLAZA.y + Math.sin(a) * outer)}L${f(PLAZA.x + Math.cos(a) * PLAZA.r)} ${f(PLAZA.y + Math.sin(a) * PLAZA.r)}`
  }
  // Sun mosaic around the statue: alternating rays and a ring of blue tiles.
  const rays = ['', '']
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const r0 = STATUE.r + 4
    const r1 = STATUE.r + (i % 2 ? 26 : 40)
    const s = 0.09
    rays[i % 2] += `M${f(STATUE.x + Math.cos(a - s) * r0)} ${f(STATUE.y + Math.sin(a - s) * r0)}L${f(STATUE.x + Math.cos(a) * r1)} ${f(STATUE.y + Math.sin(a) * r1)}L${f(STATUE.x + Math.cos(a + s) * r0)} ${f(STATUE.y + Math.sin(a + s) * r0)}Z`
  }
  let tiles = ''
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2
    tiles += circ(PLAZA.x + Math.cos(a) * 148, PLAZA.y + Math.sin(a) * 148, 4.5)
  }
  return { seams, rays, tiles, rings }
})()

const ARENA_D = (() => {
  const r = ARENA.r - 20
  let planks = ''
  for (let y = -r + 18; y < r; y += 20) {
    const h = Math.sqrt(r * r - y * y)
    planks += `M${f(ARENA.x - h)} ${f(ARENA.y + y)}H${f(ARENA.x + h)}`
  }
  const rnd = mulberry32(5)
  let joints = ''
  for (let y = -r + 18; y < r; y += 20) {
    const h = Math.sqrt(r * r - (y - 10) * (y - 10))
    for (let x = -h + 20 + rnd() * 60; x < h - 10; x += 70 + rnd() * 40) joints += `M${f(ARENA.x + x)} ${f(ARENA.y + y - 20)}v20`
  }
  let rim = ''
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2
    rim += `M${f(ARENA.x + Math.cos(a) * r)} ${f(ARENA.y + Math.sin(a) * r)}L${f(ARENA.x + Math.cos(a) * ARENA.r)} ${f(ARENA.y + Math.sin(a) * ARENA.r)}`
  }
  const flags = ['', '', '']
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.17
    const r0 = r - 2
    const r1 = r - 18
    const s = 0.08
    flags[i % 3] += `M${f(ARENA.x + Math.cos(a - s) * r0)} ${f(ARENA.y + Math.sin(a - s) * r0)}L${f(ARENA.x + Math.cos(a) * r1)} ${f(ARENA.y + Math.sin(a) * r1)}L${f(ARENA.x + Math.cos(a + s) * r0)} ${f(ARENA.y + Math.sin(a + s) * r0)}Z`
  }
  return { planks, joints, rim, flags }
})()

const SHELLS = (() => {
  const rnd = mulberry32(99)
  let shells = ''
  let stars = ''
  for (let i = 0, n = 0; i < 300 && n < 22; i++) {
    const y = 160 + rnd() * 1400
    const x = shoreX(y) - 10 - rnd() * 120
    if (distToRiver(x, y) < 60) continue
    n++
    if (n % 6 === 0) {
      let d = ''
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 - Math.PI / 2
        const rr = k % 2 ? 2.6 : 7
        d += `${k ? 'L' : 'M'}${f(x + Math.cos(a) * rr)} ${f(y + Math.sin(a) * rr)}`
      }
      stars += d + 'Z'
    } else {
      shells += `M${f(x - 5)} ${f(y + 2)}Q${f(x)} ${f(y - 9)} ${f(x + 5)} ${f(y + 2)}Q${f(x)} ${f(y + 4)} ${f(x - 5)} ${f(y + 2)}Z`
    }
  }
  return { shells, stars }
})()

const LILIES = (() => {
  const rnd = mulberry32(12)
  let pads = ''
  for (const [x, y, r] of [
    [520, 1300, 16], [548, 1320, 11], [680, 1356, 18], [652, 1300, 12], [470, 1352, 13], [610, 1385, 14], [720, 1318, 10],
  ]) {
    const a = rnd() * Math.PI * 2
    pads += `M${x} ${y}L${f(x + Math.cos(a) * r)} ${f(y + Math.sin(a) * r * 0.7)}A${r} ${f(r * 0.7)} 0 1 1 ${f(x + Math.cos(a + 0.5) * r)} ${f(y + Math.sin(a + 0.5) * r * 0.7)}Z`
  }
  return pads
})()

const STEPPING = (() => {
  let d = ''
  for (const [x, y] of spline([[490, 1218], [418, 1282], [404, 1366], [470, 1434], [580, 1452], [700, 1440], [790, 1390]], 34))
    d += ell(x, y, 13, 8)
  return d
})()

export const Terrain = memo(function Terrain() {
  const sandEdge = (m: number, seed: number) => {
    let d = `M${WORLD_W + 20} -20`
    for (let y = -20; y <= WORLD_H + 20; y += 16) d += `L${f(shoreX(y) - SAND_WIDTH + m + 12 * Math.sin(y / 43 + seed) + 6 * Math.sin(y / 13 + seed))} ${y}`
    return d + `L${WORLD_W + 20} ${WORLD_H + 20}Z`
  }
  return (
    <svg
      aria-hidden
      width={WORLD_W}
      height={WORLD_H}
      viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
      style={{ position: 'absolute', left: 0, top: 0, zIndex: 0, pointerEvents: 'none', display: 'block' }}
    >
      {/* meadow */}
      <rect width={WORLD_W} height={WORLD_H} fill="#A8C48F" />
      <path d={G.patches.floor} fill="#93B079" />
      <path d={G.patches.dark} fill="#9DBA84" />
      <path d={G.patches.light} fill="#B3CD99" />
      <path d={G.patches.dry} fill="#BCC48C" />
      <path d={G.patches.lush} fill="#9CC183" />
      <path d={blob(420, 435, 150, 110, mulberry32(3), 10, 0.25)} fill="#C9B88E" />
      <path d={blob(420, 435, 120, 86, mulberry32(4), 10, 0.25)} fill="#D6C59B" />

      {/* beach */}
      <path d={sandEdge(-14, 1)} fill="#C7C392" />
      <path d={sandEdge(0, 1)} fill="#DFC49C" />
      <path d={shoreBand(-SAND_WIDTH + 60, 14, 2)} fill="#E8D3AE" />
      <path d={shoreBand(-34, 6, 4)} fill="#CDB089" />
      <path d={shoreBand(-14, 4, 4)} fill="#BFA07A" />

      {/* river */}
      <path d={WATER.bankOuter} fill="#8DAF77" />
      <path d={WATER.bank} fill="#C8AF86" />
      <path d={WATER.water} fill="#7FBFD0" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d={WATER.center} fill="#A2D5DE" />
      <path d={WATER.flow} stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />

      {/* paths */}
      <path d={PATHS.edge} fill="#C79F74" />
      <path d={PATHS.fill} fill="#E2C59A" />
      <path d={PATHS.hi} fill="#EBD5AF" />
      <path d={G.pebbles} fill={STONE} stroke={INK} strokeWidth="1" />

      {/* ocean, deepening offshore */}
      <path d={shoreBand(0, 3, 4)} fill="#A9DCE0" />
      <path d={shoreBand(46, 10, 6)} fill={BLUE} />
      <path d={shoreBand(140, 18, 8)} fill="#73B4CB" />
      <path d={shoreBand(250, 22, 9)} fill="#62A4BF" />
      <path d={shoreLine(0, 3, 4)} stroke={INK} strokeWidth="2.5" fill="none" />
      <path d={shoreLine(9, 4, 5)} stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeDasharray="34 16" fill="none" opacity="0.85" />
      <path d={WATER.sparkles} stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.45" />

      {/* pier into Murciélago Bay */}
      <g>
        <rect x="2040" y="1028" width="270" height="34" rx="4" fill={INK} opacity="0.18" />
        <path d={Array.from({ length: 10 }, (_, i) => circ(2075 + i * 26, 1018, 4.5) + circ(2075 + i * 26, 1052, 4.5)).join('')} fill={WOOD_DARK} stroke={INK} strokeWidth="1.5" />
        <rect x="2030" y="1016" width="276" height="34" rx="5" fill={WOOD} stroke={INK} strokeWidth="3" />
        <path d={Array.from({ length: 22 }, (_, i) => `M${2042 + i * 12} 1018v30`).join('')} stroke={WOOD_DARK} strokeWidth="1.6" />
      </g>

      {/* pond */}
      <ellipse cx={POND.x} cy={POND.y} rx={POND.rx + 18} ry={POND.ry + 13} fill="#C8AF86" />
      <path d={blob(POND.x, POND.y + 4, POND.rx + 22, POND.ry + 16, mulberry32(8), 14, 0.08)} fill="none" stroke={STONE} strokeWidth="7" strokeDasharray="10 7" strokeLinecap="round" />
      <ellipse cx={POND.x} cy={POND.y} rx={POND.rx} ry={POND.ry} fill="#7FBFD0" stroke={INK} strokeWidth="3" />
      <ellipse cx={POND.x - 14} cy={POND.y - 10} rx={POND.rx - 34} ry={POND.ry - 24} fill="#9DD2DA" />
      <path d={`M${POND.x - 100} ${POND.y - 34}q30 -16 64 -12M${POND.x + 40} ${POND.y + 46}q30 -4 52 -18`} stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.7" />
      <path d={LILIES} fill="#7FA56A" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
      <path d={circ(540, 1316, 5) + circ(676, 1350, 6)} fill={CORAL} stroke={INK} strokeWidth="1.5" />
      <path d={STEPPING} fill={STONE} stroke={INK} strokeWidth="1.5" />

      {/* Pupusa Plaza */}
      <circle cx={PLAZA.x} cy={PLAZA.y + 6} r={PLAZA.r} fill={INK} opacity="0.12" />
      <circle cx={PLAZA.x} cy={PLAZA.y} r={PLAZA.r} fill="#C9BBA8" stroke={INK} strokeWidth="3" />
      <circle cx={PLAZA.x} cy={PLAZA.y} r={164} fill="#ECE3D3" />
      <path d={PLAZA_D.rings.map((r) => circ(PLAZA.x, PLAZA.y, r)).join('')} fill="none" stroke="#D4C6B2" strokeWidth="2.5" />
      <path d={PLAZA_D.seams} stroke="#D4C6B2" strokeWidth="2" />
      <path d={PLAZA_D.tiles} fill={BLUE} stroke={INK} strokeWidth="1.2" />
      <path d={PLAZA_D.rays[0]} fill={CORAL} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={PLAZA_D.rays[1]} fill={YELLOW} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx={STATUE.x} cy={STATUE.y} r={STATUE.r} fill="#D6CABA" stroke={INK} strokeWidth="3" />
      <circle cx={STATUE.x} cy={STATUE.y} r={STATUE.r - 12} fill="#8F7A5E" />
      <path d={Array.from({ length: 14 }, (_, i) => circ(STATUE.x + Math.cos(i * 0.449) * 58, STATUE.y + Math.sin(i * 0.449) * 58, 5)).join('')} fill={CORAL} stroke={INK} strokeWidth="1.2" />
      <path d={Array.from({ length: 14 }, (_, i) => circ(STATUE.x + Math.cos(i * 0.449 + 0.22) * 52, STATUE.y + Math.sin(i * 0.449 + 0.22) * 52, 4)).join('')} fill={YELLOW} stroke={INK} strokeWidth="1.2" />

      {/* The Duel Grounds */}
      <circle cx={ARENA.x} cy={ARENA.y + 10} r={ARENA.r + 4} fill={WOOD_DARK} stroke={INK} strokeWidth="3.5" />
      <circle cx={ARENA.x} cy={ARENA.y} r={ARENA.r} fill="#C3B6A5" stroke={INK} strokeWidth="3.5" />
      <path d={ARENA_D.rim} stroke={STONE_DARK} strokeWidth="2" />
      <circle cx={ARENA.x} cy={ARENA.y} r={ARENA.r - 20} fill="#DDBE92" stroke={INK} strokeWidth="2.5" />
      <path d={ARENA_D.planks} stroke="#C9A57A" strokeWidth="2" />
      <path d={ARENA_D.joints} stroke="#C9A57A" strokeWidth="2" />
      <path d={ARENA_D.flags[0]} fill={CORAL} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={ARENA_D.flags[1]} fill={YELLOW} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={ARENA_D.flags[2]} fill={BLUE} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={`M${ARENA.x} ${ARENA.y - 118}V${ARENA.y - 46}M${ARENA.x} ${ARENA.y + 46}V${ARENA.y + 118}`} stroke={CREAM} strokeWidth="6" strokeDasharray="14 10" strokeLinecap="round" />
      <circle cx={ARENA_SPOTS.attacker.x} cy={ARENA_SPOTS.attacker.y} r="36" fill="#E9B7A6" stroke={CORAL} strokeWidth="6" />
      <circle cx={ARENA_SPOTS.defender.x} cy={ARENA_SPOTS.defender.y} r="36" fill="#B9D9DC" stroke={BLUE} strokeWidth="6" />
      <circle cx={ARENA.x} cy={ARENA.y} r="42" fill={CORAL} stroke={INK} strokeWidth="3" />
      <circle cx={ARENA.x} cy={ARENA.y} r="32" fill="none" stroke={CREAM} strokeWidth="2.5" strokeDasharray="6 5" />
      {/* two crossed pillows: the friendly duel emblem */}
      <g stroke={INK} strokeWidth="2.2" strokeLinejoin="round">
        <rect x={ARENA.x - 26} y={ARENA.y - 9} width="52" height="18" rx="8" fill={CREAM} transform={`rotate(35 ${ARENA.x} ${ARENA.y})`} />
        <rect x={ARENA.x - 26} y={ARENA.y - 9} width="52" height="18" rx="8" fill={YELLOW} transform={`rotate(-35 ${ARENA.x} ${ARENA.y})`} />
      </g>

      {/* wooden bridge over the river */}
      <g transform={`translate(${BRIDGE.x} ${BRIDGE.y}) rotate(${-BRIDGE.angle})`}>
        <rect x="-64" y="-20" width="128" height="50" rx="6" fill={INK} opacity="0.2" />
        <rect x="-66" y="-25" width="132" height="50" rx="6" fill={WOOD} stroke={INK} strokeWidth="3" />
        <path d={Array.from({ length: 10 }, (_, i) => `M${-54 + i * 12} -22v44`).join('')} stroke={WOOD_DARK} strokeWidth="2" />
        <rect x="-70" y="-33" width="140" height="10" rx="5" fill={WOOD_DARK} stroke={INK} strokeWidth="2.5" />
        <rect x="-70" y="23" width="140" height="10" rx="5" fill={WOOD_DARK} stroke={INK} strokeWidth="2.5" />
        <path d={circ(-64, -28, 6) + circ(64, -28, 6) + circ(-64, 28, 6) + circ(64, 28, 6) + circ(0, -28, 5) + circ(0, 28, 5)} fill={WOOD_LIGHT} stroke={INK} strokeWidth="2" />
      </g>

      {/* rocky lookout at Sunset Point */}
      <path d={blob(2070, 1462, 66, 40, mulberry32(21), 10, 0.3)} fill={STONE_DARK} stroke={INK} strokeWidth="3" />
      <path d={blob(2062, 1452, 46, 26, mulberry32(22), 9, 0.25)} fill={STONE} />

      {/* small details */}
      <path d={G.tufts} stroke="#86A870" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d={G.tuftsLight} stroke="#C2D8A6" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d={G.leaves[0]} fill="#C9A45C" stroke={INK} strokeWidth="0.8" />
      <path d={G.leaves[1]} fill="#A98257" stroke={INK} strokeWidth="0.8" />
      <path d={G.leaves[2]} fill={YELLOW} stroke={INK} strokeWidth="0.8" />
      {G.petals.map((d, i) => (
        <path key={i} d={d} fill={G.flowerColors[i]} stroke={INK} strokeWidth="0.9" />
      ))}
      <path d={G.centers} fill="#E9A23B" />
      <path d={G.prints} fill="#C2A47C" />
      <path d={SHELLS.shells} fill="#F6E6D6" stroke={INK} strokeWidth="1.2" />
      <path d={SHELLS.stars} fill={CORAL} stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      {/* beach towels */}
      <g stroke={INK} strokeWidth="2">
        <rect x="1960" y="900" width="34" height="56" rx="4" fill={CORAL} transform="rotate(-12 1977 928)" />
        <rect x="1950" y="1310" width="34" height="56" rx="4" fill={BLUE} transform="rotate(8 1967 1338)" />
      </g>
      <path d="M1964 914h30M1964 930h30M1954 1324h30M1954 1340h30" stroke={CREAM} strokeWidth="5" />
    </svg>
  )
})

// ---------------------------------------------------------------------------
// PROPS: tall objects, each anchored at its base and depth-sorted by y
// ---------------------------------------------------------------------------

const Shadow = ({ cx, cy, rx, ry = rx / 5 }: { cx: number; cy: number; rx: number; ry?: number }) => (
  <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={INK} opacity="0.2" />
)

function Tree({ s, tone, seed, extra }: { s: number; tone: Tone; seed: number; extra?: ReactNode }) {
  const r = mulberry32(seed)
  const R = 38 + r() * 8
  const lx = 30 + r() * 8
  const ly = 76 + r() * 10
  const rx = 90 - r() * 8
  const ry = 74 + r() * 10
  const bloom = tone === GUAYACAN
  return (
    <svg width={120 * s} height={150 * s} viewBox="0 0 120 150">
      <Shadow cx={60} cy={143} rx={42} ry={8} />
      {bloom && <path d={circ(30, 142, 3) + circ(90, 140, 3) + circ(46, 146, 2.5) + circ(80, 147, 2.5) + circ(100, 145, 2)} fill={YELLOW} stroke={INK} strokeWidth="1" />}
      <path d="M51 144Q56 122 50 96L70 96Q64 122 69 144Z" fill={bloom ? '#7A5A44' : WOOD_DARK} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="60" cy="56" r={R} fill={tone.back} stroke={INK} strokeWidth="3.5" />
      <path d={`M${60 + R * 0.55} ${56 - R * 0.5}Q${62 + R} 56 ${60 + R * 0.5} ${56 + R * 0.62}`} stroke={tone.shade} strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r="24" fill={tone.front} stroke={INK} strokeWidth="3.5" />
      <circle cx={rx} cy={ry} r="26" fill={tone.front} stroke={INK} strokeWidth="3.5" />
      <ellipse cx="44" cy={56 - R * 0.42} rx="13" ry="8" fill={tone.hi} transform={`rotate(-25 44 ${56 - R * 0.42})`} />
      {bloom ? (
        <path d={circ(78, 40, 3.5) + circ(36, 70, 3) + circ(92, 76, 3.5) + circ(60, 30, 3)} fill="#FBEBBE" stroke={INK} strokeWidth="1.4" />
      ) : (
        r() < 0.35 && <path d={circ(74, 44, 3.6) + circ(38, 80, 3.6)} fill={r() < 0.5 ? CORAL : CREAM} stroke={INK} strokeWidth="1.6" />
      )}
      {extra}
    </svg>
  )
}

function Ceibo({ s, flip }: { s: number; flip?: boolean }) {
  const branches = 'M56 92Q40 70 18 62M58 90Q54 64 42 40M64 90Q70 62 82 38M66 92Q84 72 104 60'
  return (
    <svg width={120 * s} height={170 * s} viewBox="0 0 120 170" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <Shadow cx={60} cy={163} rx={36} ry={7} />
      <path d={branches} stroke={INK} strokeWidth="8.5" strokeLinecap="round" fill="none" />
      <path d={branches} stroke="#8E9F76" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M42 164Q32 146 38 128Q44 112 54 104Q56 96 55 88L65 88Q64 96 66 104Q76 112 82 128Q88 146 78 164Z" fill="#9FB386" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M52 156Q46 136 54 116M68 158Q72 138 66 112" stroke="#879B6E" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M44 146Q42 128 50 116" stroke="#C3D2A6" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={circ(18, 56, 17) + circ(40, 34, 19) + circ(62, 22, 17) + circ(84, 34, 19) + circ(104, 54, 16)} fill="#7FA56A" stroke={INK} strokeWidth="2.6" />
      <path d={circ(36, 28, 6) + circ(58, 16, 5) + circ(14, 50, 5) + circ(80, 28, 5)} fill="#A9C98C" />
    </svg>
  )
}

function PalmG({ x = 0, flip }: { x?: number; flip?: boolean }) {
  const back = leaf(80, 66, 22, 58, 9, 10) + leaf(80, 66, 138, 62, 9, 10) + leaf(80, 66, 56, 18, 8, 4) + leaf(80, 66, 116, 24, 8, 4)
  const front = leaf(80, 66, 16, 96, 10, 16) + leaf(80, 66, 140, 100, 10, 16) + leaf(80, 66, 42, 112, 8, 10) + leaf(80, 66, 118, 114, 8, 10) + leaf(80, 66, 84, 14, 7, 0)
  return (
    <g transform={flip ? `translate(${x + 160} 0) scale(-1 1)` : `translate(${x} 0)`}>
      <Shadow cx={74} cy={186} rx={34} ry={6} />
      <path d="M62 186Q54 130 74 70L87 73Q70 130 78 186Z" fill="#B98F66" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M60 170q9 3 18 -1M58 152q9 3 18 -1M60 134q8 3 17 -1M63 116q8 3 16 -1M67 98q7 3 15 -1" stroke={WOOD_DARK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d={back} fill="#5F8A57" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d={front} fill="#7FAE64" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d={circ(74, 74, 6) + circ(86, 76, 6) + circ(80, 82, 5.5)} fill="#7A5A3C" stroke={INK} strokeWidth="1.8" />
    </g>
  )
}

const Palm = ({ s = 1, flip }: { s?: number; flip?: boolean }) => (
  <svg width={160 * s} height={190 * s} viewBox="0 0 160 190">
    <PalmG flip={flip} />
  </svg>
)

const BUSH_SHAPES = [
  'M8 46Q2 30 14 26Q14 10 32 12Q42 2 54 14Q70 14 70 30Q78 40 72 46Z',
  'M6 46Q0 34 10 30Q8 18 22 18Q28 6 42 12Q52 4 62 16Q76 18 72 32Q80 40 74 46Z',
  'M12 46Q4 36 12 28Q16 16 30 20Q36 12 46 18Q60 16 64 30Q74 38 68 46Z',
]

function Bush({ s = 1, tone = GREENS[1], dots, v = 0 }: { s?: number; tone?: Tone; dots?: string; v?: number }) {
  return (
    <svg width={80 * s} height={52 * s} viewBox="0 0 80 52" style={v > 2 ? { transform: 'scaleX(-1)' } : undefined}>
      <Shadow cx={40} cy={47} rx={34} ry={5} />
      <path d={BUSH_SHAPES[v % 3]} fill={tone.front} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M14 42Q38 48 66 40" stroke={tone.shade} strokeWidth="4" fill="none" strokeLinecap="round" />
      <ellipse cx="30" cy="22" rx="8" ry="5" fill={tone.hi} />
      {dots && <path d={circ(24, 32, 3.2) + circ(48, 22, 3.2) + circ(58, 36, 3.2)} fill={dots} stroke={INK} strokeWidth="1.4" />}
    </svg>
  )
}

function Rock({ s = 1, dark }: { s?: number; dark?: boolean }) {
  return (
    <svg width={60 * s} height={40 * s} viewBox="0 0 60 40">
      <Shadow cx={30} cy={36} rx={28} ry={4} />
      <path d="M4 34Q2 16 18 10Q32 2 46 12Q58 20 54 34Z" fill={dark ? STONE_DARK : STONE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M8 30Q30 36 50 30" stroke={dark ? '#8D8070' : STONE_DARK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d="M16 18Q24 12 32 14" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
    </svg>
  )
}

function Fern({ s = 1 }: { s?: number }) {
  return (
    <svg width={70 * s} height={44 * s} viewBox="0 0 70 44">
      <path d={leaf(35, 42, 4, 22, 6, -2) + leaf(35, 42, 66, 22, 6, -2) + leaf(35, 42, 20, 6, 5) + leaf(35, 42, 52, 6, 5) + leaf(35, 42, 36, 2, 4)} fill="#6F9A5E" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M35 42L8 24M35 42L62 24M35 42L22 9M35 42L50 9" stroke="#557C4B" strokeWidth="1.5" fill="none" />
    </svg>
  )
}

const Mushrooms = () => (
  <svg width="44" height="34" viewBox="0 0 44 34">
    <Shadow cx={22} cy={31} rx={18} ry={3} />
    <path d="M12 31V18h7v13zM28 31V22h5v9z" fill={CREAM} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <path d="M4 19Q6 4 16 4Q27 4 28 19ZM24 23Q25 13 31 13Q37 13 38 23Z" fill={CORAL} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <path d={circ(11, 12, 2) + circ(19, 9, 2.4) + circ(31, 17, 1.6)} fill={CREAM} />
  </svg>
)

const Log = () => (
  <svg width="120" height="46" viewBox="0 0 120 46">
    <Shadow cx={60} cy={41} rx={54} ry={5} />
    <path d="M14 14H100V40H14Z" fill="#9A7456" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M24 22H70M40 31H92" stroke={WOOD_DARK} strokeWidth="2.5" strokeLinecap="round" />
    <ellipse cx="100" cy="27" rx="9" ry="13" fill={WOOD_LIGHT} stroke={INK} strokeWidth="3" />
    <ellipse cx="100" cy="27" rx="4" ry="6" fill="none" stroke={WOOD} strokeWidth="2" />
    <ellipse cx="14" cy="27" rx="9" ry="13" fill="#9A7456" stroke={INK} strokeWidth="3" />
    <path d="M30 14Q40 6 52 14Z" fill="#7FA56A" stroke={INK} strokeWidth="2" />
    <path d={circ(66, 11, 4)} fill={CORAL} stroke={INK} strokeWidth="1.6" />
  </svg>
)

const Ruins = () => (
  <svg width="140" height="104" viewBox="0 0 140 104">
    <Shadow cx={70} cy={98} rx={64} ry={6} />
    <path d="M10 98V58H36V44H62V64H80V98Z" fill={STONE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M10 78H80M36 58V78M58 78V98M22 64V78M62 64V78" stroke={STONE_DARK} strokeWidth="2.5" fill="none" />
    <path d="M96 98V30L104 22L114 30L116 98Z" fill="#D9CEC0" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M90 30H122V20H90Z" fill={STONE} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M104 36V92M110 36V92" stroke={STONE_DARK} strokeWidth="2" />
    <path d="M14 60Q24 70 18 84Q26 76 34 86M96 40Q106 50 100 66" stroke="#6F9A5E" strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d={circ(122, 94, 7) + circ(132, 97, 5)} fill={STONE_DARK} stroke={INK} strokeWidth="2" />
  </svg>
)

const Reeds = ({ s = 1 }: { s?: number }) => (
  <svg width={44 * s} height={64 * s} viewBox="0 0 44 64">
    <path d="M22 62Q18 40 10 22M22 62Q22 36 24 12M22 62Q28 42 36 26M22 62Q14 50 4 44M22 62Q32 52 40 48" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
    <path d="M22 62Q18 40 10 22M22 62Q22 36 24 12M22 62Q28 42 36 26M22 62Q14 50 4 44M22 62Q32 52 40 48" stroke="#7FA56A" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    <path d="M7 14h6v12h-6zM21 4h6v12h-6zM33 18h6v11h-6z" fill={WOOD_DARK} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
)

const Heliconia = ({ c = '#EE7F5E' }: { c?: string }) => (
  <svg width="50" height="62" viewBox="0 0 50 62">
    <Shadow cx={25} cy={59} rx={18} ry={3} />
    <path d={leaf(24, 60, 4, 20, 7) + leaf(26, 60, 46, 22, 7) + leaf(25, 60, 22, 10, 5)} fill="#5F8A57" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <path d="M27 58V18" stroke="#557C4B" strokeWidth="3" />
    <path d="M27 20l-12 5 12 3-11 6 11 3-9 6 9 2M27 20l10 8-10 2" fill={c} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
    <path d={circ(17, 25, 1.6) + circ(18, 34, 1.6)} fill={YELLOW} />
  </svg>
)

function Hedge({ w = 130 }: { w?: number }) {
  return (
    <svg width={w} height="58" viewBox={`0 0 ${w} 58`}>
      <Shadow cx={w / 2} cy={53} rx={w / 2 - 4} ry={5} />
      <path d={`M6 52V24Q6 12 18 12Q24 2 38 8${Array.from({ length: Math.floor((w - 50) / 24) }, (_, i) => `Q${50 + i * 24} 0 ${62 + i * 24} 8`).join('')}Q${w - 6} 8 ${w - 6} 24V52Z`} fill="#6F9A5E" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d={`M8 36H${w - 8}`} stroke="#5A8150" strokeWidth="4" strokeLinecap="round" />
      <path d={`M18 20Q30 14 40 18M${w - 50} 16Q${w - 38} 11 ${w - 26} 16`} stroke="#9EC283" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d={circ(30, 28, 3) + circ(w / 2, 22, 3) + circ(w - 30, 30, 3)} fill={CORAL} stroke={INK} strokeWidth="1.3" />
    </svg>
  )
}

const FlowerBed = () => (
  <svg width="120" height="58" viewBox="0 0 120 58">
    <ellipse cx="60" cy="40" rx="56" ry="16" fill={STONE} stroke={INK} strokeWidth="3" />
    <ellipse cx="60" cy="38" rx="46" ry="11" fill="#9A7456" />
    <path d={leaf(22, 40, 16, 22, 4) + leaf(40, 42, 34, 16, 4) + leaf(60, 40, 62, 12, 4) + leaf(80, 42, 88, 18, 4) + leaf(98, 40, 104, 24, 4)} fill="#6F9A5E" stroke={INK} strokeWidth="1.6" />
    <path d={circ(20, 22, 6) + circ(62, 14, 7) + circ(102, 24, 6)} fill={CORAL} stroke={INK} strokeWidth="1.8" />
    <path d={circ(38, 18, 6) + circ(86, 18, 6)} fill={YELLOW} stroke={INK} strokeWidth="1.8" />
    <path d={circ(50, 30, 4) + circ(74, 30, 4)} fill={CREAM} stroke={INK} strokeWidth="1.5" />
  </svg>
)

function Lantern() {
  return (
    <svg width="34" height="100" viewBox="0 0 34 100">
      <Shadow cx={17} cy={96} rx={12} ry={3} />
      <path d="M10 96h14l-3 -6h-8z" fill={INK} />
      <rect x="14" y="30" width="6" height="62" rx="2" fill="#6E5240" stroke={INK} strokeWidth="2.4" />
      <path d="M9 30L25 30L23 9L11 9Z" fill={YELLOW} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M17 10V29" stroke={INK} strokeWidth="1.4" />
      <path d="M13 13l-1 12" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      <path d="M5 11L17 1L29 11Z" fill={INK} strokeLinejoin="round" />
      <rect x="7" y="29" width="20" height="5" rx="2" fill={INK} />
    </svg>
  )
}

function Bench({ back }: { back?: boolean }) {
  const rest = <rect x="6" y={back ? 30 : 4} width="72" height="14" rx="4" fill={WOOD} stroke={INK} strokeWidth="2.5" />
  return (
    <svg width="84" height="54" viewBox="0 0 84 54">
      <Shadow cx={42} cy={50} rx={38} ry={4} />
      {!back && rest}
      <path d="M14 30V49M70 30V49" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
      <rect x="2" y="22" width="80" height="12" rx="4" fill={WOOD_LIGHT} stroke={INK} strokeWidth="2.5" />
      {back && rest}
    </svg>
  )
}

function Sign({ text }: { text: string }) {
  const w = Math.round(text.length * 12.5 + 34)
  const W = w + 8
  return (
    <svg width={W} height="104" viewBox={`0 0 ${W} 104`}>
      <Shadow cx={W / 2} cy={100} rx={22} ry={4} />
      <rect x={W / 2 - 5} y="30" width="10" height="70" rx="3" fill={WOOD_DARK} stroke={INK} strokeWidth="2.5" />
      <rect x="4" y="4" width={w} height="44" rx="12" fill="#ECCFA2" stroke={INK} strokeWidth="3" />
      <path d={`M16 12H${w - 30}M${w - 16} 41H40`} stroke="#D7B585" strokeWidth="2" strokeLinecap="round" />
      <text x={W / 2} y="34" textAnchor="middle" fontSize="22" fontWeight="700" fill={INK} style={{ fontFamily: 'var(--font-display)' }}>
        {text}
      </text>
    </svg>
  )
}

function BannerPole({ color, stripe }: { color: string; stripe: string }) {
  return (
    <svg width="64" height="150" viewBox="0 0 64 150">
      <Shadow cx={12} cy={146} rx={10} ry={3} />
      <rect x="9" y="8" width="6" height="140" rx="3" fill={WOOD_DARK} stroke={INK} strokeWidth="2.4" />
      <g className="pp-flag">
        <path d="M15 14Q40 18 62 31Q40 42 15 48Z" fill={color} stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M16 28Q36 30 52 31" stroke={stripe} strokeWidth="4" strokeLinecap="round" fill="none" />
      </g>
      <circle cx="12" cy="8" r="5.5" fill={YELLOW} stroke={INK} strokeWidth="2" />
    </svg>
  )
}

function Statue() {
  const bronze = '#C79260'
  return (
    <svg width="160" height="222" viewBox="0 0 160 222">
      <Shadow cx={80} cy={208} rx={76} ry={11} />
      <path d="M8 178V194A72 20 0 0 0 152 194V178" fill="#B3A695" stroke={INK} strokeWidth="3" />
      <ellipse cx="80" cy="178" rx="72" ry="20" fill="#DCD2C4" stroke={INK} strokeWidth="3" />
      <path d="M36 126V170A44 13 0 0 0 124 170V126" fill="#C7BAA8" stroke={INK} strokeWidth="3" />
      <path d="M44 134V166" stroke="#E2D9CC" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="80" cy="126" rx="44" ry="13" fill="#DED4C6" stroke={INK} strokeWidth="3" />
      <rect x="54" y="142" width="52" height="19" rx="4" fill="#B07E4E" stroke={INK} strokeWidth="2" />
      <text x="80" y="156" textAnchor="middle" fontSize="11" fontWeight="900" fill={CREAM} style={{ fontFamily: 'var(--font-display)' }}>
        PUPUSA
      </text>
      <ellipse cx="80" cy="104" rx="34" ry="24" fill={bronze} stroke={INK} strokeWidth="3" />
      <path d={ell(66, 124, 9, 6) + ell(94, 124, 9, 6)} fill={bronze} stroke={INK} strokeWidth="2.5" />
      <g transform="translate(36 2) scale(0.74)" stroke={INK} strokeLinejoin="round">
        <ellipse cx="60" cy="64" rx="43" ry="41" fill={bronze} strokeWidth="4" />
        <path d="M22 40Q14 20 40 24Q38 38 26 50ZM98 40Q106 20 80 24Q82 38 94 50Z" fill="#6B4A35" strokeWidth="3" />
        <path d="M47 37q13 -7 26 0M52 44q8 -4 16 0" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M31 74C31 53 89 53 89 74C89 98 31 98 31 74Z" fill="#8C6243" stroke="none" />
        <circle cx="42" cy="61" r="9" fill="#3E2B20" stroke="none" />
        <circle cx="78" cy="61" r="9" fill="#3E2B20" stroke="none" />
        <path d={circ(45, 57.5, 3) + circ(81, 57.5, 3)} fill="#F1DDB8" stroke="none" />
        <ellipse cx="60" cy="73" rx="8.5" ry="5.5" fill="#3E2B20" stroke="none" />
        <path d="M60 78v5M51 84q9 6 18 0" stroke="#3E2B20" strokeWidth="3" fill="none" strokeLinecap="round" />
        <ellipse cx="40" cy="38" rx="9" ry="5" fill="#E2B983" stroke="none" transform="rotate(-30 40 38)" />
      </g>
      <path d={Array.from({ length: 7 }, (_, i) => circ(58 + i * 7.3, 84 + Math.sin((i / 6) * Math.PI) * 5, 4)).join('')} fill={CORAL} stroke={INK} strokeWidth="1.4" />
    </svg>
  )
}

const HatStall = () => {
  const hats = [[36, 70, CORAL], [70, 68, INK], [104, 70, BLUE]] as const
  return (
    <svg width="150" height="132" viewBox="0 0 150 132">
      <Shadow cx={75} cy={126} rx={68} ry={7} />
      <path d="M16 124V30M134 124V30" stroke={INK} strokeWidth="8" strokeLinecap="round" />
      <path d="M16 124V30M134 124V30" stroke={WOOD_DARK} strokeWidth="4" strokeLinecap="round" />
      <rect x="10" y="72" width="130" height="50" rx="4" fill={WOOD} stroke={INK} strokeWidth="3" />
      <path d="M12 88H138M12 104H138" stroke={WOOD_DARK} strokeWidth="2" />
      <rect x="6" y="66" width="138" height="10" rx="3" fill={WOOD_LIGHT} stroke={INK} strokeWidth="2.5" />
      <path d="M4 36L18 10H132L146 36Z" fill={CREAM} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M30 10L24 36H44L48 10ZM66 10L64 36H86L84 10ZM102 10L106 36H126L120 10Z" fill={CORAL} />
      <path d={Array.from({ length: 8 }, (_, i) => `M${4 + i * 17.75} 36a8.9 8 0 0 0 17.75 0`).join('')} fill={CORAL} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M4 36L18 10H132L146 36" fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      {hats.map(([x, y, band]) => (
        <g key={x} stroke={INK} strokeWidth="2">
          <path d={`${ell(x, y, 15, 5)}M${x - 8} ${y}Q${x - 8} ${y - 13} ${x} ${y - 13}Q${x + 8} ${y - 13} ${x + 8} ${y}Z`} fill="#EBD29A" />
          <path d={`M${x - 8} ${y - 4}h16`} stroke={band} strokeWidth="3.5" />
        </g>
      ))}
      <path d="M56 106h38l-4 18h-30z" fill="#C9A26A" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M58 113h34M60 119h30" stroke="#A98250" strokeWidth="2" />
      <path d={circ(74, 102, 7) + circ(86, 104, 6)} fill="#7A5A3C" stroke={INK} strokeWidth="2" />
    </svg>
  )
}

function Boat({ hull, stripe, trim, flip }: { hull: string; stripe: string; trim: string; flip?: boolean }) {
  return (
    <svg width="136" height="60" viewBox="0 0 136 60" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <Shadow cx={68} cy={54} rx={60} ry={6} />
      <path d="M4 18Q10 48 42 50L104 50Q124 46 132 14Q70 26 4 18Z" fill={hull} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M10 32Q60 40 126 28" stroke={stripe} strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M4 18Q70 6 132 14Q70 30 4 18Z" fill="#7A5A3C" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M4 18Q70 26 132 14" stroke={trim} strokeWidth="4" fill="none" />
      <path d="M46 12L50 24M84 10L86 22" stroke={WOOD_LIGHT} strokeWidth="5" strokeLinecap="round" />
      <path d="M60 18L118 4" stroke={WOOD_DARK} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}

function Umbrella({ a, b }: { a: string; b: string }) {
  return (
    <svg width="110" height="124" viewBox="0 0 110 124">
      <ellipse cx="62" cy="112" rx="44" ry="11" fill={INK} opacity="0.14" />
      <rect x="52" y="34" width="5" height="82" rx="2" fill={CREAM} stroke={INK} strokeWidth="2" />
      <path d="M6 46Q12 6 55 4Q98 6 104 46Q80 38 55 46Q30 38 6 46Z" fill={a} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M55 4Q36 16 30 41Q42 40 55 46ZM55 4Q74 16 80 41Q68 40 55 46" fill={b} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <circle cx="55" cy="4" r="4" fill={CREAM} stroke={INK} strokeWidth="2" />
    </svg>
  )
}

/** Two palms with a woven hammock tied between them. */
function Hammock({ colors }: { colors: [string, string, string] }) {
  return (
    <svg width="250" height="190" viewBox="0 0 250 190">
      <PalmG x={-26} />
      <PalmG x={116} flip />
      <path d="M44 124L70 140M206 124L180 140" stroke={WOOD_DARK} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M68 138Q125 186 182 138Q125 164 68 138Z" fill={colors[0]} stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M80 147Q125 174 170 147" stroke={colors[1]} strokeWidth="4" fill="none" />
      <path d="M92 155Q125 172 158 155" stroke={colors[2]} strokeWidth="3" fill="none" />
    </svg>
  )
}

const Palapa = () => (
  <svg width="176" height="156" viewBox="0 0 176 156">
    <Shadow cx={88} cy={146} rx={74} ry={10} />
    <path d="M34 82V136M142 82V136" stroke={INK} strokeWidth="9" strokeLinecap="round" />
    <path d="M34 82V136M142 82V136" stroke={WOOD_DARK} strokeWidth="5" strokeLinecap="round" />
    <rect x="58" y="112" width="60" height="10" rx="3" fill={WOOD_LIGHT} stroke={INK} strokeWidth="2.5" />
    <path d="M66 122V140M110 122V140" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    <path d="M24 88V146M152 88V146" stroke={INK} strokeWidth="9" strokeLinecap="round" />
    <path d="M24 88V146M152 88V146" stroke={WOOD} strokeWidth="5" strokeLinecap="round" />
    <path d="M88 6L170 78Q88 96 6 78Z" fill="#D9B26A" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M88 8L40 84M88 8L68 88M88 8L108 88M88 8L136 84M88 8L20 80M88 8L156 80" stroke="#B88E4C" strokeWidth="2.5" />
    <path d="M6 78l8 12 8 -8 8 12 8 -9 8 12 8 -9 8 12 8 -9 8 12 8 -9 8 12 8 -9 8 12 8 -9 8 12 8 -8 8 12 6 -12" fill="#C9A057" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="88" cy="8" r="6" fill={WOOD_DARK} stroke={INK} strokeWidth="2" />
  </svg>
)

const GardenArch = () => (
  <svg width="150" height="156" viewBox="0 0 150 156">
    <Shadow cx={20} cy={150} rx={14} ry={3} />
    <Shadow cx={130} cy={150} rx={14} ry={3} />
    <path d="M20 150V62Q20 12 75 12Q130 12 130 62V150" stroke={INK} strokeWidth="17" fill="none" strokeLinejoin="round" />
    <path d="M20 150V62Q20 12 75 12Q130 12 130 62V150" stroke={WOOD} strokeWidth="11" fill="none" strokeLinejoin="round" />
    <path d="M20 140Q30 120 18 100Q30 80 22 60Q30 30 54 22Q80 8 100 22Q124 30 128 60Q120 82 132 100Q122 122 130 140" stroke="#6F9A5E" strokeWidth="5" fill="none" strokeLinecap="round" />
    <path d={leaf(22, 100, 6, 90, 5) + leaf(26, 60, 10, 46, 5) + leaf(56, 20, 46, 4, 5) + leaf(100, 20, 112, 4, 5) + leaf(126, 62, 142, 50, 5) + leaf(130, 104, 146, 94, 5)} fill="#7FAE64" stroke={INK} strokeWidth="1.6" />
    <path d={circ(24, 82, 5) + circ(40, 30, 5) + circ(88, 14, 5) + circ(126, 82, 5) + circ(128, 124, 5)} fill={CORAL} stroke={INK} strokeWidth="1.6" />
    <path d={circ(64, 14, 4.5) + circ(114, 36, 4.5) + circ(20, 122, 4.5)} fill={YELLOW} stroke={INK} strokeWidth="1.6" />
  </svg>
)

const Lighthouse = () => {
  const side = (y: number) => 28 + ((176 - y) / 124) * 8
  const band = (y0: number, y1: number) => `M${f(side(y0))} ${y0}L${f(90 - side(y0))} ${y0}L${f(90 - side(y1))} ${y1}L${f(side(y1))} ${y1}Z`
  return (
    <svg width="90" height="196" viewBox="0 0 90 196">
      <Shadow cx={45} cy={188} rx={40} ry={6} />
      <path d="M28 176L36 52H54L62 176Z" fill={CREAM} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d={band(70, 92) + band(116, 140)} fill={CORAL} />
      <path d="M28 176L36 52H54L62 176Z" fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M38 176V160Q45 150 52 160V176Z" fill={WOOD_DARK} stroke={INK} strokeWidth="2" />
      <rect x="26" y="46" width="38" height="9" rx="3" fill={INK} />
      <rect x="35" y="24" width="20" height="23" rx="3" fill={YELLOW} stroke={INK} strokeWidth="2.5" />
      <path d="M45 26V45" stroke={INK} strokeWidth="1.5" />
      <path d="M30 26L45 8L60 26Z" fill={CORAL} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
      <path d={blob(30, 182, 26, 12, mulberry32(41), 8, 0.3) + blob(66, 184, 22, 10, mulberry32(42), 8, 0.3)} fill={STONE_DARK} stroke={INK} strokeWidth="2.5" />
    </svg>
  )
}

/** Howler monkey sitting in the canopy (drawn inside a tree's 120x150 box). */
const Monkey = (
  <g transform="translate(70 30)">
    <path className="pp-tail" d="M22 26Q40 34 36 54Q34 64 26 60" stroke={INK} strokeWidth="6" fill="none" strokeLinecap="round" />
    <path d="M22 26Q40 34 36 54Q34 64 26 60" stroke="#5B3F2E" strokeWidth="3" fill="none" strokeLinecap="round" />
    <ellipse cx="16" cy="24" rx="13" ry="15" fill="#5B3F2E" stroke={INK} strokeWidth="2.5" />
    <circle cx="14" cy="6" r="10" fill="#5B3F2E" stroke={INK} strokeWidth="2.5" />
    <ellipse cx="13" cy="9" rx="6" ry="5" fill="#8A6650" />
    <path d={circ(10, 5, 1.6) + circ(16, 5, 1.6)} fill={CREAM} />
    <path d="M6 30Q0 40 8 44" stroke="#5B3F2E" strokeWidth="5" fill="none" strokeLinecap="round" />
  </g>
)

// ----- placement --------------------------------------------------------------

type Placed = { x: number; y: number; el: ReactNode; ob: number; ax?: number }
const PROPS: Placed[] = []
const occupied: [number, number, number][] = []
/** r: spacing used while placing; ob: top-down footprint for creature placement (0 = low prop, not an obstacle). */
const put = (x: number, y: number, el: ReactNode, r = 30, ob = 0, ax?: number) => {
  PROPS.push({ x, y, el, ob, ax })
  occupied.push([x, y, r])
}

export const LANTERNS: { x: number; y: number }[] = [
  { x: 1032, y: 702 }, { x: 1328, y: 702 }, { x: 1030, y: 992 }, { x: 1330, y: 992 }, // plaza
  { x: 1122, y: 528 }, { x: 1242, y: 528 }, // duel grounds entrance
  { x: 1662, y: 452 }, { x: 1868, y: 268 }, // bridge
  { x: 2026, y: 1006 }, { x: 1772, y: 876 }, // pier and bay path
  { x: 1724, y: 1346 }, { x: 1914, y: 1446 }, { x: 1664, y: 1444 }, // sunset point
  { x: 648, y: 1196 }, { x: 452, y: 1486 }, // garden
  { x: 560, y: 456 }, // forest clearing
]
for (const l of LANTERNS) put(l.x, l.y, <Lantern />, 18, 22)

// Pupusa Plaza
put(STATUE.x, STATUE.y + 34, <Statue />, 90, 90)
put(1080, 740, <Bench />, 40, 40)
put(1282, 740, <Bench />, 40, 40)
put(1066, 968, <Bench back />, 40, 40)
put(1296, 968, <Bench back />, 40, 40)
put(1360, 690, <FlowerBed />, 60)
put(1180, 1092, <FlowerBed />, 60)
put(958, 872, <FlowerBed />, 60)
put(1408, 806, <Sign text={ZONES[0].name} />, ZONES[0].name.length * 6 + 30, 30)

// The Duel Grounds: pennant poles around the ring, spectator benches, sign.
;[160, 200, 235, 305, 340, 20].forEach((deg, i) => {
  const a = (deg * Math.PI) / 180
  const colors: [string, string][] = [[CORAL, YELLOW], [YELLOW, CORAL], [BLUE, CREAM]]
  put(Math.round(ARENA.x + Math.cos(a) * 192), Math.round(ARENA.y + Math.sin(a) * 192), <BannerPole color={colors[i % 3][0]} stripe={colors[i % 3][1]} />, 20, 20, 12 / 64)
})
put(1046, 506, <Bench back />, 40, 40)
put(1316, 506, <Bench back />, 40, 40)
put(1112, 150, <Bench />, 40, 40)
put(1250, 150, <Bench />, 40, 40)
put(1268, 640, <Sign text={ZONES[1].name} />, ZONES[1].name.length * 6 + 30, 30)

// Murciélago Bay
put(1990, 736, <Hammock colors={[CORAL, YELLOW, BLUE]} />, 110, 110)
put(2046, 616, <Umbrella a={CORAL} b={CREAM} />, 40, 45)
put(2016, 1384, <Umbrella a={YELLOW} b={BLUE} />, 40, 45)
put(2010, 1226, <Boat hull="#5FA7C9" stripe={YELLOW} trim={CORAL} />, 60, 60)
put(1980, 1304, <Boat hull={CORAL} stripe={CREAM} trim="#5FA7C9" flip />, 60, 60)
put(1640, 1112, <HatStall />, 70, 75)
put(1750, 1000, <Sign text={ZONES[2].name} />, ZONES[2].name.length * 6 + 30, 30)
put(2136, 654, <Rock s={1.4} dark />, 30)
put(2110, 690, <Rock s={0.9} dark />, 20)
put(2088, 1180, <Rock s={1.1} dark />, 20)

// North of the river: a lighthouse on the point.
put(2112, 232, <Lighthouse />, 50, 45)
put(1990, 186, <Palm s={0.95} />, 50, 52)
put(2010, 392, <Palm s={1.05} flip />, 50, 58)
put(1940, 320, <Bush tone={GREENS[3]} dots={YELLOW} />, 30)

// Sunset Point
put(1852, 1512, <Hammock colors={[YELLOW, CORAL, BLUE]} />, 110, 110)
put(1612, 1520, <Palapa />, 90, 85)
put(1906, 1388, <Bench />, 40, 40)
put(2052, 1478, <Rock s={1.6} dark />, 40)
put(2096, 1500, <Rock s={1.1} dark />, 20)
put(1700, 1290, <Sign text={ZONES[4].name} />, ZONES[4].name.length * 6 + 30, 30)

// Discovery Garden
put(528, 1166, <GardenArch />, 70, 55)
put(696, 1144, <Sign text={ZONES[5].name} />, ZONES[5].name.length * 6 + 30, 30)
put(330, 1280, <Hedge w={130} />, 60, 52)
put(392, 1500, <Hedge w={110} />, 50, 44)
put(780, 1500, <Hedge w={150} />, 60, 60)
put(872, 1300, <Hedge w={110} />, 50, 44)
put(430, 1224, <Heliconia />, 20)
put(724, 1236, <Heliconia c="#F29E4C" />, 20)
put(818, 1392, <Heliconia />, 20)
put(372, 1384, <Heliconia c="#F29E4C" />, 20)
put(560, 1478, <Heliconia />, 20)
put(462, 1330, <Reeds />, 16)
put(748, 1350, <Reeds s={0.9} />, 16)
put(660, 1412, <Reeds s={0.8} />, 16)

// River banks
for (const [x, y, s] of [[1590, 160, 1], [1650, 250, 0.9], [1800, 420, 1], [1940, 500, 0.9], [2070, 466, 0.9], [1740, 230, 0.8]] as const)
  put(x, y, <Reeds s={s} />, 14)
put(1712, 330, <Rock s={0.8} />, 16)
put(1880, 440, <Rock s={0.9} />, 16)

// Pacoche Forest landmarks
put(568, 330, <Tree s={1.35} tone={GREENS[0]} seed={77} extra={Monkey} />, 60, 74)
put(296, 432, <Ruins />, 60, 60)
put(346, 500, <Log />, 50)
put(498, 616, <Log />, 50)
put(470, 640, <Mushrooms />, 14)
put(300, 520, <Mushrooms />, 14)
put(690, 560, <Sign text={ZONES[3].name} />, ZONES[3].name.length * 6 + 30, 30)

// Scattered vegetation: forest clusters, map borders and a few meadow accents.
const freeAt = (x: number, y: number, r: number) =>
  x > 10 && x < WORLD_W - 10 && y > 30 && y < WORLD_H + 6 && onGrass(x, y, 10) && !isWater(x, y) &&
  !nearWay(x, y, r * 0.7) && !nearWay(x, y - r * 1.6, r) &&
  CLEAR.every(([cx, cy, cr]) => Math.hypot(x - cx, y - cy) > cr + r * 0.4) &&
  occupied.every(([ox, oy, or]) => Math.hypot(x - ox, (y - oy) * 1.5) > or + r)

function scatter(seed: number, count: number, area: (r: () => number) => Pt, make: (r: () => number, x: number, y: number) => [ReactNode, number, number?]) {
  const r = mulberry32(seed)
  for (let i = 0, n = 0; i < count * 30 && n < count; i++) {
    const [x, y] = area(r)
    const [el, rad, ob = 0] = make(r, x, y)
    if (!freeAt(x, y, rad)) continue
    put(Math.round(x), Math.round(y), el, rad, ob)
    n++
  }
}
const forestTree = (r: () => number): [ReactNode, number, number] => {
  const k = r()
  const s = 1.05 + r() * 0.55
  if (k < 0.22) return [<Ceibo s={s} flip={r() < 0.5} />, 44 * s, 55 * s]
  if (k < 0.42) return [<Tree s={s} tone={GUAYACAN} seed={Math.floor(r() * 1e6)} />, 44 * s, 52 * s]
  return [<Tree s={s} tone={GREENS[Math.floor(r() * 4)]} seed={Math.floor(r() * 1e6)} />, 44 * s, 52 * s]
}
// Pacoche Forest
scatter(101, 40, (r) => [70 + r() * 780, 120 + r() * 700], (r, x, y) => {
  if (Math.hypot((x - 420) / 430, (y - 450) / 370) > 1) return [null, 9999]
  return forestTree(r)
})
scatter(102, 14, (r) => [90 + r() * 700, 160 + r() * 640], (r, x, y) => {
  if (Math.hypot((x - 420) / 420, (y - 450) / 360) > 1) return [null, 9999]
  return r() < 0.6 ? [<Fern s={0.9 + r() * 0.5} />, 18] : [<Bush tone={GREENS[2]} v={Math.floor(r() * 6)} s={0.9 + r() * 0.3} dots={r() < 0.4 ? CORAL : undefined} />, 22]
})
// Top tree line (north edge of the map, west of the river)
scatter(103, 16, (r) => [880 + r() * 700, 60 + r() * 95], (r) => forestTree(r))
// West and south edges
scatter(104, 8, (r) => [20 + r() * 70, 820 + r() * 700], (r) => forestTree(r))
scatter(105, 12, (r) => [80 + r() * 1700, 1545 + r() * 55], (r, x) => {
  const k = r()
  return k < 0.6 && (x < 280 || x > 900) ? forestTree(r) : [<Bush s={1 + r() * 0.4} v={Math.floor(r() * 6)} tone={GREENS[Math.floor(r() * 4)]} dots={r() < 0.5 ? CORAL : CREAM} />, 30]
})
// Meadow accents: small groves, bushes and rocks between zones.
scatter(106, 9, (r) => [700 + r() * 1100, 150 + r() * 1350], (r, x, y) => {
  if (Math.hypot(x - PLAZA.x, y - PLAZA.y) < 420) return [null, 9999]
  const s = 1 + r() * 0.4
  return [<Tree s={s} tone={GREENS[Math.floor(r() * 4)]} seed={Math.floor(r() * 1e6)} />, 50 * s, 52 * s]
})
scatter(107, 22, (r) => [120 + r() * 1750, 150 + r() * 1420], (r) => [
  <Bush s={0.9 + r() * 0.5} v={Math.floor(r() * 6)} tone={GREENS[Math.floor(r() * 4)]} dots={[CORAL, CREAM, YELLOW, undefined][Math.floor(r() * 4)]} />,
  28,
])
scatter(108, 8, (r) => [120 + r() * 1750, 150 + r() * 1420], (r) => [<Rock s={0.7 + r() * 0.6} />, 22])
/** Top-down footprint of every tall prop, at its base point. Creature placement keeps clear of these. */
export const OBSTACLES: { x: number; y: number; r: number }[] = PROPS.filter((p) => p.ob > 0).map((p) => ({ x: p.x, y: p.y, r: Math.round(p.ob) }))

const propStyle = (p: Placed): CSSProperties => ({
  left: p.x,
  top: p.y,
  zIndex: Math.round(p.y),
  transform: `translate(${-(p.ax ?? 0.5) * 100}%, -100%)`,
})

/** Tall scenery, each element depth-sorted by its base y like the creatures. Rendered as a fragment. */
export const Props = memo(function Props() {
  return (
    <>
      {PROPS.map((p, i) => (
        <div key={i} aria-hidden className="pp-prop" style={propStyle(p)}>
          {p.el}
        </div>
      ))}
    </>
  )
})

// ---------------------------------------------------------------------------
// AMBIENT: a little animated life
// ---------------------------------------------------------------------------

type OrbitProps = { x: number; y: number; r: number; t: number; z: number; rev?: boolean; delay?: number; children: ReactNode }
function Orbit({ x, y, r, t, z, rev, delay = 0, children }: OrbitProps) {
  return (
    <div aria-hidden className="pp-amb" style={{ left: x, top: y, zIndex: z }}>
      <div
        className={rev ? 'pp-orbit-rev' : 'pp-orbit'}
        style={{ '--r': `${r}px`, '--t': `${t}s`, animationDelay: `${delay}s` } as CSSProperties}
      >
        <div style={{ transform: 'translate(-50%, -50%)' }}>{children}</div>
      </div>
    </div>
  )
}

const Gull = () => (
  <svg width="40" height="22" viewBox="0 0 40 22" className="pp-flap">
    <path d="M2 12Q10 2 20 11Q30 2 38 12Q30 8 20 15Q10 8 2 12Z" fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <path d="M20 9V20" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
    <path d="M18 19l2 3 2 -3z" fill={YELLOW} />
  </svg>
)

const Pelican = () => (
  <svg width="74" height="46" viewBox="0 0 74 46" className="pp-flap">
    <path d="M2 20Q18 6 37 16Q56 6 72 20Q56 16 37 24Q18 16 2 20Z" fill="#E8E1D6" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M2 20Q10 16 16 18M72 20Q64 16 58 18" stroke="#6B5A4E" strokeWidth="3" strokeLinecap="round" fill="none" />
    <ellipse cx="37" cy="18" rx="7" ry="12" fill="#D4C7B6" stroke={INK} strokeWidth="2" />
    <circle cx="37" cy="31" r="5" fill={CREAM} stroke={INK} strokeWidth="2" />
    <path d="M34 33L37 46L40 33Z" fill={YELLOW} stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
)

const Butterfly = ({ c }: { c: string }) => (
  <svg width="26" height="22" viewBox="0 0 26 22">
    <g className="pp-wings">
      <path d={leaf(13, 11, 2, 3, 6) + leaf(13, 11, 24, 3, 6)} fill={c} stroke={INK} strokeWidth="1.6" />
      <path d={leaf(13, 12, 5, 20, 4) + leaf(13, 12, 21, 20, 4)} fill={c} stroke={INK} strokeWidth="1.6" />
    </g>
    <path d="M13 5V18" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />
  </svg>
)

const Dragonfly = () => (
  <svg width="30" height="30" viewBox="0 0 30 30">
    <g className="pp-wings">
      <path d={leaf(15, 10, 2, 6, 3) + leaf(15, 10, 28, 6, 3) + leaf(15, 13, 3, 16, 3) + leaf(15, 13, 27, 16, 3)} fill="#E6F4F6" stroke={INK} strokeWidth="1.2" />
    </g>
    <path d="M15 6V28" stroke="#3E8FA8" strokeWidth="3" strokeLinecap="round" />
    <circle cx="15" cy="6" r="2.6" fill="#3E8FA8" stroke={INK} strokeWidth="1" />
  </svg>
)

const Fish = ({ c }: { c: string }) => (
  <svg width="16" height="30" viewBox="0 0 16 30">
    <path d="M8 2Q14 8 12 18Q10 22 8 22Q6 22 4 18Q2 8 8 2Z" fill={c} stroke={INK} strokeWidth="1.4" />
    <path d="M8 21L3 29L8 26L13 29Z" fill={c} stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx="9" cy="9" r="2" fill={CREAM} />
  </svg>
)

const Turtle = () => (
  <svg width="44" height="54" viewBox="0 0 44 54">
    <path d={leaf(12, 22, 0, 34, 4) + leaf(32, 22, 44, 34, 4) + leaf(14, 38, 6, 48, 3) + leaf(30, 38, 38, 48, 3)} fill="#9DBB7E" stroke={INK} strokeWidth="1.8" />
    <circle cx="22" cy="46" r="6" fill="#9DBB7E" stroke={INK} strokeWidth="1.8" />
    <ellipse cx="22" cy="28" rx="13" ry="16" fill="#6F8F5A" stroke={INK} strokeWidth="2.2" />
    <path d="M22 16V40M14 24L30 24M14 33L30 33" stroke="#5A774A" strokeWidth="1.8" />
    <path d={circ(20, 48, 1.3) + circ(24, 48, 1.3)} fill={INK} />
  </svg>
)

const Sparkle = () => (
  <svg width="18" height="18" viewBox="0 0 18 18">
    <path d="M9 0Q10 8 18 9Q10 10 9 18Q8 10 0 9Q8 8 9 0Z" fill="#fff" />
  </svg>
)

const FOAM_X = 1940
const Foam = ({ off, delay }: { off: number; delay: number }) => (
  <div aria-hidden className="pp-amb" style={{ left: FOAM_X, top: 0, zIndex: 1 }}>
    <svg className="pp-foam" width={WORLD_W - FOAM_X} height={WORLD_H} style={{ animationDelay: `${delay}s` }}>
      <path d={shoreLine(off, 6, off, FOAM_X)} stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeDasharray="60 22 18 26" fill="none" />
    </svg>
  </div>
)

export const Ambient = memo(function Ambient() {
  return (
    <>
      <Foam off={22} delay={0} />
      <Foam off={40} delay={-3} />
      {[[2230, 760], [2300, 1240], [2190, 1440], [2260, 400]].map(([x, y], i) => (
        <div key={`s${i}`} aria-hidden className="pp-amb pp-twinkle" style={{ left: x, top: y, zIndex: 2, animationDelay: `${-i * 0.8}s` }}>
          <Sparkle />
        </div>
      ))}
      {/* sea turtle and fish */}
      <Orbit x={2290} y={1230} r={80} t={70} z={2}>
        <Turtle />
      </Orbit>
      {[[560, 1330, 52, 18, CORAL, false], [650, 1322, 44, 22, '#F29E4C', true], [600, 1340, 28, 14, CREAM, false]].map(([x, y, r, t, c, rev], i) => (
        <Orbit key={`f${i}`} x={x as number} y={y as number} r={r as number} t={t as number} z={3} rev={rev as boolean} delay={-i * 5}>
          <Fish c={c as string} />
        </Orbit>
      ))}
      {/* fishing boat moored by the pier */}
      <div aria-hidden className="pp-amb" style={{ left: 2250, top: 1070, zIndex: 4 }}>
        <div className="pp-bob">
          <Boat hull={YELLOW} stripe="#5FA7C9" trim={CORAL} />
        </div>
      </div>
      {/* dragonflies by the pond, butterflies over flowers */}
      <Orbit x={470} y={1290} r={34} t={7} z={1900}>
        <Dragonfly />
      </Orbit>
      <Orbit x={720} y={1300} r={26} t={9} z={1900} rev>
        <Dragonfly />
      </Orbit>
      {[[410, 1180, CORAL], [800, 1300, YELLOW], [640, 470, '#6FB7CF'], [1700, 1380, CORAL], [1380, 1110, YELLOW], [300, 700, CREAM]].map(([x, y, c], i) => (
        <div key={`b${i}`} aria-hidden className="pp-amb pp-wander" style={{ left: x as number, top: y as number, zIndex: 1900, '--t': `${12 + i * 2}s`, animationDelay: `${-i * 3}s` } as CSSProperties}>
          <Butterfly c={c as string} />
        </div>
      ))}
      {/* gulls and pelicans over the bay */}
      <Orbit x={2150} y={900} r={170} t={34} z={1900}>
        <Gull />
      </Orbit>
      <Orbit x={2200} y={620} r={120} t={26} z={1900} rev delay={-8}>
        <Gull />
      </Orbit>
      <Orbit x={2080} y={1250} r={150} t={30} z={1900} delay={-14}>
        <Gull />
      </Orbit>
      <Orbit x={2220} y={1050} r={230} t={52} z={1900} rev>
        <Pelican />
      </Orbit>
      <Orbit x={2240} y={330} r={140} t={44} z={1900} delay={-20}>
        <Pelican />
      </Orbit>
    </>
  )
})
