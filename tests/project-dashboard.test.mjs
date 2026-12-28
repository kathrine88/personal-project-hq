import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultCards,cleanDashboardCards,scopePhase,cardPhase,cardStats,scopedRows,systemCard} from '../js/project-dashboard-core.js';
import {projectCardRoute,projectDashboardRoute,readProjectRoute} from '../js/project-core.js';
import {createDashboardRepository} from '../js/project-dashboard-repository.js';
const land='00000000-0000-4000-8000-000000000101',design='00000000-0000-4000-8000-000000000102',command='00000000-0000-4000-8000-000000000103',archived='00000000-0000-4000-8000-000000000104';
const data={phases:[{id:land,name:'Landscaping'},{id:design,name:'Design'},{id:command,name:'Command station'},{id:archived,name:'Old area',archived:true}],tasks:[
 {key:'task:1',title:'Measure',phase_id:land,completed:true},{key:'task:2',title:'Lay gravel',phase_id:land,completed:false},
 {key:'task:3',title:'Keep separate',phase_id:command},{key:'task:4',title:'Archived',phase_id:archived},{key:'task:5',title:'Optional',phase_id:land,optional:true}
],shopping:[
 {id:'p1',item:'Paving',project_phase_id:land,status:'planned',estimated_pence:6000,priority:'low'},
 {id:'p2',item:'Timber',project_phase_id:land,status:'planned',estimated_pence:2500,priority:'high'},
 {id:'p3',item:'Other material',project_phase_id:command,status:'planned',estimated_pence:null},
 {id:'p4',item:'Old',project_phase_id:archived,status:'planned',estimated_pence:9000}
],records:[{kind:'decisions',title:'Choose fence finish',phase_id:design,status:'pending',details:{}}]};
test('Garden defaults are editable, scoped, and never calculate old archived records or optional tasks',()=>{
 const cards=cleanDashboardCards(defaultCards('Garden')); const landCard=cards.find(c=>c.id==='landscaping');
 assert.equal(cardPhase(data,'all',landCard).id,land);
 assert.equal(cardStats(data,'all',landCard).percent,50);
 assert.equal(cardStats(data,'all',landCard).next,'Lay gravel');
 assert.equal(cardStats(data,'all',cards.find(c=>c.id==='cleanup')).total,0);
 assert.equal(cardStats(data,'all',cards.find(c=>c.id==='design')).next,'Choose fence finish');
 const purchases=cardStats(data,'all',cards[0]);assert.equal(purchases.estimated,8500n);assert.equal(purchases.planned,3);assert.equal(purchases.unpriced,1);assert.equal(purchases.next,'Timber');
});
test('Command station and future project cards never include other areas',()=>{
 assert.equal(scopePhase(data,'command').id,command);
 const cards=cleanDashboardCards(defaultCards('Home Projects','command'),'command');
 assert.deepEqual(scopedRows(data,'command',cards[0]).map(r=>r.title),['Keep separate']);
 assert.equal(cardStats(data,'command',cards[1]).estimated,0n);
 assert.deepEqual(scopedRows(data,land,cards[0]).map(r=>r.title),['Measure','Lay gravel','Optional']);
 assert.deepEqual(scopedRows(data,archived,cards[0]),[]);
 assert.equal(systemCard('system-shopping').kind,'shopping');
});
test('card locations are distinct, encoded and validated; old links still work',()=>{
 assert.deepEqual(readProjectRoute(projectCardRoute('Garden','all','landscaping')),{project:'Garden',section:'',scope:'all',card:'landscaping'});
 assert.deepEqual(readProjectRoute(projectDashboardRoute('Home Projects','command')),{project:'Home Projects',section:'',scope:'command',card:''});
 assert.equal(readProjectRoute(projectDashboardRoute('Home Projects',command)).scope,command);
 for(const h of ['#project/Garden/dashboard/command','#project/Other/card/all/%20','#project/Garden/card/all/','#project/Fake/card/all/tasks','#project/Garden/dashboard/all/extra'])assert.equal(readProjectRoute(h),null);
 assert.throws(()=>cleanDashboardCards([{...defaultCards('Garden')[0],metric:'cost',kind:'notes'}]));
 assert.throws(()=>cleanDashboardCards([defaultCards('Garden')[0],defaultCards('Garden')[0]]));
 assert.throws(()=>cleanDashboardCards([], 'all'));
 assert.throws(()=>cleanDashboardCards(defaultCards('Garden'),'command'));
});
test('dashboard preferences write only an account-scoped layout, no project/task records',async()=>{
 const calls=[];const cards=defaultCards('Garden');let stored=null;
 const client={auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from(table){
  calls.push(table);let value=null;const api={select:()=>api,eq:(k,v)=>{calls.push([k,v]);return api;},maybeSingle:async()=>({data:stored,error:null}),upsert:v=>{value=v;return api;},single:async()=>{stored={cards:value.cards};calls.push(value);return {data:stored,error:null};}};return api;
 }};
 const repo=createDashboardRepository(client);
 assert.equal(await repo.load('Garden','all'),null);
 const updated=[...cards].reverse();updated[0]={...updated[0],title:'Inspiration'};
 await repo.save('Garden','all',updated);
 assert.deepEqual(await repo.load('Garden','all'),updated);
 assert.ok(calls.filter(x=>typeof x==='string').every(x=>x==='hq_project_dashboard_layouts'));
 assert.equal(calls.find(x=>x?.cards)?.owner_id,'owner');
});
