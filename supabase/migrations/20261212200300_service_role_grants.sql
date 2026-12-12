-- Server-side access
--
-- This project doesn't grant table access automatically, so the service role (used only by
-- server code such as Edge Functions and admin scripts, never by the browser) needs explicit grants.
-- The service role bypasses Row Level Security by design.

grant select, insert, update, delete on public.profiles to service_role;
grant select, update on public.app_settings to service_role;
grant execute on function public.admin_list_users() to service_role;
