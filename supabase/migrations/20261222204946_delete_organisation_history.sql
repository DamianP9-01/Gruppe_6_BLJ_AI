begin;

-- Only the developer branch of inventory and the guarded delete use these counts.
create function private.organisation_totals(tenant uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'devices',(select count(*) from public.devices where org=tenant),
    'members',m.members,'pending',m.pending,
    'loans',l.loans,'openLoans',l.open_loans,
    'reservations',(select count(*) from public.reservations where org=tenant)
  )
  from (select count(*) filter (where state<>'pending') as members,
               count(*) filter (where state='pending') as pending
        from public.memberships where org=tenant) m
  cross join (select count(*) as loans, count(*) filter (where returned is null) as open_loans
              from public.loans where org=tenant) l
$$;
revoke all on function private.organisation_totals(uuid) from public, anon, authenticated;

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

-- Keep the existing service-role-only entry point. Never cascade from a single device.
create or replace function private.delete_organisation(actor uuid, request jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  tenant uuid := (request->>'org')::uuid;
  totals jsonb;
begin
  perform 1 from public.profiles where id=actor and is_developer and not blocked and not is_test for share;
  if not found then raise exception 'Nur Developer dürfen Organisationen löschen.'; end if;

  perform 1 from public.organisations
    where id=tenant and jsonb_typeof(request->'name')='string' and name=request->>'name' for update;
  if not found then raise exception 'Name stimmt nicht oder Organisation wurde bereits gelöscht.'; end if;

  -- The parent lock excludes new memberships and devices. Lock in booking order
  -- and wait for any in-flight book() before taking a fresh snapshot of the totals.
  perform 1 from public.memberships where org=tenant order by user_id for update;
  perform 1 from public.devices where org=tenant order by id for update;
  totals := private.organisation_totals(tenant);
  if (totals->>'openLoans')::bigint > 0 then
    raise exception 'Bitte zuerst alle ausgeliehenen Geräte zurückgeben.';
  end if;
  if not (request @> totals) then
    raise exception 'Die Anzahl der Einträge hat sich geändert. Bitte prüfe die Organisation erneut.';
  end if;

  delete from public.reservations where org=tenant;
  delete from public.loans where org=tenant and returned is not null;
  delete from public.memberships where org=tenant;
  delete from public.devices where org=tenant;
  delete from public.organisations where id=tenant;
end $$;
revoke all on function private.delete_organisation(uuid,jsonb) from public, anon, authenticated;
grant execute on function private.delete_organisation(uuid,jsonb) to service_role;
commit;
