-- Progression: explorer XP and levels, achievements, discoveries, creature XP
-- and pre-generated creature catchphrases. All XP is granted server-side only.

alter table public.profiles add column xp integer not null default 0 check (xp >= 0);

alter table public.creatures
  add column xp integer not null default 0 check (xp >= 0),
  add column catchphrases text[] not null default '{}';

create table public.achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  code text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, code)
);

create table public.discoveries (
  user_id uuid not null references public.profiles (id) on delete cascade,
  creature_id uuid not null references public.creatures (id) on delete cascade,
  discovered_at timestamptz not null default now(),
  primary key (user_id, creature_id)
);
create index discoveries_creature_idx on public.discoveries (creature_id);

alter table public.achievements enable row level security;
alter table public.discoveries enable row level security;
create policy "Achievements are public" on public.achievements for select to anon, authenticated using (true);
create policy "Users see their own discoveries" on public.discoveries for select to authenticated using (user_id = (select auth.uid()));
grant select on public.achievements to anon, authenticated;
grant select on public.discoveries to authenticated;
revoke insert, update, delete on public.achievements, public.discoveries from anon, authenticated;
grant all on public.achievements, public.discoveries to service_role;

-- ---------------------------------------------------------------------------
-- Internal helpers: never callable by clients
-- ---------------------------------------------------------------------------
create or replace function public.grant_xp(p_user uuid, p_amount integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set xp = xp + greatest(p_amount, 0) where id = p_user;
$$;

create or replace function public.unlock_achievement(p_user uuid, p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_xp integer := case p_code
    when 'first_creature' then 10
    when 'chaos_creator' then 30
    when 'first_duel' then 15
    when 'animal_friend' then 20
    when 'coastal_explorer' then 10
    when 'into_the_wild' then 10
    when 'soulmate_found' then 15
    when 'pupusa_approved' then 40
  end;
begin
  if v_xp is null then
    raise exception 'Unknown achievement %', p_code;
  end if;
  insert into public.achievements (user_id, code) values (p_user, p_code) on conflict do nothing;
  if not found then
    return false; -- already unlocked: idempotent, no double reward
  end if;
  perform public.grant_xp(p_user, v_xp);
  return true;
end;
$$;

revoke execute on function public.grant_xp(uuid, integer) from public, anon, authenticated;
revoke execute on function public.unlock_achievement(uuid, text) from public, anon, authenticated;

-- Creating a creature: +25 XP, first creature and three-creature achievements.
create or replace function public.on_creature_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.grant_xp(new.creator_id, 25);
  perform public.unlock_achievement(new.creator_id, 'first_creature');
  if (select count(*) from public.creatures where creator_id = new.creator_id) >= 3 then
    perform public.unlock_achievement(new.creator_id, 'chaos_creator');
  end if;
  return null;
end;
$$;
revoke execute on function public.on_creature_created() from public, anon, authenticated;

create trigger creatures_progression
after insert on public.creatures
for each row execute function public.on_creature_created();

-- ---------------------------------------------------------------------------
-- Duels now also grant XP (capped to the first 10 duels per hour) and
-- creature XP (cosmetic levels: no stat advantage, so early players cannot dominate).
-- ---------------------------------------------------------------------------
create or replace function public.start_battle(p_attacker_id uuid, p_defender_id uuid)
returns public.battles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_power constant jsonb := '{"common": 10, "uncommon": 12, "rare": 15, "epic": 18, "legendary": 22}';
  v_moves constant text[] := array[
    'Pillow Smash', 'Tickle Storm', 'Glitter Sneeze', 'Belly Bump',
    'Confetti Cannon', 'Dramatic Stare', 'Boop of Doom', 'Spin Attack'
  ];
  a public.creatures;
  d public.creatures;
  v_a_hp integer;
  v_d_hp integer;
  v_damage integer := 15 + floor(random() * 16)::integer;
  v_attacker_wins boolean;
  v_loser_hp integer;
  v_ko boolean;
  v_recent integer;
  v_battle public.battles;
begin
  if v_uid is null then
    raise exception 'Enter the world to start a duel.';
  end if;
  if p_attacker_id = p_defender_id then
    raise exception 'A creature cannot duel itself. Yet.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('battle:' || v_uid::text, 0));
  perform 1 from public.creatures where id in (p_attacker_id, p_defender_id) order by id for update;

  select * into a from public.creatures where id = p_attacker_id;
  select * into d from public.creatures where id = p_defender_id;
  if a.id is null or d.id is null then
    raise exception 'That creature wandered off.';
  end if;
  if a.creator_id <> v_uid then
    raise exception 'You can only fight with your own creatures.';
  end if;
  if d.creator_id = v_uid then
    raise exception 'Your creatures are friends. Challenge someone else''s.';
  end if;
  if a.ko_until > now() then
    raise exception '% is knocked out. Pet it back to health first.', a.name;
  end if;
  if d.ko_until > now() then
    raise exception '% is already seeing stars. Give it a break.', d.name;
  end if;
  if a.last_attack_at > now() - interval '20 seconds' then
    raise exception '% is catching its breath. Try again in % seconds.',
      a.name, ceil(extract(epoch from a.last_attack_at + interval '20 seconds' - now()))::integer;
  end if;
  if d.last_attacked_at > now() - interval '8 seconds' then
    raise exception '% just got bonked. Give it a few seconds.', d.name;
  end if;
  select count(*) into v_recent from public.battles
  where attacker_user_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent >= 60 then
    raise exception 'You fought 60 duels this hour. Pupusa declares a snack break.';
  end if;

  v_a_hp := case when a.ko_until is not null then 100 else a.hp end;
  v_d_hp := case when d.ko_until is not null then 100 else d.hp end;
  v_attacker_wins := (v_power ->> a.rarity)::integer + random() * 30 >= (v_power ->> d.rarity)::integer + random() * 30;

  if v_attacker_wins then
    v_loser_hp := greatest(0, v_d_hp - v_damage);
    v_ko := v_loser_hp = 0;
    update public.creatures
    set hp = v_loser_hp, ko_until = case when v_ko then now() + interval '10 minutes' end,
        losses = losses + 1, xp = xp + 8, last_attacked_at = now()
    where id = d.id;
    update public.creatures
    set hp = v_a_hp, ko_until = null, wins = wins + 1, xp = xp + 20, last_attack_at = now()
    where id = a.id;
  else
    v_loser_hp := greatest(0, v_a_hp - v_damage);
    v_ko := v_loser_hp = 0;
    update public.creatures
    set hp = v_loser_hp, ko_until = case when v_ko then now() + interval '10 minutes' end,
        losses = losses + 1, xp = xp + 8, last_attack_at = now()
    where id = a.id;
    update public.creatures
    set hp = v_d_hp, ko_until = null, wins = wins + 1, xp = xp + 20, last_attacked_at = now()
    where id = d.id;
  end if;

  insert into public.battles (attacker_id, defender_id, attacker_user_id, winner_id, move, damage, knocked_out)
  values (
    a.id, d.id, v_uid,
    case when v_attacker_wins then a.id else d.id end,
    v_moves[1 + floor(random() * array_length(v_moves, 1))::integer],
    v_damage, v_ko
  )
  returning * into v_battle;

  if v_recent < 10 then
    perform public.grant_xp(v_uid, 15);
  end if;
  perform public.unlock_achievement(v_uid, 'first_duel');
  if (select coalesce(sum(wins), 0) from public.creatures where creator_id = v_uid) >= 3 then
    perform public.unlock_achievement(v_uid, 'pupusa_approved');
  end if;

  return v_battle;
end;
$$;

-- ---------------------------------------------------------------------------
-- Client-callable progression RPCs (identity always from auth.uid())
-- ---------------------------------------------------------------------------

-- Opening someone else's creature for the first time: +5 XP, once per creature.
create or replace function public.discover_creature(p_creature_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;
  insert into public.discoveries (user_id, creature_id)
  select v_uid, id from public.creatures where id = p_creature_id and creator_id <> v_uid
  on conflict do nothing;
  if not found then
    return false;
  end if;
  perform public.grant_xp(v_uid, 5);
  if (select count(*) from public.discoveries where user_id = v_uid) >= 5 then
    perform public.unlock_achievement(v_uid, 'animal_friend');
  end if;
  return true;
end;
$$;

-- Exploring a zone for the first time unlocks its achievement (one-time, low stakes).
create or replace function public.visit_zone(p_zone text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := case p_zone when 'bay' then 'coastal_explorer' when 'forest' then 'into_the_wild' end;
begin
  if v_uid is null or v_code is null then
    return false;
  end if;
  return public.unlock_achievement(v_uid, v_code);
end;
$$;

-- Finding soulmates only counts when real embeddings exist for the creature.
create or replace function public.mark_soulmate(p_creature_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return false;
  end if;
  if not exists (select 1 from public.creature_embeddings where creature_id = p_creature_id)
     or not exists (select 1 from public.creature_embeddings where creature_id <> p_creature_id) then
    return false;
  end if;
  return public.unlock_achievement(v_uid, 'soulmate_found');
end;
$$;

revoke execute on function public.discover_creature(uuid) from public, anon;
revoke execute on function public.visit_zone(text) from public, anon;
revoke execute on function public.mark_soulmate(uuid) from public, anon;
grant execute on function public.discover_creature(uuid) to authenticated;
grant execute on function public.visit_zone(text) to authenticated;
grant execute on function public.mark_soulmate(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Backfill progression for what already happened (new columns only)
-- ---------------------------------------------------------------------------
insert into public.achievements (user_id, code)
select distinct creator_id, 'first_creature' from public.creatures
on conflict do nothing;
insert into public.achievements (user_id, code)
select creator_id, 'chaos_creator' from public.creatures group by creator_id having count(*) >= 3
on conflict do nothing;
insert into public.achievements (user_id, code)
select distinct attacker_user_id, 'first_duel' from public.battles
on conflict do nothing;

update public.profiles p
set xp = 25 * (select count(*) from public.creatures c where c.creator_id = p.id)
       + 15 * least(10, (select count(*) from public.battles b where b.attacker_user_id = p.id))
       + coalesce((
           select sum(case a.code when 'first_creature' then 10 when 'chaos_creator' then 30 when 'first_duel' then 15 else 0 end)
           from public.achievements a where a.user_id = p.id
         ), 0);

update public.creatures set xp = wins * 20 + losses * 8;

-- Realtime: own level-ups and achievement celebrations.
alter publication supabase_realtime add table public.profiles, public.achievements;
