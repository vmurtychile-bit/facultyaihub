-- Admins can adjust the daily limits (Vik, 14 Dec 2026). Switching the AI on/off and the monthly budget stay
-- with superadmins: the policy lets admins update the row, the trigger refuses those two columns for them.

create policy "Admins update daily limits"
  on public.app_settings for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create or replace function public.touch_app_settings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') and not private.is_superadmin()
     and (new.ai_enabled is distinct from old.ai_enabled or new.monthly_budget_usd is distinct from old.monthly_budget_usd) then
    raise exception 'Only a superadmin can switch the AI or change the budget' using errcode = '42501';
  end if;
  new.id := true;
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
