export const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const PERIODS=[['morning','Morning'],['afternoon','Afternoon'],['evening','Evening'],['anytime','Any time']];
export const CATEGORIES=[['housework','Housework'],['movement','Movement'],['selfcare','Self care'],['money','Money making'],['projects','Projects'],['work','Work / office'],['other','Other']];
const cleanText=(value,max,label,required=false)=>{
 const s=String(value??'').trim();
 if(s.length>max||(required&&!s))throw Error(label+' must '+(required?'contain 1–':'contain at most ')+max+' characters.');
 return s;
};
export function cleanPersonalItem(kind,values){
 const item={title:cleanText(values.title,160,'Name',true),notes:cleanText(values.notes,1000,'Notes')};
 if(kind==='care_goal')return item;
 if(kind!=='routine')throw Error('Unknown list.');
 const weekday=Number(values.weekday);
 if(!Number.isInteger(weekday)||weekday<1||weekday>7)throw Error('Choose a weekday.');
 if(!PERIODS.some(([id])=>id===values.period)||!CATEGORIES.some(([id])=>id===values.category))throw Error('Choose a time of day and category.');
 return {...item,weekday,period:values.period,category:values.category};
}
export function routineDays(rows){
 return DAYS.map((day,index)=>({day,weekday:index+1,items:rows.filter(row=>Number(row.weekday)===index+1).sort((a,b)=>PERIODS.findIndex(([k])=>k===a.period)-PERIODS.findIndex(([k])=>k===b.period)||String(a.created_at??'').localeCompare(String(b.created_at??''))||String(a.id).localeCompare(String(b.id)))}));
}
