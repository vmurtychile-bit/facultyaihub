-- Admin's "AI use today" panel also shows this month's AI spend against the budget (admins only).
create function public.admin_month_spend()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$ select case when private.is_admin() then round(private.ai_spend_this_month(), 4) end $$;
revoke all on function public.admin_month_spend() from public, anon;
grant execute on function public.admin_month_spend() to authenticated;
