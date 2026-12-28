export const PALETTE={
 auto:{name:'Automatic'},
 none:{name:'No colour',fill:'#FBF5EC',ink:'#51453C',border:'#DED1C3'},
 sage:{name:'Soft sage',fill:'#DCE5D5',ink:'#354C35',border:'#BDCEB5'},
 beige:{name:'Warm beige',fill:'#E8DAC7',ink:'#72563D',border:'#D2BFA5'},
 oxblood:{name:'Oxblood',fill:'#652F35',ink:'#FFF5E8',border:'#652F35'},
 terracotta:{name:'Pale terracotta',fill:'#E8CDB5',ink:'#70472F',border:'#D4B092'},
 gold:{name:'Antique gold',fill:'#E6DFC0',ink:'#62562F',border:'#D2C691'},
 taupe:{name:'Warm taupe',fill:'#D9D4CB',ink:'#594E43',border:'#C7BCAD'},
 ivory:{name:'Ivory',fill:'#FBF5EC',ink:'#51453C',border:'#DED1C3'}
};
export function defaultColour(project,kind){
 if(kind==='event')return 'oxblood';
 if(kind==='fitness'||/^(health & fitness|health|self.care|wellbeing)$/i.test(project||''))return 'beige';
 if(/garden/i.test(project||''))return 'sage';
 if(/home|command/i.test(project||''))return 'terracotta';
 if(/finance|money|debt|saving/i.test(project||''))return 'gold';
 if(/work/i.test(project||''))return 'taupe';
 return 'none';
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
export function paintPlannerRow(row,details,project,kind){
 const colour=details?.colour&&details.colour!=='auto'?details.colour:defaultColour(project,kind),p=PALETTE[colour]||PALETTE.none;
 row.dataset.plannerColour=colour;row.style.setProperty('--item-fill',p.fill);row.style.setProperty('--item-ink',p.ink);row.style.setProperty('--item-border',p.border);
 if(details?.category)row.title=details.category;
}
export function makeDetailFields(values={},fallback=''){
 const root=document.createElement('div');root.className='planner-detail-fields';
 const make=(label,name,type,value)=>{const wrap=document.createElement('label'),el=document.createElement(type==='select'?'select':'input');wrap.append(document.createTextNode(label),el);el.name=name;if(type!=='select')el.type=type;if(type==='select')for(const [v,p] of Object.entries(PALETTE))el.add(new Option(p.name,v));el.value=value??'';return [wrap,el];};
 const [a,start]=make('Start time','start_time','time',timePart(values.start_time));const [b,end]=make('End time','end_time','time',timePart(values.end_time));
 const time=document.createElement('div');time.className='time-fields';time.append(a,b);
 const [c,duration]=make('Estimated duration (minutes)','duration_minutes','number',values.duration_minutes??'');duration.min='1';duration.max='1440';duration.step='1';
 const [d,colour]=make('Colour tag','colour','select',values.colour||'auto');
 const [e,category]=make('Category name (optional)','category','text',values.category||'');category.maxLength=60;
 root.append(time,c,d,e);if(fallback){const hint=document.createElement('p');hint.textContent='Existing event time: '+timePart(fallback)+'. Leave start time blank to keep it.';root.append(hint);}
 return {root,read:()=>cleanDetails({start_time:start.value,end_time:end.value,duration_minutes:duration.value,colour:colour.value,category:category.value})};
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
