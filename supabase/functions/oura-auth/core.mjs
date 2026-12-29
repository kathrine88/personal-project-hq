// Shared pure provider protocol helpers. No credentials or secrets in this file.
export const FIELDS=['sleep_minutes','sleep_score','readiness_score','activity_score','steps','resting_hr','hrv_ms'];
export const ENDPOINTS={
 daily_sleep:'day,score',daily_readiness:'day,score',daily_activity:'day,score,steps',
 sleep:'day,type,total_sleep_duration,lowest_heart_rate,average_hrv'
};
const encoder=new TextEncoder();
export const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
export const challenge=async s=>encode(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))));
export async function deriveKey(secret,serverKey){
 const material=await crypto.subtle.importKey('raw',encoder.encode(serverKey),'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encoder.encode(secret),info:encoder.encode('personal-project-hq/oura/v1')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(key,owner,kind,value){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(owner+':'+kind)},key,encoder.encode(JSON.stringify(value)));
 return encode(iv)+'.'+encode(new Uint8Array(body));
}
export async function unseal(key,owner,kind,value){
 const [iv,body]=value.split('.');
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:encoder.encode(owner+':'+kind)},key,decode(body));
 return JSON.parse(new TextDecoder().decode(raw));
}
export function dayRange(now=new Date(),days=30){
 const end=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const start=new Date(end+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-(days-1));
 return {start:start.toISOString().slice(0,10),end};
}
const integer=(x,min,max,scale=1)=>typeof x==='number'&&Number.isFinite(x)&&x/scale>=min&&x/scale<=max?Math.round(x/scale):null;
export function mapReadings(data,{start,end}){
 const rows=new Map(),primary=new Map();
 function row(day){
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<start||day>end)return null;
  if(!rows.has(day))rows.set(day,{day,source:'oura',...Object.fromEntries(FIELDS.map(f=>[f,null]))});
  return rows.get(day);
 }
 for(const [endpoint,field] of [['daily_sleep','sleep_score'],['daily_readiness','readiness_score'],['daily_activity','activity_score']]){
  for(const r of data[endpoint]||[]){const target=row(r.day);if(!target)continue;const v=integer(r.score,0,100);if(v!==null)target[field]=v;if(endpoint==='daily_activity'){const s=integer(r.steps,0,200000);if(s!==null)target.steps=s;}}
 }
 // Use the longest main sleep period, not naps or deleted sessions. Oura seconds -> minutes.
 for(const r of data.sleep||[]){if(!['long_sleep','sleep'].includes(r.type)||integer(r.total_sleep_duration,0,1440,60)===null)continue;
  if(!row(r.day))continue;const old=primary.get(r.day);if(!old||r.total_sleep_duration>old.total_sleep_duration)primary.set(r.day,r);}
 for(const [day,r] of primary){const x=rows.get(day);x.sleep_minutes=integer(r.total_sleep_duration,0,1440,60);x.resting_hr=integer(r.lowest_heart_rate,1,300);x.hrv_ms=integer(r.average_hrv,0,1000);}
 return [...rows.values()].filter(r=>FIELDS.some(k=>r[k]!==null)).sort((a,b)=>a.day.localeCompare(b.day));
}
// Only fixed diagnostic codes are thrown; never attach raw OAuth response data.
export class TokenFormatError extends Error {
 constructor(code){super('Unexpected token response');this.code=code;}
}
export function parseTokens(data,now=Date.now()){
 if(!data||typeof data!=='object'||Array.isArray(data))throw new TokenFormatError('not_object');
 if(typeof data.access_token!=='string'||!data.access_token.trim())throw new TokenFormatError('missing_access');
 if(typeof data.refresh_token!=='string'||!data.refresh_token.trim())throw new TokenFormatError('missing_refresh');
 if(data.token_type!=null&&(typeof data.token_type!=='string'||data.token_type.toLowerCase()!=='bearer'))throw new TokenFormatError('unsupported_type');
 // Some providers serialize a numeric expiry as a string. Normalize only positive integers.
 const raw=data.expires_in;
 const seconds=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):NaN;
 if(raw!=null&&(!Number.isSafeInteger(seconds)||seconds<=0))throw new TokenFormatError('invalid_expiry');
 // A missing expiry is handled conservatively by refreshing after 15 minutes (and on HTTP 401).
 const lifetime=raw==null?900:Math.min(seconds,31536000);
 let scope=data.scope;
 if(typeof scope==='string'&&scope.trim().startsWith('[')){try{scope=JSON.parse(scope);}catch{throw new TokenFormatError('invalid_scope');}}
 const listed=typeof scope==='string'?scope.trim().split(/[\s,]+/).filter(Boolean):Array.isArray(scope)&&scope.every(x=>typeof x==='string')?scope:scope==null?[]:null;
 if(!listed)throw new TokenFormatError('invalid_scope');
 // The provider's actual endpoint is authoritative when scope metadata is absent or unexpected.
 // No token with ambiguous scope may be persisted on initial connect until the Daily API accepts it.
 return {value:{access:data.access_token,refresh:data.refresh_token},expires:new Date(now+lifetime*1000).toISOString(),checkDaily:!listed.includes('daily')};
}
