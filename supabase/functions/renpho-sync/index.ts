import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import {normalize,START} from './normalize.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={'Access-Control-Allow-Origin':'https://kathrine88.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-hq-sync-token','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const hash=async(token:string)=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  const raw=await req.text();if(raw.length>16000)return json({error:'Request too large'},413);
  let body;try{body=JSON.parse(raw);}catch{return json({error:'Invalid JSON'},400);}
  if(!body||typeof body!=='object')return json({error:'Invalid request'},400);
  if(body.action==='ingest'){
   const token=req.headers.get('x-hq-sync-token')||'';
   if(!/^[0-9a-f]{64}$/.test(token))return json({error:'Unauthorized'},401);
   const {data:connection,error}=await db.from('hq2_renpho_connections').select('owner_id').eq('token_hash',await hash(token)).maybeSingle();
   if(error)return json({error:'Sync unavailable'},503);
   if(!connection)return json({error:'Unauthorized'},401);
   let row;try{row=normalize(body);}catch(e){return json({error:e instanceof Error?e.message:'Invalid reading or date.'},400);}
   const {error:writeError}=await db.from('hq2_renpho_readings').upsert({owner_id:connection.owner_id,...row},{onConflict:'owner_id,metric,measured_at'});
   if(writeError)return json({error:'Could not save reading'},503);
   return json({ok:true});
  }
  const jwt=(req.headers.get('authorization')||'').match(/^Bearer (.+)$/i)?.[1];
  if(!jwt)return json({error:'Sign in first'},401);
  const {data:{user},error:authError}=await db.auth.getUser(jwt);
  if(authError||!user)return json({error:'Sign in first'},401);
  const owner=user.id;
  if(body.action==='connect'){
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const {error}=await db.from('hq2_renpho_connections').upsert({owner_id:owner,token_hash:await hash(token),created_at:new Date().toISOString()},{onConflict:'owner_id'});
   if(error)return json({error:'Could not create connection'},503);
   return json({token,start:START});
  }
  if(body.action==='disconnect'){
   const {error}=await db.from('hq2_renpho_connections').delete().eq('owner_id',owner);
   if(error)return json({error:'Could not disconnect'},503);
   return json({connected:false});
  }
  if(body.action==='status'){
   const {data,error}=await db.from('hq2_renpho_connections').select('created_at').eq('owner_id',owner).maybeSingle();
   if(error)return json({error:'Status unavailable'},503);
   return json({connected:!!data,start:START});
  }
  return json({error:'Unknown action'},400);
 }catch{return json({error:'Sync unavailable'},503);}
});
