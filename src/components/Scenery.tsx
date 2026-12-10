import { memo } from 'react'

const INK = '#49352C'

// Positions are percentages of the world, like creature positions.
const TREES: [number, number, number][] = [
  [3, 10, 1.1], [11, 5, 0.9], [21, 9, 1.2], [33, 4, 0.85], [45, 8, 1], [57, 3, 0.9], [69, 7, 1.15],
  [96, 22, 1], [2, 40, 1.05], [98, 52, 0.9], [4, 74, 1.1], [97, 84, 1.2], [14, 97, 0.95], [86, 98, 1],
]
const BUSHES: [number, number][] = [[18, 30], [40, 22], [63, 38], [82, 60], [27, 64], [52, 84], [8, 56], [74, 90], [91, 36]]
const ROCKS: [number, number][] = [[30, 44], [58, 58], [86, 74], [15, 85], [70, 24], [44, 70]]
const FLOWERS: [number, number, string][] = [
  [24, 20, '#F2A39C'], [36, 34, '#FAF3E7'], [49, 46, '#F3C969'], [62, 66, '#F2A39C'], [77, 48, '#FAF3E7'],
  [12, 48, '#F3C969'], [38, 88, '#F2A39C'], [66, 80, '#F3C969'], [88, 18, '#F2A39C'], [21, 76, '#FAF3E7'],
  [54, 28, '#F2A39C'], [80, 86, '#FAF3E7'],
]

const at = (x: number, y: number) => ({ left: `${x}%`, top: `${y}%`, zIndex: Math.round(y * 10) })

function Tree({ scale }: { scale: number }) {
  return (
    <svg width={110 * scale} height={140 * scale} viewBox="0 0 110 140" className="animate-sway" style={{ animationDelay: `${-scale * 3}s` }}>
      <ellipse cx="55" cy="132" rx="34" ry="7" fill={INK} opacity="0.18" />
      <path d="M48 132 L50 92 L60 92 L62 132 Z" fill="#8A6650" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="55" cy="58" r="40" fill="#7F9F68" stroke={INK} strokeWidth="3.5" />
      <circle cx="36" cy="72" r="22" fill="#8FB07A" stroke={INK} strokeWidth="3.5" />
      <circle cx="76" cy="70" r="24" fill="#8FB07A" stroke={INK} strokeWidth="3.5" />
      <circle cx="44" cy="44" r="9" fill="#B8CCA4" opacity="0.8" />
      <circle cx="70" cy="50" r="4" fill="#F2A39C" stroke={INK} strokeWidth="2" />
      <circle cx="40" cy="78" r="4" fill="#F2A39C" stroke={INK} strokeWidth="2" />
    </svg>
  )
}

function Bush() {
  return (
    <svg width="70" height="44" viewBox="0 0 70 44">
      <path d="M6 38 Q2 22 16 20 Q18 6 34 10 Q46 2 54 16 Q68 16 64 38 Z" fill="#8FB07A" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <circle cx="26" cy="22" r="3" fill="#FAF3E7" />
      <circle cx="46" cy="24" r="3" fill="#F2A39C" />
    </svg>
  )
}

function Rock() {
  return (
    <svg width="54" height="34" viewBox="0 0 54 34">
      <path d="M4 30 Q4 12 18 8 Q32 2 44 12 Q52 20 50 30 Z" fill="#CFC3B5" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      <path d="M16 14 Q24 10 30 12" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
    </svg>
  )
}

function Flower({ color }: { color: string }) {
  return (
    <svg width="22" height="26" viewBox="0 0 22 26" className="animate-sway">
      <path d="M11 25 V13" stroke="#5E7F4B" strokeWidth="2.5" strokeLinecap="round" />
      {[0, 72, 144, 216, 288].map((r) => (
        <ellipse key={r} cx="11" cy="6" rx="3.6" ry="5" fill={color} stroke={INK} strokeWidth="1.5" transform={`rotate(${r} 11 10)`} />
      ))}
      <circle cx="11" cy="10" r="2.6" fill="#F3C969" stroke={INK} strokeWidth="1.5" />
    </svg>
  )
}

