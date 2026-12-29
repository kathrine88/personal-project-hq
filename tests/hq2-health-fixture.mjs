const owner='00000000-0000-4000-8000-000000000101',eventId='00000000-0000-4000-8000-000000000102',sectionId='00000000-0000-4000-8000-000000000103',commandId='00000000-0000-4000-8000-000000000104';
const date='2026-12-28';
const table={
 test_tasks:[
  {id:1,project:'Garden',task:'Design central island',scheduled_date:date,completed:false},
  {id:2,project:'Health & Fitness',task:'Haircare routine',scheduled_date:date,completed:false},
  {id:3,project:'Other',task:'Finished task',scheduled_date:date,completed:true}
 ],
 hq_planner_details:[{item_key:'task:1',start_time:'08:30:00',end_time:'09:15:00',duration_minutes:45,colour:'auto',category:''},{item_key:'task:2',start_time:'16:00:00',colour:'auto',category:''}],
 hq_weight_logs:[{id:1,logged_on:'2026-12-10',pounds:155},{id:2,logged_on:date,pounds:156}],
 hq_wellbeing_goals:[{id:1,title:'More time for myself',milestones:[{text:'First check-in',done:true},{text:'Book appointment',done:false}]}],
 hq_debt_accounts:[{id:'d1',name:'Overdraft',opening_pence:100000},{id:'d2',name:'Credit card',opening_pence:100000}],
 hq_debt_entries:[{id:1,account_id:'d1',kind:'payment',amount_pence:25000},{id:2,account_id:'d2',kind:'payment',amount_pence:50000}],
 hq_savings_pots:[{id:'pot1',name:'Savings',target_pence:100000},{id:'pot2',name:'House',target_pence:1000000}],
 hq_savings_entries:[{id:1,pot_id:'pot1',amount_pence:10000},{id:2,pot_id:'pot2',amount_pence:20000}],
 hq_fitness_sessions:[],hq_fitness_planner_order:[]
};
const events=[{id:eventId,owner_id:owner,kind:'event',title:'Lunch appointment',start_date:date,end_date:null,start_time:'12:30:00',all_day:false,notes:'',version:1,repeat_rule:'never',reminder_schedule:'none'}];

const land='00000000-0000-4000-8000-000000000121',des='00000000-0000-4000-8000-000000000122',clean='00000000-0000-4000-8000-000000000123';
const initial={Garden:{archived:false,phases:[{id:land,name:'Landscaping'},{id:des,name:'Design'},{id:clean,name:'Clean up'}],tasks:[{key:'task:11',title:'Measure the path',phase_id:land,completed:true},{key:'task:12',title:'Lay stepping stones',phase_id:land},{key:'task:13',title:'Wash slabs',phase_id:clean}],shopping:[{id:'purchase1',item:'Cercis tree',project_phase_id:land,status:'planned',estimated_pence:9600,priority:'high'},{id:'purchase2',item:'Path gravel',project_phase_id:land,status:'planned',estimated_pence:4000}],records:[{id:'decision1',kind:'decisions',title:'Choose central island design',phase_id:des,status:'pending',details:{description:'Rocky island plan'}}]},'Home Projects':{archived:false,phases:[{id:commandId,name:'Command station'}],tasks:[{key:'task:21',title:'Measure cupboard',phase_id:commandId,completed:true},{key:'task:22',title:'Choose cabinetry',phase_id:commandId}],shopping:[{id:'purchase3',item:'Storage baskets',project_phase_id:commandId,status:'planned',estimated_pence:2200}],records:[]}};
const load=()=>JSON.parse(localStorage.getItem('qa-workspace')||JSON.stringify(initial));
const save=val=>localStorage.setItem('qa-workspace',JSON.stringify(val));
const ensure=(store,project)=>store[project]||(store[project]={archived:false,phases:[],tasks:[],shopping:[],records:[]});
table.hq_project_dashboard_layouts=JSON.parse(localStorage.getItem('qa-layouts')||'[]');
table.hq_money_purchases=[
 {id:'p1',item:'Cercis tree',project:'Garden',project_phase_id:land,status:'planned',estimated_pence:9600,priority:'high'},
 {id:'p2',item:'Gravel',project:'Garden',project_phase_id:land,status:'planned',estimated_pence:4000},
 {id:'p3',item:'Storage baskets',project:'Home Projects',project_phase_id:commandId,status:'planned',estimated_pence:2200},
 {id:'p4',item:'Path edging',project:'Garden',status:'planned',estimated_pence:null},
 {id:'p5',item:'Decorative pot',project:'Garden',status:'planned',estimated_pence:3000,optional:true},
 {id:'p6',item:'Already bought',project:'Garden',status:'purchased',estimated_pence:10000},
 {id:'p7',item:'Archived project item',project:'Book Nook',status:'planned',estimated_pence:9000}
];
table.hq_project_sections=Object.entries(initial).flatMap(([project,ws])=>ws.phases.map(p=>({...p,project,archived:false})));
table.hq_project_settings=[{project:'Book Nook',archived:true}];
table.hq2_finance_snapshots=JSON.parse(localStorage.getItem('qa-finance-totals')||'[]');
table.hq2_finance_items=JSON.parse(localStorage.getItem('qa-finance-items')||'[]');

