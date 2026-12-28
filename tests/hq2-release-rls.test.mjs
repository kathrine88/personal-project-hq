// Run with PGLITE_MODULE pointing to the pinned isolated Postgres runtime.
// No production connections or real data are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const FILES=['20261228_hq2_planner_details.sql','20261228_hq2_project_dashboards.sql','20261228_hq2_finance_snapshots.sql','20261228_hq2_health.sql'];
const A='10000000-0000-4000-8000-000000000001',B='10000000-0000-4000-8000-000000000002';
const id=(owner,kind)=>owner.slice(0,-4)+String(kind).padStart(3,'0')+owner.at(-1);
const cases=[
 ['hq_planner_details',o=>`(owner_id,item_key,start_time,colour) values ('${o}','task:${o===A?'42':'43'}','08:15','sage')`,'colour',"'beige'",true,true],
 ['hq_project_dashboard_layouts',o=>`(owner_id,project,scope,cards) values ('${o}','${o===A?'Garden':'Book Nook'}','all','[{"name":"Design"}]')`,'cards',"'[{\"name\":\"Landscaping\"}]'",true,false],
 ['hq2_finance_snapshots',o=>`(id,owner_id,account_key,balance_pence,baseline_pence) values ('${id(o,1)}','${o}','credit_card',1000,2000)`,'balance_pence','500',false,false],
 ['hq2_finance_items',o=>`(id,owner_id,kind,title) values ('${id(o,2)}','${o}','wishlist','Test plan')`,'title',"'Updated plan'",true,false],
 ['hq2_health_daily',o=>`(owner_id,day,source,readiness_score) values ('${o}','${o===A?'2026-12-28':'2026-12-27'}','oura_manual',80)`,'readiness_score','82',true,true],
 ['hq2_health_labs',o=>`(id,owner_id,tested_on,panel,marker,result,unit) values ('${id(o,3)}','${o}','2026-12-28','Test','Marker','<0.5','mg/L')`,'result',"'<0.6'",true,true],
 ['hq2_health_care',o=>`(id,owner_id,day,title) values ('${id(o,4)}','${o}','2026-12-28','Quiet walk')`,'title',"'Read a book'",true,true]
];
test('all four additive HQ 2.0 migrations execute; two accounts are isolated on all seven new tables', {skip:!process.env.PGLITE_MODULE}, async t=>{
 const {PGlite}=await import(process.env.PGLITE_MODULE);const db=await PGlite.create();t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${A}'),('${B}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to anon,authenticated;grant execute on function auth.uid() to public;
 create table public.test_tasks (id bigint primary key,owner_id uuid,task text,completed boolean default false);
 insert into public.test_tasks values(42,'${A}','Keep this existing task',true);
 -- Mirror a permissive legacy default privileges setup to ensure explicit revocations work.
 alter default privileges in schema public grant all on tables to anon,authenticated,public;
 `);
 for(const file of FILES)await db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const query=async sql=>(await db.query(sql)).rows;
 const role=(name,uid='')=>db.exec(`reset role;set request.jwt.claim.sub='${uid}';set role ${name};`);
 assert.deepEqual(await query('select id::text,task,completed from test_tasks'),[{id:'42',task:'Keep this existing task',completed:true}]);
 for(const [table,values,col,val,update,del] of cases){
   const rel='public.'+table;
   await role('authenticated',A);await db.exec('insert into '+rel+' '+values(A));
   assert.equal((await query('select owner_id from '+rel)).length,1,table+' owner insert');
   await role('authenticated',B);
   assert.equal((await query('select owner_id from '+rel)).length,0,table+' cross-owner read denied');
   const spoof=values(B).replace("'"+B+"'","'"+A+"'");
   await assert.rejects(()=>db.exec('insert into '+rel+' '+spoof),/row-level security/);
   await db.exec('insert into '+rel+' '+values(B));
   assert.deepEqual(await query('select owner_id from '+rel),[{owner_id:B}],table+' sees own only');
   if(update){
     const before=await query(`select ${col}::text as v from ${rel} where owner_id='${B}'`);
     assert.equal((await query(`update ${rel} set ${col}=${val} where owner_id='${A}' returning owner_id`)).length,0,table+' cross-owner update denied');
     assert.equal((await query(`update ${rel} set ${col}=${val} where owner_id='${B}' returning owner_id`)).length,1,table+' own update');
     assert.notDeepEqual(await query(`select ${col}::text as v from ${rel} where owner_id='${B}'`),before);
     await assert.rejects(()=>db.exec(`update ${rel} set owner_id='${A}' where owner_id='${B}'`),/row-level security/);
   }else await assert.rejects(()=>db.exec(`update ${rel} set ${col}=${val}`),/permission denied/);
   if(del){
     assert.equal((await query(`delete from ${rel} where owner_id='${A}' returning owner_id`)).length,0,table+' cross-owner delete denied');
     assert.equal((await query(`delete from ${rel} where owner_id='${B}' returning owner_id`)).length,1,table+' own delete');
   }else await assert.rejects(()=>db.exec(`delete from ${rel}`),/permission denied/);
   await role('anon');await assert.rejects(()=>query('select * from '+rel),/permission denied/,table+' anonymous read denied');
   await role('authenticated',A);assert.deepEqual(await query('select owner_id from '+rel),[{owner_id:A}],table+' original owner kept');
 }
 await role('authenticated',A);
 await assert.rejects(()=>db.exec("update hq2_health_daily set readiness_score=101"),/check constraint/);
 await assert.rejects(()=>db.exec("update hq_planner_details set end_time='07:00'"),/check constraint/);
 await role('postgres');assert.deepEqual(await query('select id::text,task,completed from test_tasks'),[{id:'42',task:'Keep this existing task',completed:true}]);
});
