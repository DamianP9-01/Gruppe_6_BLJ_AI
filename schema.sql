-- Einmalig für ein leeres Supabase-Testprojekt. Keine bestehenden Tabellen ersetzen.
begin;
create table public.profiles (
 id uuid primary key references auth.users(id),
 role text not null default 'learner' check(role in ('learner','office','admin')),
 active boolean not null default true
);
create table public.devices (
 id text primary key check(id ~ '^[A-Z]+-[0-9]{3}$'),
 name text not null, enabled boolean not null default true
);
create table public.loans (
 id uuid primary key default gen_random_uuid(),
 device_id text not null references public.devices,
 user_id uuid not null references public.profiles,
 started_at timestamptz not null default now(),
 returned_at timestamptz check(returned_at>=started_at),
 confirmed_at timestamptz check(confirmed_at is null or (returned_at is not null and confirmed_at>=returned_at))
);
create unique index one_open_loan on public.loans(device_id) where confirmed_at is null;
create table public.reservations (
 id uuid primary key default gen_random_uuid(),
 device_id text not null references public.devices,
 user_id uuid not null references public.profiles,
 starts_at timestamptz not null, ends_at timestamptz not null,
 check(ends_at>starts_at)
);
alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.loans enable row level security;
alter table public.reservations enable row level security;
revoke all on public.profiles, public.devices, public.loans, public.reservations from public, anon, authenticated;
grant select on public.profiles, public.devices, public.loans, public.reservations to authenticated;
create schema inp_private;
revoke all on schema inp_private from public;
grant usage on schema inp_private to authenticated;
create function inp_private.current_role_name() returns text language sql stable security definer
set search_path='' as $$
 select role from public.profiles where id=auth.uid() and active
$$;
revoke all on function inp_private.current_role_name() from public;
grant execute on function inp_private.current_role_name() to authenticated;
create policy my_profile on public.profiles for select to authenticated using
 (inp_private.current_role_name()='admin' or (id=auth.uid() and active));
create policy inventory on public.devices for select to authenticated using
 (inp_private.current_role_name() is not null);
create policy my_loans on public.loans for select to authenticated using
 (inp_private.current_role_name()='admin' or (user_id=auth.uid() and inp_private.current_role_name() is not null));
create policy my_reservations on public.reservations for select to authenticated using
 (inp_private.current_role_name()='admin' or (user_id=auth.uid() and inp_private.current_role_name()='office'));
insert into public.devices(id,name) values
 ('CAM-001','Canon Kamera'),('CAM-002','Sony Kamera'),('MIC-001','Mikrofon'),('TRI-001','Stativ'),('LAP-001','Laptop');
commit;
