import { BUILDINGS, GROUPS, RESOURCES, TECH, WEATHER, thermalState } from './data.mjs';
import { CAMPAIGN, TUTORIAL } from './campaign.mjs';
import { CENTER, clamp } from './world.mjs';
import { DAY_SECONDS, Settlement, STEP, dayClock } from './simulation.mjs';
import { View } from './renderer.mjs';
import { Saves, defaultProfile, recordProgress } from './storage.mjs';
import { Soundscape } from './audio.mjs';

const $=id=>document.getElementById(id);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const compact=matchMedia('(max-width: 850px)');
const titles={campaign:'Campaign',endless:'Endless Winter',sandbox:'Peaceful Sandbox',tutorial:'Field Training'};
const labels={operations:'Operations',build:'Construction',people:'Population',explore:'Expeditions',research:'Research',thermal:'Thermal network',inspect:'Inspector'};
const saveApi=new Saves({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)});
const profileLoad=saveApi.profile();
const profile=profileLoad.data??defaultProfile();
const audio=new Soundscape(profile);
const canvas=$('map'),dialog=$('dialog');
const savedCampaign=saveApi.load('campaign');
let game=new Settlement(savedCampaign.status==='ok'?{state:savedCampaign.data}:{});
let slot=0, speed=0, defaultEndlessDifficulty='Standard';
let panel='operations', panelOpen=false, group=GROUPS[0], branch='Heating';
let selection=null, placing=null, anchor=null, keyboardTile={...CENTER}, keyboardActive=false;
let usableSave=savedCampaign.status!=='invalid', confirmAction=null;
let frame=0, last=0, accumulator=0, lastRender=0, lastSave=0, toastTimer=0;
let seenEnd=false, destroyed=false, lastWarning='';
const controller=new AbortController();
const pointers=new Map();
let pointerMoved=false;
const view=new View(canvas,game);
const observer=new ResizeObserver(()=>view.resize());
observer.observe(canvas);
const fmt=(n,d=0)=>Number(n??0).toFixed(d).replace(/^-0(?=\.0*$|$)/,'0');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cost=values=>Object.entries(values).filter(([,n])=>n>0).map(([key,n])=>n+' '+RESOURCES[key][0]).join(' · ')||'No supplies';
const timeLabel=t=>'Day '+(Math.floor(t)+1)+' · '+dayClock(t);
const s=()=>game.state;
const current=()=>selection?.type==='building'?s().buildings.find(b=>b.id===selection.id):null;
const currentSite=()=>selection&&game.tile(selection.x,selection.y);
const sameButtonCache=new Map();
const button=(label,action,value='',classes='',disabled=false)=>'<button type="button" data-action="'+action+'" data-value="'+escape(value)+'"'+(classes?' class="'+classes+'"':'')+(disabled?' disabled':'')+'>'+label+'</button>';
const stat=(label,value)=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>';
const pill=(label)=>'<p class="callout">'+escape(label)+'</p>';
const stats=content=>'<dl class="stats">'+content+'</dl>';
const tab=(names,action,active)=>'<div class="tabs">'+names.map(name=>button(escape(name),action,name,name===active?'active':'')).join('')+'</div>';
const stRow=(b,field)=>b?.[field]??0;
function updateContent(node,html) {
  if (sameButtonCache.get(node)===html) return;
  sameButtonCache.set(node,html);
  const active=node.contains(document.activeElement)?document.activeElement:null;
  const focus=active?.closest('button[data-action]')?.dataset;
  const details=[...node.querySelectorAll('details')].map(detail=>detail.open);
  node.innerHTML=html;
  node.querySelectorAll('details').forEach((detail,i)=>{if (details[i]) detail.open=true;});
  if (focus) [...node.querySelectorAll('button[data-action]')].find(el=>el.dataset.action===focus.action&&el.dataset.value===focus.value)?.focus({preventScroll:true});
}
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent=message;$('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true;},3500);
}
function save(announce=false,replace=false) {
  if (!usableSave&&!replace) {if (announce) toast('The stored save is damaged. Use Settlements to explicitly replace it.');return false;}
  const ok=saveApi.save(s(),slot,replace);
  if (announce) toast(ok?'Settlement saved.':'The browser could not save this settlement.');
  return ok;
}
function saveProfile() {
  if (!saveApi.saveProfile(profile)) toast('Progress or settings could not be stored on this browser.');
}
function configurePanel(next,open=true) {
  if (panel!==next) $('panel-content').scrollTop=0;
  panel=next;panelOpen=open;
  render();
}
function loadGame(next,which=0,replacement=false) {
  const switching=next.mode!==s().mode||which!==slot;
  if (switching) {
    if (s().mode==='endless'&&recordProgress(profile,s())) saveProfile();
    save();
  }
  const data=saveApi.load(next.mode,which);
  usableSave=data.status!=='invalid'||replacement;
  game=new Settlement(next);slot=which;
  view.setGame(game);view.thermal=false;
  placing=null;anchor=null;selection=null;keyboardActive=false;keyboardTile={...CENTER};
  speed=0;seenEnd=false;lastWarning='';accumulator=0;
  configurePanel('operations',false);
  closeDialog();
  save(false,replacement);
  if (!usableSave) toast('The stored save is damaged and has been preserved.');
}
function resume(mode,which=0) {
  const stored=saveApi.load(mode,which);
  if (stored.status==='ok') loadGame({state:stored.data,mode},which);
  else if (stored.status==='invalid') confirmNew(mode,which);
}
const newOptions=(mode,chapter)=>({mode,chapter,seed:['endless','sandbox'].includes(mode)?Math.floor(Math.random()*2**32):undefined,
  options:mode==='endless'?{difficulty:defaultEndlessDifficulty}:{}});
