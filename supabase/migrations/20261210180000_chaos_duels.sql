-- Chaos Duels: playful creature duels with HP, temporary knockouts and healing pets.
-- The winner is decided here, in SQL, never by the AI: creature texts are
-- player-written and could otherwise inject instructions into the outcome.

alter table public.creatures
  add column hp integer not null default 100 check (hp between 0 and 100),
  add column ko_until timestamptz,
  add column wins integer not null default 0 check (wins >= 0),
  add column losses integer not null default 0 check (losses >= 0),
  add column last_attack_at timestamptz,
  add column last_attacked_at timestamptz;

create index creatures_wins_idx on public.creatures (wins desc);

alter table public.profiles add column last_pet_at timestamptz;

-- Clients may edit their public identity only, never cooldown columns.
revoke insert, update on public.profiles from authenticated;
grant insert (id, username, avatar), update (id, username, avatar) on public.profiles to authenticated;

create table public.battles (
  id uuid primary key default gen_random_uuid(),
  attacker_id uuid not null references public.creatures (id) on delete cascade,
  defender_id uuid not null references public.creatures (id) on delete cascade,
  attacker_user_id uuid not null references public.profiles (id) on delete cascade,
  winner_id uuid not null references public.creatures (id) on delete cascade,
  move text not null,
  damage integer not null check (damage between 0 and 100),
  knocked_out boolean not null default false,
  narration text check (char_length(narration) <= 300),
  created_at timestamptz not null default now()
);

create index battles_created_idx on public.battles (created_at desc);
create index battles_user_idx on public.battles (attacker_user_id, created_at desc);

alter table public.battles enable row level security;
create policy "Battles are public" on public.battles for select to anon, authenticated using (true);
grant select on public.battles to anon, authenticated;
revoke insert, update, delete on public.battles from anon, authenticated;
grant all on public.battles to service_role;

alter publication supabase_realtime add table public.battles;

-- A knocked-out creature is back to full HP once ko_until has passed.
-- That revival is applied lazily by the functions below (no cron needed).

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
  v_battle public.battles;
begin
  if v_uid is null then
    raise exception 'Enter the world to start a duel.';
  end if;
  if p_attacker_id = p_defender_id then
    raise exception 'A creature cannot duel itself. Yet.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('battle:' || v_uid::text, 0));
  -- Lock both creatures in a stable order so concurrent duels cannot deadlock.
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
  if (
    select count(*) from public.battles
    where attacker_user_id = v_uid and created_at > now() - interval '1 hour'
  ) >= 60 then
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
        losses = losses + 1, last_attacked_at = now()
    where id = d.id;
    update public.creatures
    set hp = v_a_hp, ko_until = null, wins = wins + 1, last_attack_at = now()
    where id = a.id;
  else
    v_loser_hp := greatest(0, v_a_hp - v_damage);
    v_ko := v_loser_hp = 0;
    update public.creatures
    set hp = v_loser_hp, ko_until = case when v_ko then now() + interval '10 minutes' end,
        losses = losses + 1, last_attack_at = now()
    where id = a.id;
    update public.creatures
    set hp = v_d_hp, ko_until = null, wins = wins + 1, last_attacked_at = now()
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

  return v_battle;
end;
$$;

-- Petting heals 6 HP; on a knocked-out creature it shortens the knockout by 45 seconds.
create or replace function public.pet_creature(p_creature_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_last timestamptz;
  c public.creatures;
  v_hp integer;
  v_ko timestamptz;
begin
  if v_uid is null then
    raise exception 'Enter the world to pet creatures.';
  end if;

  select last_pet_at into v_last from public.profiles where id = v_uid for update;
  if v_last > now() - interval '3 seconds' then
    raise exception 'Gentle! One pet every few seconds.';
  end if;
  update public.profiles set last_pet_at = now() where id = v_uid;

  select * into c from public.creatures where id = p_creature_id for update;
  if c.id is null then
    raise exception 'That creature wandered off.';
  end if;

  if c.ko_until > now() then
    v_ko := c.ko_until - interval '45 seconds';
    if v_ko <= now() then
      v_ko := null;
      v_hp := 100;
    else
      v_hp := 0;
    end if;
  else
    v_ko := null;
    v_hp := least(100, (case when c.ko_until is not null then 100 else c.hp end) + 6);
  end if;

  update public.creatures set hp = v_hp, ko_until = v_ko
  where id = c.id and (hp <> v_hp or ko_until is distinct from v_ko);

  return jsonb_build_object('hp', v_hp, 'ko_until', v_ko);
end;
$$;

revoke execute on function public.start_battle(uuid, uuid) from public, anon;
grant execute on function public.start_battle(uuid, uuid) to authenticated;
revoke execute on function public.pet_creature(uuid) from public, anon;
grant execute on function public.pet_creature(uuid) to authenticated;
