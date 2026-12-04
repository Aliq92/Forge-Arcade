const assert = require('node:assert/strict');
const { mkdir, writeFile } = require('node:fs/promises');
const { chromium } = require('playwright');
const path = require('node:path');

const host = process.env.ARCADE_TEST_URL || 'http://127.0.0.1:3000';
const route = host + '/games/frostline/';
const artifacts = process.env.ARCADE_ARTIFACTS || path.join(require('node:os').tmpdir(),'frostline-browser');
const launchOptions = { headless:true };
if (process.env.CHROMIUM_PATH) launchOptions.executablePath=process.env.CHROMIUM_PATH;
const viewports=[[320,568],[360,640],[393,852],[412,915],[667,375],[768,1024],[1920,1080]];
const key=mode=>'forge-arcade:frostline:v1:'+mode;
const control=(p,action,value)=>p.locator('[data-action="'+action+'"]'+(value===undefined?'':'[data-value="'+value+'"]')).first();
const stored=(p,name)=>p.evaluate(key=>JSON.parse(localStorage.getItem(key))?.data,key(name));
const screen=(p,name)=>p.screenshot({path:path.join(artifacts,name+'.png'),animations:'disabled'});
const title=(p,label)=>p.locator('#panel-content h2').filter({hasText:label}).waitFor();
const boot=p=>p.locator('#resources .resource').nth(6).waitFor();
async function mapPoint(p,x=0,y=0) {
  const box=await p.locator('canvas').boundingBox();
  const scale=Math.min(1.15,Math.max(0.68,Math.min(box.width/870,box.height/470)));
  return {x:box.x+box.width/2+(x-y)*34*scale,y:box.y+box.height*.52+(x+y)*18*scale};
}
async function tile(p,x,y,touch=false) {
  const point=await mapPoint(p,x,y);
  if (touch) await p.touchscreen.tap(point.x,point.y);
  else await p.mouse.click(point.x,point.y);
}
async function pinch(p) {
  const c=await p.context().newCDPSession(p);
  const center=await mapPoint(p);
  const send=(type,offset)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
    {x:center.x-offset,y:center.y,id:1},{x:center.x+offset,y:center.y,id:2},
  ]});
  await send('touchStart',30);
  for(let i=1;i<=8;i++) await send('touchMove',30+i*6);
  await send('touchEnd',0);
  await c.detach();
}
async function panTouch(p) {
  const c=await p.context().newCDPSession(p);
  const center=await mapPoint(p);
  for(let i=0;i<=6;i++) {
    await c.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:center.x+i*10,y:center.y,id:1}]});
  }
  await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await c.detach();
  return center;
}
async function verifyCanvas(p) {
  const dims=await p.evaluate(()=>{
    const rect=document.querySelector('canvas').getBoundingClientRect();
    const buttons=[...document.querySelectorAll('.controls button, .mast nav button')].map(node=>node.getBoundingClientRect());
    return {width:rect.width,height:rect.height,scroll:document.documentElement.scrollWidth,viewport:innerWidth,
      documentHeight:document.documentElement.scrollHeight,viewportHeight:innerHeight,
      controls:buttons.every(r=>r.x>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.height>=34)};
  });
  assert.ok(dims.width>180&&dims.height>120,JSON.stringify(dims));
  assert.ok(dims.scroll<=dims.viewport+1&&dims.documentHeight<=dims.viewportHeight+1&&dims.controls,JSON.stringify(dims));
}
async function metrics(p,samples=150) {
  return p.evaluate(samples=>new Promise(resolve=>{
    const timing=[];
    const start=performance.now();
    let previous;
    function measure(now) {
      if (previous) timing.push(now-previous);
      previous=now;
      if (timing.length<samples) requestAnimationFrame(measure);
      else {
        const sorted=timing.toSorted((a,b)=>a-b);
        const mean=timing.reduce((sum,value)=>sum+value,0)/timing.length;
        resolve({frames:timing.length,msTotal:Math.round(performance.now()-start),meanMs:+mean.toFixed(2),
          medianMs:+sorted[Math.floor(samples*.5)].toFixed(2),p95Ms:+sorted[Math.floor(samples*.95)].toFixed(2),
          fps:+(1000/mean).toFixed(1),heapBytes:performance.memory?.usedJSHeapSize??null});
      }
    }
    requestAnimationFrame(measure);
  }),samples);
}
async function run() {
  await mkdir(artifacts,{recursive:true});
  const browser=await chromium.launch(launchOptions);
  const errors=[];
  const report={browser:browser.version(),viewports:[]};
  const watch=page=>{
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',response=>{if(response.status()>=400&&response.url().includes('/frostline'))errors.push(response.status()+' '+response.url());});
  };
  try {
    for(const [width,height] of viewports) {
      const context=await browser.newContext({viewport:{width,height},hasTouch:width<1000,deviceScaleFactor:1});
      const page=await context.newPage();
      watch(page);
      await page.goto(route);
      await boot(page);await verifyCanvas(page);
      if(width<=850) {
        await page.getByRole('button',{name:'Show scenario or settlement objectives'}).tap();
        await title(page,'First Flame');
        await page.getByLabel('Close details').tap();
      } else await title(page,'First Flame');
      await tile(page,0,0,width<1000);
      await title(page,'Campfire');
      await page.getByRole('button',{name:'Turn off',exact:true}).waitFor();
      await control(page,'panel','build').click();
      await control(page,'build','shelter').click();
      await tile(page,0,1,width<1000);
      await control(page,'place').waitFor();
      assert.ok(await control(page,'place').isEnabled(),width+'×'+height+' '+(await page.locator('#placement').innerText()));
      await control(page,'place').click();
      if(width<=850) await tile(page,0,1,true);
      await title(page,'Shelter');
      assert.match(await page.locator('#panel-content').innerText(),/Under construction/);
      await page.getByLabel('Close details').click();
      await verifyCanvas(page);
      if(width===393) {
        await screen(page,'mobile-portrait');
        await pinch(page);
        const center=await mapPoint(page);
        const resized={x:center.x-34*.68*2.45,y:center.y+18*.68*2.45};
        await page.touchscreen.tap(resized.x,resized.y);
        await title(page,'Shelter');
        await page.getByLabel('Close details').tap();
        await control(page,'center').tap();
        const initial=await panTouch(page);
        await page.touchscreen.tap(initial.x+60,initial.y);
        await title(page,'Campfire');
        await page.setViewportSize({width:667,height:375});
        await verifyCanvas(page);await title(page,'Campfire');
        const scroll=await page.locator('#panel-content').evaluate(node=>{
          node.scrollTop=node.scrollHeight;
          return node.scrollTop;
        });
        assert.ok(scroll>0,'Landscape inspector scrolls');
        await screen(page,'mobile-landscape');
      }
      report.viewports.push([width,height]);
      await context.close();
    }
    const desktop=await browser.newContext({viewport:{width:1440,height:900}});
    const p=await desktop.newPage();
    watch(p);
    await p.goto(host+'/index.html');
    const card=p.locator('.card[data-game="frostline"]');
    await card.scrollIntoViewIfNeeded();
    assert.equal(await card.getAttribute('href'),'games/frostline/index.html');
    const loaded=await card.locator('img').evaluate(async img=>{await img.decode();return [img.currentSrc,img.naturalWidth];});
    assert.ok(loaded[0].endsWith('frostline.webp')&&loaded[1]===960);
    await card.click();
    await boot(p);await title(p,'First Flame');
    await screen(p,'first-flame');
    await p.locator('#map').press('Enter');
    await title(p,'Campfire');
    await p.locator('#map').press('ArrowLeft');
    await p.locator('#map').press('Enter');
    await title(p,'Shelter');
    await tile(p,-3,0);
    await title(p,'Pine Stand');
    await p.getByRole('button',{name:'Assign worker to gather'}).click();
    await p.getByRole('button',{name:'Assign worker to gather'}).click();
    await control(p,'speed','4').click();
    await p.locator('#warnings').getByText('Scenario complete').waitFor({timeout:16000});
    assert.deepEqual((await stored(p,'profile')).completed,[0]);
    await p.getByRole('button',{name:'Next scenario'}).click();
    await title(p,'A Place to Sleep');
    await control(p,'speed','1').click();
    await p.waitForTimeout(600);
    await control(p,'speed','2').click();
    await p.waitForTimeout(600);
    await control(p,'speed','0').click();
    const stopped=await p.locator('#clock').textContent();
    await p.waitForTimeout(500);
    assert.equal(await p.locator('#clock').textContent(),stopped);
    await p.getByRole('button',{name:'Restart scenario'}).click();
    await p.getByRole('heading',{name:'Replace this settlement?'}).waitFor();
    await p.getByRole('button',{name:'Replace settlement'}).click();
    assert.equal((await stored(p,'campaign')).time,0.27);

    await p.getByRole('button',{name:'Settlements',exact:true}).click();
    await control(p,'dialog','sandbox').click();
    await control(p,'new','sandbox:1').click();
    await p.getByRole('button',{name:'Settings',exact:true}).click();
    await p.locator('[data-setting=weather]').selectOption('whiteout');
    await p.getByLabel('Mute audio').check();
    await p.getByRole('button',{name:'Close dialog'}).click();
    await p.waitForFunction(()=>document.getElementById('weather').textContent==='Whiteout');
    await control(p,'thermal').click();
    await title(p,'Heat distribution');
    await screen(p,'sandbox-whiteout');
    await p.reload();
    await boot(p);
    await p.getByRole('button',{name:'Settlements',exact:true}).click();
    await control(p,'dialog','sandbox').click();
    await control(p,'resume','sandbox:1').click();
    assert.equal(await p.locator('#weather').textContent(),'Whiteout');
    assert.equal((await stored(p,'campaign')).chapter,1);
    await p.getByRole('button',{name:'Settlements',exact:true}).click();
    await control(p,'dialog','endless').click();
    await p.locator('[data-setting=difficulty]').selectOption('Harsh');
    await control(p,'new','endless:0').click();
    await p.waitForFunction(()=>document.getElementById('map-mode').textContent.includes('Endless Winter'));
    await control(p,'speed','4').click();
    report.endlessDesktop=await metrics(p);
    await control(p,'speed','0').click();
    assert.equal((await stored(p,'endless')).options.difficulty,'Harsh');
    await p.getByRole('link',{name:'Return to Forge Arcade'}).click();
    await p.locator('.card[data-game="frostline"]').waitFor();

    await p.evaluate(async()=>{
      const {Settlement}=await import('./games/frostline/simulation.mjs');
      const {Saves}=await import('./games/frostline/storage.mjs');
      const g=new Settlement({chapter:14});
      g.construct('relay',12,14);
      for (const kind of ['greenhouse','hunt','coal']) g.assign(g.state.buildings.find(b=>b.kind===kind),1);
      while(g.state.time<1.45) g.step();
      new Saves(localStorage).save(g.state);
    });
    const final=await desktop.newPage();
    watch(final);
    await final.goto(route);
    await boot(final);await title(final,'The Last Winter');
    await control(final,'thermal').click();
    await title(final,'Heat distribution');
    const memory=await desktop.newCDPSession(final);
    await memory.send('HeapProfiler.collectGarbage');
    const initialHeap=await memory.send('Runtime.getHeapUsage');
    await control(final,'speed','1').click();
    report.whiteoutDesktop=await metrics(final,300);
    await control(final,'speed','0').click();
    await memory.send('HeapProfiler.collectGarbage');
    const finalHeap=await memory.send('Runtime.getHeapUsage');
    report.whiteoutDesktop.heapAfterGc={initialBytes:initialHeap.usedSize,finalBytes:finalHeap.usedSize};
    await memory.detach();
    await screen(final,'last-winter-thermal');
    await final.setViewportSize({width:393,height:852});
    await control(final,'thermal').click();
    await control(final,'speed','2').click();
    report.whiteoutMobileViewport=await metrics(final,150);
    await control(final,'speed','0').click();
    assert.equal(errors.length,0,errors.join('\n'));
    report.errors=errors;
    report.checks=['Native launcher and WebP cover','Mouse, keyboard, native touch, pan, pinch and orientation resize','Placement and inspector scrolling','Campaign completion, unlock and confirmed restart','1×, 2×, 4× and pause','Sandbox weather, mute, save and resume','Endless difficulty and running simulation','Late campaign load and thermal overlay'];
    await writeFile(path.join(artifacts,'browser-results.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
