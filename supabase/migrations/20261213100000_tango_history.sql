-- Tango conversation history
--
-- tango_conversations: one per chat session (until the visitor presses "Clear").
-- tango_messages: every message, from the visitor or an expert, with the model, tokens and cost.
--
-- Rules:
--   * Users read their own conversations and messages.
--   * Superadmins read every conversation (research and support).
--   * Only server code (the "tango" Edge Function, service role) writes: the browser can't
--     invent messages, costs or models.

create table public.tango_conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  mode        text not null check (mode in ('spar', 'converse')),
  lang        text not null default 'en' check (lang in ('en', 'es')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index tango_conversations_user_idx on public.tango_conversations (user_id, updated_at desc);
create index tango_conversations_updated_idx on public.tango_conversations (updated_at desc);

create table public.tango_messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.tango_conversations (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  sender           text not null check (sender in ('user', 'dean', 'researcher', 'practitioner')),
  mode             text not null check (mode in ('spar', 'converse')),
  content          text not null check (char_length(content) between 1 and 4000),
  model            text,
  input_tokens     integer check (input_tokens >= 0),
  output_tokens    integer check (output_tokens >= 0),
  cost_usd         numeric(10, 6) not null default 0 check (cost_usd >= 0),
  created_at       timestamptz not null default now()
);

create index tango_messages_conversation_idx on public.tango_messages (conversation_id, id);
create index tango_messages_user_day_idx on public.tango_messages (user_id, created_at) where sender = 'user';
create index tango_messages_created_idx on public.tango_messages (created_at);

comment on table public.tango_conversations is 'Tango chat sessions. Written only by the tango Edge Function.';
comment on table public.tango_messages is 'Tango messages with model, tokens and cost. Written only by the tango Edge Function.';

alter table public.tango_conversations enable row level security;
alter table public.tango_messages enable row level security;

create policy "Users read own conversations, superadmins read all"
  on public.tango_conversations for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_superadmin()));

create policy "Users read own messages, superadmins read all"
  on public.tango_messages for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_superadmin()));

grant select on public.tango_conversations to authenticated;
grant select on public.tango_messages to authenticated;
grant select, insert, update, delete on public.tango_conversations to service_role;
grant select, insert, update, delete on public.tango_messages to service_role;

-- Quota check for the Edge Function: messages sent today (Chile time) and AI spend this month.
-- Only the service role can call it.
create function public.tango_quota(p_user uuid)
returns table (sent_today integer, spent_this_month numeric)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from public.tango_messages m
      where m.user_id = p_user and m.sender = 'user'
        and m.created_at >= (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago')),
    (select coalesce(sum(m.cost_usd), 0) from public.tango_messages m
      where m.created_at >= date_trunc('month', now()))
$$;

revoke all on function public.tango_quota(uuid) from public, anon, authenticated;
grant execute on function public.tango_quota(uuid) to service_role;
