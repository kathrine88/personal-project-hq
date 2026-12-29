// All reads and writes in this test are intercepted; nothing accesses live user data.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),artifacts=process.env.TEST_ARTIFACTS||require('node:os').tmpdir();
const owner='00000000-0000-4000-8000-000000000101',eventId='00000000-0000-4000-8000-000000000102',sectionId='00000000-0000-4000-8000-000000000103',commandId='00000000-0000-4000-8000-000000000104';
const date='2026-12-28';
const table={
 test_tasks:[
  {id:1,project:'Garden',task:'Design central island',scheduled_date:date,completed:false},
  {id:2,project:'Health & Fitness',task:'Haircare routine',scheduled_date:date,completed:false},
  {id:3,project:'Other',task:'Finished task',scheduled_date:date,completed:true}
 ],
 hq_planner_details:[{item_key:'task:1',start_time:'08:30:00',end_time:'09:15:00',duration_minutes:45,colour:'auto',category:''},{item_key:'task:2',start_time:'16:00:00',colour:'auto',category:''}],
 hq2_health_daily:[{day:date,source:'oura_manual',readiness_score:81,sleep_minutes:420}],
 hq_weight_logs:[{id:1,logged_on:'2026-12-10',pounds:155},{id:2,logged_on:date,pounds:156}],
 hq_wellbeing_goals:[{id:1,title:'More time for myself',milestones:[{text:'First check-in',done:true},{text:'Book appointment',done:false}]}],
 hq_debt_accounts:[{id:'d1',name:'Overdraft',opening_pence:100000},{id:'d2',name:'Credit card',opening_pence:100000}],
 hq_debt_entries:[{id:1,account_id:'d1',kind:'payment',amount_pence:25000},{id:2,account_id:'d2',kind:'payment',amount_pence:50000}],
 hq_savings_pots:[{id:'pot1',name:'Savings',target_pence:100000},{id:'pot2',name:'House',target_pence:1000000}],
 hq_savings_entries:[{id:1,pot_id:'pot1',amount_pence:10000},{id:2,pot_id:'pot2',amount_pence:20000}],
 hq2_finance_snapshots:[{id:'snap-1',account_key:'overdraft',balance_pence:75000,baseline_pence:100000,target_pence:null,created_at:date+'T12:00:00Z'},{id:'snap-2',account_key:'credit_card',balance_pence:50000,baseline_pence:100000,target_pence:null,created_at:date+'T12:00:00Z'}],
 hq_routines:[],hq_routine_occurrences:[],hq_task_positions:[],hq_fitness_sessions:[],hq_fitness_planner_order:[],hq_fresh_start_archive:[{batch_id:'archive-test',owner_id:owner,archived_at:date+'T12:00:00Z',table_name:'hq_project_records',row_count:1,records:[{title:'Archived project note'}]}]
};
const events=[{id:eventId,owner_id:owner,kind:'event',title:'Lunch appointment',start_date:date,end_date:null,start_time:'12:30:00',all_day:false,notes:'',version:1,repeat_rule:'never',reminder_schedule:'none'}];
let next=4,writes=0;
// Live-shaped Garden workspace: journal groups are nested under real phases.
const gardenWorkspace={phases:[{id:'cleanup',name:'Clean up',position:2},{id:'planning',name:'Measurements & planning',position:1},{id:'empty',name:'Empty',position:0},{id:'archived',name:'Old pond',position:-1,archived:true}],tasks:[],shopping:[],records:[]};
for(const [phase_id,tags,prefix] of [['planning',[],'planning'],['cleanup',['Clearance'],'clearance'],['cleanup',['Trees','shrubs & structure'],'trees']]){
  for(let i=0;i<2;i++)gardenWorkspace.tasks.push({key:prefix+i,title:prefix+i,phase_id,tags,completed:i===0});
}

