-- Cities and venues become shared reference tables.
-- * A venue belongs to exactly one city. Names are unique per city once
--   trimmed, lower-cased, and with inner whitespace collapsed.
-- * events.city_id is the Event city. event_stages.venue_id is the night venue
--   or a festival stage; it must be a venue of the Event city.
-- * concerts.venue_id follows concerts.stage_id. The city of a concert is the
--   city of its Event (and of its venue when it has one).
-- * events.place, event_stages.name, concerts.place, and concerts.stage_name
--   stay as copies kept in sync by triggers so shared list, MCP, and existing
--   reads keep working. They are no longer the source of truth.
-- * A night (single_night) has at most one venue. New concerts on a night get
--   that venue; a night without a venue refuses new concerts.
-- * The per-concert City override is retired: every venue of an Event is in
--   the Event city, so a concert cannot sit in another city.
-- * concerts.created_at records when a concert was logged. Existing rows stay
--   null; later inserts default to now().
-- * name_catalog keeps artists only.
--
-- DDL comes first, then data, then SET CONSTRAINTS ALL IMMEDIATE, then the
-- NOT NULL changes and the new triggers. ALTER TABLE after DML would otherwise
-- hit pending deferred trigger events on hosted rows (SQLSTATE 55006).

create or replace function public.tidy_place_name(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(btrim(coalesce(value, '')), '\s+', ' ', 'g');
$$;

create or replace function public.place_name_key(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(public.tidy_place_name(value));
$$;

grant execute on function public.tidy_place_name(text) to authenticated;
grant execute on function public.place_name_key(text) to authenticated;

create table public.cities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text generated always as (public.place_name_key(name)) stored,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint cities_name_not_blank check (char_length(btrim(name)) > 0),
  constraint cities_name_key_key unique (name_key)
);

create index cities_name_key_pattern_idx
  on public.cities (name_key text_pattern_ops);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities (id) on delete restrict,
  name text not null,
  name_key text generated always as (public.place_name_key(name)) stored,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint venues_name_not_blank check (char_length(btrim(name)) > 0),
  constraint venues_city_name_key_key unique (city_id, name_key)
);

create index venues_name_key_pattern_idx
  on public.venues (name_key text_pattern_ops);

alter table public.cities enable row level security;
alter table public.venues enable row level security;

-- Edit, delete, and merge are not offered yet: only read and create.
revoke all on table public.cities from public, anon, authenticated;
revoke all on table public.venues from public, anon, authenticated;
grant select, insert on table public.cities to authenticated;
grant select, insert on table public.venues to authenticated;

create policy "Authenticated users can select cities"
  on public.cities
  for select
  to authenticated
  using (true);

create policy "Authenticated users can insert cities"
  on public.cities
  for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create policy "Authenticated users can select venues"
  on public.venues
  for select
  to authenticated
  using (true);

create policy "Authenticated users can insert venues"
  on public.venues
  for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create or replace function public.places_tidy_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.name := public.tidy_place_name(new.name);
  return new;
end;
$$;

revoke execute on function public.places_tidy_name() from public, anon, authenticated;

create trigger cities_tidy_name
  before insert on public.cities
  for each row
  execute function public.places_tidy_name();

create trigger venues_tidy_name
  before insert on public.venues
  for each row
  execute function public.places_tidy_name();

-- Typing a known venue into City is what mixed cities and venues before.
create or replace function public.cities_refuse_venue_name()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  venue_city text;
  venue_name text;
begin
  if exists (
    select 1
    from public.cities
    where name_key = public.place_name_key(new.name)
  ) then
    return new;
  end if;

  select city.name, venue.name
    into venue_city, venue_name
  from public.venues as venue
  join public.cities as city
    on city.id = venue.city_id
  where venue.name_key = public.place_name_key(new.name)
  order by city.name
  limit 1;

  if venue_city is not null then
    raise exception using
      errcode = 'P0001',
      message = format(
        '%s is a Venue in %s. Choose %s as the City and %s as the Venue.',
        venue_name,
        venue_city,
        venue_city,
        venue_name
      );
  end if;

  return new;
end;
$$;

revoke execute on function public.cities_refuse_venue_name() from public, anon, authenticated;

create trigger cities_refuse_venue_name
  before insert on public.cities
  for each row
  execute function public.cities_refuse_venue_name();

