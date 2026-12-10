# Pupusa

**A little world of adorable chaos.** Describe any animal, real, fantastic or absurd, and Pupusa (the pug who hosts the place) brings it to life with AI. Every creature joins one shared meadow where everyone online sees it appear, pets it, reacts to it and finds its soulmates, in real time.

Live: https://pupusa-two.vercel.app

## Architecture

```
React + Vite + Tailwind + Motion (Vercel)
        │  supabase-js (anon key, RLS enforced)
        ▼
Supabase
├── Auth ............ anonymous sign-in; trigger creates the profile
├── Postgres ........ profiles, creatures, reactions, generation_requests (RLS on all)
│   ├── toggle_reaction()   atomic reactions; trigger keeps counts and popularity
│   ├── start_generation()  per-user and global limits under an advisory lock
│   ├── find_soulmates()    pgvector cosine search over creature_embeddings
│   └── start_battle() / pet_creature()  duels, HP, knockouts and healing, with cooldowns
├── Storage ......... public-read "creatures" bucket, writes only from the Edge Function
├── Realtime
│   ├── Postgres Changes  new creatures and reaction counts
│   ├── Presence          who is online and what they are doing (private "world" channel)
│   └── Broadcast         pet / sleep / wake up / reaction animations (private "world" channel)
└── Edge Function generate-creature
        auth → validate → limits → identity (structured JSON + safety verdict)
        → image on white → flood-fill cutout to transparent PNG → Storage → insert
        → embedding (background)
        ▼
    OpenAI API (OPENAI_API_KEY) or Vercel AI Gateway (AI_GATEWAY_API_KEY):
    gpt-4.1 (text), gpt-image-2 medium (image), text-embedding-3-small (Soulmates)
```

A creature row is inserted only after its image is stored, so failed generations never show up half-built; an uploaded image is removed if the insert fails. Embeddings run after the response, so Soulmates can never block publishing.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

## Backend setup (Supabase CLI)

```bash
supabase link --project-ref <ref>
supabase db push                 # supabase/migrations
supabase config push             # enables anonymous sign-ins (supabase/config.jsonc)
supabase functions deploy generate-creature --no-verify-jwt   # the function verifies the JWT itself
supabase secrets set OPENAI_API_KEY=<key>                     # or AI_GATEWAY_API_KEY=<key>
supabase secrets set AI_TEXT_MODEL=gpt-4.1 AI_IMAGE_MODEL=gpt-image-2 AI_IMAGE_QUALITY=medium
```

Frontend env vars on Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

## Implemented

**World (Born in Manta)**
- One 2400×1600 world with six zones: Pupusa Plaza (statue of Pupusa, where creatures arrive), The Duel Grounds, Murciélago Bay, Pacoche Forest, Sunset Point and Discovery Garden, plus a river with a wooden bridge
- Hand-drawn SVG scenery in layers (terrain, depth-sorted props, ambient life) with a day cycle (morning, afternoon, sunset, night with lanterns and fireflies)
- Camera: drag with inertia, wheel and pinch zoom, keyboard, smooth fly-to, places menu, "find my creatures", minimap
- Creatures stroll around a stable home that avoids water and tall props, chat in their own voice, greet neighbours, and new ones appear at the plaza and walk home

**Creatures and social play**
- AI creatures with identity, rarity roll, Pupusa's comment and 3 catchphrases (`creature-voice` backfills older creatures once and caches them)
- Collectible creature card: level, HP, reactions, pet (heals), talk, locate, share, sleep and wake
- Chaos Duels at The Duel Grounds: both creatures walk to the arena, the winner is decided in SQL, a VS banner shows move, result and Pupusa's narration, and spectators cheer via Broadcast
- Soulmates with pgvector, with affinity explained from shared tags
- Presence panel with what each explorer is doing, activity feed (grouped, timestamped, navigable), toasts for discoveries, level-ups and achievements

**Progression**
- Explorer XP and 5 levels (New Explorer to Pupusa Guardian), granted only by SQL: creating (+25), discovering a creature (+5, once each), duels (+15, first 10 per hour), achievements
- 8 achievements, Explorer Passport with stats, My creatures and the Journal of discovered creatures with rarity filter and sorting
- Cosmetic creature levels (no duel advantage)

**Supabase**
- Auth (anonymous), Postgres + RLS, Storage, Realtime (Presence, Broadcast, Postgres Changes on creatures, battles, profiles and achievements), Edge Functions (`generate-creature`, `narrate-battle`, `creature-voice`), pgvector, triggers and RPCs (`toggle_reaction`, `start_battle`, `pet_creature`, `discover_creature`, `visit_zone`, `mark_soulmate`)
- Limits: 1 generation at a time, 6 per user per hour, 300 per hour globally; duel and pet cooldowns; prompt length checks; AI safety verdict

## Pending

- Duel invitations with accept or reject (duels are instant today, so they also work when the other owner is offline)
- Favorites, community events, sound effects
- Upgrading an anonymous guest to a permanent account
- Per-creature link previews (Open Graph images) for WhatsApp
- Supabase Queues for async generation, Cron for a daily featured creature
- Automated tests
