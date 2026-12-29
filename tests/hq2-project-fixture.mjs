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
const initial={Garden:{archived:false,phases:[{id:land,name:'Landscaping'},{id:des,name:'Design'},{id:clean,name:'Clean up'}],tasks:[{key:'task:11',title:'Measure the path',phase_id:land,completed:true},{key:'task:12',title:'Lay stepping stones',phase_id:land},{key:'task:13',title:'Wash slabs',phase_id:clean}],shopping:[{id:'purchase1',item:'Cercis tree',project_phase_id:land,status:'planned',estimated_pence:9600,priority:'high'},{id:'purchase2',item:'Path gravel',project_phase_id:land,status:'planned',estimated_pence:4000}],records:[{id:'decision1',kind:'decisions',title:'Choose central island design',phase_id:des,status:'pending',details:{description:'Rocky island plan'}}]},'Home Projects':{archived:false,phases:[{id:commandId,name:'Command station'},{id:'00000000-0000-4000-8000-000000000125',name:'Living room'},{id:'00000000-0000-4000-8000-000000000126',name:'Workshop'},{id:'00000000-0000-4000-8000-000000000127',name:'Bedroom'}],tasks:[{key:'task:21',title:'Measure cupboard',phase_id:commandId,completed:true},{key:'task:22',title:'Choose cabinetry',phase_id:commandId}],shopping:[{id:'purchase3',item:'Storage baskets',project_phase_id:commandId,status:'planned',estimated_pence:2200}],records:[]}};
// A synthetic analogue of the populated Command station, with a linked Planner task.
const command=initial['Home Projects'];
const chapters=[[null,6],['LÄSTARE cleaning cupboard',20],['LÄSTARE pantry cupboard',14],['Power & cable management',12],['Ceiling extensions & walnut trim',10],['Lighting & smart controls',20],['Painting & finishing',12],['Heated airer enclosure',8],['Bin unit',3],['Final integration',5]];
command.tasks=chapters.flatMap(([tag,count],g)=>Array.from({length:count},(_,i)=>({key:'milestone:qa-'+g+'-'+i,milestone_id:'qa-'+g+'-'+i,phase_id:commandId,position:chapters.slice(0,g).reduce((sum,c)=>sum+c[1],0)+i,title:g===0&&i===0?'Book a skip bag':g===0&&i===1?'Sort timber offcuts':g===1&&i===0?'Choose cabinetry':(tag||'Preparation')+' task '+(i+1),completed:false,tags:tag?[tag]:[],minutes:g===0&&i===0?15:null,weather:'any',...(g===0&&i===0?{planner_id:21,scheduled_date:date}:{})})));
command.shopping=Array.from({length:18},(_,i)=>({id:'purchase'+(i+3),item:i?'Supply '+(i+1):'Storage baskets',project_phase_id:commandId,status:'planned',estimated_pence:i?null:2200,priority:i?'medium':'high'}));
command.records=[...Array.from({length:9},(_,i)=>({id:'measure'+i,kind:'measurements',title:'Measure cupboard '+(i+1),phase_id:commandId,status:'pending',details:{dimensions:'Width and height',notes:'Check clearances'}})),...Array.from({length:10},(_,i)=>({id:'decision'+i,kind:'decisions',title:'Decision '+(i+1),phase_id:commandId,status:i<3?'complete':'pending',details:{description:'Cabinetry specification',final:i<3?'Walnut trim':''}})),...Array.from({length:2},(_,i)=>({id:'note'+i,kind:'notes',title:'Saved note '+(i+1),phase_id:commandId,status:'pending',details:{content:'A journal entry about our project.'}}))];
const load=()=>JSON.parse(localStorage.getItem('qa-workspace')||JSON.stringify(initial));
const save=val=>localStorage.setItem('qa-workspace',JSON.stringify(val));
const ensure=(store,project)=>store[project]||(store[project]={archived:false,phases:[],tasks:[],shopping:[],records:[]});
table.hq_project_dashboard_layouts=JSON.parse(localStorage.getItem('qa-layouts')||'[]');
let next=4;
export function createClient(){
const reply=(data,error=null)=>Promise.resolve({data,error});
return {auth:{getUser:()=>reply({user:{id:owner}}),getSession:()=>reply({session:{user:{id:owner},access_token:'mock-preview'}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
rpc(name,args){
 if(name==='hq_coming_snapshot')return reply(events);
 if(name==='hq_coming_change'){const row={id:args.p_id,owner_id:owner,version:1,...args.p_values};events.push(row);return reply({entry_id:args.p_id,entry:row});}
 if(name==='hq_project_workspace')return reply(ensure(load(),args.p_project));
 if(name==='hq_project_snapshot'){const project=args.p_project,ws=ensure(load(),project);return reply({revision:'fixture',sections:ws.phases.map((p,i)=>({...p,project,position:i})),milestones:[]});}
 if(name==='hq_project_change'){const store=load(),project=args.p_project,ws=ensure(store,project),v=args.p_values;const row=ws.phases.find(p=>p.id===v.id);if(row)row.name=v.name;else ws.phases.push({id:v.id,name:v.name});save(store);return reply({revision:'fixture2',sections:ws.phases.map((p,i)=>({...p,project,position:i})),milestones:[]});}
 if(name==='hq_project_set_completion'){const store=load(),ws=ensure(store,args.p_project),row=ws.tasks.find(t=>t.key===args.p_key);if(localStorage.getItem('qa-fail-completion'))return reply(null,{message:'Synthetic network failure'});if(!row||!!row.completed!==args.p_expected)return reply(null,{message:'Stale completion'});row.completed=args.p_completed;save(store);return reply(row.completed);}
 if(name==='hq_project_save_task'){const store=load(),ws=ensure(store,args.p_project),v=args.p_values;let row=ws.tasks.find(x=>x.key===args.p_key);if(!row){row={key:'task:'+args.p_request};ws.tasks.push(row);}Object.assign(row,v);save(store);return reply(row);}
 return reply([]);
},
from(name){
 const q={filters:[],op:'list'},rows=table[name]||(table[name]=[]);
 const api={select:()=>api,order:()=>api,range:(a,b)=>{q.range=[a,b];return api},limit:()=>api,eq:(k,v)=>{q.filters.push([k,v]);return api},gte:()=>api,lte:()=>api,in:()=>api,single:()=>{q.single=true;return api},maybeSingle:()=>{q.single=true;return api},insert:v=>{q.op='insert';q.values=v;return api},upsert:v=>{q.op='upsert';q.values=v;return api},update:v=>{q.op='update';q.values=v;return api},delete:()=>{q.op='delete';return api},then:(ok,bad)=>{
  const matches=row=>q.filters.every(([k,v])=>row[k]===v||(!Object.hasOwn(row,k)&&['owner_id','user_id'].includes(k)));
  let result;
  if(q.op==='list'){const currentRows=name==='test_tasks'?[...rows,...load()['Home Projects'].tasks.filter(t=>t.planner_id).map(t=>({id:t.planner_id,project:'Home Projects',task:t.title,scheduled_date:t.scheduled_date,completed:t.completed}))]:rows;result=currentRows.filter(matches).slice(...(q.range?[q.range[0],q.range[1]+1]:[0]));result=q.single?result[0]||null:result;}
  else if(q.op==='update'){result=rows.find(matches);Object.assign(result,q.values)}
  else if(q.op==='insert'){result={id:next++,completed:false,...q.values};rows.push(result);}
  else if(q.op==='upsert'){const key=name==='hq_planner_details'?'item_key':'day';const at=rows.findIndex(x=>name==='hq_project_dashboard_layouts'?x.project===q.values.project&&x.scope===q.values.scope:x[key]===q.values[key]);if(at<0)rows.push(q.values);else rows[at]=q.values;result=q.values;}
  if(name==='hq_project_dashboard_layouts'&&q.op==='upsert')localStorage.setItem('qa-layouts',JSON.stringify(rows));return reply(result).then(ok,bad);
 }};return api;}}}
