const {chromium}=require('playwright');
const fs=require('node:fs'), path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('https://project.test/**',async route=>{
 const f=new URL(route.request().url()).pathname;
 if(f==='/')return route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width,initial-scale=1"><main id="host"></main><script type="module">
 import {createWeightTracker} from '/js/weight-tracker.js';
 const readings=[{metric:'weight',day:'2026-12-30',measured_at:'2026-12-30T10:00:00Z',value:155},{metric:'body_fat',day:'2026-12-30',measured_at:'2026-12-30T10:00:00Z',value:28},{metric:'bmi',day:'2026-12-30',measured_at:'2026-12-30T10:00:00Z',value:25}];
 let connected=false;
 const tracker=createWeightTracker({host:document.querySelector('#host'),isSignedIn:()=>true,repository:{list:async()=>[],goal:async()=>null},renpho:{list:async()=>readings,action:async(action)=>{if(action==='connect'){connected=true;return {token:'test-only'};}if(action==='disconnect')connected=false;return {connected};}}});tracker.show(true);</script>`});
 return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(__dirname,'..',f))});
});
await page.goto('https://project.test/');
await page.getByText('155 lb',{exact:true}).first().waitFor();
await page.getByText('28.0 %',{exact:true}).waitFor();
await page.getByRole('button',{name:'Set up iPhone sync'}).click();
await page.getByRole('button',{name:'Copy private sync key'}).waitFor();
await page.getByRole('combobox').selectOption('bmi');
await page.getByRole('img',{name:'BMI history chart'}).waitFor();
page.on('dialog',d=>d.accept());
await page.getByRole('button',{name:'Disconnect',exact:true}).click();
await page.getByText('Not connected',{exact:true}).waitFor();
assert.equal(await page.getByRole('button',{name:'Copy private sync key'}).count(),0);
assert.equal(errors.length,0);
console.log('Mobile weight/composition, connection, metric selector, disconnect passed');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
