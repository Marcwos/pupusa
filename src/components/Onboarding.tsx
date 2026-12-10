import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { AVATARS } from '../lib/copy'
import { supabase, type Profile } from '../lib/supabase'
import { Pupusa } from './Pupusa'

type Props = { hasSession: boolean; onReady: (profile: Profile) => void }

export function Onboarding({ hasSession, onReady }: Props) {
  const [username, setUsername] = useState('')
  const [avatar, setAvatar] = useState(AVATARS[0])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    supabase
      .from('creatures')
      .select('id', { count: 'exact', head: true })
      .then(({ count }) => setCount(count ?? null))
  }, [])

  const name = username.trim()
  const valid = name.length >= 2 && name.length <= 24

  async function enter(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      let userId: string
      if (!hasSession) {
        const { data, error } = await supabase.auth.signInAnonymously({ options: { data: { username: name, avatar } } })
        if (error || !data.user) throw error ?? new Error('No session')
        userId = data.user.id
      } else {
        const { data } = await supabase.auth.getUser()
        userId = data.user!.id
      }
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .upsert({ id: userId, username: name, avatar })
        .select('id, username, avatar')
        .single()
      if (profileError) throw profileError
      onReady(profile)
    } catch (err) {
      console.error(err)
      setError('Pupusa could not open the gate. Check your connection and try again.')
      setBusy(false)
    }
  }

  return (
    <main className="relative grid min-h-full place-items-center overflow-hidden bg-meadow px-5 py-10">
      <MeadowDots />
      <div className="relative w-full max-w-md">
        <motion.div
          className="mx-auto -mb-6 w-fit"
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: 'spring', bounce: 0.55, duration: 0.9 }}
        >
          <motion.div animate={{ rotate: [-4, 4, -4] }} transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}>
            <Pupusa size={132} />
          </motion.div>
        </motion.div>

        <form onSubmit={enter} className="sticker relative px-6 pb-6 pt-10">
          <h1 className="text-center font-display text-6xl font-black leading-none tracking-tight text-coffee">Pupusa</h1>
          <p className="mt-2 text-center font-display text-lg font-medium">A little world of adorable chaos.</p>
          {count !== null && count > 0 && (
            <p className="mt-1 text-center text-sm font-bold opacity-70">{count} creatures are already roaming around.</p>
          )}

          <label className="mt-6 block text-sm font-extrabold" htmlFor="nickname">
            Your nickname
          </label>
          <input
            id="nickname"
            autoFocus
            maxLength={24}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Chaos Wrangler"
            className="mt-1 w-full rounded-2xl border-3 border-coffee bg-white px-4 py-3 text-lg font-bold outline-none placeholder:text-coffee/35"
          />

          <fieldset className="mt-4">
            <legend className="text-sm font-extrabold">Pick your face</legend>
            <div className="mt-2 grid grid-cols-6 gap-2">
              {AVATARS.map((a) => (
                <button
                  type="button"
                  key={a}
                  onClick={() => setAvatar(a)}
                  aria-pressed={avatar === a}
                  aria-label={`Avatar ${a}`}
                  className={`grid aspect-square place-items-center rounded-2xl border-3 text-2xl transition ${
                    avatar === a ? 'scale-110 border-coffee bg-pink shadow-sticker-sm' : 'border-transparent bg-white/70'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </fieldset>

          {error && <p className="mt-4 rounded-xl bg-pink/40 px-3 py-2 text-sm font-bold">{error}</p>}

          <button
            disabled={!valid || busy}
            className="press mt-6 w-full rounded-2xl border-3 border-coffee bg-coffee px-5 py-4 font-display text-xl font-bold text-cream shadow-sticker disabled:opacity-50"
          >
            {busy ? 'Opening the gate…' : 'Enter the world'}
          </button>
          <p className="mt-3 text-center text-xs font-bold opacity-60">No email needed. You get a guest pass.</p>
        </form>
      </div>
    </main>
  )
}

function MeadowDots() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 opacity-40"
      style={{
        backgroundImage:
          'radial-gradient(circle at 20% 30%, #B8CCA4 0 120px, transparent 121px), radial-gradient(circle at 85% 75%, #B8CCA4 0 160px, transparent 161px), radial-gradient(#7F9F68 1.5px, transparent 1.5px)',
        backgroundSize: '100% 100%, 100% 100%, 26px 26px',
      }}
    />
  )
}
