const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.ARCADE_TEST_URL || 'http://127.0.0.1:3000';
const output = process.env.ARCADE_TEST_OUTPUT || '/tmp/railweaver-browser';
const route = '/games/railweaver/index.html';
const storage = 'forge-arcade.railweaver.';
const viewports = [[320,568],[360,640],[393,852],[412,915],[667,375],[768,1024],[1920,1080]];

async function countEdges(page, mode = 'campaign') {
  return page.evaluate(([storage, mode]) => Object.keys(JSON.parse(localStorage.getItem(storage+mode)).model.edges).length,[storage,mode]);
}
async function action(page,name) {
  await page.locator(`[data-action="${name}"]`).first().click();
}
async function clickStations(page, tap, centered) {
  const bounds = await page.locator('#landscape').boundingBox();
  const { width, height, x, y } = bounds;
  const zoom = width<650 ? width>480?.67:.73 : Math.min(1.16,Math.max(.77,width/1250));
  const cx = centered ? 6.5 : width<650 ? 6.25 : 9.65;
  const cy = centered ? 11 : width<650 ? 10.65 : 10.55;
  for (const sx of [4,9]) {
    const px = x+width/2+((sx-cx)-(11-cy))*41*zoom;
    const py = y+height/2+((sx-cx)+(11-cy))*21*zoom-28*zoom;
    await tap(px,py);
  }
}
async function setSpeed(page,speed) {
  await page.locator(`[data-speed="${speed}"]`).click();
  assert.equal(await page.locator(`[data-speed="${speed}"]`).getAttribute('aria-pressed'),'true');
}
async function openMode(page,mode) {
  await page.locator('button[data-panel="modes"]').click();
  await page.locator(`[data-action="switch-mode"][data-arg="${mode}"]`).click();
  await page.waitForFunction(([storage,mode])=>localStorage.getItem(storage+'mode')===mode,[storage,mode]);
}
async function touchGestures(page) {
  const cdp=await page.context().newCDPSession(page);
  const box=await page.locator('#landscape').boundingBox();
  const x=Math.round(box.width*.53), y=Math.round(box.y+box.height*.46);
  const point=(a,b,id)=>({x:a,y:b,id});
  const gesture=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  await gesture('touchStart',[point(x,y,1)]);
  await gesture('touchMove',[point(x+40,y+26,1)]);
  await gesture('touchEnd',[]);
  await gesture('touchStart',[point(x-34,y,1),point(x+34,y,2)]);
  await gesture('touchMove',[point(x-77,y-8,1),point(x+77,y+8,2)]);
  await gesture('touchEnd',[]);
  await cdp.detach();
}
async function measure(page, ms=4500) {
  return page.evaluate(ms=>new Promise(resolve=>{
    let first, previous, end;
    const frames=[];
    const tick=now=>{
      first??=now;
      if (previous!==undefined) frames.push(now-previous);
      previous=now;
      end=now;
      if (now-first<ms) { requestAnimationFrame(tick); return; }
      const ordered=[...frames].sort((a,b)=>a-b);
      resolve({
        fps:Math.round(frames.length/(end-first)*10000)/10,
        frames:frames.length,
        medianMs:Math.round(ordered[Math.floor(frames.length*.5)]*100)/100,
        p95Ms:Math.round(ordered[Math.floor(frames.length*.95)]*100)/100,
        framesOver34ms:frames.filter(t=>t>34).length,
      });
    };
    requestAnimationFrame(tick);
  }),ms);
}
async function setupStress(page) {
  return page.evaluate(async storage=>{
    const { newGame, place, buildTrack, buyTrain, step, serialize }=await import('./simulation.mjs');
    const { key }=await import('./data.mjs');
    const m=newGame('sandbox','Alder Valley');
    for (const s of Object.values(m.sites)) {
      place(m,s.n,'demolish');
      if (m.sites[s.id]) place(m,s.n,'demolish');
    }
    for (const y of [3,6,9,12,15,18,21]) {
      for (let x=2;x<=22;x++) {
        const n=key(x,y);
        if (m.terrain[n]!=='grass') {
          const error=place(m,n,'terrain','grass');
          if (error) throw Error(error);
        }
      }
      for (const x of [2,22]) {
        const error=place(m,key(x,y),'station');
        if (error) throw Error(error);
      }
      const error=buildTrack(m,key(2,y),key(22,y),'track');
      if (error) throw Error(error);
      const sites=Object.values(m.sites);
      for (const x of [6,10,14,18]) place(m,key(x,y),'signal');
      for (let i=0;i<3;i++) {
        const [from,to]=sites.slice(-2).map(s=>s.id);
        const result=buyTrain(m,{ from,to,cargo:'Passengers',wagon:'coach',loco:'diesel',number:3 });
        if (result.error) throw Error(result.error);
      }
    }
    m.weather='Rain';
    for(let i=0;i<420;i++) step(m);
    localStorage.setItem(storage+'stress',serialize(m));
    return {trains:Object.keys(m.trains).length, running:Object.values(m.trains).filter(t=>t.leg).length, edges:Object.keys(m.edges).length};
  },storage);
}

