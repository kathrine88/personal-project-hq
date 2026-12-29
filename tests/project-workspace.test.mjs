import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { filterWorkspaceRows, remainingShopping, workspaceProgress, workspaceRows } from '../js/project-workspace-core.js';
import { moneyTotals, recentMoney } from '../js/money-core.js';
import { ownerA, ownerB } from './push-db-fixture.mjs';

const phase = {id:'phase',name:'Pond'};
const all = {phases:[phase],tasks:[],shopping:[],records:[]};
test('progress excludes optional, deferred, cancelled and informational records',()=>{
  const rows=workspaceRows({...all,records:[
    {kind:'notes',status:'pending',details:{review:false}},
    {kind:'notes',status:'pending',details:{review:true}},
    {kind:'notes',status:'complete',details:{review:true}},
    {kind:'notes',status:'pending',details:{review:true},optional:true},
    {kind:'notes',status:'deferred',details:{review:true}},
    {kind:'notes',status:'cancelled',details:{review:true}}
  ]});
  assert.deepEqual(workspaceProgress(rows.notes),{total:2,completed:1,outstanding:1,percent:50});
  assert.equal(workspaceProgress([]).percent,null);
});

test('blockers, quick wins, conditions and archived phases combine without losing deferred tasks',()=>{
  const rows=workspaceRows({...all,tasks:[
    {key:'a',title:'Measure depth',minutes:15,weather:'dry',tags:['Pond'],phase_id:'phase'},
    {key:'b',title:'Buy liner',minutes:10,weather:'indoor',dependencies:['a']},
    {key:'c',title:'Move rocks',minutes:30,weather:'outdoor',state:'deferred'},
    {key:'d',title:'Plan bench',minutes:29,weather:'any',tags:['Pond']}
  ]});
  assert.deepEqual(rows.tasks[1].blockers,['Measure depth']);
  assert.equal(rows.tasks[1].status,'blocked');
  const filters={status:'actionable',archivedPhases:new Set(['phase']),quick:true,weather:'dry',tag:'pond'};
  assert.deepEqual(filterWorkspaceRows(rows.tasks,'tasks',filters).map(row=>row.key),['d']);
  assert.equal(filterWorkspaceRows(rows.tasks,'tasks',{status:'deferred',archivedPhases:new Set()})[0].key,'c');
});

test('legacy purchase phases are read without altering notes; owned items never enter cash history',()=>{
  const shopping=workspaceRows({...all,shopping:[
    {id:1,status:'planned',notes:'Garden subsection: Pond. Keep these notes.',estimated_pence:null},
    {id:2,status:'planned',phase_assigned:true,notes:'Garden subsection: Pond.',estimated_pence:100},
    {id:3,status:'owned',estimated_pence:200},
    {id:4,status:'purchased',actual_pence:500,purchase_date:'2026-12-01'},
    {id:5,status:'deferred',estimated_pence:400},
    {id:6,status:'planned',estimated_pence:500,optional:true}
  ]}).shopping;
  assert.equal(shopping[0].phase_id,'phase');
  assert.equal(shopping[1].phase_id,null);
  assert.deepEqual(remainingShopping(shopping),{planned:2,estimated:100n,unpriced:1});
  assert.equal(workspaceProgress(shopping).completed,2);
  const money={daily:[],movements:[],purchases:shopping};
  assert.equal(moneyTotals(money).spent,500n);
  assert.equal(moneyTotals(money).planned,100n);
  assert.deepEqual(recentMoney(money).map(row=>row.id),[4]);
});

const scheduleFixture = `CREATE OR REPLACE FUNCTION public.hq_schedule_project_task(p_milestone_id uuid, p_date date)
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare m record; linked bigint;
begin
 if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
 select id,owner_id,project,name,completed into m from public.hq_project_milestones
 where id=p_milestone_id and owner_id=(select auth.uid());
 if not found then raise exception 'Project task not found'; end if;
 select planner_task_id into linked from public.hq_project_planner_links
 where milestone_id=m.id and owner_id=m.owner_id;
 if linked is null then
   insert into public.test_tasks(owner_id,project,task,completed,scheduled_date)
   values(m.owner_id,m.project,m.name,m.completed,p_date) returning id into linked;
   insert into public.hq_project_planner_links(milestone_id,planner_task_id,owner_id)
   values(m.id,linked,m.owner_id);
 else
   update public.test_tasks set scheduled_date=p_date,project=m.project,task=m.name,completed=m.completed
   where id=linked and owner_id=m.owner_id;
 end if;
 return linked;
end;$function$`;

