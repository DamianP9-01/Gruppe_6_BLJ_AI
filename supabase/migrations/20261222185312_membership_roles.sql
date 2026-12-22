begin;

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
