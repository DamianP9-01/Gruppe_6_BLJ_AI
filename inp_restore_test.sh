#!/usr/bin/env bash
# Run only on an ephemeral Linux CI runner with PostgreSQL installed.
set -euo pipefail
export PATH="$(pg_config --bindir):$PATH"
work=$(mktemp -d)
trap 'pg_ctl -D "$work/pg" -m fast stop || true; rm -rf -- "$work"' EXIT
export PGHOST="$work" PGDATABASE=fixture PGUSER="$(id -un)"
unset PGHOSTADDR PGSERVICE PGPASSWORD
initdb -D "$work/pg" --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$work/pg" -l "$work/postgres.log" -o "-k $work -c listen_addresses=''" start
createdb fixture
createdb restored
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create role service_role;
SQL
for db in fixture restored; do
  psql -X -v ON_ERROR_STOP=1 -d "$db" <<'SQL'
create schema auth;
create schema extensions;
create table auth.users(id uuid primary key,email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated;
SQL
  for migration in supabase/migrations/*.sql; do
    psql -X -v ON_ERROR_STOP=1 -d "$db" -f "$migration"
  done
done
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/access.sql
psql -X -v ON_ERROR_STOP=1 <<'SQL'
insert into auth.users values ('00000000-0000-4000-a000-000000000011','learner@example.test'),('00000000-0000-4000-a000-000000000012','office@example.test');
update public.profiles set role='office' where email='office@example.test';
insert into public.devices(id,name,kind) values ('CAM-001','Testkamera','camera');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000011',false);
select public.book('{"type":"borrow","device":"CAM-001"}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-a000-000000000012',false);
select public.book(jsonb_build_object('type','reserve','device','CAM-001','starts',now()+interval '1 day','ends',now()+interval '2 days'));
SQL
mkdir "$work/exports"
archive=$(python3 inp_backup.py export "$work/exports")
python3 inp_backup.py verify "$archive"
# Recreate only the two synthetic identities in the isolated target.
psql -X -v ON_ERROR_STOP=1 -d restored <<'SQL'
begin;
alter table auth.users disable trigger create_profile;
insert into auth.users values ('00000000-0000-4000-a000-000000000011','learner@example.test'),('00000000-0000-4000-a000-000000000012','office@example.test');
alter table auth.users enable trigger create_profile;
commit;
SQL
pg_restore --exit-on-error --single-transaction --data-only --dbname=restored "$archive"
for t in profiles devices loans reservations; do
  for db in fixture restored; do
    psql -XAt -v ON_ERROR_STOP=1 -d "$db" -c "select row_to_json(x) from public.$t x order by id" > "$work/$db.rows"
  done
  test -s "$work/fixture.rows"
  cmp "$work/fixture.rows" "$work/restored.rows"
  echo "Verified $t"
done
echo 'Restore OK'
