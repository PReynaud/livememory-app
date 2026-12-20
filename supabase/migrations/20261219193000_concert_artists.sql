-- Multi-artist Concerts v1 (AD-MA-1): ordered concert_artists junction,
-- denormalized dense display cache on concerts.artist, and artist_identity_key
-- for timed uniqueness. Backfill does not parse & / and / +.

create table public.concert_artists (
  concert_id uuid not null references public.concerts (id) on delete cascade,
  position integer not null,
  name text not null,
  constraint concert_artists_position_positive check (position >= 1),
  constraint concert_artists_name_not_blank check (char_length(btrim(name)) > 0),
  primary key (concert_id, position)
);

create unique index concert_artists_concert_name_ci_idx
  on public.concert_artists (concert_id, lower(btrim(name)));

alter table public.concert_artists enable row level security;

grant select, insert, update, delete on table public.concert_artists to authenticated;

create policy "Authenticated users can select concert artists on visible concerts"
  on public.concert_artists
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.concerts
      where concerts.id = concert_artists.concert_id
    )
  );

create policy "Authenticated users can insert concert artists on owned concerts"
  on public.concert_artists
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.concerts
      where concerts.id = concert_artists.concert_id
        and concerts.owner_id = (select auth.uid())
    )
  );

create policy "Authenticated users can update concert artists on owned concerts"
  on public.concert_artists
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.concerts
      where concerts.id = concert_artists.concert_id
        and concerts.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.concerts
      where concerts.id = concert_artists.concert_id
        and concerts.owner_id = (select auth.uid())
    )
  );

create policy "Authenticated users can delete concert artists on owned concerts"
  on public.concert_artists
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.concerts
      where concerts.id = concert_artists.concert_id
        and concerts.owner_id = (select auth.uid())
    )
  );

-- Identity key column + unique index rebuild. Drop the old concerts catalog
-- trigger before updating rows so pending trigger events do not block
-- ALTER … SET NOT NULL (SQLSTATE 55006 on hosted / existing-row checks).
drop trigger if exists concerts_catalog_remember_names on public.concerts;

alter table public.concerts
  add column artist_identity_key text;

grant select (artist_identity_key) on table public.concerts to authenticated;

drop index if exists public.concerts_owner_artist_date_time_stage_idx;

create unique index concerts_owner_artist_identity_date_time_stage_idx
  on public.concerts (
    owner_id,
    artist_identity_key,
    date,
    "time",
    (lower(coalesce(stage_name, '')))
  )
  where "time" is not null
    and artist_identity_key is not null;

-- Singleton backfill: one junction row per existing Concert; never split names.
insert into public.concert_artists (concert_id, position, name)
select id, 1, btrim(artist)
from public.concerts
where char_length(btrim(artist)) > 0
on conflict do nothing;

update public.concerts
set artist_identity_key = lower(btrim(artist))
where artist_identity_key is null
  and char_length(btrim(artist)) > 0;

set constraints all immediate;

alter table public.concerts
  alter column artist_identity_key set not null;

-- Keep singleton REST/e2e inserts working: derive identity key and ensure one junction row.
create or replace function public.concerts_ensure_artist_identity_key()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.artist_identity_key is null or char_length(btrim(new.artist_identity_key)) = 0 then
    new.artist_identity_key := lower(btrim(new.artist));
  end if;

  return new;
end;
$$;

create trigger concerts_ensure_artist_identity_key
  before insert or update of artist, artist_identity_key
  on public.concerts
  for each row
  execute function public.concerts_ensure_artist_identity_key();

revoke execute on function public.concerts_ensure_artist_identity_key() from public, anon, authenticated;

create or replace function public.concerts_ensure_singleton_artist_row()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Multi-name identity keys use U+001F between ordered lowercased names.
  -- Skip so the dense "A and B" cache is never catalogued as an artist name.
  if position(E'\x1f' in coalesce(new.artist_identity_key, '')) > 0 then
    return new;
  end if;

  if not exists (
    select 1
    from public.concert_artists
    where concert_id = new.id
  ) then
    insert into public.concert_artists (concert_id, position, name)
    values (new.id, 1, btrim(new.artist));
  end if;

  return new;
end;
$$;

create trigger concerts_ensure_singleton_artist_row
  after insert on public.concerts
  for each row
  execute function public.concerts_ensure_singleton_artist_row();

revoke execute on function public.concerts_ensure_singleton_artist_row() from public, anon, authenticated;

-- Catalog remembers each named artist from the junction (AD-MA-3).
create or replace function public.catalog_remember_artist_name()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.name_catalog (kind, name)
  values ('artist', btrim(new.name))
  on conflict do nothing;

  return new;
end;
$$;

create trigger concert_artists_catalog_remember_names
  after insert or update of name
  on public.concert_artists
  for each row
  execute function public.catalog_remember_artist_name();

revoke execute on function public.catalog_remember_artist_name() from public, anon, authenticated;
