begin;
set local search_path = public, extensions;

-- Keep foreign keys and booking history while releasing the time slot.
alter table public.reservations
  add column cancelled_at timestamptz,
  drop constraint reservations_device_id_tstzrange_excl,
  add constraint reservations_no_overlap exclude using gist
    (device_id with =, tstzrange(starts,ends,'[)') with &&) where (cancelled_at is null);

create or replace function private.inventory() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r text;
  me public.profiles%rowtype;
begin
  select * into me from public.profiles where id=u and not blocked;
  if not found then raise exception 'Dein Konto ist gesperrt oder fehlt.'; end if;
  -- Test users receive only their own identity. The browser supplies sample data.
  if me.is_test then return jsonb_build_object('me',to_jsonb(me)); end if;
  r := me.role;
  return jsonb_build_object(
    'me',to_jsonb(me),
    'profiles',coalesce((select jsonb_agg(p order by name) from public.profiles p where r='admin' or id=u),'[]'),
    'devices',coalesce((select jsonb_agg(d order by id) from public.devices d),'[]'),
    'loans',coalesce((select jsonb_agg(case when r='admin' or user_id=u then to_jsonb(l)
      else jsonb_build_object('device_id',device_id,'user_id','','returned',null) end order by started desc)
      from public.loans l where returned is null or (r='admin' and checked is null)),'[]'),
    'reservations',coalesce((select jsonb_agg(case when r='admin' or user_id=u then to_jsonb(s)
      else to_jsonb(s)-'user_id'||jsonb_build_object('user_id','') end order by starts)
      from public.reservations s where cancelled_at is null and ends>now()),'[]')
  );
end $$;

-- Lock the device before checking availability. The same lock serializes returns and reservations.
create or replace function private.book(request jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r text;
  d public.devices%rowtype;
  action text := request->>'type';
  t timestamptz;
  s timestamptz;
  e timestamptz;
begin
  select role into r from public.profiles where id=u and not blocked and not is_test for share;
  if not found then raise exception 'Konto gesperrt oder nicht angemeldet.'; end if;
  select * into d from public.devices where id=request->>'device' for update;
  if not found then raise exception 'Gerät nicht gefunden.'; end if;
  t := clock_timestamp();
  if action='return' then
    update public.loans set returned=t where user_id=u and device_id=d.id and returned is null;
    if not found then raise exception 'Keine eigene Ausleihe gefunden.'; end if;
    return;
  end if;
  if action='cancelReservation' then
    update public.reservations set cancelled_at=t
      where id=(request->>'id')::uuid and device_id=d.id and cancelled_at is null and ends>t
        and (r='admin' or (r='office' and user_id=u))
      returning starts into s;
    if not found then raise exception 'Diese Reservation kann nicht storniert werden.'; end if;
    -- Leave unrelated deadlines (including overdue loans) untouched.
    update public.loans set due=(
      select min(starts) from public.reservations
      where device_id=d.id and cancelled_at is null and starts>t
    ) where device_id=d.id and returned is null and due=s;
    return;
  end if;
  if not d.active then raise exception 'Gerät ist ausser Betrieb.'; end if;
  if action='borrow' then
    if exists(select from public.loans where device_id=d.id and returned is null) or
       exists(select from public.reservations where cancelled_at is null and device_id=d.id and starts<=t and ends>t and user_id<>u)
    then raise exception 'Das Gerät ist bereits ausgeliehen oder reserviert.'; end if;
    select min(starts) into s from public.reservations where cancelled_at is null and device_id=d.id and starts>t;
    insert into public.loans(device_id,user_id,started,due) values(d.id,u,t,s);
  elsif action='reserve' then
    if r not in ('office','admin') then raise exception 'Reservation nicht erlaubt.'; end if;
    s := (request->>'starts')::timestamptz;
    e := (request->>'ends')::timestamptz;
    if s is null or e is null or s<t or e<=s or not isfinite(e) then
      raise exception 'Wähle einen zukünftigen Zeitraum mit gültiger Endzeit.';
    end if;
    insert into public.reservations(device_id,user_id,starts,ends) values(d.id,u,s,e);
    update public.loans set due=s where device_id=d.id and returned is null and (due is null or due>s);
  else raise exception 'Unbekannte Aktion.';
  end if;
exception
  when exclusion_violation then raise exception 'Dieser Zeitraum ist bereits reserviert.';
  when unique_violation then raise exception 'Dieses Gerät ist bereits ausgeliehen.';
end $$;
commit;
