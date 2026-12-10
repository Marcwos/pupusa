-- Small thumbnails for the world view: full images are ~450 KB PNGs, too heavy
-- to load dozens of them on a phone. The full image stays for the creature card.
alter table public.creatures add column thumb_path text;
