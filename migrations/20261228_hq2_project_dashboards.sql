-- HQ 2.0: user-owned dashboard layouts only. No existing project,
-- planner, purchase, finance, source or wellbeing records are changed.
begin;
create table public.hq_project_dashboard_layouts (
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  project text not null check (project in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')),
  scope text not null check(scope = 'all' or (project = 'Home Projects' and (scope = 'command' or scope ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'))),
  cards jsonb not null check(jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) between 1 and 20 and octet_length(cards::text) <= 24000),
  updated_at timestamptz not null default now(),
  primary key (owner_id,project,scope)
);
alter table public.hq_project_dashboard_layouts enable row level security;
revoke all on public.hq_project_dashboard_layouts from public, anon, authenticated;
grant select, insert, update on public.hq_project_dashboard_layouts to authenticated;
create policy "Owner reads dashboard layouts" on public.hq_project_dashboard_layouts for select to authenticated using ((select auth.uid())=owner_id);
create policy "Owner creates dashboard layouts" on public.hq_project_dashboard_layouts for insert to authenticated with check ((select auth.uid())=owner_id);
create policy "Owner updates dashboard layouts" on public.hq_project_dashboard_layouts for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
commit;