(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const failures=[], checks=[], tested=[], performance={};
  function monitor(page) {
    page.on('pageerror',error=>failures.push(error.message));
    page.on('response',r=>{ if (r.url().startsWith(base)&&r.status()>=400) failures.push(r.status()+' '+r.url()); });
    return page.route('https://hits.sh/**',r=>r.abort());
  }
  try {
    const desktop=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    await monitor(desktop);
    await desktop.goto(base+'/index.html',{waitUntil:'domcontentloaded'});
    const card=desktop.locator('#grid [data-game="railweaver"]');
    assert.equal(await card.count(),1);
    assert.equal(await desktop.locator('#featured-grid [data-game="railweaver"]').count(),1);
    await card.scrollIntoViewIfNeeded();
    await card.locator('img').evaluate(image=>image.decode());
    assert.match(await card.locator('img').evaluate(image=>image.currentSrc),/railweaver\.webp$/);
    await card.screenshot({path:path.join(output,'arcade-card.png')});
    await desktop.evaluate(()=>localStorage.setItem('arcade-test-unrelated','unchanged'));
    await card.click();
    await desktop.waitForURL('**/games/railweaver/index.html');
    await desktop.locator('#funds').waitFor();
    await desktop.screenshot({path:path.join(output,'desktop.png')});
    checks.push('Unique illustrated arcade entry and native launch');
    await setSpeed(desktop,0);
    const initEdges=await countEdges(desktop);
    await action(desktop,'guide');
    await clickStations(desktop,(x,y)=>desktop.mouse.click(x,y),true);
    assert.match(await desktop.locator('#build-feedback').innerText(),/2 sections/);
    assert.equal(await countEdges(desktop),initEdges);
    await action(desktop,'build');
    assert.equal(await countEdges(desktop),initEdges+2);
    assert.match(await desktop.locator('#funds').textContent(),/8,630/);
    await setSpeed(desktop,2);
    await setSpeed(desktop,4);
    await desktop.locator('#result[open]').waitFor({timeout:24000});
    assert.match(await desktop.locator('#result').textContent(),/MISSION COMPLETE/);
    await desktop.waitForTimeout(400);
    await desktop.screenshot({path:path.join(output,'mission-complete.png')});
    await action(desktop,'dismiss-result');
    await desktop.locator('button[data-panel="finance"]').click();
    assert.match(await desktop.locator('#panel-body').textContent(),/Net profit/);
    await action(desktop,'close');
    await desktop.locator('button[data-panel="routes"]').click();
    await desktop.locator('#route-from').selectOption('brindle');
    await desktop.locator('#route-to').selectOption('mill');
    await action(desktop,'buy');
    await action(desktop,'cinematic');
    assert.match(await desktop.locator('#cinema').innerText(),/R02/);
    await action(desktop,'cycle-train');
    assert.match(await desktop.locator('#cinema').innerText(),/R01/);
    await action(desktop,'cycle-train');
    assert.match(await desktop.locator('#cinema').innerText(),/R02/);
    await action(desktop,'cinema-clean');
    assert.equal(await desktop.locator('.hud').isVisible(),false);
    await desktop.waitForTimeout(1800);
    await desktop.screenshot({path:path.join(output,'cinematic.png')});
    await action(desktop,'cinema-exit');
    assert.equal(await desktop.locator('.hud').isVisible(),true);
    await desktop.reload();
    assert.equal(await countEdges(desktop),initEdges+2);
    assert.equal(await desktop.locator('#result[open]').count(),0);
    await action(desktop,'result');
    await action(desktop,'next');
    assert.match(await desktop.locator('#mission').textContent(),/Passenger Express/);
    checks.push('Track preview and confirmation, speed controls, first mission, reward dialog, cinematic HUD, saved progression');
    await openMode(desktop,'endless');
    await desktop.locator('button[data-panel="routes"]').click();
    await desktop.locator('#route-to').selectOption('brindle');
    await action(desktop,'buy');
    assert.match(await desktop.locator('#panel-body').textContent(),/R01/);
    await action(desktop,'train-hold');
    assert.match(await desktop.locator('#panel-body').textContent(),/Resume/);
    await action(desktop,'train-edit');
    await action(desktop,'buy');
    await openMode(desktop,'sandbox');
    await desktop.locator('button[data-panel="settings"]').click();
    await desktop.locator('#weather-toggle').uncheck();
    await desktop.locator('#music').fill('0.15');
    await desktop.locator('#effects').fill('0.25');
    await action(desktop,'save');
    await desktop.reload();
    assert.equal(await desktop.locator('#weather').textContent(),'Weather off');
    await desktop.locator('button[data-panel="settings"]').click();
    assert.equal(await desktop.locator('#music').inputValue(),'0.15');
    assert.equal(await desktop.locator('#effects').inputValue(),'0.25');
    await action(desktop,'close');
    await desktop.locator('button[data-panel="research"]').click();
    await desktop.locator('[data-action="upgrade"][data-arg="logistics"]').click();
    assert.match(await desktop.locator('#panel-body').textContent(),/Logistics Management · 1\/3/);
    await action(desktop,'close');
    await action(desktop,'minimap');
    await action(desktop,'minimap');
    const mini=desktop.locator('#minimap');
    assert.equal(await mini.isVisible(),true);
    await mini.focus();
    await desktop.keyboard.press('Enter');
    assert.match(await desktop.locator('#panel-title').innerText(),/directory/);
    await action(desktop,'close');
    const alder=await desktop.evaluate(storage=>{
      const n=JSON.parse(localStorage.getItem(storage+'sandbox')).model.sites.alder.n;
      return { x:n%25,y:Math.floor(n/25) };
    },storage);
    const miniBox=await mini.boundingBox();
    await mini.click({ position:{x:(7+alder.x*206/24)/220*miniBox.width,y:(6+alder.y*113/24)/125*miniBox.height} });
    assert.match(await desktop.locator('#panel-body').innerText(),/Alderwick/);
    const saved=await desktop.evaluate(storage=>['campaign','endless','sandbox'].map(m=>JSON.parse(localStorage.getItem(storage+m)).model.mode),storage);
    assert.deepEqual(saved,['campaign','endless','sandbox']);
    await desktop.locator('.back').click();
    assert.equal(await desktop.evaluate(()=>localStorage.getItem('arcade-test-unrelated')),'unchanged');
    checks.push('All three modes, route buyer and editor, weather and separate audio settings, research, minimap directory, independent saves and Arcade return');
    await desktop.goto(base+'/dist/index.html',{waitUntil:'domcontentloaded'});
    await desktop.locator('#grid [data-game="railweaver"]').click();
    await desktop.waitForURL('**/dist/games/railweaver/index.html');
    await desktop.waitForFunction(()=>document.querySelector('#mode-name').textContent==='Creative Sandbox');
    const stress=await setupStress(desktop);
    await desktop.goto(base+route);
    await desktop.evaluate(storage=>{
      localStorage.setItem(storage+'sandbox',localStorage.getItem(storage+'stress'));
      localStorage.setItem(storage+'mode','sandbox');
      localStorage.removeItem(storage+'stress');
    },storage);
    await desktop.reload();
    await desktop.waitForTimeout(600);
    performance.desktop={...await measure(desktop),...stress,viewport:'1920×1080',dpr:1};
    await desktop.screenshot({path:path.join(output,'stress-network.png')});
    await desktop.close();
    for (const [width,height] of viewports) {
      const touch=width<820;
      const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1,reducedMotion:'reduce'});
      await monitor(page);
      await page.goto(base+route);
      await page.waitForFunction(()=>document.querySelector('#region').textContent==='Alder Valley'&&document.querySelector('#landscape').width>0);
      const metrics=await page.evaluate(()=>{
        const c=document.querySelector('#landscape').getBoundingClientRect(),h=document.querySelector('.hud').getBoundingClientRect();
        return { x:c.x, width:c.width, height:c.height, hud:h.height, overflow:document.documentElement.scrollWidth>innerWidth,
          management:[...document.querySelectorAll('.management button')].every(b=>b.getBoundingClientRect().right<=innerWidth) };
      });
      assert.ok(!metrics.overflow && metrics.management && metrics.width===width && metrics.height>height*.65,JSON.stringify(metrics));
      await page.screenshot({path:path.join(output,`viewport-${width}x${height}.png`)});
      if (width===393) {
        await setSpeed(page,0);
        await page.locator('.mission-banner').tap();
        await action(page,'guide');
        await page.locator('.mission-banner').tap();
        const init=await countEdges(page);
        await clickStations(page,(x,y)=>page.touchscreen.tap(x,y),true);
        assert.match(await page.locator('#build-feedback').innerText(),/Confirm/);
        assert.equal(await countEdges(page),init);
        await action(page,'build');
        assert.equal(await countEdges(page),init+2);
        await touchGestures(page);
        assert.equal(await page.locator('[data-action="build"]').count(),0);
        assert.equal(await countEdges(page),init+2);
        await setSpeed(page,1);
        performance.mobile={...await measure(page),viewport:'393×852',dpr:2};
        await action(page,'cinematic');
        await action(page,'cinema-clean');
        const canvasScale=()=>page.locator('.terrain-layer').evaluate(e=>Number(e.style.transform.match(/scale\(([^)]+)\)/)[1]));
        const original=await canvasScale();
        await touchGestures(page);
        assert.ok(await canvasScale()>original);
        await action(page,'cinema-exit');
      }
      tested.push(`${width}×${height}`);
      await page.close();
    }
    checks.push('All seven requested viewport layouts and real Chromium touch pan, two-finger pinch, tap targeting, cinematic zoom and explicit confirmation');
    assert.deepEqual(failures,[]);
    const result={checks,viewports:tested,performance};
    fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(result,null,2));
    console.log(JSON.stringify(result,null,2));
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
