import { memo } from 'react'
import { WORLD_H, WORLD_W } from '../lib/world'

export type Phase = 'morning' | 'day' | 'sunset' | 'night'
export const PHASES: Phase[] = ['morning', 'day', 'sunset', 'night']
export const PHASE_LABEL: Record<Phase, string> = { morning: 'Morning', day: 'Afternoon', sunset: 'Sunset', night: 'Night' }
export const PHASE_EMOJI: Record<Phase, string> = { morning: '🌤️', day: '☀️', sunset: '🌅', night: '🌙' }

export function autoPhase(hour = new Date().getHours()): Phase {
  if (hour >= 6 && hour < 11) return 'morning'
  if (hour >= 11 && hour < 17) return 'day'
  if (hour >= 17 && hour < 19) return 'sunset'
  return 'night'
}

const TINT: Record<Phase, { background: string; opacity: number } | null> = {
  morning: { background: 'linear-gradient(170deg, #ffe2b8 0%, #fff4e0 60%)', opacity: 0.4 },
  day: null,
  sunset: { background: 'linear-gradient(160deg, #ffb27a 0%, #f59aa6 70%, #c98bd0 100%)', opacity: 0.5 },
  night: { background: 'linear-gradient(180deg, #24366b 0%, #3b4f8c 100%)', opacity: 0.52 },
}

// Fixed firefly spots over the meadow (deterministic).
const FIREFLIES = Array.from({ length: 28 }, (_, i) => ({
  x: ((i * 7919) % 2000) + 150,
  y: ((i * 104729) % 1300) + 180,
  d: (i % 7) * 0.6,
}))

/**
 * One tint layer over the whole world (a single multiply blend, cheap) plus lantern
 * glows and fireflies at night. Purely visual: game logic never depends on it.
 */
export const DayCycle = memo(function DayCycle({ phase, lanterns }: { phase: Phase; lanterns: { x: number; y: number }[] }) {
  const tint = TINT[phase]
  const glow = phase === 'night' ? 0.9 : phase === 'sunset' ? 0.45 : 0
  return (
    <>
      {tint && (
        <div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 transition-opacity duration-1000"
          style={{ width: WORLD_W, height: WORLD_H, zIndex: 1950, mixBlendMode: 'multiply', background: tint.background, opacity: tint.opacity }}
        />
      )}
      {glow > 0 &&
        lanterns.map((l, i) => (
          <div
            key={i}
            aria-hidden
            className="pointer-events-none absolute rounded-full"
            style={{
              left: l.x - 130,
              top: l.y - 190,
              width: 260,
              height: 260,
              zIndex: 1960,
              mixBlendMode: 'screen',
              opacity: glow,
              background: 'radial-gradient(circle, rgba(255,214,120,0.95) 0%, rgba(255,190,90,0.35) 35%, transparent 70%)',
            }}
          />
        ))}
      {phase === 'night' &&
        FIREFLIES.map((f, i) => (
          <span
            key={i}
            aria-hidden
            className="animate-flutter pointer-events-none absolute h-2 w-2 rounded-full bg-[#fff3a6]"
            style={{ left: f.x, top: f.y, zIndex: 1970, boxShadow: '0 0 10px 4px rgba(255,236,140,0.8)', animationDelay: `${-f.d}s` }}
          />
        ))}
    </>
  )
})
