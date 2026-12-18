begin;
set local search_path = public, extensions;

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 90)
);
create table public.memberships (
  org uuid references public.organisations,
  user_id uuid references public.profiles,
  role text not null check (role in ('student','office','admin')),
  state text not null check (state in ('pending','active','blocked')),
  primary key (org,user_id)
);
create index memberships_by_user on public.memberships(user_id);
alter table public.organisations enable row level security;
alter table public.memberships enable row level security;
-- The snapshot is the only read API. Retire every global role policy.
drop policy profile_read on public.profiles;
drop policy loan_read on public.loans;
drop policy reservation_read on public.reservations;
drop policy device_read on public.devices;
drop function private.my_role();
revoke all on public.organisations,public.memberships,public.devices,public.profiles,
  public.loans,public.reservations from public,anon,authenticated;
grant select on public.organisations,public.memberships to service_role;

insert into public.organisations(name) values ('Basislehrjahr Mediamatik');
insert into public.memberships(org,user_id,role,state)
  select o.id,p.id,p.role,'active' from public.profiles p cross join public.organisations o
  where not p.is_developer and not p.is_test;
-- Only test accounts and developers retain global role semantics.
update public.profiles set role='student' where not is_developer and not is_test;
alter table public.devices add column org uuid references public.organisations;
alter table public.loans add column org uuid, add column returned_by uuid references public.profiles;
alter table public.reservations add column org uuid;
update public.devices set org=(select id from public.organisations);
update public.loans set org=(select id from public.organisations);
update public.reservations set org=(select id from public.organisations);
alter table public.loans drop constraint loans_device_id_fkey, alter column org set not null;
alter table public.reservations drop constraint reservations_device_id_fkey,
  drop constraint reservations_no_overlap, alter column org set not null;
alter table public.devices drop constraint devices_pkey, add primary key(org,id);
alter table public.loans add foreign key(org,device_id) references public.devices(org,id);
alter table public.reservations add foreign key(org,device_id) references public.devices(org,id),
  add constraint reservations_no_overlap exclude using gist
    (org with =,device_id with =,tstzrange(starts,ends,'[)') with &&) where (cancelled_at is null);
drop index public.one_active_loan;
create unique index one_active_loan on public.loans(org,device_id) where returned is null;
drop index public.reservations_by_device;
create index reservations_by_device on public.reservations(org,device_id,starts);

drop function public.inventory();
drop function private.inventory();
create function private.inventory(selected uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  me public.profiles%rowtype;
  choices jsonb;
  tenant uuid;
  r text;
begin
  select * into me from public.profiles where id=u and not blocked;
  if not found then raise exception 'Dein Konto ist gesperrt oder fehlt.'; end if;
  if me.is_test then return jsonb_build_object('me',to_jsonb(me)); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,
    'role',case when me.is_developer then 'admin' else m.role end) order by o.name),'[]')
    into choices from public.organisations o left join public.memberships m on m.org=o.id and m.user_id=u
    where me.is_developer or m.state='active';
  select (c->>'id')::uuid,c->>'role' into tenant,r from jsonb_array_elements(choices) c
    order by ((c->>'id')::uuid=selected) desc nulls last,c->>'name' limit 1;
  return jsonb_build_object(
    'me',to_jsonb(me)||jsonb_build_object('org',tenant,'role',coalesce(r,'student')),
    'organisations',choices,
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role))
      from public.memberships m join public.organisations o on o.id=m.org
      where m.user_id=u and m.state='pending'),'[]'),
    'profiles',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object(
      'role',coalesce(m.role,p.role),'member',m.state in ('active','blocked'),
      'suspended',m.state='blocked') order by p.name)
      from public.profiles p left join public.memberships m on m.user_id=p.id and m.org=tenant
      where me.is_developer or p.id=u or (r='admin' and m.state in ('active','blocked'))),'[]'),
    'devices',coalesce((select jsonb_agg(d order by id) from public.devices d where org=tenant),'[]'),
    'loans',coalesce((select jsonb_agg(case when r='admin' then to_jsonb(l)||jsonb_build_object('borrower',p.name)
      when l.user_id=u then to_jsonb(l)
      else jsonb_build_object('device_id',device_id,'user_id','','returned',null) end order by started desc)
      from public.loans l join public.profiles p on p.id=l.user_id
      where l.org=tenant and (returned is null or (r='admin' and checked is null))),'[]'),
    'reservations',coalesce((select jsonb_agg(case when r='admin' or user_id=u then to_jsonb(s)
      else to_jsonb(s)-'user_id'||jsonb_build_object('user_id','') end order by starts)
      from public.reservations s where org=tenant and cancelled_at is null and ends>now()),'[]')
  );
