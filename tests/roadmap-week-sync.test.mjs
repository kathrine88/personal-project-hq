import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {currentRoadmapWeek, roadmapWeekRows, roadmapWeeksInMonth, roadmapWeekForDate} from '../js/roadmap-week.js';

test('weeks are discrete Monday–Sunday ranges across the December and January boundary',()=>{
  assert.equal(roadmapWeekForDate('2026-12-06').key,'2026-11-30');
  assert.equal(roadmapWeekForDate('2026-12-07').week,'Week 2');
  const december=roadmapWeeksInMonth('2026-12');
  const january=roadmapWeeksInMonth('2027-01');
  assert.equal(december.at(-1).end,'2026-12-27');
  assert.equal(january[0].key,'2026-12-28');
  assert.equal(january[0].end,'2027-01-03');
  for(const [zone,instant,expected] of [
    ['America/Los_Angeles','2026-07-05T23:01:00Z','2026-07-06'],
    ['Asia/Tokyo','2026-12-06T23:59:00Z','2026-11-30']
  ]){
    const cwd=new URL('..',import.meta.url);
    const script=`import {currentRoadmapWeek} from './js/roadmap-week.js';console.log(currentRoadmapWeek(new Date('${instant}')).key)`;
    assert.equal(execFileSync(process.execPath,['--input-type=module','-e',script],{cwd,env:{...process.env,TZ:zone},encoding:'utf8'}).trim(),expected);
  }
  assert.equal(currentRoadmapWeek(new Date('2026-12-07T00:00:00Z')).key,'2026-12-07');
});

test('weekly rows follow Planner schedules and completions, retain genuine completions and exclude removed tasks',()=>{
  const history={id:1,task:'Old completion',scheduled_date:'2026-12-06',completed:true,roadmap_source_id:'old'};
  const current={id:2,task:'Buy liners',scheduled_date:'2026-12-08',completed:false,roadmap_source_id:'current'};
  const complete={id:3,task:'Already done',scheduled_date:'2026-12-09',completed:true};
  const planner={tasks:[history,current,complete],routines:[],exceptions:[],positions:[]};
  const imported=[{source_id:'old',completed:true},{source_id:'current',completed:true,cost:7},{source_id:'deleted',completed:true}];
  const rows=date=>roadmapWeekRows(planner,imported,roadmapWeekForDate(date),'2026-12-07');
  assert.deepEqual(rows('2026-12-06').map(t=>[t.id,t.completed]),[[1,true]]);
  assert.deepEqual(rows('2026-12-07').map(t=>[t.id,t.completed]),[[2,false],[3,true]]);
  assert.equal(rows('2026-12-07')[0].day,'Tuesday');
  assert.equal(rows('2026-12-07')[0].cost,7);
  assert.deepEqual(rows('2026-12-14'),[]);
  current.completed=true;
  assert.equal(rows('2026-12-07')[0].completed,true);
  current.completed=false;
  current.scheduled_date='2027-01-01';
  assert.deepEqual(rows('2026-12-07').map(t=>t.id),[3]);
  assert.deepEqual(rows('2026-12-28').map(t=>[t.id,t.day,t.completed]),[[2,'Friday',false]]);
  planner.tasks=planner.tasks.filter(t=>t.id!==2);
  assert.deepEqual(rows('2026-12-28'),[]);
  assert.equal(history.completed,true);
});
test('Roadmap uses the same routine exceptions and moved or skipped occurrences as Planner',()=>{
  const routine={id:'r',task:'Read',frequency:'weekly',weekdays:[1],start_date:'2026-11-30'};
  const planner={tasks:[],routines:[routine],positions:[],exceptions:[
    {routine_id:'r',occurrence_date:'2026-11-30',scheduled_date:'2026-12-07',completed:true},
    {routine_id:'r',occurrence_date:'2026-12-07',scheduled_date:'2026-12-07',skipped:true}
  ]};
  const result=roadmapWeekRows(planner,[],roadmapWeekForDate('2026-12-07'),'2026-12-07');
  assert.deepEqual(result.map(t=>[t.key,t.completed]),[['routine:r:2026-11-30',true]]);
});
