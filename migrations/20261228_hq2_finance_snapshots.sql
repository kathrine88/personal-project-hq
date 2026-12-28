-- Fresh totals and planning lists for HQ 2.0. No historical financial records,
-- project purchases or planner records are migrated, deleted or overwritten.
begin;
create table public.hq2_finance_snapshots (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_key text not null check(account_key in ('overdraft','credit_card','project_fund','savings','house')),
  balance_pence integer not null check(balance_pence between 0 and 999999999),
  baseline_pence integer check(baseline_pence between 0 and 999999999),
  target_pence integer check(target_pence between 1 and 999999999),
  created_at timestamptz not null default now(),
  check ((account_key in ('overdraft','credit_card') and target_pence is null and baseline_pence is not null)
      or (account_key in ('project_fund','savings','house') and baseline_pence is null))
);
create index hq2_finance_snapshot_owner_account_date on public.hq2_finance_snapshots(owner_id, account_key, created_at desc);
create table public.hq2_finance_items (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check(kind in ('selfcare','wishlist','house')),
  title text not null check(length(trim(title)) between 1 and 200),
  notes text not null default '' check(length(notes)<=2000),
  status text not null default 'planned' check(status in ('planned','done','archived')),
  estimated_pence integer check(estimated_pence between 0 and 999999999),
  version integer not null default 1 check(version>=1),
  created_at timestamptz not null default now()
);
create index hq2_finance_items_owner_kind on public.hq2_finance_items(owner_id,kind);
alter table public.hq2_finance_snapshots enable row level security;
alter table public.hq2_finance_items enable row level security;
revoke all on public.hq2_finance_snapshots, public.hq2_finance_items from public, anon, authenticated;
grant select, insert on public.hq2_finance_snapshots to authenticated;
grant select, insert, update on public.hq2_finance_items to authenticated;
create policy "Read own totals" on public.hq2_finance_snapshots for select to authenticated using ((select auth.uid())=owner_id);
create policy "Record own totals" on public.hq2_finance_snapshots for insert to authenticated with check ((select auth.uid())=owner_id);
create policy "Read own plans" on public.hq2_finance_items for select to authenticated using ((select auth.uid())=owner_id);
create policy "Create own plans" on public.hq2_finance_items for insert to authenticated with check ((select auth.uid())=owner_id);
create policy "Update own plans" on public.hq2_finance_items for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
commit;
