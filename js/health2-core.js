import {addDays, dateKey, ukCalendarDate, validDate} from './dates.js';
export const HEALTH_PAGES={home:'Health & wellbeing',sleep:'Sleep & recovery',movement:'Movement',mind:'Mental wellbeing',physical:'Physical health',care:'Just things for me',goals:'Goals & milestones',workouts:'My workouts',weight:'Weight & progress'};
export const HEALTH_CARDS=['sleep','movement','mind','physical','care','goals','weight'];
const LEGACY='#project/Health%20%26%20Fitness';
export const healthRoute=(page='home')=>page==='home'?'#wellbeing':'#wellbeing/'+page;
export function readHealthRoute(hash){
 if(hash===LEGACY||hash==='#wellbeing')return 'home';
 const match=/^#wellbeing\/([a-z]+)$/.exec(hash);
 return match&&match[1]!=='home'&&Object.hasOwn(HEALTH_PAGES,match[1])?match[1]:null;
}
export const today=()=>dateKey(ukCalendarDate());
export function recentRange(now=ukCalendarDate(),days=7){return {from:dateKey(addDays(now,1-days)),to:dateKey(now)};}
export function within(rows,key,range){return rows.filter(r=>r[key]>=range.from&&r[key]<=range.to);}
export function newest(rows,key){return [...rows].sort((a,b)=>b[key].localeCompare(a[key]))[0]||null;}
export function numberOrNull(value){if(value==null||String(value).trim()==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
export function average(rows,key){const a=rows.map(x=>numberOrNull(x[key])).filter(x=>x!==null);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null;}
export function sleepText(minutes){if(minutes==null)return '—';const m=Math.round(minutes);return Math.floor(m/60)+'h '+m%60+'m';}
function date(value,max=today()){if(!validDate(value)||value>max)throw Error('Choose a valid date, no later than today.');return value;}
function str(value,max,label,required=false){const s=String(value??'').trim();if(s.length>max||required&&!s)throw Error(label+' must '+(required?'contain 1–':'contain at most ')+max+' characters.');return s;}
export const DAILY_FIELDS={sleep_minutes:['Sleep time',0,1440],sleep_score:['Sleep score',0,100],readiness_score:['Readiness score',0,100],activity_score:['Activity score',0,100],steps:['Steps',0,200000],resting_hr:['Resting heart rate',1,300],hrv_ms:['HRV',0,1000]};
export function cleanDaily(values,max=today()){
 const out={day:date(values.day,max)};
 if(!['manual','oura_manual'].includes(values.source))throw Error('Choose the source of the reading.');
 out.source=values.source;
 for(const [field,[label,lo,hi]] of Object.entries(DAILY_FIELDS)){
   const raw=values[field];const n=numberOrNull(raw);
   if(raw!=null&&String(raw).trim()!==''&&(n===null||!Number.isInteger(n)||n<lo||n>hi))throw Error(label+' must be a whole number between '+lo+' and '+hi+'.');
   out[field]=n;
 }
 if(Object.keys(DAILY_FIELDS).every(k=>out[k]===null))throw Error('Enter at least one metric.');
 return out;
}
export function cleanLab(values,max=today()){
 return {tested_on:date(values.tested_on,max),panel:str(values.panel,120,'Test name',true),marker:str(values.marker,120,'Biomarker',true),result:str(values.result,80,'Result',true),unit:str(values.unit,40,'Unit'),reference_range:str(values.reference_range,120,'Lab reference range'),lab_flag:str(values.lab_flag,80,'Lab flag'),notes:str(values.notes,1000,'Notes')};
}
export function parseLabRows(raw,base,max=today()){
 if(String(raw).length>40000)throw Error('Please enter up to 100 results at a time.');
 const rows=String(raw).trim().split(/\r?\n/).filter(x=>x.trim());
 if(!rows.length||rows.length>100)throw Error('Paste 1–100 rows.');
 return rows.map((line,i)=>{const p=line.split('\t');if(p.length<2||p.length>5)throw Error('Row '+(i+1)+': use tab-separated biomarker, result, unit, lab range and lab flag.');
 try{return cleanLab({...base,marker:p[0],result:p[1],unit:p[2],reference_range:p[3],lab_flag:p[4]},max);}catch(e){throw Error('Row '+(i+1)+': '+e.message);}});
}
export function cleanCare(values,max=today()){return {day:date(values.day,max),title:str(values.title,160,'Self-care activity',true),notes:str(values.notes,1000,'Notes')};}
export function goalSummary(goals){
 const milestones=goals.flatMap(g=>Array.isArray(g.milestones)?g.milestones:[]),done=milestones.filter(m=>m.done===true).length;
 return {count:goals.length,done,total:milestones.length,percent:milestones.length?Math.round(done/milestones.length*100):null};
}