const clientModule=`export function createClient(){
 const signed=()=>localStorage.getItem('mockSigned')!=='no';let callback;
 const send=q=>fetch('/__fixture',{method:'POST',body:JSON.stringify(q)}).then(r=>r.json());
 const user={id:'${owner}'};
 return {auth:{getUser:async()=>({data:{user:signed()?user:null},error:null}),getSession:async()=>({data:{session:signed()?{user,access_token:'mock'}:null},error:null}),onAuthStateChange:fn=>{callback=fn;return {data:{subscription:{unsubscribe(){}}}}},signInWithPassword:async()=>{localStorage.setItem('mockSigned','yes');return {error:null}},signOut:async()=>{localStorage.setItem('mockSigned','no');callback?.('SIGNED_OUT');return {error:null}}},
 rpc:(name,args)=>send({rpc:name,args}),from(table){
 const q={table,filters:[],op:'list'};const api={select:()=>api,order:()=>api,range:(a,b)=>{q.range=[a,b];return api},limit:()=>api,eq:(k,v)=>{q.filters.push([k,v]);return api},gte:()=>api,lte:()=>api,in:()=>api,single:()=>{q.single=true;return api},maybeSingle:()=>{q.single=true;return api},insert:v=>{q.op='insert';q.values=v;return api},upsert:v=>{q.op='upsert';q.values=v;return api},update:v=>{q.op='update';q.values=v;return api},delete:()=>{q.op='delete';return api},then:(ok,bad)=>send(q).then(ok,bad)};return api;
 }} }`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Europe/London'}),errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE',e.message)});
 await page.clock.install({time:new Date(date+'T07:00:00Z')});
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='esm.sh')return r.fulfill({contentType:'application/javascript',body:clientModule});
   if(u.hostname!=='project.test')return r.abort();
   const reply=(data,error=null)=>r.fulfill({json:{data,error}});
   if(u.pathname==='/__fixture'){
     const q=JSON.parse(r.request().postData());
     if(q.rpc){
       if(q.rpc==='hq_coming_snapshot')return reply(events);
       if(q.rpc==='hq_coming_change'){
          const {p_id,p_values}=q.args,previous=events.find(e=>e.id===p_id);
          let task=null;
          if(p_values.kind==='todo'){
            task=previous?.task_id?table.test_tasks.find(t=>t.id===previous.task_id):{id:next++,project:null,completed:false};
            if(!previous?.task_id)table.test_tasks.push(task);
            Object.assign(task,{task:p_values.title,scheduled_date:p_values.start_date});
          }
          const row={id:p_id,owner_id:owner,version:(previous?.version||0)+1,...p_values,...(task?{task_id:task.id,title:null,start_date:null}:{}),planner_category:p_values.kind==='event'?null:p_values.planner_category};
          if(previous)Object.assign(previous,row);else events.push(row);writes++;return reply({entry_id:p_id,entry:row,task});
       }
       if(q.rpc==='hq_project_workspace'&&q.args.p_project==='Garden')return reply(gardenWorkspace);
       if(q.rpc==='hq_project_snapshot'){
          const project=q.args.p_project,id=project==='Garden'?sectionId:commandId,name=project==='Garden'?'Pond':'Command station';
          return reply({revision:'fixture',sections:[{id,project,name,position:0}],milestones:[{id:'a',project,section_id:id,name:'Measure area',completed:true,position:0},{id:'b',project,section_id:id,name:'Buy materials',completed:false,position:1}]});
       }
       return reply([]);
     }
     const rows=table[q.table]||[],matches=row=>q.filters.every(([k,v])=>row[k]===v||(!Object.hasOwn(row,k)&&['owner_id','user_id'].includes(k)));
     if(q.op==='list'){const result=rows.filter(matches).slice(...(q.range?[q.range[0],q.range[1]+1]:[0]));return reply(q.single?result[0]||null:result);}
     if(q.op==='update'&&['test_tasks','hq_routines'].includes(q.table)){const row=rows.find(matches);Object.assign(row,q.values);writes++;return reply(row);}
     if(q.op==='insert'&&['test_tasks','hq_routines'].includes(q.table)){const row={id:q.table==='hq_routines'?'00000000-0000-4000-8000-000000000110':next++,completed:false,paused:false,deleted:false,...q.values};rows.push(row);writes++;return reply(row);}
     if(q.op==='upsert'&&q.table==='hq_planner_details'){const i=rows.findIndex(x=>x.item_key===q.values.item_key);if(i<0)rows.push(q.values);else rows[i]=q.values;writes++;return reply(q.values);}
     if(q.op==='upsert'&&q.table==='hq_fitness_planner_order'){const i=rows.findIndex(x=>x.day===q.values.day);if(i<0)rows.push(q.values);else rows[i]=q.values;writes++;return reply(q.values);}
     return reply([]);
   }
   const file=path.join(root,u.pathname==='/'?'/index.html':u.pathname);
   const contentType={'.js':'application/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'}[path.extname(file)];
   try{return r.fulfill({contentType,body:fs.readFileSync(file)});}catch{return r.abort();}
 });
 await page.goto('http://project.test/master-roadmap.html');
 await page.waitForFunction(()=>document.querySelector('#planner-ring span').textContent==='33%'&&document.querySelector('#command-ring span').textContent==='50%'&&document.querySelector('#health-trend').textContent.includes('81 / 100')&&document.querySelector('#finance-summary').textContent.includes('25%'));
 assert.equal(writes,0);assert.equal(await page.locator('.roadmap-card').count(),6);await page.waitForFunction(()=>{const i=document.querySelector('.roadmap-photo img');return i?.complete&&i.naturalWidth>0});
 assert.equal(await page.locator('#garden-ring span').textContent(),'50%');
 const names=()=>page.locator('#garden-summary .bar-label span').allTextContents();
 assert.deepEqual(await names(),['Measurements & planning','Clearance']);
 const gardenCard=page.locator('.roadmap-card').filter({has:page.locator('#garden-ring')});
 await page.waitForFunction(()=>!document.querySelector('#roadmap-refresh').disabled);
 const originalHeight=(await gardenCard.boundingBox()).height;
 gardenWorkspace.tasks.find(t=>t.key==='planning1').completed=true;
 await page.locator('#roadmap-refresh').click();
 await page.waitForFunction(()=>document.querySelector('#garden-ring span')?.textContent==='67%');
 assert.deepEqual(await names(),['Clearance','Trees']);
 await page.waitForFunction(()=>!document.querySelector('#roadmap-refresh').disabled);
 assert.equal((await gardenCard.boundingBox()).height,originalHeight);
 gardenWorkspace.tasks.find(t=>t.key==='clearance1').completed=true;
 await page.locator('#roadmap-refresh').click();
 await page.waitForFunction(()=>document.querySelector('#garden-ring span')?.textContent==='83%');
 assert.deepEqual(await names(),['Trees']);
 gardenWorkspace.tasks.find(t=>t.key==='trees1').completed=true;
 await page.locator('#roadmap-refresh').click();
 await page.waitForFunction(()=>document.querySelector('#garden-summary')?.textContent.includes('All subsections complete'));
 assert.equal(await page.locator('#garden-summary .bar-line').count(),0);
 for(const t of gardenWorkspace.tasks)t.completed=t.key.endsWith('0');
 await page.locator('#roadmap-refresh').click();
 await page.waitForFunction(()=>document.querySelector('#garden-ring span')?.textContent==='50%');
 assert.deepEqual(await names(),['Measurements & planning','Clearance']);
 assert.equal(writes,0);
 await page.waitForFunction(()=>!document.querySelector('#roadmap-refresh').disabled);

 assert.match(await page.locator('#command-summary').textContent(),/Buy materials/);
 assert.equal(await page.locator('.roadmap-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
 await page.setViewportSize({width:390,height:790});
 assert.ok(await page.locator('.roadmap-photo').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight),'all six cards fit a phone-sized viewport');
 await page.screenshot({path:path.join(artifacts,'hq2-roadmap.png'),fullPage:true});
 await page.locator('.planner-card').click();
 const day=page.locator('[data-date="'+date+'"]'),tasks=day.locator('.day-tasks > .week-task');
 await page.waitForFunction(()=>document.querySelector('[data-item-key="task:1"] .planner-time')&&document.querySelector('.week-event-row'));
 assert.equal(await day.locator('.week-event-row input[type=checkbox]').count(),0);
 assert.equal(await day.locator('[data-item-key="task:1"]').getAttribute('data-planner-colour'),'sage');
 assert.equal(await day.locator('[data-item-key="task:2"]').getAttribute('data-planner-colour'),'terracotta');
 await page.locator('#plannerOrder').selectOption('time');
 assert.deepEqual((await tasks.evaluateAll(els=>els.filter(e=>!e.classList.contains('done')).map(e=>e.dataset.itemKey))),['task:1','event:'+eventId+':'+date,'task:2']);
 assert.equal(await page.locator('#currentWeek').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(101, 47, 53)');
 assert.equal(await page.locator('#weekSomeday').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(101, 47, 53)');
 assert.ok(await day.locator('[data-item-key="task:1"]').evaluate(e=>e.getBoundingClientRect().height<=42),'compact single line task row');
 await page.screenshot({path:path.join(artifacts,'hq2-planner.png'),fullPage:true});
 // iPhone-style long press of the event title, drag ahead of a task; the real event remains unchanged.
 const cdp=await page.context().newCDPSession(page);
 const eventButton=day.getByRole('button',{name:'Edit event Lunch appointment'});
 const src=await eventButton.boundingBox(),dest=await day.locator('[data-item-key="task:1"]').boundingBox();
 const at={x:src.x+src.width/2,y:src.y+src.height/2},to={x:dest.x+dest.width/2,y:dest.y+4};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[at]});
 await page.clock.runFor(380);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForFunction(()=>document.querySelector('#plannerOrder').value==='manual');
 const eventKey='event:'+eventId+':'+date;
 assert.equal(await tasks.first().getAttribute('data-item-key'),eventKey);
 assert.equal(table.hq_fitness_planner_order.find(x=>x.day===date).item_keys[0],eventKey);
 assert.equal(events[0].start_time,'12:30:00');assert.equal(events[0].start_date,date);
 assert.equal(await page.locator('#comingEditor').evaluate(e=>e.open),false);
 await page.reload();await page.waitForFunction(key=>document.querySelector('.week-day .day-tasks>.week-task')?.dataset.itemKey===key,eventKey);

 // New task: schedule directly from the task form.
 await day.locator('.day-add').click();const editor=page.locator('#taskEditor');
 await editor.locator('[name=task]').fill('Check savings online');
 await editor.locator('#plannerDetailFields summary').click();
 await editor.locator('[name=start_time]').fill('13:30');await editor.locator('[name=end_time]').fill('13:45');
 await editor.locator('[name=category]').selectOption('General project');
 await editor.locator('[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#taskEditor').open);
 assert.equal(table.test_tasks.filter(t=>t.task==='Check savings online').length,1);
 const created=table.test_tasks.find(t=>t.task==='Check savings online');
 assert.equal(table.hq_planner_details.find(x=>x.item_key==='task:'+created.id).start_time,'13:30');
 assert.equal(await day.locator('[data-item-key="task:'+created.id+'"]').getAttribute('data-planner-colour'),'gold');
 // Same-list event creation and editable planning details; original calendar entry remains unchanged.
 await day.getByRole('button',{name:/Add event for/}).click();const coming=page.locator('#comingEditor');
 assert.equal(await coming.locator('[name=start_date]').inputValue(),date);await coming.locator('[name=title]').fill('Afternoon appointment');await coming.locator('[name=all_day]').uncheck();await coming.locator('[name=start_time]').fill('15:00');
 await coming.locator('[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#comingEditor').open);
 assert.equal(events.filter(e=>e.title==='Afternoon appointment').length,1);
 await day.getByRole('button',{name:'Plan details for Lunch appointment',exact:true}).click();const details=page.locator('.hq2-detail-dialog');
 await details.locator('[name=start_time]').fill('12:30');await details.locator('[name=end_time]').fill('13:15');assert.equal(await details.locator('[name=category]').count(),0);
 await details.getByRole('button',{name:'Save details'}).click();await page.waitForFunction(()=>!document.querySelector('.hq2-detail-dialog'));
 assert.equal(events.find(e=>e.id===eventId).start_time,'12:30:00');
 assert.equal(await day.locator('[data-item-key="event:'+eventId+':'+date+'"]').getAttribute('data-planner-colour'),'oxblood');
 await page.reload();await page.waitForFunction(()=>document.querySelector('[data-item-key="task:4"] .planner-time')?.textContent.includes('13:30'));
 assert.equal(await day.locator('[data-item-key="task:4"]').getAttribute('data-planner-colour'),'gold');
 await day.getByRole('checkbox',{name:'Mark Design central island complete'}).click();
 await page.waitForFunction(()=>document.querySelector('[data-item-key="task:1"]').classList.contains('done'));
 await page.goto('http://project.test/master-roadmap.html');
 await page.waitForFunction(()=>document.querySelector('#planner-ring span')?.textContent==='50%');
 // Named categories in routines and Coming Up persist into the planner.
 await page.goto('http://project.test/index.html#routines');
 await page.locator('[data-add-routine]').click();
 const routine=page.locator('#routineEditor');
 await routine.locator('[name=task]').fill('Evening skincare');
 await routine.locator('[name=start]').fill(date);
 await routine.locator('[name=category]').selectOption('Self care');
 await routine.locator('[type=submit]').click();
 await page.waitForFunction(()=>!document.querySelector('#routineEditor').open);
 assert.equal(table.hq_routines[0].planner_category,'Self care');
 assert.equal(await page.locator('.routine-row').filter({hasText:'Evening skincare'}).getAttribute('data-planner-category'),'Self care');
 await page.getByRole('button',{name:'Edit routine Evening skincare'}).click();
 await routine.locator('[name=category]').selectOption('Health & fitness');
 await routine.locator('[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#routineEditor').open);
 await page.goto('http://project.test/index.html#coming');
 await page.locator('#comingAddIdea').click();
 await coming.locator('[name=kind]').selectOption('todo');
 await coming.locator('[name=title]').fill('Buy garden supplies');
 await coming.locator('[name=category]').selectOption('Garden');
 await coming.locator('[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#comingEditor').open);
 const card=page.locator('.coming-card').filter({hasText:'Buy garden supplies'});
 assert.equal(await card.getAttribute('data-planner-category'),'Garden');
 assert.equal(await card.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(206, 210, 190)');
 await card.getByRole('button',{name:'Schedule Buy garden supplies'}).click();
 assert.equal(await coming.locator('[name=category]').inputValue(),'Garden');
 await coming.locator('[name=start_date]').fill(date);
 await coming.locator('[type=submit]').click();await page.waitForFunction(()=>!document.querySelector('#comingEditor').open);
 await page.goto('http://project.test/index.html#week');
 const gardenTask=table.test_tasks.find(t=>t.task==='Buy garden supplies');
 await page.waitForFunction(key=>document.querySelector('[data-item-key="'+key+'"]')?.dataset.plannerCategory==='Garden','task:'+gardenTask.id);
 const routineRows=page.locator('.week-task[data-planner-category="Health & fitness"]').filter({hasText:'Evening skincare'});
 assert.equal(await routineRows.count(),7);
 await page.reload();
 await page.waitForFunction(()=>document.querySelectorAll('.week-task[data-planner-category="Health & fitness"]').length>=7);
 await page.screenshot({path:path.join(artifacts,'hq24-planner.png'),fullPage:true});
 await page.goto('http://project.test/fresh-start-archive.html');
 await page.getByText('Project records (1)',{exact:true}).click();
 await page.getByText('Archived project note',{exact:false}).waitFor();
 const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'Export archive (JSON)'}).click();
 const download=await downloadEvent;assert.match(download.suggestedFilename(),/^HQ-archive-/);
 await page.evaluate(()=>localStorage.setItem('mockSigned','no'));await page.reload();
 await page.getByText('Sign in to view your private archive.',{exact:false}).waitFor();
 assert.equal(await page.locator('#archives .archive-panel').count(),0);
 await page.goto('http://project.test/master-roadmap.html');
 await page.waitForFunction(()=>document.querySelector('#roadmap-status').textContent.includes('Sign in'));
 assert.equal(await page.locator('#planner-ring span').textContent(),'—');assert.ok(!(await page.locator('#health-trend').textContent()).includes('81 / 100'));
 assert.deepEqual(errors,[]);
 console.log('PASS HQ 2.0: real six-card data paths (mock records), routing, mobile widths, inline events, optional time/duration, colour tags, event add/edit, account persistence and private signed-out state.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
