-- Security tests for roles and profiles.
-- Runs inside a transaction that is rolled back: nothing is left in the database.
--
--   npx supabase db query --remote -f supabase/tests/roles_test.sql
--
-- Any failed check stops the script with an error that starts with "TEST FAILED".
-- When every check passes, the last line shows "ALL ROLE TESTS PASSED".

begin;

-- Test accounts ---------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'super.test@example.com', '{"display_name":"Super Test"}', now(), now()),
  ('00000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'admin.test@example.com', '{}', now(), now()),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'user.test@example.com', '{"display_name":"User Test"}', now(), now());

-- Profiles are created automatically with role 'user'
do $$
begin
  if (select count(*) from public.profiles where id::text like '00000000-0000-4000-8000-00000000000_') <> 3 then
    raise exception 'TEST FAILED: profiles were not created by the trigger';
  end if;
  if exists (select 1 from public.profiles where id::text like '00000000-0000-4000-8000-00000000000_' and role <> 'user') then
    raise exception 'TEST FAILED: new accounts must start as user';
  end if;
  if (select display_name from public.profiles where id = '00000000-0000-4000-8000-000000000002') <> 'admin.test' then
    raise exception 'TEST FAILED: display name should default to the email prefix';
  end if;
end $$;

-- Assigning roles from the SQL editor / CLI is allowed (this is how superadmins are bootstrapped)
update public.profiles set role = 'superadmin' where id = '00000000-0000-4000-8000-000000000001';
update public.profiles set role = 'admin'      where id = '00000000-0000-4000-8000-000000000002';

-- As a regular USER -------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003","role":"authenticated"}', true);

do $$
declare n integer;
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'TEST FAILED: a user must only see their own profile';
  end if;

  update public.profiles set display_name = 'Renamed' where id = '00000000-0000-4000-8000-000000000003';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: a user must be able to edit their own name'; end if;

  update public.profiles set display_name = 'Hacked' where id = '00000000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: a user must not edit another profile'; end if;

  begin
    update public.profiles set role = 'superadmin' where id = '00000000-0000-4000-8000-000000000003';
    raise exception 'TEST FAILED: a user promoted themselves';
  exception when insufficient_privilege then null;
  end;

  begin
    perform * from public.admin_list_users();
    raise exception 'TEST FAILED: a user listed all accounts';
  exception when insufficient_privilege then null;
  end;

  if (select count(*) from public.app_settings) <> 1 then
    raise exception 'TEST FAILED: a signed-in user must read settings';
  end if;

  update public.app_settings set ai_enabled = true;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: a user changed global settings'; end if;
end $$;

-- As an ADMIN ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

do $$
declare n integer;
begin
  if (select count(*) from public.profiles where id::text like '00000000-0000-4000-8000-00000000000_') <> 3 then
    raise exception 'TEST FAILED: an admin must see all profiles';
  end if;

  if (select count(*) from public.admin_list_users() where email like '%.test@example.com') <> 3 then
    raise exception 'TEST FAILED: an admin must list accounts with email';
  end if;

  -- Another user's row is outside the admin's update policy: the change affects 0 rows
  update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000003';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: an admin changed another user''s role'; end if;

  -- Their own row is editable, but the role column is guarded
  begin
    update public.profiles set role = 'superadmin' where id = '00000000-0000-4000-8000-000000000002';
    raise exception 'TEST FAILED: an admin promoted themselves';
  exception when insufficient_privilege then null;
  end;

  -- Admins adjust the daily limits, but can't switch the AI or change the budget
  update public.app_settings set talk_turns_daily_limit = talk_turns_daily_limit;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: an admin must be able to change the daily limits'; end if;
  begin
    update public.app_settings set ai_enabled = not ai_enabled;
    raise exception 'TEST FAILED: an admin switched the AI';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.app_settings set monthly_budget_usd = monthly_budget_usd + 1;
    raise exception 'TEST FAILED: an admin changed the budget';
  exception when insufficient_privilege then null;
  end;
end $$;

-- As a SUPERADMIN -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

do $$
declare n integer;
begin
  update public.profiles set role = 'admin' where id = '00000000-0000-4000-8000-000000000003';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: a superadmin must be able to promote a user'; end if;

  update public.app_settings set tango_daily_limit = 25;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: a superadmin must be able to change settings'; end if;

  if (select updated_by from public.app_settings) <> '00000000-0000-4000-8000-000000000001' then
    raise exception 'TEST FAILED: settings must record who changed them';
  end if;
end $$;

-- The last superadmin can't be removed (checked as the database owner, which can change any role)
reset role;
do $$
begin
  if (select count(*) from public.profiles where role = 'superadmin') = 1 then
    begin
      update public.profiles set role = 'user' where id = '00000000-0000-4000-8000-000000000001';
      raise exception 'TEST FAILED: the last superadmin was removed';
    exception when insufficient_privilege then null;
    end;
  end if;
end $$;

-- Visitors who are not signed in ------------------------------------------------------------
set local role anon;
do $$
begin
  begin
    perform * from public.profiles;
    raise exception 'TEST FAILED: a visitor read profiles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.app_settings;
    raise exception 'TEST FAILED: a visitor read settings';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'ALL ROLE TESTS PASSED' as result;

rollback;
