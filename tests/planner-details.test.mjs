import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanDetails,defaultColour,timeLabel,createPlannerDetailsRepository,PALETTE,CATEGORIES,effectiveCategory,explicitCategory} from '../js/planner-details.js';
test('optional time, duration and earthy category validation',()=>{
 assert.deepEqual(cleanDetails({}),{start_time:null,end_time:null,duration_minutes:null,colour:'auto',category:''});
 assert.deepEqual(cleanDetails({start_time:'07:00:00',end_time:'08:00',duration_minutes:'45',colour:'sage',category:' Garden '}),{start_time:'07:00',end_time:'08:00',duration_minutes:45,colour:'sage',category:'Garden'});
 for(const input of [{start_time:'25:00'},{end_time:'08:00'},{start_time:'10:00',end_time:'09:00'},{duration_minutes:-1},{duration_minutes:1.2},{colour:'pink'}])assert.throws(()=>cleanDetails(input));
 assert.equal(timeLabel({start_time:'09:30',end_time:'10:30',duration_minutes:60}),'09:30–10:30 · 60 min');
 assert.equal(timeLabel({},'12:00:00'),'12:00');
 assert.equal(defaultColour('Garden','task'),'sage');assert.equal(defaultColour('Health & Fitness','task'),'terracotta');
 assert.equal(defaultColour('Other','event'),'oxblood');assert.equal(defaultColour('Other','task'),'none');
 assert.equal(Object.keys(PALETTE).length,9);
});
test('details are account-owned and upsert by stable item key, not copied task records',async()=>{
 let write;
 const r=createPlannerDetailsRepository({auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from(table){assert.equal(table,'hq_planner_details');const api={upsert:(values,opts)=>{write={values,opts};return api;},select:()=>api,single:()=>Promise.resolve({data:{item_key:'task:42',...write.values},error:null})};return api;}});
 const saved=await r.save('task:42',{start_time:'10:30',colour:'sage'});
 assert.equal(saved.item_key,'task:42');assert.equal(write.values.owner_id,'owner');assert.equal(write.opts.onConflict,'owner_id,item_key');assert.equal(write.values.category,'');
});

test('named category mapping preserves existing metadata and handles series inheritance and fixed events',()=>{
 assert.deepEqual(Object.keys(CATEGORIES),['Garden','Self care','Health & fitness','General project','Other']);
 assert.equal(explicitCategory({colour:'gold',category:'Finances'}),'General project');
 assert.equal(explicitCategory({colour:'gold',category:'garden'}),'Garden');
 assert.equal(effectiveCategory({},'Other','task','Garden'),'Garden');
 assert.equal(effectiveCategory({category:'Self care'},'Garden','task','Garden'),'Self care');
 assert.equal(effectiveCategory({colour:'gold'},null,'todo','Health & fitness',true),'Health & fitness');
 assert.equal(effectiveCategory({colour:'sage',category:'Garden'},null,'event'),'Event');
});
