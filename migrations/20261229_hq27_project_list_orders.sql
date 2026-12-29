-- Personal ordering of existing project journal rows; never modifies underlying items.
create table public.hq_project_list_orders (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project text not null check (project in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')),
  kind text not null check (kind in ('tasks','shopping')),
  group_key text not null check (char_length(group_key) between 1 and 512),
  item_keys text[] not null check (cardinality(item_keys) <= 2000 and array_position(item_keys,null) is null),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id,project,kind,group_key)
);
alter table public.hq_project_list_orders enable row level security;
revoke all on public.hq_project_list_orders from public, anon, authenticated;
grant select,insert,update on public.hq_project_list_orders to authenticated;
create policy "Read own project list orders" on public.hq_project_list_orders for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Create own project list orders" on public.hq_project_list_orders for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Update own project list orders" on public.hq_project_list_orders for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
notify pgrst, 'reload schema';
