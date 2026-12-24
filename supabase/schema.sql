-- تكتك v2 — الجداول والسياسات
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('rider','driver')),
  name text not null,
  phone text,
  stand text,
  hours_from text,
  hours_to text,
  created_at timestamptz not null default now()
);

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references auth.users(id) on delete cascade,
  driver_id uuid references auth.users(id) on delete set null,
  rider_name text,
  pickup_label text,
  pickup_lat double precision,
  pickup_lng double precision,
  dest_label text,
  dest_lat double precision,
  dest_lng double precision,
  km numeric,
  fare int not null check (fare > 0),
  status text not null default 'posted' check (status in ('posted','accepted','started','finished','cancelled')),
  rating int,
  channel text not null default 'app',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

alter table public.profiles enable row level security;
alter table public.rides enable row level security;
alter table public.admins enable row level security;

drop policy if exists profiles_self on public.profiles;
create policy profiles_self on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert with check (id = auth.uid());
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update using (id = auth.uid());

drop policy if exists rides_read on public.rides;
create policy rides_read on public.rides for select using (
  rider_id = auth.uid() or driver_id = auth.uid()
  or status = 'posted'
  or public.is_admin()
);

drop policy if exists rides_insert on public.rides;
create policy rides_insert on public.rides for insert with check (rider_id = auth.uid());

drop policy if exists rides_driver_take on public.rides;
create policy rides_driver_take on public.rides for update using (
  (status = 'posted' and driver_id is null)
  or driver_id = auth.uid()
  or rider_id = auth.uid()
  or public.is_admin()
) with check (true);

drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins for select using (user_id = auth.uid());

-- أول حساب بإيميل صاحب التطبيق يبقى أدمن
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, name, phone, stand, hours_from, hours_to)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'role', 'rider'),
    coalesce(new.raw_user_meta_data->>'name', 'مستخدم'),
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'stand',
    new.raw_user_meta_data->>'hours_from',
    new.raw_user_meta_data->>'hours_to'
  ) on conflict (id) do nothing;

  if new.email = 'ahmedmohamedelroby26@gmail.com' then
    insert into public.admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

alter publication supabase_realtime add table public.rides;
