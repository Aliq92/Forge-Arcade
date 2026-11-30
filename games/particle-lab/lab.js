(function(){
'use strict';
const $=id=>document.getElementById(id),{World,MATERIALS,ID}=ParticleLabMaterials,{LEVELS,Session,templates}=ParticleLabChallenges,E=ParticleLabExperiment;
const canvas=$('sim'),renderer=new ParticleLabRenderer(canvas),listeners=[],history=[],costs=[];
const SETTINGS_KEY='forge.elementerra.presentation.v1';
const modalOpen=()=>$('menuDialog').open||$('levelsDialog').open;
const stepInterval=1/30;
const effect=(index,id,event)=>renderer.addEffect(index,id,event,world().tick,world().width);
let mode='sandbox',sandbox=templates('empty'),initial=sandbox.export(),session=null,material=ID.sand,tool='brush',radius=1,rate=3,running=true,speed=1,accumulator=0,last=performance.now(),raf=0,dirty=true,pointer=null,lastHud=0,disposed=false,completionShown=false,keyCursor={x:48,y:32},tour=-1;
let sandboxRunning=true;
const loadedProgress=E.progress(safeStorage());
const completed=loadedProgress.completed;
let tutorialBackup=null;
const world=()=>mode==='sandbox'?sandbox:session.world;
const listen=(el,name,fn,options)=>{el.addEventListener(name,fn,options);listeners.push(()=>el.removeEventListener(name,fn,options));};
function status(text){const el=$('status');if(el.textContent!==text)el.textContent=text;}
function cursorTint(){
  if(tool==='heat')return '#ffc174';
  if(tool==='cool')return '#8ed9ed';
  if(['inspect','erase'].includes(tool))return '#f1eee3';
  return ParticleLabRenderer.swatches[material];
}
function endPointer(){if(pointer&&canvas.hasPointerCapture(pointer.id))canvas.releasePointerCapture(pointer.id);pointer=null;renderer.preview=null;dirty=true;}
function pause(value){running=!value;endPointer();accumulator=0;last=performance.now();$('pause').textContent=running?'Ⅱ Pause':'▶ Play';$('pause').setAttribute('aria-pressed',String(!running));dirty=true;}
function record(){if(mode!=='sandbox')return;history.push(sandbox.export());if(history.length>12)history.shift();$('undo').disabled=false;}
function selection(){
  const challenge=mode==='challenge';
  document.querySelectorAll('[data-material]').forEach(button=>{
    const id=+button.dataset.material;
    button.disabled=challenge&&!session.level.materials.includes(id);
    button.setAttribute('aria-pressed',String(id===material&&!button.disabled));
  });
  document.querySelectorAll('[data-tool]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset.tool===tool));
    button.disabled=!canTool(button.dataset.tool);
  });
  $('advancedMaterials').hidden=challenge;
  document.querySelector('.readings').hidden=tool!=='inspect';
  $('activeMaterial').textContent=challenge&&!session.level.materials.length?'Heat':MATERIALS[material].name;
  $('materialHelp').textContent=challenge&&!session.level.materials.length?'Heat the water to make steam.':MATERIALS[material].description;
  $('advancedMaterials').classList.toggle('selected-advanced',$('extraMaterials').querySelector('[aria-pressed=true]')!==null);
  const interactions=$('materialReactions');
  interactions.replaceChildren();
  for(const reaction of reactions.filter(entry=>entry.ids.includes(material))){
    const item=document.createElement('span');
    item.textContent=reaction.symbol;
    item.title=reaction.text;
    item.setAttribute('role','img');
    item.setAttribute('aria-label',reaction.text);
    interactions.append(item);
  }
  if(renderer.cursor){
    renderer.cursor.radius=tool==='inspect'||tool==='rect'?0:radius;
    renderer.cursor.tint=cursorTint();
  }
  $('brushValue').textContent=radius===0?'1 cell':(radius*2+1)+' cells';
  $('brush').value=radius;
  $('undo').disabled=challenge||!history.length;
  dirty=true;
}
function chooseTool(t){endPointer();tool=t;selection();}
function canTool(t){return mode==='sandbox'||t==='inspect'||session.level.tools.includes(t);}
function resetUi(){endPointer();renderer.clearEffects();completionShown=false;$('completion').hidden=true;$('pause').disabled=false;$('step').disabled=false;$('hint').hidden=true;$('hintToggle').setAttribute('aria-expanded','false');$('hintToggle').textContent='Show hint';history.length=0;accumulator=0;dirty=true;}
function switchMode(next){
  if(tutorialBackup)endTutorial();
  if(next===mode)return;
  if(mode==='sandbox')sandboxRunning=running;
  resetUi();
  mode=next;
  const challenge=mode==='challenge';
  $('sandboxMode').setAttribute('aria-pressed',String(!challenge));
  $('challengeMode').setAttribute('aria-pressed',String(challenge));
  $('challengePanel').hidden=!challenge;
  $('saveControls').hidden=challenge;
  $('templateWrap').hidden=challenge;
  $('clear').hidden=challenge;
  if(challenge)beginLevel(LEVELS.findIndex((_,i)=>!completed.includes(i)));
  else {
    tool='brush';material=ID.sand;
    pause(!sandboxRunning);selection();
    status('Sandbox restored.');
  }
}
function beginLevel(index){
  resetUi();
  session=new Session(index);
  material=session.level.materials[0]??ID.water;
  tool=session.level.extraTools?.[0]??'brush';
  $('advancedTools').open=tool==='heat';
  $('levelsDialog').close();
  radius=tool==='heat'?6:2;
  pause(true);
  refreshChallenge();
  selection();
  status('Build while paused, then press Play.');
}
function refreshChallenge(){
  if(mode!=='challenge')return;
  const level=session.level;
  $('levelNumber').textContent=level.tier+' · '+(session.index+1)+' / '+LEVELS.length;
  $('levelName').textContent=level.name;
  $('objective').textContent=level.objective;
  $('hint').textContent=level.hint;
  updateHud();
}
function showLevels(){
  endPointer();
  const grid=$('levelGrid');
  grid.replaceChildren();
  $('levelSummary').textContent=completed.length+' / '+LEVELS.length+' complete';
  $('legacyProgress').hidden=!loadedProgress.legacy.length;
  $('legacyList').replaceChildren(...loadedProgress.legacy.map(name=>{
    const item=document.createElement('li');
    item.textContent=name;
    return item;
  }));
  LEVELS.forEach((level,index)=>{
    const button=document.createElement('button'),done=completed.includes(index);
    const tag=document.createElement('small'),name=document.createElement('b');
    button.dataset.level=index;
    button.dataset.state=done?'complete':'available';
    tag.textContent=level.tier+(done?' · Complete ✓':'');
    name.textContent=level.name;
    button.append(tag,name);
    button.addEventListener('click',()=>beginLevel(index));
    grid.append(button);
  });
  $('levelsDialog').showModal();
}
function finish(){
  if(mode!=='challenge'||session.status!=='won'||completionShown)return;
  completionShown=true;
  pause(true);
  if(!completed.includes(session.index))completed.push(session.index);
  const saved=E.saveProgress(safeStorage(),completed);
  $('completion').classList.add('won');
  $('completionTitle').textContent=session.level.name+' ✓';
  $('completionDetail').textContent=saved?'Progress saved.':'Progress is kept for this visit.';
  $('nextLevel').hidden=session.index===LEVELS.length-1;
  updateHud();
  $('completion').hidden=false;
  $('pause').disabled=true;$('step').disabled=true;
  status('Challenge complete.');
  ($('nextLevel').hidden?$('replay'):$('nextLevel')).focus({preventScroll:true});
}
function safeStorage(){try{return localStorage;}catch{return {getItem(){throw Error();},setItem(){throw Error();}};}}
function updateHud(){
  if(mode==='challenge'){
    const progress=$('objectiveProgress');
    if(progress.textContent!==session.progress){
      progress.textContent=session.progress;
      $('challengeProgress').value=session.percent;
    }
  }
  if(tool==='inspect'&&renderer.cursor)updateReadout(renderer.cursor.x,renderer.cursor.y);
}
function flood(x,y){const w=world(),start=y*w.width+x;if(w.cells[start]||w.locked[start])return 0;const seen=new Uint8Array(w.cells.length),stack=[start];let n=0;seen[start]=1;while(stack.length){const i=stack.pop();if(w.cells[i]||w.locked[i])continue;w.set(i%96,Math.floor(i/96),material);n++;for(const j of [i%96?i-1:-1,i%96<95?i+1:-1,i-96,i+96])if(j>=0&&j<w.cells.length&&!seen[j]){seen[j]=1;stack.push(j);}}return n;}
function apply(a){renderer.invalidate();if(a.tool==='inspect'){inspect(a.x,a.y);return false;}if(mode==='challenge'){const ok=session.apply(a);if(ok&&!running)status('Press Play to test your edit.');dirty=true;return ok;}const w=sandbox;let n=0;switch(a.tool){case 'brush':n=w.paint(a.x,a.y,a.material,a.radius);break;case 'line':n=w.line(a.x,a.y,a.x2,a.y2,a.material,a.radius);break;case 'rect':n=w.rect(a.x,a.y,a.x2,a.y2,a.material,true);break;case 'erase':n=w.line(a.x,a.y,a.x2??a.x,a.y2??a.y,0,a.radius);break;case 'heat':case 'cool':n=w.heat(a.x,a.y,a.tool==='heat'?160:-400,a.radius);break;case 'fill':n=flood(a.x,a.y);break;}dirty=true;return !!n;}
function updateReadout(x,y){
  const w=world(),i=y*w.width+x,el=$('cursorReadout');
  const text=`(${x}, ${y}) · ${MATERIALS[w.cells[i]].name} · ${w.temp[i].toFixed(1)}°C${w.locked[i]?' · fixed fixture':''}`;
  if(el.textContent!==text)el.textContent=text;
}
function inspect(x,y){
  renderer.cursor={x,y,radius:tool==='inspect'||tool==='rect'?0:radius,tint:cursorTint()};
  if(tool==='inspect')updateReadout(x,y);
  dirty=true;
}
function point(e){const r=canvas.getBoundingClientRect();return {x:Math.min(95,Math.max(0,Math.floor((e.clientX-r.left)/r.width*96))),y:Math.min(63,Math.max(0,Math.floor((e.clientY-r.top)/r.height*64)))};}
function actionAt(p,p2=p){return {tool,x:p.x,y:p.y,x2:p2.x,y2:p2.y,material,radius};}
function stroke(from,to){
  if(tool!=='brush'&&tool!=='erase'){
    apply(actionAt(to));
    return;
  }
  if(mode==='challenge'&&tool==='erase'){
    apply(actionAt(from,to));
    return;
  }
  const added=world().line(from.x,from.y,to.x,to.y,tool==='erase'?ID.air:material,radius);
  if(mode==='challenge')session.edits+=added;
  if(added){renderer.invalidate();dirty=true;}
}
listen(canvas,'pointerdown',e=>{if(e.button!==0||pointer||modalOpen()||!$('completion').hidden)return;e.preventDefault();canvas.focus({preventScroll:true});const p=point(e);inspect(p.x,p.y);if(!canTool(tool))return;if(tool==='inspect')return;record();pointer={id:e.pointerId,start:p,last:p,time:0};canvas.setPointerCapture(e.pointerId);if(!['line','rect'].includes(tool))apply(actionAt(p));});
function dragTo(p) {
  if(tool==='line'||tool==='rect'){
    renderer.preview={...actionAt(pointer.start,p),tint:cursorTint()};
  }else if(p.x!==pointer.last.x||p.y!==pointer.last.y){
    stroke(pointer.last,p);
  }
  pointer.last=p;
}
listen(canvas,'pointermove',e=>{
  if(modalOpen()||!$('completion').hidden||(pointer&&pointer.id!==e.pointerId)) return;
  const p=point(e);
  if(pointer&&pointer.id===e.pointerId){
    e.preventDefault();
    if(tool==='brush'||tool==='erase'){
      for(const sample of e.getCoalescedEvents?.()||[]) dragTo(point(sample));
    }
    dragTo(p);
  }
  inspect(p.x,p.y);
});
listen(canvas,'pointerup',e=>{if(!pointer||pointer.id!==e.pointerId)return;const p=point(e);if(tool==='line'||tool==='rect')apply(actionAt(pointer.start,p));else dragTo(p);endPointer();if(e.pointerType==='touch')renderer.cursor=null;});
listen(canvas,'pointercancel',e=>{
  if(pointer&&pointer.id!==e.pointerId) return;
  endPointer();
  renderer.cursor=null;
});
listen(canvas,'lostpointercapture',e=>{
  if(pointer?.id!==e.pointerId) return;
  pointer=null;
  renderer.preview=null;
  dirty=true;
});
listen(canvas,'pointerleave',()=>{if(!pointer){renderer.cursor=null;dirty=true;}});
function advance(n=1){for(let i=0;i<n;i++){const start=performance.now();const notify=renderer.reduced||renderer.low?undefined:effect;const motion=notify?renderer.beginStep(world(),stepInterval/speed):undefined;if(mode==='challenge'){session.step(1,notify,motion);finish();}else {sandbox.step(notify,motion);checkTutorial();}costs.push(performance.now()-start);if(costs.length>120)costs.shift();if(!running&&mode==='challenge'&&session.status!=='playing')break;}dirty=true;}
function frame(ts){if(disposed)return;const dt=Math.min(.1,Math.max(0,(ts-last)/1000));last=ts;if(running&&!document.hidden){accumulator+=dt*speed;let steps=0;const deadline=performance.now()+10;while(accumulator>=stepInterval&&steps<6&&performance.now()<deadline){advance();accumulator-=stepInterval;steps++;if(!running){accumulator=0;break;}}accumulator=Math.min(accumulator,stepInterval*6);if(pointer&&['brush','heat','cool'].includes(tool)){pointer.time+=dt;if(pointer.time>=1/(rate*5)){apply(actionAt(pointer.last));pointer.time=0;}}}if(dirty||renderer.wantsFrame(ts,running)){renderer.draw(world(),mode==='challenge'?session.level.zones:tutorialZones[tour]??[],ts,running);dirty=false;}if(ts-lastHud>180){updateHud();lastHud=ts;}raf=requestAnimationFrame(frame);}
const tutorialZones=[
  [],
  [{x:30,y:57,w:36,h:3,material:ID.stone,label:'Draw the floor'}],
  [{x:31,y:40,w:34,h:16,material:ID.water,label:'Fill here'}],
  [],
  [{x:37,y:44,w:22,h:8,material:ID.water,label:'Pour here'}]
];
const tourSteps=[
  ['Make a sand pile','Select Sand and draw above the floor. Watch the grains settle.'],
  ['Build a container','Select Stone and draw a floor across the gap between the two walls. Try the Line tool.'],
  ['Fill the container','Select Water and pour it into the container you just built.'],
  ['Melt some ice','Place Ice, then draw Fire underneath it. Look for meltwater falling from the block.'],
  ['Put out a fire','Pour Water directly above the flames.']
];
function startTutorial(){
  if(mode!=='sandbox')switchMode('sandbox');
  if(tutorialBackup)endTutorial();
  tutorialBackup={sandbox,initial,running,tool,material,radius,history:history.splice(0)};
  $('saveControls').hidden=true;$('templateWrap').hidden=true;$('clear').disabled=true;
  tour=-1;
  nextTutorialStep();
}
function nextTutorialStep(){
  endPointer();
  tour++;
  if(tour===tourSteps.length){endTutorial();status('Tutorial complete.');return;}
  if(tour===0||tour===1||tour===3||tour===4){
    sandbox=new World();
    renderer.clearEffects();
    if(tour===1){
      sandbox.line(30,37,30,58,ID.stone);
      sandbox.line(65,37,65,58,ID.stone);
    }
    if(tour===4){
      sandbox.rect(37,52,58,58,ID.wood);
      sandbox.line(42,51,53,51,ID.fire);
    }
    initial=sandbox.export();
    history.length=0;
  }
  tool=tour===1?'line':'brush';
  material=[ID.sand,ID.stone,ID.water,ID.ice,ID.water][tour];
  radius=tour===1?1:4;
  $('tutorial').hidden=false;
  $('tourTitle').textContent=(tour+1)+' / 5 · '+tourSteps[tour][0];
  $('tourText').textContent=tourSteps[tour][1]+(tour===4?' Press Play when ready.':'');
  pause(tour===4);
  selection();
}
function checkTutorial(){
  if(tour<0)return;
  const area=(x,y,w,h)=>({x,y,w,h});
  let passed=false;
  if(tour===0)passed=sandbox.count(ID.sand,area(0,58,96,6))>=12;
  if(tour===1){
    passed=[57,58,59].some(y=>{
      for(let x=31;x<65;x++)if(sandbox.get(x,y)!==ID.stone)return false;
      return true;
    });
    if(passed)initial=sandbox.export();
  }
  if(tour===2)passed=sandbox.count(ID.water,area(31,40,34,16))>=20;
  if(tour===3)passed=sandbox.stats.melted>=8&&sandbox.count(ID.water,undefined,ID.ice)>=8;
  if(tour===4)passed=sandbox.stats.extinguished>=6&&sandbox.count(ID.fire)===0;
  if(passed)nextTutorialStep();
}
function endTutorial(){
  if(!tutorialBackup)return;
  const backup=tutorialBackup;
  tutorialBackup=null;
  ({sandbox,initial,tool,material,radius}=backup);
  history.splice(0,history.length,...backup.history);
  tour=-1;
  $('tutorial').hidden=true;
  $('saveControls').hidden=false;$('templateWrap').hidden=false;$('clear').disabled=false;
  renderer.clearEffects();
  pause(!backup.running);
  selection();
}
const icons={sand:'⛰',water:'💧',stone:'◆',wood:'▤',fire:'🔥',lava:'◉',ice:'❄',metal:'⬡',oil:'◒',steam:'♨',smoke:'≋'};
const reactions=[
  {ids:[ID.fire,ID.wood],symbol:'🔥 + ▤',text:'Fire sets wood alight and produces smoke.'},
  {ids:[ID.water,ID.fire],symbol:'💧 + 🔥',text:'Water puts out ordinary fire.'},
  {ids:[ID.fire,ID.ice,ID.lava],symbol:'❄ → 💧',text:'Heat melts ice into water.'},
  {ids:[ID.water,ID.lava,ID.steam],symbol:'💧 + ◉',text:'Water turns hot lava into stone and rises as steam.'},
  {ids:[ID.lava,ID.wood],symbol:'◉ + ▤',text:'Lava ignites wood.'},
  {ids:[ID.lava,ID.stone],symbol:'◉ → ◆',text:'Lava gradually cools into stone.'},
  {ids:[ID.water,ID.steam],symbol:'💧 ↔ ♨',text:'Heat boils water into steam. Cold surfaces condense steam into water.'},
  {ids:[ID.oil,ID.water],symbol:'◒ + 💧',text:'Oil floats on water.'},
  {ids:[ID.oil,ID.fire,ID.lava],symbol:'◒ + 🔥',text:'Oil catches fire easily.'}
];
for(const reaction of reactions){
  const item=document.createElement('li');
  item.textContent=reaction.symbol+'  '+reaction.text;
  $('reactionList').append(item);
}
function buildPalette(container,keys){
  for(const key of keys){
    const id=ID[key],m=MATERIALS[id];
    const button=document.createElement('button'),swatch=document.createElement('span');
    button.type='button';
    button.dataset.material=id;
    button.title=m.description;
    swatch.className='materialIcon';
    swatch.textContent=icons[key];
    swatch.style.setProperty('--chip',ParticleLabRenderer.swatches[id]);
    swatch.setAttribute('aria-hidden','true');
    button.append(swatch,m.name);
    listen(button,'click',()=>{
      endPointer();
      material=id;
      if(!['brush','line','rect','fill'].includes(tool))tool='brush';
      selection();
    });
    container.append(button);
  }
}
buildPalette($('materials'),['sand','water','stone','wood','fire','lava','ice']);
buildPalette($('extraMaterials'),['metal','oil','steam','smoke']);
function storeSettings(){
  try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({quality:renderer.quality,rate}));}catch{/* Settings remain available for this visit. */}
}
try{
  const stored=JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if(['auto','low','high'].includes(stored?.quality))renderer.quality=stored.quality;
  if([1,3,6].includes(stored?.rate))rate=stored.rate;
}catch{/* Use defaults when storage is unavailable. */}
$('quality').value=renderer.quality;
$('rate').value=rate;
listen($('quality'),'change',e=>{
  renderer.quality=e.target.value;
  renderer.clearEffects();
  renderer.invalidate();
  renderer.resize();
  dirty=true;
  storeSettings();
});
listen(renderer.motion,'change',()=>{
  renderer.clearEffects();
  renderer.invalidate();
  dirty=true;
});
listen($('menuOpen'),'click',()=>{
  endPointer();
  $('menuStatus').hidden=true;
  $('menuDialog').showModal();
});
listen($('menuSandbox'),'click',()=>{$('menuDialog').close();switchMode('sandbox');});
listen($('menuChallenges'),'click',()=>{$('menuDialog').close();switchMode('challenge');});
listen($('menuHelp'),'click',()=>{$('menuDialog').close();$('help').click();});
listen($('menuContinue'),'click',()=>{
  try{
    const saved=E.load(safeStorage());
    $('menuDialog').close();
    if(tutorialBackup)endTutorial();
    switchMode('sandbox');
    loadWorld(saved);
  }catch(error){
    $('menuStatus').textContent=error.message;
    $('menuStatus').hidden=false;
  }
});
for(const b of document.querySelectorAll('[data-tool]'))listen(b,'click',()=>chooseTool(b.dataset.tool));
listen($('sandboxMode'),'click',()=>switchMode('sandbox'));listen($('challengeMode'),'click',()=>switchMode('challenge'));listen($('pause'),'click',()=>{pause(running);});listen($('step'),'click',()=>{pause(true);advance();updateHud();});listen($('speed'),'change',e=>{speed=+e.target.value;accumulator=0;});listen($('brush'),'input',e=>{radius=+e.target.value;selection();});listen($('rate'),'change',e=>{rate=+e.target.value;storeSettings();});
listen($('undo'),'click',()=>{if(mode==='sandbox'&&history.length){endPointer();renderer.clearEffects();sandbox=World.from(history.pop());selection();dirty=true;status('Last edit undone, including its simulation snapshot.');}});
listen($('reset'),'click',()=>{resetUi();if(mode==='sandbox')sandbox=World.from(initial);else session.retry();pause(mode==='challenge'||tour===4);refreshChallenge();selection();status(mode==='sandbox'?'Starting environment restored.':'Challenge reset. Press Play when ready.');});
listen($('clear'),'click',()=>{if(mode!=='sandbox')return;endPointer();record();renderer.clearEffects();sandbox=new World();dirty=true;status('Empty laboratory. Undo is available.');});
listen($('template'),'change',e=>{if(mode!=='sandbox')return;endPointer();record();renderer.clearEffects();sandbox=templates(e.target.value);initial=sandbox.export();dirty=true;status('Starting scene: '+e.target.selectedOptions[0].textContent);});
listen($('save'),'click',()=>{try{E.save(safeStorage(),sandbox);status('Sandbox saved locally. Challenge progress stays separate.');}catch(e){status(e.message);}});
function loadWorld(next){endPointer();record();renderer.clearEffects();sandbox=next;initial=sandbox.export();pause(true);selection();dirty=true;status('Sandbox loaded and paused. Press Play to continue.');}
listen($('load'),'click',()=>{try{loadWorld(E.load(safeStorage()));}catch(e){status(e.message);}});
listen($('export'),'click',()=>{const blob=new Blob([E.encode(sandbox)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='elementerra-sandbox-v2.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('Sandbox exported as a version 2 file.');});
listen($('import'),'click',()=>$('importFile').click());listen($('importFile'),'change',async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>1500000)throw Error('This file exceeds the save limit. Your lab is unchanged.');const next=E.decode(await f.text());if(mode!=='sandbox')throw Error('Return to Sandbox before importing.');loadWorld(next);}catch(err){status(err.message);}finally{e.target.value='';}});
listen($('hintToggle'),'click',()=>{$('hint').hidden=!$('hint').hidden;$('hintToggle').setAttribute('aria-expanded',String(!$('hint').hidden));$('hintToggle').textContent=$('hint').hidden?'Show hint':'Hide hint';});listen($('levelSelect'),'click',showLevels);listen($('closeLevels'),'click',()=>$('levelsDialog').close());listen($('replay'),'click',()=>beginLevel(session.index));listen($('allLevels'),'click',showLevels);listen($('nextLevel'),'click',()=>beginLevel(Math.min(11,session.index+1)));
listen($('help'),'click',startTutorial);
listen($('tourNext'),'click',nextTutorialStep);
listen($('tourClose'),'click',endTutorial);
listen(document,'keydown',e=>{if(e.key==='Escape'){if(!modalOpen()){endPointer();if(tutorialBackup)endTutorial();}return;}if(e.target.matches('input,select,textarea')||modalOpen()||!$('completion').hidden)return;const key=e.key.toLowerCase();if(e.target===canvas&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'].includes(e.key)){e.preventDefault();if(e.key==='Enter'){record();apply(actionAt(keyCursor));}else{keyCursor.x=Math.max(1,Math.min(94,keyCursor.x+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0)));keyCursor.y=Math.max(1,Math.min(62,keyCursor.y+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0)));inspect(keyCursor.x,keyCursor.y);}return;}if(e.code==='Space'&&!e.target.matches('button')){e.preventDefault();pause(running);}if(key==='.'&&!e.ctrlKey){pause(true);advance();}const keys={b:'brush',l:'line',r:'rect',f:'fill',e:'erase',h:'heat',c:'cool',i:'inspect'};if(keys[key]&&!e.ctrlKey&&!e.metaKey&&canTool(keys[key]))chooseTool(keys[key]);if(key==='z'&&(e.ctrlKey||e.metaKey)){e.preventDefault();$('undo').click();}});
listen(document,'visibilitychange',()=>{last=performance.now();accumulator=0;endPointer();});
const observer=new ResizeObserver(()=>{if(pointer)endPointer();renderer.resize();dirty=true;});observer.observe(canvas);
listen(window,'pageshow',()=>{last=performance.now();accumulator=0;renderer.resize();dirty=true;});
listen(window,'pagehide',event=>{endPointer();if(event.persisted)return;disposed=true;cancelAnimationFrame(raf);observer.disconnect();for(const off of listeners)off();});
window.particleLabDebug=Object.freeze({inspect:()=>({mode,running,speed,material,tool,radius,completed:[...completed],world:world().export(),session:session?{index:session.index,status:session.status,edits:session.edits,progress:session.progress}:null,performance:{samples:costs.length,mean:costs.length?costs.reduce((a,b)=>a+b,0)/costs.length:0,max:costs.length?Math.max(...costs):0},reducedMotion:renderer.reduced,quality:renderer.quality})});
selection();renderer.resize();updateHud();if(loadedProgress.error)status(loadedProgress.error);raf=requestAnimationFrame(frame);
})();
