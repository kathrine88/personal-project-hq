export const START='2026-12-30';
export function normalize(input,now=Date.now()){
  const {metric,value,unit,measured_at,source}=input;
  if(!['weight','body_fat','bmi','lean_mass'].includes(metric)||typeof source!=='string'||!/^renpho(?: health)?$/i.test(source.trim()))throw Error('Unsupported metric or source');
  if(typeof value!=='number'||!Number.isFinite(value))throw Error('Invalid value');
  if(typeof measured_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(measured_at))throw Error('Use ISO 8601 date and time');
  const time=Date.parse(measured_at);
  if(!Number.isFinite(time)||time<Date.parse(START)||time>now+300000)throw Error('Reading outside allowed dates');
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
  let v=value;
  if(metric==='weight'||metric==='lean_mass'){
    if(unit==='kg')v*=2.20462262185;else if(unit!=='lb')throw Error('Use kg or lb');
    if(v<=0||v>=1500)throw Error('Invalid mass');
  }else if(metric==='body_fat'){
    if(unit!=='%'||v<0||v>100)throw Error('Use percentage from 0 to 100');
  }else if(unit!=='count'||v<=0||v>=200)throw Error('Invalid BMI');
  return {metric,measured_at:new Date(time).toISOString(),day,value:Math.round(v*10000)/10000};
}
