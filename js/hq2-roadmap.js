import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {createTaskRepository} from './task-repository.js';
import {createRoutineRepository} from './routine-repository.js';
import {weekTasks} from './recurrence.js';
import {ukCalendarDate,dateKey} from './dates.js';
import {currentRoadmapWeek} from './roadmap-week.js';
import {createProjectRepository} from './project-repository.js';
import {progress, ordered, projectRoute, projectDashboardRoute} from './project-core.js';
import {cardStats,scopePhase,scopedRows} from './project-dashboard-core.js';
import {gardenSubsections,legacyGardenSubsections} from './garden-roadmap-core.js';
import {createFinance2Repository} from './finance2-repository.js';
import {accountSummary,DEBTS} from './finance2-core.js';
import {gbp} from './money-core.js';
import {createHealth2Repository} from './health2-repository.js?v=hq29';
import {recentRange,within,newest,sleepText,average} from './health2-core.js';
const client=createClient('https://rilqlmsojlplbaoxkztc.supabase.co','sb_publishable_3jueoHvfgcnIlCkVpRKwWQ_6iWLG627');
const $=id=>document.getElementById(id);
const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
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
async function health(token,allowSync=true){
 const {from,to}=recentRange();
 const [daily,checkins,goals]=await Promise.allSettled([createHealth2Repository(client).daily(),client.auth.getUser().then(async({data,error})=>{if(error||!data?.user)throw Error('Sign in');const result=await client.from('hq_wellbeing_checkins').select('checkin_date,mood,energy,sleep_minutes').eq('user_id',data.user.id).gte('checkin_date',from).lte('checkin_date',to);if(result.error)throw result.error;return result.data||[];}),list('hq_wellbeing_goals','id,title,milestones,target_date')]);
 if(!current(token))return;
 const trend=$('health-trend'),detail=$('health-summary');trend.replaceChildren();detail.replaceChildren();
 const rows=daily.status==='fulfilled'?within(daily.value,'day',{from,to}):[],r=newest(rows.filter(x=>x.readiness_score!=null),'day'),sl=newest(rows.filter(x=>x.sleep_minutes!=null),'day');
 const c=checkins.status==='fulfilled'?within(checkins.value,'checkin_date',{from,to}):[],m=average(c,'mood'),sleep=average(c,'sleep_minutes');
 const fmt=d=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'Europe/London'}).format(new Date(d+'T12:00:00Z'));
 if(r){trend.append(node('span',r.readiness_score+' / 100','metric-large'),node('span','Readiness · '+fmt(r.day),'metric-caption'));if(sl)heart(detail,'Sleep: '+sleepText(sl.sleep_minutes)+' · '+fmt(sl.day));}
 else if(sl)trend.append(node('span',sleepText(sl.sleep_minutes),'metric-large'),node('span','Sleep · '+fmt(sl.day),'metric-caption'));
 else if(sleep!==null)trend.append(node('span',sleepText(sleep),'metric-large'),node('span','Planner sleep average · 7 days','metric-caption'));
 else trend.append(node('span','—','metric-large'),node('span',daily.status==='fulfilled'?'Sleep & recovery · no recent readings':'Ring readings not available yet','metric-caption'));
 if(m!==null)heart(detail,'Mood: '+m.toFixed(1)+' / 5 · last 7 days');
 if(goals.status==='fulfilled'){const active=goals.value.find(x=>!x.milestones?.length||x.milestones.some(m=>!m.done));heart(detail,active?.title||'Personal goals');}
 else heart(detail,'Goals unavailable');
 if(allowSync&&current(token)){const repo=createHealth2Repository(client);void repo.oura.status().then(s=>s.connected&&!s.needs_reconnect&&current(token)?repo.oura.sync(true):null).then(r=>{if(r&&!r.skipped&&current(token))void health(token,false);}).catch(()=>{});}
}
async function finances(token){
 const host=$('finance-summary');
 try{
   const rows=await createFinance2Repository(client).loadSnapshots();
   if(!current(token))return;
   host.replaceChildren();
   for(const [key,label] of [['overdraft','Overdraft'],['credit_card','Credit card'],['project_fund','Project funds'],['savings','Savings'],['house','House']]){
     const a=accountSummary(rows,key),isDebt=DEBTS.includes(key);
     const value=a.balance===null?'Not set':a.percent!==null&&isDebt?a.percent+'%':a.percent!==null&&a.target!==null?a.percent+'%':gbp(a.balance);
     bar(host,label,value,a.percent);
   }
 }catch{
   if(current(token)){host.replaceChildren(node('p','New finance totals not available yet','metric-caption'));}
 }
}
async function projectWorkspace(project) {
 const {data,error}=await client.rpc('hq_project_workspace',{p_project:project});
 if(error||!data||!['phases','tasks','shopping','records'].every(k=>Array.isArray(data[k])))return null;
 return data;
}
function renderGardenSubsections(host,{next,hasSubsections}){
 for(const {name,stats} of next){
   // Keep the existing small progress bars and card sizing.
   bar(host,name,stats.percent+'%',stats.percent);
   host.lastElementChild.querySelector('.bar-label span').title=name;
 }
 if(!next.length)host.append(node('p',hasSubsections?'♡ All subsections complete':'No area milestones yet','metric-caption'));
}
async function garden(token){
 const ws=await projectWorkspace('Garden').catch(()=>null);
 if(ws){
   if(!current(token))return;
   const p=cardStats(ws,'all',{kind:'tasks',phase:''}),host=$('garden-summary');host.replaceChildren();
   ring('garden-ring',p.percent,'Garden completion');text('garden-label',p.total?p.completed+' of '+p.total+' complete':'Not started');
   renderGardenSubsections(host,gardenSubsections(ws));
   return;
 }
 const data=await createProjectRepository(client).load('Garden');
 if(!current(token))return;
 const visibleSections=data.sections.filter(s=>!s.archived),ids=new Set(visibleSections.map(s=>s.id)),p=progress(data.milestones.filter(m=>ids.has(m.section_id))),host=$('garden-summary');host.replaceChildren();
 ring('garden-ring',p.total?p.percent:null,'Garden completion');text('garden-label',p.label);
 renderGardenSubsections(host,legacyGardenSubsections(data));
}
async function command(token){
 const ws=await projectWorkspace('Home Projects').catch(()=>null);
 if(ws){
   if(!current(token))return;
   const s=scopePhase(ws,'command'),host=$('command-summary');host.replaceChildren();
   if(!s||s.archived){ring('command-ring',null,'Command station progress');text('command-label',s?'Archived':'Not set up yet');heart(host,s?'Restore command station':'Set up command station');return;}
   const c={kind:'tasks',phase:''},p=cardStats(ws,'command',c),tasks=scopedRows(ws,'command',c);
   ring('command-ring',p.percent,'Command station completion');text('command-label',p.total?p.completed+' of '+p.total+' complete':'Not started');
   for(const t of tasks.filter(x=>!x.completed&&!x.optional&&!['deferred','cancelled'].includes(x.status)).slice(0,1))heart(host,t.title);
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
 for(const t of tasks.filter(m=>!m.completed).slice(0,1))heart(host,t.name);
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
