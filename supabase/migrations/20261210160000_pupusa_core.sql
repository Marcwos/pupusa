-- Pupusa core schema: profiles, creatures, reactions, generation requests,
-- semantic soulmates, storage and realtime authorization.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles: public identity of every participant (anonymous users included)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(btrim(username)) between 2 and 24),
  avatar text not null default '🐶' check (char_length(avatar) between 1 and 16),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Create the profile in the same transaction as the (anonymous) sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')), 24);
  v_avatar text := left(coalesce(nullif(new.raw_user_meta_data ->> 'avatar', ''), '🐶'), 16);
begin
  if char_length(v_name) < 2 then
    v_name := 'Guest ' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles (id, username, avatar)
  values (new.id, v_name, v_avatar)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Creatures: written only by the generate-creature Edge Function
-- ---------------------------------------------------------------------------
create table public.creatures (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  species text not null check (char_length(species) <= 80),
  prompt text not null check (char_length(prompt) between 3 and 280),
  vibe text,
  description text not null check (char_length(description) <= 400),
  personality text not null check (char_length(personality) <= 200),
  mood text not null default 'idle' check (mood in ('idle', 'happy', 'excited', 'sleepy', 'chaotic')),
  ability text not null check (char_length(ability) <= 160),
  habitat text not null check (char_length(habitat) <= 120),
  rarity text not null check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  pupusa_says text check (char_length(pupusa_says) <= 160),
  image_path text not null,
  tags text[] not null default '{}',
  -- position in the world, as a percentage of its width and height
  position_x real not null default (6 + random() * 88),
  position_y real not null default (18 + random() * 72),
  love_count integer not null default 0 check (love_count >= 0),
  fire_count integer not null default 0 check (fire_count >= 0),
  laugh_count integer not null default 0 check (laugh_count >= 0),
  popularity integer generated always as (love_count + fire_count + laugh_count) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index creatures_created_at_idx on public.creatures (created_at desc);
create index creatures_popularity_idx on public.creatures (popularity desc);
create index creatures_creator_idx on public.creatures (creator_id);

create trigger creatures_updated_at
before update on public.creatures
for each row execute function public.set_updated_at();

-- Embeddings live apart so realtime payloads and list queries stay small,
-- and so a failed embedding never blocks publishing a creature.
create table public.creature_embeddings (
  creature_id uuid primary key references public.creatures (id) on delete cascade,
  embedding extensions.vector(1536) not null,
  created_at timestamptz not null default now()
);

create index creature_embeddings_hnsw_idx
on public.creature_embeddings using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Reactions: persistent, one of each type per user and creature
-- ---------------------------------------------------------------------------
create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  creature_id uuid not null references public.creatures (id) on delete cascade,
  reaction_type text not null check (reaction_type in ('love', 'fire', 'laugh')),
  created_at timestamptz not null default now(),
  unique (user_id, creature_id, reaction_type)
);

create index reactions_creature_idx on public.reactions (creature_id);

create or replace function public.apply_reaction_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_creature uuid;
  v_delta integer;
begin
  if tg_op = 'INSERT' then
    v_type := new.reaction_type; v_creature := new.creature_id; v_delta := 1;
  else
    v_type := old.reaction_type; v_creature := old.creature_id; v_delta := -1;
  end if;

  update public.creatures
  set love_count = greatest(0, love_count + case when v_type = 'love' then v_delta else 0 end),
      fire_count = greatest(0, fire_count + case when v_type = 'fire' then v_delta else 0 end),
      laugh_count = greatest(0, laugh_count + case when v_type = 'laugh' then v_delta else 0 end)
  where id = v_creature;
  return null;
end;
$$;

create trigger reactions_apply_count
after insert or delete on public.reactions
for each row execute function public.apply_reaction_count();

