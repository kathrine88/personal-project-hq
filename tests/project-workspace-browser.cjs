const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..');
const engine = process.env.WEBKIT ? webkit : chromium;

(async()=>{
  const browser=await engine.launch(process.env.WEBKIT ? {} : {
    executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']
  });
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const {pathname,hostname}=new URL(route.request().url());
      if (hostname==='esm.sh') return route.fulfill({contentType:'application/javascript',body:`
        export function createClient(){
          const respond=data=>Promise.resolve({data,error:null});
          const user={id:'fixture-user'};
          const chain=result=>new Proxy({}, {get(_,key){return key==='then'
            ? (ok,err)=>respond(result).then(ok,err) : ()=>chain(result)}});
          return {
            auth:{getSession:()=>respond({session:{user}}),getUser:()=>respond({user}),onAuthStateChange:()=>{}},
            rpc:(name)=>respond(name==='hq_project_workspace'?{
              phases:[],tasks:[],shopping:[],records:[],archived:false
            }:name==='hq_project_snapshot'?{sections:[],milestones:[],revision:'fixture'}:[]),
            from:name=>chain(name==='hq_project_settings'?[{project:'Book Nook'}]:[]),
            functions:{invoke:()=>respond({})}
          };
        }
      `});
      if(hostname!=='project.test') return route.abort();
      if (pathname==='/') return route.fulfill({contentType:'text/html',body:`
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <link rel="stylesheet" href="/js/project-workspace.css">
        <div id="projectWorkspaceOverall"></div><main id="projectWorkspace"></main>
        <script type="module">
        import {createProjectWorkspace} from '/js/project-workspace-view.js';
        const data={archived:false,phases:[
          {id:'first',name:'Prep',archived:false},{id:'second',name:'Build',archived:false}
        ],tasks:[
          {key:'task:1',title:'Measure depth',phase_id:'first',minutes:15},
          {key:'task:2',title:'Fit liner',phase_id:'second',dependencies:['task:1']},
          {key:'task:3',title:'Plant ferns',phase_id:'second',state:'deferred'}
        ],shopping:[{id:'purchase1',item:'Pond liner',project_phase_id:'second',status:'planned',estimated_pence:null}],records:[
          {id:'note1',kind:'notes',title:'Pond notes',phase_id:'first',status:'pending',details:{review:false,content:'Useful reference'}},
          {id:'note2',kind:'notes',title:'Check supplier advice',phase_id:'first',status:'pending',details:{review:true,content:'Review guidance'}}
        ]};
        let counter=1;
        const repo={
          load:async()=>structuredClone(data),
          phase:async(_project,row,action,value)=>{
            const entry=data.phases.find(p=>p.id===row.id);
            if(action==='archive') entry.archived=value;
            else if(action==='order') {const n=data.phases.indexOf(entry);data.phases.splice(n,1);data.phases.splice(n+value,0,entry);}
            else if(entry) entry.name=value;
            else data.phases.push({id:row.id,name:value,archived:false});
          },
          archive:async(_project,archived)=>{data.archived=archived;},
          task:async(_project,key,values)=>{
            const realKey=key||'new'+counter++;
            let item=data.tasks.find(t=>t.key===key);
            if(!item){item={key:realKey};data.tasks.push(item);}
            Object.assign(item,values);return realKey;
          },
          shopping:async(_project,row,values)=>Object.assign(data.shopping.find(p=>p.id===row.id),values),
          record:async(_project,kind,row,values)=>{
            const item=data.records.find(r=>r.id===row.id);
            if(item)Object.assign(item,values);else data.records.push({...row,kind,...values});
          }
        };
        createProjectWorkspace({
          host:document.getElementById('projectWorkspace'),overall:document.getElementById('projectWorkspaceOverall'),
          isSignedIn:()=>true,repository:repo,onSaved:()=>{},onArchive:()=>{},onAvailable:()=>{}
        }).open('Garden');
        </script>`});
      const file=path.join(root,pathname);
      try {
        const types={'.css':'text/css','.html':'text/html','.js':'application/javascript','.jpg':'image/jpeg','.png':'image/png'};
        return route.fulfill({contentType:types[path.extname(file)],body:fs.readFileSync(file)});
      } catch { return route.abort(); }
    });
    await page.goto('http://project.test/');
    const nav=page.getByRole('navigation',{name:'Project tabs'});
    const tab=name=>nav.getByRole('button',{name:new RegExp('^'+name)});
    const panel=page.locator('.workspace-panel');
    const summary=name=>panel.locator('summary').filter({hasText:new RegExp('^'+name)});
    const dialog=page.getByRole('dialog');
    const save=async()=>{await dialog.getByRole('button',{name:'Save',exact:true}).click();await dialog.waitFor({state:'hidden'});};
    assert.match(await tab('Tasks').textContent(),/0% · 0 done · 2 outstanding/);
    assert.match(await tab('Notes').textContent(),/1 outstanding/);
    assert.equal(await nav.getByRole('link',{name:'Source Library'}).getAttribute('href'),'#library/Garden');

    await page.getByRole('button',{name:'What’s outstanding?'}).tap();
    assert.match(await panel.textContent(),/Waiting for Measure depth/);
    await panel.getByRole('button',{name:'Measure depth',exact:true}).tap();
    assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Measure depth');
    await panel.getByRole('button',{name:'Measure depth',exact:true}).tap();
    await dialog.getByLabel('Status').selectOption('completed');
    await dialog.getByLabel('Weekly Planner date').fill('2026-12-11');
    await save();
    await page.waitForFunction(()=>document.querySelector('#projectWorkspaceOverall progress').value===50);
    await panel.getByLabel('Show').selectOption('actionable');
    await summary('Build').tap();
    assert.match(await panel.textContent(),/Ready to do/);
    assert.equal(await panel.getByRole('button',{name:'Fit liner',exact:true}).count(),1);
    assert.equal(await panel.getByRole('button',{name:'Plant ferns',exact:true}).count(),0);
    await panel.getByLabel('Show').selectOption('deferred');
    assert.equal(await panel.getByRole('button',{name:'Plant ferns',exact:true}).count(),1);

    await tab('Shopping').tap();
    assert.match(await panel.textContent(),/1 unpriced/);
    await summary('Build').tap();
    await panel.getByRole('button',{name:'Pond liner',exact:true}).tap();
    await dialog.getByLabel('Status').selectOption('owned');
    await save();
    await page.waitForFunction(()=>document.querySelector('.workspace-tabs button[data-hub=buy] progress').value===100);
    assert.match(await panel.textContent(),/0 outstanding · £0.00 priced estimate · 0 unpriced/);
    await tab('Measurements').tap();
    await panel.getByRole('button',{name:'+ Add measurement',exact:true}).tap();
    await dialog.getByLabel('Name').fill('Liner dimensions');
    await dialog.getByLabel('Required dimensions').fill('Length and width');
    await dialog.getByLabel('Recorded values').fill('4 by 4');
    await dialog.getByLabel('Units',{exact:true}).fill('m');
    await dialog.getByLabel('Status').selectOption('complete');
    await save();
    assert.match(await tab('Measurements').textContent(),/Complete · 100%/);

    await tab('Inventory').tap();
    await panel.getByRole('button',{name:'+ Add inventory item',exact:true}).tap();
    await dialog.getByLabel('Name').fill('Spare liner');
    await dialog.getByLabel('Quantity').fill('1 roll');
    await dialog.getByLabel('Related shopping requirement').selectOption('purchase1');
    await dialog.getByLabel('Status').selectOption('complete');
    await save();
    assert.match(await tab('Inventory').textContent(),/Complete · 100%/);

    await tab('Decisions').tap();
    await panel.getByRole('button',{name:'+ Add decision',exact:true}).tap();
    await dialog.getByLabel('Name').fill('Edge finish');
    await dialog.getByLabel('Options',{exact:true}).fill('Stone or timber');
    await dialog.getByLabel('Final decision').fill('Timber');
    await dialog.getByLabel('Status').selectOption('complete');
    await save();
    assert.match(await tab('Decisions').textContent(),/Complete · 100%/);

    await tab('Notes').tap();
    await panel.getByRole('button',{name:'+ Add note',exact:true}).tap();
    await dialog.getByLabel('Name').fill('Another reference');
    await dialog.getByLabel('Note',{exact:true}).fill('Saved information');
    await save();
    assert.match(await tab('Notes').textContent(),/0 done · 1 outstanding/);

    await tab('Tasks').tap();
    await panel.getByRole('button',{name:'+ Add phase',exact:true}).tap();
    await dialog.getByLabel('Phase name').fill('Finish');
    await save();
    const finish=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Finish/})});
    await summary('Finish').tap();
    await finish.getByRole('button',{name:'Move up Finish'}).tap();
    await page.waitForFunction(()=>document.querySelectorAll('.workspace-phase summary')[1]?.textContent.startsWith('Finish'));
    await finish.getByRole('button',{name:'Rename',exact:true}).tap();
    await dialog.getByLabel('Phase name').fill('Final checks');
    await save();
    await summary('Final checks').waitFor();

    const build=panel.locator('details').filter({has:page.locator('summary').filter({hasText:/^Build/})});
    if (!(await build.evaluate(detail=>detail.open))) await summary('Build').tap();
    await build.getByRole('button',{name:'Archive phase',exact:true}).tap();
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.workspace-phase summary')).some(n=>n.textContent.startsWith('Build')));
    await panel.getByLabel('Show').selectOption('archived');
    if (!(await build.evaluate(detail=>detail.open))) await summary('Build').tap();
    await build.getByRole('button',{name:'Restore phase',exact:true}).tap();
    await build.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Archive project',exact:true}).tap();
    await page.getByRole('button',{name:'Restore project',exact:true}).waitFor();
    await page.getByRole('button',{name:'Restore project',exact:true}).tap();
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.goto('http://project.test/index.html#projects');
    await page.locator('#archivedProjects').waitFor();
    assert.equal(await page.locator('#projectGrid [data-project="Book Nook"]').count(),0);
    assert.equal(await page.locator('#archivedProjectGrid [data-project="Book Nook"]').count(),1);
    await page.locator('#projectGrid [data-project=Garden]').tap();
    await page.getByRole('navigation',{name:'Project dashboard cards'}).waitFor();
    assert.equal(await page.locator('#projectPhoto').getAttribute('src'),'./images/garden.jpg');
    assert.equal(await page.locator('#projectHub').isVisible(),false);
    await page.getByRole('navigation',{name:'Project dashboard cards'}).getByRole('link',{name:/Source library/}).tap();
    await page.locator('#sourceView').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS Projects mobile: progress, filters, blockers, editor, planning date, owned status, measurements, archiving and restoration.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
