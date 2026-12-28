// Full app through a synthetic fixture: no production account, balance or transaction access.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Europe/London'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const fixture=fs.readFileSync(path.join(__dirname,'hq2-finance-fixture.mjs'));
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.hostname==='esm.sh')return r.fulfill({contentType:'application/javascript',body:fixture});
    if(u.hostname!=='project.test')return r.abort();
    const file=path.join(root,u.pathname==='/'?'/index.html':u.pathname);
    const types={'.js':'application/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
    try{return r.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});}catch{return r.abort();}
  });
  await page.goto('http://project.test/index.html#money');
  const host=page.locator('#finance2View'),grid=host.getByRole('navigation',{name:'Finance dashboard cards'});
  await grid.getByRole('link',{name:/Project funds.*158/}).waitFor();
  assert.equal(await grid.locator('a').count(),6);
  assert.match(await grid.getByRole('link',{name:/^Debt freedom/}).innerText(),/Not set/);
  assert.match(await grid.getByRole('link',{name:/^Savings/}).innerText(),/Not set/);
  for(const width of [320,390,430,768]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await page.setViewportSize({width:390,height:844});
  const dialog=page.getByRole('dialog');
  const save=async()=>{await dialog.getByRole('button',{name:'Save',exact:true}).click();await dialog.waitFor({state:'hidden'});};
  const card=name=>grid.getByRole('link',{name:new RegExp('^'+name)});
  const back=async()=>{await host.getByRole('link',{name:'Back to finances',exact:true}).click();await grid.waitFor();};
  await card('Debt freedom').click();
  const credit=host.locator('.finance2-panel').filter({has:host.getByRole('heading',{name:'Credit card',exact:true})});
  await credit.getByRole('button',{name:'Update total'}).click();
  await dialog.getByRole('textbox',{name:'Current amount owed (£)'}).fill('750');
  await dialog.getByRole('textbox',{name:'Starting amount (£)'}).fill('1000');await save();
  await credit.getByText('25% paid off',{exact:true}).waitFor();
  await credit.getByRole('button',{name:'Update total'}).click();await dialog.getByRole('textbox',{name:'Current amount owed (£)'}).fill('600');await save();
  await credit.getByText('40% paid off',{exact:true}).waitFor();
  assert.match(await credit.innerText(),/Reduced by\s*£400.00/);
  await back();await card('Project funds').click();
  await host.getByRole('button',{name:'Update total'}).click();await dialog.getByRole('textbox',{name:'Current account balance (£)'}).fill('100');await save();
  await host.getByText('Still needed for known costs',{exact:true}).waitFor();
  assert.match(await host.innerText(),/Still needed for known costs\s*£58.00/);assert.match(await host.innerText(),/1 unpriced/);
  assert.doesNotMatch(await host.innerText(),/Already bought|Archived project item/);
  assert.match(await host.innerText(),/Optional purchases: £30.00/);
  await back();await card('Savings').click();
  await host.getByRole('button',{name:'Update total'}).click();await dialog.getByRole('textbox',{name:'Current account balance (£)'}).fill('250');await dialog.getByRole('textbox',{name:'Goal amount (£)'}).fill('1000');await save();
  await host.getByText('25% reached · £750.00 to go',{exact:true}).waitFor();
  await back();await card('Wishlist').click();
  await host.getByRole('button',{name:'+ Add item'}).click();await dialog.getByRole('textbox',{name:'Name',exact:true}).fill('Example future treat');await dialog.getByRole('textbox',{name:'Estimated cost (£, optional)'}).fill('120');await save();
  await host.getByRole('button',{name:'Example future treat',exact:true}).waitFor();await back();
  await page.reload();await card('Wishlist').getByText('Example future treat',{exact:false}).waitFor();
  assert.match(await card('Debt freedom').innerText(),/40%/);
  assert.match(await card('Project funds').innerText(),/£100.00/);
  assert.match(await card('Savings').innerText(),/£250.00/);
  assert.match(await card('House').innerText(),/Not set/);
  // All cards navigate to independent URLs, and totals on the master roadmap
  // are the same new manual balances, not the legacy debt or savings tables.
  await page.getByRole('link',{name:'Roadmap',exact:true}).click();
  await page.locator('#finance-summary').getByText('40%',{exact:true}).waitFor();
  assert.match(await page.locator('#finance-summary').innerText(),/Project funds\s*£100.00/);
  assert.deepEqual(errors,[]);
  console.log('PASS fresh finance dashboard, total updates, independent pots, project purchases, wishlist and master roadmap.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