function confirmNew(mode,which=0,chapter=0) {
  const stored=saveApi.load(mode,which);
  if (stored.status==='empty') {loadGame(newOptions(mode,chapter),which);return;}
  // A completed campaign can advance from its completion screen without a replacement warning.
  if (mode==='campaign'&&stored.data?.won&&chapter===stored.data.chapter+1) {
    loadGame(newOptions(mode,chapter),which,true);return;
  }
  confirmAction=()=>loadGame(newOptions(mode,chapter),which,true);
  showDialog('confirm');
}
function openModal(name) {
  if (name==='forecast') {s().stats.forecast=true;game.advanceTutorial();}
  showDialog(name);
  render();
}
function showDialog(name) {
  const titles={settlements:'Settlements',settings:'Settings',forecast:'Weather forecast',campaign:'Campaign scenarios',endless:'Endless Winter',sandbox:'Sandbox settlements',confirm:'Replace this settlement?',guide:'Field guide'};
  $('dialog-title').textContent=titles[name];
  $('dialog-content').innerHTML=dialogHTML(name);
  $('dialog-content').scrollTop=0;
  if (!dialog.open) dialog.showModal();
}
function closeDialog() {if (dialog.open) dialog.close();confirmAction=null;}
function journal() {
  return '<ul class="journal">'+s().logs.slice(0,9).map(log=>'<li class="'+log.kind+'"><time title="'+timeLabel(log.time)+'">'+dayClock(log.time)+'</time><span>'+escape(log.text)+'</span></li>').join('')+'</ul>';
}
function operations() {
  const state=s(), scenario=game.scenario;
  let content='';
  if (scenario) {
    const chapter=state.chapter;
    const chapterName=['THE FIRST WINTER','A GROWING SETTLEMENT','THE LONG WINTER'][Math.floor(chapter/5)];
    content='<p class="eyebrow">'+chapterName+' / '+String(chapter+1).padStart(2,'0')+'</p><h2>'+scenario.name+'</h2><p>'+scenario.objective+'</p>'+
      '<ul class="objectives">'+game.objectives().map(goal=>'<li class="'+(goal.done?'goal-done':'')+'"><div class="goal-line"><span>'+
        (goal.done?'✓ ':'')+goal.label+'</span><b>'+fmt(goal.value,goal.unit==='d'?2:0)+' / '+fmt(goal.target,goal.unit==='d'?2:0)+(goal.unit?' '+goal.unit:'')+
        '</b></div><progress aria-label="'+goal.label+'" value="'+clamp(goal.value,0,goal.target)+'" max="'+goal.target+'"></progress></li>').join('')+'</ul>'+
      '<details><summary>Scenario hint</summary><p>'+scenario.hint+'</p></details>';
    if (state.won) content+=pill(chapter===CAMPAIGN.length-1?'Campaign complete. All fifteen scenarios are available in Settlements.':'Scenario complete. The next scenario is available.')+
      (chapter<CAMPAIGN.length-1?button('Next scenario','new','campaign:0:'+(chapter+1),'primary'):'');
    content+='<div class="stack">'+button('Restart scenario','new','campaign:0:'+chapter)+'</div>';
  } else if (state.mode==='tutorial') {
    const currentStep=TUTORIAL[state.tutorial];
    content='<p class="eyebrow">FIELD TRAINING '+Math.min(state.tutorial+1,TUTORIAL.length)+' / '+TUTORIAL.length+'</p>'+
      (currentStep?'<h2>'+currentStep[0]+'</h2><p>'+currentStep[1]+'</p>':'<h2>Training complete</h2><p>Choose a mode from Settlements or keep building this camp.</p>')+
      button(currentStep?'Skip tutorial':'Choose a settlement','dialog','settlements');
  } else if (state.mode==='sandbox') {
    content='<p class="eyebrow">PEACEFUL SANDBOX · SLOT '+(slot+1)+'</p><h2>Make the valley yours</h2><p>Build at your own pace and adjust winter conditions in Settings.</p>'+
      button('Sandbox settings','dialog','settings');
  } else {
    content='<p class="eyebrow">ENDLESS WINTER · '+escape(state.options.difficulty.toUpperCase())+'</p><h2>Through the winter</h2>'+
      stats(stat('Current day',Math.floor(state.time)+1)+stat('Survival record','Day '+(Math.floor(Math.max(profile.record,state.time))+1))+stat('Winter severity',1+Math.floor(state.time/4)))+
      '<p>Keep your people warm, fed and housed as winter grows colder.</p>';
  }
  if (state.ended&&!state.won) content+=pill('The settlement has fallen.')+button('Open Settlements','dialog','settlements','primary');
  return content+'<h3>Settlement journal</h3>'+journal();
}
function buildMenu() {
  return tab(GROUPS,'group',group)+'<div class="card-list">'+Object.entries(BUILDINGS).filter(([,d])=>d.group===group).map(([kind,d])=>
    button('<span class="card-icon" aria-hidden="true">'+d.icon+'</span><span><b>'+d.name+'</b><small>'+d.help+'</small><span class="cost">'+
      (game.allows(kind)?cost(d.cost)+' · '+d.size+'×'+d.size:'Scenario '+d.tier+' unlock')+'</span></span>','build',kind,'card-choice',!game.allows(kind)||s().ended)).join('')+'</div>';
}
function workerButtons(target,workers,max) {
  const label=typeof target==='string'?target:target.kind?'building':'gather';
  return '<span class="adjust">'+button('<span aria-hidden="true">−</span><span class="sr">Remove worker from '+label+'</span>','assign',label+':-1','',workers<=0||s().ended)+
    '<b>'+workers+' / '+max+'</b>'+button('<span aria-hidden="true">+</span><span class="sr">Assign worker to '+label+'</span>','assign',label+':1','',workers>=max||game.available<=0||s().ended)+'</span>';
}
function people() {
  const state=s();
  const totalBeds=state.buildings.filter(b=>b.complete&&b.condition>0&&BUILDINGS[b.kind].beds)
    .reduce((sum,b)=>sum+BUILDINGS[b.kind].beds+b.level+(state.tech.includes('shelters')?2:0),0);
  return '<h2>The survivors</h2>'+stats(stat('Population',state.population)+stat('Available workers',game.available)+
    stat('Housed / beds',state.housed+' / '+totalBeds)+stat('Health',fmt(state.health)+'%')+stat('Rest',fmt(state.rest)+'%')+
    stat('Average warmth',fmt(state.warmth,1)+'°C')+stat('Daily food used',fmt(state.foodNeed??state.population*.66,1)))+
    '<h3>Settlement crews</h3><div class="counter">Construction'+workerButtons('builders',state.builders,6)+'</div>'+
    '<div class="counter">Maintenance'+workerButtons('maintenance',state.maintenance,6)+'</div>'+
    '<p class="muted">Assign production, medical and research workers in their building inspectors. Assign gathering workers directly to terrain.</p>'+
    '<details><summary>Daily resource flows</summary><p class="muted">Produced / used since the last simulation step.</p>'+
    stats(Object.entries(RESOURCES).map(([key,[name]])=>stat(name,'+'+fmt(game.lastFlow.produced[key],1)+' / −'+fmt(game.lastFlow.used[key],1))).join(''))+'</details>';
}
function inspect() {
  const b=current();
  if (!b) {
    const tile=currentSite();
    if (!tile) return '<p>Select a building or resource deposit on the map.</p>';
    const site=game.sites().find(location=>location.id===tile.site);
    if (site&&!s().explored.includes(site.id)) return '<h2>'+site.name+'</h2><p>Plan the expedition to this location.</p>'+button('Open expeditions','panel','explore','primary');
    const resources={forest:['Pine Stand','wood'],rock:['Rocky Deposit','stone'],coal:['Coal Seam','coal']};
    const definition=resources[tile.terrain];
    if (!definition) return '<h2>'+({snow:'Open Snow',ice:'Frozen Water',mountain:'Mountain'}[tile.terrain]??'Terrain')+'</h2><p>'+
      (tile.terrain==='snow'&&!tile.site?'Suitable for construction.':'Choose another tile for construction.')+'</p>';
    const gather=game.gatherAt(tile.x,tile.y);
    return '<p class="eyebrow">GATHERING SITE</p><h2>'+definition[0]+'</h2><p>Workers collect '+RESOURCES[definition[1]][0].toLowerCase()+
      (tile.terrain==='rock'?' and scrap metal':'')+'. Output falls during storms.</p><div class="counter">Workers'+workerButtons(gather??{},gather?.workers??0,3)+'</div>';
  }
  const d=BUILDINGS[b.kind], [temperature,color,sign]=thermalState(b.temp), connected=b.connected?'Connected':b.heat>0?'Local heat only':'Disconnected';
  const output=b.kind==='workshop'?'metal':b.kind==='medical'?'medicine':d.resource;
  const repairs=b.complete&&b.condition<99.95?button('Repair · '+cost(game.repairCost(b)),'repair','','',!game.canPay(game.repairCost(b))||s().ended):'';
  return '<p class="eyebrow">'+d.group.toUpperCase()+'</p><h2>'+d.name+'</h2><p>'+d.help+'</p>'+
    (b.complete?stats((d.infra?'':stat('Internal temperature','<span style="color:'+(b.temp<-12?'#acbdff':color)+'">'+sign+' '+fmt(b.temp,1)+'°C · '+temperature+'</span>'))+
      stat('Condition',fmt(b.condition)+'%'+(b.condition<=0?' · Broken':''))+
      (!d.infra&&!d.output?stat('Network',connected)+stat('Heat received / demand',fmt(b.heat,1)+' / '+fmt(b.demand,1)):'')+
      (d.beds?stat('Occupancy',stRow(b,'occupancy')+' / '+(d.beds+b.level+(s().tech.includes('shelters')?2:0))):'')+
      (output?stat('Production',fmt(b.rate,1)+' '+RESOURCES[output][0]+' / day'):'')+
      (d.output?stat('Fuel use',fmt(b.fuelRate,1)+' '+RESOURCES[b.actualFuel??'wood'][0]+' / day')+
        stat('Heat rating',fmt(d.output*(b.condition/100)*(1+b.level*.16)*(b.kind==='plant'&&s().tech.includes('plantPower')?1.25:1),1)+' units'):'')+
      (d.infra?stat('Rated flow',d.capacity+' units'):'')+
      (!d.infra?stat('Upgrade level',b.level+' / 2'):''))
      :pill('Under construction · '+Math.round((1-b.remaining/(d.infra?0.026:0.105*d.size))*100)+'%'))+
    (d.workers&&b.complete?'<div class="counter">Workers'+workerButtons(b,b.workers,d.workers)+'</div>':'')+
    '<div class="stack">'+(d.output?button(b.on?'Turn off':'Turn on','power','','',s().ended||!b.complete):'')+
    (d.output&&!d.radius?tab(['auto','coal','wood'],'fuel',b.fuel):'')+repairs+
    (b.complete&&game.tier>=4&&!d.infra&&b.level<2?button(game.upgradeNeedsWorkshop(b)?'Level 2 requires a staffed Workshop':'Upgrade · '+cost(game.upgradeCost(b)),'upgrade','','',s().ended||game.upgradeNeedsWorkshop(b)||!game.canPay(game.upgradeCost(b))||b.condition<=0):'')+
    button(b.complete?'Demolish and salvage':'Cancel construction','demolish','','danger',s().ended)+'</div>';
}
function explore() {
  const state=s(), expedition=state.expedition;
  const active=expedition?game.sites().find(site=>site.id===expedition.id):null;
  return '<h2>Beyond the clearing</h2><p>Send a crew with food and equipment. Severe weather delays return and can injure the team.</p>'+
    (expedition?'<p class="callout">'+(expedition.recall?'Returning from ':'En route to ')+active.name+' · '+fmt(expedition.remaining,2)+' days remaining</p>'+
      button('Recall team','recall','','',expedition.recall):'')+
    '<div class="card-list">'+game.sites().map(site=>{
      const issue=game.expeditionIssue(site), done=state.explored.includes(site.id);
      const reward=cost(site.rewards)+(site.people?' · '+site.people+' survivors':'')+(site.equipment?' · equipment':'')+(site.tech?' · technology':'');
      return '<article class="route"><h3>'+site.name+'</h3><p class="muted">'+site.crew+' workers · '+site.days+' days · '+cost({food:site.food,metal:site.metal})+'</p><p class="cost">Expected · '+reward+'</p>'+
        (done?'<p class="muted">✓ Explored</p>':button(issue||'Dispatch crew','send',site.id,'',Boolean(issue)||state.ended))+button('Locate on map','locate',site.id)+'</article>';
    }).join('')+'</div>';
}
function technologies() {
  const state=s();
  return '<h2>Research</h2>'+tab(Object.keys(TECH),'branch',branch)+
    (!game.staff('research')?pill('A staffed Research Station is required. Open Build → Technology.'):'')+
    (state.project?pill(TECH[state.project.branch][state.project.index][1]+' · '+fmt(state.project.remaining,2)+' research days remaining'):'')+
    '<div class="card-list">'+TECH[branch].map(([id,name,prices,benefit],index)=>{
      const done=state.tech.includes(id),locked=index>0&&!state.tech.includes(TECH[branch][index-1][0]);
      return button('<span class="card-icon" aria-hidden="true">'+(done?'✓':'⌬')+'</span><span><b>'+name+'</b><small>'+benefit+'</small><span class="cost">'+
        (done?'Researched':locked?'Requires previous research':cost(prices))+'</span></span>','research',index,'card-choice',
        done||locked||state.ended||state.project||!game.staff('research')||!game.canPay(prices));
    }).join('')+'</div>';
}
function thermalPanel() {
  const thermal=s().thermal;
  return '<h2>Heat distribution</h2><p>Orange lines carry heat. Blue lines are idle. Red lines have reached their flow limit.</p>'+
    stats(stat('Available output',fmt(thermal.capacity,1))+stat('Output in use',fmt(thermal.used,1))+
      stat('Building demand',fmt(thermal.demand,1))+stat('Overloaded sections',thermal.overloaded)+
      stat('Disconnected buildings',thermal.connections.filter(b=>!b.connected).length))+
    '<h3>Temperature states</h3><div class="legend">'+[[-20,'Below −12°C'],[-10,'−12 to −5°C'],[0,'−5 to 2°C'],[5,'2 to 10°C'],[16,'10 to 21°C'],[24,'Above 21°C']]
      .map(([temp,range])=>{const [name,color,icon]=thermalState(temp);return '<span style="color:'+color+'">'+icon+'</span><span>'+name+' · '+range+'</span>';}).join('')+
    '</div><p class="muted">Campfires supply direct warmth. Generators and plants require adjacent pipes, junctions or relays. Dots beside a reading mark buildings without a network connection.</p>';
}
function modeCard(title,description,action,value) {
  return button('<b>'+title+'</b><small>'+description+'</small>',action,value);
}
function settlementSlot(mode,which=0) {
  const stored=saveApi.load(mode,which), labels=mode==='sandbox'?'Slot '+(which+1):titles[mode];
  const date=stored.data?timeLabel(stored.data.time):stored.status==='invalid'?'Save could not be read':'Empty';
  return '<article class="route"><h3>'+labels+' <small>· '+date+'</small></h3>'+
    (stored.status==='ok'?button('Continue','resume',mode+':'+which,'primary'):'')+
    button(stored.status==='ok'?'Start over':stored.status==='invalid'?'Replace damaged save':'Start settlement','new',mode+':'+which)+'</article>';
}
function dialogHTML(name) {
  switch (name) {
    case 'settlements': return '<div class="modes">'+
      modeCard('Campaign',profile.completed.length+' of 15 scenarios completed','dialog','campaign')+
      modeCard('Endless Winter','Best · Day '+(Math.floor(profile.record)+1),'dialog','endless')+
      modeCard('Peaceful Sandbox','Three independent settlement slots','dialog','sandbox')+
      modeCard('Field Training','Learn the basics in nine steps','training','')+'</div>'+
      '<div class="stack">'+button('Save current settlement','save')+button('Field guide and controls','dialog','guide')+'</div>';
    case 'campaign': {
      const stored=saveApi.load('campaign');
      return (stored.status==='ok'?button('Continue · '+CAMPAIGN[stored.data.chapter].name,'resume','campaign:0','primary'):'')+
        '<div class="stack">'+CAMPAIGN.map((item,i)=>button(String(i+1).padStart(2,'0')+' · '+item.name+
          (profile.completed.includes(i)?' ✓':''),'new','campaign:0:'+i,'',i>profile.unlocked)).join('')+'</div>';
    }
    case 'endless': return '<div class="settings"><label>New settlement difficulty<select id="difficulty" data-setting="difficulty">'+
      ['Gentle','Standard','Harsh'].map(value=>'<option'+(value===defaultEndlessDifficulty?' selected':'')+'>'+value+'</option>').join('')+
      '</select></label></div>'+settlementSlot('endless');
    case 'sandbox': return [0,1,2].map(which=>settlementSlot('sandbox',which)).join('');
    case 'confirm': return '<p>Starting fresh replaces the selected slot. Campaign unlocks and survival records are kept.</p><div class="button-row">'+
      button('Replace settlement','confirm','','danger')+button('Cancel','close-dialog')+'</div>';
    case 'forecast': return '<p>Wind increases heat loss. Snow and winds slow outdoor work. Severe storms can delay expeditions.</p>'+
      stats(stat('Current conditions',WEATHER[s().weather].name+' · '+fmt(s().outdoor)+'°C')+
        stat('Wind / snowfall',fmt(WEATHER[s().weather].wind*100)+'% / '+fmt(WEATHER[s().weather].snow*100)+'%')+
        game.forecast().map(point=>stat(timeLabel(point.time),WEATHER[point.kind].name+' · '+(point.accurate?'':'≈')+fmt(point.outdoor)+'°C')).join(''))+
      '<p class="muted">Staff a Weather Observatory to see farther ahead and improve temperature estimates.</p>';
    case 'settings': return '<div class="settings">'+
      '<label>Music volume<input type="range" min="0" max="100" data-setting="music" value="'+Math.round(profile.music*100)+'"></label>'+
      '<label>Effects volume<input type="range" min="0" max="100" data-setting="effects" value="'+Math.round(profile.effects*100)+'"></label>'+
      '<label>Mute audio<input type="checkbox" data-setting="muted" '+(profile.muted?'checked':'')+'></label>'+
      '<label>Reduce animation<input type="checkbox" data-setting="lowMotion" '+(profile.lowMotion?'checked':'')+'></label>'+
      (s().mode==='sandbox'?'<h3>Sandbox climate and rules</h3><label>Base temperature <strong id="sandbox-temp">'+s().options.temperature+'°C</strong>'+
        '<input type="range" min="-42" max="12" data-setting="temperature" value="'+s().options.temperature+'"></label>'+
        '<label>Weather<select data-setting="weather">'+Object.entries(WEATHER).map(([kind,weather])=>'<option value="'+kind+'"'+
          (kind===s().options.weather?' selected':'')+'>'+weather.name+'</option>').join('')+'</select></label>'+
        '<label>Unlimited resources<input type="checkbox" data-setting="free" '+(s().options.free?'checked':'')+'></label>'+
        '<label>Disasters and population losses<input type="checkbox" data-setting="disasters" '+(s().options.disasters?'checked':'')+'></label>':'')+'</div>';
    case 'guide': return '<p>Drag to pan and scroll or pinch to zoom. Tap a tile to inspect it. Choose a build tool, select a tile and confirm placement.</p>'+
      '<p>On the map, use W A S D to pan, arrow keys to move the tile cursor, Enter to inspect, and + or − to zoom. Space pauses or resumes. Escape cancels placement.</p>'+
      '<p>Unstaffed production buildings are idle. Campfires warm nearby buildings. Generators and plants need pipes to carry heat to their neighbors.</p>'+
      '<div class="button-row">'+button('Start or replay Field Training','training','replay','primary')+button('Settlements','dialog','settlements')+'</div>';
    default: return '';
  }
}
function syncTargets() {
  view.selection=current()??(selection?.type==='tile'?selection:keyboardActive?keyboardTile:null);
  view.lowMotion=profile.lowMotion||reducedMotion.matches;
  const isOpen=panelOpen||( panel!==null&&!compact.matches);
  $('panel').hidden=!isOpen;
  $('panel').classList.toggle('open',isOpen&&panelOpen);
  $('stage').classList.toggle('full',!isOpen);
  canvas.classList.toggle('placing',Boolean(placing));
}
function render() {
  const state=s(), weather=WEATHER[state.weather], mobile=compact.matches;
  $('day').textContent='Day '+(Math.floor(state.time)+1);
  $('clock').textContent=dayClock(state.time);
  $('temperature').textContent=fmt(state.outdoor)+'°C';
  $('weather').textContent=weather.name;
  $('map-mode').textContent=game.scenario?game.scenario.name:titles[state.mode]+(state.mode==='endless'?' · Winter '+(1+Math.floor(state.time/4)):'');
  updateContent($('resources'),Object.entries(RESOURCES).map(([key,[name,glyph]])=>{
    const rate=game.lastRates[key], value=state.resources[key], rateText=Math.abs(rate)>0.05?(rate>0?'+':'')+fmt(rate,1):'·';
    return '<div class="resource" title="'+name+' · '+fmt(value,1)+' / '+game.capacity+' · '+fmt(rate,1)+' net per day"><div class="label">'+
      '<span class="glyph" aria-hidden="true">'+glyph+'</span>'+name+'</div><div class="quantity">'+(state.options.free?'∞':fmt(value))+
      '<span class="rate '+(rate>0.05?'positive':rate<-.05?'negative':'')+'">'+rateText+'</span></div></div>';
  }).join('')+'<div class="resource" title="'+state.housed+' sheltered of '+state.population+' survivors"><div class="label"><span class="glyph" aria-hidden="true">♟</span>'+
    (mobile?'People':'Survivors')+'</div><div class="quantity">'+state.population+' <span class="rate">'+game.available+' free</span></div></div>');
  const warning=(state.won?['Scenario complete']:state.ended?['Settlement lost']:state.warnings).slice(0,mobile?2:4).join('|');
  if (warning!==lastWarning) {
    $('warnings').innerHTML=warning?warning.split('|').map(value=>'<span>'+escape(value)+'</span>').join(''):'';
    lastWarning=warning;
  }
  $('map-note').textContent=placing?'Choose a tile to preview the footprint':speed===0?
    'Paused · Start time when ready':view.thermal?'Thermal view · Select a building to inspect':'Drag to pan · '+(mobile?'Pinch':'Scroll')+' to zoom';
  $('panel-label').textContent=labels[panel]??'Operations';
  const panels={operations,build:buildMenu,inspect,people,explore,research:technologies,thermal:thermalPanel};
  if (panels[panel]&&(panelOpen||!mobile)) updateContent($('panel-content'),panels[panel]());
  const build=placing&&BUILDINGS[placing];
  $('placement').hidden=!build;
  if (build) {
    const issue=anchor?game.placement(placing,anchor.x,anchor.y):'Select a map tile';
    updateContent($('placement'),'<strong>'+build.name+' · '+build.size+'×'+build.size+'</strong><small>'+cost(build.cost)+(issue?' · '+issue:'')+
      '</small><div>'+button('Place building','place','','primary',Boolean(issue))+button('Cancel','cancel-place')+'</div>');
  }
  for (const element of document.querySelectorAll('[data-action="speed"],.tools [data-action]')) {
    const {action,value}=element.dataset;
    const selected=action==='speed'?Number(value)===speed:action==='thermal'?view.thermal:value===panel&&(!mobile||panelOpen);
    element.setAttribute('aria-pressed',String(selected));
    if (action==='speed') element.disabled=state.ended&&Number(value)>0;
  }
  syncTargets();
}
function applyChange() {game.advanceTutorial();game.updateWarnings();render();}
function cancelPlace(restore=false) {
  placing=null;anchor=null;view.cursor=null;
  if (restore) configurePanel('build',true);
  else render();
}
function chooseTile(x,y) {
  const tile=game.tile(x,y);
  if (!tile) return;
  if (placing) {anchor={x,y};view.cursor={x,y,kind:placing};render();return;}
  const b=game.at(x,y);
  selection=b?{type:'building',id:b.id}:{type:'tile',x,y};
  configurePanel('inspect');
}
function toggleThermal(force) {
  view.thermal=force??!view.thermal;
  if (view.thermal) {s().stats.overlay=true;configurePanel('thermal');}
  else if (panel==='thermal') configurePanel('operations',false);
  game.advanceTutorial();
}
function action(id,value) {
  const state=s(), b=current();
  const [mode,which='0',chapter='0']=value.split(':');
  switch (id) {
    case 'dialog': openModal(value); break;
    case 'close-dialog': closeDialog(); break;
    case 'confirm': { const fn=confirmAction;confirmAction=null;fn?.();break; }
    case 'save': save(true);break;
    case 'resume': resume(mode,Number(which));break;
    case 'new': confirmNew(mode,Number(which),Number(chapter));break;
    case 'training': {
      const stored=saveApi.load('tutorial');
      if (value!=='replay'&&stored.status==='ok'&&stored.data.tutorial<TUTORIAL.length) resume('tutorial');
      else confirmNew('tutorial');
      break;
    }
    case 'panel': {
      if (placing) cancelPlace();
      if (compact.matches&&panel===value&&panelOpen) configurePanel('operations',false);
      else configurePanel(value);
      break;
    }
    case 'close-panel': panelOpen=false;panel=compact.matches?'operations':null;break;
    case 'thermal': toggleThermal();break;
    case 'speed': {
      speed=state.ended?0:Number(value);
      if (speed===0) save();
      break;
    }
    case 'zoom': view.zoomAt(Number(value),view.width/2,view.height*.52);break;
    case 'center': view.panX=0;view.panY=0;view.zoom=1;break;
    case 'group': group=value;break;
    case 'branch': branch=value;break;
    case 'build':
      placing=value;anchor=null;view.cursor=null;
      if (compact.matches) panelOpen=false;
      break;
    case 'place': {
      if (placing&&anchor) {
        const built=game.construct(placing,anchor.x,anchor.y);
        if (built) {
          audio.build();cancelPlace();
          selection={type:'building',id:built.id};
          configurePanel('inspect',!compact.matches);
        } else toast(game.placement(placing,anchor.x,anchor.y)||'Construction unavailable.');
      }
      break;
    }
    case 'cancel-place': cancelPlace(true);break;
    case 'assign': {
      const target=mode==='building'?b:mode==='gather'?game.gatherAt(selection.x,selection.y,true):mode;
      game.assign(target,Number(which));
      break;
    }
    case 'fuel': if (b&&!state.ended) {b.fuel=value;game.measure();} break;
    case 'power': if (b&&!state.ended) {b.on=!b.on;game.measure();} break;
    case 'repair': if (b&&game.repair(b)) audio.build();break;
    case 'upgrade': if (b&&game.upgrade(b)) audio.build();break;
    case 'demolish':
      if (b&&game.demolish(b)) {selection={type:'tile',x:b.x,y:b.y};audio.build();}
      break;
    case 'research': game.research(branch,Number(value));break;
    case 'send': if (game.send(value)) toast('Expedition dispatched.');break;
    case 'recall': game.recall();break;
    case 'locate': {
      const site=game.sites().find(item=>item.id===value);
      if (site) {
        const x=CENTER.x+site.x,y=CENTER.y+site.y,p=view.location(x,y);
        view.pan(view.width/2-p.x,view.height*.52-p.y);
        selection={type:'tile',x,y};
        configurePanel('inspect',!compact.matches);
      }
      break;
    }
  }
  applyChange();
}
function changeSetting(input) {
  const key=input.dataset.setting;
  if (!key) return;
  if (['music','effects','muted','lowMotion'].includes(key)) {
    profile[key]=input.type==='checkbox'?input.checked:Number(input.value)/100;
    saveProfile();
  } else if (key==='difficulty') defaultEndlessDifficulty=input.value;
  else if (s().mode==='sandbox') {
    s().options[key]=input.type==='checkbox'?input.checked:input.type==='range'?Number(input.value):input.value;
    if (key==='temperature') $('sandbox-temp').textContent=input.value+'°C';
    game.weatherAt(s().time);game.measure();applyChange();save();
  }
}
function listen(target,type,handler,options={}) {
  target.addEventListener(type,handler,{...options,signal:controller.signal});
}
listen(document,'click',event=>{
  const control=event.target.closest('[data-action]');
  if (!control||control.disabled) return;
  audio.start();
  action(control.dataset.action,control.dataset.value??'');
});
listen(document,'change',event=>changeSetting(event.target));
listen(document,'input',event=>{
  if (event.target.type==='range') changeSetting(event.target);
});
listen(dialog,'cancel',()=>{confirmAction=null;});
listen(compact,'change',render);
listen(document,'visibilitychange',()=>{
  last=0;accumulator=0;
  if (document.hidden) {save();audio.tick(s(),WEATHER[s().weather],false);}
});
listen(window,'storage',event=>{
  if (!event.key?.endsWith(':'+saveApi.key(s().mode,slot))) return;
  usableSave=false;speed=0;
  toast('This slot changed in another tab. Resume it in Settlements before saving here.');
  render();
});

