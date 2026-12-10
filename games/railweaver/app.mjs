import { MODES, LOCOS, STOCK, TOOLS, INDUSTRIES, MISSIONS, CHAPTERS, STAGES, WEATHER, RESEARCH, STEP, xy } from './data.mjs';
import {
  newGame, step, serialize, deserialize, planTrack, buildTrack, planPlacement, place, changeSwitch, railDegree,
  buyTrain, setService, retireTrain, wagonFor, capacity, cargoAccepted, cargoOffered, townNeeds,
  season, companyLevel, objectives, money, upgrade, siteAt, trafficWarning, trainCars, findPath, signalState,
} from './simulation.mjs';
import { RailwayView } from './render.mjs';
import { RailwayAudio } from './audio.mjs';

const $ = id => document.getElementById(id);
const game=$('game'), world=$('world'), canvas=$('landscape'), map=$('minimap'), dialog=$('result');
const view=new RailwayView(canvas,map);
const audio=new RailwayAudio();
const listeners=new AbortController();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const storagePrefix='forge-arcade.railweaver.';
const defaults={ music:0, effects:.45, traffic:false, minimap:true };
const get=key=>localStorage.getItem(storagePrefix+key);
const put=(key,value)=>localStorage.setItem(storagePrefix+key,value);
let settings={ ...defaults }, model, stateError='';
let storedMode='campaign';
try {
  const saved=JSON.parse(get('settings') ?? '{}');
  for (const k of ['music','effects']) if (Number.isFinite(saved[k])) settings[k]=Math.min(1,Math.max(0,saved[k]));
  for (const k of ['traffic','minimap']) if (typeof saved[k]==='boolean') settings[k]=saved[k];
  storedMode=Object.hasOwn(MODES,get('mode') ?? '') ? get('mode') : 'campaign';
} catch { stateError='Local settings could not be read. Defaults restored.'; }
const mobile=matchMedia('(max-width: 530px), (orientation: landscape) and (max-height: 500px)');
const ui={
  tool:'inspect', anchor:null, hover:null, pending:null, preview:null, detail:'forest', panel:null, site:null, tile:null,
  train:null, follow:null, clean:false, traffic:settings.traffic, missionOpen:!mobile.matches,
  missionHint:false, targets:new Set(), mini:settings.minimap && !mobile.matches,
};
let applicant=null, missionKey='', toolMessage='', toastTimeout, celebrationTimeout, storageNotice=false;
const iconPaths={
  train:'<rect x="5" y="3" width="14" height="15" rx="4"/><path d="M5 11h14M9 18l-3 3m9-3 3 3M8 14h.01m8 0h.01M12 4v7"/>',
  coins:'<ellipse cx="11" cy="6" rx="7" ry="3"/><path d="M4 6v5c0 4 14 4 14 0V6M4 11v5c0 4 14 4 14 0v-5m2-1c2 2 1 4 0 5v4"/>',
  people:'<circle cx="10" cy="7" r="3"/><path d="M4 20v-3a6 6 0 0 1 12 0v3m2-10a3 3 0 0 0 0-6m0 10c2 0 3 2 3 4v2"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2m10-10 2-2"/>',
  flag:'<path d="M5 22V3m0 1c5-4 9 3 15 0v11c-6 3-10-4-15 0"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="3"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3-.5 3-2 1-3-.7-1.6 3 2.1 2v2.3l-2 2 1.6 3 3-.8 2 1 .4 3h3.7l.5-3 2-1 3 .8 1.6-3-2.2-2v-2.3l2.1-2-1.6-3-3 .7-2-1-.5-3Z"/>',
  map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
  focus:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="3"/>',
  camera:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="m8 7 2-3h4l2 3"/><circle cx="12" cy="13" r="3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', minus:'<path d="M5 12h14"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>', down:'<path d="m6 9 6 6 6-6"/>', up:'<path d="m6 15 6-6 6 6"/>',
  route:'<circle cx="5" cy="18" r="2.3"/><circle cx="19" cy="6" r="2.3"/><path d="M7 18h9c6 0 6-6 0-6H8c-6 0-6-6 0-6h9"/>',
  factory:'<path d="M3 21V10l6 4v-4l6 4V4h4l2 17H3Zm4-4h1m3 0h1m3 0h1"/>',
  flask:'<path d="M9 3h6m-5 0v7L4 19a1.5 1.5 0 0 0 1 2h14a1.5 1.5 0 0 0 1-2l-6-9V3M7 15h10"/>',
  inspect:'<circle cx="10" cy="10" r="5"/><path d="m14 14 6 6"/>',
  track:'<path d="M6 21 15 3m-6 18 9-18M6 17h6M8 13h6m-4-4h6m-4-4h6"/>',
  curve:'<path d="M3 19c0-9 6-15 17-15M3 22C3 12 10 7 20 7M4 15l4 2m-2-6 4 2m-1-5 4 2m1-4 2 3"/>',
  bridge:'<path d="M2 17h20M3 17V8h18v9M3 9l6 8 6-8 6 8M5 20h2m4 0h2m4 0h2"/>',
  tunnel:'<path d="M3 21V11a9 9 0 0 1 18 0v10H3Zm4 0v-8a5 5 0 0 1 10 0v8"/>',
  station:'<path d="m3 10 9-7 9 7M5 9v11h14V9m-8 11v-6h3v6M2 20h20"/>',
  switch:'<path d="M5 21c8-2 9-6 9-12V3m0 7c0 4 4 6 7 7M17 4l-3-2-3 2"/>',
  signal:'<path d="M12 15v6m-4 0h8"/><rect x="8" y="3" width="8" height="12" rx="3"/><path d="M12 7h.01m0 4h.01"/>',
  electric:'<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
  building:'<path d="m3 11 9-8 9 8M5 10v11h14V10m-9 11v-7h4v7"/>',
  industry:'<path d="M3 21V10l6 4v-4l6 4V4h4l2 17H3Zm4-4h1m3 0h1m3 0h1"/>',
  decor:'<path d="m12 2-6 8h3l-4 6h5v5h4v-5h5l-4-6h3l-6-8Z"/>',
  terrain:'<path d="m2 17 7-11 4 7 3-4 6 8H2Z"/>', demolish:'<path d="m5 6 4-3 8 7-4 4-8-8Zm9 7 6 7M2 21h10"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] ?? ''}</svg>`;
function icons(where=document) { where.querySelectorAll('[data-icon]').forEach(i=>{ i.innerHTML=icon(i.dataset.icon); }); }
const esc = text => String(text ?? '').replace(/[&<>"']/g, char=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]));
const credits = n=>money(n)+' cr';
const option=(value,label,selected)=>`<option value="${esc(value)}"${value===selected?' selected':''}>${esc(label)}</option>`;
const button=(label,action,style='secondary',arg='',disabled=false)=>`<button type="button" class="${style}" data-action="${action}" data-arg="${esc(arg)}"${disabled?' disabled':''}>${esc(label)}</button>`;
const details=(title,body)=>`<details class="details"><summary>${esc(title)}</summary>${body}</details>`;
const list=items=>`<div class="list">${items.join('')}</div>`;
const data=rows=>`<dl class="data">${rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const select=(id,label,options)=>`<label>${esc(label)}<select id="${id}">${options}</select></label>`;
function notify(message) {
  clearTimeout(toastTimeout);
  const el=$('toast');
  el.textContent=message;
  el.hidden=false;
  toastTimeout=setTimeout(()=>{ el.hidden=true; },4300);
}
function persist(quiet=true) {
  try {
    put(model.mode,serialize(model));
    put('mode',model.mode);
    put('settings',JSON.stringify(settings));
    if (!quiet) notify('Game saved on this device.');
  } catch {
    if (!storageNotice || !quiet) notify('Browser storage is unavailable or full. This session remains playable.');
    storageNotice=true;
  }
}
function loadMode(mode) {
  try {
    const saved=get(mode);
    if (saved) return deserialize(saved,mode);
  } catch {
    stateError='The railway save could not be loaded. A fresh map was opened.';
  }
  return newGame(mode);
}
function resetCamera() {
  view.resize();
  view.fit(model);
}
function changeGame(next) {
  model=next;
  ui.panel=null; ui.site=null; ui.tile=null; ui.train=null; ui.follow=null; ui.clean=false; ui.beforeCinema=null;
  ui.missionHint=false; applicant=null; toolMessage='';
  missionKey='';
  if (dialog.open) dialog.close();
  chooseTool('inspect');
  view.signature='';
  resetCamera();
  refresh();
  seenComplete=model.complete;
  persist();
  if (stateError) { notify(stateError); stateError=''; }
}
function openMode(mode) {
  if (!Object.hasOwn(MODES,mode)) return;
  persist();
  changeGame(mode===model.mode ? model : loadMode(mode));
}
function openMission(index) {
  if (!MISSIONS[index] || (index>0 && !model.progress.includes(index-1) && !model.progress.includes(index))) return;
  changeGame(newGame('campaign','Alder Valley',index,model.progress));
}
function updateHud() {
  $('funds').textContent=model.mode==='sandbox'?'Unlimited':credits(model.funds);
  $('population').textContent=money(Object.values(model.sites).reduce((sum,s)=>sum+Math.floor(s.population),0));
  $('season').textContent=season(model);
  $('weather').textContent=model.weatherOn?model.weather:'Weather off';
  $('level').textContent='Level '+companyLevel(model);
  $('region').textContent=model.seedText;
  $('mode-name').textContent=MODES[model.mode];
  document.querySelectorAll('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.speed)===model.motion));
}
function objectivesMarkup(checks) {
  return `<div class="goals">${checks.map((o,i)=>`<div class="goal"><div class="goal-line"><span>${esc(o.label)}</span><span data-count="${i}">${Math.min(o.value,o.target)} / ${o.target}</span></div><progress aria-label="${esc(o.label)}" max="${o.target}" value="${Math.min(o.value,o.target)}" data-goal="${i}"></progress></div>`).join('')}</div>`;
}
function hint(mission) {
  if (mission.index===0) return 'With Track selected, connect the existing rails between Alderwick and Brindle. Tap either station as the first endpoint and the other as the second, then confirm. R01 will depart as soon as passengers are waiting.';
  const req=mission.services[0];
  const msgs=[`Connect ${model.sites[req.from].name} to ${model.sites[req.to].name}. The starter train is assigned to this service.`];
  if (mission.works.bridge) msgs.push('Use Bridge from the last dry tile to the first dry tile across the river, then connect both ends with ordinary track.');
  if (mission.works.tunnel) msgs.push('From Highfell, tunnel east across the three rock tiles. Finish the dry section with ordinary track.');
  if (mission.works.loop) msgs.push('Between Brindle and the west riverbank, build a parallel rail and join it back to the main line at each end.');
  if (mission.works.electric) msgs.push('Electrify every edge of one service using the Electrify tool before commissioning Electric Express.');
  if (mission.works.switch) msgs.push('Install switches where three lines meet. Automatic switches follow the reserved train path.');
  if (mission.works.signal) msgs.push('Install signals on rail nodes and use the traffic overlay to watch reserves clear.');
  if (mission.works.curve) msgs.push('Use the Curve tool on new sections between Millhaven and the coast.');
  if (mission.services.length>1) msgs.push('Add the other services in Routes. Supply processing plants in the order the objectives list their inputs.');
  return msgs.join(' ');
}
function renderMission(force=false) {
  const checks=objectives(model);
  const mission=MISSIONS[model.missionIndex];
  ui.targets=new Set(checks.filter(o=>o.site && o.value<o.target).map(o=>o.site));
  if (model.mode==='campaign' && !model.complete) for (const r of mission.services) ui.targets.add(r.from);
  const key=`${model.mode}/${model.missionIndex}/${ui.missionOpen}/${ui.missionHint}/${model.complete}/${model.motion}`;
  const el=$('mission');
  if (force || key!==missionKey) {
    missionKey=key;
    const title=model.mode==='campaign' ? `Chapter ${['I','II','III','IV','V'][Math.floor(mission.index/5)]} · ${CHAPTERS[Math.floor(mission.index/5)]}` : MODES[model.mode];
    const banner=`<button type="button" class="mission-banner" data-action="mission-toggle" aria-expanded="${ui.missionOpen}"><span class="chapter">${icon('flag')}${esc(!ui.missionOpen&&model.mode==='campaign'?mission.name:title)}</span>${icon(ui.missionOpen?'up':'down')}</button>`;
    let content='';
    if (model.mode==='campaign') {
      const intro=mission.index===0 ? 'Connect Alderwick and Brindle and carry the valley’s first passengers.' : 'Build the lines and schedule services to meet the chapter objectives.';
      content=`<h2>${esc(mission.name)}</h2><p>${intro}</p>${objectivesMarkup(checks)}${ui.missionHint?`<p class="status">${esc(hint(mission))}</p>`:''}<div class="mission-actions">${model.complete?button('View results','result','primary'):button(mission.index===0?'Lay track':'Guide to first station','guide','primary')}${button(ui.missionHint?'Hide hint':'Show hint','hint')}${mission.index>0&&!model.complete?button('Retry','retry'):''}</div>`;
    } else if (model.mode==='endless') {
      content=`<h2>Build a railway company</h2><p>Build stations at two settlements. Connect them and start a repeating passenger service, or supply a local industry.</p><div class="mission-actions">${button('Plan a service','plan-service','primary')}${button('Industry directory','view-sites')}</div>`;
    } else {
      content=`<h2>Design your own railway</h2><p>Build with unlimited credits, shape the landscape and ride along with any locomotive.</p><div class="mission-actions">${button('Terraform','terrain-tool','primary')}${button('Weather settings','sandbox-settings')}</div>`;
    }
    el.innerHTML=banner+`<div class="mission-content"${ui.missionOpen?'':' hidden'}>${content}</div>`;
  } else if (ui.missionOpen) {
    checks.forEach((o,i)=>{
      const value=Math.min(o.value,o.target);
      el.querySelector(`[data-count="${i}"]`).textContent=value+' / '+o.target;
      el.querySelector(`[data-goal="${i}"]`).value=value;
    });
  }
}
function drawTools() {
  const bar=$('tools');
  const scroll=bar.scrollLeft;
  bar.innerHTML=Object.entries(TOOLS).filter(([id])=>id!=='terrain'||model.mode==='sandbox')
    .map(([id,[label,,cost]])=>`<button class="tool" type="button" data-tool="${id}" aria-pressed="${id===ui.tool}" title="${label}${cost?' · '+credits(cost):''}">${icon(id)}<span>${label}</span></button>`).join('');
  bar.scrollLeft=scroll;
  const extras=$('build-extra');
  extras.hidden=ui.tool!=='terrain'&&ui.tool!=='industry';
  if (!extras.hidden) {
    const choices=ui.tool==='industry' ? Object.entries(INDUSTRIES).map(([k,v])=>[k,v[0]]) : ['grass','forest','farm','rock','water'].map(x=>[x,x[0].toUpperCase()+x.slice(1)]);
    extras.innerHTML=select('build-detail',ui.tool==='industry'?'Industry':'Terrain',choices.map(([id,label])=>option(id,label,ui.detail)).join(''));
    ui.detail=$('build-detail').value;
  }
}
const lineTools=['track','curve','bridge','tunnel','electric'];
function chooseTool(tool) {
  ui.tool=tool; ui.anchor=null; ui.pending=null; ui.preview=null; ui.hover=null;
  toolMessage='';
  if (tool==='industry') ui.detail='forest';
  if (tool==='terrain') ui.detail='grass';
  game.classList.toggle('building',tool!=='inspect');
  drawTools(); buildBanner();
}
function buildBanner() {
  const el=$('build-feedback');
  el.hidden=ui.tool==='inspect';
  if (el.hidden) return;
  if (ui.pending) {
    const p=ui.pending;
    const error=p.plan?.error || p.error;
    const estimate=p.plan?.cost ?? TOOLS[ui.tool][2];
    const label=error || `${TOOLS[ui.tool][0]}${p.plan?.parts?.length?' · '+p.plan.parts.length+' sections':''} · ${model.mode==='sandbox'?'Free':credits(estimate)}`;
    el.innerHTML=`<span>${esc(label)}</span>${button('Confirm','build','primary','',Boolean(error))}${button('Cancel','cancel-build')}`;
    return;
  }
  const label=toolMessage || (lineTools.includes(ui.tool) ? ui.anchor===null?'Select a starting tile':'Select the end of this section' :
    ui.tool==='demolish' ? 'Select a building or track tile' : `Select where to place ${TOOLS[ui.tool][0].toLowerCase()}`);
  el.innerHTML=`<span>${esc(label)}</span>${ui.anchor!==null?button('Cancel','cancel-build'):''}`;
}
function confirmBuild() {
  if (!ui.pending) return;
  const { n,a,b,plan }=ui.pending;
  const error=plan ? buildTrack(model,a,b,ui.tool) : place(model,n,ui.tool,ui.detail);
  if (error) { notify(error); return; }
  audio.build();
  toolMessage=ui.tool==='demolish'?'Cleared.':ui.tool==='terrain'?'Terrain updated.':TOOLS[ui.tool][0]+(plan?' laid.':' placed.');
  ui.anchor=null; ui.pending=null; ui.preview=null;
  buildBanner(); updateHud(); renderMission();
  persist();
}
function snappedTile(x,y) {
  if (lineTools.includes(ui.tool)||['inspect','station'].includes(ui.tool)) {
    const label=view.labels.find(l=>Math.abs(l.x-x)<l.width/2&&Math.abs(l.y-y)<12);
    if (label && model.sites[label.id]) return model.sites[label.id].n;
  }
  return view.cell(x,y);
}
function selection(x,y) {
  if (ui.follow || dialog.open) return;
  const n=snappedTile(x,y);
  if (ui.tool==='inspect') {
    const site=siteAt(model,n);
    if (site) return visitSite(site.id);
    const click=view.worldPoint(x,y);
    for (const t of Object.values(model.trains)) {
      const train=trainCars(model,t)[0];
      if (Math.hypot(click.x-train.x,click.y-train.y)<.24) return focusTrain(t.id);
    }
    if (n!==null && (model.signals[n] || model.switches[n] || railDegree(model,n))) {
      ui.tile=n; showPanel('track'); return;
    }
    if (ui.panel) showPanel(null);
    return;
  }
  if (n===null) return;
  toolMessage='';
  if (lineTools.includes(ui.tool)) {
    if (ui.pending || ui.anchor===null) { ui.anchor=n; ui.pending=null; ui.preview=null; }
    else if (ui.anchor!==n) {
      const a=ui.anchor, b=n;
      const plan=planTrack(model,a,b,ui.tool);
      ui.pending={ a,b,plan,n };
      ui.preview=plan;
    }
  } else {
    ui.pending={ n,error:planPlacement(model,n,ui.tool,ui.detail) };
  }
  buildBanner();
}
function visitSite(id) {
  const s=model.sites[id];
  if (!s) return;
  ui.site=id;
  showPanel('site');
}
function focusTrain(id) {
  const t=model.trains[id];
  if (!t) return;
  ui.train=id;
  const p=trainCars(model,t)[0];
  view.center(p.x,p.y);
  showPanel('trains');
}
function zoomToSite(id) {
  const site=model.sites[id];
  if (!site) return;
  const p=xy(site.n);
  view.center(p.x,p.y);
}
function startCinema(id=null) {
  const train=model.trains[id] ?? model.trains[ui.train] ?? Object.values(model.trains)[0];
  if (!train) { notify('Commission a train before opening the cinematic camera.'); return; }
  if (!ui.follow) {
    ui.beforeCinema={ ...view.camera };
    ui.clean=false;
  }
  ui.follow=train.id; ui.panel=null;
  view.camera.z=Math.max(view.camera.z,view.w>1000?1.82:1.4);
  const p=trainCars(model,train)[0];
  view.center(p.x,p.y);
  game.classList.add('cinematic');
  drawCinema();
  refresh();
}
function stopCinema() {
  if (ui.beforeCinema) Object.assign(view.camera,ui.beforeCinema);
  ui.beforeCinema=null;
  ui.follow=null; ui.clean=false;
  game.classList.remove('cinematic','clean');
  drawCinema();
}
function drawCinema() {
  const el=$('cinema');
  el.hidden=!ui.follow;
  if (el.hidden) return;
  const t=model.trains[ui.follow];
  el.innerHTML=`<strong>${esc(t.id)} · ${esc(LOCOS[t.loco][0])}</strong><button data-action="cycle-train" aria-label="Next train">Next train</button><button data-action="cinema-clean">${ui.clean?'Show HUD':'Hide HUD'}</button><button data-action="cinema-exit">Exit viewing</button>`;
}
const titles={ trains:'Train manager', routes:'Service planner', sites:'Town & industry directory', site:'Location inspector', track:'Track inspector',
  finance:'Financial report', research:'Research', campaign:'Campaign atlas', settings:'Settings', modes:'Game modes' };
function showPanel(name) {
  ui.panel=name;
  if (name!=='routes') applicant=null;
  renderPanel();
}
function infoSite() {
  const s=model.sites[ui.site];
  if (!s) return '<p>Select a location on the map.</p>';
  const title=`<h3>${esc(s.name)}</h3><p>${s.station?'Station available':'No railway station'} · ${railDegree(model,s.n)} connected rail segments</p>`;
  const actions=`<div class="panel-actions">${button('Center map','site-center','secondary',s.id)}${button(s.station?'Plan service':'Build station',s.station?'site-route':'station-tool','primary',s.id)}</div>`;
  if (s.kind==='town') {
    const waiting=Object.entries(s.queues).filter(([,n])=>n>0).map(([id,n])=>[model.sites[id]?.name ?? id,`${n} waiting`]);
    return title+data([['Settlement',STAGES[s.stage]],['Population',money(s.population)],['Development',money(s.growth)],['Delivered or boarded',money(s.delivered)],['Station visits',s.visits]])+
      `<h3>Passenger queues</h3>${waiting.length?data(waiting):'<p>Passengers queue once a reachable service is available.</p>'}${waiting.some(([,v])=>parseInt(v)>=30+s.stage*12+model.research.logistics*18)?'<p class="status">Overcrowding. Add trains or passenger carriages.</p>':''}<h3>Local supplies</h3>${data(townNeeds(s).map(good=>[good,(s.inventory[good]??0)+' stored']))}`+actions;
  }
  const [name,product,inputs,rate]=INDUSTRIES[s.kind];
  const required=Object.entries(inputs);
  return title+data([['Industry',name],['Produces',product],['Output per cycle',rate+' units'],['Storage per resource',capacity(model)+' units']])+
    (required.length?`<h3>Inputs per cycle</h3>${data(required.map(([id,n])=>[id,`${s.inventory[id]??0} stored · ${n} used`]))}`: '')+
    `<h3>Current output</h3>${data([[product,`${s.inventory[product]??0} / ${capacity(model)}`]])}`+actions;
}
function routeEditor() {
  const stations=Object.values(model.sites).filter(s=>s.station);
  if (stations.length<2) return '<p>Build two stations to commission a repeating service.</p>';
  const t=model.trains[applicant?.edit];
  const initial=stations[0].id;
  const from=model.sites[applicant?.from]?.station?applicant.from:initial;
  const cargo=t?.cargo ?? cargoOffered(model.sites[from]);
  const destinations=stations.filter(s=>s.id!==from && (cargo==='Passengers'?s.kind==='town':cargoAccepted(s,cargo)));
  const to=destinations.find(s=>s.id===applicant?.to)?.id ?? destinations[0]?.id ?? '';
  const via=cargo==='Passengers' && ![from,to].includes(applicant?.via) && model.sites[applicant?.via]?.station ? applicant.via : '';
  const loco=t?.loco ?? applicant?.loco ?? 'pioneer';
  const wagon=t?.wagons[0] ?? applicant?.wagon ?? wagonFor(cargo);
  const compatible=Object.entries(STOCK).filter(([,v])=>v[3].includes(cargo));
  const spec={ from,to,loco,wagon,number:t?.wagons.length ?? applicant?.number ?? 1,cargo,
    stops:[from,...(via?[via]:[]),to] };
  applicant={ ...spec, via, edit:t?.id ?? null };
  const a=model.sites[from], b=model.sites[to];
  const path=b && findPath(model,a.n,b.n,{ electric:loco==='electric' });
  const price=credits(LOCOS[loco][4]+STOCK[wagon][2]*spec.number);
  const stockCapacity=STOCK[wagon][1]*spec.number;
  const status=path?'A connected path is available.':loco==='electric'?'This service needs a fully electrified line.':'The train will wait for connected track.';
  const label=cargo==='Passengers'?'Passenger service':cargo+' service';
  return `<p>${t?'Edit the repeating itinerary for '+esc(t.id)+'.':'Commission a train and assign an out-and-back service.'}</p><div class="form">
    ${select('route-from','Starting station',stations.filter(s=>!t || cargoOffered(s)===cargo).map(s=>option(s.id,s.name,from)).join(''))}
    ${select('route-to','Destination',destinations.length?destinations.map(s=>option(s.id,s.name,to)).join(''):option('','No compatible destination',''))}
    ${cargo==='Passengers'?select('route-via','Intermediate passenger stop',option('','Direct service',applicant.via)+stations.filter(s=>s.kind==='town'&&s.id!==from&&s.id!==to).map(s=>option(s.id,s.name,applicant.via)).join('')):''}
    ${t?'':`<div class="row">${select('route-loco','Locomotive',Object.entries(LOCOS).map(([id,v])=>option(id,v[0],loco)).join(''))}${select('route-number','Wagons',Array.from({length:LOCOS[loco][3]},(_,i)=>option(String(i+1),String(i+1),String(spec.number))).join(''))}</div>
    ${select('route-wagon','Rolling stock',compatible.map(([id,v])=>option(id,v[0],wagon)).join(''))}`}
    </div>${data([['Service',label],['Capacity',stockCapacity],['Top line speed',LOCOS[loco][1].toFixed(2)+' tiles/s'],['Acceleration',LOCOS[loco][2].toFixed(2)+' tiles/s²'],['Running cost',LOCOS[loco][5]+' cr/tile'],...(t?[]:[['Purchase',model.mode==='sandbox'?'Free':price]])])}
    <p class="status">${esc(status)}</p><div class="panel-actions">${button(t?'Save route':'Commission train','buy','primary','',!destinations.length)}</div>`;
}
function trainList() {
  const fleet=Object.values(model.trains);
  if (!fleet.length) return '<p>Your railway has no trains yet.</p>'+button('Plan a service','plan-service','primary');
  const target=model.trains[ui.train];
  return list(fleet.map(t=>{
    const warning=trafficWarning(model,t);
    const highlight=t.id===target?.id?' style="border-color:#b58a4c"':'';
    return `<div class="item"${highlight}><strong>${esc(t.id)} · ${esc(LOCOS[t.loco][0])}</strong><small>${t.stops.map(id=>esc(model.sites[id].name)).join(' → ')} · ${esc(t.cargo)}</small><small data-train-note="${esc(t.id)}">${esc(t.note)} · ${t.load} aboard</small><small class="warning" data-train-warning="${esc(t.id)}">${esc(warning)}</small><div class="panel-actions">${button('Locate','train-locate','secondary',t.id)}${button('Follow','train-follow','secondary',t.id)}${button(t.enabled?'Hold':'Resume','train-hold','secondary',t.id)}${button('Edit route','train-edit','secondary',t.id)}${button('Withdraw','train-retire','danger',t.id)}${button('Whistle','whistle','secondary',t.id)}</div></div>`;
  }))+button('Plan a service','plan-service','primary');
}
function updateTrainNotes() {
  if (ui.panel!=='trains') return;
  for (const t of Object.values(model.trains)) {
    const n=$('panel-body').querySelector(`[data-train-note="${esc(t.id)}"]`);
    const w=$('panel-body').querySelector(`[data-train-warning="${esc(t.id)}"]`);
    if (n) n.textContent=`${t.activity || t.note} · ${t.load} aboard · ${t.trips} arrivals`;
    if (w) w.textContent=trafficWarning(model,t);
  }
}
function panelContent(name) {
  if (name==='routes') return routeEditor();
  if (name==='trains') return trainList();
  if (name==='site') return infoSite();
  if (name==='sites') return '<p>Locate settlements, suppliers and processing industries.</p>'+list(Object.values(model.sites).map(s=>`<div class="item"><strong>${esc(s.name)}</strong><small>${s.kind==='town'?STAGES[s.stage]:esc(INDUSTRIES[s.kind][0])} · ${s.station?'Station':'No station'}</small><div class="panel-actions">${button('Inspect','visit-site','secondary',s.id)}</div></div>`));
  if (name==='track') {
    const n=ui.tile, p=xy(n), sw=model.switches[n];
    const branch=sw?.branch;
    return data([['Tile',`${p.x+1}, ${p.y+1}`],['Connected rails',railDegree(model,n)],['Signal',model.signals[n]?signalState(model,n):'Automatic blocks'],['Switch',!sw?'No manual switch':branch===null?'Automatic':'Locked toward '+(xy(branch).x+1)+', '+(xy(branch).y+1)]])+
      (sw?button('Cycle branch / automatic','switch-cycle','primary'):button('Install switch','switch-tool','secondary'));
  }
  if (name==='finance') {
    const l=model.ledger;
    return data([['Operating revenue',credits(l.revenue-(l.categories['Mission rewards']?.revenue??0))],['Total revenue',credits(l.revenue)],['Total expenses',credits(l.expense)],['Net profit',credits(l.revenue-l.expense)]])+
      details('Income and expenses by category',data(Object.entries(l.categories).map(([id,v])=>[id,`${v.revenue?'+'+credits(v.revenue):''}${v.expense?' −'+credits(v.expense):''}`])))+
      details('Route performance',list(Object.values(model.trains).map(t=>`<div class="item"><strong>${esc(t.id)} · ${esc(t.cargo)}</strong>${data([['Revenue',credits(t.revenue)],['Expenses',credits(t.expense)],['Profit',credits(t.revenue-t.expense)],['Trips',t.trips]])}</div>`)))+
      details('Industry contracts',list(Object.entries(model.contracts).map(([k,v])=>`<div class="item"><strong>${esc(k.split('|')[2])}</strong><small>${v.units} delivered · ${v.completed} bonuses earned</small></div>`))+'<p>Earn an industry bonus for each 30 delivered units on a freight contract.</p>')+
      details('Recent transactions',data(l.entries.slice(0,22).map(e=>[`${e.route?e.route+' · ':''}${e.category}`,credits(e.amount)])));
  }
  if (name==='research') return list(Object.entries(RESEARCH).map(([id,[label,description,base]])=>{
    const level=model.research[id];
    return `<div class="item"><strong>${esc(label)} · ${level}/3</strong><small>${esc(description)}</small><div class="panel-actions">${button(level===3?'Fully researched':model.mode==='sandbox'?'Research':'Research · '+credits(base*(level+1)),'upgrade','primary',id,level===3)}</div></div>`;
  }));
  if (name==='campaign') {
    if (model.mode!=='campaign') return '<p>Open Railway Campaign to view its five chapters and 25 missions.</p>'+button('Open campaign','switch-mode','primary','campaign');
    return CHAPTERS.map((chapter,i)=>details(`Chapter ${['I','II','III','IV','V'][i]} · ${chapter}`,list(MISSIONS.slice(i*5,i*5+5).map(m=>{
      const done=model.progress.includes(m.index), available=m.index===0||done||model.progress.includes(m.index-1);
      return `<div class="item"><strong>${m.index+1}. ${esc(m.name)}</strong><small>${done?'Completed':m.index===model.missionIndex?'Current mission':available?'Available':'Locked'}</small><div class="panel-actions">${button(m.index===model.missionIndex?'Retry':done?'Replay':'Start','open-mission','secondary',m.index,!available)}</div></div>`;
    })))).join('')+`<div class="panel-actions">${button('Retry current mission','retry','danger')}${model.complete?button('View results','result','primary'):''}</div>`;
  }
  if (name==='settings') return `<div class="form">
    <label>Music volume <input id="music" type="range" min="0" max="1" step=".05" value="${settings.music}"></label>
    <label>Effects volume <input id="effects" type="range" min="0" max="1" step=".05" value="${settings.effects}"></label>
    <label><span><input id="traffic" type="checkbox"${settings.traffic?' checked':''}> Show track reservations</span></label>
    ${model.mode==='sandbox'?`<label><span><input id="weather-toggle" type="checkbox"${model.weatherOn?' checked':''}> Dynamic weather</span></label>${select('weather-type','Current conditions',Object.keys(WEATHER).map(type=>option(type,type,model.weather)).join(''))}`:''}
    </div><div class="panel-actions">${button('Save now','save','primary')}${button('Load save','load')}</div>`+
    details('Controls','<p>Drag to pan. Pinch or scroll to zoom. Tap a location to inspect it. Choose the endpoints of a new track and confirm the preview. Space pauses, T selects Track, C follows a train, and Esc cancels.</p>');
  if (name==='modes') return list(Object.entries(MODES).map(([id,label])=>`<div class="item"><strong>${esc(label)}</strong><small>${{campaign:'25 missions across five chapters.',endless:'Grow a company on a seeded map.',sandbox:'Build freely and customize terrain.'}[id]}</small><div class="panel-actions">${button(id===model.mode?'Continue':'Open','switch-mode','primary',id)}</div></div>`))+
    `<div class="form"><label>World seed<input id="world-seed" maxlength="48" value="${esc(model.mode==='campaign'?'Alder Valley':model.seedText)}"></label></div><div class="panel-actions">${button('New endless world','new-world','secondary','endless')}${button('New sandbox world','new-world','secondary','sandbox')}</div>`;
  return '';
}
function renderPanel() {
  const panel=$('panel');
  panel.hidden=!ui.panel;
  document.querySelectorAll('[data-panel]').forEach(b=>b.setAttribute('aria-expanded',b.dataset.panel===ui.panel));
  if (panel.hidden) return;
  $('panel-title').textContent=titles[ui.panel];
  const el=$('panel-body');
  const samePanel=el.dataset.panel===ui.panel;
  const old=el.scrollTop;
  const expanded=samePanel ? [...el.querySelectorAll('details')].map(d=>d.open) : [];
  el.innerHTML=panelContent(ui.panel);
  el.dataset.panel=ui.panel;
  el.querySelectorAll('details').forEach((d,i)=>{ d.open=Boolean(expanded[i]); });
  el.scrollTop=samePanel?old:0;
}
function refresh() {
  updateHud(); renderMission(); renderPanel();
  $('atlas').classList.toggle('collapsed',!ui.mini);
  const mapToggle=document.querySelector('[data-action="minimap"]');
  mapToggle.innerHTML=icon(ui.mini?'minus':'plus');
  mapToggle.setAttribute('aria-label',ui.mini?'Collapse minimap':'Expand minimap');
  game.classList.toggle('cinematic',Boolean(ui.follow));
  game.classList.toggle('clean',ui.clean);
}
function result(celebrate=false) {
  if (model.mode!=='campaign'||!model.complete) return;
  const mission=MISSIONS[model.missionIndex];
  dialog.innerHTML=`<small class="reward">MISSION COMPLETE</small><h2>${esc(mission.name)}</h2><p>${celebrate&&model.ledger.categories['Mission rewards']?`Awarded ${credits(mission.reward)}.`:`Mission reward ${credits(mission.reward)} on first completion.`}</p>${data([['Simulated time',Math.floor(model.clock)+' seconds'],['Net profit',credits(model.ledger.revenue-model.ledger.expense)],['Population',money(Object.values(model.sites).reduce((sum,s)=>sum+s.population,0))],['Services operated',Object.values(model.trains).filter(t=>t.trips).length]])}<div class="panel-actions">${button('Next mission','next','primary','',model.missionIndex===24)}${button('Replay','retry')}${button('Keep viewing','dismiss-result')}</div>`;
  if (!dialog.open) dialog.showModal();
  if (celebrate && !reduced.matches) {
    const box=$('confetti');
    box.hidden=false;
    box.innerHTML=Array.from({length:45},(_,i)=>`<i style="left:${(i*37)%100}%;--drift:${(i*67)%180-90}px;background:${['#d6a055','#a34d38','#e7d4a2','#89a879','#5c8580'][i%5]};animation-delay:${(i%12)*.045}s"></i>`).join('');
    clearTimeout(celebrationTimeout);
    celebrationTimeout=setTimeout(()=>{ box.hidden=true; box.innerHTML=''; },2850);
  }
}
let confirmation=null;
function confirmNew(mode) {
  const seed=$('world-seed')?.value.trim() || 'Alder Valley';
  let exists=false;
  try { exists=Boolean(get(mode)); } catch {}
  if (!exists && model.mode!==mode) {
    persist(); changeGame(newGame(mode,seed)); return;
  }
  confirmation={ mode,seed };
  dialog.innerHTML=`<h2>Replace this world?</h2><p>Start ${esc(seed)} and replace the existing ${esc(MODES[mode])} save on this device.</p><div class="panel-actions">${button('Replace world','confirm-new','danger')}${button('Cancel','dismiss-result')}</div>`;
  if (!dialog.open) dialog.showModal();
}
function purchase() {
  if (!applicant) return;
  const { from,to,cargo,loco,wagon,number,via,edit }=applicant;
  const spec={ from,to,cargo,loco,wagon,number,stops:[from,...(via?[via]:[]),to] };
  if (edit) {
    const t=model.trains[edit];
    const error=t?setService(model,t,spec):'Train unavailable.';
    if (error) { notify(error); return; }
    notify('Service updated.');
  } else {
    const quote=buyTrain(model,spec);
    if (quote.error) { notify(quote.error); return; }
    ui.train=quote.train.id;
    notify(quote.train.id+' commissioned.');
  }
  persist(); showPanel('trains'); refresh();
}
function guide() {
  chooseTool('track'); showPanel(null);
  const r=MISSIONS[model.missionIndex].services[0];
  const a=xy(model.sites[r.from].n),b=xy(model.sites[r.to].n);
  view.center((a.x+b.x)/2,(a.y+b.y)/2);
  toolMessage='Select the two station labels or the ends of the rail gap.';
  buildBanner();
}
const handlers={
  zoomin:()=>view.zoom(1.22), zoomout:()=>view.zoom(1/1.22), fit:()=>view.fit(model,true), cinematic:()=>startCinema(),
  close:()=>showPanel(null), build:confirmBuild, 'cancel-build':()=>chooseTool(ui.tool),
  'mission-toggle':()=>{ ui.missionOpen=!ui.missionOpen; renderMission(); },
  hint:()=>{ ui.missionHint=!ui.missionHint; renderMission(); },
  guide, minimap:()=>{ ui.mini=!ui.mini; settings.minimap=ui.mini; refresh(); persist(); },
  'switch-mode':openMode, 'new-world':confirmNew,
  'confirm-new':()=>{ if (confirmation) { persist(); changeGame(newGame(confirmation.mode,confirmation.seed)); confirmation=null; } },
  'open-mission':arg=>openMission(Number(arg)), retry:()=>openMission(model.missionIndex), next:()=>openMission(model.missionIndex+1),
  result:()=>result(), 'dismiss-result':()=>{ dialog.close(); confirmation=null; },
  'site-center':zoomToSite, 'visit-site':id=>{ zoomToSite(id); visitSite(id); },
  'site-route':id=>{ applicant={from:id}; showPanel('routes'); },
  'station-tool':()=>{ showPanel(null); chooseTool('station'); },
  'switch-tool':()=>{ showPanel(null); chooseTool('switch'); },
  'switch-cycle':()=>{ if (!changeSwitch(model,ui.tile)) notify('Switch locked until the protected train path clears.'); else renderPanel(); },
  'terrain-tool':()=>{ chooseTool('terrain'); showPanel(null); },
  'plan-service':()=>{ applicant=null; showPanel('routes'); }, 'view-sites':()=>showPanel('sites'),
  'sandbox-settings':()=>showPanel('settings'), buy:purchase,
  'train-locate':focusTrain, 'train-follow':startCinema,
  'train-hold':id=>{ const t=model.trains[id]; if(t){ t.enabled=!t.enabled; t.wait=0; renderPanel(); } },
  'train-edit':id=>{
    const t=model.trains[id];
    if (!t || t.leg || t.load) { notify('Hold this train and wait for it to park and unload.'); return; }
    applicant={ edit:id,from:t.stops[0],to:t.stops.at(-1),via:t.stops.length===3?t.stops[1]:'' };
    showPanel('routes');
  },
  'train-retire':id=>{ const error=retireTrain(model,id); if(error) notify(error); else { renderPanel(); persist(); } },
  whistle:()=>audio.whistle(),
  'cycle-train':()=>{ const trains=Object.keys(model.trains); startCinema(trains[(trains.indexOf(ui.follow)+1)%trains.length]); },
  'cinema-exit':stopCinema, 'cinema-clean':()=>{ ui.clean=!ui.clean; refresh(); drawCinema(); },
  upgrade:id=>{ const error=upgrade(model,id); if(error) notify(error); else { refresh(); persist(); } },
  save:()=>persist(false),
  load:()=>{ try { changeGame(deserialize(get(model.mode),model.mode)); notify('Saved railway restored.'); } catch { notify('No valid saved railway was found. Current game preserved.'); } },
};

function listen(el,type,fn,options={}) { el.addEventListener(type,fn,{ ...options,signal:listeners.signal }); }
listen(document,'click',event=>{
  const b=event.target.closest('button');
  if (!b || b.disabled) return;
  const { tool,speed,panel,action,arg }=b.dataset;
  audio.unlock();
  if (tool) chooseTool(tool);
  if (speed!==undefined) { model.motion=Number(speed); updateHud(); }
  if (panel) showPanel(ui.panel===panel?null:panel);
  if (action) handlers[action]?.(arg);
});
listen(document,'change',event=>{
  const {id,value,checked}=event.target;
  if (id==='build-detail') { ui.detail=value; ui.pending=null; buildBanner(); }
  if (id==='weather-toggle') { model.weatherOn=checked; persist(); }
  if (id==='weather-type' && Object.hasOwn(WEATHER,value)) { model.weather=value; persist(); }
  if (id==='traffic') { settings.traffic=checked; ui.traffic=checked; persist(); }
  if (!applicant || !id.startsWith('route-')) return;
  const field=id.slice(6);
  if (field==='from') {
    applicant={ ...applicant,from:value,to:'',via:'',wagon:wagonFor(cargoOffered(model.sites[value])) };
  } else if (field==='loco') {
    applicant.loco=value;
    applicant.number=Math.min(applicant.number,LOCOS[value][3]);
  } else applicant[field]=field==='number'?Number(value):value;
  renderPanel();
});
listen(document,'input',event=>{
  const {id,value}=event.target;
  if (id==='music' || id==='effects') {
    settings[id]=Number(value);
    audio.updateSettings(settings); audio.unlock();
  }
});
listen(document,'keydown',event=>{
  if (event.target.matches('input,select,textarea,button,a,summary') || dialog.open || event.ctrlKey || event.metaKey) return;
  const k=event.key.toLowerCase();
  const commands={
    ' ':()=>{ model.motion=model.motion?0:1; updateHud(); }, t:()=>chooseTool('track'), c:()=>ui.follow?stopCinema():startCinema(),
    '+':()=>view.zoom(1.2), '=':()=>view.zoom(1.2), '-':()=>view.zoom(1/1.2),
    arrowleft:()=>view.pan(45,0), arrowright:()=>view.pan(-45,0), arrowup:()=>view.pan(0,45), arrowdown:()=>view.pan(0,-45),
    escape:()=>{ if(ui.follow)stopCinema(); else if(ui.pending||ui.anchor!==null)chooseTool(ui.tool); else if(ui.panel)showPanel(null); else chooseTool('inspect'); },
  };
  if (commands[k]) { event.preventDefault(); commands[k](); audio.unlock(); }
});
const pointers=new Map();
let moved=false, press=null;
const local=e=>{ const r=canvas.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; };
function gesture() {
  const [a,b]=pointers.values();
  return { x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y) };
}
listen(canvas,'pointerdown',event=>{
  if (event.button!==0 || dialog.open) return;
  audio.unlock();
  const p=local(event);
  if (pointers.size===0) { moved=false; press=p; }
  else moved=true;
  pointers.set(event.pointerId,p);
  canvas.setPointerCapture(event.pointerId);
});
listen(canvas,'pointermove',event=>{
  const p=local(event);
  const before=pointers.get(event.pointerId);
  if (!before) {
    if (event.pointerType==='mouse') {
      ui.hover=snappedTile(p.x,p.y);
      if (ui.anchor!==null && !ui.pending && lineTools.includes(ui.tool) && ui.hover!==null && ui.hover!==ui.anchor)
        ui.preview=planTrack(model,ui.anchor,ui.hover,ui.tool);
      else if (!ui.pending) ui.preview=null;
    }
    return;
  }
  if (pointers.size===2) {
    const a=gesture(); pointers.set(event.pointerId,p); const b=gesture();
    if (ui.follow) {
      if (a.d>3 && b.d>3) view.zoom(b.d/a.d);
      return;
    }
    view.pan(b.x-a.x,b.y-a.y);
    if (a.d>3 && b.d>3) view.zoom(b.d/a.d,b.x,b.y);
    return;
  }
  pointers.set(event.pointerId,p);
  if (pointers.size>1 || !press || ui.follow) return;
  const crossed=Math.hypot(p.x-press.x,p.y-press.y)>6;
  if (moved || crossed) {
    const start=moved?before:press;
    moved=true;
    view.pan(p.x-start.x,p.y-start.y);
    canvas.classList.add('dragging');
  }
});
function pointerEnd(event,canceled=false) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (!pointers.size) {
    if (!moved && !canceled) {
      const pos=local(event);
      selection(pos.x,pos.y);
    }
    canvas.classList.remove('dragging');
    press=null; moved=false;
  }
}
listen(canvas,'pointerup',pointerEnd);
listen(canvas,'pointercancel',e=>pointerEnd(e,true));
listen(canvas,'lostpointercapture',e=>pointerEnd(e,true));
listen(canvas,'pointerleave',()=>{ if (!pointers.size) ui.hover=null; });
listen(canvas,'wheel',event=>{
  event.preventDefault();
  const p=local(event);
  view.zoom(Math.exp(-event.deltaY*.0013),p.x,p.y);
},{ passive:false });
listen(map,'click',event=>{
  const r=map.getBoundingClientRect();
  const item=view.miniAt((event.clientX-r.left)*map.width/r.width,(event.clientY-r.top)*map.height/r.height);
  if (item?.train) focusTrain(item.train);
  else if (item?.site) { zoomToSite(item.site); visitSite(item.site); }
  else if (item?.world) view.center(item.world.x,item.world.y);
});
listen(map,'keydown',event=>{
  if (event.key==='Enter') { event.preventDefault(); showPanel('sites'); }
});
const sizeWatch=new ResizeObserver(()=>view.resize());
sizeWatch.observe(world);
let raf=0, accumulator=0, oldTime=0, decorations=0, lastMini=0, lastUi=0, lastSave=0, lastInspector=0, seenComplete=false;
function frame(now) {
  const elapsed=oldTime ? Math.min(.14,(now-oldTime)/1000) : 0;
  oldTime=now;
  decorations+=elapsed;
  if (model.motion && !document.hidden && !dialog.open) accumulator+=elapsed*model.motion;
  if (!model.motion || dialog.open) accumulator=0;
  while (accumulator>=STEP) { step(model); accumulator-=STEP; }
  view.draw(model,ui,decorations,accumulator);
  if (ui.mini && now-lastMini>125) { view.drawMini(model,ui); lastMini=now; }
  if (now-lastUi>340) {
    updateHud(); renderMission(); updateTrainNotes(); lastUi=now;
  }
  if (now-lastInspector>1500 && ['finance','site','track'].includes(ui.panel) && !$('panel-body').contains(document.activeElement)) {
    renderPanel();
    lastInspector=now;
  }
  const audible=model.trains[ui.follow] ?? Object.values(model.trains).find(t=>t.speed>.1) ?? Object.values(model.trains)[0];
  audio.update(model,audible);
  if (model.complete && !seenComplete) {
    seenComplete=true;
    persist();
    result(true);
  }
  if (now-lastSave>8000) { persist(); lastSave=now; }
  raf=requestAnimationFrame(frame);
}
listen(window,'pagehide',event=>{
  persist(); cancelAnimationFrame(raf);
  if (!event.persisted) {
    clearTimeout(toastTimeout); clearTimeout(celebrationTimeout);
    listeners.abort(); sizeWatch.disconnect(); audio.close();
  }
});
listen(window,'pageshow',event=>{
  if (event.persisted) { oldTime=0; raf=requestAnimationFrame(frame); }
});
audio.updateSettings(settings);
icons();
changeGame(loadMode(storedMode));
raf=requestAnimationFrame(frame);
