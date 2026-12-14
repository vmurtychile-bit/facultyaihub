-- The Time Machine timeline starts in 2027 (Vik, 14 Dec 2026): visions can be saved for that year too.

alter table public.tm_visions drop constraint tm_visions_year_check;
alter table public.tm_visions
  add constraint tm_visions_year_check check (year in ('2026', '2027', '2030', '2035', '2040', '2050'));