-- Atomic toggle: the only way clients can change reactions and popularity.
create or replace function public.toggle_reaction(p_creature_id uuid, p_type text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in to react';
  end if;
  if p_type not in ('love', 'fire', 'laugh') then
    raise exception 'Unknown reaction %', p_type;
  end if;

  delete from public.reactions
  where user_id = v_uid and creature_id = p_creature_id and reaction_type = p_type;
  if found then
    return false;
  end if;

  insert into public.reactions (user_id, creature_id, reaction_type)
  values (v_uid, p_creature_id, p_type)
  on conflict do nothing;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Generation requests: lifecycle of every AI creation
-- ---------------------------------------------------------------------------
create table public.generation_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prompt text not null,
  vibe text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed', 'failed')),
  creature_id uuid references public.creatures (id) on delete set null,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index generation_requests_user_idx on public.generation_requests (user_id, created_at desc);
create index generation_requests_created_idx on public.generation_requests (created_at desc);

create trigger generation_requests_updated_at
before update on public.generation_requests
for each row execute function public.set_updated_at();

-- Checks limits and registers the request atomically (per-user advisory lock
-- prevents two parallel calls from both passing the checks).
create or replace function public.start_generation(p_user_id uuid, p_prompt text, p_vibe text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  if exists (
    select 1 from public.generation_requests
    where user_id = p_user_id
      and status in ('pending', 'processing')
      and created_at > now() - interval '3 minutes'
  ) then
    raise exception 'Pupusa is still cooking your last creature. One at a time, tiny human.';
  end if;

  if (
    select count(*) from public.generation_requests
    where user_id = p_user_id and status <> 'failed' and created_at > now() - interval '1 hour'
  ) >= 6 then
    raise exception 'You reached 6 creatures this hour. Pupusa needs a nap before the next one.';
  end if;

  if (
    select count(*) from public.generation_requests
    where created_at > now() - interval '1 hour'
  ) >= 300 then
    raise exception 'The world is overcrowded right now. Try again in a little while.';
  end if;

  insert into public.generation_requests (user_id, prompt, vibe)
  values (p_user_id, p_prompt, p_vibe)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Soulmates: semantically similar creatures (pgvector cosine distance)
-- ---------------------------------------------------------------------------
create or replace function public.find_soulmates(p_creature_id uuid, match_count integer default 4)
returns setof public.creatures
language sql
stable
security definer
set search_path = ''
as $$
  with target as (
    select embedding from public.creature_embeddings where creature_id = p_creature_id
  )
  select c.*
  from public.creature_embeddings e
  join public.creatures c on c.id = e.creature_id
  cross join target t
  where e.creature_id <> p_creature_id
  order by e.embedding operator(extensions.<=>) t.embedding
  limit least(greatest(match_count, 1), 8);
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.creatures enable row level security;
alter table public.creature_embeddings enable row level security;
alter table public.reactions enable row level security;
alter table public.generation_requests enable row level security;

create policy "Profiles are public"
on public.profiles for select to anon, authenticated using (true);

create policy "Users create their own profile"
on public.profiles for insert to authenticated with check (id = (select auth.uid()));

create policy "Users update their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Creatures are public"
on public.creatures for select to anon, authenticated using (true);

create policy "Users see their own reactions"
on public.reactions for select to authenticated using (user_id = (select auth.uid()));

create policy "Users see their own generation requests"
on public.generation_requests for select to authenticated using (user_id = (select auth.uid()));

-- creature_embeddings: no client policies; read only through find_soulmates.

-- Explicit grants (do not rely on default privileges).
grant select on public.profiles, public.creatures to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.reactions, public.generation_requests to authenticated;
revoke insert, update, delete on public.creatures, public.reactions, public.generation_requests from anon, authenticated;
revoke all on public.creature_embeddings from anon, authenticated;
grant all on public.profiles, public.creatures, public.creature_embeddings, public.reactions, public.generation_requests to service_role;

revoke execute on function public.start_generation(uuid, text, text) from public, anon, authenticated;
grant execute on function public.start_generation(uuid, text, text) to service_role;

revoke execute on function public.toggle_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_reaction(uuid, text) to authenticated;

grant execute on function public.find_soulmates(uuid, integer) to anon, authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.apply_reaction_count() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: public read for published creature images, writes only server-side
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creatures', 'creatures', true, 4194304, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
-- Postgres Changes: new creatures and popularity updates reach every client.
alter publication supabase_realtime add table public.creatures;

-- Authorized global channel "world" for Presence and Broadcast.
create policy "World members can listen"
on realtime.messages for select to authenticated
using (realtime.topic() = 'world' and realtime.messages.extension in ('broadcast', 'presence'));

create policy "World members can talk"
on realtime.messages for insert to authenticated
with check (realtime.topic() = 'world' and realtime.messages.extension in ('broadcast', 'presence'));
