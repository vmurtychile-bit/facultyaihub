-- Global settings and admin tools
--
-- app_settings: one row with the switches superadmins control (AI on/off, daily limits, budget).
-- admin_list_users(): list accounts with email for the admin page (admins only).

-- 1. Global settings (single row) ---------------------------------------------------

create table public.app_settings (
  id                  boolean primary key default true check (id),
  ai_enabled          boolean not null default false,
  tango_daily_limit   integer not null default 20 check (tango_daily_limit between 0 and 1000),
  images_daily_limit  integer not null default 3 check (images_daily_limit between 0 and 100),
  monthly_budget_usd  numeric(10, 2) not null default 20 check (monthly_budget_usd >= 0),
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users (id) on delete set null
);

comment on table public.app_settings is 'Single row of global switches. Readable by signed-in users, editable by superadmins.';

insert into public.app_settings (id) values (true);

alter table public.app_settings enable row level security;

create policy "Signed-in users read settings"
  on public.app_settings for select
  to authenticated
  using (true);

create policy "Superadmins update settings"
  on public.app_settings for update
  to authenticated
  using ((select public.is_superadmin()))
  with check ((select public.is_superadmin()));

create function public.touch_app_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id := true;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_app_settings();

grant select on public.app_settings to authenticated;
grant update (ai_enabled, tango_daily_limit, images_daily_limit, monthly_budget_usd)
  on public.app_settings to authenticated;
revoke all on function public.touch_app_settings() from public, anon, authenticated;

-- 2. Admin user list -------------------------------------------------------------------
-- Emails live in auth.users, which the website can't read directly. This function returns
-- them only to admins and superadmins.

create function public.admin_list_users()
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
  if not public.is_admin() then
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

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
