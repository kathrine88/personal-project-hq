import {mergeWeight,mountRenpho} from './renpho.js?v=hq34';
export const formatWeight=n=>Number(n).toLocaleString('en-GB',{maximumFractionDigits:1})+' lb';
export function weightSummary(entries,goal=null){
 const ordered=[...entries].filter(r=>r.pounds!=null&&Number.isFinite(Number(r.pounds))).sort((a,b)=>a.logged_on.localeCompare(b.logged_on));
 if(!ordered.length)return null;
 const start=Number(ordered[0].pounds),latest=Number(ordered.at(-1).pounds),delta=Math.round((latest-start)*10)/10;
 const target=goal==null?null:Number(goal);
 const remaining=target==null?null:Math.round(Math.max(0,target<start?latest-target:target>start?target-latest:Math.abs(latest-target))*10)/10;
 const change=delta<0?formatWeight(-delta)+' lost':delta>0?formatWeight(delta)+' gained':formatWeight(0);
 return {start,latest,delta,change,remaining,target};
}
export function createWeightTracker({host,repository,isSignedIn,onChange,renpho}){
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
  const back=el('button','wellness-back','← Health & Wellbeing');back.type='button';
  const title=el('h2','','Weight & measurements');
  const intro=el('p','','Record your weight in pounds and view your history over time.');
  const form=el('form','weight-entry-form');
  const date=el('input'),pounds=el('input'),save=el('button','','Save weigh-in');
  date.type='date';date.required=true;pounds.type='number';pounds.step='0.1';pounds.min='1';pounds.max='1499.9';pounds.placeholder='Weight (lb)';pounds.required=true;save.type='submit';
  date.setAttribute('aria-label','Weigh-in date');pounds.setAttribute('aria-label','Weight in pounds');
  form.append(date,pounds,save);
  const status=el('p','weight-status');status.setAttribute('role','status');
  const goalForm=el('form','weight-goal-form');const goalInput=el('input');goalInput.type='number';goalInput.step='0.1';goalInput.min='1';goalInput.max='1499.9';goalInput.placeholder='Goal weight (lb)';goalInput.setAttribute('aria-label','Goal weight in pounds');const goalSave=el('button','','Save goal');goalSave.type='submit';goalForm.append(goalInput,goalSave);const goalStatus=el('p','weight-status');const goalProgress=el('section','weight-goal-progress');
  const filters=el('div','weight-chart-filters');let period='all';for(const [value,label] of [['1','1 month'],['3','3 months'],['6','6 months'],['all','All time']]){const b=el('button','',label);b.type='button';b.dataset.period=value;b.addEventListener('click',()=>{period=value;draw();});filters.append(b);}
  const chart=el('section','wellness-overview-chart');
  const history=el('section','weight-history');
  host.append(back,title,intro,goalProgress,goalForm,goalStatus,form,status,filters,chart,history);
  const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
  const fmt=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const dateLabel=s=>fmt.format(new Date(s+'T12:00:00'));
  let visible=false,token=0,entries=[],goal=null,renphoPanel=null,renphoHost=null;
  if(renpho){renphoHost=el('div');host.insertBefore(renphoHost,history);}
  function draw(){
    for(const b of filters.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.period===period));
    goalProgress.replaceChildren();
    const summary=weightSummary(entries,goal);
    const stats=el('div','weight-summary');
    for(const [label,value,detail] of [
      ['Current weight',summary?formatWeight(summary.latest):'—',summary?'Latest weigh-in':'No weigh-ins yet'],
      ['Overall change',summary?summary.change:'—',summary?'Since '+formatWeight(summary.start):'From your first entry'],
      ['Goal weight',goal==null?'—':formatWeight(goal),goal==null?'Optional personal goal':'Your chosen goal'],
      ['Left to goal',summary?.remaining==null?'—':formatWeight(summary.remaining),summary?.remaining===0?'Goal reached':'Based on latest entry']
    ]){
      const stat=el('div','weight-stat');stat.append(el('span','',label),el('strong','',value),el('small','',detail));stats.append(stat);
    }
    goalProgress.append(stats);
    chart.replaceChildren(el('h3','','Your weight progress'));
    if(!entries.length){chart.append(el('div','wellness-weight-empty','Your first weigh-in will start your chart.'));return;}
    const all=[...entries].sort((a,b)=>a.logged_on.localeCompare(b.logged_on));
    const cutoff=new Date();if(period!=='all')cutoff.setMonth(cutoff.getMonth()-Number(period));
    const ascending=period==='all'?all:all.filter(x=>new Date(x.logged_on+'T12:00:00')>=cutoff);
    if(!ascending.length){chart.append(el('div','wellness-weight-empty','No weigh-ins in this period.'));return;}
    const first=ascending[0],last=ascending[ascending.length-1],delta=last.pounds-first.pounds;
    const info=el('p','', 'Starting: '+first.pounds+' lb · Latest: '+last.pounds+' lb · Change: '+(delta>0?'+':'')+delta.toFixed(1)+' lb');
    chart.append(info);
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 330 160');svg.setAttribute('role','img');svg.setAttribute('aria-label','Weight history chart in pounds');
    const values=ascending.map(x=>Number(x.pounds)),min=Math.min(...values),max=Math.max(...values),span=Math.max(max-min,1);
    const startTime=Date.parse(first.logged_on),spanTime=Math.max(Date.parse(last.logged_on)-startTime,1);
    const points=values.map((v,i)=>[52+(ascending.length===1?130:(Date.parse(ascending[i].logged_on)-startTime)*260/spanTime),132-(v-min)/span*103]);
    for(let i=0;i<3;i++){const line=document.createElementNS(svg.namespaceURI,'line');line.setAttribute('x1','52');line.setAttribute('x2','312');line.setAttribute('y1',String(29+i*51));line.setAttribute('y2',String(29+i*51));line.setAttribute('stroke','#e0dfd1');svg.append(line);const label=document.createElementNS(svg.namespaceURI,'text');label.setAttribute('x','46');label.setAttribute('y',String(32+i*51));label.setAttribute('text-anchor','end');label.setAttribute('font-size','10');label.setAttribute('fill','#77685B');label.textContent=(min+span*(1-i/2)).toFixed(1);svg.append(label);}
    if(points.length>1){const path=document.createElementNS(svg.namespaceURI,'polyline');path.setAttribute('points',points.map(p=>p.join(',')).join(' '));path.setAttribute('fill','none');path.setAttribute('stroke','#74463e');path.setAttribute('stroke-width','3');svg.append(path);}
    points.forEach(([cx,cy],i)=>{const dot=document.createElementNS(svg.namespaceURI,'circle');dot.setAttribute('cx',String(cx));dot.setAttribute('cy',String(cy));dot.setAttribute('r','3.5');dot.setAttribute('fill','#74463e');const hint=document.createElementNS(svg.namespaceURI,'title');hint.textContent=dateLabel(ascending[i].logged_on)+' · '+formatWeight(values[i]);dot.append(hint);svg.append(dot);});
    chart.append(svg);
    const dates=el('div','wellness-weight-dates');dates.append(el('span','',dateLabel(ascending[0].logged_on)),el('span','',dateLabel(ascending[ascending.length-1].logged_on)));chart.append(dates);
  }
  async function refresh(){
    if(!visible)return;const current=++token;status.textContent='Loading your weigh-ins…';
    if(!isSignedIn()){status.textContent='Sign in to record your weight.';return;}
    try{const [logs,savedGoal,imported]=await Promise.all([repository.list(),repository.goal(),renpho?renpho.list().catch(()=>[]):[]]);if(current!==token)return;entries=mergeWeight(logs,imported);goal=savedGoal===null?null:Number(savedGoal);goalInput.value=goal??'';status.textContent=entries.length+' weigh-in'+(entries.length===1?'':'s')+' recorded';draw();history.replaceChildren(el('h3','','Weigh-in history'));for(const row of entries){const item=el('div','weight-history-item');item.append(el('span','',dateLabel(row.logged_on)),el('strong','',row.pounds+' lb'));if(row.source==='renpho'){item.append(el('small','','Renpho'));history.append(item);continue;}const edit=el('button','','Edit'),del=el('button','','Delete');edit.type=del.type='button';edit.addEventListener('click',()=>{date.value=row.logged_on;pounds.value=row.pounds;pounds.focus();status.textContent='Editing '+dateLabel(row.logged_on)+'. Saving replaces the entry for this date.';});del.addEventListener('click',async()=>{if(!confirm('Delete weigh-in for '+dateLabel(row.logged_on)+'?'))return;try{await repository.remove(row.id);await refresh();onChange?.();}catch(e){status.textContent=e.message;}});item.append(edit,del);history.append(item);}}
    catch(e){if(current===token)status.textContent='Could not load weigh-ins: '+e.message;}
  }
  goalForm.addEventListener('submit',async e=>{e.preventDefault();if(!isSignedIn()||!goalInput.value)return;goalSave.disabled=true;goalStatus.textContent='Saving goal…';try{await repository.saveGoal(Number(goalInput.value));goal=Number(goalInput.value);goalStatus.textContent='Goal saved';draw();onChange?.();}catch(error){goalStatus.textContent=error.message;}finally{goalSave.disabled=false;}});
  form.addEventListener('submit',async e=>{e.preventDefault();if(!isSignedIn())return;save.disabled=true;status.textContent='Saving…';try{await repository.save(date.value,Number(pounds.value));pounds.value='';await refresh();onChange?.();}catch(error){status.textContent=error.message;}finally{save.disabled=false;}});
  function show(value){visible=value;host.hidden=!value;if(value){date.max=today();date.value=today();void refresh();if(renphoHost&&!renphoPanel)renphoPanel=mountRenpho({host:renphoHost,repository:renpho,onRefresh:refresh});}else if(renphoPanel){renphoPanel.close();renphoPanel=null;renphoHost.replaceChildren();}}
  return {show,back,refresh};
}
