import { fetchFitbitSummary } from './fitbit.js';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const base = "https://rilqlmsojlplbaoxkztc.supabase.co/functions/v1/google-health-auth";
const home = "https://kathrine88.github.io/personal-project-hq/your-space.html";
const scopes = ["activity_and_fitness","sleep","health_metrics_and_measurements"].map(x=>"https://www.googleapis.com/auth/googlehealth."+x+".readonly");
const cors = {"Access-Control-Allow-Origin":"https://kathrine88.github.io","Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"GET,OPTIONS","Cache-Control":"no-store"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const digest=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const encode=(a:Uint8Array)=>btoa(String.fromCharCode(...a)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function encrypt(token:string,keyText:string) {
 const cleaned=keyText.trim().replace(/\s+/g,"");
 const raw=/^[0-9a-fA-F]{64}$/.test(cleaned) ? Uint8Array.from(cleaned.match(/.{2}/g)!,h=>parseInt(h,16)) : Uint8Array.from(atob(cleaned.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
 if(raw.length!==32)throw Error("Encryption key must decode to 32 bytes");
 const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token)));
 return encode(iv)+"."+encode(encrypted);
}
async function decryptToken(payload:string,keyText:string){
 const cleaned=keyText.trim().replace(/\s+/g,"");
 const raw=/^[0-9a-fA-F]{64}$/.test(cleaned)?Uint8Array.from(cleaned.match(/.{2}/g)!,h=>parseInt(h,16)):Uint8Array.from(atob(cleaned.replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0));
 if(raw.length!==32)throw Error("Invalid encryption key");
 const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
 const [ivText,encryptedText]=payload.split(".");
 const decode=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0));
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(ivText)},key,decode(encryptedText)));
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 const url=new URL(req.url);
 const path=url.pathname.split("/").pop();
 const cid=Deno.env.get("GOOGLE_HEALTH_CLIENT_ID");
 const secret=Deno.env.get("GOOGLE_HEALTH_CLIENT_SECRET");
 const encryptionKey=Deno.env.get("GOOGLE_HEALTH_TOKEN_KEY");
 const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const supabaseUrl=Deno.env.get("SUPABASE_URL");
 if(path==="status"){let key_valid=false;try{const k=(encryptionKey||"").trim().replace(/\s+/g,"");key_valid=/^[0-9a-fA-F]{64}$/.test(k)||Uint8Array.from(atob(k.replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0)).length===32;}catch{}return json({deployed:true,ready:!!(cid&&secret&&encryptionKey&&serviceKey&&supabaseUrl),key_valid});}
 if(!cid||!secret||!encryptionKey||!serviceKey||!supabaseUrl)return json({error:"Google Health connection setup incomplete"},503);
 const db=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 if(path==="connection-status"){
  if(req.method!=="GET")return json({error:"Method not allowed"},405);
  const jwt=(req.headers.get("authorization")||"").slice(7).trim();
  if(!jwt)return json({error:"Please sign in to HQ"},401);
  const {data:auth,error:authError}=await db.auth.getUser(jwt);
  if(authError||!auth.user)return json({error:"Invalid HQ session"},401);
  const {data:conn,error:connError}=await db.from("hq_google_health_connections").select("connected_at").eq("user_id",auth.user.id).maybeSingle();
  if(connError)return json({error:"Unable to check connection"},500);
  return json({connected:!!conn,connected_at:conn?.connected_at||null});
 }
 if(path==="probe"){
  if(req.method!=="GET")return json({error:"Method not allowed"},405);
  const jwt=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  const {data:auth,error:authError}=await db.auth.getUser(jwt);
  if(authError||!auth.user)return json({error:"Please sign in to HQ"},401);
  const {data:conn,error:connError}=await db.from("hq_google_health_connections").select("encrypted_refresh_token,updated_at").eq("user_id",auth.user.id).maybeSingle();
  if(connError)return json({error:"Unable to read connection"},500);
  if(!conn)return json({connected:false});
  let refresh:string;
  try{refresh=await decryptToken(conn.encrypted_refresh_token,encryptionKey);}catch{return json({error:"Unable to decrypt stored connection"},500);}
  try {
   const exchange=await fetch("https://oauth2.googleapis.com/token",{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({client_id:cid,client_secret:secret,refresh_token:refresh,grant_type:"refresh_token"}),
    signal:AbortSignal.timeout(10000)
   });
   const token=await exchange.json().catch(()=>({}));
   if(token.error==="invalid_grant")return json({code:"RECONNECT_REQUIRED",error:"Google Health access expired. Reconnect from Your Space."},409);
   if(!exchange.ok||!token.access_token)return json({error:"Google Health could not refresh access. Try Refresh later."},502);

   if(typeof token.refresh_token==="string" && token.refresh_token && token.refresh_token!==refresh){
    const encrypted=await encrypt(token.refresh_token,encryptionKey);
    const {error}=await db.from("hq_google_health_connections")
     .update({encrypted_refresh_token:encrypted,updated_at:new Date().toISOString()})
     .eq("user_id",auth.user.id).eq("updated_at",conn.updated_at);
    if(error)return json({error:"Could not save renewed Google Health access."},503);
   }
   const daily=await fetchFitbitSummary(async(path:string)=>{
    try {
     const resp=await fetch("https://health.googleapis.com/v4/users/me/"+path,{
      headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"},
      signal:AbortSignal.timeout(8000)
     });
     return {status:resp.status,body:await resp.json().catch(()=>({}))};
    } catch { return {status:503,body:{}}; }
   });
   if(Object.values(daily).every(metric=>metric.status!==200)){
    return json({error:"Google Health did not return Fitbit data. Check your Fitbit sync and try Refresh."},502);
   }
   return json({connected:true,daily,synced_at:new Date().toISOString()});
  } catch {
   return json({error:"Google Health is temporarily unavailable. Try Refresh later."},503);
  }

 }
 if(path==="start"){
  if(req.method!=="GET")return json({error:"Method not allowed"},405);
  const jwt=(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!jwt)return json({error:"Please sign in to HQ first"},401);
  const {data,error}=await db.auth.getUser(jwt);
  if(error||!data.user)return json({error:"Invalid HQ session"},401);
  const state=encode(crypto.getRandomValues(new Uint8Array(32)));
  const {error:saveError}=await db.from("hq_google_health_oauth_states").insert({state_hash:await digest(state),user_id:data.user.id,expires_at:new Date(Date.now()+600000).toISOString()});
  if(saveError){console.error("OAuth state insert failed",saveError.code);return json({error:"Unable to start connection",diagnostic:saveError.code||"DB_ERROR"},500);}
  const google=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search=new URLSearchParams({client_id:cid,redirect_uri:base+"/callback",response_type:"code",access_type:"offline",prompt:"consent",scope:scopes.join(" "),state}).toString();
  return json({authorization_url:google.toString()});
 }
 if(path==="callback"){
  if(req.method!=="GET")return json({error:"Method not allowed"},405);
  const state=url.searchParams.get("state")||"";
  if(!state||state.length>256)return json({error:"Invalid OAuth state"},400);
  const hash=await digest(state);
  const {data:row,error:lookupError}=await db.from("hq_google_health_oauth_states").select("user_id,expires_at").eq("state_hash",hash).maybeSingle();
  if(lookupError||!row||Date.parse(row.expires_at)<Date.now())return json({error:"Connection request expired or invalid"},400);
  // Consume the one-time state before attempting token exchange.
  const {data:consumed,error:consumeError}=await db.from("hq_google_health_oauth_states").delete().eq("state_hash",hash).select("state_hash");
  if(consumeError||!consumed?.length)return json({error:"Connection request already used"},400);
  if(url.searchParams.has("error"))return Response.redirect(home+"?google_health=denied",303);
  const code=url.searchParams.get("code");
  if(!code)return json({error:"Missing authorization code"},400);
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:cid,client_secret:secret,redirect_uri:base+"/callback",grant_type:"authorization_code"})});
  const token=await response.json();
  if(!response.ok||!token.refresh_token)return Response.redirect(home+"?google_health=token_error",303);
  // Verify the Google account is linked to a Google Health profile before storing a token.
  const identityResponse=await fetch("https://health.googleapis.com/v4/users/me/identity",{headers:{Authorization:"Bearer "+token.access_token}});
  if(!identityResponse.ok)return Response.redirect(home+"?google_health=profile_unavailable",303);
  const encrypted=await encrypt(token.refresh_token,encryptionKey);
  const {error:saveError}=await db.from("hq_google_health_connections").upsert({user_id:row.user_id,encrypted_refresh_token:encrypted,granted_scopes:token.scope||"",updated_at:new Date().toISOString()});
  if(saveError)return json({error:"Could not securely save connection"},500);
  return Response.redirect(home+"?google_health=connected",303);
 }
 return json({error:"Not found"},404);
});