function point(event) {
  const rect=canvas.getBoundingClientRect();
  return {x:event.clientX-rect.left,y:event.clientY-rect.top};
}
const spread=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
listen(canvas,'pointerdown',event=>{
  if (event.button!==0&&event.pointerType==='mouse') return;
  canvas.setPointerCapture(event.pointerId);
  if (!pointers.size) pointerMoved=false;
  pointers.set(event.pointerId,{...point(event),start:point(event)});
  if (pointers.size>1) pointerMoved=true;
  audio.start();
});
listen(canvas,'pointermove',event=>{
  const next=point(event),previous=pointers.get(event.pointerId);
  if (previous) {
    const other=[...pointers].find(([id])=>id!==event.pointerId)?.[1];
    if (other) {
      const from=middle(previous,other),to=middle(next,other);
      view.zoomAt(spread(next,other)/Math.max(6,spread(previous,other)),from.x,from.y);
      view.pan(to.x-from.x,to.y-from.y);
    } else if (pointerMoved||spread(next,previous.start)>6) {
      pointerMoved=true;view.pan(next.x-previous.x,next.y-previous.y);
      canvas.classList.add('dragging');
    }
    pointers.set(event.pointerId,{...next,start:previous.start});
  } else if (placing&&!anchor&&event.pointerType==='mouse') {
    view.cursor={...view.grid(next.x,next.y),kind:placing};
  }
});
function endPointer(event,cancelled=false) {
  if (!pointers.has(event.pointerId)) return;
  if (!cancelled&&!pointerMoved&&pointers.size===1) {
    const p=point(event),tile=placing?view.grid(p.x,p.y):view.pick(p.x,p.y);
    keyboardTile=tile;keyboardActive=false;
    chooseTile(tile.x,tile.y);
  }
  pointers.delete(event.pointerId);
  if (!pointers.size) canvas.classList.remove('dragging');
}
listen(canvas,'pointerup',event=>endPointer(event));
listen(canvas,'pointercancel',event=>endPointer(event,true));
listen(canvas,'lostpointercapture',event=>endPointer(event,true));
listen(canvas,'wheel',event=>{
  event.preventDefault();const p=point(event);
  view.zoomAt(Math.exp(clamp(-event.deltaY*0.0016,-0.4,0.4)),p.x,p.y);
},{passive:false});
listen(document,'keydown',event=>{
  if (dialog.open||event.target.closest('input,select,textarea,summary')) return;
  const key=event.key;
  if (key==='Escape'&&placing) {cancelPlace(true);return;}
  if (key===' '&&!event.target.closest('button,a')) {event.preventDefault();action('speed',speed?'0':'1');return;}
  if (event.target!==canvas) return;
  const moves={w:[0,24],a:[24,0],s:[0,-24],d:[-24,0]};
  const tiles={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if (moves[key.toLowerCase()]) view.pan(...moves[key.toLowerCase()]);
  else if (tiles[key]) {
    const [dx,dy]=tiles[key];
    const next=game.tile(keyboardTile.x+dx,keyboardTile.y+dy);
    if (next) {
      keyboardTile={x:next.x,y:next.y};
      keyboardActive=true;
      if (placing) chooseTile(next.x,next.y);
      else selection=null;
      const p=view.location(next.x,next.y);
      if (p.x<25||p.x>view.width-25||p.y<35||p.y>view.height-35) view.pan(view.width/2-p.x,view.height*.52-p.y);
      applyChange();
    }
  } else if (key==='Enter') chooseTile(keyboardTile.x,keyboardTile.y);
  else if (key==='+'||key==='='||key==='-') action('zoom',key==='-'?'0.82':'1.22');
  else return;
  event.preventDefault();
});

function finish() {
  const state=s();
  if (seenEnd) return;
  seenEnd=true;speed=0;
  if (recordProgress(profile,state)) saveProfile();
  if (state.won) toast('Scenario complete.');
  configurePanel('operations',true);save();
}
function tick(now) {
  frame=requestAnimationFrame(tick);
  if (document.hidden) return;
  const dt=last?Math.min((now-last)/1000,0.15):0;
  last=now;
  if (!dialog.open && speed>0 && !s().ended) {
    accumulator+=dt*speed/DAY_SECONDS;
    while (accumulator>=STEP&&!s().ended) {game.step();accumulator-=STEP;}
  }
  if (s().ended) finish();
  view.draw(now/1000);
  if (now-lastRender>230) {
    render();
    audio.tick(s(),WEATHER[s().weather]);
    lastRender=now;
  }
  if (now-lastSave>7000&&speed>0&&!dialog.open) {
    if (s().mode==='endless'&&recordProgress(profile,s())) saveProfile();
    save();lastSave=now;
  }
}
listen(window,'pagehide',event=>{
  if (s().mode==='endless'&&recordProgress(profile,s())) saveProfile();
  save();
  if (event.persisted||destroyed) return;
  destroyed=true;cancelAnimationFrame(frame);clearTimeout(toastTimer);
  observer.disconnect();controller.abort();audio.close()?.catch(()=>{});
});
if (profileLoad.status==='invalid'||savedCampaign.status==='invalid') toast('A stored save could not be read. Existing data was preserved.');
applyChange();
frame=requestAnimationFrame(tick);
