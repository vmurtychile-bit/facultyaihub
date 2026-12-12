-- Profiles and roles for facultyaihub.com
--
-- Every account gets a profile with a role:
--   superadmin  project owners: manage roles and global settings
--   admin       moderators: see users, moderate content
--   user        default for anyone who signs up
--
-- Rules enforced by the database (not only by the website):
--   * A user can read and edit only their own profile (display name).
--   * Admins can read all profiles.
--   * Only a superadmin can change anyone's role, and the last superadmin can't be removed.
--   * Nobody can give themselves a higher role.
-- Superadmins are assigned once, by hand, from the SQL editor or CLI (see docs/operations.md).

-- 1. Role type -----------------------------------------------------------------

create type public.app_role as enum ('superadmin', 'admin', 'user');

-- 2. Profiles --------------------------------------------------------------------

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  role         public.app_role not null default 'user',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.profiles is 'One row per account: public display name and app role.';

create index profiles_role_idx on public.profiles (role) where role <> 'user';

alter table public.profiles enable row level security;

-- 3. Role helpers ----------------------------------------------------------------
-- SECURITY DEFINER so policies can read the caller's role without recursing into RLS.

create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid())
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() in ('admin', 'superadmin'), false)
$$;

create function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_app_role() = 'superadmin', false)
$$;

-- 4. Create a profile for every new account ---------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))), '');
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(name, 80));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. Guard role changes -------------------------------------------------------------
-- Runs as the caller (not SECURITY DEFINER) so current_user tells us who is asking:
-- website users arrive as 'authenticated'; the SQL editor, CLI and server code do not.

create function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'id and created_at cannot be changed' using errcode = '42501';
  end if;

  if new.role is distinct from old.role then
    if current_user in ('authenticated', 'anon') and not public.is_superadmin() then
      raise exception 'Only a superadmin can change roles' using errcode = '42501';
    end if;

    if old.role = 'superadmin'
       and (select count(*) from public.profiles p where p.role = 'superadmin') <= 1 then
      raise exception 'The last superadmin cannot be removed' using errcode = '42501';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 6. Row Level Security policies ------------------------------------------------------

create policy "Users read own profile, admins read all"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy "Users update own profile, superadmins update any"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()) or (select public.is_superadmin()))
  with check (id = (select auth.uid()) or (select public.is_superadmin()));

-- No insert or delete policies: profiles are created by the trigger and removed with the account.

-- 7. Privileges (new tables are not exposed automatically in this project) --------------

grant usage on schema public to anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, role) on public.profiles to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.guard_profile_update() from public, anon, authenticated;
grant execute on function public.current_app_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_superadmin() to authenticated;
