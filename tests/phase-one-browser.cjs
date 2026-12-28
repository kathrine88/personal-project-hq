const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH, args:['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport:{ width:390,height:844 }, isMobile:true, hasTouch:true, timezoneId:'Europe/London' });
    const errors=[];
    page.on('pageerror', error=>errors.push(error.message));
    await page.clock.install({ time:new Date('2026-12-06T23:59:55Z') });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'esm.sh') return route.fulfill({
        contentType:'application/javascript',
        body:`export function createClient(){return {
          auth:{getSession:async()=>({data:{session:{access_token:'mock'}}}),getUser:async()=>({data:{user:{id:'mock'}}})},
          from:()=>({select:async()=>({data:[],error:{message:'Finance mock unavailable'}})})
        }}`
      });
      if (url.pathname.endsWith('/google-health-auth/probe')) return route.fulfill({
        headers:{'access-control-allow-origin':'*'},
        json:{connected:true,synced_at:'2026-12-06T12:00:00Z',daily:{
          steps:{status:200,complete:true,days:[{date:'2026-12-06',steps:1234}]}
        }}
      });
      if (url.hostname !== 'project.test') return route.abort();
      if (url.pathname === '/move-test') return route.fulfill({
        contentType:'text/html',
        body:`<meta name="viewport" content="width=device-width, initial-scale=1">
          <h1 id="weekHeading" tabindex="-1">This Week</h1>
          <div style="height:1500px"></div><button id="move">Move task</button><div style="height:1500px"></div>
          <dialog><form><span data-task-name></span><input type="date" name="day">
            <select name="before"></select><button type="button" data-cancel>Cancel</button>
            <button type="submit">Save</button><p role="alert"></p></form></dialog>
          <script type="module">
            import {createMoveEditor} from './js/move-editor.js';
            const task={id:1,task:'A task',scheduled_date:'2026-12-06'};
            const mover=createMoveEditor({editor:document.querySelector('dialog'),getTasks:()=>[],
              move:async()=>document.querySelector('#move').remove()});
            document.querySelector('#move').onclick=()=>mover.open(task);
          </script>`
      });
      const file=path.join(__dirname,'..',url.pathname);
      const contentType={'.js':'application/javascript','.html':'text/html','.json':'application/json','.css':'text/css'}[path.extname(file)];
      try { return route.fulfill({ contentType, body:fs.readFileSync(file) }); }
      catch { return route.abort(); }
    });
    await page.goto('http://project.test/roadmap-archive.html');
    await page.waitForFunction(()=>document.querySelector('#weekLabel').textContent==='30 Nov – 6 Dec 2026');
    await page.waitForFunction(()=>document.querySelector('#fitbitStats').textContent.includes('1,234'));
    assert.match(await page.locator('#fitbitStatus').textContent(),/Last synced/);
    await page.clock.fastForward(20000);
    await page.waitForFunction(()=>document.querySelector('#weekLabel').textContent==='7 Dec – 13 Dec 2026');
    assert.equal(await page.locator('#week').inputValue(),'2026-12-07');
    await page.goto('http://project.test/move-test');
    await page.locator('#move').click();
    const top=await page.evaluate(()=>scrollY);
    assert.ok(top>700);
    await page.locator('dialog button[type=submit]').click();
    await page.waitForFunction(()=>!document.querySelector('dialog').open);
    assert.equal(await page.evaluate(()=>scrollY),top);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile viewport: live week rollover, Fitbit rendering despite finance error, and scroll after task move.');
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
