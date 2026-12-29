-- A focused task-completion operation. No existing data, phases, notes, task
-- options, links or purchases are migrated. Existing completion triggers remain.
begin;
create function public.hq_project_set_completion(p_project text,p_key text,p_completed boolean,p_expected boolean)
returns boolean language plpgsql volatile security invoker set search_path='' as $$
declare
  v_owner uuid:=auth.uid();
  v_task public.hq_project_workspace_tasks%rowtype;
  v_current boolean;
  v_locked public.hq_project_workspace_tasks%rowtype;
begin
  if v_owner is null then raise exception 'Sign in to complete tasks' using errcode='42501'; end if;
  if p_key is null or p_project is null or p_completed is null or p_expected is null then
    raise exception 'Invalid completion request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text||':'||p_project,0));
  select * into v_task from public.hq_project_workspace_tasks
    where owner_id=v_owner and project=p_project and key=p_key;
  if not found then raise exception 'Task changed or was removed. Reload the project'; end if;
  -- Lock the planner row first when present, matching planner-driven sync.
  if v_task.planner_id is not null then
    perform 1 from public.test_tasks where id=v_task.planner_id and owner_id=v_owner and project=p_project for update;
    if not found then raise exception 'Task changed or was removed. Reload the project'; end if;
  end if;
  if v_task.milestone_id is not null then
    perform 1 from public.hq_project_milestones where id=v_task.milestone_id and owner_id=v_owner and project=p_project for update;
    if not found then raise exception 'Task changed or was removed. Reload the project'; end if;
  end if;
  select * into v_locked from public.hq_project_workspace_tasks
    where owner_id=v_owner and project=p_project and key=p_key;
  if not found or v_locked.completed is distinct from p_expected
    or v_locked.planner_id is distinct from v_task.planner_id or v_locked.milestone_id is distinct from v_task.milestone_id then
    raise exception 'Task completion changed elsewhere. Reload before trying again.' using errcode='40001';
  end if;
  -- Planner first: existing explicit-link triggers synchronise its milestone.
  -- The second update also covers older unambiguously paired milestones.
  if v_task.planner_id is not null then
    update public.test_tasks set completed=p_completed
    where id=v_task.planner_id and owner_id=v_owner and project=p_project and completed is distinct from p_completed;
  end if;
  if v_task.milestone_id is not null then
    update public.hq_project_milestones set completed=p_completed
    where id=v_task.milestone_id and owner_id=v_owner and project=p_project and completed is distinct from p_completed;
  end if;
  select completed into v_current from public.hq_project_workspace_tasks
    where owner_id=v_owner and project=p_project and key=p_key;
  if not found or v_current is distinct from p_completed then raise exception 'Could not confirm task completion'; end if;
  return v_current;
end;
$$;
revoke all on function public.hq_project_set_completion(text,text,boolean,boolean) from public,anon;
grant execute on function public.hq_project_set_completion(text,text,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
