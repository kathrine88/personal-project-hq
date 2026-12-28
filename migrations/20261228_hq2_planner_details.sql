-- Additive, owner-private metadata for existing planner identities.
-- No existing task, routine, event, purchase or finance tables are modified.
begin;
create table if not exists public.hq_planner_details (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_key text not null check (length(item_key) between 6 and 150 and item_key ~ '^(task:[0-9]+|routine:[0-9a-fA-F-]{36}:[0-9]{4}-[0-9]{2}-[0-9]{2}|event:[0-9a-fA-F-]{36}:[0-9]{4}-[0-9]{2}-[0-9]{2}|fitness:[0-9a-fA-F-]{36})$'),
  start_time time without time zone,
  end_time time without time zone,
  duration_minutes integer check (duration_minutes between 1 and 1440),
  colour text not null default 'auto' check (colour in ('auto','none','sage','beige','oxblood','terracotta','gold','taupe','ivory')),
  category text not null default '' check (length(category) <= 60),
  updated_at timestamptz not null default now(),
  primary key(owner_id,item_key),
  check (end_time is null or (start_time is not null and end_time > start_time))
);
alter table public.hq_planner_details enable row level security;
revoke all on public.hq_planner_details from public, anon, authenticated;
grant select, insert, update, delete on public.hq_planner_details to authenticated;
create policy "hq2 planner details: read own" on public.hq_planner_details for select to authenticated using ((select auth.uid())=owner_id);
create policy "hq2 planner details: insert own" on public.hq_planner_details for insert to authenticated with check ((select auth.uid())=owner_id);
create policy "hq2 planner details: update own" on public.hq_planner_details for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy "hq2 planner details: delete own" on public.hq_planner_details for delete to authenticated using ((select auth.uid())=owner_id);
commit;
