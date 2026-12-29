const BASE='https://rilqlmsojlplbaoxkztc.supabase.co/functions/v1/oura-auth/';
export const OURA_FIELDS=['sleep_minutes','sleep_score','readiness_score','activity_score','steps','resting_hr','hrv_ms'];
// One summary per day. Keep both source rows independent; manual values override only overlapping metrics.
export function mergeDaily(manual,imported){
 const map=new Map();
 for(const r of imported)map.set(r.day,{...r,oura:r,manual:null});
 for(const r of manual){const old=map.get(r.day);const combined={...old,...r,manual:r,oura:old?.oura??null};
  for(const k of OURA_FIELDS)combined[k]=r[k]??old?.[k]??null;
  map.set(r.day,combined);
 }
 return [...map.values()].sort((a,b)=>b.day.localeCompare(a.day));
}
export function dailyHistoryRows(rows){return rows.flatMap(r=>[r.manual,r.oura].filter(Boolean));}
export function createOuraClient(client){
 async function call(path,body){
  const {data,error}=await client.auth.getSession();const token=data?.session?.access_token;
  if(error||!token)throw Error('Sign in to HQ first.');
  const response=await fetch(BASE+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(40000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(typeof result.error==='string'?result.error:'Oura is unavailable. Try again later.');
  return result;
 }
 return {status:()=>call('status'),async start(){
   const result=await call('start',{}),url=new URL(result.url);
   if(url.username||url.password||!((url.origin==='https://developer.ouraring.com'&&url.pathname==='/authorize')||(url.origin==='https://cloud.ouraring.com'&&url.pathname==='/oauth/authorize')))throw Error('Unexpected Oura authorisation response.');
   return url.href;
 },sync:(automatic=false)=>call('sync',{automatic}),disconnect:()=>call('disconnect',{}),erase:()=>call('erase',{})};
}
