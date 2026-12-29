import {dailyHistoryRows} from './oura-client.js?v=2';
import {HEALTH_PAGES,HEALTH_CARDS,healthRoute,recentRange,today,within,newest,average,sleepText,goalSummary,DAILY_FIELDS,cleanDaily,cleanLab,parseLabRows,cleanCare} from './health2-core.js?v=hq32';
import {calendarDate,addDays,dateKey,ukCalendarDate} from './dates.js';
import {createWellbeingGoals} from './wellbeing-goals.js';
import {createWorkoutLibrary} from './workout-library.js';
import {createWeightTracker,weightSummary,formatWeight} from './weight-tracker.js?v=hq32';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const p=(text,cls='health2-small')=>el('p',text,cls);
function link(text,href,cls='health2-link'){const a=el('a',text,cls);a.href=href;return a;}
function button(text,fn,cls='health2-button'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;}
const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
const dayLabel=d=>d?fmt.format(calendarDate(d)):'Not recorded';
const metric=(v,s='')=>v==null?'—':String(v)+s;
const avgText=(v,s='')=>v==null?'—':v.toFixed(1)+s;
const sourceLabel=r=>r.source==='oura'?'Oura · synced automatically':r.source==='oura_manual'?'Oura · entered manually':'Manual reading';
function line(host,label,value,cls='health2-line'){const row=el('div',null,cls);row.append(el('span',label),el('strong',value));host.append(row);}
function panel(title){const sec=el('section',null,'health2-panel');sec.append(el('h2',title));return sec;}
function gridStats(host,stats){const grid=el('div',null,'health2-stats');for(const [label,value,caption] of stats){const box=el('div',null,'health2-stat');box.append(p(label),el('strong',value,'health2-value'));if(caption)box.append(p(caption));grid.append(box);}host.append(grid);}
function field(form,label,name,initial='',type='text',required=false,maxlength=0){const wrap=el('label',null,'health2-field'),input=el(type==='textarea'?'textarea':'input');input.name=name;if(type!=='textarea')input.type=type;else input.rows=3;input.value=initial??'';input.required=required;if(maxlength)input.maxLength=maxlength;if(type==='date')input.max=today();wrap.append(el('span',label),input);form.append(wrap);return input;}
function selectField(form,label,name,options,value){const wrap=el('label',null,'health2-field'),input=el('select');input.name=name;for(const [v,label] of options){const opt=el('option',label);opt.value=v;input.append(opt);}input.value=value;wrap.append(el('span',label),input);form.append(wrap);return input;}
function read(form){return Object.fromEntries(new FormData(form));}
function progress(host,value,label){if(value==null)return;const bar=el('progress');bar.max=100;bar.value=value;bar.setAttribute('aria-label',label);host.append(bar);}
function weekChart(host,rows,key,dateKeyName,title,max,format=String){
 const sec=panel(title),chart=el('div',null,'health2-chart'),start=calendarDate(recentRange().from),map=new Map(rows.map(r=>[r[dateKeyName],r[key]]));
 for(let i=0;i<7;i++){const date=addDays(start,i),key=dateKey(date),v=map.get(key),col=el('div',null,'health2-chart-col'),track=el('div',null,'health2-track'),bar=el('div',null,'health2-bar');
   bar.style.height=v==null?'0%':Math.min(100,Math.max(0,Number(v)/max*100))+'%';track.append(bar);col.append(el('span',v==null?'—':format(v),'health2-chart-amount'),track,el('small',new Intl.DateTimeFormat('en-GB',{weekday:'short'}).format(date)));chart.append(col);}
 sec.append(chart,p('Last 7 days · missing readings are left blank'));host.append(sec);
}
const countLabel=(n,singular,plural=singular+'s')=>n+' '+(n===1?singular:plural);
const CARD_SUB={sleep:'Rest & recharge',movement:'Moving in ways you enjoy',mind:'How you’re feeling',physical:'Blood tests & health records',care:'Little things you want for yourself',goals:'Small steps that matter',weight:'Weigh-ins & your personal goal'};
export function createHealth2View({root,repository,wellbeingRepository,workoutRepository,goalsRepository,weightRepository,isSignedIn,signIn}){
 let page='home',active=false,seenSignedIn=false,epoch=0,loading=false,saving=false,modal=null,child=null,records={},failures={},ouraStatus=null,ouraBusy=false,ouraMessage='';
 const range=()=>recentRange(),daily=()=>records.daily==null?null:within(records.daily,'day',range()),checkins=()=>records.checkins==null?null:within(records.checkins,'checkin_date',range());
 function availability(key){return failures[key]?'Unavailable — try again':records[key]==null?'Loading…':null;}
 function dismiss(){if(modal){const old=modal;modal=null;old.close();old.remove();}child?.show(false);child=null;}
 function close(){++epoch;active=false;loading=false;saving=false;dismiss();records={};failures={};ouraStatus=null;ouraBusy=false;ouraMessage='';root.replaceChildren();}
 async function refresh(){
   if(!active||!isSignedIn()||loading||saving||modal?.open||['goals','workouts','weight'].includes(page))return;
   const token=epoch;loading=true;render();
   const r=recentRange(ukCalendarDate(),30);
   const sources={daily:()=>repository.daily(),labs:()=>repository.labs(),care:()=>repository.care(),careGoals:()=>repository.careGoals(),checkins:()=>wellbeingRepository.list(r.from,r.to),workouts:()=>workoutRepository.completions(),goals:()=>goalsRepository.list(),...(page==='home'?{weights:()=>weightRepository.list(),weightGoal:()=>weightRepository.goal()}:{})};
   const keys=Object.keys(sources),results=await Promise.allSettled(keys.map(k=>sources[k]()));
   if(token!==epoch||!active||!isSignedIn())return;
   keys.forEach((key,i)=>{const res=results[i];if(res.status==='fulfilled'){records[key]=res.value;delete failures[key];}else{records[key]=null;failures[key]=true;}});
   loading=false;render();
   if(['home','sleep','movement'].includes(page))void checkOura(token);
 }
 async function checkOura(token){
   if(!repository.oura||ouraBusy||!active||!isSignedIn())return;
   ouraBusy=true;
   try{
     const status=await repository.oura.status();if(token!==epoch||!active||!isSignedIn())return;
     ouraStatus=status;updateOuraPanel();
     if(status.connected&&!status.needs_reconnect){
       const sync=await repository.oura.sync(true);if(token!==epoch||!active||!isSignedIn())return;
       ouraStatus={...status,...sync};if(!sync.skipped){const rows=await repository.daily();if(token!==epoch||!active||!isSignedIn())return;records.daily=rows;ouraMessage=sync.days?'Readings updated.':'No new readings yet. Sync your ring in the Oura app first.';}
     }
   }catch(e){if(token===epoch)ouraMessage=e.message||'Oura is temporarily unavailable.';}
   finally{if(token===epoch){ouraBusy=false;if(active&&!modal?.open&&!saving){if(ouraStatus?.days)render();else updateOuraPanel();}}}
 }
 async function ouraAction(action){
   if(ouraBusy||!active||!isSignedIn())return;
   if(action==='disconnect'&&!confirm('Disconnect Oura from HQ? Saved readings will remain. You can revoke access in Oura separately.'))return;
   if(action==='erase'&&!confirm('Delete all Oura-imported readings from HQ? Your manual entries will remain.'))return;
   const token=epoch;ouraBusy=true;ouraMessage='';render();
   try{
     if(action==='start'){const url=await repository.oura.start();if(token===epoch&&active&&isSignedIn())location.assign(url);return;}
     if(action==='sync'){const result=await repository.oura.sync();if(token!==epoch)return;ouraStatus={...ouraStatus,...result};ouraMessage=result.skipped?'Sync was requested recently. Try again shortly.':result.days?'Oura readings updated.':'No readings returned yet. Open Oura to sync your ring.';}
     if(action==='disconnect'){await repository.oura.disconnect();ouraMessage='Disconnected from HQ. For full revocation, remove HQ in your Oura account.';}
     if(action==='erase'){await repository.oura.erase();ouraMessage='Imported readings removed. Manual entries are unchanged.';}
     if(token===epoch&&isSignedIn()){const [status,rows]=await Promise.all([repository.oura.status(),repository.daily()]);if(token===epoch){ouraStatus=status;records.daily=rows;}}
   }catch(e){if(token===epoch){ouraMessage=e.message||'Oura is unavailable.';try{const status=await repository.oura.status();if(token===epoch)ouraStatus=status;}catch{}}}
   finally{if(token===epoch){ouraBusy=false;if(active&&!modal?.open&&!saving)render();}}
 }
 function updateOuraPanel(){const old=root.querySelector('.health2-oura-panel');if(old)old.replaceWith(ouraPanel());}
 function ouraPanel(){
   const sec=panel('Oura ring'),status=ouraStatus,actions=el('div',null,'health2-actions');sec.classList.add('health2-oura-panel');
   const msg=new URLSearchParams(location.search).get('oura');
   if(msg){const messages={connected:'Oura authorised. Checking for your first readings…',denied:'Oura access was declined.',expired:'The connection request expired. Please try again.',invalid:'The connection request was invalid. Please try again.',failed:'Oura could not complete authorisation. Please try again.',already:'A connection already exists.',unavailable:'Oura setup is not available yet.'};if(messages[msg])ouraMessage=messages[msg];const url=new URL(location.href);url.searchParams.delete('oura');history.replaceState(null,'',url);}
   sec.append(p(status?.connected?(status.needs_reconnect?'Reconnect required':'Connected · read-only'):status?'Not connected':ouraBusy?'Checking connection…':'Connection status unavailable'));
   if(status?.last_sync)sec.append(p('Last synced: '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(new Date(status.last_sync))));
   if(status?.connected){if(!status.needs_reconnect)actions.append(button('Sync now',()=>ouraAction('sync'),'primary'));actions.append(button('Disconnect',()=>ouraAction('disconnect')));}
   else if(status){actions.append(button('Connect my Oura ring',()=>ouraAction('start'),'primary'));if(records.daily?.some(x=>x.oura))actions.append(button('Remove imported readings',()=>ouraAction('erase')));}
   else actions.append(button('Check connection',()=>checkOura(epoch)));
   for(const b of actions.children)b.disabled=ouraBusy;
   sec.append(actions,p('Automatic refresh when you open HQ (up to once an hour). Open the Oura app first to upload your ring readings. Manual entries stay separate.'));
   if(ouraMessage){const statusText=p(ouraMessage);statusText.setAttribute('role','status');sec.append(statusText);}
   sec.append(link('Manage sharing in Oura','https://cloud.ouraring.com/'));return sec;
 }
 function dialog(title,build,onSave){
   if(modal||saving||!active||!isSignedIn())return;
   const token=epoch,previous=document.activeElement,d=el('dialog',null,'health2-dialog'),form=el('form');modal=d;
   d.setAttribute('aria-label',title);form.append(el('h2',title));const reader=build(form),error=p('','health2-error');error.setAttribute('role','alert');
   const save=el('button','Save','primary');save.type='submit';const actions=el('div',null,'health2-actions');actions.append(button('Cancel',()=>d.close()),save);form.append(error,actions);d.append(form);document.body.append(d);
   d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
   d.addEventListener('close',()=>{d.remove();if(modal===d)modal=null;if(previous?.isConnected)previous.focus({preventScroll:true});},{once:true});
   form.addEventListener('submit',async e=>{e.preventDefault();if(saving||token!==epoch)return;const controls=[...form.elements];try{
     const values=reader();saving=true;controls.forEach(c=>c.disabled=true);error.textContent='';await onSave(values);
     if(token!==epoch)return;d.close();if(modal===d)modal=null;saving=false;await refresh();
   }catch(ex){if(token===epoch)error.textContent=ex.message||'Could not save.';}
   finally{if(token===epoch)saving=false;controls.forEach(c=>c.disabled=false);}});
   d.showModal();
 }
 function editDaily(row){
   dialog(row?'Edit daily reading':'Record daily reading',form=>{
     const readDate=field(form,'Date','day',row?.day||today(),'date',true),source=selectField(form,'Source','source',[['oura_manual','Oura app (manual entry)'],['manual','Other manual reading']],row?.source||'oura_manual');
     if(row)readDate.readOnly=true;
     const numFields={};for(const [key,[label,min,max]] of Object.entries(DAILY_FIELDS)){
       const display={sleep_minutes:'Total sleep (minutes)',sleep_score:'Sleep score (0–100)',readiness_score:'Readiness score (0–100)',activity_score:'Activity score (0–100)',steps:'Steps',resting_hr:'Resting heart rate (bpm)',hrv_ms:'HRV (ms)'}[key]||label;
       const inp=field(form,display,key,row?.[key],'number');inp.min=min;inp.max=max;inp.step=1;numFields[key]=inp;
     }
     form.firstChild.after(p('All metrics are optional. Enter only the readings you have.'));
     function fill(){if(row)return;const existing=records.daily?.find(x=>x.day===readDate.value)?.manual;source.value=existing?.source||'oura_manual';for(const [k,input] of Object.entries(numFields))input.value=existing?.[k]??'';}
     if(!row){readDate.addEventListener('change',fill);fill();}
     return ()=>cleanDaily(read(form));
   },values=>repository.saveDaily(values));
 }
 function labEditor(row){
   const id=row?.id||crypto.randomUUID();
   dialog(row?'Edit lab result':'Add lab result',form=>{
     field(form,'Test date','tested_on',row?.tested_on||today(),'date',true);
     field(form,'Test / panel','panel',row?.panel||'Medichecks Optimal Health Test','text',true,120);
     field(form,'Biomarker','marker',row?.marker,'text',true,120);
     field(form,'Result exactly as reported','result',row?.result,'text',true,80);
     field(form,'Unit (if provided)','unit',row?.unit,'text',false,40);
     field(form,'Lab reference range (as reported)','reference_range',row?.reference_range,'text',false,120);
     field(form,'Lab flag (if provided)','lab_flag',row?.lab_flag,'text',false,80);
     field(form,'Notes','notes',row?.notes,'textarea',false,1000);
     return ()=>cleanLab(read(form));
   },values=>repository.saveLab(values,id));
 }
 function bulkLabs(){
   let ids=[];
   dialog('Paste lab results',form=>{
     field(form,'Test date','tested_on',today(),'date',true);field(form,'Test / panel','panel','Medichecks Optimal Health Test','text',true,120);
     form.append(p('Copy rows from a spreadsheet, without its heading. Columns: biomarker, result, unit, lab reference range, lab flag. The last three can be empty. Check the values against your original report.'));
     const area=field(form,'Tab-separated rows','rows','','textarea',true);area.rows=8;area.maxLength=40000;
     return ()=>{const v=read(form),rows=parseLabRows(v.rows,v);if(ids.length!==rows.length)ids=rows.map(()=>crypto.randomUUID());return rows;};
   },rows=>repository.saveLabs(rows,ids));
 }
 function careGoalEditor(row){
   dialog(row?'Edit something for me':'Add something for me',form=>{
     const input=field(form,'Something I want to do','title',row?.title,'text',true,160);input.placeholder='Something just for you…';
     field(form,'Notes (optional)','notes',row?.notes,'textarea',false,1000);
     return ()=>read(form);
   },values=>repository.saveCareGoal(values,row?.id));
 }
 async function toggleCareGoal(row,control){
   if(saving||loading||!active){control.checked=!!row.completed;return;}
   const token=epoch,target=!row.completed;saving=true;control.disabled=true;
   try{const saved=await repository.completeCareGoal(row.id,target,!!row.completed);
      if(token!==epoch)return;records.careGoals=records.careGoals.map(x=>x.id===row.id?saved:x);
   }catch(error){if(token===epoch){control.checked=!!row.completed;root.append(p(error.message+' Refresh to check the saved state.','health2-error'));}}
   finally{if(token===epoch){saving=false;if(control.checked===target)render();else control.disabled=false;}}
 }
 async function removeCareGoal(row){
   if(saving||loading||!confirm('Remove this item from your personal list?'))return;const token=epoch;saving=true;
   try{await repository.removeCareGoal(row.id);if(token===epoch){records.careGoals=records.careGoals.filter(x=>x.id!==row.id);render();}}
   catch(error){if(token===epoch)root.append(p(error.message,'health2-error'));}
   finally{if(token===epoch)saving=false;}
 }
 async function remove(kind,key,label){
   if(saving||!confirm('Delete '+label+'? This cannot be undone.'))return;
   const token=epoch;saving=true;
   try{await repository.remove(kind,key);if(token===epoch){saving=false;await refresh();}}
   catch{if(token===epoch){saving=false;root.append(p('Could not delete the record. Try again.','health2-error'));}}
 }
 function cardContent(card,key){
   const d=daily(),c=checkins(),latest=d&&newest(d.filter(r=>r.steps!=null),'day'),goals=records.goals&&goalSummary(records.goals);
   const val=(text,label)=>{card.append(el('strong',text,'health2-value'),p(label));};
   const err=k=>availability(k);
   switch(key){
     case 'sleep':{const r=d&&newest(d.filter(x=>x.readiness_score!=null),'day'),s=d&&newest(d.filter(x=>x.sleep_minutes!=null),'day');val(r?metric(r.readiness_score,' / 100'):s?sleepText(s.sleep_minutes):'—',r?'Readiness · '+dayLabel(r.day):s?'Sleep · '+dayLabel(s.day):err('daily')||'No daily readings yet');if(r)progress(card,r.readiness_score,'Latest readiness score');if(s&&r)card.append(p('♡ Sleep: '+sleepText(s.sleep_minutes)+' · '+dayLabel(s.day),'health2-heart'));break;}
     case 'movement':{const n=records.workouts&&within(records.workouts,'completed_on',range()).length;val(latest?.steps!=null?Number(latest.steps).toLocaleString('en-GB'):n==null?'—':String(n),latest?.steps!=null?'Steps · '+dayLabel(latest.day):err('workouts')||'Workouts in last 7 days');if(latest?.steps!=null&&n!=null)card.append(p('♡ '+countLabel(n,'workout')+' · last 7 days','health2-heart'));break;}
     case 'mind':{const a=c&&average(c,'mood');val(avgText(a,' / 5'),err('checkins')||'Average mood · last 7 days');if(c)card.append(p('♡ '+countLabel(c.length,'check-in')+' · last 7 days','health2-heart'));break;}
     case 'physical':{const last=records.labs&&newest(records.labs,'tested_on');val(records.labs==null?'—':String(records.labs.length),err('labs')||'Lab results saved');card.append(p(last?'♡ Latest test: '+dayLabel(last.tested_on):'♡ Medichecks test results','health2-heart'));break;}
     case 'care':{const list=records.careGoals,done=list?.filter(x=>x.completed).length||0;val(list==null?'—':done+' of '+list.length,err('careGoals')||'Things complete');if(list?.length)progress(card,Math.round(done/list.length*100),'Personal checklist progress');const next=list?.find(x=>!x.completed);if(next)card.append(p('♡ '+next.title,'health2-heart'));break;}
     case 'weight':{const w=records.weights&&weightSummary(records.weights,records.weightGoal);val(w?formatWeight(w.latest):'—',w?'Latest weigh-in':err('weights')||'Record your first weigh-in');if(w){card.append(p(w.change+' overall'));if(w.remaining!=null)card.append(p('♡ '+formatWeight(w.remaining)+' left to goal','health2-heart'));}break;}
     case 'goals':val(goals==null?'—':String(goals.count),err('goals')||'Personal goals');if(goals){if(goals.total)progress(card,goals.percent,'Milestones complete');card.append(p('♡ '+goals.done+' of '+goals.total+' milestones','health2-heart'));}break;
   }
 }
 function dailyHistory(host,kind){
   const sec=panel('Daily readings');if(availability('daily'))sec.append(p(availability('daily')));else if(!records.daily.length)sec.append(p('Record your first reading when you’re ready.'));
   for(const r of dailyHistoryRows(records.daily||[]).sort((a,b)=>b.day.localeCompare(a.day)).slice(0,60)){
     const item=el('article',null,'health2-entry'),keys=kind==='movement'?['activity_score','steps']:['sleep_minutes','sleep_score','readiness_score','resting_hr','hrv_ms'];
     item.append(el('h3',dayLabel(r.day)),p(sourceLabel(r)));
     for(const key of keys)if(r[key]!=null)line(item,r.source==='oura'&&key==='resting_hr'?'Lowest sleeping heart rate':r.source==='oura'&&key==='sleep_minutes'?'Main sleep time':DAILY_FIELDS[key][0],key==='sleep_minutes'?sleepText(r[key]):metric(r[key],key==='resting_hr'?' bpm':key==='hrv_ms'?' ms':key.endsWith('_score')?' / 100':''));
     if(r.source!=='oura'){const actions=el('div',null,'health2-actions');actions.append(button('Edit',()=>editDaily(r)),button('Delete',()=>remove('daily',r.day,'this daily reading')));item.append(actions);}sec.append(item);}
   if((records.daily||[]).length>30)sec.append(p('Showing recent readings. To edit an older manual date, choose it using Record daily reading.'));
   host.append(sec);
 }
 function render(){
   child?.show(false);child=null;root.replaceChildren();
   const nav=link(page==='home'?'Your roadmap':'Health & wellbeing',page==='home'?'./master-roadmap.html':healthRoute(),'hq2-project-back');
   const header=el('header',null,'hq2-project-hero');header.append(el('h1',HEALTH_PAGES[page]));
   if(page==='home')header.append(p('A year of looking after yourself.','health2-hero-text'));
   root.append(nav,header);
   if(!isSignedIn()){const sec=panel('Your private space');sec.append(p('Sign in to see your saved health records.'),button('Sign in',signIn,'primary'));root.append(sec);return;}
   if(['goals','workouts','weight'].includes(page)){
     const sec=el('section',null,'health2-existing '+(page==='weight'?'weight-tracker':'workout-library'));root.append(sec);
     const opts={host:sec,isSignedIn,repository:page==='goals'?goalsRepository:page==='workouts'?workoutRepository:weightRepository,onChange:()=>{}};
     child=page==='goals'?createWellbeingGoals(opts):page==='workouts'?createWorkoutLibrary(opts):createWeightTracker(opts);
     child.back.hidden=true;child.show(true);const duplicate=sec.querySelector('h2');if(duplicate)duplicate.hidden=true;return;
   }
   const tools=el('div',null,'hq2-dashboard-tools');tools.append(button(loading?'Loading…':'Refresh',refresh));tools.firstChild.disabled=loading;root.append(tools);
   if(Object.keys(failures).length){const message=p('Some records are unavailable. Refresh to try again; existing data is safe.','health2-error');message.setAttribute('role','status');root.append(message);}
   if(page==='home'){
     const grid=el('div',null,'hq2-project-grid health2-grid');
     for(const key of HEALTH_CARDS){const card=link('',healthRoute(key),'hq2-project-card health2-card');card.append(el('h2',HEALTH_PAGES[key]),p(CARD_SUB[key]));cardContent(card,key);grid.append(card);}
     root.append(grid,ouraPanel(),link('Previous health workspace and records','#project/Health%20%26%20Fitness/details'));
   }else if(page==='sleep'||page==='movement'){
     const d=daily(),s=d&&average(d,'sleep_minutes'),sec=panel(page==='sleep'?'Recent rest & recovery':'Recent movement');
     if(page==='sleep'){
       gridStats(sec,[['Average sleep',sleepText(s),'Last 7 days'],['Readiness',metric(d&&newest(d.filter(r=>r.readiness_score!=null),'day')?.readiness_score,' / 100'),'Latest in last 7 days'],['Sleep score',metric(d&&newest(d.filter(r=>r.sleep_score!=null),'day')?.sleep_score,' / 100'),'Latest in last 7 days'],['HRV',metric(d&&newest(d.filter(r=>r.hrv_ms!=null),'day')?.hrv_ms,' ms'),'Latest in last 7 days'],['Heart rate',metric(d&&newest(d.filter(r=>r.resting_hr!=null),'day')?.resting_hr,' bpm'),'Resting / lowest sleeping rate']]);
       const old=checkins();if(old?.length)sec.append(p('Planner check-in average sleep: '+sleepText(average(old,'sleep_minutes'))+' · last 7 days (separate from ring readings).'));
     }else{
       const w=records.workouts&&within(records.workouts,'completed_on',range());
       gridStats(sec,[['Latest steps',metric(d&&newest(d.filter(r=>r.steps!=null),'day')?.steps),'Last 7 days'],['Activity score',metric(d&&newest(d.filter(r=>r.activity_score!=null),'day')?.activity_score,' / 100'),'Latest in last 7 days'],['Workouts',metric(w?.length),'Last 7 days']]);
       sec.append(link('Open my workouts',healthRoute('workouts')));
     }
     if(records.daily!==null&&records.daily!==undefined)sec.append(button('Record daily reading',()=>editDaily(),'primary'));else sec.append(p(availability('daily')||'Loading readings…'));
     root.append(sec);
     if(d)weekChart(root,d,page==='sleep'?'sleep_score':'steps','day',page==='sleep'?'Sleep score':'Steps',page==='sleep'?100:Math.max(1,...d.map(r=>r.steps||0)));
     const month=records.daily&&within(records.daily,'day',recentRange(ukCalendarDate(),30));
     if(month?.length){const trends=panel('Last 30 days');if(page==='sleep')gridStats(trends,[['Average sleep',sleepText(average(month,'sleep_minutes')),'Recorded days'],['Average readiness',avgText(average(month,'readiness_score'),' / 100'),'Recorded days'],['Average HRV',avgText(average(month,'hrv_ms'),' ms'),'Recorded days']]);else gridStats(trends,[['Average daily steps',average(month,'steps')==null?'—':Math.round(average(month,'steps')).toLocaleString('en-GB'),'Recorded days'],['Average activity',avgText(average(month,'activity_score'),' / 100'),'Recorded days']]);root.append(trends);}
     root.append(ouraPanel());dailyHistory(root,page);
   }else if(page==='mind'){
     const c=checkins(),sec=panel('How you’ve been feeling');
     gridStats(sec,[['Mood',avgText(c&&average(c,'mood'),' / 5'),'Last 7 days'],['Energy',avgText(c&&average(c,'energy'),' / 5'),'Last 7 days'],['Restfulness',avgText(c&&average(c,'rested'),' / 5'),'Last 7 days']]);
     sec.append(p('Your check-ins stay in sync with your existing weekly planner.'),link('Write or edit a check-in in your planner','#week'));root.append(sec);
     if(c){weekChart(root,c,'mood','checkin_date','Mood',5);weekChart(root,c,'energy','checkin_date','Energy',5);}
     const journal=panel('Your journal · last 30 days');if(!records.checkins?.length)journal.append(p(availability('checkins')||'No check-ins yet.'));
     for(const r of [...(records.checkins||[])].sort((a,b)=>b.checkin_date.localeCompare(a.checkin_date))){const entry=el('article',null,'health2-entry');entry.append(el('h3',dayLabel(r.checkin_date)));for(const [k,label] of [['mood','Mood'],['energy','Energy'],['rested','Restfulness']])if(r[k]!=null)line(entry,label,metric(r[k],' / 5'));if(r.notes)entry.append(p(r.notes,'health2-note'));journal.append(entry);}root.append(journal);
   }else if(page==='physical'){
     const sec=panel('Blood tests');sec.append(p('Save results exactly as shown on your lab report, with units and the lab’s own reference range and flags. HQ does not interpret or diagnose your results.'));
     if(records.labs!=null){const actions=el('div',null,'health2-actions');actions.append(button('Add lab result',()=>labEditor(),'primary'),button('Paste results',bulkLabs));sec.append(actions);}else sec.append(p(availability('labs')||'Loading results…'));
     root.append(sec);const list=panel('Your saved results');
     const groups=new Map();for(const r of [...(records.labs||[])].sort((a,b)=>b.tested_on.localeCompare(a.tested_on)||a.panel.localeCompare(b.panel)||a.marker.localeCompare(b.marker))){const key=r.tested_on+'\n'+r.panel;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
     if(!groups.size)list.append(p(availability('labs')||'No results recorded yet. Your Medichecks results can go here when they arrive.'));
     for(const rows of groups.values()){
       const details=el('details',null,'health2-lab-group');details.open=rows===groups.values().next().value;details.append(el('summary',rows[0].panel+' · '+dayLabel(rows[0].tested_on)+' · '+countLabel(rows.length,'result')));
       for(const r of rows){const entry=el('article',null,'health2-entry');entry.append(el('h3',r.marker),el('strong',r.result+(r.unit?' '+r.unit:''),'health2-value'));if(r.reference_range)line(entry,'Lab reference range',r.reference_range);if(r.lab_flag)line(entry,'Lab-reported flag',r.lab_flag);if(r.notes)entry.append(p(r.notes,'health2-note'));const actions=el('div',null,'health2-actions');actions.append(button('Edit',()=>labEditor(r)),button('Delete',()=>remove('labs',r.id,'this lab result')));entry.append(actions);details.append(entry);}list.append(details);}
     root.append(list);const oura=panel('Oura Health Panels');oura.append(p('You can upload your lab PDF directly in the Oura app. HQ does not automatically import that PDF or blood test results from Oura.'),link('Oura lab PDF upload instructions','https://support.ouraring.com/hc/en-us/articles/43627485603987-Health-Panels'));root.append(oura,link('Weight & progress',healthRoute('weight')));
   }else if(page==='care'){
     const sec=panel('Your personal wishlist'),list=records.careGoals;
     if(list!=null){
       const done=list.filter(x=>x.completed).length,top=el('div',null,'care-goal-toolbar');
       top.append(p(done+' of '+list.length+' complete'),button('+ Add something',()=>careGoalEditor(),'health2-button'));sec.append(top);
       if(list.length)progress(sec,Math.round(done/list.length*100),'Personal checklist progress');
       if(!list.length)sec.append(p('Nothing added yet. Make this list entirely yours.'));
       for(const row of [...list].sort((a,b)=>Number(a.completed)-Number(b.completed))){
         const entry=el('article',null,'care-goal-row');entry.classList.toggle('is-complete',!!row.completed);
         const checkWrap=el('label',null,'care-goal-check');const check=el('input');checkWrap.append(check);check.type='checkbox';check.checked=!!row.completed;check.setAttribute('aria-label',(row.completed?'Reopen: ':'Complete: ')+row.title);check.addEventListener('change',()=>void toggleCareGoal(row,check));
         const copy=el('div',null,'care-goal-copy');copy.append(button(row.title,()=>careGoalEditor(row),'care-goal-title'));if(row.notes)copy.append(p(row.notes,'health2-note'));
         const del=button('Remove',()=>removeCareGoal(row),'care-goal-remove');del.setAttribute('aria-label','Remove '+row.title);entry.append(checkWrap,copy,del);sec.append(entry);
       }
     }else sec.append(p(availability('careGoals')||'Loading your list…'));
     root.append(sec);
     if(records.care?.length){const history=el('details',null,'health2-panel');history.append(el('summary','Previous self-care entries'));for(const r of [...records.care].sort((a,b)=>b.day.localeCompare(a.day))){const entry=el('article',null,'health2-entry');entry.append(el('h3','♡ '+r.title),p(dayLabel(r.day)));if(r.notes)entry.append(p(r.notes,'health2-note'));history.append(entry);}root.append(history);}
     root.append(link('Self-care spending plans','#money/selfcare'));

   }
 }
 return {open(next){if(active&&page===next&&seenSignedIn===isSignedIn())return;close();active=true;seenSignedIn=isSignedIn();page=next;render();if(!['goals','workouts','weight'].includes(page))void refresh();},close,refresh,reset:close};
}
