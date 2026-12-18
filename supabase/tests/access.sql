-- Run as postgres after migration on an isolated test project. No data is committed.
begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-a000-000000000001','student@example.test'),
 ('00000000-0000-4000-a000-000000000002','office@example.test'),
 ('00000000-0000-4000-a000-000000000003','blocked@example.test');
insert into public.organisations(id,name) values ('10000000-0000-4000-a000-000000000001','Access tests');
insert into public.memberships(org,user_id,role,state)
  select '10000000-0000-4000-a000-000000000001',id,case when email='office@example.test' then 'office' else 'student' end,'active'
  from public.profiles where email in ('student@example.test','office@example.test');
update public.profiles set blocked=true where email='blocked@example.test';
insert into public.devices(org,id,name,kind) values
  ('10000000-0000-4000-a000-000000000001','TEST-CAM','Test','camera'),
  ('10000000-0000-4000-a000-000000000001','TEST-LENS','Test','lens'),
  ('10000000-0000-4000-a000-000000000001','TEST-DRONE','Test','drone'),
  ('10000000-0000-4000-a000-000000000001','TEST-HEADPHONES','Test','headphones');

insert into auth.users(id,email) values
 ('00000000-0000-4000-a000-000000000004','admin-12345678@demo.example.test'),
 ('00000000-0000-4000-a000-000000000005','developer@example.test');
update public.profiles set role='admin' where id='00000000-0000-4000-a000-000000000004';
update public.profiles set role='admin',is_developer=true where id='00000000-0000-4000-a000-000000000005';
do $$
begin
  begin
    update public.profiles set is_developer=true where id='00000000-0000-4000-a000-000000000004';
    raise exception 'Test-Developer zugelassen';
  exception when check_violation then null;
  end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000001',true);
select public.book('{"org":"10000000-0000-4000-a000-000000000001","type":"borrow","device":"TEST-CAM"}');
do $$
begin
  if jsonb_array_length(public.inventory('10000000-0000-4000-a000-000000000001')->'profiles')<>1 then raise exception 'Profile sichtbar'; end if;
  begin
    update public.profiles set role='admin';
    raise exception 'Direkter Schreibzugriff';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.book(jsonb_build_object('org','10000000-0000-4000-a000-000000000001','type','reserve','device','TEST-CAM',
      'starts',now()+interval '1 day','ends',now()+interval '2 days'));
    raise exception 'Reservation ohne Berechtigung';
  exception when raise_exception then
    if sqlerrm<>'Reservation nicht erlaubt.' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000002',true);
do $$
declare
  slot jsonb:=jsonb_build_object('org','10000000-0000-4000-a000-000000000001','type','reserve','device','TEST-CAM',
    'starts',now()+interval '1 day','ends',now()+interval '2 days');
begin
  if has_table_privilege('authenticated','public.loans','select') then raise exception 'Fremde Ausleihe sichtbar'; end if;
  if public.inventory('10000000-0000-4000-a000-000000000001')::text like '%00000000-0000-4000-a000-000000000001%' then raise exception 'Fremde ID sichtbar'; end if;
  begin
    perform public.book('{"org":"10000000-0000-4000-a000-000000000001","type":"borrow","device":"TEST-CAM"}');
    raise exception 'Doppelte Ausleihe';
  exception when raise_exception then
    if sqlerrm<>'Das Gerät ist bereits ausgeliehen oder reserviert.' then raise; end if;
  end;
  perform public.book(slot);
  begin
    perform public.book(slot);
    raise exception 'Doppelte Reservation';
  exception when raise_exception then
    if sqlerrm<>'Dieser Zeitraum ist bereits reserviert.' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000001',true);
do $$
begin
  if not exists(select from jsonb_to_recordset(public.inventory('10000000-0000-4000-a000-000000000001')->'loans') l(device_id text,due timestamptz,returned timestamptz) where device_id='TEST-CAM' and due=now()+interval '1 day') then
    raise exception 'Frist fehlt';
  end if;
end $$;
do $$
declare
  rid uuid;
  cancel_request jsonb;
begin
  select (entry->>'id')::uuid into strict rid from jsonb_array_elements(public.inventory('10000000-0000-4000-a000-000000000001')->'reservations') entry
    where entry->>'device_id'='TEST-CAM';
  cancel_request:=jsonb_build_object('org','10000000-0000-4000-a000-000000000001','type','cancelReservation','device','TEST-CAM','id',rid);
  begin
    perform public.book(cancel_request);
    raise exception 'Fremde Reservation storniert';
  exception when raise_exception then
    if sqlerrm<>'Diese Reservation kann nicht storniert werden.' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000002',true);
  perform public.book(cancel_request);
  if (public.inventory('10000000-0000-4000-a000-000000000001')->'reservations') @> jsonb_build_array(jsonb_build_object('id',rid))
  then raise exception 'Stornierung fehlt in Historie oder Belegung'; end if;
  perform public.book(jsonb_build_object('org','10000000-0000-4000-a000-000000000001','type','reserve','device','TEST-CAM',
    'starts',now()+interval '1 day','ends',now()+interval '2 days'));
  select (entry->>'id')::uuid into strict rid from jsonb_array_elements(public.inventory('10000000-0000-4000-a000-000000000001')->'reservations') entry where entry->>'device_id'='TEST-CAM';
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000005',true);
  perform public.book(cancel_request || jsonb_build_object('id',rid));
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000001',true);
  if not exists(select from jsonb_to_recordset(public.inventory('10000000-0000-4000-a000-000000000001')->'loans') l(device_id text,due timestamptz,returned timestamptz) where device_id='TEST-CAM' and returned is null and due is null)
  then raise exception 'Frist nach Stornierung falsch'; end if;
