import test from 'node:test';
import assert from 'node:assert/strict';
import {gardenSubsections,legacyGardenSubsections} from '../js/garden-roadmap-core.js';
const phases=[
  {id:'construction',name:'Patios & infrastructure',position:14},
  {id:'cleanup',name:'Clean up',position:10},
  {id:'empty',name:'Empty',position:8},
  {id:'planning',name:'Measurements & planning',position:9},
  {id:'archived',name:'Old pond',position:0,archived:true}
];
const task=(key,phase_id,tags=[],completed=false,extra={})=>({key,title:key,phase_id,tags,completed,...extra});
const tasks=[
  task('p1','planning',[],true),task('p2','planning'),task('c1','cleanup',['Clearance']),task('c2','cleanup',['Clearance']),
  task('t1','cleanup',['Trees','shrubs & structure']),task('t2','cleanup',['Trees','shrubs & structure'],true),
  task('s1','construction',['Patio repairs']),task('old','archived'),task('optional','empty',[],false,{optional:true}),
  task('deferred','empty',[],false,{state:'deferred'}),task('cancelled','empty',[],false,{state:'cancelled'})
];
const ws={phases,tasks,shopping:[],records:[]};
const results=workspace=>gardenSubsections(workspace).next.map(g=>[g.name,g.stats.percent]);
test('uses journal subsections and stored project position, rather than preferred words',()=>{
 assert.deepEqual(results(ws),[['Measurements & planning',50],['Clearance',0]]);
 assert.deepEqual(results({...ws,tasks:tasks.map(t=>t.key==='p2'?{...t,completed:true}:t)}),[['Clearance',0],['Trees',50]]);
 assert.deepEqual(results({...ws,tasks:tasks.map(t=>['planning','cleanup'].includes(t.phase_id)?{...t,completed:true}:t)}),[['Patio repairs',0]]);
 assert.equal(gardenSubsections({...ws,tasks:tasks.map(t=>({...t,completed:true}))}).next.length,0);
 assert.equal(gardenSubsections({...ws,tasks:[]}).hasSubsections,false);
 assert.equal(tasks.find(t=>t.key==='p2').completed,false);
});
test('respects reordered phases and reopens a finished group when its task is reopened',()=>{
 const reordered={...ws,phases:phases.map(p=>p.id==='cleanup'?{...p,position:1}:p)};
 assert.deepEqual(results(reordered),[['Clearance',0],['Trees',50]]);
 assert.equal(results(ws)[0][0],'Measurements & planning');
});
test('does not skip a group that rounds to 100% but still has an outstanding task',()=>{
 const many=Array.from({length:201},(_,i)=>task('m'+i,'planning',[],i<200));
 assert.equal(gardenSubsections({...ws,tasks:many}).next.length,1);
});
test('legacy snapshots also skip archived, empty and completed sections',()=>{
 const sections=phases;
 const milestones=[{section_id:'planning',completed:true},{section_id:'cleanup',completed:false},{section_id:'construction',completed:false},{section_id:'archived',completed:false}];
 assert.deepEqual(legacyGardenSubsections({sections,milestones}).next.map(g=>g.name),['Clean up','Patios & infrastructure']);
});
