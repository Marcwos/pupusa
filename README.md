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

- Anonymous onboarding with nickname and avatar
- AI creatures: name, species, description, personality, mood, ability, habitat, tags, rarity (weighted roll), Pupusa's comment, transparent sticker image
- Shared meadow with idle loops by mood, wandering, spawn animation, sleeping state
- Presence (online list and status), Broadcast interactions with payload validation, Postgres Changes sync with dedupe and resync after reconnect
- Persistent reactions (love, fire, laugh) with atomic counts; ephemeral pet, sleep and wake up
- Creature sheet, share link (`/c/:id`, native share, WhatsApp), ranking, activity feed, Soulmates (pgvector)
- Chaos Duels: challenge someone else's creature with one of yours; `start_battle()` decides the winner in SQL (rarity + dice), applies HP and 10-minute knockouts atomically, and Realtime plays the same duel for everyone; `narrate-battle` has Pupusa comment on it; petting (`pet_creature()`) heals or shortens a knockout; Champions ranking by wins
- Limits: 1 generation at a time, 6 per user per hour, 300 per hour globally; prompt length checks; AI safety verdict

## Pending

- Upgrading an anonymous guest to a permanent account
- Per-creature link previews (Open Graph images) for WhatsApp
- Supabase Queues for async generation, Cron for a daily featured creature
- Automated tests
