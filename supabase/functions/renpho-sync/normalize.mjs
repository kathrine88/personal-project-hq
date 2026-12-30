export const START='2026-12-30';
export function normalize(input,now=Date.now()){
  const {metric,value,unit,measured_at,source}=input;
  if(!['weight','body_fat','bmi','lean_mass'].includes(metric)||typeof source!=='string'||!/^renpho(?: health)?$/i.test(source.trim()))throw Error('Unsupported metric or source. Use RENPHO Health.');
  // Shortcuts can serialize a numeric Magic Variable as text, optionally with its unit.
  let v=value;
  if(typeof v==='string'){
    const m=v.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(lb|lbs|kg|%)?$/i);
    const suffix=m?.[2]?.toLowerCase();
    if(!m||(suffix&&(suffix==='lbs'?'lb':suffix)!==unit))throw Error('Value must be a number in the selected unit.');
    v=Number(m[1]);
  }
  if(typeof v!=='number'||!Number.isFinite(v))throw Error('Value must be a number. Check the Value magic variable.');
  // Accept ISO timestamps with optional seconds and both ISO offset spellings.
  if(typeof measured_at!=='string')throw Error('Measured date is missing. Select the Formatted Date magic variable.');
  const stamp=measured_at.trim();
  const m=stamp.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i);
  if(!m)throw Error('Date must use ISO 8601 with time and time zone.');
  const [,y,month,d,h,min,s='00',frac='',zone]=m;
  const check=new Date(Date.UTC(Number(y),Number(month)-1,Number(d),Number(h),Number(min),Number(s)));
  if(check.getUTCFullYear()!==Number(y)||check.getUTCMonth()!==Number(month)-1||check.getUTCDate()!==Number(d)||check.getUTCHours()!==Number(h)||check.getUTCMinutes()!==Number(min)||check.getUTCSeconds()!==Number(s))throw Error('Invalid calendar date or time.');
  const normalizedZone=zone.toUpperCase()==='Z'?'Z':zone.length===5?zone.slice(0,3)+':'+zone.slice(3):zone;
  const time=Date.parse(y+'-'+month+'-'+d+'T'+h+':'+min+':'+s+frac+normalizedZone);
  if(!Number.isFinite(time))throw Error('Invalid date or time zone.');
  if(time<Date.parse(START))throw Error('The reading is before 30 December 2026. Check the Health Samples filter.');
  if(time>now+300000)throw Error('The reading is in the future. Check the sample date.');
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(time));
  if(metric==='weight'||metric==='lean_mass'){
    if(unit==='kg')v*=2.20462262185;else if(unit!=='lb')throw Error('Use kg or lb for mass.');
    if(v<=0||v>=1500)throw Error('Invalid mass. Check the Value magic variable.');
  }else if(metric==='body_fat'){
    if(unit!=='%'||v<0||v>100)throw Error('Use percentage from 0 to 100.');
  }else if(unit!=='count'||v<=0||v>=200)throw Error('Invalid BMI.');
  return {metric,measured_at:new Date(time).toISOString(),day,value:Math.round(v*10000)/10000};
}
