// Synthetic browser QA. Every network request is intercepted.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,timezoneId:'Europe/London'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.clock.install({time:new Date('2026-12-28T07:00:00Z')});
 const fixture=fs.readFileSync(path.join(__dirname,'hq2-health-fixture.mjs'));
 await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.hostname==='esm.sh')return r.fulfill({contentType:'application/javascript',body:fixture});
    if(u.hostname!=='project.test')return r.abort();
    const file=path.join(root,u.pathname==='/'?'/index.html':u.pathname);
    const types={'.js':'application/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
    try{return r.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});}catch{return r.abort();}
 });
 await page.goto('https://project.test/index.html#wellbeing');
 const h=page.locator('#health2View'),grid=h.locator('.health2-grid'),card=name=>grid.getByRole('link',{name:new RegExp('^'+name)}),d=page.getByRole('dialog');
 await card('Sleep & recovery').getByText('81 / 100',{exact:true}).waitFor();
 assert.equal(await grid.getByRole('link').count(),6);
 for(const width of [320,390,430,768]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.setViewportSize({width:390,height:844});
 const back=async()=>{await h.getByRole('link',{name:'Health & wellbeing',exact:true}).click();await card('Sleep & recovery').getByText('85 / 100',{exact:true}).waitFor();};
 const save=async()=>{await d.getByRole('button',{name:'Save',exact:true}).click();await d.waitFor({state:'hidden'});};
 await card('Sleep & recovery').click();await h.getByRole('button',{name:'Record daily reading'}).click();
 await d.getByRole('spinbutton',{name:'Readiness score (0–100)'}).fill('85');await save();
 await h.getByRole('heading',{name:'Daily readings'}).waitFor();
 await back();await card('Physical health').click();
 await h.getByRole('button',{name:'Add lab result'}).click();
 await d.getByRole('textbox',{name:'Biomarker'}).fill('Example marker');
 await d.getByRole('textbox',{name:'Result exactly as reported'}).fill('<0.5');
 await d.getByRole('textbox',{name:'Unit (if provided)'}).fill('mg/L');await save();
 await h.getByText('<0.5 mg/L',{exact:true}).waitFor();
 await h.getByRole('button',{name:'Paste results'}).click();
 await d.getByRole('textbox',{name:'Tab-separated rows'}).fill('Example B\tNegative\nExample C\t12\tunits\t10–20\tAs reported');await save();
 await h.getByText('Example C',{exact:true}).waitFor();
 await back();assert.match(await card('Physical health').innerText(),/3\s+Lab results saved/);
 await card('Just things for me').click();await h.getByRole('button',{name:'+ Add something'}).click();
 await d.getByRole('textbox',{name:'Something I want to do'}).fill('Make time for my hair care');await save();
 await h.getByRole('checkbox',{name:'Complete: Make time for my hair care'}).click();
 await h.getByRole('checkbox',{name:'Reopen: Make time for my hair care'}).waitFor();
 assert.match(await h.innerText(),/1 of 1 complete/);
 await h.getByText('Previous self-care entries',{exact:true}).click();await h.getByText('♡ Previously logged moment',{exact:true}).waitFor();
 await back();await page.reload();await card('Sleep & recovery').getByText('85 / 100',{exact:true}).waitFor();
 assert.match(await card('Just things for me').innerText(),/1 of 1/);
 await card('Just things for me').click();
 await page.evaluate(()=>localStorage.setItem('qa-personal-fail','yes'));
 await h.getByRole('checkbox',{name:'Reopen: Make time for my hair care'}).click();
 await h.getByText(/Refresh to check the saved state/).waitFor();
 assert.equal(await h.getByRole('checkbox',{name:'Reopen: Make time for my hair care'}).isChecked(),true);
 await page.evaluate(()=>localStorage.removeItem('qa-personal-fail'));
 await h.getByRole('checkbox',{name:'Reopen: Make time for my hair care'}).click();
 await h.getByRole('checkbox',{name:'Complete: Make time for my hair care'}).waitFor();
 await page.screenshot({path:'/tmp/hq-personal-goals.png',fullPage:true});
 await h.getByRole('button',{name:'Make time for my hair care',exact:true}).click();await d.getByRole('textbox',{name:'Something I want to do'}).fill('My personal goal');await save();await h.getByRole('checkbox',{name:'Complete: My personal goal'}).waitFor();
 await back();
 await card('Mental wellbeing').click();await h.getByText('Synthetic QA check-in',{exact:true}).waitFor();
 await back();await card('Goals & milestones').click();await h.getByText('More time for myself',{exact:true}).waitFor();
 await back();await page.getByRole('link',{name:'Roadmap',exact:true}).click();await page.locator('#health-trend').getByText('85 / 100',{exact:true}).waitFor();
 await page.getByRole('link',{name:'My weekly routine'}).click();await page.getByRole('heading',{name:'My weekly routine'}).waitFor();
 await page.getByRole('button',{name:'Add activity for Monday'}).click();
 const routine=page.locator('#routine-editor');assert.equal(await routine.locator('#routine-remove').isVisible(),false);await routine.getByLabel('Category').selectOption('movement');await routine.getByLabel('Activity').fill('Gentle movement');await routine.getByRole('button',{name:'Save'}).click();await routine.waitFor({state:'hidden'});
 await page.getByRole('button',{name:'Gentle movement',exact:true}).waitFor();
 await page.getByRole('button',{name:'Add activity for Sunday'}).click();await routine.getByLabel('Time of day').selectOption('afternoon');await routine.getByLabel('Category').selectOption('selfcare');await routine.getByLabel('Activity').fill('Hair care routine');await routine.getByRole('button',{name:'Save'}).click();await routine.waitFor({state:'hidden'});
 await page.reload();await page.getByRole('button',{name:'Hair care routine',exact:true}).waitFor();assert.equal(await page.locator('.routine-day').count(),7);
 for(const width of [320,390,430,768]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Gentle movement',exact:true}).click();await routine.getByLabel('Activity').fill('Morning movement');await routine.getByRole('button',{name:'Save'}).click();await routine.waitFor({state:'hidden'});await page.getByRole('button',{name:'Morning movement',exact:true}).waitFor();
 await page.screenshot({path:'/tmp/hq-weekly-routine.png',fullPage:true});
 assert.equal(await page.locator('.routine-item svg').count(),2);
 const entry=page.getByRole('button',{name:'Morning movement',exact:true});
 const height=(await entry.boundingBox()).height;assert.ok(height>=44&&height<65);console.log('Compact entry height',height);
 await entry.click();const remove=routine.getByRole('button',{name:'Remove',exact:true});
 page.once('dialog',d=>d.dismiss());await remove.click();assert.ok(await routine.isVisible());
 await page.evaluate(()=>localStorage.setItem('qa-personal-fail','yes'));page.once('dialog',d=>d.accept());await remove.click();
 await routine.getByRole('alert').getByText(/Could not load or save/).or(routine.locator('#routine-editor-error:not(:empty)')).first().waitFor();
 await page.evaluate(()=>localStorage.removeItem('qa-personal-fail'));page.once('dialog',d=>d.accept());await remove.click();await routine.waitFor({state:'hidden'});await page.getByRole('button',{name:'Morning movement',exact:true}).waitFor({state:'hidden'});
 await page.getByRole('link',{name:'‹ Your roadmap'}).click();await page.locator('#health-trend').getByText('85 / 100',{exact:true}).waitFor();
 await page.evaluate(()=>localStorage.setItem('qa-hq2-signed','no'));await page.reload();await page.waitForFunction(()=>document.querySelector('#roadmap-status').textContent.includes('Sign in'));
 assert.doesNotMatch(await page.locator('#health-trend').innerText(),/85 \/ 100/);
 await page.goto('https://project.test/index.html#wellbeing');await h.getByText('Sign in to see your saved health records.').waitFor();
 assert.equal(await grid.count(),0);await page.goto('https://project.test/weekly-routine.html');await page.getByText(/Sign in through Planner to view your routine/).waitFor();assert.equal(await page.locator('.routine-day').count(),0);assert.deepEqual(errors,[]);
 console.log('PASS health dashboard, narrow layout, daily readings, lab batches, self-care, old goals and check-ins, persistence, roadmap and signed-out privacy');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