create or replace function public.ensure_city(p_name text)
returns public.cities
language plpgsql
security invoker
set search_path = ''
as $$
declare
  city public.cities%rowtype;
  key text := public.place_name_key(p_name);
begin
  if key = '' then
    raise exception using errcode = 'P0001', message = 'City is required.';
  end if;

  select * into city from public.cities where name_key = key;
  if found then
    return city;
  end if;

  insert into public.cities (name)
  values (p_name)
  on conflict (name_key) do nothing
  returning * into city;

  if city.id is null then
    select * into city from public.cities where name_key = key;
  end if;

  return city;
end;
$$;

revoke execute on function public.ensure_city(text) from public, anon;
revoke execute on function public.ensure_city(text) from public, anon;
grant execute on function public.ensure_city(text) to authenticated;

create or replace function public.ensure_venue(p_city_id uuid, p_name text)
returns public.venues
language plpgsql
security invoker
set search_path = ''
as $$
declare
  venue public.venues%rowtype;
  key text := public.place_name_key(p_name);
begin
  if p_city_id is null then
    raise exception using errcode = 'P0001', message = 'City is required.';
  end if;

  if key = '' then
    raise exception using errcode = 'P0001', message = 'Venue is required.';
  end if;

  select * into venue from public.venues where city_id = p_city_id and name_key = key;
  if found then
    return venue;
  end if;

  insert into public.venues (city_id, name)
  values (p_city_id, p_name)
  on conflict (city_id, name_key) do nothing
  returning * into venue;

  if venue.id is null then
    select * into venue from public.venues where city_id = p_city_id and name_key = key;
  end if;

  return venue;
end;
$$;

revoke execute on function public.ensure_venue(uuid, text) from public, anon;
revoke execute on function public.ensure_venue(uuid, text) from public, anon;
grant execute on function public.ensure_venue(uuid, text) to authenticated;

alter table public.events
  add column city_id uuid references public.cities (id) on delete restrict;

create index events_city_id_idx
  on public.events (city_id);

alter table public.event_stages
  add column venue_id uuid references public.venues (id) on delete restrict;

create index event_stages_venue_id_idx
  on public.event_stages (venue_id);

alter table public.concerts
  add column venue_id uuid references public.venues (id) on delete restrict;

alter table public.concerts
  add column created_at timestamptz;

alter table public.concerts
  alter column created_at set default now();

create index concerts_venue_id_idx
  on public.concerts (venue_id);

grant select (venue_id, created_at) on table public.concerts to authenticated;

-- Place values that were venue names typed into City before this split.
create temporary table misfiled_place (
  place text primary key,
  city text not null,
  venue text not null
) on commit drop;

insert into misfiled_place (place, city, venue)
values
  ('Bataclan', 'Paris', 'Bataclan'),
  ('Marché Gare', 'Lyon', 'Marché Gare'),
  ('Rock N'' Eat', 'Lyon', 'Rock N'' Eat'),
  ('Ô Totem Live, Rillieux-la-Pape', 'Rillieux-la-Pape', 'Ô Totem Live'),
  ('Zénith Paris - La Villette', 'Paris', 'Zénith Paris - La Villette');

create temporary table event_city_plan on commit drop as
select
  event.id as event_id,
  event.kind,
  public.tidy_place_name(coalesce(misfiled.city, event.place)) as city_name,
  misfiled.venue as misfiled_venue
from public.events as event
left join misfiled_place as misfiled
  on public.place_name_key(misfiled.place) = public.place_name_key(event.place);

insert into public.cities (name)
select distinct on (public.place_name_key(plan.city_name))
  plan.city_name
from event_city_plan as plan
where plan.city_name <> ''
order by public.place_name_key(plan.city_name), plan.city_name
on conflict (name_key) do nothing;

update public.events as event
set city_id = city.id
from event_city_plan as plan, public.cities as city
where plan.event_id = event.id
  and city.name_key = public.place_name_key(plan.city_name);

-- Cascades the city name onto inherited concerts.place.
update public.events as event
set place = city.name
from public.cities as city
where city.id = event.city_id
  and event.place is distinct from city.name;

insert into public.venues (city_id, name)
select distinct on (event.city_id, public.place_name_key(stage.name))
  event.city_id,
  public.tidy_place_name(stage.name)
