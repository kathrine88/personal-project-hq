// Real app, completely intercepted synthetic data; never connects to live Supabase.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Europe/London'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const fixture=fs.readFileSync(path.join(__dirname,'hq2-project-fixture.mjs'));
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.hostname==='esm.sh')return r.fulfill({contentType:'application/javascript',body:fixture});
    if(u.hostname!=='project.test')return r.abort();
    const file=path.join(root,u.pathname==='/'?'/index.html':u.pathname);
    const types={'.js':'application/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
    try{return r.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});}catch{return r.abort();}
  });
  await page.goto('http://project.test/index.html#project/Garden');
  await page.locator('#projectView').waitFor();
  assert.ok(await page.locator('#projectView').evaluate(e=>e.classList.contains('workspace-hq2')));
  assert.equal(await page.locator('#projectView .project-feature').isVisible(),false,'modern routes never flash the old project hero');
  const host=page.locator('#projectWorkspace'),grid=host.getByRole('navigation',{name:'Project dashboard cards'});
  await grid.waitFor();
  assert.equal(await grid.locator('a').count(),8);
  assert.match(await grid.getByRole('link',{name:/^To purchase/}).innerText(),/£136.00/);
  for(const width of [320,390,430,768]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await page.setViewportSize({width:390,height:844});
  await grid.getByRole('link',{name:/^Landscaping/}).click();
  await page.waitForURL('**#project/Garden/card/all/landscaping');
  await host.getByRole('button',{name:'Lay stepping stones',exact:true}).waitFor();
  assert.equal(await host.getByRole('button',{name:'Wash slabs',exact:true}).count(),0);assert.equal(await grid.count(),0);
  await host.getByRole('link',{name:'Back to Garden'}).click();await grid.waitFor();
  await host.getByRole('button',{name:'Customise cards'}).click();
  const dialog=page.getByRole('dialog');
  const first=dialog.getByRole('group',{name:'Card 1',exact:true});
  await first.getByRole('textbox',{name:'Card title'}).fill('Shopping priorities');
  await first.getByRole('combobox',{name:'Statistic'}).selectOption('next');
  await dialog.getByRole('button',{name:'Move down To purchase'}).click();
  await dialog.getByRole('button',{name:'Save',exact:true}).click();await dialog.waitFor({state:'hidden'});
  await grid.getByRole('link',{name:/Shopping priorities/}).waitFor();
  assert.match(await grid.locator('a').first().innerText(),/Landscaping/);
  await page.reload();await grid.getByRole('link',{name:/Shopping priorities/}).waitFor();
  assert.match(await grid.getByRole('link',{name:/Shopping priorities/}).innerText(),/Cercis tree/);
  await host.getByRole('link',{name:'All projects',exact:true}).click();
  await page.getByRole('link',{name:'Bedroom Open project'}).waitFor();
  const active=page.locator('#projectGrid');
  assert.equal(await active.locator('.project').first().getAttribute('data-project'),'Garden');
  assert.deepEqual(await active.locator('.project').evaluateAll(cards=>cards.slice(-3).map(c=>c.querySelector('.project-title').textContent)),['Living room','Workshop','Bedroom']);
  assert.equal(await active.locator('[data-project="Christmas Planning"],[data-project="Home Projects"],[data-project="Health & Fitness"]').count(),0);
  await page.waitForFunction(()=>[...document.querySelectorAll('#projectGrid .project')].every(c=>c.querySelector('img')?.complete&&c.querySelector('img').naturalWidth>0));
  await page.screenshot({path:path.join(process.env.TEST_ARTIFACTS||require('node:os').tmpdir(),'hq2-projects.png'),fullPage:true});
  await page.getByRole('link',{name:'Command station Open project'}).click();
  await grid.waitFor();assert.equal(await grid.locator('a').count(),5);
  assert.match(await grid.getByRole('link',{name:/^To purchase/}).innerText(),/£22.00/);
  await host.getByRole('link',{name:'All projects',exact:true}).click();
  await page.getByRole('button',{name:'+ New project'}).click();
  await dialog.getByRole('textbox',{name:'Project name'}).fill('QA project');
  await dialog.getByRole('button',{name:'Create project'}).click();
  await host.getByRole('heading',{name:'QA project',exact:true}).waitFor();
  assert.match(await grid.getByRole('link',{name:/^To purchase/}).innerText(),/£0.00/);
  await grid.getByRole('link',{name:/^To do/}).click();
  await host.getByRole('button',{name:'+ Add task'}).click();
  await dialog.getByRole('textbox',{name:'Name',exact:true}).fill('QA task');
  await dialog.getByRole('textbox',{name:'Weekly Planner date (optional)'}).fill('2026-12-30');
  await dialog.getByRole('button',{name:'Save',exact:true}).click();await dialog.waitFor({state:'hidden'});
  await host.getByRole('button',{name:'QA task',exact:true}).waitFor();
  assert.match(await host.innerText(),/Planner 2026-12-30/);assert.doesNotMatch(await host.innerText(),/Choose cabinetry/);
  await host.getByRole('link',{name:'Back to QA project'}).click();await grid.waitFor();
  assert.match(await grid.getByRole('link',{name:/^To do/}).innerText(),/0 of 1 complete/);
  assert.deepEqual(errors,[]);
  console.log('PASS HQ project dashboard: independent pages, scoped stats, persisted card customisation, Command station, new project and scheduled task.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
