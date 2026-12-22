begin;

-- The partial index for open loans does not cover completed bookings.
create index loans_by_organisation on public.loans(org,device_id);

-- Only developers get cross-organisation totals and the full history flag.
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
    || case when me.is_developer then jsonb_build_object(
      'devices',(select count(*) from public.devices d where d.org=o.id),
      'members',(select count(*) from public.memberships x where x.org=o.id and x.state<>'pending'),
      'pending',(select count(*) from public.memberships x where x.org=o.id and x.state='pending'),
      'hasHistory',exists(select from public.loans l where l.org=o.id)
        or exists(select from public.reservations s where s.org=o.id)
    ) else '{}'::jsonb end order by o.name),'[]')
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

create function private.delete_organisation(actor uuid, request jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  tenant uuid := (request->>'org')::uuid;
  removed bigint;
begin
  perform 1 from public.profiles where id=actor and is_developer and not blocked and not is_test for share;
  if not found then raise exception 'Nur Developer dürfen Organisationen löschen.'; end if;

  -- Block new child rows until this transaction finishes. The device FKs also
  -- protect a booking that is committed between the history check and delete.
  perform 1 from public.organisations where id=tenant and name=request->>'name' for update;
  if not found then raise exception 'Name stimmt nicht oder Organisation wurde bereits gelöscht.'; end if;
  if exists(select from public.loans where org=tenant)
     or exists(select from public.reservations where org=tenant) then
    raise exception 'Organisationen mit Ausleihen oder Reservationen bleiben geschützt.';
  end if;

  delete from public.memberships where org=tenant;
  delete from public.devices where org=tenant;
  get diagnostics removed = row_count;
  if removed is distinct from (request->>'devices')::bigint then
    raise exception 'Der Gerätebestand hat sich geändert. Bitte prüfe die Organisation erneut.';
  end if;
  delete from public.organisations where id=tenant;
exception
  when foreign_key_violation then
    raise exception 'Organisationen mit Ausleihen oder Reservationen bleiben geschützt.';
end $$;
revoke all on function private.delete_organisation(uuid,jsonb) from public,anon,authenticated;
grant execute on function private.delete_organisation(uuid,jsonb) to service_role;

-- Keep the authenticated Edge handler as the only entry point for administration.
create or replace function public.manage(actor uuid,request jsonb) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if request->>'type'='deleteOrganisation' then
    perform private.delete_organisation(actor,request);
  else
    perform private.manage(actor,request);
  end if;
end $$;
commit;
