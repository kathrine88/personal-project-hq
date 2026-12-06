-- Apply once in the SQL Editor after approval, before publishing the frontend.
begin;

alter table public.hq_project_sections add column archived boolean not null default false;
alter table public.test_tasks
  add column project_phase_id uuid,
  add constraint hq_planner_phase_scope foreign key (project_phase_id,owner_id,project)
    references public.hq_project_sections (id,owner_id,project) on delete set null (project_phase_id),
  add constraint hq_planner_phase_requires_project check (project_phase_id is null or project is not null);

alter table public.hq_money_purchases
  add column project_phase_id uuid,
  add column phase_assigned boolean not null default false,
  add column optional boolean not null default false,
  add constraint hq_purchase_phase_scope foreign key (project_phase_id,owner_id,project)
    references public.hq_project_sections (id,owner_id,project) on delete set null (project_phase_id),
  drop constraint hq_money_purchases_status_check,
  drop constraint hq_money_purchases_check,
  add constraint hq_money_purchases_status_check check (status in ('planned','purchased','owned','deferred','cancelled')),
  add constraint hq_money_purchases_actual_status check (
    (status='purchased' and actual_pence is not null) or
    (status<>'purchased' and actual_pence is null)
  );
alter table public.hq_money_purchases add constraint hq_purchase_project_owner_key unique (id,owner_id,project);

create table public.hq_project_settings (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project text not null check (project in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')),
  archived boolean not null default false,
  primary key (owner_id,project)
);

create table public.hq_project_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project text not null check (project in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')),
  kind text not null check (kind in ('measurements','inventory','decisions','notes')),
  phase_id uuid,
  title text not null check (length(btrim(title)) between 1 and 500),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  details jsonb not null default '{}' check (jsonb_typeof(details)='object' and length(details::text)<=30000),
  status text not null default 'pending' check (status in ('pending','complete','deferred','cancelled')),
  optional boolean not null default false,
  purchase_id uuid check (purchase_id is null or kind='inventory'),
  version integer not null default 1 check (version>0),
  foreign key (phase_id,owner_id,project) references public.hq_project_sections (id,owner_id,project) on delete set null (phase_id),
  foreign key (purchase_id,owner_id,project) references public.hq_money_purchases (id,owner_id,project) on delete set null (purchase_id),
  check (kind<>'measurements' or status<>'complete' or
    (coalesce(length(btrim(details->>'dimensions')),0)>0 and
     coalesce(length(btrim(details->>'values')),0)>0 and coalesce(length(btrim(details->>'units')),0)>0)),
  check (kind<>'decisions' or status<>'complete' or coalesce(length(btrim(details->>'final')),0)>0)
);
create index hq_project_records_scope on public.hq_project_records(owner_id,project,kind);

create table public.hq_project_task_options (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  planner_id bigint,
  milestone_id uuid references public.hq_project_milestones(id) on delete cascade,
  state text not null default 'ready' check (state in ('ready','blocked','deferred','cancelled')),
  minutes integer check (minutes between 1 and 10080),
  weather text not null default 'any' check (weather in ('any','indoor','outdoor','dry')),
  tags text[] not null default '{}' check (cardinality(tags)<=20),
  dependencies text[] not null default '{}' check (cardinality(dependencies)<=50),
  optional boolean not null default false,
  check (num_nonnulls(planner_id,milestone_id)=1),
  foreign key (planner_id,owner_id) references public.test_tasks(id,owner_id) on delete cascade,
  unique (planner_id),
  unique (milestone_id)
);
create index hq_project_task_options_owner on public.hq_project_task_options(owner_id);

alter table public.hq_project_settings enable row level security;
alter table public.hq_project_records enable row level security;
alter table public.hq_project_task_options enable row level security;

create policy hq_own_project_settings on public.hq_project_settings for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy hq_own_project_records on public.hq_project_records for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy hq_own_project_task_options on public.hq_project_task_options for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()) and
    (milestone_id is null or exists (select 1 from public.hq_project_milestones m
      where m.id=milestone_id and m.owner_id=(select auth.uid()))));

