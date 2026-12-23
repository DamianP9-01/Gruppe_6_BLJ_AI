begin;

alter table public.memberships add column invitation_expires timestamptz;
-- Existing invitations have no reliable creation time. Require a fresh invitation.
update public.memberships set invitation_expires=now() where state='pending';
alter table public.memberships add constraint membership_invitation_expiry
  check ((state='pending') = (invitation_expires is not null));

create or replace function private.inventory(selected uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
    'role',case when me.is_developer then 'admin' else m.role end)
    || case when me.is_developer then private.organisation_totals(o.id) else '{}'::jsonb end order by o.name),'[]')
    into choices from public.organisations o left join public.memberships m on m.org=o.id and m.user_id=u
    where me.is_developer or m.state='active';
  select (c->>'id')::uuid,c->>'role' into tenant,r from jsonb_array_elements(choices) c
    order by ((c->>'id')::uuid=selected) desc nulls last,c->>'name' limit 1;
  return jsonb_build_object(
    'me',to_jsonb(me)||jsonb_build_object('org',tenant,'role',coalesce(r,'student')),
    'organisations',choices,
    'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'role',m.role,'expires',m.invitation_expires))
      from public.memberships m join public.organisations o on o.id=m.org
      where m.user_id=u and m.state='pending' and m.invitation_expires>now()),'[]'),
    'sentInvitations',coalesce((select jsonb_agg(jsonb_build_object(
        'id',p.id,'name',p.name,'email',p.email,'role',m.role,'expires',m.invitation_expires)
        order by m.invitation_expires,p.name)
      from public.memberships m join public.profiles p on p.id=m.user_id
      where r='admin' and m.org=tenant and m.state='pending' and (me.is_developer or m.role<>'admin')),'[]'),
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


-- Preserve the existing service_role-only entry point and its grants.
create or replace function private.manage(actor uuid, request jsonb) returns void language plpgsql security definer set search_path='' as $$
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
      update public.memberships set state='active',invitation_expires=null
        where user_id=actor and org=tenant and state='pending'
          and invitation_expires>clock_timestamp() and invitation_expires=(request->>'expires')::timestamptz;
    else
      delete from public.memberships where user_id=actor and org=tenant and state='pending'
        and invitation_expires>clock_timestamp() and invitation_expires=(request->>'expires')::timestamptz;
    end if;
    if not found then raise exception 'Einladung nicht mehr verfügbar.'; end if;
    return;
  end if;
  if private.active_role(actor,tenant)<>'admin' then raise exception 'Admin-Rechte erforderlich.'; end if;
  if action='createOrganisation' and dev then
    insert into public.organisations(name) values(trim(request->>'name'));
  elsif action in ('invite','checkInvite') then
    if desired='admin' and not dev then raise exception 'Nur Developer dürfen Admins zuweisen.'; end if;
    select id into person from public.profiles where id=(request->>'id')::uuid
      and not blocked and not is_developer and not is_test and id<>actor for share;
    if not found then raise exception 'Einladung nicht möglich.'; end if;
    if action='checkInvite' then
      if exists(select 1 from public.memberships where org=tenant and user_id=person) then
        raise exception 'Mitgliedschaft oder Einladung bereits vorhanden.';
      end if;
      return;
    end if;
    insert into public.memberships(org,user_id,role,state,invitation_expires)
      values(tenant,person,desired,'pending',clock_timestamp()+interval '1 hour');
  elsif action in ('withdrawInvitation','dismissInvitation','checkResend','resendInvitation') then
    person := (request->>'id')::uuid;
    perform 1 from public.memberships m
      where m.org=tenant and m.user_id=person and m.state='pending' and (dev or m.role<>'admin')
        and m.invitation_expires=(request->>'expires')::timestamptz
        and (action='withdrawInvitation' or m.invitation_expires<=clock_timestamp())
      for update;
    if not found then raise exception 'Einladung nicht mehr verfügbar. Bitte aktualisieren.'; end if;
    if action in ('withdrawInvitation','dismissInvitation') then
      delete from public.memberships where org=tenant and user_id=person;
    else
      perform 1 from public.profiles where id=person and not blocked and not is_test and not is_developer for share;
      if not found then raise exception 'Einladung nicht möglich.'; end if;
      if action='resendInvitation' then
        update public.memberships set invitation_expires=clock_timestamp()+interval '1 hour'
          where org=tenant and user_id=person;
      end if;
    end if;
  elsif action='block' and dev and suspended is not null then
    person := (request->>'id')::uuid;
    update public.profiles set blocked=suspended where id=person and id<>actor;
    if not found then raise exception 'Konto nicht verfügbar.'; end if;
    if suspended then perform private.release_slots(person,null); end if;
  elsif action='changeRole' then
    person := (request->>'id')::uuid;
    if person=actor then raise exception 'Die eigene Rolle ist geschützt.'; end if;
    if desired is null or desired not in ('student','office','admin') then
      raise exception 'Ungültige Rolle.';
    end if;
    if desired='admin' and not dev then raise exception 'Nur Developer dürfen Admins zuweisen.'; end if;
    perform 1 from public.profiles where id=person and not is_developer and not is_test for share;
    if not found then raise exception 'Dieses Konto ist geschützt.'; end if;
    -- Check the current role in the same update. A stale selection must never
    -- override a concurrent promotion, even when the caller is a developer.
    update public.memberships set role=desired
      where org=tenant and user_id=person and state<>'pending'
        and (dev or role<>'admin') and role=request->>'previous';
    if not found then raise exception 'Mitgliedschaft geschützt, nicht gefunden oder Rolle inzwischen geändert.'; end if;
  elsif action in ('suspend','removeMember') then
    person := (request->>'id')::uuid;
    if person=actor then raise exception 'Eigene Mitgliedschaft geschützt.'; end if;
    perform 1 from public.memberships where org=tenant and user_id=person
      and state<>'pending' and (dev or role<>'admin') for update;
    if not found then raise exception 'Mitgliedschaft geschützt oder nicht gefunden.'; end if;
    if action='removeMember' then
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
commit;
