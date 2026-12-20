-- Skip ensure-singleton when artist_identity_key is already a multi-name set
-- (AD-MA-3). Otherwise the dense "A and B" cache is inserted into
-- concert_artists and catalog_remember_artist_name pollutes name_catalog.

create or replace function public.concerts_ensure_singleton_artist_row()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- Multi-name identity keys use U+001F between ordered lowercased names.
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

revoke execute on function public.concerts_ensure_singleton_artist_row() from public, anon, authenticated;
