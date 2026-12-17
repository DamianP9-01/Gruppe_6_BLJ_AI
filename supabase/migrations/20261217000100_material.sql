begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table public.profiles (
  id uuid primary key references auth.users on delete restrict,
  name text not null check (length(trim(name)) between 1 and 90),
  email text unique not null,
  role text not null default 'student' check (role in ('student','office','admin')),
  blocked boolean not null default false
);
create table public.devices (
  id text primary key check (id ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'),
  name text not null check (length(trim(name)) between 1 and 90),
  description text not null default '' check (length(description)<=1500),
  kind text not null check (kind in ('camera','laptop','mic','tripod','other')),
  image text not null default '' check (image='' or image like 'https://%'),
  active boolean not null default true
);
create table public.loans (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices,
  user_id uuid not null references public.profiles,
  started timestamptz not null default now(),
  due timestamptz,
  returned timestamptz,
  checked timestamptz,
  checked_by uuid references public.profiles,
  check (checked is null or (returned is not null and checked_by is not null))
);
create unique index one_active_loan on public.loans(device_id) where returned is null;
create index loans_by_user on public.loans(user_id) where returned is null;
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.devices,
  user_id uuid not null references public.profiles,
  starts timestamptz not null,
  ends timestamptz not null,
  check (isfinite(starts) and isfinite(ends) and ends>starts),
  exclude using gist (device_id with =, tstzrange(starts,ends,'[)') with &&)
);
create index reservations_by_device on public.reservations(device_id,starts);

-- New Auth users never inherit privileges from editable metadata.
create function private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,email,name) values(new.id,lower(new.email),left(new.email,90));
  return new;
end $$;
create trigger create_profile after insert on auth.users for each row execute function private.new_user();
insert into public.profiles(id,email,name)
  select id,lower(email),left(email,90) from auth.users where email is not null;

alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.loans enable row level security;
alter table public.reservations enable row level security;
revoke all on public.profiles,public.devices,public.loans,public.reservations from public,anon,authenticated;
grant select on public.profiles,public.devices,public.loans,public.reservations to authenticated;
grant select,update on public.profiles,public.loans to service_role;
grant select,insert,update on public.devices to service_role;

create function private.my_role() returns text language sql stable security definer set search_path='' as $$
  select role from public.profiles where id=auth.uid() and not blocked
$$;
create policy profile_read on public.profiles for select to authenticated
  using ((select private.my_role())='admin' or (id=(select auth.uid()) and not blocked));
create policy device_read on public.devices for select to authenticated
  using ((select private.my_role()) is not null);
create policy loan_read on public.loans for select to authenticated
  using ((select private.my_role())='admin' or ((select private.my_role()) is not null and user_id=(select auth.uid())));
create policy reservation_read on public.reservations for select to authenticated
  using ((select private.my_role())='admin' or ((select private.my_role()) in ('office','student') and user_id=(select auth.uid())));

-- One snapshot. Other people's loans expose occupancy only.
create function private.inventory() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r text := private.my_role();
begin
  if r is null then raise exception 'Dein Konto ist gesperrt oder fehlt.'; end if;
  return jsonb_build_object(
    'me',(select to_jsonb(p) from public.profiles p where p.id=u),
    'profiles',coalesce((select jsonb_agg(p order by name) from public.profiles p where r='admin' or id=u),'[]'),
    'devices',coalesce((select jsonb_agg(d order by id) from public.devices d),'[]'),
    'loans',coalesce((select jsonb_agg(case when r='admin' or user_id=u then to_jsonb(l)
      else jsonb_build_object('device_id',device_id,'user_id','','returned',null) end order by started desc)
      from public.loans l where returned is null or (r='admin' and checked is null)),'[]'),
    'reservations',coalesce((select jsonb_agg(case when r='admin' or user_id=u then to_jsonb(s)
      else to_jsonb(s)-'user_id'||jsonb_build_object('user_id','') end order by starts)
      from public.reservations s where ends>now()),'[]')
  );
end $$;
create function public.inventory() returns jsonb language sql stable security invoker set search_path='' as $$
  select private.inventory()
$$;

-- Lock the device before checking availability. The same lock serializes returns and reservations.
create function private.book(request jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r text;
  d public.devices%rowtype;
  action text := request->>'type';
  t timestamptz;
  s timestamptz;
  e timestamptz;
begin
  select role into r from public.profiles where id=u and not blocked for share;
  if not found then raise exception 'Konto gesperrt oder nicht angemeldet.'; end if;
  select * into d from public.devices where id=request->>'device' for update;
  if not found then raise exception 'Gerät nicht gefunden.'; end if;
  t := clock_timestamp();
  if action='return' then
    update public.loans set returned=t where user_id=u and device_id=d.id and returned is null;
    if not found then raise exception 'Keine eigene Ausleihe gefunden.'; end if;
    return;
  end if;
  if not d.active then raise exception 'Gerät ist ausser Betrieb.'; end if;
  if action='borrow' then
    if exists(select from public.loans where device_id=d.id and returned is null) or
       exists(select from public.reservations where device_id=d.id and starts<=t and ends>t and user_id<>u)
    then raise exception 'Das Gerät ist bereits ausgeliehen oder reserviert.'; end if;
    select min(starts) into s from public.reservations where device_id=d.id and starts>t;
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
create function public.book(request jsonb) returns void language sql security invoker set search_path='' as $$
  select private.book(request)
$$;
revoke all on function private.new_user(),private.my_role(),private.inventory(),private.book(jsonb),
  public.inventory(),public.book(jsonb) from public,anon,authenticated;
grant execute on function private.my_role(),private.inventory(),private.book(jsonb),
  public.inventory(),public.book(jsonb) to authenticated;
commit;