end $$;
create function public.inventory(selected uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$
  select private.inventory(selected)
$$;
revoke all on function private.inventory(uuid),public.inventory(uuid) from public,anon;
grant execute on function private.inventory(uuid),public.inventory(uuid) to authenticated;

-- Lock the caller and membership until the transaction finishes.
create function private.active_role(actor uuid,tenant uuid) returns text language plpgsql set search_path='' as $$
declare dev boolean; r text;
begin
  select is_developer into dev from public.profiles where id=actor and not blocked and not is_test for share;
  if not found then raise exception 'Konto gesperrt oder nicht angemeldet.'; end if;
  if dev then return 'admin'; end if;
  select role into r from public.memberships where org=tenant and user_id=actor and state='active' for share;
  if not found then raise exception 'Kein Zugriff auf diese Organisation.'; end if;
  return r;
end $$;
revoke all on function private.active_role(uuid,uuid) from public,anon,authenticated;

-- Lock the device before checking availability. The same lock serializes returns and reservations.
create or replace function private.book(request jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  r text;
  tenant uuid := (request->>'org')::uuid;
  d public.devices%rowtype;
  action text := request->>'type';
  t timestamptz;
  s timestamptz;
  e timestamptz;
begin
  r := private.active_role(u,tenant);
  select * into d from public.devices where org=tenant and id=request->>'device' for update;
  if not found then raise exception 'Gerät nicht gefunden.'; end if;
  t := clock_timestamp();
  if action='adminReturn' and r='admin' then
    update public.loans set returned=t,returned_by=u
      where org=tenant and device_id=d.id and id=(request->>'id')::uuid and returned is null;
    if not found then raise exception 'Keine offene Ausleihe.'; end if;
    return;
  end if;
  if action='return' then
    update public.loans set returned=t where user_id=u and org=tenant and device_id=d.id and returned is null;
    if not found then raise exception 'Keine eigene Ausleihe gefunden.'; end if;
    return;
  end if;
  if action='cancelReservation' then
    update public.reservations set cancelled_at=t
      where id=(request->>'id')::uuid and org=tenant and device_id=d.id and cancelled_at is null and ends>t
        and (r='admin' or (r='office' and user_id=u))
      returning starts into s;
    if not found then raise exception 'Diese Reservation kann nicht storniert werden.'; end if;
    -- Leave unrelated deadlines (including overdue loans) untouched.
    update public.loans set due=(
      select min(starts) from public.reservations
      where org=tenant and device_id=d.id and cancelled_at is null and starts>t
    ) where org=tenant and device_id=d.id and returned is null and due=s;
    return;
  end if;
  if not d.active then raise exception 'Gerät ist ausser Betrieb.'; end if;
  if action='borrow' then
    if exists(select from public.loans where org=tenant and device_id=d.id and returned is null) or
       exists(select from public.reservations where cancelled_at is null and org=tenant and device_id=d.id and starts<=t and ends>t and user_id<>u)
    then raise exception 'Das Gerät ist bereits ausgeliehen oder reserviert.'; end if;
    select min(starts) into s from public.reservations where cancelled_at is null and org=tenant and device_id=d.id and starts>t;
    insert into public.loans(org,device_id,user_id,started,due) values(tenant,d.id,u,t,s);
  elsif action='reserve' then
    if r not in ('office','admin') then raise exception 'Reservation nicht erlaubt.'; end if;
    s := (request->>'starts')::timestamptz;
    e := (request->>'ends')::timestamptz;
    if s is null or e is null or s<t or e<=s or not isfinite(e) then
      raise exception 'Wähle einen zukünftigen Zeitraum mit gültiger Endzeit.';
    end if;
    insert into public.reservations(org,device_id,user_id,starts,ends) values(tenant,d.id,u,s,e);
    update public.loans set due=s where org=tenant and device_id=d.id and returned is null and (due is null or due>s);
  else raise exception 'Unbekannte Aktion.';
  end if;
exception
  when exclusion_violation then raise exception 'Dieser Zeitraum ist bereits reserviert.';
  when unique_violation then raise exception 'Dieses Gerät ist bereits ausgeliehen.';
end $$;

-- Release slots and recalculate only deadlines based on a cancelled slot.
create function private.release_slots(person uuid,tenant uuid) returns void language plpgsql set search_path='' as $$
declare slot record; t timestamptz;
begin
  perform 1 from public.devices d where (tenant is null or d.org=tenant)
    and exists(select from public.reservations s where s.user_id=person and s.org=d.org
      and s.device_id=d.id and s.cancelled_at is null and s.ends>now())
    order by d.org,d.id for update;
  t := clock_timestamp();
  for slot in update public.reservations set cancelled_at=t where user_id=person
    and (tenant is null or org=tenant) and ends>t and cancelled_at is null returning *
  loop
    update public.loans set due=(select min(starts) from public.reservations
      where org=slot.org and device_id=slot.device_id and cancelled_at is null and starts>t)
      where org=slot.org and device_id=slot.device_id and returned is null and due=slot.starts;
  end loop;
end $$;
revoke all on function private.release_slots(uuid,uuid) from public,anon,authenticated;

-- Only the Edge Function can supply actor, after verifying the bearer token.
create function private.manage(actor uuid, request jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
  tenant uuid := (request->>'org')::uuid;
  action text := request->>'type';
  dev boolean;
  person uuid;
  desired text := request->>'role';
  item jsonb := request->'item';
  suspended boolean := (request->>'blocked')::boolean;
begin
  select is_developer into dev from public.profiles where id=actor and not blocked and not is_test for share;
  if not found then raise exception 'Zugriff verweigert.'; end if;
  if action='respond' then
    if request->>'accept'='true' then
      update public.memberships set state='active' where user_id=actor and org=tenant and state='pending';
    else
      delete from public.memberships where user_id=actor and org=tenant and state='pending';
    end if;
    if not found then raise exception 'Einladung nicht mehr verfügbar.'; end if;
    return;
  end if;
  if private.active_role(actor,tenant)<>'admin' then raise exception 'Admin-Rechte erforderlich.'; end if;
  if action='createOrganisation' and dev then
    insert into public.organisations(name) values(trim(request->>'name'));
  elsif action='invite' then
    if desired='admin' and not dev then raise exception 'Nur Developer dürfen Admins zuweisen.'; end if;
    select id into person from public.profiles where id=(request->>'id')::uuid
      and not blocked and not is_developer and not is_test and id<>actor for share;
    if not found then raise exception 'Einladung nicht möglich.'; end if;
    insert into public.memberships(org,user_id,role,state) values(tenant,person,desired,'pending');
  elsif action='block' and dev and suspended is not null then
    person := (request->>'id')::uuid;
    update public.profiles set blocked=suspended where id=person and id<>actor;
    if not found then raise exception 'Konto nicht verfügbar.'; end if;
    if suspended then perform private.release_slots(person,null); end if;
  elsif action in ('suspend','removeMember','promote') then
    person := (request->>'id')::uuid;
    if person=actor then raise exception 'Eigene Mitgliedschaft geschützt.'; end if;
    perform 1 from public.memberships where org=tenant and user_id=person
      and state<>'pending' and (dev or role<>'admin') for update;
    if not found then raise exception 'Mitgliedschaft geschützt oder nicht gefunden.'; end if;
    if action='promote' and dev then
      update public.memberships set role='admin' where org=tenant and user_id=person;
    elsif action='removeMember' then
      delete from public.memberships where org=tenant and user_id=person;
    elsif action='suspend' and suspended is not null then
      update public.memberships set state=case when suspended then 'blocked' else 'active' end
        where org=tenant and user_id=person;
    else raise exception 'Ungültige Aktion.';
    end if;
    if action='removeMember' or (action='suspend' and suspended) then
      perform private.release_slots(person,tenant);
    end if;
  elsif action='check' then
    update public.loans set checked=clock_timestamp(),checked_by=actor where org=tenant
      and id=(request->>'id')::uuid and returned is not null and checked is null;
    if not found then raise exception 'Keine offene Kontrolle.'; end if;
  elsif action='deleteDevice' then
    delete from public.devices where org=tenant and id=request->>'id' and name=request->>'name';
    if not found then raise exception 'Gerät wurde geändert oder bereits gelöscht.'; end if;
  elsif action='save' then
    if request->>'create'='true' then
      insert into public.devices(org,id,name,description,image,active,kind)
        values(tenant,item->>'id',item->>'name',item->>'description',item->>'image',(item->>'active')::boolean,item->>'kind');
    else
      update public.devices set name=item->>'name',description=item->>'description',
        image=item->>'image',active=(item->>'active')::boolean,kind=item->>'kind'
        where org=tenant and id=item->>'id';
      if not found then raise exception 'Gerät nicht gefunden.'; end if;
    end if;
  else raise exception 'Aktion nicht erlaubt.';
  end if;
exception
  when unique_violation then raise exception 'Organisation, Mitgliedschaft, Einladung oder Geräte-ID bereits vorhanden.';
  when foreign_key_violation then raise exception 'Zuordnung nicht möglich. Geräte mit Buchungen nur deaktivieren.';
end $$;
create function public.manage(actor uuid,request jsonb) returns void language sql security invoker set search_path='' as $$
  select private.manage(actor,request)
$$;
revoke all on function private.manage(uuid,jsonb),public.manage(uuid,jsonb) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.manage(uuid,jsonb),public.manage(uuid,jsonb) to service_role;

-- Keep the profile FK restrictive. Clear only memberships on authorised Auth deletion.
create function private.cleanup_memberships() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from public.memberships where user_id=old.id;
  return old;
end $$;
revoke all on function private.cleanup_memberships() from public,anon,authenticated;
create trigger cleanup_memberships before delete on public.profiles for each row execute function private.cleanup_memberships();
commit;
