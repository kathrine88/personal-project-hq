-- Apply only after approval, to a backend with Coming Up delivery installed.
begin;

alter table public.hq_coming_up drop constraint hq_coming_reminder_schedule_valid;
alter table public.hq_coming_up add constraint hq_coming_reminder_schedule_valid
 check (reminder_schedule in ('none','day','before1','before7','both','before7and1'));

-- Update existing birthday preferences without changing other annual events.
update public.hq_coming_up
set reminder_schedule='before7and1'
where kind='event' and repeat_rule='yearly' and reminder_schedule='both'
  and title ilike '%birthday%';

CREATE OR REPLACE FUNCTION public.hq_coming_alert_dates(p_anchor date, p_rule text, p_schedule text, p_index integer)
 RETURNS TABLE(event_date date, alert_kind text, due_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE STRICT
 SET search_path TO ''
AS $function$
declare d date;
begin
 d:=public.hq_coming_occurrence_date(p_anchor,p_rule,p_index);
 if d is null or p_schedule='none' then return;end if;
 if p_schedule not in ('day','before1','before7','both','before7and1') then raise exception 'Invalid reminder schedule';end if;
 if p_schedule in ('before7','both','before7and1') then
  event_date:=d;alert_kind:='week_before';due_at:=((d-7)+time '09:00') at time zone 'Europe/London';return next;
 end if;
 if p_schedule in ('before1','before7and1') then
  event_date:=d;alert_kind:='day_before';due_at:=((d-1)+time '09:00') at time zone 'Europe/London';return next;
 end if;
 if p_schedule in ('day','both') then
  event_date:=d;alert_kind:='on_day';due_at:=(d+time '09:00') at time zone 'Europe/London';return next;
 end if;
end $function$;
CREATE OR REPLACE FUNCTION public.hq_push_begin(p_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d hq_push_private.deliveries; s hq_push_private.devices; notification_title text; notification_body text;
begin
 select * into d from hq_push_private.deliveries where id=p_id for update;
 if d.id is null or d.state<>'claimed' or d.token is distinct from p_token or d.claimed_at<now()-interval '60 seconds' then return null;end if;
 select * into s from hq_push_private.devices where id=d.device_id for update;
 if not s.enabled or s.subscription is null or (d.occurrence_id is not null and not hq_push_private.eligible(d.occurrence_id,s.id)) or (d.coming_alert_id is not null and not hq_push_private.coming_eligible(d.coming_alert_id,s.id)) then
  update hq_push_private.deliveries set state='skipped',finished_at=clock_timestamp() where id=p_id;return null;
 end if;
 update hq_push_private.deliveries set state='sending',attempts=attempts+1,claimed_at=clock_timestamp(),device_updated_at=s.updated_at where id=p_id;
 if d.occurrence_id is not null then
  select o.title,r.notes into notification_title,notification_body
  from public.hq_reminder_occurrences o
  join public.hq_reminders r on r.id=o.reminder_id and r.owner_id=o.owner_id
  where o.id=d.occurrence_id and o.owner_id=s.owner_id;
 elsif d.coming_alert_id is not null then
  select c.title, concat_ws(' · ',case a.alert_kind
    when 'week_before' then 'In one week'
    when 'day_before' then 'Tomorrow'
    else 'Today' end, to_char(a.event_date,'FMDD Mon YYYY'),nullif(c.notes,''))
  into notification_title,notification_body
  from hq_push_private.coming_alerts a
  join public.hq_coming_up c on c.id=a.plan_id and c.owner_id=a.owner_id
  where a.id=d.coming_alert_id and a.owner_id=s.owner_id;
 end if;
 return jsonb_build_object('title',left(notification_title,120),'body',left(notification_body,240),'subscription',s.subscription,'vapid_key',s.vapid_key,'occurrence_id',d.occurrence_id,'coming_alert_id',d.coming_alert_id);
end $function$;
revoke execute on function public.hq_push_begin(uuid,uuid) from public, anon, authenticated;
grant execute on function public.hq_push_begin(uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.hq_coming_change(p_id uuid, p_version integer, p_action text, p_values jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_owner uuid:=auth.uid();c public.hq_coming_up;t public.test_tasks;
  v_old_task bigint;v_task bigint;v_kind text;v_title text;v_notes text;
  v_date date;v_end date;v_time time(0);v_all_day boolean;v_repeat text;v_schedule text;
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
    insert into public.hq_coming_up(id,kind,task_id,title,notes,start_date,end_date,start_time,all_day,repeat_rule,reminder_schedule)
      values(p_id,v_kind,v_task,case when v_kind='event' then v_title else null end,v_notes,case when v_kind='event' then v_date else null end,case when v_kind='event' then v_end else null end,v_time,v_all_day,v_repeat,v_schedule) returning * into c;
  else
    update public.hq_coming_up set kind=v_kind,task_id=v_task,title=case when v_kind='event' then v_title else null end,notes=v_notes,
      start_date=case when v_kind='event' then v_date else null end,end_date=case when v_kind='event' then v_end else null end,start_time=v_time,all_day=v_all_day,repeat_rule=v_repeat,reminder_schedule=v_schedule
      where id=p_id and owner_id=v_owner returning * into c;
  end if;
  return jsonb_build_object('entry_id',p_id,'entry',to_jsonb(c),'task',case when v_task is not null then to_jsonb(t) else null end,'removed_task_id',case when v_old_task is distinct from v_task then v_old_task else null end);
end;
$function$;

CREATE OR REPLACE FUNCTION hq_push_private.materialize_coming_alerts(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c record; n integer; d date; a record; total integer:=0;
begin
 -- Run only from the trusted delivery worker; no browser-accessible RPC.
 for c in select id,owner_id,start_date,repeat_rule,reminder_schedule from public.hq_coming_up
  where kind='event' and start_date is not null and reminder_schedule<>'none'
 loop
  -- Generate only a short window near delivery; index bounded to avoid huge loops.
  if c.repeat_rule='daily' then
   n:=greatest(0,((p_now at time zone 'Europe/London')::date-c.start_date)-8);
  elsif c.repeat_rule='weekly' then
   n:=greatest(0,(((p_now at time zone 'Europe/London')::date-c.start_date)/7)-2);
  elsif c.repeat_rule='monthly' then
   n:=greatest(0,((extract(year from p_now at time zone 'Europe/London')::int-extract(year from c.start_date)::int)*12+
      extract(month from p_now at time zone 'Europe/London')::int-extract(month from c.start_date)::int)-2);
  elsif c.repeat_rule='yearly' then
   n:=greatest(0,extract(year from p_now at time zone 'Europe/London')::int-extract(year from c.start_date)::int-1);
  else n:=0;end if;
  for i in n..least(n+24,100000) loop
   for a in select * from public.hq_coming_alert_dates(c.start_date,c.repeat_rule,c.reminder_schedule,i) loop
    if a.due_at between p_now-interval '2 hours' and p_now+interval '8 days' then
     insert into hq_push_private.coming_alerts(plan_id,owner_id,event_date,alert_kind,due_at)
      values(c.id,c.owner_id,a.event_date,a.alert_kind,a.due_at)
      on conflict(plan_id,event_date,alert_kind) do update set due_at=excluded.due_at
      where hq_push_private.coming_alerts.due_at is distinct from excluded.due_at;
     total:=total+1;
    end if;
   end loop;
   exit when c.repeat_rule='never';
  end loop;
 end loop;
 return total;
end $function$;

CREATE OR REPLACE FUNCTION hq_push_private.coming_eligible(p_alert uuid, p_device uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select exists(
 select 1 from hq_push_private.coming_alerts a
 join public.hq_coming_up c on c.id=a.plan_id and c.owner_id=a.owner_id
 join hq_push_private.devices s on s.id=p_device and s.owner_id=a.owner_id
 where a.id=p_alert and s.enabled and c.kind='event' and c.reminder_schedule<>'none'
 and a.due_at between greatest(s.enabled_since,now()-interval '2 hours') and now()
 and exists(
  select 1 from public.hq_coming_alert_dates(c.start_date,c.repeat_rule,c.reminder_schedule,
   case when c.repeat_rule='never' then 0
   when c.repeat_rule='daily' then a.event_date-c.start_date
   when c.repeat_rule='weekly' then (a.event_date-c.start_date)/7
   when c.repeat_rule='monthly' then (extract(year from a.event_date)::int-extract(year from c.start_date)::int)*12+extract(month from a.event_date)::int-extract(month from c.start_date)::int
   else extract(year from a.event_date)::int-extract(year from c.start_date)::int end
  ) x where x.event_date=a.event_date and x.alert_kind=a.alert_kind and x.due_at=a.due_at
 )
);
$function$;

CREATE OR REPLACE FUNCTION public.hq_push_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 -- A crashed request after sending is ambiguous: NEVER replay it automatically.
 update hq_push_private.deliveries set state='unknown',finished_at=now() where state='sending' and claimed_at<now()-interval '2 minutes';
 insert into hq_push_private.deliveries(occurrence_id,device_id)
 select o.id,s.id from public.hq_reminder_occurrences o join hq_push_private.devices s on s.owner_id=o.owner_id and s.enabled
 where o.status='pending' and o.due_at between greatest(s.enabled_since,now()-interval '15 minutes') and now()
  and hq_push_private.eligible(o.id,s.id)
  and not exists(select 1 from hq_push_private.deliveries d where d.occurrence_id=o.id and d.device_id=s.id)
 order by o.due_at,o.id,s.id limit 100 on conflict do nothing;
 insert into hq_push_private.deliveries(coming_alert_id,device_id)
 select a.id,s.id from hq_push_private.coming_alerts a
 join hq_push_private.devices s on s.owner_id=a.owner_id and s.enabled
 where a.due_at between greatest(s.enabled_since,now()-interval '2 hours') and now()
 and hq_push_private.coming_eligible(a.id,s.id)
 and not exists(select 1 from hq_push_private.deliveries d where d.coming_alert_id=a.id and d.device_id=s.id)
 order by a.due_at,a.id,s.id limit 100 on conflict do nothing;
 with candidates as (
  select id from hq_push_private.deliveries
  where (occurrence_id is not null or coming_alert_id is not null) and attempts<3 and
   ((state in ('ready','retry') and next_attempt_at<=now()) or (state='claimed' and claimed_at<now()-interval '2 minutes'))
  order by next_attempt_at,id for update skip locked limit 20
 ), claimed as (
  update hq_push_private.deliveries d set state='claimed',token=gen_random_uuid(),claimed_at=clock_timestamp()
  from candidates c where d.id=c.id returning d.id,d.token
 ) select coalesce(jsonb_agg(to_jsonb(claimed)),'[]'::jsonb) into result from claimed;
 return result;
end $function$;

-- Keep generated reviews and reflections. Pause both existing jobs.
select cron.alter_job(jobid, active := false)
from cron.job
where jobname in ('hq-weekly-review-sunday-local-19','hq-weekly-review-push-sunday-local-19')
  and active;

commit;
