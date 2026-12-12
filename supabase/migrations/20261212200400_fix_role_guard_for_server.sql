-- Fix: server code (service role) could not assign roles.
--
-- The guard checked "is the caller a website user AND not a superadmin" in one expression.
-- Postgres doesn't promise to evaluate the first part first, so it also called the superadmin
-- check for the service role, which has no access to the private schema. Now the check only
-- runs for website users, and the service role can use the helpers too.

grant usage on schema private to service_role;
grant execute on function private.current_app_role() to service_role;
grant execute on function private.is_admin() to service_role;
grant execute on function private.is_superadmin() to service_role;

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
    -- Website users need to be superadmins. Server code, the SQL editor and the CLI are trusted.
    if current_user in ('authenticated', 'anon') then
      if not private.is_superadmin() then
        raise exception 'Only a superadmin can change roles' using errcode = '42501';
      end if;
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
