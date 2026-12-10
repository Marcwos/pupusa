import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Onboarding } from './components/Onboarding'
import { Pupusa } from './components/Pupusa'
import { supabase, type Profile } from './lib/supabase'

const deepLinkId = window.location.pathname.match(/^\/c\/([0-9a-f-]{36})$/i)?.[1] ?? null

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const userId = session?.user.id

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session === undefined) return
    if (!userId) return setProfile(null)
    supabase
      .from('profiles')
      .select('id, username, avatar')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => setProfile((current) => current ?? data))
  }, [session, userId])

  if (session === undefined || (session && profile === undefined)) return <Splash />
  if (!profile) return <Onboarding hasSession={!!session} onReady={setProfile} />
  return (
    <main className="grid h-full place-items-center">
      <p className="font-display text-2xl">Hi {profile.username}! The world is being planted. {deepLinkId}</p>
    </main>
  )
}

function Splash() {
  return (
    <main className="grid h-full place-items-center bg-meadow">
      <div className="flex flex-col items-center gap-3">
        <Pupusa size={110} sleepy />
        <p className="font-display text-xl font-bold">Waking Pupusa up…</p>
      </div>
    </main>
  )
}