table.hq2_oura_daily=JSON.parse(localStorage.getItem('qa-hq2_oura_daily')||'[]');
table.hq2_health_daily=JSON.parse(localStorage.getItem('qa-hq2_health_daily')||JSON.stringify([{day:date,owner_id:owner,source:'oura_manual',sleep_minutes:423,sleep_score:79,readiness_score:81,activity_score:76,steps:5812,resting_hr:61,hrv_ms:45}]));
table.hq2_health_labs=JSON.parse(localStorage.getItem('qa-hq2_health_labs')||'[]');
table.hq2_health_care=JSON.parse(localStorage.getItem('qa-hq2_health_care')||JSON.stringify([{id:'old-care',owner_id:owner,day:date,title:'Previously logged moment',notes:'Preserved history'}]));
table.hq2_personal_items=JSON.parse(localStorage.getItem('qa-hq2_personal_items')||'[]');
table.hq_wellbeing_checkins=[{checkin_date:date,mood:4,energy:3,rested:3,sleep_minutes:420,notes:'Synthetic QA check-in'}];
table.hq_workout_completions=[{id:1,completed_on:date,routine_name:'Gentle walk'}];
table.hq_weight_logs=JSON.parse(localStorage.getItem('qa-hq_weight_logs')||JSON.stringify(table.hq_weight_logs));
table.hq_weight_goals=JSON.parse(localStorage.getItem('qa-hq_weight_goals')||'[]');
table.hq_workout_routines=[];
let next=4;
export function createClient(){
let callback;const signed=()=>localStorage.getItem('qa-hq2-signed')!=='no';
const reply=(data,error=null)=>Promise.resolve({data,error});
return {auth:{getUser:()=>reply({user:signed()?{id:owner}:null}),getSession:()=>reply({session:signed()?{user:{id:owner},access_token:'mock-preview'}:null}),onAuthStateChange:fn=>{callback=fn;return {data:{subscription:{unsubscribe(){}}}}},signInWithPassword:()=>{localStorage.setItem('qa-hq2-signed','yes');return reply({user:{id:owner}})},signOut:()=>{localStorage.setItem('qa-hq2-signed','no');callback?.('SIGNED_OUT');return reply(null)}},
rpc(name,args){
 if(name==='hq_coming_snapshot')return reply(events);
 if(name==='hq_coming_change'){const row={id:args.p_id,owner_id:owner,version:1,...args.p_values};events.push(row);return reply({entry_id:args.p_id,entry:row});}
 if(name==='hq_project_workspace')return reply(ensure(load(),args.p_project));
 if(name==='hq_project_snapshot'){const project=args.p_project,ws=ensure(load(),project);return reply({revision:'fixture',sections:ws.phases.map((p,i)=>({...p,project,position:i})),milestones:[]});}
 if(name==='hq_project_change'){const store=load(),project=args.p_project,ws=ensure(store,project),v=args.p_values;const row=ws.phases.find(p=>p.id===v.id);if(row)row.name=v.name;else ws.phases.push({id:v.id,name:v.name});save(store);return reply({revision:'fixture2',sections:ws.phases.map((p,i)=>({...p,project,position:i})),milestones:[]});}
 if(name==='hq_project_save_task'){const store=load(),ws=ensure(store,args.p_project),v=args.p_values;let row=ws.tasks.find(x=>x.key===args.p_key);if(!row){row={key:'task:'+args.p_request};ws.tasks.push(row);}Object.assign(row,v);save(store);return reply(row);}
 return reply([]);
},
from(name){
 const q={filters:[],bounds:[],op:'list'},rows=table[name]||(table[name]=[]);
 const api={select:()=>api,order:()=>api,range:(a,b)=>{q.range=[a,b];return api},limit:()=>api,eq:(k,v)=>{q.filters.push([k,v]);return api},gte:(k,v)=>{q.bounds.push([k,v,'gte']);return api},lte:(k,v)=>{q.bounds.push([k,v,'lte']);return api},in:()=>api,single:()=>{q.single=true;return api},maybeSingle:()=>{q.single=true;return api},insert:v=>{q.op='insert';q.values=v;return api},upsert:v=>{q.op='upsert';q.values=v;return api},update:v=>{q.op='update';q.values=v;return api},delete:()=>{q.op='delete';return api},then:(ok,bad)=>{
  const matches=row=>q.filters.every(([k,v])=>row[k]===v||(!Object.hasOwn(row,k)&&['owner_id','user_id'].includes(k)))&&q.bounds.every(([k,v,op])=>op==='gte'?row[k]>=v:row[k]<=v);
  let result;
  if(name==='hq2_personal_items'&&q.op!=='list'&&localStorage.getItem('qa-personal-fail'))return reply(null,{message:'QA failed save'}).then(ok,bad);
  if(q.op==='list'){result=rows.filter(matches).slice(...(q.range?[q.range[0],q.range[1]+1]:[0]));result=q.single?result[0]||null:result;}
  else if(q.op==='update'){result=rows.find(matches)||null;if(result)Object.assign(result,q.values)}
  else if(q.op==='insert'){result={id:next++,completed:false,...q.values};rows.push(result);}
  else if(q.op==='delete'){let removed=null;for(let i=rows.length-1;i>=0;i--)if(matches(rows[i]))removed=rows.splice(i,1)[0];result=name==='hq2_personal_items'?removed:null;}
  else if(q.op==='upsert'&&name.startsWith('hq2_health_')){const vals=Array.isArray(q.values)?q.values:[q.values],key=name==='hq2_health_daily'?'day':'id';result=vals.map(v=>{const at=rows.findIndex(r=>r[key]===v[key]);if(at<0)rows.push(v);else rows[at]=v;return v;});if(!Array.isArray(q.values))result=result[0];}
  else if(q.op==='upsert'&&['hq_weight_logs','hq_weight_goals'].includes(name)){const idx=rows.findIndex(r=>name==='hq_weight_logs'?r.logged_on===q.values.logged_on:true);result={id:rows[idx]?.id??next++,...q.values};if(idx<0)rows.push(result);else rows[idx]=result;}
  else if(q.op==='upsert'){const key=name==='hq_planner_details'?'item_key':name.startsWith('hq2_finance_')?'id':'day';const at=rows.findIndex(x=>name==='hq_project_dashboard_layouts'?x.project===q.values.project&&x.scope===q.values.scope:x[key]===q.values[key]);if(name.startsWith('hq2_finance_')){result={created_at:new Date().toISOString(),version:1,...q.values};if(at<0)rows.push(result);else rows[at]=result;}
  else{if(at<0)rows.push(q.values);else rows[at]=q.values;result=q.values;}}
  if((name.startsWith('hq2_health_')||name==='hq2_personal_items'||name.startsWith('hq_weight_'))&&q.op!=='list')localStorage.setItem('qa-'+name,JSON.stringify(rows));if(name==='hq_project_dashboard_layouts'&&q.op==='upsert')localStorage.setItem('qa-layouts',JSON.stringify(rows));if(name==='hq2_finance_snapshots'&&q.op!=='list')localStorage.setItem('qa-finance-totals',JSON.stringify(rows));if(name==='hq2_finance_items'&&q.op!=='list')localStorage.setItem('qa-finance-items',JSON.stringify(rows));return reply(result).then(ok,bad);
 }};return api;}}}
