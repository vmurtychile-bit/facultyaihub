-- Fix: comments posted from the website got no author name.
-- talk_fill_author() runs as its owner (SECURITY DEFINER), so current_user was never 'authenticated'. The role of
-- the request comes from the user's token instead: auth.role() is 'authenticated' or 'anon' for the website,
-- 'service_role' for the Edge Functions, and empty for the SQL editor.

create or replace function public.talk_fill_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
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
