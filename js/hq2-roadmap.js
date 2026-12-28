import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {createTaskRepository} from './task-repository.js';
import {createRoutineRepository} from './routine-repository.js';
import {weekTasks} from './recurrence.js';
import {ukCalendarDate,dateKey} from './dates.js';
import {currentRoadmapWeek} from './roadmap-week.js';
import {createProjectRepository} from './project-repository.js';
import {progress, ordered, projectRoute, projectDashboardRoute} from './project-core.js';
import {cardStats,scopePhase,scopedRows} from './project-dashboard-core.js';
import {debtTotals,savingsBalances} from './finance-core.js';
const client=createClient('https://rilqlmsojlplbaoxkztc.supabase.co','sb_publishable_3jueoHvfgcnIlCkVpRKwWQ_6iWLG627');
const $=id=>document.getElementById(id);
const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
const fmt=n=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',maximumFractionDigits:0}).format(Number(n)/100);
const text=(id,content)=>{$(id).textContent=content;};
function heart(target,content){target.append(node('p','♡ '+content,'heart-line'));}
function ring(id,percent,label){
 const el=$(id),value=percent==null?'—':Math.max(0,Math.min(100,percent))+'%';
 el.style.setProperty('--progress',percent==null?'0%':value);el.querySelector('span').textContent=value;
 el.setAttribute('aria-label',label+': '+(percent==null?'not available':value));
}
function bar(target,label,value,percent){
 const row=node('div',undefined,'bar-line'),top=node('div',undefined,'bar-label');
 top.append(node('span',label),node('b',value));row.append(top);
 if(percent!=null){const track=node('div',undefined,'bar-track'),i=node('i');i.style.width=Math.max(0,Math.min(100,percent))+'%';track.append(i);row.append(track);}
 target.append(row);
}
async function list(table,columns='*',order='id'){
 const rows=[];
 for(let offset=0;;offset+=500){
   const {data,error}=await client.from(table).select(columns).order(order).range(offset,offset+499);
   if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)return rows;
 }
}
let epoch=0,activeOwner;
const current=(token)=>token===epoch;
const initialMessages={ 'planner-label':'Weekly task progress','planner-next':'♡ Your week at a glance','garden-label':'Overall project progress','command-label':'Overall project progress'};
function reset(){
 for(const [id,x] of Object.entries(initialMessages))text(id,x);
 for(const id of ['planner-ring','garden-ring','command-ring'])ring(id,null,'Progress');
 for(const id of ['finance-summary','garden-summary','command-summary','health-summary','health-trend'])$(id).replaceChildren(node('p','Not loaded','metric-caption'));
 $('command-card').href='./index.html'+projectDashboardRoute('Home Projects','command');
}
async function planner(token){
 const [tasks,extras]=await Promise.all([createTaskRepository(client).list(),createRoutineRepository(client).list()]);
 const w=currentRoadmapWeek(),visible=weekTasks(tasks,extras.routines,extras.exceptions,extras.positions,w.key,w.end,dateKey(ukCalendarDate())).filter(x=>!x.skipped),m=progress(visible);
 if(!current(token))return;
 ring('planner-ring',m.total?m.percent:null,'Weekly tasks complete');
 text('planner-label',m.total?m.completed+' of '+m.total+' tasks complete':'No tasks scheduled');
 text('planner-next','♡ '+w.label);
}
async function health(token){
 const [weights,goals]=await Promise.allSettled([list('hq_weight_logs','id,logged_on,pounds'),list('hq_wellbeing_goals','id,title,milestones,target_date')]);
 if(!current(token))return;
 const trend=$('health-trend'),detail=$('health-summary');trend.replaceChildren();detail.replaceChildren();
 if(weights.status==='fulfilled'){
   const values=weights.value.filter(r=>r.pounds!=null&&Number.isFinite(Number(r.pounds))).sort((a,b)=>a.logged_on.localeCompare(b.logged_on)).slice(-20);
   if(values.length>=2){
     const ys=values.map(x=>Number(x.pounds)),lo=Math.min(...ys),hi=Math.max(...ys),span=hi-lo||1;
     const p=ys.map((v,i)=>[4+i/(ys.length-1)*152,50-((v-lo)/span)*40]);
     const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 160 58');svg.setAttribute('role','img');svg.setAttribute('aria-label','Weight trend across '+values.length+' recorded measurements');
     const line=document.createElementNS(svg.namespaceURI,'polyline');line.setAttribute('points',p.map(x=>x.join(',')).join(' '));line.setAttribute('fill','none');line.setAttribute('stroke','#652F35');line.setAttribute('stroke-width','2');line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-linejoin','round');svg.append(line);trend.append(svg,node('span','Weight trend · '+values.length+' logs','metric-caption'));
   }else if(values.length===1){trend.append(node('span',Number(values[0].pounds).toLocaleString('en-GB')+' lb','metric-large'),node('span','Latest logged weight','metric-caption'));}
   else trend.append(node('p','No weight measurements yet','metric-caption'));
 }else trend.append(node('p','Weight records unavailable','metric-caption'));
 if(goals.status==='fulfilled'){
   const g=goals.value,active=g.find(x=>!x.milestones?.length||x.milestones.some(m=>!m.done));
   heart(detail,active?.title||'No current milestone');
   const done=g.flatMap(x=>Array.isArray(x.milestones)?x.milestones:[]).filter(x=>x.done);
   if(done.length)heart(detail,done.at(-1).text||'Milestone achieved');
 }else heart(detail,'Milestones unavailable');
}
async function finances(token){
 const [debts,pots]=await Promise.allSettled([Promise.all([list('hq_debt_accounts'),list('hq_debt_entries')]),Promise.all([list('hq_savings_pots'),list('hq_savings_entries')])]);
 if(!current(token))return;
 const host=$('finance-summary');host.replaceChildren();
 if(debts.status==='fulfilled'){
   const [a,e]=debts.value;for(const d of debtTotals(a,e))bar(host,d.name,d.progress+'%',d.progress);
   if(!a.length)host.append(node('p','No debts configured','metric-caption'));
 }else host.append(node('p','Debt balances unavailable','metric-caption'));
 if(pots.status==='fulfilled'){
   const [a,e]=pots.value;const summaries=savingsBalances(a,e);
   for(const [label,matcher] of [['Savings',/^(general |personal )?savings$/i],['House',/house|home deposit/i]]){
     const pot=summaries.find(p=>matcher.test(p.name)&&!p.archived);
     if(!pot){bar(host,label,'Not set',null);continue;}
     const target=Number(pot.target_pence||0),percent=target>0?Math.round(Number(pot.balance)*100/target):null;
     bar(host,label,percent==null?fmt(pot.balance):percent+'%',percent);
   }
 }else host.append(node('p','Savings unavailable','metric-caption'));
}
async function projectWorkspace(project) {
 const {data,error}=await client.rpc('hq_project_workspace',{p_project:project});
 if(error||!data||!['phases','tasks','shopping','records'].every(k=>Array.isArray(data[k])))return null;
 return data;
}
async function garden(token){
 const ws=await projectWorkspace('Garden').catch(()=>null);
 if(ws){
   if(!current(token))return;
   const p=cardStats(ws,'all',{kind:'tasks',phase:''}),host=$('garden-summary');host.replaceChildren();
   ring('garden-ring',p.percent,'Garden completion');text('garden-label',p.total?p.completed+' of '+p.total+' complete':'Not started');
   const phases=ws.phases.filter(x=>!x.archived).map(x=>({phase:x,stats:cardStats(ws,'all',{kind:'tasks',phase:x.id})})).filter(x=>x.stats.total);
   const selected=phases.filter(x=>/shed|patio|pond/i.test(x.phase.name));
   for(const {phase,stats} of (selected.length?selected:phases).slice(0,3))bar(host,phase.name,stats.percent+'%',stats.percent);
   if(!phases.length)host.append(node('p','No area milestones yet','metric-caption'));
   return;
 }
 const data=await createProjectRepository(client).load('Garden');
 if(!current(token))return;
 const visibleSections=data.sections.filter(s=>!s.archived),ids=new Set(visibleSections.map(s=>s.id)),p=progress(data.milestones.filter(m=>ids.has(m.section_id))),host=$('garden-summary');host.replaceChildren();
 ring('garden-ring',p.total?p.percent:null,'Garden completion');text('garden-label',p.label);
 const list=ordered(visibleSections).filter(s=>data.milestones.some(m=>m.section_id===s.id));
 const preferred=list.filter(s=>/shed|patio|pond/i.test(s.name));
 for(const s of (preferred.length?preferred:list).slice(0,3)){
   const q=progress(data.milestones.filter(m=>m.section_id===s.id));bar(host,s.name,q.percent+'%',q.percent);
 }
 if(!list.length)host.append(node('p','No milestones yet','metric-caption'));
}
async function command(token){
 const ws=await projectWorkspace('Home Projects').catch(()=>null);
 if(ws){
   if(!current(token))return;
   const s=scopePhase(ws,'command'),host=$('command-summary');host.replaceChildren();
   if(!s||s.archived){ring('command-ring',null,'Command station progress');text('command-label',s?'Archived':'Not set up yet');heart(host,s?'Restore command station':'Set up command station');return;}
   const c={kind:'tasks',phase:''},p=cardStats(ws,'command',c),tasks=scopedRows(ws,'command',c);
   ring('command-ring',p.percent,'Command station completion');text('command-label',p.total?p.completed+' of '+p.total+' complete':'Not started');
   for(const t of tasks.filter(x=>!x.completed&&!x.optional&&!['deferred','cancelled'].includes(x.status)).slice(0,3))heart(host,t.title);
   if(!tasks.some(x=>!x.completed&&!x.optional&&!['deferred','cancelled'].includes(x.status)))host.append(node('p',p.total?'All tasks complete':'No tasks yet','metric-caption'));
   return;
 }
 const data=await createProjectRepository(client).load('Home Projects');
 if(!current(token))return;
 const s=data.sections.find(x=>!x.archived&&/command\s*(?:station|centre|center)/i.test(x.name)),host=$('command-summary');host.replaceChildren();
 if(!s){ring('command-ring',null,'Command station progress');text('command-label','Not set up yet');heart(host,'Set up command station');return;}
 $('command-card').href='./index.html'+projectDashboardRoute('Home Projects','command');
 const tasks=ordered(data.milestones.filter(m=>m.section_id===s.id)),p=progress(tasks);
 ring('command-ring',p.total?p.percent:null,'Command station completion');text('command-label',p.label);
 for(const t of tasks.filter(m=>!m.completed).slice(0,3))heart(host,t.name);
 if(!tasks.some(m=>!m.completed))host.append(node('p',p.total?'All tasks complete':'No tasks yet','metric-caption'));
}
async function refresh(){
 const token=++epoch;reset();$('roadmap-date').textContent=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'}).format(new Date());text('roadmap-status','Connecting to your plans…');$('roadmap-refresh').disabled=true;
 try{
   const {data,error}=await client.auth.getUser();if(error||!data?.user){if(current(token))text('roadmap-status','Sign in through Planner to see your live statistics.');return;}
   activeOwner=data.user.id;
   const results=await Promise.allSettled([planner(token),health(token),finances(token),garden(token),command(token)]);
   if(current(token))text('roadmap-status',results.some(x=>x.status==='rejected')?'Some statistics are unavailable. Refresh to try again.':'');
 } catch{if(current(token))text('roadmap-status','Could not connect. Refresh to try again.');}
 finally{if(current(token))$('roadmap-refresh').disabled=false;}
}
$('roadmap-date').textContent=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'}).format(new Date());
$('roadmap-refresh').addEventListener('click',refresh);
window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
window.addEventListener('storage',e=>{if(e.key==='hq-roadmap-planner-change')void refresh();});
client.auth.onAuthStateChange?.((event,session)=>{
 if(event==='SIGNED_OUT'||(activeOwner&&session?.user?.id&&session.user.id!==activeOwner)){++epoch;activeOwner=null;reset();text('roadmap-status','Sign in through Planner to see your live statistics.');$('roadmap-refresh').disabled=false;}
 if(event==='SIGNED_IN'&&session?.user?.id&&session.user.id!==activeOwner)setTimeout(()=>void refresh(),0);
});
void refresh();