/** The static, decorative layer of the world. Memoized: it never changes. */
export const Scenery = memo(function Scenery() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* grass texture */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 30% 40%, #B8CCA4 0 18%, transparent 40%), radial-gradient(ellipse at 75% 70%, #B8CCA4 0 14%, transparent 36%), radial-gradient(#93B27B 1.6px, transparent 1.8px) 0 0 / 34px 34px, #A9C48F',
        }}
      />
      {/* winding paths */}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 600" preserveAspectRatio="none">
        <path d="M-20 420 C 160 360, 260 470, 420 400 S 700 260, 820 330 S 960 420, 1020 380" stroke="#DCB58C" strokeWidth="46" fill="none" strokeLinecap="round" />
        <path d="M-20 420 C 160 360, 260 470, 420 400 S 700 260, 820 330 S 960 420, 1020 380" stroke="#E8CBA8" strokeWidth="14" strokeDasharray="2 26" fill="none" strokeLinecap="round" />
        <path d="M440 -20 C 420 120, 520 180, 480 290 S 400 480, 470 620" stroke="#DCB58C" strokeWidth="38" fill="none" strokeLinecap="round" />
        <path d="M440 -20 C 420 120, 520 180, 480 290 S 400 480, 470 620" stroke="#E8CBA8" strokeWidth="12" strokeDasharray="2 24" fill="none" strokeLinecap="round" />
      </svg>
      {/* pond */}
      <div className="absolute" style={{ left: '74%', top: '13%', width: 220, height: 120, zIndex: 1 }}>
        <div className="absolute inset-0 rounded-[50%] border-[3.5px] border-coffee bg-pond" />
        <div className="animate-ripple absolute inset-5 rounded-[50%] border-2 border-white" />
        <div className="absolute left-8 top-6 h-3 w-10 rounded-full bg-white/60" />
        <div className="absolute bottom-5 right-10 h-6 w-8 rounded-[50%] border-2 border-coffee bg-leaf" />
      </div>
      {FLOWERS.map(([x, y, c], i) => (
        <div key={`f${i}`} className="absolute -translate-x-1/2 -translate-y-full" style={at(x, y)}>
          <Flower color={c} />
        </div>
      ))}
      {ROCKS.map(([x, y], i) => (
        <div key={`r${i}`} className="absolute -translate-x-1/2 -translate-y-full" style={at(x, y)}>
          <Rock />
        </div>
      ))}
      {BUSHES.map(([x, y], i) => (
        <div key={`b${i}`} className="absolute -translate-x-1/2 -translate-y-full" style={at(x, y)}>
          <Bush />
        </div>
      ))}
      {TREES.map(([x, y, s], i) => (
        <div key={`t${i}`} className="absolute -translate-x-1/2 -translate-y-full" style={at(x, y)}>
          <Tree scale={s} />
        </div>
      ))}
      {/* butterflies */}
      {[[26, 26], [60, 48], [82, 78], [14, 62]].map(([x, y], i) => (
        <div key={`bf${i}`} className="animate-flutter absolute text-lg" style={{ left: `${x}%`, top: `${y}%`, zIndex: 999, animationDelay: `${-i * 2}s` }}>
          🦋
        </div>
      ))}
      {/* drifting cloud shadows */}
      <div className="animate-drift absolute top-[18%] h-40 w-96 rounded-full bg-coffee/10 blur-2xl" style={{ zIndex: 1000 }} />
      <div className="animate-drift absolute top-[62%] h-48 w-[28rem] rounded-full bg-coffee/10 blur-2xl" style={{ zIndex: 1000, animationDelay: '-35s' }} />
    </div>
  )
})
