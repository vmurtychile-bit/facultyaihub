-- Move role helpers to a private schema
--
-- The Supabase security advisor flagged public.current_app_role(), is_admin() and is_superadmin():
-- functions in the public schema can be called by anyone through /rest/v1/rpc/...
-- They live now in schema "private", which the API doesn't expose. Policies keep using them.
-- admin_list_users() stays public on purpose: the admin page calls it, and it checks the role itself.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- 1. Helpers in the private schema --------------------------------------------------

create function private.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid())
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() in ('admin', 'superadmin'), false)
$$;

create function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.current_app_role() = 'superadmin', false)
$$;

revoke all on function private.current_app_role() from public;
revoke all on function private.is_admin() from public;
revoke all on function private.is_superadmin() from public;
grant execute on function private.current_app_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.is_superadmin() to authenticated;

-- 2. Policies use the private helpers ------------------------------------------------------

drop policy "Users read own profile, admins read all" on public.profiles;
drop policy "Users update own profile, superadmins update any" on public.profiles;
drop policy "Superadmins update settings" on public.app_settings;

create policy "Users read own profile, admins read all"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "Users update own profile, superadmins update any"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()) or (select private.is_superadmin()))
  with check (id = (select auth.uid()) or (select private.is_superadmin()));

create policy "Superadmins update settings"
  on public.app_settings for update
  to authenticated
  using ((select private.is_superadmin()))
  with check ((select private.is_superadmin()));

-- 3. Functions that called the old helpers -----------------------------------------------

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'id and created_at cannot be changed' using errcode = '42501';
  end if;

  if new.role is distinct from old.role then
    if current_user in ('authenticated', 'anon') and not private.is_superadmin() then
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

create or replace function public.admin_list_users()
returns table (
  id              uuid,
  email           text,
  display_name    text,
  role            public.app_role,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at, u.last_sign_in_at,
           u.email_confirmed_at is not null
    from public.profiles p
    join auth.users u on u.id = p.id
    order by p.created_at desc;
end;
$$;

-- 4. Remove the public versions -------------------------------------------------------------

drop function public.is_superadmin();
drop function public.is_admin();
drop function public.current_app_role();

-- 5. Supabase's own helper for "Enable RLS on new tables" doesn't need to be callable from the API
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
