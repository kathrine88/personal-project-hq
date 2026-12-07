import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { currentRoadmapWeek, watchRoadmapWeek } from '../js/roadmap-week.js';
import { fetchFitbitSummary, summarizeFitbit } from '../supabase/functions/google-health-auth/fitbit.js';
import { fakeCron, ownerA, pushDatabase } from './push-db-fixture.mjs';

test('the Roadmap tracks the current Monday across month and year boundaries', () => {
  assert.deepEqual(currentRoadmapWeek(new Date(2026,11,6,23,59)), {
    key:'2026-11-30', end:'2026-12-06', monthKey:'2026-12', month:'December', week:'Week 1', label:'30 Nov – 6 Dec 2026'
  });
  assert.equal(currentRoadmapWeek(new Date(2026,11,7)).week,'Week 2');
  assert.equal(currentRoadmapWeek(new Date(2027,0,1)).label,'28 Dec 2026 – 3 Jan 2027');
});

test('an open Roadmap updates after midnight and on foreground resume', t => {
  t.mock.timers.enable({apis:['Date','setInterval'],now:new Date(2026,11,6,23,59,59)});
  const events = new EventTarget(), keys=[];
  globalThis.window=events;
  globalThis.document=events;
  t.after(()=>{delete globalThis.window;delete globalThis.document;});
  watchRoadmapWeek(week=>keys.push(week.key));
  t.mock.timers.tick(15000);
  t.mock.timers.setTime(+new Date(2026,11,21,10));
  events.dispatchEvent(new Event('visibilitychange'));
  events.dispatchEvent(new Event('pageshow'));
  assert.deepEqual(keys,['2026-11-30','2026-12-07','2026-12-21']);
});

test('Fitbit uses scoped, recent pagination and excludes phone data and duplicate measurements', async () => {
  const point = {
    dataSource:{platform:'FITBIT'},
    steps:{count:'18',interval:{startTime:'2026-07-20T23:55:00Z'}}
  };
  const requests=[];
  const result=await fetchFitbitSummary(async path=>{
    const url=new URL('https://example.test/'+path);
    requests.push(url);
    if (path.startsWith('dataTypes/steps') && !url.searchParams.has('pageToken')) {
      return {status:200,body:{dataPoints:[point],nextPageToken:'next'}};
    }
    if (path.startsWith('dataTypes/steps')) {
      return {status:200,body:{dataPoints:[point,{...point,dataSource:{platform:'IOS'}}]}};
    }
    if (path.startsWith('dataTypes/sleep')) return {status:403,body:{}};
    return {status:200,body:{dataPoints:[]}};
  },new Date('2026-07-22T00:00:00Z'));
  assert.equal(requests.length,4);
  assert.equal(requests[0].searchParams.get('filter'),'steps.interval.start_time >= "2026-07-15T00:00:00.000Z"');
  assert.equal(requests[0].searchParams.get('dataSourceFamily'),'users/me/dataSourceFamilies/google-wearables');
  assert.deepEqual(result.steps.days,[{date:'2026-07-21',steps:18}]);
  assert.equal(result.sleep.status,403);
  assert.deepEqual(summarizeFitbit('heart-rate',[{
    dataSource:{platform:'FITBIT'},heartRate:{sampleTime:{physicalTime:'2026-07-20T23:55:00Z'},beatsPerMinute:65}
  }]),[{date:'2026-07-21',heart_rate_average:65}]);
});

test('phase one SQL preserves other event preferences, pauses only review jobs and schedules both birthday offsets', {skip:!process.env.PGLITE_MODULE}, async t=>{
  const {db,query}=await pushDatabase(t);
  await fakeCron(db);
  await db.exec(`
    alter table public.hq_coming_up
      add column repeat_rule text, add column reminder_schedule text, add column notes text,
      add column version integer default 1, add column updated_at timestamptz,
      add constraint hq_coming_reminder_schedule_valid check(reminder_schedule in ('none','both'));
    insert into public.hq_coming_up(id, owner_id, kind, title, repeat_rule, reminder_schedule)
    values (gen_random_uuid(),'${ownerA}','event','Sample Birthday','yearly','both'),
      (gen_random_uuid(),'${ownerA}','event','Annual appointment','yearly','both');
    insert into cron.job(jobname,schedule,command) values
      ('hq-weekly-review-sunday-local-19','* * * * *',''),
      ('hq-weekly-review-push-sunday-local-19','* * * * *',''),
      ('hq-reminder-push-minute','* * * * *','');
    alter table hq_push_private.deliveries add column coming_alert_id uuid unique;
    create table hq_push_private.coming_alerts(
      id uuid default gen_random_uuid() primary key, plan_id uuid, owner_id uuid,
      event_date date, alert_kind text, due_at timestamptz, unique(plan_id,event_date,alert_kind)
    );
    create function public.hq_coming_occurrence_date(date,text,integer) returns date
      language sql as $$select ($1+make_interval(years=>$3))::date$$;
  `);
  await db.exec(fs.readFileSync(new URL('../docs/PUSH_PHASE_1.sql',import.meta.url),'utf8'));
  const dates=await query(`select alert_kind, due_at as due
    from public.hq_coming_alert_dates('2024-03-30','yearly','before7and1',2) order by due`);
  assert.deepEqual(dates.map(d=>[d.alert_kind,d.due.toISOString()]),[
    ['week_before','2026-03-23T09:00:00.000Z'],['day_before','2026-03-29T08:00:00.000Z']
  ]);
  assert.deepEqual((await query('select reminder_schedule from hq_coming_up order by title')).map(r=>r.reminder_schedule),['both','before7and1']);
  assert.deepEqual((await query('select jobname from cron.job where active')).map(r=>r.jobname),['hq-reminder-push-minute']);
  const [permissions]=await query("select has_function_privilege('authenticated','hq_push_begin(uuid,uuid)','execute') as exposed");
  assert.equal(permissions.exposed,false);

  // Work out a fixture date dynamically and simulate the scheduler being late.
  await query(`update hq_coming_up set
    start_date=(now() at time zone 'Europe/London')::date+7,notes='Get a card'
    where title='Sample Birthday'`);
  const [time] = await query(`
    select (((now() at time zone 'Europe/London')::date+time '09:00') at time zone 'Europe/London')
      + interval '1 hour' as tick`);
  await query('select hq_push_private.materialize_coming_alerts($1)',[time.tick]);
  const generated=await query('select alert_kind from hq_push_private.coming_alerts order by due_at');
  assert.deepEqual(generated.map(row=>row.alert_kind),['week_before','day_before']);

});
