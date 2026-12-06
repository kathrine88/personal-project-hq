const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',r=>{
      const {pathname}=new URL(r.request().url());
      if(pathname==='/')return r.fulfill({contentType:'text/html',body:`
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <link rel="stylesheet" href="/js/finance.css">
        <main></main>
        <script type="module">
          import {createFinanceView} from '/js/finance-view.js';
          const rows={hq_savings_pots:[{id:'starter',name:'Emergency fund',archived:false}]};
          const db={from(table){let write,match,row;
            const data=rows[table] ||= [];
            const api={
              select:()=>api,order:()=>api,range:()=>api,
              upsert:x=>{write='upsert';row=x;return api;},
              update:x=>{write='update';row=x;return api;},
              eq:(_,id)=>{match=id;return api;},
              then:(done)=>{if(write==='upsert'){
                const found=data.find(x=>row.id?row.id===x.id:row.month===x.month&&row.project===x.project);
                if(found)Object.assign(found,row);else data.push(row);
              } else if(write==='update')Object.assign(data.find(x=>x.id===match),row);
              return Promise.resolve({data:structuredClone(data),error:null}).then(done);}
            };return api;
          }};
          createFinanceView(document.querySelector('main'),db,()=>{}).show({
            daily:[],movements:[],
            purchases:[{id:'x',project:'Garden',item:'Unpriced liner',status:'planned',estimated_pence:null,priority:'high'}]
          });
        </script>`});
      const file=path.join(__dirname,'..',pathname);
      try{return r.fulfill({contentType:pathname.endsWith('.css')?'text/css':'application/javascript',body:fs.readFileSync(file)});}
      catch{return r.abort();}
    });
    await page.goto('http://project.test/');
    const dialog=page.getByRole('dialog');
    const save=async()=>{await dialog.getByRole('button',{name:'Save',exact:true}).tap();await dialog.waitFor({state:'hidden'});};
    await page.getByRole('button',{name:'Edit allocations'}).tap();
    await dialog.getByLabel('Expected additional income').fill('100');
    await dialog.getByLabel('Savings (£)',{exact:true}).fill('15');
    await dialog.getByLabel('Carry unused allocations').check();
    await save();
    await page.getByText('Expected additional income £100.00').waitFor();
    await page.getByRole('button',{name:'Edit goal'}).tap();
    await dialog.getByLabel('Savings goal').fill('200');
    await save();
    await page.getByText('£0.00 of £200.00').waitFor();
    await page.getByRole('button',{name:'Record transfer'}).tap();
    await dialog.getByLabel('Amount (£)').fill('25');
    await save();
    await page.getByText('£25.00 of £200.00').waitFor();
    await page.getByRole('button',{name:'Archive pot'}).tap();
    await page.getByRole('heading',{name:'Emergency fund',exact:true}).waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Show archived pots'}).tap();
    await page.getByRole('button',{name:'Restore pot'}).tap();
    await page.getByRole('heading',{name:'Emergency fund',exact:true}).waitFor();
    await page.getByRole('button',{name:'Edit allowance'}).first().tap();
    await dialog.getByLabel('Monthly allowance').fill('50');
    await save();
    await page.getByText('£0.00 spent · £50.00 remaining').waitFor();
    assert.match(await page.getByRole('link',{name:'Unpriced liner'}).locator('..').textContent(),/Unpriced/);
    for(const width of [320,390,430]){
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS mobile financial overview, allocation editing, savings archive and restore, and project budgets.');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
