import test from 'node:test';
import assert from 'node:assert/strict';
import {readHealthRoute,healthRoute,cleanDaily,cleanLab,parseLabRows,cleanCare,average,within,newest,goalSummary,sleepText,recentRange} from '../js/health2-core.js';
import {readFileSync} from 'node:fs';
const now='2026-12-28',daily={day:now,source:'oura_manual',sleep_minutes:423,readiness_score:81,steps:0};
test('Health URLs route independently, legacy details preserved',()=>{
 assert.equal(readHealthRoute('#project/Health%20%26%20Fitness'),'home');assert.equal(readHealthRoute('#project/Health%20%26%20Fitness/details'),null);
 for(const key of ['home','sleep','movement','mind','physical','care','goals','workouts','weight'])assert.equal(readHealthRoute(healthRoute(key)),key);
 assert.equal(readHealthRoute('#wellbeing/notreal'),null);
});
test('daily scores are optional; absent readings are null, zeros preserved',()=>{
 const v=cleanDaily(daily,now);assert.equal(v.sleep_score,null);assert.equal(v.steps,0);assert.equal(v.source,'oura_manual');
 for(const x of [{readiness_score:101},{readiness_score:'no'},{steps:-1},{sleep_minutes:1441},{day:'2026-12-29'},{source:'synced'},{day:'2026-02-30'}])assert.throws(()=>cleanDaily({...daily,...x},now));
 assert.throws(()=>cleanDaily({day:now,source:'manual'},now));
});
test('lab results preserve comparators, units, lab ranges and supplied flags without inference',()=>{
 const v=cleanLab({tested_on:now,panel:'Medichecks',marker:'Example',result:'<0.5',unit:'mg/L',reference_range:'0–1.2',lab_flag:'As reported'},now);
 assert.equal(v.result,'<0.5');assert.equal(v.reference_range,'0–1.2');assert.equal(v.lab_flag,'As reported');
 assert.throws(()=>cleanLab({...v,marker:''},now));assert.throws(()=>cleanLab({...v,tested_on:'2026-12-29'},now));
 const rows=parseLabRows('Example A\t<0.5\tmg/L\t0–1.2\tLow\nExample B\tNegative',{tested_on:now,panel:'Test'},now);assert.equal(rows.length,2);assert.equal(rows[1].lab_flag,'');
 assert.throws(()=>parseLabRows('Missing result',{tested_on:now,panel:'Test'},now),/Row 1/);
});
test('statistics reflect actual dates and never turn missing data into zero',()=>{
 const range=recentRange(new Date(2026,11,28,12));assert.deepEqual(range,{from:'2026-12-22',to:now});
 const rows=[{day:'2026-12-21',score:90},{day:'2026-12-22',score:null},{day:now,score:0},{day:'2026-12-26',score:80}];
 const recent=within(rows,'day',range);assert.equal(average(recent,'score'),40);assert.equal(newest(recent,'day').score,0);assert.equal(average([{score:null},{score:''}],'score'),null);assert.equal(sleepText(423),'7h 3m');
 assert.deepEqual(goalSummary([{milestones:[{done:true},{done:false}]},{milestones:[]}]),{count:2,done:1,total:2,percent:50});
 assert.deepEqual(goalSummary([]),{count:0,done:0,total:0,percent:null});
 assert.equal(cleanCare({day:now,title:'Quiet walk'},now).title,'Quiet walk');
});
test('health migration is additive and owner-scoped',()=>{
 const sql=readFileSync(new URL('../migrations/20261228_hq2_health.sql',import.meta.url),'utf8');
 for(const table of ['daily','labs','care']){assert.match(sql,new RegExp('alter table public.hq2_health_'+table+' enable row level security'));assert.match(sql,new RegExp('on public.hq2_health_'+table+' for all to authenticated using \\(\\(select auth.uid\\(\\)\\)=owner_id\\) with check'));}
 assert.match(sql,/revoke all on .*from public,anon,authenticated/);assert.doesNotMatch(sql,/drop table|truncate|alter table public.hq_wellbeing/i);
});

test('Weight progress is based on earliest and latest record, with optional goal',async()=>{
 const {weightSummary}=await import('../js/weight-tracker.js');
 const rows=[{logged_on:'2026-12-28',pounds:153},{logged_on:'2026-12-10',pounds:155}];
 assert.equal(weightSummary([],150),null);
 assert.equal(weightSummary(rows).remaining,null);
 assert.equal(weightSummary(rows,150).change,'2 lb lost');
 assert.equal(weightSummary(rows,150).remaining,3);
 assert.equal(weightSummary(rows,154).remaining,0);
 assert.equal(weightSummary(rows,160).remaining,7);
 assert.equal(weightSummary(rows,155).remaining,2);
});
