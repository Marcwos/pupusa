import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useState } from 'react'
import { X } from 'lucide-react'

export type ToastInput = {
  emoji: string
  title: string
  body?: string
  tone?: 'info' | 'success' | 'error' | 'duel' | 'celebrate'
  action?: { label: string; onClick: () => void }
}
type Toast = ToastInput & { id: string }

const TONE: Record<NonNullable<ToastInput['tone']>, string> = {
  info: 'bg-cream',
  success: 'bg-[#e6f0dc]',
  error: 'bg-[#fbe3d9]',
  duel: 'bg-[#fbe3d9]',
  celebrate: 'bg-gold',
}

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const dismiss = useCallback((id: string) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const notify = useCallback(
    (t: ToastInput) => {
      const id = crypto.randomUUID()
      setToasts((list) => [...list.slice(-2), { ...t, id }])
      setTimeout(() => dismiss(id), t.tone === 'celebrate' ? 7000 : 5200)
    },
    [dismiss],
  )
  return { toasts, notify, dismiss }
}

/** Important, user-relevant notifications. Ambient events go to the activity feed instead. */
export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: string) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[4.75rem] z-[2100] flex flex-col items-center gap-2 px-3">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`sticker pointer-events-auto relative flex w-full max-w-sm items-center gap-3 py-2 pl-3 pr-10 ${TONE[t.tone ?? 'info']}`}
            initial={{ opacity: 0, y: -16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ type: 'spring', bounce: 0.4, duration: 0.5 }}
          >
            <motion.span
              className="text-3xl"
              aria-hidden
              animate={t.tone === 'celebrate' ? { rotate: [0, -14, 14, -8, 0], scale: [1, 1.3, 1] } : undefined}
              transition={{ duration: 0.9 }}
            >
              {t.emoji}
            </motion.span>
            <div className="min-w-0 flex-1">
              <p className="font-display font-black leading-tight">{t.title}</p>
              {t.body && <p className="text-sm font-bold leading-snug opacity-75">{t.body}</p>}
            </div>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.onClick()
                  dismiss(t.id)
                }}
                className="press min-h-10 shrink-0 rounded-xl border-2 border-coffee bg-coffee px-3 text-sm font-extrabold text-cream shadow-sticker-sm"
              >
                {t.action.label}
              </button>
            )}
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="absolute right-2 top-2 rounded-full p-1 opacity-60 hover:opacity-100">
              <X size={16} strokeWidth={3} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