from public.event_stages as stage
join public.events as event
  on event.id = stage.event_id
order by event.city_id, public.place_name_key(stage.name), stage.name
on conflict (city_id, name_key) do nothing;

update public.event_stages as stage
set venue_id = venue.id,
    name = venue.name
from public.events as event, public.venues as venue
where event.id = stage.event_id
  and venue.city_id = event.city_id
  and venue.name_key = public.place_name_key(stage.name);

-- Nights whose City held the venue get that venue as their only stage.
create temporary table misfiled_night on commit drop as
select
  plan.event_id,
  event.city_id,
  plan.misfiled_venue as venue,
  gen_random_uuid() as stage_id
from event_city_plan as plan
join public.events as event
  on event.id = plan.event_id
where plan.misfiled_venue is not null
  and plan.kind = 'single_night'
  and not exists (
    select 1
    from public.event_stages as stage
    where stage.event_id = plan.event_id
  );

insert into public.venues (city_id, name)
select distinct night.city_id, night.venue
from misfiled_night as night
on conflict (city_id, name_key) do nothing;

insert into public.event_stages (id, event_id, name, venue_id)
select night.stage_id, night.event_id, venue.name, venue.id
from misfiled_night as night
join public.venues as venue
  on venue.city_id = night.city_id
  and venue.name_key = public.place_name_key(night.venue);

update public.concerts as concert
set stage_id = night.stage_id
from misfiled_night as night
where concert.event_id = night.event_id
  and concert.stage_id is null;

update public.concerts as concert
set venue_id = stage.venue_id
from public.event_stages as stage
where stage.id = concert.stage_id
  and concert.venue_id is distinct from stage.venue_id;

delete from public.name_catalog
where kind <> 'artist';

set constraints all immediate;

do $$
begin
  if exists (select 1 from public.events where city_id is null) then
    raise exception 'Every Event needs a City before cities and venues split.';
  end if;

  if exists (select 1 from public.event_stages where venue_id is null) then
    raise exception 'Every Stage or Scene needs a Venue before cities and venues split.';
  end if;
end;
$$;

alter table public.events
  alter column city_id set not null;

alter table public.event_stages
  alter column venue_id set not null;

create unique index event_stages_event_id_venue_id_idx
  on public.event_stages (event_id, venue_id);

alter table public.events
  add constraint events_place_override_retired check (allow_place_override = false);

alter table public.name_catalog
  drop constraint name_catalog_kind_check;

alter table public.name_catalog
  add constraint name_catalog_kind_check check (kind = 'artist');

-- Events: city_id wins; a bare place (city name) resolves or creates the city.
create or replace function public.events_resolve_city()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  city public.cities%rowtype;
begin
  if new.city_id is not null
     and (tg_op = 'INSERT' or new.city_id is distinct from old.city_id) then
    select * into city from public.cities where id = new.city_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'City was not found.';
    end if;
  else
    city := public.ensure_city(new.place);
  end if;

  new.city_id := city.id;
  new.place := city.name;
  return new;
end;
$$;

revoke execute on function public.events_resolve_city() from public, anon, authenticated;

create trigger events_resolve_city
  before insert or update of place, city_id
  on public.events
  for each row
  execute function public.events_resolve_city();

-- Stages: venue_id wins when it changes; otherwise the name resolves or
-- creates the venue in the Event city. The stage name copies the venue name.
create or replace function public.event_stages_resolve_venue()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  event_city_id uuid;
  venue public.venues%rowtype;
begin
  select city_id
    into event_city_id
  from public.events
  where id = new.event_id;

  if event_city_id is null then
    raise exception using errcode = 'P0001', message = 'Event is required.';
  end if;

  if new.venue_id is not null
     and (tg_op = 'INSERT' or new.venue_id is distinct from old.venue_id) then
    select * into venue from public.venues where id = new.venue_id;
    if not found then
      raise exception using errcode = 'P0001', message = 'Venue was not found.';
    end if;

    if venue.city_id <> event_city_id then
      raise exception using errcode = 'P0001', message = 'Venue must be in the Event City.';
    end if;
  else
    venue := public.ensure_venue(event_city_id, new.name);
  end if;

  new.venue_id := venue.id;
  new.name := venue.name;
  return new;
