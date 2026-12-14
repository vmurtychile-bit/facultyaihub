-- AI pictures for Time Machine visions (Vik, 14 Dec 2026)
--
-- When a signed-in user adds a vision, the Edge Function "future-image" generates three pictures (aerial,
-- building, classroom) once, stores them in the public Storage bucket "vision-images" and records them here.
-- Re-rendering on the page only switches to another vision: it never calls the AI again.
--
--   image_status  none -> pending -> ready | failed      (only the server changes it)
--   images        {"aerial": "<path>", "building": "<path>", "classroom": "<path>"} inside the bucket
--   rendered_at   when the pictures were requested: counts toward the user's daily limit
--   image_cost_usd  estimated provider cost, counted in the monthly AI budget

alter table public.tm_visions
  add column image_status text not null default 'none' check (image_status in ('none', 'pending', 'ready', 'failed')),
  add column images jsonb,
  add column rendered_at timestamptz,
  add column image_cost_usd numeric(10, 6) not null default 0 check (image_cost_usd >= 0);

create index tm_visions_user_rendered_idx on public.tm_visions (user_id, rendered_at) where rendered_at is not null;

comment on column public.app_settings.images_daily_limit is 'Picture renders per user per day (each render is 3 AI images).';

-- Storage: public read (the pictures are shown to every visitor), written only by the server.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vision-images', 'vision-images', true, 10485760, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "Admins delete vision images"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'vision-images' and (select private.is_admin()));

-- Monthly AI spend across every feature (replaced when new features add costs).
create function private.ai_spend_this_month()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select coalesce(sum(m.cost_usd), 0) from public.tango_messages m where m.created_at >= date_trunc('month', now()))
  + (select coalesce(sum(v.image_cost_usd), 0) from public.tm_visions v where v.rendered_at >= date_trunc('month', now()))
$$;
revoke all on function private.ai_spend_this_month() from public;
grant execute on function private.ai_spend_this_month() to service_role;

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
    private.ai_spend_this_month()
$$;

-- Picture renders today (Chile time) and spend this month, for the Edge Function.
create function public.image_quota(p_user uuid)
returns table (renders_today integer, spent_this_month numeric)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from public.tm_visions v
      where v.user_id = p_user and v.rendered_at >=
        (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago')),
    private.ai_spend_this_month()
$$;
revoke all on function public.image_quota(uuid) from public, anon, authenticated;
grant execute on function public.image_quota(uuid) to service_role;

-- Latest visions for everyone, now with their pictures (paths inside the bucket). Still no user ids or emails.
drop function public.recent_visions(integer);
create function public.recent_visions(p_limit integer default 30)
returns table (id bigint, year text, content text, role text, city text, created_at timestamptz,
               image_status text, images jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.year, v.content, v.role, v.city, v.created_at, v.image_status,
         case when v.image_status = 'ready' then v.images end
  from public.tm_visions v
  where not v.hidden
  order by v.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60)
$$;
revoke all on function public.recent_visions(integer) from public;
grant execute on function public.recent_visions(integer) to anon, authenticated, service_role;
