-- Apply after approval, after PROJECTS_PHASE_2.sql.
-- Display a matched Planner row and Project milestone once without changing either record.
begin;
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
    select 1 from pairs p where p.planner_id=t.id and p.owner_id=t.owner_id and p.project=t.project
  );
commit;
