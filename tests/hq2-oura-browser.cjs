const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),owner='00000000-0000-4000-8000-000000000101';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Europe/London'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install({time:new Date('2026-12-29T07:00:00Z')});
  await page.addInitScript(({owner})=>{if(location.hostname==='project.test'&&!localStorage.getItem('qa-oura-seeded')){localStorage.setItem('qa-oura-seeded','yes');localStorage.setItem('qa-hq2_oura_daily',JSON.stringify([{owner_id:owner,source:'oura',day:'2026-12-29',sleep_minutes:440,sleep_score:84,readiness_score:88,steps:2345,hrv_ms:47,resting_hr:51}]))}}, {owner});
  let connected=false,manualSync=0,autoSync=0,erased=false;
  const fixture=fs.readFileSync(path.join(__dirname,'hq2-health-fixture.mjs'));
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='esm.sh')return r.fulfill({contentType:'application/javascript',body:fixture});
   if(u.hostname==='cloud.ouraring.com'&&u.pathname==='/oauth/authorize'){connected=true;return r.fulfill({contentType:'text/html',body:'<script>location.replace("https://project.test/index.html?oura=connected#wellbeing/sleep")</script>'});}
   if(u.hostname==='rilqlmsojlplbaoxkztc.supabase.co'&&u.pathname.includes('/oura-auth/')){
    const endpoint=u.pathname.split('/').pop(),headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    assert.equal(r.request().headers().authorization,'Bearer mock-preview');
    let data={configured:true,connected,needs_reconnect:false,last_sync:connected?'2026-12-29T07:00:00Z':null};
    if(endpoint==='start')data={url:'https://cloud.ouraring.com/oauth/authorize?scope=daily&state=mock'};
    if(endpoint==='sync'){const body=r.request().postDataJSON();if(body.automatic)autoSync++;else manualSync++;data={...data,days:1,skipped:body.automatic};}
    if(endpoint==='disconnect'){connected=false;data={connected:false};}
    if(endpoint==='erase'){erased=true;data={deleted:true};}
    return r.fulfill({headers,contentType:'application/json',body:JSON.stringify(data)});
   }
   if(u.hostname!=='project.test')return r.abort();
   const file=path.join(root,u.pathname==='/'?'/index.html':u.pathname),types={'.js':'application/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json'};
   try{return r.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});}catch{return r.abort();}
  });
  await page.goto('https://project.test/index.html#wellbeing');
  const view=page.locator('#health2View'),panel=view.locator('.health2-oura-panel');
  await panel.getByRole('button',{name:'Connect my Oura ring'}).click();
  await panel.getByText('Connected · read-only',{exact:true}).waitFor();
  await panel.getByRole('button',{name:'Sync now'}).click();
  await panel.getByText('Oura readings updated.',{exact:true}).waitFor();
  assert.ok(manualSync>=1);assert.ok(autoSync>=1);
  await view.getByText('Oura · synced automatically',{exact:true}).waitFor();
  await view.getByText('Oura · entered manually',{exact:true}).waitFor();
  assert.match(await view.innerText(),/Lowest sleeping heart rate/);
  for(const width of [320,390,430,768]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.goto('https://project.test/master-roadmap.html');await page.locator('#health-trend').getByText('88 / 100',{exact:true}).waitFor();
  await page.goto('https://project.test/index.html#wellbeing/sleep');await panel.getByRole('button',{name:'Disconnect'}).waitFor();page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'Disconnect'}).click();
  await panel.getByText('Not connected',{exact:true}).waitFor();
  await view.getByText('Oura · synced automatically',{exact:true}).waitFor();
  page.once('dialog',d=>d.dismiss());await panel.getByRole('button',{name:'Remove imported readings'}).click();assert.equal(erased,false);
  page.once('dialog',d=>d.accept());await panel.getByRole('button',{name:'Remove imported readings'}).click();await panel.getByText(/Imported readings removed/).waitFor();assert.equal(erased,true);
  assert.deepEqual(errors,[]);console.log('PASS Oura mobile connect, callback, automatic/manual sync, labels, roadmap, disconnect, delete confirmation');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
