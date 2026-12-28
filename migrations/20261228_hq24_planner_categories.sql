-- Categories are display metadata: no planner dates, routines, tasks or tags are rewritten.
begin;
alter table public.hq_routines add column planner_category text
  check (planner_category in ('Garden','Self care','Health & fitness','General project','Other'));
alter table public.hq_coming_up add column planner_category text
  check (planner_category is null or (planner_category in ('Garden','Self care','Health & fitness','General project','Other') and kind='todo'));
CREATE OR REPLACE FUNCTION public.hq_coming_change(p_id uuid, p_version integer, p_action text, p_values jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_owner uuid:=auth.uid();c public.hq_coming_up;t public.test_tasks;
  v_old_task bigint;v_task bigint;v_kind text;v_title text;v_notes text;
  v_date date;v_end date;v_time time(0);v_all_day boolean;v_repeat text;v_schedule text;v_category text;
begin
  if v_owner is null then raise exception 'Please sign in.' using errcode='42501';end if;
  if p_id is null then raise exception 'Missing plan ID.';end if;
  perform pg_advisory_xact_lock(hashtextextended('coming:'||v_owner::text,0));
  -- Match the existing task-update -> plan-update lock order to avoid deadlocks.
  select task_id into v_old_task from public.hq_coming_up where id=p_id and owner_id=v_owner;
  if v_old_task is not null then perform 1 from public.test_tasks where id=v_old_task and owner_id=v_owner for update;end if;
  select * into c from public.hq_coming_up where id=p_id and owner_id=v_owner for update;
  if c.id is not null then
    if p_version is distinct from c.version then raise exception 'This plan changed. Reload before editing.' using errcode='40001';end if;
  elsif p_version is not null or p_action='delete' then raise exception 'This plan was deleted. Reload.' using errcode='40001';end if;
  if p_action='delete' then
    delete from public.hq_coming_up where id=p_id and owner_id=v_owner;
    return jsonb_build_object('entry_id',p_id,'entry',null,'task',null,'removed_task_id',v_old_task);
  end if;
  if p_action is distinct from 'save' or jsonb_typeof(p_values) is distinct from 'object' then raise exception 'Unknown plan action.';end if;
  v_kind:=p_values->>'kind';v_title:=btrim(p_values->>'title');v_notes:=coalesce(p_values->>'notes','');
  if v_kind is null or v_kind not in ('event','todo') or v_title is null or length(v_title) not between 1 and 500 or length(v_notes)>5000 then raise exception 'Choose a type and a title of 1–500 characters; notes must be under 5,001 characters.';end if;
  -- A stale app that omits the category keeps the existing value. Events always use oxblood.
  v_category:=case when v_kind='event' then null when p_values ? 'planner_category' then nullif(p_values->>'planner_category','') else c.planner_category end;
  if v_category is not null and v_category not in ('Garden','Self care','Health & fitness','General project','Other') then raise exception 'Choose a valid planner category.';end if;
  v_date:=nullif(p_values->>'start_date','')::date;v_end:=nullif(p_values->>'end_date','')::date;
  v_repeat:=coalesce(p_values->>'repeat_rule','never');v_schedule:=coalesce(p_values->>'reminder_schedule','none');
  if v_repeat not in ('never','daily','weekly','monthly','yearly') or v_schedule not in ('none','day','before1','before7','both','before7and1') then raise exception 'Invalid recurrence setting.';end if;
  if v_repeat<>'never' and (v_kind<>'event' or v_date is null or v_end is not null) then raise exception 'Repeating events require a date and no end date.';end if;
  v_all_day:=coalesce((p_values->>'all_day')::boolean,true);v_time:=nullif(p_values->>'start_time','')::time(0);
  if v_date is not null and (v_date<date '0001-01-01' or v_date>date '9999-12-31') then raise exception 'Choose a finite calendar date.';end if;
  if v_date is null then v_time:=null;v_all_day:=true;end if;
  if v_kind='todo' then
    if v_end is not null then raise exception 'To-dos use one scheduled date.';end if;
    if c.task_id is not null then
      update public.test_tasks set task=v_title,scheduled_date=v_date where id=c.task_id and owner_id=v_owner and project is null returning * into t;
      if not found then raise exception 'Task not found.';end if;
    else insert into public.test_tasks(project,task,completed,scheduled_date) values(null,v_title,false,v_date) returning * into t;end if;
    v_task:=t.id;
  end if;
  if c.id is null then
    insert into public.hq_coming_up(id,kind,task_id,title,notes,start_date,end_date,start_time,all_day,repeat_rule,reminder_schedule,planner_category)
      values(p_id,v_kind,v_task,case when v_kind='event' then v_title else null end,v_notes,case when v_kind='event' then v_date else null end,case when v_kind='event' then v_end else null end,v_time,v_all_day,v_repeat,v_schedule,v_category) returning * into c;
  else
    update public.hq_coming_up set kind=v_kind,task_id=v_task,title=case when v_kind='event' then v_title else null end,notes=v_notes,
      start_date=case when v_kind='event' then v_date else null end,end_date=case when v_kind='event' then v_end else null end,start_time=v_time,all_day=v_all_day,repeat_rule=v_repeat,reminder_schedule=v_schedule,planner_category=v_category
      where id=p_id and owner_id=v_owner returning * into c;
  end if;
  return jsonb_build_object('entry_id',p_id,'entry',to_jsonb(c),'task',case when v_task is not null then to_jsonb(t) else null end,'removed_task_id',case when v_old_task is distinct from v_task then v_old_task else null end);
end;
$function$
;
notify pgrst,'reload schema';
commit;

