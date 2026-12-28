const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,timezoneId:'America/Los_Angeles'});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.clock.install({time:new Date('2026-12-06T23:59:50Z')});
    const rows={
      test_tasks:[
        {id:1,task:'Buy old seeds',project:'Garden',scheduled_date:'2026-12-06',completed:true,roadmap_source_id:'old'},
        {id:2,task:'Buy pond liner',project:'Garden',scheduled_date:'2026-12-08',completed:false,roadmap_source_id:'liner'},
        {id:3,task:'Genuine completion',scheduled_date:'2026-12-07',completed:true},
        {id:4,task:'New year plan',scheduled_date:'2027-01-03',completed:false}
      ],
      hq_roadmap_tasks:[
        {source_id:'old',completed:true,roadmap_month:'December',scheduled_date:'2026-12-06'},
        {source_id:'liner',completed:true,roadmap_month:'December',scheduled_date:'2026-12-08'}
      ],
      hq_roadmap_fund_entries:[{month:'December',kind:'deposit',amount_pence:12300}],
      hq_money_purchases:[]
    };
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='esm.sh')return route.fulfill({contentType:'application/javascript',body:`
        export function createClient(){
          const auth=async()=>({data:{session:{access_token:'mock'},user:{id:'owner'}}});
          return {auth:{getSession:auth,getUser:auth},from(table){
            const request={table,where:{}};let single=false;
            const api={
              select:()=>api,order:()=>api,range:()=>api,
              eq:(key,value)=>{request.where[key]=value;return api;},
              update:values=>{request.values=values;return api;},
              maybeSingle:()=>{single=true;return api;},single:()=>{single=true;return api;},
              then:(done,error)=>fetch('/fixture',{method:'POST',body:JSON.stringify({...request,single})}).then(r=>r.json()).then(done,error)
            };return api;
          }};
        }`});
      if(url.pathname==='/fixture'){
        const q=JSON.parse(route.request().postData());
        const list=rows[q.table]||[];
        if(q.values){
          assert.equal(q.table,'test_tasks');
          Object.assign(list.find(row=>row.id===q.where.id),q.values);
          return route.fulfill({json:{data:list.find(row=>row.id===q.where.id),error:null}});
        }
        return route.fulfill({json:{data:q.single?list[0]||null:list,error:null}});
      }
      if(url.hostname!=='project.test')return route.abort();
      const file=path.join(__dirname,'..',url.pathname);
      const types={'.js':'application/javascript','.json':'application/json','.html':'text/html','.css':'text/css'};
      try{return route.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});}catch{return route.abort();}
    });
    const counts=async(done,label)=>page.waitForFunction(({done,label})=>
      document.querySelector('#weekDone').textContent===done && document.querySelector('#weekLabel').textContent===label,{done,label});
    const prev='30 Nov – 6 Dec 2026', now='7 Dec – 13 Dec 2026';
    await page.goto('http://project.test/roadmap-archive.html');
    await counts('1 / 1',prev);
    await page.clock.fastForward(20000);
    await counts('1 / 2',now);
    assert.equal(await page.locator('#weekPct').textContent(),'50% completed');
    assert.equal(await page.locator('#weekPurchase').textContent(),'0 / 1');
    assert.equal(await page.locator('#count').textContent(),'2 tasks · 1 completed');
    assert.match(await page.locator('#daily').textContent(),/Mon1\/1Tue0\/1/);
    await page.locator('#week').selectOption('2026-11-30');
    await counts('1 / 1',prev);
    await page.locator('#week').selectOption('2026-12-07');
    await counts('1 / 2',now);
    const liner=page.getByRole('checkbox',{name:/Buy pond liner/});
    await liner.check();
    await counts('2 / 2',now);
    assert.equal(await page.locator('#weekPurchase').textContent(),'1 / 1');
    await liner.uncheck();
    await counts('1 / 2',now);
    assert.equal(rows.hq_money_purchases.length,0);
    rows.test_tasks[1].scheduled_date='2026-12-06';
    await page.clock.fastForward(20000);
    await counts('1 / 1',now);
    await page.locator('#week').selectOption('2026-11-30');
    await counts('1 / 2',prev);
    assert.equal(await page.locator('#weekCost').textContent(),'£123');
    await page.locator('#week').selectOption('2026-12-14');
    assert.match(await page.locator('#tasks').textContent(),/No tasks scheduled/);
    await page.locator('#month').selectOption('2027-01');
    await counts('0 / 1','28 Dec 2026 – 3 Jan 2027');
    assert.match(await page.locator('#daily').textContent(),/Sun0\/1/);
    await page.reload();
    await counts('1 / 1',now);
    // Represent writes from another Planner tab and wait for the Roadmap poll.
    rows.test_tasks.find(row=>row.id===3).completed=false;
    rows.test_tasks.push({id:5,task:'New Planner task',scheduled_date:'2026-12-10',completed:false});
    await page.clock.fastForward(20000);
    await counts('0 / 2',now);
    assert.match(await page.locator('#tasks').textContent(),/New Planner task/);
    rows.test_tasks.find(row=>row.id===3).completed=true;
    rows.test_tasks=rows.test_tasks.filter(row=>row.id!==5);
    await page.clock.fastForward(20000);
    await counts('1 / 1',now);
    assert.equal(rows.test_tasks[0].completed,true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log('PASS weekly Roadmap rollover, synced edits, rescheduling, refresh, month boundaries, money independence and mobile layout.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
