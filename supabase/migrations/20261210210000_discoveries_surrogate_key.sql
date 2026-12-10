-- A composite primary key (user_id, creature_id) made PostgREST treat discoveries
-- as a many-to-many junction between creatures and profiles, so embedding
-- creator:profiles(...) on creatures became ambiguous and failed. A surrogate key
-- with a unique pair keeps the same guarantee without the implicit relationship.
alter table public.discoveries drop constraint discoveries_pkey;
alter table public.discoveries add column id uuid not null default gen_random_uuid();
alter table public.discoveries add primary key (id);
alter table public.discoveries add constraint discoveries_user_creature_key unique (user_id, creature_id);
notify pgrst, 'reload schema';
