-- Talk becomes a shared forum (Vik, 14 Dec 2026)
--
-- One public thread per question. Everyone reads it, signed-in people post their own comments, and the
-- synthetic experts take turns only through the "tango" Edge Function (kinds "forum" and "forum_auto").
--   Read:    anyone, signed in or not.
--   Write:   signed-in users write their own comments; name and author are set by the database.
--   Delete:  a user deletes only their own comments; admins and superadmins delete any message.
--   Experts: written only by the server (service role), with model, tokens and cost.

create table public.talk_messages (
  id            bigint generated always as identity primary key,
  question_id   smallint not null check (question_id between 1 and 3),
  sender        text not null default 'person' check (sender in ('person', 'dean', 'researcher', 'practitioner')),
  user_id       uuid default auth.uid() references auth.users (id) on delete cascade,
  requested_by  uuid references auth.users (id) on delete set null,
  author_name   text not null check (char_length(author_name) between 1 and 80),
  content       text not null check (char_length(content) between 1 and 2000),
  model         text,
  input_tokens  integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_usd      numeric(10, 6) not null default 0 check (cost_usd >= 0),
  created_at    timestamptz not null default now(),
  check ((sender = 'person') = (user_id is not null))
);

create index talk_messages_thread_idx on public.talk_messages (question_id, created_at);
create index talk_messages_turns_idx on public.talk_messages (requested_by, created_at) where sender <> 'person';
comment on table public.talk_messages is 'Talk forum: one public thread per question, people and synthetic experts.';

alter table public.talk_messages enable row level security;

create policy "Anyone reads the forum"
  on public.talk_messages for select
  to anon, authenticated
  using (true);

create policy "Signed-in users post their own comments"
  on public.talk_messages for insert
  to authenticated
  with check (sender = 'person' and user_id = (select auth.uid()));

create policy "Users delete own comments, admins delete any"
  on public.talk_messages for delete
  to authenticated
  using ((sender = 'person' and user_id = (select auth.uid())) or (select private.is_admin()));

grant select on public.talk_messages to anon, authenticated;
grant insert (question_id, content) on public.talk_messages to authenticated;
grant delete on public.talk_messages to authenticated;
grant select, insert, update, delete on public.talk_messages to service_role;

-- A comment from the website always carries its author's name and nothing else.
create function public.talk_fill_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.sender := 'person';
    new.user_id := (select auth.uid());
    new.requested_by := null;
    new.model := null; new.input_tokens := null; new.output_tokens := null; new.cost_usd := 0;
    new.author_name := coalesce(
      (select nullif(btrim(p.display_name), '') from public.profiles p where p.id = (select auth.uid())), 'Participant');
    new.created_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.talk_fill_author() from public, anon, authenticated;

create trigger talk_messages_fill_author
  before insert on public.talk_messages
  for each row execute function public.talk_fill_author();

-- Daily limit for expert turns requested from Talk (configurable in Admin).
alter table public.app_settings
  add column talk_turns_daily_limit integer not null default 20 check (talk_turns_daily_limit between 0 and 1000);
grant update (talk_turns_daily_limit) on public.app_settings to authenticated;

-- Monthly AI spend now includes the forum.
create or replace function private.ai_spend_this_month()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select coalesce(sum(m.cost_usd), 0) from public.tango_messages m where m.created_at >= date_trunc('month', now()))
  + (select coalesce(sum(v.image_cost_usd), 0) from public.tm_visions v where v.rendered_at >= date_trunc('month', now()))
  + (select coalesce(sum(t.cost_usd), 0) from public.talk_messages t where t.created_at >= date_trunc('month', now()))
$$;

create function public.talk_quota(p_user uuid)
returns table (turns_today integer, spent_this_month numeric)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from public.talk_messages t
      where t.requested_by = p_user and t.sender <> 'person'
        and t.created_at >= (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago')),
    private.ai_spend_this_month()
$$;
revoke all on function public.talk_quota(uuid) from public, anon, authenticated;
grant execute on function public.talk_quota(uuid) to service_role;
