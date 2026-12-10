import { animate, useMotionValue, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { WORLD_H, WORLD_W } from '../lib/world'

const MAX_ZOOM = 1.6
const SPRING = { type: 'spring', stiffness: 90, damping: 22 } as const

/**
 * A 2D camera over the world: drag with inertia, wheel and pinch zoom around the
 * pointer, keyboard arrows and +/-, and smooth fly-to. Values are Motion values,
 * so moving the camera never re-renders React.
 */
export function useCamera(viewport: React.RefObject<HTMLDivElement | null>) {
  const reduce = useReducedMotion()
  const size = useRef({ w: window.innerWidth, h: window.innerHeight })
  const minZoom = () => Math.max(size.current.w / WORLD_W, size.current.h / WORLD_H)
  const clampZ = (v: number) => Math.min(MAX_ZOOM, Math.max(minZoom(), v))
  const clampX = (v: number, z: number) => Math.min(0, Math.max(size.current.w - WORLD_W * z, v))
  const clampY = (v: number, z: number) => Math.min(0, Math.max(size.current.h - WORLD_H * z, v))

  const initialZ = clampZ(window.innerWidth < 640 ? 0.55 : 0.8)
  const z = useMotionValue(initialZ)
  const x = useMotionValue(clampX(size.current.w / 2 - 1180 * initialZ, initialZ))
  const y = useMotionValue(clampY(size.current.h / 2 - 860 * initialZ, initialZ))

  const stop = useCallback(() => {
    x.stop()
    y.stop()
    z.stop()
  }, [x, y, z])

  const zoomAt = useCallback(
    (px: number, py: number, factor: number) => {
      const oz = z.get()
      const nz = clampZ(oz * factor)
      const wx = (px - x.get()) / oz
      const wy = (py - y.get()) / oz
      z.set(nz)
      x.set(clampX(px - wx * nz, nz))
      y.set(clampY(py - wy * nz, nz))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, y, z],
  )

  const flyTo = useCallback(
    (wx: number, wy: number, zoom?: number) => {
      const tz = clampZ(zoom ?? Math.max(z.get(), 0.7))
      const tx = clampX(size.current.w / 2 - wx * tz, tz)
      const ty = clampY(size.current.h / 2 - wy * tz, tz)
      stop()
      if (reduce) {
        z.set(tz)
        x.set(tx)
        y.set(ty)
        return
      }
      animate(z, tz, SPRING)
      animate(x, tx, SPRING)
      animate(y, ty, SPRING)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, y, z, stop, reduce],
  )

  const zoomBy = useCallback(
    (factor: number) => {
      stop()
      zoomAt(size.current.w / 2, size.current.h / 2, factor)
    },
    [stop, zoomAt],
  )

  /** World point at the center of the screen. */
  const center = useCallback(() => {
    const zz = z.get()
    return { x: (size.current.w / 2 - x.get()) / zz, y: (size.current.h / 2 - y.get()) / zz }
  }, [x, y, z])

  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const pts = new Map<number, { x: number; y: number }>()
    let moved = 0
    let lastDist = 0
    let vx = 0
    let vy = 0
    let lastT = 0
    let suppressClick = false

    const pinchDist = () => {
      const [a, b] = [...pts.values()]
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      stop()
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      moved = 0
      vx = vy = 0
      lastT = performance.now()
      if (pts.size === 2) lastDist = pinchDist()
    }
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      if (pts.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy)
        const zz = z.get()
        x.set(clampX(x.get() + dx, zz))
        y.set(clampY(y.get() + dy, zz))
        const now = performance.now()
        const dt = Math.max(8, now - lastT)
        vx = (dx / dt) * 1000
        vy = (dy / dt) * 1000
        lastT = now
      } else if (pts.size === 2) {
        const d = pinchDist()
        const [a, b] = [...pts.values()]
        if (lastDist > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / lastDist)
        lastDist = d
        moved += 10
      }
    }
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return
      if (moved > 6) {
        suppressClick = true
        setTimeout(() => (suppressClick = false), 60)
      }
      if (pts.size === 1) lastDist = 0
      if (pts.size === 0 && moved > 6 && !reduce && performance.now() - lastT < 80 && Math.hypot(vx, vy) > 150) {
        const zz = z.get()
        const opts = { type: 'inertia', power: 0.35, timeConstant: 320, bounceStiffness: 300, bounceDamping: 40 } as const
        animate(x, x.get(), { ...opts, velocity: vx, min: size.current.w - WORLD_W * zz, max: 0 })
        animate(y, y.get(), { ...opts, velocity: vy, min: size.current.h - WORLD_H * zz, max: 0 })
      }
    }
    // A drag must not also count as a click on the creature under the pointer.
    const click = (e: MouseEvent) => {
      if (!suppressClick) return
      e.stopPropagation()
      e.preventDefault()
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      stop()
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)))
    }
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, [role=dialog]')) return
      const step = 140
      const zz = z.get()
      if (e.key === 'ArrowLeft') x.set(clampX(x.get() + step, zz))
      else if (e.key === 'ArrowRight') x.set(clampX(x.get() - step, zz))
      else if (e.key === 'ArrowUp') y.set(clampY(y.get() + step, zz))
      else if (e.key === 'ArrowDown') y.set(clampY(y.get() - step, zz))
      else if (e.key === '+' || e.key === '=') zoomBy(1.2)
      else if (e.key === '-') zoomBy(1 / 1.2)
    }
    const resize = () => {
      size.current = { w: window.innerWidth, h: window.innerHeight }
      const zz = clampZ(z.get())
      z.set(zz)
      x.set(clampX(x.get(), zz))
      y.set(clampY(y.get(), zz))
    }

    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    el.addEventListener('click', click, true)
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    window.addEventListener('resize', resize)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.removeEventListener('click', click, true)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('resize', resize)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport, reduce])

  return useMemo(() => ({ x, y, z, size, flyTo, zoomBy, center }), [x, y, z, flyTo, zoomBy, center])
}
