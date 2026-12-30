export const RENPHO_START='2026-12-30';
export const METRICS={weight:['Weight','lb'],body_fat:['Body fat','%'],bmi:['BMI',''],lean_mass:['Lean body mass','lb']};
export function mergeWeight(manual,readings){
 const days=new Map();
 for(const row of readings.filter(r=>r.metric==='weight'&&r.day>=RENPHO_START).sort((a,b)=>a.measured_at.localeCompare(b.measured_at))){
  days.set(row.day,{id:'renpho:'+row.measured_at,logged_on:row.day,pounds:Math.round(Number(row.value)*10)/10,source:'renpho'});
 }
 for(const row of manual)days.set(row.logged_on,row);
 return [...days.values()].sort((a,b)=>b.logged_on.localeCompare(a.logged_on));
}
export function createRenphoRepository(client){
 return {
  async list(){
   const {data:user,error:authError}=await client.auth.getUser();if(authError||!user?.user)throw Error('Sign in first.');
   const rows=[];
   for(let offset=0;;offset+=500){
    const {data,error}=await client.from('hq2_renpho_readings').select('metric,measured_at,day,value').eq('owner_id',user.user.id).order('measured_at',{ascending:false}).order('metric').range(offset,offset+499);
    if(error)throw Error('Renpho readings unavailable.');rows.push(...(data||[]));if(!data||data.length<500)return rows;
   }
  },
  async action(action){const {data,error}=await client.functions.invoke('renpho-sync',{body:{action}});if(error||data?.error)throw Error('Could not '+action+' Renpho. Please try again.');return data;}
 };
}
export function mountRenpho({host,repository,onRefresh}){
 const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const panel=e('section',null,'health2-panel renpho-panel');
 const title=e('h3','Renpho · Apple Health'),status=e('p','Checking connection…','health2-small');
 status.setAttribute('role','status');
 const controls=e('div',null,'hq2-dashboard-tools'),connect=e('button','Set up iPhone sync','health2-button'),refresh=e('button','Refresh readings','health2-button'),disconnect=e('button','Disconnect','health2-button');
 for(const b of [connect,refresh,disconnect])b.type='button';
 disconnect.hidden=true;controls.append(connect,refresh,disconnect);
 const instructions=e('div');const composition=e('section',null,'health2-panel');composition.append(e('h3','Body composition'));
 const stats=e('div',null,'health2-stats'),label=e('label','Chart metric','health2-field'),select=e('select');
 for(const key of ['body_fat','bmi','lean_mass']){const opt=e('option',METRICS[key][0]);opt.value=key;select.append(opt);}label.append(select);
 const chart=e('div');composition.append(stats,label,chart);
 panel.append(title,status,controls,instructions,e('p','Only readings from 30 December 2026 onwards. Your manual entries remain separate.','health2-small'));
 host.append(panel,composition);
 let readings=[],generation=0;
 function draw(){
  stats.replaceChildren();
  for(const key of ['body_fat','bmi','lean_mass']){
   const latest=readings.filter(x=>x.metric===key).sort((a,b)=>b.measured_at.localeCompare(a.measured_at))[0],box=e('div',null,'health2-stat');
   box.append(e('span',METRICS[key][0]),e('strong',latest?Number(latest.value).toFixed(1)+(METRICS[key][1]?' '+METRICS[key][1]:''):'—','health2-value'),e('small',latest?latest.day:'No reading yet'));stats.append(box);
  }
  chart.replaceChildren();
  const rows=readings.filter(x=>x.metric===select.value).sort((a,b)=>a.measured_at.localeCompare(b.measured_at));
  if(!rows.length){chart.append(e('p','No readings yet.','health2-small'));return;}
  const values=rows.map(r=>Number(r.value)),min=Math.min(...values),max=Math.max(...values),span=Math.max(max-min,0.1),times=rows.map(r=>Date.parse(r.measured_at)),duration=Math.max(times.at(-1)-times[0],1);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 320 142');svg.setAttribute('role','img');svg.setAttribute('aria-label',METRICS[select.value][0]+' history chart');svg.style.width='100%';
  function shape(tag,attrs){const n=document.createElementNS(svg.namespaceURI,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));svg.append(n);return n;}
  for(let i=0;i<3;i++){const y=20+i*50;shape('line',{x1:44,x2:310,y1:y,y2:y,stroke:'#d8cbbb'});shape('text',{x:40,y:y+3,'text-anchor':'end','font-size':10,fill:'#77685b'}).textContent=(min+span*(1-i/2)).toFixed(1);}
  const points=values.map((v,i)=>[rows.length===1?177:44+(times[i]-times[0])*266/duration,120-(v-min)*100/span]);
  if(points.length>1)shape('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#798b72','stroke-width':2.5});
  points.forEach(([cx,cy],i)=>{const dot=shape('circle',{cx,cy,r:3.5,fill:'#632d33'}),tip=document.createElementNS(svg.namespaceURI,'title');tip.textContent=rows[i].day+' · '+values[i].toFixed(1);dot.append(tip);});
  chart.append(svg,e('p',rows[0].day+' — '+rows.at(-1).day,'health2-small'));
 }
 select.addEventListener('change',draw);
 async function load(){
  const run=++generation;
  try{const [s,list]=await Promise.all([repository.action('status'),repository.list()]);if(run!==generation)return;readings=list;draw();disconnect.hidden=!s.connected;connect.textContent=s.connected?'Replace iPhone sync key':'Set up iPhone sync';status.textContent=s.connected?(list.length?'Last reading: '+list[0].day:'Ready for your first iPhone sync'):'Not connected';}
  catch{if(run===generation)status.textContent='Could not check Renpho connection. Try refreshing.';}
 }
 connect.addEventListener('click',async()=>{
  if(!disconnect.hidden&&!confirm('Replace the existing sync key? The old Shortcut will stop working.'))return;
  connect.disabled=true;
  try{const {token}=await repository.action('connect');instructions.replaceChildren(e('p','Copy this private key into your iPhone Shortcut. It is shown once; do not share it.','health2-small'));const copy=e('button','Copy private sync key','health2-button');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(token);copy.textContent='Copied';}catch{copy.textContent='Could not copy';}});instructions.append(copy);await load();}
  catch(error){status.textContent=error.message;}finally{connect.disabled=false;}
 });
 disconnect.addEventListener('click',async()=>{if(!confirm('Disconnect iPhone sync? Saved readings will stay.'))return;disconnect.disabled=true;try{await repository.action('disconnect');instructions.replaceChildren();await load();}catch(error){status.textContent=error.message;}finally{disconnect.disabled=false;}});
 refresh.addEventListener('click',async()=>{refresh.disabled=true;try{await load();await onRefresh?.();}finally{refresh.disabled=false;}});
 draw();void load();return {close(){generation++;instructions.replaceChildren();}};
}
