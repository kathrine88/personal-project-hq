import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../supabase/functions/oura-auth/handler.mjs';
import {deriveKey,seal,unseal,mapReadings,dayRange,parseTokens} from '../supabase/functions/oura-auth/core.mjs';
import {createOuraClient,mergeDaily,dailyHistoryRows} from '../js/oura-client.js';
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
const range=dayRange(new Date('2026-12-29T12:00:00Z')),day=range.end;
test('mapping preserves missing values and excludes deleted sleep, nap and score contributors',()=>{
 const data=mapReadings({daily_sleep:[{day,score:83}],daily_readiness:[{day,score:0,contributors:{resting_heart_rate:100}}],daily_activity:[{day,score:70,steps:0}],sleep:[{day,type:'long_sleep',total_sleep_duration:24900,lowest_heart_rate:51,average_hrv:38},{day,type:'late_nap',total_sleep_duration:30000},{day,type:'deleted',total_sleep_duration:86000}]},range);
 assert.deepEqual(data,[{day,source:'oura',sleep_minutes:415,sleep_score:83,readiness_score:0,activity_score:70,steps:0,resting_hr:51,hrv_ms:38}]);
 assert.deepEqual(mapReadings({daily_sleep:[{day,score:null}]},range),[]);
 assert.equal(parseTokens({access_token:'a',refresh_token:'r',expires_in:7,scope:'personal'}).checkDaily,true);
});
test('envelopes authenticated and tied to owner and purpose; manual and Oura rows retained',async()=>{
 const key=await deriveKey('test-only-secret','test-only-server-key'),sealed=await seal(key,A,'token',{refresh:'fake'});
 assert.ok(!sealed.includes('fake'));assert.deepEqual(await unseal(key,A,'token',sealed),{refresh:'fake'});
 await assert.rejects(unseal(key,B,'token',sealed));await assert.rejects(unseal(key,A,'state',sealed));
 const manual={day,source:'manual',sleep_score:92,steps:null};const imported={day,source:'oura',sleep_score:81,steps:200};
 const combined=mergeDaily([manual],[imported]);assert.equal(combined[0].sleep_score,92);assert.equal(combined[0].steps,200);assert.deepEqual(dailyHistoryRows(combined),[manual,imported]);
});
function fakeDb(){
 const tables={hq2_oura_states:[],hq2_oura_connections:[],hq2_oura_daily:[]};
 const db={auth:{getUser:async jwt=>({data:{user:jwt==='jwt-a'?{id:A}:jwt==='jwt-b'?{id:B}:null},error:null})},from(name){
  let op='select',val,filters=[],single=false;const rows=tables[name];
  let api={select:()=>api,eq:(k,v)=>(filters.push(r=>r[k]===v),api),gt:(k,v)=>(filters.push(r=>r[k]>v),api),gte:(k,v)=>(filters.push(r=>r[k]>=v),api),lte:(k,v)=>(filters.push(r=>r[k]<=v),api),delete:()=>(op='delete',api),insert:v=>(op='insert',val=v,api),upsert:v=>(op='upsert',val=v,api),update:v=>(op='update',val=v,api),maybeSingle:()=>(single=true,api),then(resolve){
    let result=rows.filter(r=>filters.every(f=>f(r))),error=null;
    if(op==='delete')result.forEach(r=>rows.splice(rows.indexOf(r),1));
    if(op==='update')result.forEach(r=>Object.assign(r,val));
    if(op==='insert'||op==='upsert'){
     result=[];
     for(const v of (Array.isArray(val)?val:[val])){
      const r=rows.find(r=>r.owner_id===v.owner_id&&(name!=='hq2_oura_daily'||r.day===v.day));
      if(r&&op==='insert'){error={message:'conflict'};break;}
      if(r){Object.assign(r,v);result.push(r);}else{const newRow={...(name==='hq2_oura_connections'?{lock_until:'1970-01-01',needs_reconnect:false,connected_at:new Date().toISOString()}:{}),...v};rows.push(newRow);result.push(newRow);}
     }
    }
    return Promise.resolve({data:structuredClone(single?(result[0]??null):result),error}).then(resolve);
   }};return api;}};return {db,tables};
}
test('OAuth API: state replay, PKCE, owner isolation, rotate, throttle, disconnect and erase',async t=>{
 const {db,tables}=fakeDb(),env=k=>({OURA_CLIENT_ID:'mock-client',OURA_CLIENT_SECRET:'mock-client-secret',SUPABASE_SERVICE_ROLE_KEY:'mock-service-key',SUPABASE_URL:'https://mock-db.invalid'})[k];
 const handler=createHandler(()=>db,env);let tokens=0,refreshes=0,apiCalls=0,deny=false,tokenFailure=false;
 const realFetch=globalThis.fetch;
 globalThis.fetch=async (url,opts)=>{
  const u=new URL(url);
  if(u.pathname==='/oauth/token'){
   if(tokenFailure)return Response.json({error:'invalid_client',error_description:'Never log raw provider responses'},{status:401});
   const p=new URLSearchParams(opts.body);assert.equal(opts.headers.Authorization,'Basic '+btoa('mock-client:mock-client-secret'));assert.equal(p.has('client_secret'),false);
   if(p.get('grant_type')==='authorization_code'){assert.equal(p.get('redirect_uri'),'https://rilqlmsojlplbaoxkztc.supabase.co/functions/v1/oura-auth/callback');assert.ok(p.get('code_verifier'));tokens++;}
   else{assert.equal(p.get('refresh_token'),'refresh-'+tokens);refreshes++;tokens++;}
   if(p.get('grant_type')==='refresh_token')return new Response(new URLSearchParams({access_token:'access-'+tokens,refresh_token:'refresh-'+tokens,expires_in:'3600',scope:'daily'}),{headers:{'Content-Type':'application/x-www-form-urlencoded'}});
   return Response.json({access_token:'access-'+tokens,refresh_token:'refresh-'+tokens,expires_in:'3600',scope:'unexpected-provider-scope'});
  }
  apiCalls++;assert.equal(opts.headers.Authorization,'Bearer access-'+tokens);
  if(deny)return Response.json({error:'denied'},{status:403});
  const d=dayRange().end;return Response.json({data:u.pathname.endsWith('daily_readiness')?[{day:d,score:87}]:u.pathname.endsWith('sleep')&&!u.pathname.endsWith('daily_sleep')?[{day:d,type:'long_sleep',total_sleep_duration:24000,lowest_heart_rate:52,average_hrv:40}]:[]});
 };t.after(()=>globalThis.fetch=realFetch);
 const base='https://mock.invalid/functions/v1/oura-auth/';
 const request=(path,{jwt='jwt-a',method='GET',body}={})=>handler(new Request(base+path,{method,headers:{...(jwt?{Authorization:'Bearer '+jwt}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}));
 assert.equal((await request('status',{jwt:''})).status,401);
 const start=async()=>new URL((await (await request('start',{method:'POST',body:{}})).json()).url);
 const u=await start();assert.equal(u.origin,'https://cloud.ouraring.com');assert.equal(u.pathname,'/oauth/authorize');assert.equal(u.searchParams.get('scope'),'daily');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(tables.hq2_oura_states.length,1);assert.notEqual(tables.hq2_oura_states[0].state_hash,u.searchParams.get('state'));
 const state=u.searchParams.get('state');let r=await request('callback?state='+state+'&code=fake-code',{jwt:''});assert.match(r.headers.get('Location'),/oura=connected#wellbeing\/sleep/);
 assert.equal(tables.hq2_oura_connections.length,1);assert.ok(!tables.hq2_oura_connections[0].token_encrypted.includes('refresh-1'));
 assert.match((await request('callback?state='+state+'&code=fake-code',{jwt:''})).headers.get('Location'),/oura=expired/);assert.equal(tokens,1);
 assert.equal((await (await request('status',{jwt:'jwt-b'})).json()).connected,false);
 r=await request('sync',{method:'POST',body:{automatic:true}});assert.equal(r.status,200);assert.equal((await r.json()).days,1);assert.equal(tables.hq2_oura_daily[0].owner_id,A);assert.equal(tables.hq2_oura_daily[0].readiness_score,87);assert.equal(apiCalls,5);
 r=await request('sync',{method:'POST',body:{automatic:true}});assert.equal((await r.json()).skipped,true);assert.equal(apiCalls,5);
 const conn=tables.hq2_oura_connections[0];conn.token_expires_at='1970-01-01';conn.last_attempt='1970-01-01';
 r=await request('sync',{method:'POST',body:{}});assert.equal(r.status,200);assert.equal(refreshes,1);
 conn.last_attempt='1970-01-01';deny=true;r=await request('sync',{method:'POST',body:{}});assert.equal(r.status,403);assert.equal(tables.hq2_oura_daily.length,1);
 assert.equal((await request('erase',{method:'POST',body:{}})).status,409);
 assert.equal((await request('disconnect',{jwt:'jwt-b',method:'POST',body:{}})).status,200);assert.equal(tables.hq2_oura_connections.length,1);
 assert.equal((await request('disconnect',{method:'POST',body:{}})).status,200);assert.equal(tables.hq2_oura_connections.length,0);assert.equal(tables.hq2_oura_daily.length,1);
 assert.equal((await request('erase',{method:'POST',body:{}})).status,200);assert.equal(tables.hq2_oura_daily.length,0);
 const denied=await start();r=await request('callback?state='+denied.searchParams.get('state')+'&error=access_denied',{jwt:''});assert.match(r.headers.get('Location'),/oura=denied/);
 assert.equal(tables.hq2_oura_states.length,0);assert.equal(tables.hq2_oura_connections.length,0);
 const unavailable=await start();deny=true;r=await request('callback?state='+unavailable.searchParams.get('state')+'&code=fake-denied',{jwt:''});assert.match(r.headers.get('Location'),/oura=failed/);assert.equal(tables.hq2_oura_connections.length,0);deny=false;
 const failed=await start();tokenFailure=true;const logs=[];const warn=console.warn;try{console.warn=(...args)=>logs.push(args.join(' '));r=await request('callback?state='+failed.searchParams.get('state')+'&code=private-fake-code',{jwt:''});}finally{console.warn=warn;}assert.match(r.headers.get('Location'),/oura=failed/);assert.deepEqual(logs,['HQ_OURA_CALLBACK exchange provider_401_invalid_client']);assert.equal(tables.hq2_oura_connections.length,0);
});

test('Postgres migration: tokens unreadable by clients; imports owner-read-only; existing manual data unchanged',{skip:!process.env.PGLITE_MODULE},async t=>{
 const {PGlite}=await import(process.env.PGLITE_MODULE);const {readFileSync}=await import('node:fs');const db=await PGlite.create();t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${A}'),('${B}');
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to authenticated,anon,service_role;alter default privileges in schema public grant all on tables to anon,authenticated,public;`);
 for(const file of ['20261228_hq2_health.sql','20261229_hq29_oura.sql'])await db.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const sql=async s=>(await db.query(s)).rows;
 await db.exec(`insert into hq2_health_daily(owner_id,day,source,readiness_score) values ('${A}','2026-12-29','manual',75);set role service_role;
 insert into hq2_oura_connections(owner_id,token_encrypted,token_expires_at) values ('${A}','synthetic-envelope',now());
 insert into hq2_oura_states(owner_id,state_hash,verifier_encrypted,expires_at) values ('${A}','synthetic-hash','synthetic-verifier',now());
 insert into hq2_oura_daily(owner_id,day,readiness_score) values ('${A}','2026-12-29',88),('${B}','2026-12-29',65);`);
 const role=(name,owner='')=>db.exec(`reset role;set request.jwt.claim.sub='${owner}';set role ${name};`);
 for(const [id,score] of [[A,88],[B,65]]){
  await role('authenticated',id);
  assert.deepEqual(await sql('select readiness_score from hq2_oura_daily'),[{readiness_score:score}]);
  for(const table of ['hq2_oura_connections','hq2_oura_states'])await assert.rejects(sql('select * from '+table),/permission denied/);
  await assert.rejects(sql('update hq2_oura_daily set readiness_score=100'),/permission denied/);
  await assert.rejects(sql('delete from hq2_oura_daily'),/permission denied/);
 }
 await role('anon');await assert.rejects(sql('select * from hq2_oura_daily'),/permission denied/);
 await role('service_role');assert.equal((await sql('select * from hq2_oura_connections')).length,1);
 await assert.rejects(sql(`insert into hq2_oura_daily(owner_id,day,readiness_score) values ('${A}','2026-12-28',101)`),/check constraint/);
 await db.exec('reset role');assert.deepEqual(await sql('select readiness_score from hq2_health_daily'),[{readiness_score:75}]);
});

test('Browser accepts only exact official OAuth endpoints, including standard web flow',async t=>{
 const oldFetch=globalThis.fetch;let next;
 const client=createOuraClient({auth:{getSession:async()=>({data:{session:{access_token:'fake'}}})}});
 globalThis.fetch=async()=>Response.json({url:next});t.after(()=>globalThis.fetch=oldFetch);
 for(const endpoint of ['https://cloud.ouraring.com/oauth/authorize','https://developer.ouraring.com/authorize']){
  next=endpoint+'?state=sample';assert.equal(await client.start(),next);
 }
 for(const bad of ['https://cloud.ouraring.com/authorize','https://cloud.ouraring.com.evil.invalid/oauth/authorize','http://cloud.ouraring.com/oauth/authorize','https://user:password@cloud.ouraring.com/oauth/authorize']){
  next=bad;await assert.rejects(client.start(),/Unexpected Oura/);
 }
});

test('Token validation handles documented and serialized responses, rejects missing secrets and scopes',()=>{
 const now=Date.parse('2026-12-29T10:00:00Z'),base={access_token:'mock-a',refresh_token:'mock-r'};
 for(const v of [3600,'3600'])assert.equal(parseTokens({...base,expires_in:v,scope:'daily'},now).expires,'2026-12-29T11:00:00.000Z');
 for(const scope of ['daily,personal',['daily'],'["daily"]'])assert.equal(parseTokens({...base,expires_in:3600,scope},now).checkDaily,false);
 assert.equal(parseTokens({...base},now).expires,'2026-12-29T10:15:00.000Z');
 assert.equal(parseTokens({...base,expires_in:3600,scope:''},now).checkDaily,true);
 assert.equal(parseTokens({...base,expires_in:3600,scope:'unexpected-provider-scope'},now).checkDaily,true);
 for(const v of [{...base,expires_in:'bad'},{access_token:'mock-a'},{refresh_token:'mock-r'}])assert.throws(()=>parseTokens(v,now));
});