revoke all on public.hq_project_settings,public.hq_project_records,public.hq_project_task_options from public,anon;
grant select,insert,update on public.hq_project_settings,public.hq_project_records,public.hq_project_task_options to authenticated;

-- Linked milestones retain their phase, resources and identity. Planner rows
-- supply their current completion, title and date. Unlinked planner rows appear once.
create view public.hq_project_workspace_tasks with (security_invoker=true) as
  select m.owner_id,m.project,'milestone:'||m.id as key,m.id as milestone_id,t.id as planner_id,
    m.section_id as phase_id,coalesce(t.task,m.name) as title,coalesce(t.completed,m.completed,false) as completed,
    t.scheduled_date,o.state,o.minutes,o.weather,o.tags,o.dependencies,o.optional,m.position
  from public.hq_project_milestones m
  left join public.hq_project_planner_links l on l.milestone_id=m.id and l.owner_id=m.owner_id
  left join public.test_tasks t on t.id=l.planner_task_id and t.owner_id=m.owner_id and t.project=m.project
  left join public.hq_project_task_options o on o.milestone_id=m.id and o.owner_id=m.owner_id
  union all
  select t.owner_id,t.project,'task:'||t.id,null::uuid,t.id,t.project_phase_id,t.task,
    coalesce(t.completed,false),t.scheduled_date,o.state,o.minutes,o.weather,o.tags,o.dependencies,o.optional,null::integer
  from public.test_tasks t
  left join public.hq_project_task_options o on o.planner_id=t.id and o.owner_id=t.owner_id
  where t.project is not null and not exists (
    select 1 from public.hq_project_planner_links l
    join public.hq_project_milestones m on m.id=l.milestone_id and m.owner_id=l.owner_id
    where l.planner_task_id=t.id and l.owner_id=t.owner_id and m.project=t.project
  );
revoke all on public.hq_project_workspace_tasks from public,anon;
grant select on public.hq_project_workspace_tasks to authenticated;

create function public.hq_project_workspace(p_project text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'archived',coalesce((select archived from public.hq_project_settings where owner_id=(select auth.uid()) and project=p_project),false),
    'phases',coalesce((select jsonb_agg(to_jsonb(s) - 'owner_id' order by position,id) from public.hq_project_sections s
      where s.owner_id=(select auth.uid()) and project=p_project),'[]'::jsonb),
    'tasks',coalesce((select jsonb_agg(to_jsonb(t) - 'owner_id' order by position nulls last,title,key) from public.hq_project_workspace_tasks t
      where t.owner_id=(select auth.uid()) and project=p_project),'[]'::jsonb),
    'shopping',coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' order by item,id) from public.hq_money_purchases p
      where p.owner_id=(select auth.uid()) and project=p_project),'[]'::jsonb),
    'records',coalesce((select jsonb_agg(to_jsonb(r) - 'owner_id' order by title,id) from public.hq_project_records r
      where r.owner_id=(select auth.uid()) and project=p_project),'[]'::jsonb)
  );
$$;

-- All writes to a task and its options succeed together. Reuse the existing
-- planner link only for old milestone records. New tasks already are planner rows.
create function public.hq_project_save_task(p_project text,p_key text,p_values jsonb,p_request uuid)
returns text language plpgsql volatile security invoker set search_path='' as $$
declare
  v_owner uuid := auth.uid();
  v_task public.hq_project_workspace_tasks%rowtype;
  v_phase uuid := nullif(p_values->>'phase_id','')::uuid;
  v_title text := btrim(p_values->>'title');
  v_date date := nullif(p_values->>'scheduled_date','')::date;
  v_completed boolean := coalesce((p_values->>'completed')::boolean,false);
  v_state text := coalesce(p_values->>'state','ready');
  v_dependencies text[] := array(select jsonb_array_elements_text(coalesce(p_values->'dependencies','[]')));
  v_tags text[] := array(select jsonb_array_elements_text(coalesce(p_values->'tags','[]')));
  v_planner bigint;
  v_existing uuid;
  v_key text := p_key;
