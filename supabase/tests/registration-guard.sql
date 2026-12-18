-- Only for the isolated organisation project after importing its test identities.
-- Auth sets invited_at and email_confirmed_at after the first insert.
begin;
drop trigger if exists material_test_registration on auth.users;
create or replace function private.test_registration() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select from auth.users u where u.id=new.id and (u.invited_at is not null or
    (u.email like '%@demo.example.test' and u.email_confirmed_at is not null))) then return new; end if;
  raise exception 'Registration requires invitation';
end $$;
create constraint trigger material_test_registration after insert on auth.users deferrable initially deferred
  for each row execute function private.test_registration();
revoke all on function private.test_registration() from public,anon,authenticated;
commit;
