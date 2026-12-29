import {deriveKey,seal,unseal,random,challenge,dayRange,mapReadings,parseTokens,TokenFormatError,ENDPOINTS} from './core.mjs';
const origin='https://kathrine88.github.io';
const callback='https://rilqlmsojlplbaoxkztc.supabase.co/functions/v1/oura-auth/callback';
const returnTo=origin+'/personal-project-hq/index.html';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,'Content-Type':'application/json'}});
const back=status=>new Response(null,{status:303,headers:{...cors,Location:returnTo+'?oura='+status+'#wellbeing/sleep'}});
const STATES='hq2_oura_states',CONNS='hq2_oura_connections',DAILY='hq2_oura_daily';
const safeStatus=row=>({configured:true,connected:!!row,needs_reconnect:!!row?.needs_reconnect,last_sync:row?.last_sync??null});
const oauthErrors=new Set(['invalid_client','invalid_grant','invalid_request','invalid_scope','unauthorized_client','unsupported_grant_type','access_denied','server_error','temporarily_unavailable','not_object','missing_access','missing_refresh','unsupported_type','invalid_expiry','daily_not_granted','invalid_response','not_json','not_form']);
class ProviderError extends Error {constructor(status,invalid=false,code='other'){super('Oura request unsuccessful');this.status=status;this.invalid=invalid;this.code=oauthErrors.has(code)?code:'other';}}
function diagnostic(stage,reason){console.warn('HQ_OURA_CALLBACK '+stage+' '+reason);}
async function exchange(params,id,secret){
 const res=await fetch('https://api.ouraring.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json','User-Agent':'PersonalProjectHQ/1.0',Authorization:'Basic '+btoa(id+':'+secret)},body:new URLSearchParams(params),redirect:'error',signal:AbortSignal.timeout(10000)});
 const media=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 let body;
 try{
  if(media==='application/x-www-form-urlencoded')body=Object.fromEntries(new URLSearchParams(await res.text()));
  else body=await res.json();
 }catch{throw new ProviderError(res.status,false,media==='application/x-www-form-urlencoded'?'not_form':'not_json');}
 if(!res.ok||body?.error)throw new ProviderError(res.status,body?.error==='invalid_grant',body?.error);
 try{return parseTokens(body);}catch(e){throw new ProviderError(res.status,false,e instanceof TokenFormatError?e.code:'invalid_response');}
}
async function collect(endpoint,fields,token,range){
 let next='',rows=[];const seen=new Set();
 for(let i=0;i<10;i++){
  const url=new URL('https://api.ouraring.com/v2/usercollection/'+endpoint);
  const params=new URLSearchParams({start_date:range.start,end_date:range.end,fields});if(next)params.set('next_token',next);url.search=params.toString();
  const res=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json','User-Agent':'PersonalProjectHQ/1.0'},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw new ProviderError(res.status);
  const body=await res.json();if(!Array.isArray(body.data))throw Error('Invalid data');rows.push(...body.data);
  if(!body.next_token)return rows;
  if(typeof body.next_token!=='string'||seen.has(body.next_token))throw Error('Invalid pagination');seen.add(body.next_token);next=body.next_token;
 }
 throw Error('Too many pages');
}
export function createHandler(createClient,env){return async req=>{
 const url=new URL(req.url),path=url.pathname.split('/').filter(Boolean).pop();
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 const cid=env('OURA_CLIENT_ID')?.trim(),secret=env('OURA_CLIENT_SECRET')?.trim(),serverKey=env('SUPABASE_SERVICE_ROLE_KEY'),dbUrl=env('SUPABASE_URL');
 const configured=!!(cid&&secret&&serverKey&&dbUrl);
 if(path==='health'&&req.method==='GET')return json({deployed:true,configured});
 if(!configured)return path==='callback'?back('unavailable'):json({error:'Oura configuration is not ready.'},503);
 const db=createClient(dbUrl,serverKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const key=await deriveKey(secret,serverKey);
 let stage='state';
 try{
  if(path==='callback'){
   if(req.method!=='GET')return json({error:'Method not allowed'},405);
   const state=url.searchParams.get('state'),code=url.searchParams.get('code');
   if(!state||!/^[A-Za-z0-9_-]{43}$/.test(state))return back('invalid');
   const {data:s,error}=await db.from(STATES).delete().eq('state_hash',await challenge(state)).gt('expires_at',new Date().toISOString()).select().maybeSingle();
   if(error||!s){diagnostic('state',error?'database_error':'expired');return back('expired');}
   if(url.searchParams.has('error')||!code){diagnostic('consent','denied');return back('denied');}
   stage='decrypt';
   const verifier=await unseal(key,s.owner_id,'state',s.verifier_encrypted);
   stage='exchange';
   const tokens=await exchange({grant_type:'authorization_code',code,redirect_uri:callback,code_verifier:verifier},cid,secret);
   stage='daily_access';
   diagnostic(stage,tokens.checkDaily?'scope_unconfirmed':'scope_reported_daily');
   // The provider enforces access; no credential is persisted unless the API itself accepts it.
   // Verify a one-day read without importing anything. A valid empty response is fine.
   await collect('daily_readiness','day',tokens.value.access,dayRange(new Date(),1));
   stage='save';
   const {error:save}=await db.from(CONNS).insert({owner_id:s.owner_id,token_encrypted:await seal(key,s.owner_id,'token',tokens.value),token_expires_at:tokens.expires});
   if(save){diagnostic('save',save.code==='23505'?'already':'database_error');return back(save.code==='23505'?'already':'failed');}
   diagnostic('complete','success');return back('connected');
  }
  const expected=path==='status'?'GET':'POST';
  if(!['status','start','sync','disconnect','erase'].includes(path||'')||req.method!==expected)return json({error:'Not found or method not allowed'},405);
  const jwt=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!jwt)return json({error:'Sign in to HQ first.'},401);
  const {data:auth,error:authErr}=await db.auth.getUser(jwt);
  if(authErr||!auth.user||auth.user.is_anonymous)return json({error:'Sign in to HQ first.'},401);
  const owner=auth.user.id;
  const {data:conn,error:read}=await db.from(CONNS).select('owner_id,last_sync,last_attempt,needs_reconnect,lock_until').eq('owner_id',owner).maybeSingle();
  if(read)throw Error('Connection lookup failed');
  if(path==='status')return json(safeStatus(conn));
  if(path==='start'){
   if(conn)return json({error:'Disconnect the existing connection before reconnecting.'},409);
   const state=random(),verifier=random();
   const {error}=await db.from(STATES).upsert({owner_id:owner,state_hash:await challenge(state),verifier_encrypted:await seal(key,owner,'state',verifier),expires_at:new Date(Date.now()+600000).toISOString()},{onConflict:'owner_id'});
   if(error)throw Error('Cannot start');
   const consent=new URL('https://cloud.ouraring.com/oauth/authorize');consent.search=new URLSearchParams({response_type:'code',client_id:cid,redirect_uri:callback,scope:'daily',state,code_challenge:await challenge(verifier),code_challenge_method:'S256'}).toString();
   return json({url:consent.toString()});
  }
  if(path==='erase'){
   if(conn)return json({error:'Disconnect Oura before removing imported readings.'},409);
   const {error}=await db.from(DAILY).delete().eq('owner_id',owner);
   if(error)throw Error('Deletion failed');return json({deleted:true});
  }
  if(!conn)return path==='disconnect'?json({connected:false}):json({error:'Connect your Oura ring first.'},409);
  const now=Date.now(),auto=path==='sync'&&(await req.json().catch(()=>({}))).automatic===true;
  if(path==='sync'&&conn.needs_reconnect)return json({error:'Oura access has expired. Disconnect and reconnect.',needs_reconnect:true},409);
  if(auto&&conn.last_attempt&&now-Date.parse(conn.last_attempt)<60*60*1000)return json({...safeStatus(conn),skipped:true});
  if(path==='sync'&&conn.last_attempt&&now-Date.parse(conn.last_attempt)<15000)return json({...safeStatus(conn),skipped:true});
  const lockId=crypto.randomUUID(),until=new Date(now+300000).toISOString();
  const {data:locked,error:lockError}=await db.from(CONNS).update({lock_id:lockId,lock_until:until,...(path==='sync'?{last_attempt:new Date(now).toISOString()}:{})}).eq('owner_id',owner).lte('lock_until',new Date(now).toISOString()).select().maybeSingle();
  if(lockError)throw Error('Lock failed');
  if(!locked)return json({error:'Oura is already syncing. Try again shortly.'},409);
  const release=()=>db.from(CONNS).update({lock_id:null,lock_until:'1970-01-01'}).eq('owner_id',owner).eq('lock_id',lockId);
  async function update(values){
   const {data,error}=await db.from(CONNS).update(values).eq('owner_id',owner).eq('lock_id',lockId).select('owner_id').maybeSingle();if(error||!data)throw Error('Connection changed');
  }
  try{
   if(path==='disconnect'){
    const {error}=await db.from(STATES).delete().eq('owner_id',owner);if(error)throw Error('State deletion failed');
    const gone=await db.from(CONNS).delete().eq('owner_id',owner).eq('lock_id',lockId).select('owner_id').maybeSingle();
    if(gone.error||!gone.data)throw Error('Disconnect failed');return json({connected:false});
   }
   let tokens=await unseal(key,owner,'token',locked.token_encrypted);
   async function renew(){
    const next=await exchange({grant_type:'refresh_token',refresh_token:tokens.refresh},cid,secret);
    await update({token_encrypted:await seal(key,owner,'token',next.value),token_expires_at:next.expires});tokens=next.value;
   }
   if(Date.parse(locked.token_expires_at)-Date.now()<120000)await renew();
   const range=dayRange(),getAll=async()=>Object.fromEntries(await Promise.all(Object.entries(ENDPOINTS).map(async ([endpoint,fields])=>[endpoint,await collect(endpoint,fields,tokens.access,range)])));
   let raw;
   try{raw=await getAll();}catch(e){if(e instanceof ProviderError&&e.status===401){await renew();raw=await getAll();}else throw e;}
   const rows=mapReadings(raw,range);
   // The exclusive lock covers the provider call, rotating tokens and writes.
   if(Date.now()+5000>=Date.parse(until))throw Error('Sync timed out');
   await update({lock_until:until});
   if(rows.length){
    const previous=await db.from(DAILY).select('*').eq('owner_id',owner).gte('day',range.start).lte('day',range.end);
    if(previous.error)throw Error('Could not read existing imports');
    const existing=new Map((previous.data||[]).map(r=>[r.day,r]));
    const merged=rows.map(r=>{const old=existing.get(r.day);return {owner_id:owner,...Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v??old?.[k]??null]))};});
    const {error}=await db.from(DAILY).upsert(merged,{onConflict:'owner_id,day'});if(error)throw Error('Could not store readings');
   }
   const last_sync=new Date().toISOString();await update({last_sync,needs_reconnect:false});
   return json({configured:true,connected:true,needs_reconnect:false,last_sync,days:rows.length});
  }catch(e){
   if(e instanceof ProviderError&&(e.invalid||e.status===401)){await update({needs_reconnect:true});return json({error:'Oura access expired. Disconnect and reconnect.',needs_reconnect:true},409);}
   if(e instanceof ProviderError&&e.status===403)return json({error:'Oura did not grant Daily access, or your membership is unavailable. Check your Oura account.'},403);
   return json({error:'Oura could not sync just now. Your saved readings are safe. Try again later.'},502);
  }finally{await release();}
 }catch(e){
  if(path==='callback')diagnostic(stage,e instanceof ProviderError?'provider_'+e.status+'_'+e.code:e?.name==='TimeoutError'?'timeout':'internal_error');
  return path==='callback'?back('failed'):json({error:'Oura could not complete this request. Try again.'},500);
 }
};}