begin
  if v_owner is null then raise exception 'Sign in to save tasks'; end if;
  if p_project is null or p_project not in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')
     or v_title is null or length(v_title) not between 1 and 500 or p_request is null then
    raise exception 'Enter a valid project and task name';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_project,0));
  if p_key is null then
    select o.id,'task:'||t.id into v_existing,v_key
    from public.hq_project_task_options o join public.test_tasks t on t.id=o.planner_id and t.owner_id=o.owner_id
    where o.id=p_request and o.owner_id=v_owner and t.project=p_project;
    if v_existing is not null then return v_key; end if;
  else
    select * into v_task from public.hq_project_workspace_tasks where owner_id=v_owner and project=p_project and key=p_key;
    if not found then raise exception 'Task changed or was removed. Reload the project'; end if;
  end if;
  if v_phase is not null and not exists (
    select 1 from public.hq_project_sections where id=v_phase and owner_id=v_owner and project=p_project
  ) then raise exception 'Choose a phase in this project'; end if;
  if v_task.milestone_id is not null and v_phase is null then raise exception 'Choose a phase for this existing milestone'; end if;
  if exists (select 1 from unnest(v_dependencies) d(key) where d.key is distinct from v_key and not exists (
    select 1 from public.hq_project_workspace_tasks w where w.owner_id=v_owner and w.project=p_project and w.key=d.key
  )) then raise exception 'Each dependency must be a task in this project'; end if;
  if v_key is not null and exists (
    with recursive chain(key) as (
      select unnest(v_dependencies)
      union
      select unnest(w.dependencies) from chain c join public.hq_project_workspace_tasks w
        on w.key=c.key and w.owner_id=v_owner and w.project=p_project
    ) select 1 from chain where key=v_key
  ) then raise exception 'This dependency would create a loop'; end if;

  if v_task.milestone_id is not null then
    update public.hq_project_milestones set section_id=v_phase,name=v_title,completed=v_completed,
      position=case when section_id=v_phase then position
        else coalesce((select max(position)+1 from public.hq_project_milestones
          where owner_id=v_owner and section_id=v_phase),0) end
    where id=v_task.milestone_id and owner_id=v_owner;
    if v_task.planner_id is not null then
      update public.test_tasks set task=v_title,completed=v_completed,scheduled_date=v_date
      where id=v_task.planner_id and owner_id=v_owner and project=p_project;
    elsif v_date is not null then
      perform public.hq_schedule_project_task(v_task.milestone_id,v_date);
    end if;
  elsif p_key is null then
    insert into public.test_tasks(owner_id,project,task,completed,scheduled_date,project_phase_id)
      values(v_owner,p_project,v_title,v_completed,v_date,v_phase) returning id into v_planner;
    v_key := 'task:'||v_planner;
  else
    v_planner := v_task.planner_id;
    update public.test_tasks set task=v_title,completed=v_completed,scheduled_date=v_date,project_phase_id=v_phase
    where id=v_planner and owner_id=v_owner and project=p_project;
  end if;

  select id into v_existing from public.hq_project_task_options
    where owner_id=v_owner and (planner_id=v_planner or milestone_id=v_task.milestone_id);
  insert into public.hq_project_task_options(id,owner_id,planner_id,milestone_id,state,minutes,weather,tags,dependencies,optional)
  values (coalesce(v_existing,case when p_key is null then p_request else gen_random_uuid() end),v_owner,v_planner,v_task.milestone_id,
    v_state,(p_values->>'minutes')::integer,coalesce(p_values->>'weather','any'),v_tags,v_dependencies,
    coalesce((p_values->>'optional')::boolean,false))
  on conflict (id) do update set state=excluded.state,minutes=excluded.minutes,weather=excluded.weather,
    tags=excluded.tags,dependencies=excluded.dependencies,optional=excluded.optional;
  return v_key;
end;
$$;

revoke all on function public.hq_project_workspace(text),public.hq_project_save_task(text,text,jsonb,uuid) from public,anon;
grant execute on function public.hq_project_workspace(text),public.hq_project_save_task(text,text,jsonb,uuid) to authenticated;
commit;
