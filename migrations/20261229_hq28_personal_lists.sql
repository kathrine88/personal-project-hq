begin;
-- Independent reference routine and private checklist; no planner or health-log writes.
create table public.hq2_personal_items (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('routine','care_goal')),
 title text not null check (char_length(btrim(title)) between 1 and 160),
 notes text not null default '' check (char_length(notes)<=1000),
 weekday smallint,
 period text,
 category text,
 completed boolean not null default false,
 created_at timestamptz not null default now(),
 constraint personal_item_shape check (
  (kind='routine' and weekday is not null and weekday between 1 and 7
   and period is not null and period in ('morning','afternoon','evening','anytime')
   and category is not null and category in ('housework','movement','selfcare','money','projects','work','other')
   and not completed)
  or (kind='care_goal' and weekday is null and period is null and category is null)
 )
);
create index hq2_personal_items_owner_kind on public.hq2_personal_items(owner_id,kind,created_at,id);
alter table public.hq2_personal_items enable row level security;
revoke all on public.hq2_personal_items from public,anon,authenticated;
grant select,insert,update,delete on public.hq2_personal_items to authenticated;
create policy personal_items_own on public.hq2_personal_items for all to authenticated
 using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
notify pgrst,'reload schema';
commit;
