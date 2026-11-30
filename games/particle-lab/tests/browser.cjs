const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,firefox,webkit}=require('playwright');
const {serve}=require('../../axiom/tests/preview.cjs');
const {LEVELS,templates}=require('../challenges.js');
const {ID}=require('../materials.js');
const storage=require('../experiment.js');
const out=path.resolve(process.env.ELEMENTERRA_QA_DIR||path.join(__dirname,'../../../test-results/elementerra'));
fs.mkdirSync(out,{recursive:true});

const state=page=>page.evaluate(()=>particleLabDebug.inspect());
const visible=(page,selector)=>page.locator(selector).isVisible();
const material=(page,id)=>page.locator('[data-material="'+id+'"]').click();
const tool=(page,name)=>page.locator('[data-tool="'+name+'"]').click();
const openTools=async page=>{
 if(!await visible(page,'#step'))await page.locator('#advancedTools summary').click();
};
async function setRunning(page,next){
 if((await state(page)).running!==next)await page.locator('#pause').click();
}
async function drag(page,x,y,x2=x,y2=y,touch=false){
 const canvas=page.locator('#sim');
 await canvas.scrollIntoViewIfNeeded();
 const rect=await canvas.boundingBox();
 const point=(a,b)=>({x:rect.x+(a+.5)/96*rect.width,y:rect.y+(b+.5)/64*rect.height});
 const from=point(x,y),to=point(x2,y2);
 if(touch){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
  if(x!==x2||y!==y2)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
 }else{
  await page.mouse.move(from.x,from.y);
  await page.mouse.down();
  await page.mouse.move(to.x,to.y);
  await page.mouse.up();
 }
}
async function checkWidth(page){
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
}
async function screenshot(page,name){
 await page.screenshot({path:path.join(out,name+'.png'),fullPage:true});
}
async function measure(page){
 const frames=await page.evaluate(()=>new Promise(resolve=>{
  const samples=[];
  function frame(timestamp){
   samples.push(timestamp);
   if(timestamp-samples[0]>=2400)resolve(samples);
   else requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
 }));
 const {performance,world}=await state(page);
 const seconds=(frames.at(-1)-frames[0])/1000;
 return {fps:Number(((frames.length-1)/seconds).toFixed(2)),tick:world.tick,cells:world.cells.filter(Boolean).length,...performance};
}

(async()=>{
 const engine=process.env.ELEMENTERRA_BROWSER||'chromium';
 const browserType={chromium,firefox,webkit}[engine];
 assert.ok(browserType,'Choose chromium, firefox, or webkit.');
 const launch={headless:true};
 if(engine==='chromium'){
  launch.args=['--no-sandbox'];
  if(process.env.ELEMENTERRA_CHROMIUM)launch.executablePath=process.env.ELEMENTERRA_CHROMIUM;
 }
 const browser=await browserType.launch(launch);
 const server=await serve(0,path.resolve(__dirname,'../../..'));
 const url='http://127.0.0.1:'+server.address().port;
 const report={layouts:[],challenges:[],performance:[],errors:[]};
 function watch(page){
  page.on('pageerror',error=>report.errors.push(error.message));
 }
 try{
  for(const [width,height,smallViewport] of [[320,568,true],[360,640,true],[393,852,true],[412,915,true],[667,375,true],[768,1024,true],[1920,1080,false]]){
   console.log('Viewport',width,height);
   const touch=smallViewport&&engine==='chromium';
   const context=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:width===320?'reduce':'no-preference'});
   const page=await context.newPage();watch(page);
   await page.goto(url+'/games/particle-lab/');
   await page.waitForFunction(()=>window.particleLabDebug);
   assert.match(await page.title(),/ELEMENTERRA/);
   await checkWidth(page);
   assert.equal(await page.locator('#materials button:visible').count(),7);
   assert.equal(await visible(page,'#extraMaterials'),false);
   assert.equal(await visible(page,'#step'),false);
   if(width===667){
    const canvas=await page.locator('#sim').boundingBox(),pause=await page.locator('#pause').boundingBox();
    assert.ok(canvas.y+canvas.height<=height&&pause.y+pause.height<=height);
   }
   await setRunning(page,false);
   await page.locator('#brush').fill('0');
   await material(page,ID.stone);
   await tool(page,'line');
   await drag(page,18,40,75,40,touch);
   assert.equal((await state(page)).world.cells.filter(id=>id===ID.stone).length,58);
   await openTools(page);
   await page.locator('#step').click();
   await page.locator('#undo').click();
   assert.equal((await state(page)).world.cells.filter(Boolean).length,0);
   await material(page,ID.sand);
   await tool(page,'brush');
   await drag(page,8,18,84,18,touch);
   assert.ok((await state(page)).world.cells.slice(18*96+8,18*96+85).every(id=>id===ID.sand),'continuous stroke');
   await tool(page,'erase');
   await drag(page,8,18,84,18,touch);
   assert.ok((await state(page)).world.cells.every(id=>id===ID.air));
   await page.locator('#advancedMaterials summary').click();
   for(const id of [ID.metal,ID.oil,ID.steam,ID.smoke])assert.equal(await visible(page,'[data-material="'+id+'"]'),true);
   await material(page,ID.metal);
   await tool(page,'rect');
   await drag(page,30,35,34,38,touch);
   assert.equal((await state(page)).world.cells.filter(id=>id===ID.metal).length,20);
   await page.locator('#save').click();
   const saved=(await state(page)).world;
   await page.locator('#clear').click();
   await page.locator('#load').click();
   assert.deepEqual((await state(page)).world,saved);
   await page.locator('#importFile').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{bad')});
   await page.waitForFunction(()=>/compatible/.test(document.querySelector('#status').textContent));
   assert.deepEqual((await state(page)).world,saved);
   await page.setViewportSize({width:height,height:width});
   await checkWidth(page);
   assert.deepEqual((await state(page)).world,saved);
   await material(page,ID.steam);
   await tool(page,'brush');
   await drag(page,20,22,20,22,touch);
   assert.equal((await state(page)).world.cells[22*96+20],ID.steam,'post-rotation pointer mapping');
   await page.setViewportSize({width,height});
   if(smallViewport){
    for(const delta of [56,0]){
     await page.setViewportSize({width,height:height-delta});
     await checkWidth(page);
     assert.equal(await page.locator('#materials button:visible').count(),7);
    }
   }
   await page.locator('#advancedTools summary').click();
   await page.locator('#advancedMaterials summary').click();
   await page.locator('#template').selectOption('basin');
   await screenshot(page,'sandbox-'+width);
   report.layouts.push({width,height,touch,passed:true});
   await context.close();
  }

  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('https://hits.sh/**',route=>route.fulfill({status:204,body:''}));
  const page=await context.newPage();watch(page);
  const oldWin=JSON.stringify({version:2,completed:[0,2,11]});
  const savedWorld=templates('volcano').export();
  await page.addInitScript(({oldWin,saved,progressKey,saveKey})=>{
   if(!localStorage.getItem(progressKey))localStorage.setItem(progressKey,oldWin);
   if(!localStorage.getItem(saveKey))localStorage.setItem(saveKey,saved);
   localStorage.setItem('forge.elementerra.presentation.v1',JSON.stringify({quality:'low',rate:6}));
  },{oldWin,saved:JSON.stringify({version:2,kind:'material-sandbox',world:savedWorld}),progressKey:storage.LEGACY_PROGRESS_KEY,saveKey:storage.KEY});
  await page.goto(url+'/games/particle-lab/');
  await page.locator('#load').click();
  assert.deepEqual((await state(page)).world,savedWorld);
  assert.equal((await state(page)).quality,'low');
  await page.locator('#menuOpen').click();
  assert.equal(await page.locator('#rate').inputValue(),'6');
  await page.locator('#menuDialog form button').click();
  await page.locator('#challengeMode').click();
  await page.locator('#levelSelect').click();
  assert.equal(await page.locator('#levelGrid button:enabled').count(),12);
  assert.match(await page.locator('#legacyList').textContent(),/Sandfall.*The Dam.*The Grand Laboratory/);
  assert.equal(await page.locator('#levelGrid button[data-state=complete]').count(),0);
  await page.locator('#closeLevels').click();

  for(const [index,level] of LEVELS.entries()){
   console.log('Challenge',index+1,level.name);
   assert.equal((await state(page)).session.index,index);
   await page.locator('#hintToggle').click();
   assert.equal(await page.locator('#hint').innerText(),level.hint);
   await page.locator('#hintToggle').click();
   assert.equal(await page.locator('#challengeProgress').getAttribute('value'),'0');
   if(index===2)await screenshot(page,'challenge-dam-start');
   for(const action of level.solution){
    if(action.wait){
     await page.locator('#speed').selectOption('4');
     await setRunning(page,true);
     await page.waitForFunction(goal=>{
      const current=particleLabDebug.inspect();
      return current.world.tick>=goal||current.session.status==='won';
     },action.wait);
     await setRunning(page,false);
    }else{
     if(action.material!==undefined)await material(page,action.material);
     if(action.tool==='heat')await openTools(page);
     await tool(page,action.tool);
     await page.locator('#brush').fill(String(action.radius??0));
     await drag(page,action.x,action.y,action.x2,action.y2);
    }
   }
   const won=await state(page);
   assert.equal(won.session.status,'won',level.name);
   assert.equal(await page.locator('#challengeProgress').getAttribute('value'),'100');
   assert.ok(won.completed.includes(index));
   if([0,7,11].includes(index))await screenshot(page,'challenge-'+(index+1));
   report.challenges.push({name:level.name,ticks:won.world.tick,passed:true});
   await page.locator('#replay').click();
   const reset=await state(page);
   assert.equal(reset.world.tick,0);
   assert.equal(reset.session.edits,0);
   if(index<LEVELS.length-1){
    await page.locator('#levelSelect').click();
    await page.locator('[data-level="'+(index+1)+'"]').click();
   }
  }
  await page.reload();
  assert.equal((await state(page)).completed.length,12);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),storage.LEGACY_PROGRESS_KEY),oldWin);
  await page.locator('#load').click();
  const sandbox=(await state(page)).world;
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  const exportPath=await download.path();
  assert.deepEqual(storage.decode(fs.readFileSync(exportPath,'utf8')).export(),sandbox);
  await page.locator('#clear').click();
  await page.locator('#importFile').setInputFiles({name:'sandbox-v2.json',mimeType:'application/json',buffer:fs.readFileSync(exportPath)});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('loaded and paused'));
  assert.deepEqual((await state(page)).world,sandbox);
  await page.locator('#help').click();
  await screenshot(page,'tutorial-start');
  await drag(page,48,51);
  await page.waitForFunction(()=>document.querySelector('#tourTitle').textContent.startsWith('2 /'));
  await drag(page,30,58,65,58);
  await page.waitForFunction(()=>document.querySelector('#tourTitle').textContent.startsWith('3 /'));
  await drag(page,47,48);
  await page.waitForFunction(()=>document.querySelector('#tourTitle').textContent.startsWith('4 /'));
  await drag(page,48,27);
  await material(page,ID.fire);
  await drag(page,45,32,52,32);
  await page.waitForFunction(()=>document.querySelector('#tourTitle').textContent.startsWith('5 /'));
  await drag(page,40,48,55,48);
  await setRunning(page,true);
  await page.waitForFunction(()=>document.querySelector('#tutorial').hidden);
  assert.deepEqual((await state(page)).world,sandbox);
  await page.locator('#help').click();
  await page.locator('#tourClose').click();
  assert.deepEqual((await state(page)).world,sandbox);
  await page.locator('#forge-back-link').click();
  await page.waitForURL('**/index.html');
  const arcade=page.locator('a[href*="particle-lab"]').first();
  if(await arcade.count())await arcade.click();
  else {
   const search=page.getByRole('searchbox').first();
   if(await search.count())await search.fill('ELEMENTERRA');
   await page.locator('a[href*="particle-lab"]').first().click();
  }
  await page.waitForFunction(()=>window.particleLabDebug);

  await page.locator('#menuOpen').click();
  await page.locator('#quality').selectOption('auto');
  await page.locator('#menuDialog form button').click();
  await page.locator('#speed').selectOption('1');
  await setRunning(page,false);
  await page.locator('#clear').click();
  await material(page,ID.water);
  await tool(page,'rect');
  await drag(page,6,12,89,42);
  await material(page,ID.lava);
  await drag(page,12,46,83,59);
  await setRunning(page,true);
  const result=await measure(page);
  assert.ok(result.cells>2500);
  report.performance.push(result);
  await screenshot(page,'stress');
  assert.deepEqual(report.errors,[]);
  console.log(JSON.stringify(report,null,2));
 } finally {
  fs.writeFileSync(path.join(out,'browser-report.json'),JSON.stringify(report,null,2));
  await browser.close();server.close();
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
