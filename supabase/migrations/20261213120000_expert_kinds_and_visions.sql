-- Experts beyond the Tango chat, and shared Time Machine visions (requested by Vik, 13 Dec 2026)
--
-- 1. tango_conversations.kind: 'chat' (Tango, one expert), 'meeting' (Tango Faculty Meeting, three experts
--    discussing), 'vision' (an expert comments on a Time Machine vision), 'debate' (Talk: the experts debate a
--    question among themselves, turn by turn).
-- 2. The daily limit now counts AI replies, not visitor messages: a Faculty Meeting costs three replies and a
--    Talk debate has no visitor messages at all. The default goes from 20 messages to 60 replies.
-- 3. tm_visions: visions written on the Time Machine. Signed-in users add and delete their own; everyone sees the
--    latest ones through recent_visions(), which returns no user ids or emails. Admins can hide a vision.

-- 1. Kinds -----------------------------------------------------------------------------------------------

alter table public.tango_conversations
  add column kind text not null default 'chat' check (kind in ('chat', 'meeting', 'vision', 'debate'));

alter table public.tango_conversations drop constraint tango_conversations_mode_check;
alter table public.tango_conversations
  add constraint tango_conversations_mode_check check (mode in ('spar', 'converse', 'vision', 'debate'));

alter table public.tango_messages drop constraint tango_messages_mode_check;
alter table public.tango_messages
  add constraint tango_messages_mode_check check (mode in ('spar', 'converse', 'vision', 'debate'));

-- 2. Daily limit counts AI replies -----------------------------------------------------------------------

create or replace function public.tango_quota(p_user uuid)
returns table (sent_today integer, spent_this_month numeric)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from public.tango_messages m
      where m.user_id = p_user and m.sender <> 'user'
        and m.created_at >= (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago')),
    (select coalesce(sum(m.cost_usd), 0) from public.tango_messages m
      where m.created_at >= date_trunc('month', now()))
$$;

alter table public.app_settings alter column tango_daily_limit set default 60;
update public.app_settings set tango_daily_limit = 60 where tango_daily_limit = 20;
comment on column public.app_settings.tango_daily_limit is 'AI replies per user per day (Tango, Faculty Meeting, vision comments, Talk debates).';

-- 3. Time Machine visions --------------------------------------------------------------------------------

create table public.tm_visions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year        text not null check (year in ('2026', '2030', '2035', '2040', '2050')),
  content     text not null check (char_length(content) between 1 and 1200),
  role        text check (char_length(role) <= 80),
  city        text check (char_length(city) <= 80),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);

create index tm_visions_recent_idx on public.tm_visions (created_at desc) where not hidden;
comment on table public.tm_visions is 'Visions written on the Time Machine page. Public through recent_visions() only.';

alter table public.tm_visions enable row level security;

create policy "Users add their own visions"
  on public.tm_visions for insert
  to authenticated
  with check (user_id = (select auth.uid()) and hidden = false);

create policy "Users read own visions, admins read all"
  on public.tm_visions for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "Users delete own visions, admins delete any"
  on public.tm_visions for delete
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

create policy "Admins hide visions"
  on public.tm_visions for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select, delete on public.tm_visions to authenticated;
grant insert (year, content, role, city) on public.tm_visions to authenticated;
grant update (hidden) on public.tm_visions to authenticated;
grant select, insert, update, delete on public.tm_visions to service_role;

-- Latest visions for everyone (visitors included): text, role, city, year and date only.
create function public.recent_visions(p_limit integer default 5)
returns table (year text, content text, role text, city text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select v.year, v.content, v.role, v.city, v.created_at
  from public.tm_visions v
  where not v.hidden
  order by v.created_at desc
  limit least(greatest(coalesce(p_limit, 5), 1), 10)
$$;

revoke all on function public.recent_visions(integer) from public;
grant execute on function public.recent_visions(integer) to anon, authenticated, service_role;