test('additive SQL preserves records, prevents cross-owner access and schedules each visible task once',
  {skip:!process.env.PGLITE_MODULE}, async t=>{
    const {PGlite} = await import(process.env.PGLITE_MODULE);
    const db=await PGlite.create();
    t.after(()=>db.close());
    const sql=async (statement,args=[]) => (await db.query(statement,args)).rows;
    const migration=path=>db.exec(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${ownerA}'),('${ownerB}');
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated;
      create table public.test_tasks(
        id bigint generated by default as identity primary key,owner_id uuid not null default auth.uid(),
        project text, task text, completed boolean default false, scheduled_date date, unique(id,owner_id)
      );
      alter table public.test_tasks enable row level security;
      create policy own_tasks on public.test_tasks for all to authenticated
        using(owner_id=auth.uid()) with check(owner_id=auth.uid());
      grant select,insert,update,delete on public.test_tasks to authenticated;
    `);
    await migration('migrations/20261026130000_project_pages_stage1.sql');
    await migration('migrations/20261026_money_tracker.sql');
    await db.exec(`
      alter table public.hq_money_purchases alter column estimated_pence drop not null;
      create table public.hq_project_planner_links(
        milestone_id uuid primary key references public.hq_project_milestones(id) on delete cascade,
        planner_task_id bigint unique references public.test_tasks(id) on delete cascade,
        owner_id uuid not null default auth.uid()
      );
      alter table public.hq_project_planner_links enable row level security;
      create policy own_links on public.hq_project_planner_links for all to authenticated
        using(owner_id=auth.uid()) with check(owner_id=auth.uid());
      grant select,insert,update,delete on public.hq_project_planner_links to authenticated;
    ` + scheduleFixture+';');
    const first='01000000-0000-4000-8000-000000000001',second='01000000-0000-4000-8000-000000000002';
    const milestone='02000000-0000-4000-8000-000000000001';
    const spent='03000000-0000-4000-8000-000000000001';
    await sql("insert into public.hq_project_sections(id,owner_id,project,name) values ($1,$3,'Garden','Pond'),($2,$4,'Other','Planning')",[first,second,ownerA,ownerB]);
    await sql("insert into public.hq_project_milestones(id,owner_id,project,section_id,name) values ($1,$2,'Garden',$3,'Legacy work')",[milestone,ownerA,first]);
    await sql("insert into public.hq_money_purchases(id,owner_id,project,item,status,estimated_pence,actual_pence) values ($1,$2,'Garden','Existing purchase','purchased',1000,1200)",[spent,ownerA]);
    await migration('docs/PROJECTS_PHASE_2.sql');

    const role=async owner=>{await db.exec('reset role');await sql("select set_config('request.jwt.claim.sub',$1,false)",[owner]);await db.exec('set role authenticated');};
    await role(ownerA);
    const save=async (key,values,id=crypto.randomUUID())=>(await sql(
      "select public.hq_project_save_task('Garden',$1,$2,$3) as key",[key,JSON.stringify(values),id]))[0].key;
    const snapshot=async ()=>(await sql("select public.hq_project_workspace('Garden') as data"))[0].data;
    const request=crypto.randomUUID();
    const values={title:'New task',phase_id:first,scheduled_date:'2026-12-11',weather:'dry',minutes:15};
    const task=await save(null,values,request);
    assert.equal(await save(null,values,request),task);
    const old='milestone:'+milestone;
    await save(old,{title:'Legacy work',phase_id:first,scheduled_date:'2026-12-11',dependencies:[task]});
    await save(old,{title:'Legacy work',phase_id:first,scheduled_date:'2026-12-12',dependencies:[task]});
    await assert.rejects(save(task,{...values,dependencies:[old]}),/would create a loop/);
    await assert.rejects(save(task,{...values,phase_id:second}),/Choose a phase/);
    assert.equal((await sql('select count(*)::int as n from public.test_tasks'))[0].n,2);
    const after=await snapshot();
    assert.equal(after.tasks.length,2);
    assert.equal(after.tasks.find(row=>row.key===old).scheduled_date,'2026-12-12');
    assert.equal(after.tasks.find(row=>row.key===task).minutes,15);
    assert.equal(after.shopping[0].actual_pence,1200);

    const owned=(await sql("insert into public.hq_money_purchases(project,item,status) values ('Garden','Spare pot','owned') returning id"))[0].id;
    await sql("insert into public.hq_project_records(project,kind,title,purchase_id,status) values ('Garden','inventory','Spare pot',$1,'complete')",[owned]);
    await sql("update public.hq_project_sections set archived=true where id=$1",[first]);
    await sql("insert into public.hq_project_settings(project,archived) values ('Garden',true)");
    assert.equal((await snapshot()).phases[0].archived,true);
    assert.equal((await snapshot()).archived,true);
    assert.equal((await snapshot()).tasks.length,2);
    assert.equal((await snapshot()).records.length,1);
    await db.exec('reset role');
    await db.exec(`
      alter table public.test_tasks add column roadmap_source_id text;
      alter table public.hq_project_milestones add column roadmap_source_id text;
    `);
    const paired='02000000-0000-4000-8000-000000000002';
    const configured='02000000-0000-4000-8000-000000000003';
    const other='02000000-0000-4000-8000-000000000004';
    await sql(`insert into public.hq_project_milestones(id,owner_id,project,section_id,name,roadmap_source_id)
      values ($1,$4,'Garden',$5,'Roadmap milestone','r1'),
             ($2,$4,'Garden',$5,'Configured pair','r2'),
             ($3,$6,'Other',$7,'Independent project','r1')`,[paired,configured,other,ownerA,first,ownerB,second]);
    const roadmapPlanner=await sql(`insert into public.test_tasks(owner_id,project,task,completed,scheduled_date,roadmap_source_id)
      values ($1,'Garden','Canonical Planner title',true,'2026-12-10','r1'),
             ($1,'Garden','Already configured','false',null,'r2') returning id,roadmap_source_id`,[ownerA]);
    const plannerId=roadmapPlanner.find(row=>row.roadmap_source_id==='r1').id;
    const existingId=roadmapPlanner.find(row=>row.roadmap_source_id==='r2').id;
    await sql('insert into public.hq_project_task_options(owner_id,planner_id,minutes) values ($1,$2,20)',[ownerA,existingId]);
    await migration('docs/PROJECTS_ROADMAP_TASK_IDENTITY.sql');
    await role(ownerA);
    const repaired=(await snapshot()).tasks;
    const matched=repaired.find(row=>row.key==='milestone:'+paired);
    assert.equal(matched.title,'Canonical Planner title');
    assert.equal(matched.completed,true);
    assert.equal(matched.scheduled_date,'2026-12-10');
    assert.equal(matched.planner_id,plannerId);
    assert.equal(repaired.some(row=>row.key==='task:'+plannerId),false);
    assert.equal(repaired.find(row=>row.key==='task:'+existingId).minutes,20);
    assert.equal(repaired.find(row=>row.key==='milestone:'+configured).planner_id,null);
    await save('milestone:'+paired,{title:matched.title,phase_id:first,completed:true,scheduled_date:'2026-12-14'});
    assert.equal((await sql('select scheduled_date::text from public.test_tasks where id=$1',[plannerId]))[0].scheduled_date,'2026-12-14');
    assert.equal((await sql('select count(*)::int as n from public.test_tasks'))[0].n,4);

    await db.exec('reset role');
    await migration('migrations/20261229_hq25_project_completion.sql');
    await role(ownerA);
    const beforeCompletion=await snapshot();
    const setCompletion=(key,done,expected)=>sql("select public.hq_project_set_completion('Garden',$1,$2,$3) as completed",[key,done,expected]);
    assert.equal((await setCompletion(old,true,false))[0].completed,true);
    assert.equal((await snapshot()).tasks.find(row=>row.key===old).completed,true);
    const linked=(await snapshot()).tasks.find(row=>row.key===old).planner_id;
    assert.equal((await sql('select completed from public.test_tasks where id=$1',[linked]))[0].completed,true);
    assert.equal((await sql('select completed from public.hq_project_milestones where id=$1',[milestone]))[0].completed,true);
    await assert.rejects(setCompletion(old,false,false),/changed elsewhere/);
    assert.equal((await setCompletion(old,false,true))[0].completed,false);
    assert.equal((await setCompletion(task,true,false))[0].completed,true);
    assert.equal((await setCompletion(task,false,true))[0].completed,false);
    assert.deepEqual(await snapshot(),beforeCompletion);
    await role(ownerB);
    await assert.rejects(setCompletion(old,true,false),/Task changed or was removed/);
    assert.deepEqual((await snapshot()).tasks,[]);
    assert.deepEqual((await snapshot()).shopping,[]);
    await assert.rejects(save(null,{...values,dependencies:[task]}),/Choose a phase/);
    await assert.rejects(sql("insert into public.hq_project_records(project,kind,title,purchase_id) values ('Garden','inventory','Other owner purchase',$1)",[owned]),/foreign key/);
    await db.exec('reset role');
    await migration('migrations/20261228_hq23_fresh_start_archive.sql');
    const batch=crypto.randomUUID();
    await sql("insert into public.hq_fresh_start_archive(batch_id,owner_id,table_name,row_count,records) values ($1,$2,'test_tasks',1,'[{}]'::jsonb)",[batch,ownerA]);
    await sql('insert into public.hq_fresh_start_planner_exclusions(owner_id,planner_id) select owner_id,id from public.test_tasks where owner_id=$1',[ownerA]);
    await sql('delete from public.hq_project_milestones where owner_id=$1',[ownerA]);
    await role(ownerA);
    assert.equal((await snapshot()).tasks.length,0);
    assert.equal((await sql('select count(*)::int as n from public.test_tasks'))[0].n,4);
    assert.equal((await sql('select count(*)::int as n from public.hq_fresh_start_archive'))[0].n,1);
    await assert.rejects(sql("delete from public.hq_fresh_start_archive"),/permission denied/);
    await sql("insert into public.test_tasks(project,task) values ('Garden','New after fresh start')");
    assert.equal((await snapshot()).tasks.length,1);
    await role(ownerB);
    assert.equal((await sql('select count(*)::int as n from public.hq_fresh_start_archive'))[0].n,0);
    assert.equal((await sql('select count(*)::int as n from public.hq_fresh_start_planner_exclusions'))[0].n,0);
    await db.exec('reset role;set role anon');
    await assert.rejects(sql('select * from public.hq_fresh_start_archive'),/permission denied/);
    await assert.rejects(sql("select public.hq_project_workspace('Garden')"),/permission denied/);
    await assert.rejects(setCompletion(old,true,false),/permission denied/);
});