end $$;
select public.book('{"org":"10000000-0000-4000-a000-000000000001","type":"return","device":"TEST-CAM"}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000002',true);
select public.book('{"org":"10000000-0000-4000-a000-000000000001","type":"borrow","device":"TEST-CAM"}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000003',true);
do $$
begin
  if has_table_privilege('authenticated','public.devices','select') then raise exception 'Gesperrtes Konto hat Lesezugriff'; end if;
  begin
    perform public.inventory('10000000-0000-4000-a000-000000000001');
    raise exception 'Gesperrtes Konto hat RPC-Zugriff';
  exception when raise_exception then
    if sqlerrm<>'Dein Konto ist gesperrt oder fehlt.' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000004',true);
do $$
declare
  snapshot jsonb := public.inventory('10000000-0000-4000-a000-000000000001');
begin
  if snapshot-'me' <> '{}'::jsonb or snapshot->'me'->>'is_test' is distinct from 'true'
  then raise exception 'Test-Admin sieht Echtdaten'; end if;
  begin
    perform public.book(jsonb_build_object('org','10000000-0000-4000-a000-000000000001','type','reserve','device','TEST-CAM',
      'starts',now()+interval '3 days','ends',now()+interval '4 days'));
    raise exception 'Test-Admin darf buchen';
  exception when raise_exception then
    if sqlerrm<>'Konto gesperrt oder nicht angemeldet.' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000005',true);
do $$
begin
  if public.inventory('10000000-0000-4000-a000-000000000001')->'me'->>'role' is distinct from 'admin' or jsonb_array_length(public.inventory('10000000-0000-4000-a000-000000000001')->'profiles')<5
    then raise exception 'Developer fehlen Admin-Rechte'; end if;
  begin
    delete from public.devices where org='10000000-0000-4000-a000-000000000001' and id='TEST-DRONE';
    raise exception 'Direkte Gerätelöschung ohne Admin-Funktion';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select 1 / count(*) from public.reservations where org='10000000-0000-4000-a000-000000000001' and cancelled_at is not null;
do $$
declare
  target text;
begin
  if not has_table_privilege('service_role','public.devices','delete')
    or has_table_privilege('anon','public.devices','delete')
    or has_table_privilege('authenticated','public.devices','delete')
  then raise exception 'Falsche Löschrechte für Geräte'; end if;
  delete from public.devices where org='10000000-0000-4000-a000-000000000001' and id='TEST-DRONE';
  if not found then raise exception 'Unbenutztes Gerät nicht gelöscht'; end if;
  insert into public.reservations(org,device_id,user_id,starts,ends)
    values('10000000-0000-4000-a000-000000000001','TEST-LENS','00000000-0000-4000-a000-000000000002',now()-interval '2 days',now()-interval '1 day');
  insert into public.loans(org,device_id,user_id,started,returned,checked,checked_by)
    values('10000000-0000-4000-a000-000000000001','TEST-HEADPHONES','00000000-0000-4000-a000-000000000001',now()-interval '1 day',now(),now(),
      '00000000-0000-4000-a000-000000000005');
  foreach target in array array['TEST-CAM','TEST-LENS','TEST-HEADPHONES'] loop
    begin
      delete from public.devices where org='10000000-0000-4000-a000-000000000001' and id=target;
      raise exception 'Gerät mit Historie gelöscht';
    exception when foreign_key_violation then null;
    end;
  end loop;
end $$;
do $$
declare
  unused uuid := '00000000-0000-4000-a000-000000000003';
  inspector uuid := gen_random_uuid();
  reserved uuid := gen_random_uuid();
  target uuid;
begin
  delete from auth.users where id=unused;
  if exists(select from public.profiles where id=unused) then raise exception 'Profil nicht gelöscht'; end if;
  insert into auth.users(id,email) values(inspector,'blocked@example.test');
  insert into auth.users(id,email) values(reserved,'reservation@example.test');
  insert into public.reservations(org,device_id,user_id,starts,ends)
    values('10000000-0000-4000-a000-000000000001','TEST-CAM',reserved,now()-interval '2 days',now()-interval '1 day');
  update public.loans set checked=now(),checked_by=inspector where device_id='TEST-CAM' and returned is not null;
  foreach target in array array[inspector,reserved,'00000000-0000-4000-a000-000000000001'::uuid,
    '00000000-0000-4000-a000-000000000002'::uuid] loop
    begin
      delete from auth.users where id=target;
      raise exception 'Konto mit Historie gelöscht';
    exception when foreign_key_violation then null;
    end;
    if not exists(select from public.profiles where id=target) then raise exception 'Profil fehlt'; end if;
  end loop;
end $$;
rollback;