end;
$$;

revoke execute on function public.event_stages_resolve_venue() from public, anon, authenticated;

create trigger event_stages_resolve_venue
  before insert or update
  on public.event_stages
  for each row
  execute function public.event_stages_resolve_venue();

-- A new Event city moves its stages to the venues of the same name there.
create or replace function public.events_move_stages_to_city()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.city_id is distinct from old.city_id then
    update public.event_stages as stage
    set venue_id = (public.ensure_venue(new.city_id, stage.name)).id
    where stage.event_id = new.id;
  end if;

  return new;
end;
$$;

revoke execute on function public.events_move_stages_to_city() from public, anon, authenticated;

-- Not "update of city_id": events_resolve_city sets it from place.
create trigger events_move_stages_to_city
  after update
  on public.events
  for each row
  execute function public.events_move_stages_to_city();

create or replace function public.enforce_night_single_venue()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.events
    where id = new.event_id
      and kind = 'single_night'
  ) and (
    select count(*)
    from public.event_stages
    where event_id = new.event_id
  ) > 1 then
    raise exception using errcode = 'P0001', message = 'A night has one Venue.';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_night_single_venue() from public, anon, authenticated;

create constraint trigger event_stages_night_single_venue
  after insert or update of event_id
  on public.event_stages
  deferrable initially deferred
  for each row
  execute function public.enforce_night_single_venue();

-- Concerts copy stage name and venue from their stage. A concert on a night
-- takes the night venue; a night without a venue refuses new concerts.
create or replace function public.concerts_set_stage_name()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  event_kind text;
begin
  select kind
    into event_kind
  from public.events
  where id = new.event_id;

  if event_kind = 'single_night' and new.stage_id is null then
    select id
      into new.stage_id
    from public.event_stages
    where event_id = new.event_id
    order by name
    limit 1;

    if new.stage_id is null and tg_op = 'INSERT' then
      raise exception using errcode = 'P0001', message = 'Venue is required.';
    end if;
  end if;

  if new.stage_id is null then
    new.stage_name := null;
    new.venue_id := null;
  else
    select name, venue_id
      into new.stage_name, new.venue_id
    from public.event_stages
    where id = new.stage_id;

    if new.stage_name is null then
      raise exception 'Stage or Scene must be on this Event.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists concerts_set_stage_name on public.concerts;

create trigger concerts_set_stage_name
  before insert or update of stage_id, venue_id, event_id
  on public.concerts
  for each row
  execute function public.concerts_set_stage_name();

revoke execute on function public.concerts_set_stage_name() from public, anon, authenticated;

create or replace function public.event_stages_sync_concert_stage_name()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (new.name is distinct from old.name or new.venue_id is distinct from old.venue_id) then
    update public.concerts
    set stage_name = new.name,
        venue_id = new.venue_id
    where stage_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists event_stages_sync_concert_stage_name on public.event_stages;

create trigger event_stages_sync_concert_stage_name
  after update of name, venue_id
  on public.event_stages
  for each row
  execute function public.event_stages_sync_concert_stage_name();

revoke execute on function public.event_stages_sync_concert_stage_name() from public, anon, authenticated;

drop trigger if exists events_catalog_remember_names on public.events;
drop trigger if exists event_stages_catalog_remember_names on public.event_stages;
drop trigger if exists concerts_catalog_remember_names on public.concerts;

create or replace function public.catalog_remember_names()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.name_catalog (kind, name)
  values ('artist', btrim(new.artist))
  on conflict do nothing;

  return new;
end;
$$;

create trigger concerts_catalog_remember_names
  after insert or update of artist
  on public.concerts
  for each row
  execute function public.catalog_remember_names();

revoke execute on function public.catalog_remember_names() from public, anon, authenticated;
revoke execute on function public.places_tidy_name() from public, anon, authenticated;
revoke execute on function public.cities_refuse_venue_name() from public, anon, authenticated;
revoke execute on function public.events_resolve_city() from public, anon, authenticated;
revoke execute on function public.event_stages_resolve_venue() from public, anon, authenticated;
revoke execute on function public.events_move_stages_to_city() from public, anon, authenticated;
revoke execute on function public.enforce_night_single_venue() from public, anon, authenticated;
