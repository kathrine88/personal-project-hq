-- Owner-only, read-only reset archive. No user records are changed by this migration.
begin;
create table public.hq_fresh_start_archive (
 batch_id uuid not null,
 owner_id uuid not null references auth.users(id) on delete cascade,
 archived_at timestamptz not null default now(),
 table_name text not null,
 row_count integer not null check(row_count>=0),
 records jsonb not null check(jsonb_typeof(records)='array' and jsonb_array_length(records)=row_count),
 primary key(owner_id,batch_id,table_name)
);
alter table public.hq_fresh_start_archive enable row level security;
revoke all on public.hq_fresh_start_archive from public,anon,authenticated;
grant select on public.hq_fresh_start_archive to authenticated;
create policy own_archive_read on public.hq_fresh_start_archive for select to authenticated
 using (owner_id=(select auth.uid()));
create table public.hq_fresh_start_planner_exclusions (
 owner_id uuid not null references auth.users(id) on delete cascade,
 planner_id bigint not null references public.test_tasks(id) on delete cascade,
 primary key(owner_id,planner_id)
);
alter table public.hq_fresh_start_planner_exclusions enable row level security;
revoke all on public.hq_fresh_start_planner_exclusions from public,anon,authenticated;
grant select on public.hq_fresh_start_planner_exclusions to authenticated;
create policy own_project_exclusions_read on public.hq_fresh_start_planner_exclusions for select to authenticated
 using (owner_id=(select auth.uid()));
create or replace view public.hq_project_workspace_tasks with (security_invoker=true) as
  with explicit_pairs as (
    select m.owner_id,m.project,m.id as milestone_id,t.id as planner_id
    from public.hq_project_planner_links l
    join public.hq_project_milestones m on m.id=l.milestone_id and m.owner_id=l.owner_id
    join public.test_tasks t on t.id=l.planner_task_id and t.owner_id=l.owner_id and t.project=m.project
  ), candidates as (
    select m.owner_id,m.project,m.id as milestone_id,t.id as planner_id,
      count(*) over (partition by m.owner_id,m.id) as planner_matches,
      count(*) over (partition by t.owner_id,t.id) as milestone_matches
    from public.hq_project_milestones m
    join public.test_tasks t on t.owner_id=m.owner_id and t.project=m.project
      and t.roadmap_source_id=m.roadmap_source_id
    where not exists (select 1 from public.hq_fresh_start_planner_exclusions x where x.owner_id=t.owner_id and x.planner_id=t.id)
  ), pairs as (
    select owner_id,project,milestone_id,planner_id from explicit_pairs
    union all
    select c.owner_id,c.project,c.milestone_id,c.planner_id
    from candidates c
    where c.planner_matches=1 and c.milestone_matches=1
      and not exists (
        select 1 from public.hq_project_planner_links l
        where l.owner_id=c.owner_id and (l.milestone_id=c.milestone_id or l.planner_task_id=c.planner_id)
      )
      -- Preserve Planner identities explicitly configured or used by Phase 2 dependencies.
      and not exists (
        select 1 from public.hq_project_task_options o
        where o.owner_id=c.owner_id and
          (o.planner_id=c.planner_id or ('task:'||c.planner_id)=any(o.dependencies))
      )
  )
  select m.owner_id,m.project,'milestone:'||m.id as key,m.id as milestone_id,t.id as planner_id,
    m.section_id as phase_id,coalesce(t.task,m.name) as title,coalesce(t.completed,m.completed,false) as completed,
    t.scheduled_date,o.state,o.minutes,o.weather,o.tags,o.dependencies,o.optional,m.position
  from public.hq_project_milestones m
  left join pairs p on p.milestone_id=m.id and p.owner_id=m.owner_id and p.project=m.project
  left join public.test_tasks t on t.id=p.planner_id and t.owner_id=m.owner_id and t.project=m.project
  left join public.hq_project_task_options o on o.milestone_id=m.id and o.owner_id=m.owner_id
  union all
  select t.owner_id,t.project,'task:'||t.id,null::uuid,t.id,t.project_phase_id,t.task,
    coalesce(t.completed,false),t.scheduled_date,o.state,o.minutes,o.weather,o.tags,o.dependencies,o.optional,null::integer
  from public.test_tasks t
  left join public.hq_project_task_options o on o.planner_id=t.id and o.owner_id=t.owner_id
  where t.project is not null and not exists (
    select 1 from public.hq_fresh_start_planner_exclusions x where x.owner_id=t.owner_id and x.planner_id=t.id
  ) and not exists (
    select 1 from pairs p where p.planner_id=t.id and p.owner_id=t.owner_id and p.project=t.project
  );
commit;
