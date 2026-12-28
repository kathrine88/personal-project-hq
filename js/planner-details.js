// Stable legacy colour keys remain readable; categories are the only new picker.
export const PALETTE={
 auto:{name:'Automatic'},
 none:{name:'No category',fill:'#FBF5EC',ink:'#51453C',border:'#DED1C3'},
 sage:{name:'Muted moss',fill:'#CED2BE',ink:'#354333',border:'#AEB69C'},
 beige:{name:'Oatmeal',fill:'#F0E3CF',ink:'#604B35',border:'#D9C5AA'},
 oxblood:{name:'Oxblood',fill:'#652F35',ink:'#FFF5E8',border:'#652F35'},
 terracotta:{name:'Dusty clay',fill:'#DDB6A6',ink:'#632F2A',border:'#BF8E7C'},
 gold:{name:'Warm caramel',fill:'#DCC3A3',ink:'#63452D',border:'#BE9D77'},
 taupe:{name:'Mushroom beige',fill:'#E5D7C8',ink:'#574331',border:'#CDB7A2'},
 ivory:{name:'Ivory',fill:'#FBF5EC',ink:'#51453C',border:'#DED1C3'}
};
export const CATEGORIES={
 'Garden':'sage','Self care':'beige','Health & fitness':'terracotta','General project':'gold','Other':'taupe'
};
const legacyCategories={sage:'Garden',beige:'Self care',terracotta:'General project',gold:'General project',taupe:'Other',ivory:'Other',none:'Other',oxblood:'General project'};
export function categoryName(value){
 const normal=String(value||'').trim().toLowerCase().replace(/[-_]/g,' ');
 return Object.keys(CATEGORIES).find(name=>name.toLowerCase()===normal)||'';
}
export function inferredCategory(project,kind='task'){
 if(kind==='event')return 'Event';
 if(kind==='fitness'||/health|fitness|wellbeing/i.test(project||''))return 'Health & fitness';
 if(/self[ -]?care/i.test(project||''))return 'Self care';
 if(/garden/i.test(project||''))return 'Garden';
 if(project&&project!=='Other')return 'General project';
 return '';
}
export function explicitCategory(details={}){
 return categoryName(details.category)||legacyCategories[details.colour]||'';
}
export function defaultColour(project,kind){
 if(kind==='event')return 'oxblood';
 return CATEGORIES[inferredCategory(project,kind)]||'none';
}
// Incoming to-dos have a single category in their Coming Up record. Routine
// occurrences may override their inherited category without editing the series.
export function effectiveCategory(details={},project,kind='task',inherited='',authoritative=false){
 if(kind==='event')return 'Event';
 if(authoritative&&categoryName(inherited))return categoryName(inherited);
 return explicitCategory(details)||categoryName(inherited)||inferredCategory(project,kind)||'';
}
export function makeCategoryField(value='',{automatic=true,automaticLabel='Automatic (from project)',project=()=>'',kind='task',inherited=''}={}){
 const root=document.createElement('label');root.className='planner-category-field';
 const label=document.createElement('span');label.textContent='Category';
 const select=document.createElement('select');select.name='category';
 if(automatic)select.add(new Option(automaticLabel,''));
 for(const category of Object.keys(CATEGORIES))select.add(new Option(category,category));
 select.value=categoryName(value)||(automatic?'':'Other');
 const update=()=>{
  const chosen=select.value||categoryName(inherited)||inferredCategory(project(),kind);
  const palette=PALETTE[CATEGORIES[chosen]||'none'];
  select.style.setProperty('--category-fill',palette.fill);select.style.setProperty('--category-ink',palette.ink);select.style.setProperty('--category-border',palette.border);
 };
 select.addEventListener('change',update);update();root.append(label,select);
 return {root,select,update,read:()=>select.value};
}
export function timePart(value){return typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d/.test(value)?value.slice(0,5):'';}
export function cleanDetails(raw){
 const start=timePart(raw.start_time),end=timePart(raw.end_time),duration=raw.duration_minutes===''||raw.duration_minutes==null?null:Number(raw.duration_minutes);
 if(raw.start_time&&!start||raw.end_time&&!end)throw Error('Choose a valid time.');
 if(end&&(!start||end<=start))throw Error('End time must be later than start time.');
 if(duration!==null&&(!Number.isInteger(duration)||duration<1||duration>1440))throw Error('Enter a duration between 1 and 1440 minutes.');
 const colour=raw.colour||'auto';if(!Object.hasOwn(PALETTE,colour))throw Error('Choose a colour from the HQ palette.');
 const category=String(raw.category||'').trim();if(category.length>60)throw Error('Keep the category to 60 characters.');
 return {start_time:start||null,end_time:end||null,duration_minutes:duration,colour,category};
}
export function timeLabel(details={},fallback=''){
 const start=timePart(details.start_time)||timePart(fallback),end=timePart(details.end_time),duration=details.duration_minutes;
 return [start+(end?'–'+end:''),duration?duration+' min':''].filter(Boolean).join(' · ');
}
export function paintPlannerRow(row,details={},project,kind,inherited='',authoritative=false){
 const category=effectiveCategory(details,project,kind,inherited,authoritative);
 const colour=kind==='event'?'oxblood':CATEGORIES[category]||'none',p=PALETTE[colour];
 row.dataset.plannerColour=colour;row.dataset.plannerCategory=category||'';
 row.style.setProperty('--item-fill',p.fill);row.style.setProperty('--item-ink',p.ink);row.style.setProperty('--item-border',p.border);
 if(category)row.title=category;
 return category;
}
export function makeDetailFields(values={},fallback='',{project=()=>'',kind='task',inherited='',allowCategory=true}={}){
 const root=document.createElement('div');root.className='planner-detail-fields';
 const make=(label,name,type,value)=>{const wrap=document.createElement('label'),el=document.createElement('input');wrap.append(document.createTextNode(label),el);el.name=name;el.type=type;el.value=value??'';return [wrap,el];};
 const [a,start]=make('Start time','start_time','time',timePart(values.start_time));const [b,end]=make('End time','end_time','time',timePart(values.end_time));
 const time=document.createElement('div');time.className='time-fields';time.append(a,b);
 const [c,duration]=make('Estimated duration (minutes)','duration_minutes','number',values.duration_minutes??'');duration.min='1';duration.max='1440';duration.step='1';
 const category=allowCategory&&kind!=='event'?makeCategoryField(explicitCategory(values),{project,kind,inherited,automaticLabel:inherited?'Use routine category':'Automatic (from project)'}):null;
 root.append(time,c);if(fallback){const hint=document.createElement('p');hint.textContent='Existing event time: '+timePart(fallback)+'. Leave start time blank to keep it.';root.append(hint);}
 return {root,category,read:()=>{
  const chosen=category?.read();
  return cleanDetails({start_time:start.value,end_time:end.value,duration_minutes:duration.value,
   colour:category?CATEGORIES[chosen]||'auto':values.colour||'auto',category:category?chosen:values.category||''});
 }};
}
export function createPlannerDetailsRepository(client){
 async function checked(query){const {data,error}=await query;if(error)throw error;return data;}
 return {
  async list(){
   const rows=[];for(let offset=0;;offset+=500){const page=await checked(client.from('hq_planner_details').select('item_key,start_time,end_time,duration_minutes,colour,category').order('item_key').range(offset,offset+499));rows.push(...(page||[]));if(!page||page.length<500)return rows;}
  },
  async save(item_key,values){const {data,error}=await client.auth.getUser();if(error||!data?.user)throw Error('Sign in to save plan details.');const row=await checked(client.from('hq_planner_details').upsert({owner_id:data.user.id,item_key,...cleanDetails(values),updated_at:new Date().toISOString()},{onConflict:'owner_id,item_key'}).select('item_key,start_time,end_time,duration_minutes,colour,category').single());if(!row)throw Error('Plan details were not saved.');return row;}
 };
}
