import { SIZE, STEP, MODES, WEATHER, SEASONS, THRESHOLDS, STOCK, LOCOS, INDUSTRIES, SITES, TOWN_GOODS, TOOLS, MISSIONS, WORK_LABELS, RESEARCH, key, xy, edgeKey, random, seedNumber } from './data.mjs';

const SAVE_VERSION = 1;
const cells = SIZE * SIZE;
const unit = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const validCell = n => Number.isInteger(n) && n >= 0 && n < cells;
const progressKey = (from, to, cargo) => [from, to, cargo].join('|');
const nres = node => 'n' + node;
const eres = edge => 'e' + edge;
const spacing = .216;
const halfCar = .098;
const berthLength = 1.66;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const at = (x, y) => ({ x, y });
const round = n => Math.round(n * 100) / 100;
export const money = n => new Intl.NumberFormat('en', { maximumFractionDigits: 0 }).format(n);
export const tailLength = train => train.wagons.length * spacing + halfCar;
const neighbors = Array.from({ length: cells }, (_, n) => {
  const { x, y } = xy(n);
  return [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]
    .map(([dx,dy]) => [x+dx,y+dy]).filter(([a,b]) => a >= 0 && b >= 0 && a < SIZE && b < SIZE)
    .map(([a,b]) => key(a,b));
});
export const adjacent = (a, b) => validCell(a) && neighbors[a].includes(b);
export function tileHash(x, y, seed = 0) {
  let n = Math.imul(x + 401, 374761393) + Math.imul(y + 977, 668265263) + seed | 0;
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function createTerrain(seed, campaign) {
  const rng = random(seed);
  const phase = rng() * Math.PI * 2;
  const river = Array.from({ length: SIZE }, (_, y) => campaign && y >= 3 && y <= 19
    ? 13 : 13 + Math.round(Math.sin(y * .31 + phase) * (campaign ? 1 : 3)));
  const terrain = Array.from({ length: cells }, (_, n) => {
    const { x, y } = xy(n);
    const noise = tileHash(x,y,seed);
    const hill = Math.max(1 - Math.hypot((x-5)/6, (y-3)/5), 1 - Math.hypot((x-20)/9, (y-2)/5));
    const water = Math.abs(x-river[y]) < (y === 0 || y > 21 ? 2 : 1.1) || (y > 19 && x > 13 + (24-y) * 2 && x < 21);
    const kind = water ? 'water' : hill + noise * .15 > .59 ? 'rock' :
      (x > 14 && y > 13 && y < 20 && noise > .21) ? 'farm' :
        Math.sin(x * .51 + phase) + Math.cos(y * .57) + noise * 1.7 > 1.31 ? 'forest' : 'grass';
    return kind;
  });
  if (campaign) {
    for (let x = 6; x <= 8; x++) terrain[key(x,4)] = 'rock';
    for (let y = 5; y <= 17; y++) {
      for (const x of [12,13]) terrain[key(x,y)] = 'water';
      terrain[key(14,y)] = 'grass';
    }
    for (const [a,b,y] of [[4,11,11],[14,22,11],[4,9,7],[17,22,14]]) {
      for (let x = a; x <= b; x++) if (terrain[key(x,y)] === 'rock') terrain[key(x,y)] = 'grass';
    }
    terrain[key(9,4)] = 'grass';
  }
  return terrain;
}
function newSite(id, name, n, kind, station, population = 14) {
  return { id, name, n, kind, station, inventory: {}, queues: {}, growth: 0, stage: 0,
    population: kind === 'town' ? population : 0, visits: 0, lastService: -100, delivered: 0 };
}
function generateSites(model) {
  const used = new Set();
  const rng = random(model.seed + 77);
  for (const [id, name, x, y, kind] of SITES) {
    let n = key(x,y);
    if (model.mode !== 'campaign') {
      let candidates = Array.from({ length: cells }, (_, i) => i).filter(i => {
        const p = xy(i);
        return p.x > 1 && p.x < SIZE-2 && p.y > 1 && p.y < SIZE-2 &&
          !['water','rock'].includes(model.terrain[i]) && [...used].every(j => unit(p,xy(j)) >= 2) &&
          Math.abs(p.x-x) <= 4 && Math.abs(p.y-y) <= 4;
      });
      if (!candidates.length) candidates = neighbors[n].filter(i => !used.has(i));
      n = candidates[Math.floor(rng() * candidates.length)] ?? n;
    }
    used.add(n);
    if (['water','rock'].includes(model.terrain[n])) model.terrain[n] = 'grass';
    const site = newSite(id, name, n, kind, model.mode === 'campaign' || id === 'alder' || id === 'brindle',
      14 + Math.floor(rng() * 15));
    if (INDUSTRIES[kind] && !Object.keys(INDUSTRIES[kind][2]).length) site.inventory[INDUSTRIES[kind][1]] = 26;
    model.sites[id] = site;
  }
}
export function newGame(mode = 'campaign', seed = 'Alder Valley', missionIndex = 0, progress = []) {
  const mission = MISSIONS[missionIndex] ?? MISSIONS[0];
  const seedText = mode === 'campaign' ? 'Alder Valley' : String(seed).slice(0, 48);
  const model = {
    mode, seedText, seed: seedNumber(seedText), missionIndex: mission.index, progress: [...progress],
    funds: mode === 'campaign' ? mission.funds : 18500, ledger: { revenue: 0, expense: 0, categories: {}, entries: [] },
    terrain: [], edges: {}, signals: {}, switches: {}, sites: {}, trains: {}, contracts: {}, research: { engineering: 0, locomotives: 0, logistics: 0 },
    counts: {}, complete: false, rewarded: [...progress], clock: 0, weather: mission.index === 17 && mode === 'campaign' ? 'Snowfall' : 'Clear',
    seasonOffset: mission.index === 17 && mode === 'campaign' ? 3 : 0, weatherOn: true, motion: 1, nextTrain: 1, nextSite: 1,
    productionTick: 0, financeTick: 0, revision: 0, scenery: 0,
  };
  model.terrain = createTerrain(model.seed, mode === 'campaign');
  generateSites(model);
  if (mode === 'campaign') {
    // Background lines establish the region. Mission civil works count new construction.
    for (const [x, end, y] of [[4,7,11],[9,11,11],[14,17,11],[4,7,7],[17,20,14]]) {
      for (let i = x; i < end; i++) lay(model, key(i,y), key(i+1,y), 'track', true);
    }
    if (![2,11,21,24].includes(mission.index)) {
      for (let x = 11; x < 14; x++) lay(model, key(x,11), key(x+1,11), 'bridge', true);
    }
    if (mission.index === 12) lay(model, key(6,11), key(6,10), 'track', true);
    const first = mission.services[0];
    buyTrain(model, { from: first.from, to: first.to, cargo: first.cargo, loco: 'pioneer', wagon: wagonFor(first.cargo), number: 1 }, true);
  }
  return model;
}
export function charge(model, amount, category, route, description = category) {
  if (!Number.isFinite(amount) || amount === 0) return;
  amount = round(amount);
  model.funds = round(model.funds + amount);
  const ledger = model.ledger;
  const name = amount < 0 ? 'expense' : 'revenue';
  ledger[name] = round(ledger[name] + Math.abs(amount));
  const bucket = ledger.categories[category] ??= { revenue: 0, expense: 0 };
  bucket[name] = round(bucket[name] + Math.abs(amount));
  ledger.entries.unshift({ time: model.clock, amount, category, route: route?.id ?? null, description });
  ledger.entries.length = Math.min(ledger.entries.length, 160);
  if (route) route[name] = round(route[name] + Math.abs(amount));
}
export const canAfford = (model, cost) => model.mode === 'sandbox' || model.funds >= cost;
const pay = (model, cost, category, route) => {
  if (model.mode !== 'sandbox') charge(model, -cost, category, route);
};
export const season = m => SEASONS[(Math.floor(m.clock / 130) + m.seasonOffset) % 4];
export const timeOfDay = m => (8 + m.clock / 7) % 24;
export const companyLevel = m => 1 + Math.floor(Math.sqrt(m.ledger.revenue / 2100));
export const siteAt = (m,n) => Object.values(m.sites).find(site => site.n === n);
export const capacity = m => 60 + m.research.logistics * 30;
export const stationCapacity = m => 3 + m.research.logistics;
export const cargoAccepted = (site, cargo) => site.kind === 'town' ? TOWN_GOODS.includes(cargo) : Object.hasOwn(INDUSTRIES[site.kind]?.[2] ?? {}, cargo);
export const townNeeds = site => site.stage < 2 ? ['Coal','Food','Wooden planks'] :
  ['Food','Fuel','Construction materials',...(site.stage >= 3 ? ['Manufactured goods'] : [])];
export const cargoOffered = site => site.kind === 'town' ? 'Passengers' : INDUSTRIES[site.kind][1];
export const wagonFor = cargo => Object.keys(STOCK).find(wagon => STOCK[wagon][3].includes(cargo));
export const terrainTool = (model, a, b) => [model.terrain[a],model.terrain[b]].includes('water') ? 'bridge' :
  [model.terrain[a],model.terrain[b]].includes('rock') ? 'tunnel' : 'track';
function diagonalOpposite(a,b) {
  const p = xy(a), q = xy(b);
  return p.x !== q.x && p.y !== q.y ? edgeKey(key(p.x,q.y),key(q.x,p.y)) : null;
}
function edgeCost(m, type) {
  return Math.round(TOOLS[type][2] * (['bridge','tunnel'].includes(type) ? 1 - m.research.engineering * .1 : 1));
}
function lay(model, a, b, kind, starting = false) {
  const id = edgeKey(a,b);
  model.edges[id] = { a, b, kind, electric: false, starting };
  model.revision++;
}
export const railDegree = (m,n) => neighbors[n].filter(p => m.edges[edgeKey(n,p)]).length;
function edgeInUse(m,id) {
  return Object.values(m.trains).some(t => t.leg?.edges.includes(id));
}
function nodeInUse(m,n) {
  return Object.values(m.trains).some(t => t.leg?.nodes.includes(n));
}
export function planTrack(m, a, b, tool) {
  if (!validCell(a) || !validCell(b) || a === b) return { error: 'Choose a different endpoint.' };
  const x0 = xy(a), x1 = xy(b);
  const dx = x1.x - x0.x, dy = x1.y - x0.y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  const parts = [];
  let cost = 0;
  for (let i = 0; i < steps; i++) {
    const p = key(x0.x + Math.round(dx*i/steps), x0.y + Math.round(dy*i/steps));
    const q = key(x0.x + Math.round(dx*(i+1)/steps), x0.y + Math.round(dy*(i+1)/steps));
    const id = edgeKey(p,q);
    const old = m.edges[id];
    const required = terrainTool(m,p,q);
    if (tool === 'electric' || tool === 'demolish') {
      if (!old || (tool === 'electric' && old.electric)) continue;
      if (tool === 'demolish' && edgeInUse(m,id)) return { error: 'This section belongs to an active train path.' };
    } else {
      if (old) continue;
      if (m.edges[diagonalOpposite(p,q)]) return { error: 'Diagonal tracks cross. Connect through a junction instead.' };
      if (required !== 'track' && required !== tool) return { error: required === 'bridge' ? 'Water requires a bridge.' : 'Rock requires a tunnel.' };
      if (required === 'track' && ['bridge','tunnel'].includes(tool)) return { error: 'Use this tool across water or rock.' };
    }
    cost += edgeCost(m,tool);
    parts.push({ a: p, b: q, id, tool });
  }
  if (!parts.length) return { error: 'This stretch already matches the tool, or has no track.' };
  return { parts, cost, error: canAfford(m,cost) ? '' : 'Insufficient credits.' };
}
export function buildTrack(m,a,b,tool) {
  const plan = planTrack(m,a,b,tool);
  if (plan.error) return plan.error;
  for (const p of plan.parts) {
    if (tool === 'demolish') {
      delete m.edges[p.id];
      for (const n of [p.a,p.b]) {
        if (railDegree(m,n) < 3) delete m.switches[n];
        else if (m.switches[n]?.branch !== null && m.switches[n] && !m.edges[edgeKey(n,m.switches[n].branch)]) m.switches[n].branch=null;
        if (!railDegree(m,n)) delete m.signals[n];
      }
    } else if (tool === 'electric') m.edges[p.id].electric = true;
    else lay(m,p.a,p.b,tool);
  }
  m.revision++;
  pay(m,plan.cost,tool === 'electric' ? 'Infrastructure upgrades' : 'Rail construction');
  return '';
}
export function planPlacement(m, n, tool, detail) {
  if (!validCell(n)) return 'Choose a tile on the map.';
  if (!canAfford(m,TOOLS[tool][2])) return 'Insufficient credits.';
  const site = siteAt(m,n);
  if (tool === 'signal') return !railDegree(m,n) ? 'Place signals on a rail node.' : m.signals[n] ? 'A signal is already installed here.' : '';
  if (tool === 'switch') return railDegree(m,n) < 3 ? 'A switch needs three or more branches.' : m.switches[n] ? 'Select Inspect to change this switch.' : '';
  if (tool === 'demolish') {
    if (site && !site.station && m.mode==='campaign' && SITES.some(([id])=>id===site.id) && !m.signals[n] && !m.switches[n]) {
      return 'This location belongs to the campaign map.';
    }
    if (nodeInUse(m,n) || Object.values(m.trains).some(t => t.at === site?.id || t.stops.includes(site?.id))) return 'This site or track serves an active train.';
    return m.signals[n] || m.switches[n] || site || railDegree(m,n) || m.terrain[n] === 'forest' ? '' : 'Nothing to remove here.';
  }
  if (tool === 'terrain') {
    if (m.mode !== 'sandbox') return 'Terrain editing is available in Creative Sandbox.';
    return site || railDegree(m,n) ? 'Clear the site and its tracks before terraforming.' :
      !['grass','forest','farm','rock','water'].includes(detail) ? 'Choose a terrain type.' : '';
  }
  if (['water','rock'].includes(m.terrain[n])) return 'Choose level, dry ground.';
  if (tool === 'station') return site?.station ? 'This location already has a station.' : '';
  if (tool === 'decor') return site || railDegree(m,n) ? 'Choose an empty tile.' : '';
  if (tool === 'building' || tool === 'industry') {
    if (tool === 'industry' && !Object.hasOwn(INDUSTRIES,detail ?? '')) return 'Choose an industry type.';
    return site ? 'This tile already has a site.' : '';
  }
  return 'Choose a construction tool.';
}
export function place(m,n,tool,detail) {
  const error = planPlacement(m,n,tool,detail);
  if (error) return error;
  const existing = siteAt(m,n);
  if (tool === 'signal') m.signals[n] = true;
  if (tool === 'switch') m.switches[n] = { branch: null };
  if (tool === 'decor') m.terrain[n] = 'forest';
  if (tool === 'terrain') m.terrain[n] = detail;
  if (tool === 'station' && existing) existing.station = true;
  if (tool === 'building' || tool === 'industry' || (tool === 'station' && !existing)) {
    const number = m.nextSite++;
    const kind = tool === 'industry' ? detail : 'town';
    const label = tool === 'industry' ? INDUSTRIES[kind][0] : tool === 'station' ? 'Wayside' : 'New Settlement';
    const id = 'site-' + number;
    m.sites[id] = newSite(id, label + ' ' + number, n, kind, tool === 'station');
  }
  if (tool === 'demolish') {
    if (m.signals[n]) delete m.signals[n];
    else if (m.switches[n]) delete m.switches[n];
    else if (existing?.station) existing.station = false;
    else if (existing) delete m.sites[existing.id];
    else if (railDegree(m,n)) {
      for (const p of neighbors[n]) {
        delete m.edges[edgeKey(n,p)];
        if (railDegree(m,p) < 3) delete m.switches[p];
        else if (m.switches[p]?.branch===n) m.switches[p].branch=null;
        if (!railDegree(m,p)) delete m.signals[p];
      }
    } else m.terrain[n] = 'grass';
  }
  m.revision++;
  m.scenery++;
  pay(m,TOOLS[tool][2],'Rail construction');
  return '';
}
export function changeSwitch(m,n) {
  const sw = m.switches[n];
  if (!sw || nodeInUse(m,n)) return false;
  const branches = [...neighbors[n].filter(p => m.edges[edgeKey(n,p)]), null];
  sw.branch = branches[(branches.indexOf(sw.branch)+1) % branches.length];
  m.revision++;
  return true;
}
export function upgrade(m,type) {
  if (!Object.hasOwn(RESEARCH,type) || m.research[type] >= 3) return 'Research is already complete.';
  const cost = RESEARCH[type][2] * (m.research[type]+1);
  if (!canAfford(m,cost)) return 'Insufficient credits.';
  m.research[type]++;
  pay(m,cost,'Research');
  return '';
}

const graphCache = new WeakMap();
function graph(m) {
  let state = graphCache.get(m);
  if (state?.revision === m.revision) return state.adjacency;
  const adjacency = Array.from({ length: cells }, () => []);
  for (const [id,e] of Object.entries(m.edges)) {
    adjacency[e.a].push([e.b,id,e]);
    adjacency[e.b].push([e.a,id,e]);
  }
  graphCache.set(m,{ revision: m.revision, adjacency });
  return adjacency;
}
function push(heap, item) {
  let i = heap.length;
  heap.push(item);
  while (i > 0) {
    const p = (i-1) >> 1;
    if (heap[p][0] <= item[0]) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = item;
}
function pop(heap) {
  const first = heap[0];
  const last = heap.pop();
  if (heap.length) {
    let i = 0;
    while (2*i+1 < heap.length) {
      let child = 2*i+1;
      if (child+1 < heap.length && heap[child+1][0] < heap[child][0]) child++;
      if (last[0] <= heap[child][0]) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = last;
  }
  return first;
}
export function findPath(m, from, to, options = {}) {
  if (!validCell(from) || !validCell(to) || from === to) return null;
  const { electric = false, blocked = null, ignoreSwitch = false } = options;
  if (blocked?.has(nres(from)) || blocked?.has(nres(to))) return null;
  const adjacency = graph(m);
  const heap = [[0,from,-1]];
  const distance = new Map([[from+'/-1',0]]);
  const previous = new Map();
  while (heap.length) {
    const [g,n,prior] = pop(heap);
    const id = n+'/'+prior;
    if (g !== distance.get(id)) continue;
    if (n === to) {
      const path = [];
      for (let p = id; p; p = previous.get(p)) path.push(Number(p.split('/')[0]));
      if (new Set(path).size === path.length) return path.reverse();
      continue;
    }
    for (const [next,edgeId,e] of adjacency[n]) {
      if (next === prior || (electric && !e.electric) || blocked?.has(nres(next)) || blocked?.has(eres(edgeId))) continue;
      const forced = !ignoreSwitch && m.switches[n]?.branch;
      if (forced !== null && forced !== false && forced !== undefined && forced !== next && forced !== prior) continue;
      const nextId = next+'/'+n;
      const score = g + unit(xy(n),xy(next)) * (e.kind === 'tunnel' ? 1.24 : e.kind === 'bridge' ? 1.13 : 1);
      if (score >= (distance.get(nextId) ?? Infinity)) continue;
      distance.set(nextId,score);
      previous.set(nextId,id);
      push(heap,[score,next,n]);
    }
  }
  return null;
}
function railPoints(a,b,kind) {
  const p = xy(a), q = xy(b);
  if (kind !== 'curve') return [p,q];
  const cx = (p.x+q.x)/2 + (q.y-p.y) * .28;
  const cy = (p.y+q.y)/2 - (q.x-p.x) * .28;
  return Array.from({ length: 13 }, (_, i) => {
    const t = i/12, r = 1-t;
    return at(r*r*p.x + 2*r*t*cx + t*t*q.x, r*r*p.y + 2*r*t*cy + t*t*q.y);
  });
}
export function edgePoints(edge, from = edge.a) {
  const points = railPoints(edge.a,edge.b,edge.kind);
  return from === edge.a ? points : points.reverse();
}
function berthPoints(n, berth) {
  const { x,y } = xy(n);
  const angles = [2.5,.78,-.88,-2.3,1.63,-1.58];
  const angle = angles[berth];
  return [at(x,y),at(x+Math.cos(angle)*berthLength,y+Math.sin(angle)*berthLength)];
}
function append(points, next, total) {
  for (const p of next.slice(1)) {
    total += unit(points.at(-1),p);
    points.push({ ...p, d: total });
  }
  return total;
}
function geometry(m,nodes,originBay,destBay) {
  const origin = berthPoints(nodes[0],originBay).reverse();
  const points = [{ ...origin[0], d: 0 }];
  let length = append(points,origin,0);
  const bounds = [{ key: nres(nodes[0]), start: length, end: length }];
  const limits = [{ end: length, kind: 'platform' }];
  for (let i = 1; i < nodes.length; i++) {
    const id = edgeKey(nodes[i-1],nodes[i]);
    const edge = m.edges[id];
    const start = length;
    length = append(points,edgePoints(edge,nodes[i-1]),length);
    bounds.push({ key: eres(id), start, end: length },{ key: nres(nodes[i]), start: length, end: length });
    limits.push({ end: length, kind: edge.kind });
  }
  length = append(points,berthPoints(nodes.at(-1),destBay),length);
  limits.push({ end: length, kind: 'platform' });
  return { points, limits, bounds, length };
}
const legCache = new WeakMap();
export function trainGeometry(m,t) {
  let entry = legCache.get(t);
  if (entry?.leg === t.leg && entry?.at === t.at && entry?.bay === t.bay) return entry.geo;
  let geo;
  if (t.leg) geo = geometry(m,t.leg.nodes,t.leg.originBay,t.leg.destBay);
  else {
    const pair = berthPoints(m.sites[t.at].n,t.bay);
    geo = { points: [{ ...pair[0], d: 0 },{ ...pair[1], d: berthLength }], length: berthLength };
  }
  legCache.set(t,{ leg: t.leg, at: t.at, bay: t.bay, geo });
  return geo;
}
export function sample(points,d) {
  d = clamp(d,0,points.at(-1).d);
  let lo = 1, hi = points.length-1;
  while (lo < hi) {
    const middle = (lo+hi) >> 1;
    if (points[middle].d < d) lo = middle+1;
    else hi = middle;
  }
  const p = points[lo-1], q = points[lo], ratio = (d-p.d)/(q.d-p.d);
  return { x: p.x+(q.x-p.x)*ratio, y: p.y+(q.y-p.y)*ratio, dx: q.x-p.x, dy: q.y-p.y };
}
export function trainCars(m,t,offset = 0) {
  const geo = trainGeometry(m,t);
  const active = Boolean(t.leg);
  const stop=active && t.leg.granted<geo.bounds.length ? geo.bounds[t.leg.granted].start-.19 : geo.length;
  const lead = active ? Math.min(stop,t.distance+offset) : berthLength;
  return [t.loco,...t.wagons].map((kind,i) => {
    const physical = t.reversed ? t.wagons.length-i : i;
    return { ...sample(geo.points,lead-physical*spacing), kind, engine: i === 0,
      direction: t.reversed ? -1 : 1, index:i };
  });
}
export function reservations(m) {
  const reserved = new Map(), occupied = new Map();
  for (const t of Object.values(m.trains)) {
    if (!t.leg) continue;
    const rear = t.distance-tailLength(t);
    for (const block of trainGeometry(m,t).bounds.slice(0,t.leg.granted)) {
      if (block.end + .10 >= rear) reserved.set(block.key,t.id);
      if (block.end + .10 >= rear && block.start - .11 <= t.distance) occupied.set(block.key,t.id);
    }
  }
  return { reserved, occupied };
}
export function signalState(m,n,lock = reservations(m).reserved) {
  if (lock.has(nres(n))) return 'red';
  const rails = graph(m)[n];
  return rails.some(([next,id]) => !lock.has(nres(next)) && !lock.has(eres(id))) ? 'green' : 'red';
}
function occupiedBays(m,id,except) {
  const busy = new Map();
  for (const t of Object.values(m.trains)) {
    if (t.id === except) continue;
    if (!t.leg && t.at === id) busy.set(t.bay,t.id);
    if (t.leg?.dest === id) busy.set(t.leg.destBay,t.id);
    if (t.leg && t.at === id && t.distance < berthLength + tailLength(t)) busy.set(t.leg.originBay,t.id);
  }
  return busy;
}
function availableBay(m,id,except) {
  const busy=occupiedBays(m,id,except);
  for (let i=0;i<stationCapacity(m);i++) if (!busy.has(i)) return i;
  return -1;
}
export function quoteTrain(m, { from, to, stops = [from,to], cargo, loco, wagon, number }, except) {
  const loc = LOCOS[loco], stock = STOCK[wagon];
  if (!loc || !stock || !Number.isInteger(number) || number < 1 || number > loc[3]) return { error: 'Choose a locomotive and a compatible sized consist.' };
  if (stops.length < 2 || stops.length > 6 || new Set(stops).size !== stops.length || stops.some(id => !m.sites[id]?.station)) return { error: 'Choose distinct stations for your service.' };
  if (stops[0] !== from || stops.at(-1) !== to || !stock[3].includes(cargo)) return { error: 'The wagon or service endpoints are incompatible.' };
  if (cargo === 'Passengers' ? stops.some(id => m.sites[id].kind !== 'town') :
    cargoOffered(m.sites[from]) !== cargo || !cargoAccepted(m.sites[to],cargo)) return { error: 'Choose a producer and a destination that accepts this cargo.' };
  const cost = loc[4] + stock[2] * number;
  const bay = availableBay(m,except ? m.trains[except].at : from,except);
  if (bay < 0 && !except) return { error: 'This origin has no free platform. Start elsewhere or improve Logistics Management.' };
  if (!except && !canAfford(m,cost)) return { error: 'Insufficient credits.' };
  return { bay, cost, stops, error: '' };
}
export function buyTrain(m, specification, gifted = false) {
  const quote = quoteTrain(m,specification);
  if (quote.error && !(gifted && quote.cost)) return { error: quote.error };
  const { from,cargo,loco,wagon,number } = specification;
  const t = {
    id: 'R' + String(m.nextTrain++).padStart(2,'0'), at: from, stops: [...quote.stops],
    cargo, loco, wagons: Array(number).fill(wagon), bay: quote.bay, leg: null,
    distance: 0, speed: 0, direction: 1, reversed: true, dwell: .65, retry: 0, wait: 0,
    enabled: true, load: 0, loadOrigin: null, loadDest: null, trips: 0, revenue: 0, expense: 0,
    note: 'On platform', arrival: false, activity: '', servicePriority: m.nextTrain,
  };
  m.trains[t.id] = t;
  if (!gifted) {
    pay(m,LOCOS[loco][4],'Locomotives',t);
    pay(m,STOCK[wagon][2]*number,'Rolling stock',t);
  }
  return { train: t };
}
export function setService(m,t,specification) {
  if (t.leg || t.load) return 'Hold the train and wait for it to arrive and unload first.';
  const quote = quoteTrain(m,{ ...specification, loco: t.loco,wagon: t.wagons[0],number: t.wagons.length },t.id);
  if (quote.error) return quote.error;
  if (!quote.stops.includes(t.at)) return 'Include the station where the train is parked.';
  t.stops = [...quote.stops];
  t.cargo = specification.cargo;
  t.direction = t.at === t.stops.at(-1) ? -1 : 1;
  t.retry = 0;
  t.wait = 0;
  return '';
}
export function retireTrain(m,id) {
  const t = m.trains[id];
  if (!t || t.leg) return 'Hold the train until it reaches a platform before withdrawing it.';
  if (t.load > 0) return 'Resume service to unload first.';
  if (m.mode !== 'sandbox') charge(m,LOCOS[t.loco][4]*.35,'Rolling stock resale',t);
  delete m.trains[id];
  return '';
}
function increment(m,key,qty) {
  m.counts[key] = (m.counts[key] ?? 0) + qty;
}
function touchTown(m,site,amount,freight) {
  site.lastService = m.clock;
  site.visits++;
  if (site.kind !== 'town') return;
  site.growth += amount * (freight ? .65 : .32);
  site.delivered += amount;
  const stage = THRESHOLDS.findLastIndex(score => site.growth >= score);
  if (stage > site.stage) {
    site.population += (stage-site.stage) * 28;
    site.stage = stage;
  }
}
function unload(m,t) {
  if (!t.load || t.at !== t.loadDest) return;
  const site = m.sites[t.at];
  const passenger = t.cargo === 'Passengers';
  const room = site.kind === 'town' ? t.load : Math.max(0,capacity(m)-(site.inventory[t.cargo] ?? 0));
  const amount = Math.min(t.load,room);
  if (!amount) { t.note = 'Destination storage is full'; t.activity = ''; return; }
  if (!passenger) site.inventory[t.cargo] = Math.min(capacity(m),(site.inventory[t.cargo] ?? 0) + amount);
  const a = xy(m.sites[t.loadOrigin].n), b = xy(site.n);
  charge(m,amount * ((passenger ? 8 : 14) + unit(a,b) * (passenger ? 2.5 : 3.1)),passenger ? 'Passenger fares' : 'Freight deliveries',t);
  const key = progressKey(t.loadOrigin,t.at,t.cargo);
  increment(m,key,amount);
  if (!passenger) {
    const contract = m.contracts[key] ??= { units: 0, completed: 0 };
    contract.units += amount;
    const batches = Math.floor(contract.units / 30);
    if (batches > contract.completed) {
      charge(m,(batches-contract.completed)*430,'Industry contracts',t);
      contract.completed = batches;
    }
  }
  touchTown(m,site,amount,!passenger);
  if (passenger) touchTown(m,m.sites[t.loadOrigin],amount*.35,false);
  t.load -= amount;
  if (t.loco === 'electric' && !t.load) increment(m,'electricTrip',1);
  t.activity = 'Unloading ' + t.cargo.toLowerCase();
  if (!t.load) t.loadOrigin = t.loadDest = null;
}
function load(m,t,dest) {
  if (t.load) return;
  const origin = m.sites[t.at], target = m.sites[dest];
  const passenger = t.cargo === 'Passengers';
  const capacity = t.wagons.reduce((sum,w) => sum + STOCK[w][1],0);
  if (!passenger && (cargoOffered(origin) !== t.cargo || !cargoAccepted(target,t.cargo))) return;
  const inventory = passenger ? origin.queues : origin.inventory;
  const key = passenger ? dest : t.cargo;
  const amount = Math.min(capacity,Math.floor(inventory[key] ?? 0));
  if (!amount) return;
  inventory[key] -= amount;
  t.load = amount;
  t.loadOrigin = origin.id;
  t.loadDest = dest;
  t.activity = 'Loading ' + t.cargo.toLowerCase();
}
function produce(m) {
  for (const site of Object.values(m.sites)) {
    if (site.kind === 'town') {
      for (const id of Object.keys(site.queues)) {
        const other=m.sites[id];
        if (!other?.station || !site.station || !reachable(m,site.n,other.n,false)) delete site.queues[id];
      }
      const needs = townNeeds(site);
      const supplied = needs.filter(good => (site.inventory[good] ?? 0) >= 1);
      for (const good of supplied) site.inventory[good]--;
      if (m.clock-site.lastService < 75 && site.delivered > 0) {
        site.population += (.18 + site.stage*.22)*(1+supplied.length*.22);
      }
      continue;
    }
    const [,product,inputs,rate] = INDUSTRIES[site.kind];
    const runs = Object.entries(inputs);
    if ((site.inventory[product] ?? 0) + rate > capacity(m) || runs.some(([cargo,n]) => (site.inventory[cargo] ?? 0) < n)) continue;
    for (const [cargo,n] of runs) site.inventory[cargo] -= n;
    site.inventory[product] = (site.inventory[product] ?? 0) + rate;
  }
  const visited = new Set();
  for (const t of Object.values(m.trains)) {
    if (t.cargo !== 'Passengers' || !t.enabled) continue;
      for (let i = 1; i < t.stops.length; i++) {
      const a = m.sites[t.stops[i-1]], b = m.sites[t.stops[i]];
      const id = [a.id,b.id].sort().join('|');
      if (visited.has(id) || !reachable(m,a.n,b.n,t.loco === 'electric')) continue;
      visited.add(id);
      for (const [origin,dest] of [[a,b],[b,a]]) {
        const room = 30 + origin.stage*12 + m.research.logistics*18;
        const arrivals = 4 + origin.stage*2 + dest.stage;
        origin.queues[dest.id] = Math.min(room,(origin.queues[dest.id] ?? 0) + arrivals);
      }
    }
  }
  for (const t of Object.values(m.trains)) if (!t.leg && t.load && t.loadDest === t.at) unload(m,t);
}
const reachCache = new WeakMap();
function reachable(m, a,b,electric) {
  let memo = reachCache.get(m);
  if (memo?.revision !== m.revision) {
    memo = { revision: m.revision, paths: new Map() };
    reachCache.set(m,memo);
  }
  const id = edgeKey(a,b)+(electric?'E':'');
  if (!memo.paths.has(id)) memo.paths.set(id,Boolean(findPath(m,a,b,{ electric })));
  return memo.paths.get(id);
}
function orderOnLine(nodes, other) {
  const first = new Map(nodes.slice(1).map((n,i) => [edgeKey(n,nodes[i]),n]));
  let shared = false;
  for (let i=1;i<other.length;i++) {
    const match = first.get(edgeKey(other[i],other[i-1]));
    if (match === undefined) continue;
    if (match !== other[i]) return false;
    shared = true;
  }
  return shared;
}
function authority(m,bounds,granted,blocked) {
  const stop = bounds.findIndex((block,i) => i>=granted && blocked.has(block.key));
  if (stop < 0) return bounds.length;
  for (let i=stop;i>granted;i--) {
    const block = bounds[i];
    if (block.key.startsWith('n') && m.signals[Number(block.key.slice(1))]) return i;
  }
  return granted;
}
function nextStop(t) {
  const index=t.stops.indexOf(t.at);
  const direction=index===0 ? 1 : index===t.stops.length-1 ? -1 : t.direction;
  return { direction,dest:t.stops[index+direction] };
}
function dispatch(m,t,locks) {
  const { direction,dest }=nextStop(t);
  const source = m.sites[t.at], target = m.sites[dest];
  if (!source?.station || !target?.station) { t.note = 'Station unavailable'; return; }
  const electric = t.loco === 'electric';
  if (!reachable(m,source.n,target.n,electric)) {
    t.note = electric ? 'Needs a connected electrified path' : 'Waiting for connected track';
    t.wait = 0;
    return;
  }
  if (t.load > 0 && t.loadDest === t.at) { t.note = 'Destination storage is full'; return; }
  const destBay = availableBay(m,dest,t.id);
  if (destBay < 0) { t.note = 'Waiting for a destination platform'; t.wait++; return; }
  let nodes = findPath(m,source.n,target.n,{ electric, blocked: new Set(locks.keys()) });
  if (!nodes && Object.keys(m.signals).length) {
    nodes = findPath(m,source.n,target.n,{ electric });
    const opponents = new Set();
    for (const [i,n] of nodes.entries()) {
      if (locks.has(nres(n))) opponents.add(locks.get(nres(n)));
      if (i && locks.has(eres(edgeKey(nodes[i-1],n)))) opponents.add(locks.get(eres(edgeKey(nodes[i-1],n))));
    }
    // A signalled prefix may follow traffic in the same direction. Opposing
    // movements need a clear alternate route or must wait off the main line.
    if ([...opponents].some(id => !orderOnLine(nodes,m.trains[id].leg.nodes))) nodes = null;
  }
  if (!nodes) { t.note = 'Red block · waiting for clearance'; t.wait++; return; }
  const edges = nodes.slice(1).map((n,i) => edgeKey(nodes[i],n));
  const geo = geometry(m,nodes,t.bay,destBay);
  const granted = authority(m,geo.bounds,0,locks);
  if (!granted) { t.note = 'Red block · waiting for clearance'; t.wait++; return; }
  const leg = { nodes, edges, dest, destBay, originBay: t.bay, granted };
  const coldStart = !t.arrival;
  t.direction = direction;
  t.leg = leg;
  t.retry = .3;
  t.distance = t.wagons.length*spacing;
  t.speed = 0;
  t.wait = 0;
  t.note = 'Departing ' + source.name;
  t.reversed = coldStart ? false : !t.reversed;
  t.arrival = true;
  t.activity = '';
  load(m,t,dest);
  t.dwell = (t.activity ? 1.45 : .5) / (1 + m.research.logistics*.27);
  for (const b of geo.bounds.slice(0,granted)) locks.set(b.key,t.id);
}
const limits = { track: 3.15, curve: 1.65, bridge: 2, tunnel: 1.55, platform: 1.4 };
function motion(m,t,dt) {
  const geo = trainGeometry(m,t), loc = LOCOS[t.loco], upgrade = m.research.locomotives;
  const ahead = t.distance+.035;
  const braking = 1.65 + loc[2]*.26;
  const stop = t.leg.granted < geo.bounds.length ? geo.bounds[t.leg.granted].start-.19 : geo.length;
  let cap = Math.min(loc[1]*(1+upgrade*.1),Math.sqrt(Math.max(0,2*braking*(stop-t.distance))));
  for (let i = 0; i < geo.limits.length; i++) {
    const limit = geo.limits[i];
    if (limit.end <= ahead) continue;
    const start = i ? geo.limits[i-1].end : 0;
    const base = limits[limit.kind]*(limit.kind === 'platform' ? 1 : 1+m.research.engineering*.11);
    cap = Math.min(cap,Math.sqrt(base*base + 2*braking*Math.max(0,start-ahead)));
  }
  if (m.weatherOn) cap *= Math.min(1,WEATHER[m.weather]+m.research.engineering*.035);
  const target = Math.max(.08,cap);
  const acceleration = loc[2]*(1+upgrade*.12)/(1+t.wagons.length*.09);
  t.speed += clamp(target-t.speed,-braking*dt,acceleration*dt);
  t.distance = Math.min(stop,t.distance+t.speed*dt);
  if (t.leg.granted < geo.bounds.length && stop-t.distance < .002) {
    t.wait+=dt/.38;
    t.speed=0;
    t.note='Waiting at red signal';
    return;
  }
  t.wait=0;
  if (t.distance < geo.length-.003) {
    t.note = t.distance < berthLength ? 'Departing ' + m.sites[t.at].name : 'En route to ' + m.sites[t.leg.dest].name;
    return;
  }
  const leg = t.leg;
  t.at = leg.dest;
  t.bay = leg.destBay;
  t.leg = null;
  t.distance = 0;
  t.speed = 0;
  t.trips++;
  t.note = 'Arrived at ' + m.sites[t.at].name;
  t.activity = '';
  t.dwell = 2.15/(1+m.research.logistics*.27);
  unload(m,t);
  pay(m,round(geo.length*loc[5]*(1-upgrade*.16)),t.loco === 'electric' ? 'Electricity' : 'Fuel',t);
}
function rerouteAtSignal(m,t,geo,locks) {
  const stop=geo.bounds[t.leg.granted];
  if (!stop?.key.startsWith('n') || stop.start-t.distance>.25) return false;
  const leg=t.leg;
  const junction=Number(stop.key.slice(1));
  const prefix=leg.nodes.slice(0,leg.nodes.indexOf(junction));
  const blocked=new Set([...locks].filter(([,id])=>id!==t.id).map(([k])=>k));
  for (const n of prefix) blocked.add(nres(n));
  const alternate=findPath(m,junction,m.sites[leg.dest].n,{ electric:t.loco==='electric',blocked });
  if (!alternate) return false;
  const incoming=m.switches[junction]?.branch;
  if (incoming!=null && incoming!==prefix.at(-1) && incoming!==alternate[1]) return false;
  const nodes=[...prefix,...alternate];
  const edges=nodes.slice(1).map((n,i)=>edgeKey(nodes[i],n));
  t.leg={ ...leg,nodes,edges,granted:nodes.length*2-1 };
  return true;
}
export function trafficWarning(m,t) {
  if ((!t.enabled && !t.leg) || t.wait<12) return '';
  const { reserved }=reservations(m);
  const visited=new Set();
  const ancestry=new Set();
  function dependsOn(train) {
    if (ancestry.has(train.id)) return true;
    if (visited.has(train.id) || train.wait<1) return false;
    visited.add(train.id);
    ancestry.add(train.id);
    let blockers=[];
    if (train.leg) {
      const next=trainGeometry(m,train).bounds.slice(train.leg.granted).find(block=>reserved.has(block.key));
      if (next) blockers=[reserved.get(next.key)];
    } else if (train.enabled) {
      const { dest }=nextStop(train);
      const bays=occupiedBays(m,dest,train.id);
      if (bays.size>=stationCapacity(m)) blockers=[...bays.values()];
    }
    const cyclic=blockers.some(id=>id!==train.id && m.trains[id] && dependsOn(m.trains[id]));
    ancestry.delete(train.id);
    return cyclic;
  }
  if (dependsOn(t)) return 'Deadlock detected. Add a clear bypass or platform capacity, or withdraw a blocked train once parked.';
  if (!t.leg && t.note.includes('platform')) return 'All destination platforms are assigned. Develop Logistics Management or withdraw an idle train.';
  return 'Traffic congestion. Check signal blocks and passing routes. Blocks clear after the train tail passes.';
}
function loops(m) {
  const adjacency = graph(m), visited = new Set();
  let components = 0, nodes = 0;
  for (let n=0;n<cells;n++) {
    if (!adjacency[n].length) continue;
    nodes++;
    if (visited.has(n)) continue;
    components++;
    const stack = [n];
    visited.add(n);
    while (stack.length) {
      for (const [next] of adjacency[stack.pop()]) if (!visited.has(next)) { visited.add(next); stack.push(next); }
    }
  }
  return Object.keys(m.edges).length-nodes+components;
}
export function objectives(m) {
  if (m.mode !== 'campaign') return [];
  const mission = MISSIONS[m.missionIndex];
  const edges = Object.values(m.edges);
  const checks = mission.services.map(req => ({
    label: `${req.cargo} · ${m.sites[req.from]?.name} → ${m.sites[req.to]?.name}`,
    value: m.counts[progressKey(req.from,req.to,req.cargo)] ?? 0, target: req.count, site: req.to,
  }));
  for (const [id,target] of Object.entries(mission.works)) {
    let value = m.counts[id] ?? m.research[id] ?? 0;
    if (['bridge','curve','tunnel'].includes(id)) value = edges.filter(e => !e.starting && e.kind === id).length;
    if (id === 'electric') value = edges.filter(e => e.electric).length;
    if (id === 'switch') value = Object.keys(m.switches).length;
    if (id === 'signal') value = Object.keys(m.signals).length;
    if (id === 'loop') value = loops(m);
    if (id === 'trains') value = Object.values(m.trains).filter(t => t.enabled && t.trips).length;
    checks.push({ label: WORK_LABELS[id], value, target });
  }
  if (mission.town) checks.push({ label: `${m.sites[mission.town].name} growth stage`, value: m.sites[mission.town].stage, target: mission.stage, site: mission.town });
  return checks;
}
export function step(m,dt = STEP) {
  m.clock += dt;
  const production = Math.floor(m.clock/3);
  if (production > m.productionTick) { m.productionTick = production; produce(m); }
  const upkeep = Math.floor(m.clock/42);
  if (upkeep > m.financeTick) {
    m.financeTick = upkeep;
    pay(m,Object.keys(m.edges).length*.8 + Object.values(m.sites).filter(s => s.station).length*1.3,'Infrastructure maintenance');
    for (const t of Object.values(m.trains)) pay(m,7+t.wagons.length*2.25,'Fleet maintenance',t);
  }
  const weatherCycle = Math.floor(m.clock/45);
  if (m.weatherOn && (weatherCycle !== Math.floor((m.clock-dt)/45))) {
    const types = season(m) === 'Winter' ? ['Snowfall','Clear','Fog','Snowfall'] : ['Clear','Rain','Fog','Thunderstorm','Clear'];
    m.weather = types[Math.floor(tileHash(weatherCycle,m.seasonOffset,m.seed)*types.length)];
  }
  const trains = Object.values(m.trains);
  const due = [], ahead = [];
  for (const t of trains) {
    if (t.dwell > 0) { t.dwell -= dt; continue; }
    if (t.leg) {
      motion(m,t,dt);
      if (t.leg && t.leg.granted < trainGeometry(m,t).bounds.length && (t.retry -= dt) <= 0) {
        ahead.push(t);
        t.retry = .27;
      }
    } else if (t.enabled && (t.retry -= dt) <= 0) {
      due.push(t);
      t.retry = .38;
    } else if (!t.enabled) t.note = 'Held on platform';
  }
  if (ahead.length || due.length) {
    const locks = reservations(m).reserved;
    for (const t of ahead) {
      const geo=trainGeometry(m,t);
      const { granted }=t.leg;
      t.leg.granted=authority(m,geo.bounds,granted,locks);
      const redirected=t.leg.granted===granted && rerouteAtSignal(m,t,geo,locks);
      const available=redirected?trainGeometry(m,t).bounds:geo.bounds;
      for (const b of available.slice(granted,t.leg.granted)) locks.set(b.key,t.id);
    }
    due.sort((a,b) => b.wait-a.wait || a.servicePriority-b.servicePriority);
    for (const t of due) dispatch(m,t,locks);
  }
  if (m.mode === 'campaign' && !m.complete && Math.floor(m.clock*2) !== Math.floor((m.clock-dt)*2) &&
    objectives(m).every(o => o.value >= o.target)) {
    m.complete = true;
    if (!m.rewarded.includes(m.missionIndex)) {
      m.rewarded.push(m.missionIndex);
      m.progress.push(m.missionIndex);
      charge(m,MISSIONS[m.missionIndex].reward,'Mission rewards');
    }
  }
}
export function serialize(m) { return JSON.stringify({ version: SAVE_VERSION, model: m }); }
function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
const nonnegative = n => Number.isFinite(n) && n >= 0;
const validStock = (id,t) => Object.hasOwn(STOCK,id) && STOCK[id][3].includes(t.cargo);
export function deserialize(raw,mode) {
  if (typeof raw !== 'string' || raw.length > 2000000) throw new Error('This save is missing or too large.');
  const save = JSON.parse(raw);
  const m = save?.model;
  if (save?.version !== SAVE_VERSION || !record(m) || m.mode !== mode || !Object.hasOwn(MODES,mode) ||
    typeof m.seedText !== 'string' || !Number.isInteger(m.seed) || !Object.hasOwn(WEATHER,m.weather) ||
    !Number.isInteger(m.seasonOffset) || m.seasonOffset < 0 || m.seasonOffset > 3 ||
    !Number.isInteger(m.missionIndex) || !MISSIONS[m.missionIndex] || !Array.isArray(m.progress) || !Array.isArray(m.rewarded) ||
    [...m.progress,...m.rewarded].some(x => !Number.isInteger(x) || !MISSIONS[x]) ||
    typeof m.complete !== 'boolean' || !nonnegative(m.clock) || !Number.isFinite(m.funds) || ![0,1,2,4].includes(m.motion) || typeof m.weatherOn !== 'boolean' ||
    !['revision','scenery','productionTick','financeTick','nextTrain','nextSite'].every(k => Number.isSafeInteger(m[k]) && m[k] >= 0) ||
    !Array.isArray(m.terrain) || m.terrain.length !== cells || m.terrain.some(terrain => !['grass','forest','farm','water','rock'].includes(terrain)) ||
    !['edges','sites','trains','signals','switches','counts','research','contracts','ledger'].every(k => record(m[k])) ||
    !record(m.ledger.categories) || !Array.isArray(m.ledger.entries) || !nonnegative(m.ledger.expense) || !nonnegative(m.ledger.revenue) ||
    m.ledger.entries.some(e=>!record(e) || !Number.isFinite(e.amount) || !nonnegative(e.time) || typeof e.category!=='string') ||
    Object.values(m.ledger.categories).some(v=>!record(v) || !nonnegative(v.revenue) || !nonnegative(v.expense)) ||
    Object.values(m.counts).some(v=>!nonnegative(v)) ||
    Object.values(m.contracts).some(c=>!record(c) || !nonnegative(c.units) || !nonnegative(c.completed)) ||
    Object.keys(RESEARCH).some(k => !Number.isInteger(m.research[k]) || m.research[k] < 0 || m.research[k] > 3)) throw new Error('Unrecognized railway save.');
  for (const [id,e] of Object.entries(m.edges)) {
    if (!record(e) || id !== edgeKey(e.a,e.b) || !adjacent(e.a,e.b) || m.edges[diagonalOpposite(e.a,e.b)] ||
      !['track','curve','tunnel','bridge'].includes(e.kind) || typeof e.electric !== 'boolean') throw new Error('Invalid rail geometry.');
  }
  if (m.mode==='campaign' && SITES.some(([id])=>!Object.hasOwn(m.sites,id))) throw new Error('Campaign locations are missing.');
  const validNodes = new Set();
  for (const [id,s] of Object.entries(m.sites)) {
    if (!record(s) || s.id !== id || !validCell(s.n) || validNodes.has(s.n) || typeof s.name !== 'string' ||
      !(s.kind === 'town' || Object.hasOwn(INDUSTRIES,s.kind)) || !record(s.inventory) || !record(s.queues) ||
      [...Object.values(s.inventory),...Object.values(s.queues),s.growth,s.population,s.delivered,s.visits].some(v => !nonnegative(v)) ||
      !Number.isFinite(s.lastService) || typeof s.station !== 'boolean' || !Number.isInteger(s.stage) || s.stage < 0 || s.stage > 4) throw new Error('Invalid station or inventory.');
    validNodes.add(s.n);
  }
  for (const [n,sw] of Object.entries(m.switches)) {
    if (!validCell(Number(n)) || !record(sw) || railDegree(m,Number(n)) < 3 ||
      (sw.branch !== null && !m.edges[edgeKey(Number(n),sw.branch)])) throw new Error('Invalid switch.');
  }
  if (Object.keys(m.signals).some(n => !validCell(Number(n)) || !railDegree(m,Number(n)))) throw new Error('Invalid signal.');
  const blocks = new Set(), bays = new Set();
  const checkBay = (id,bay) => {
    const k = id+'|'+bay;
    if (!Number.isInteger(bay) || bay < 0 || bay >= stationCapacity(m) || bays.has(k)) throw new Error('Platform assignments conflict.');
    bays.add(k);
  };
  for (const [id,t] of Object.entries(m.trains)) {
    if (!record(t) || id !== t.id || !Object.hasOwn(LOCOS,t.loco) || !m.sites[t.at]?.station ||
      !Array.isArray(t.wagons) || !t.wagons.length || t.wagons.length > LOCOS[t.loco][3] || !t.wagons.every(w => validStock(w,t)) ||
      !Array.isArray(t.stops) || t.stops.length < 2 || !t.stops.includes(t.at) || new Set(t.stops).size !== t.stops.length ||
      !t.stops.every(s => m.sites[s]?.station) || ![1,-1].includes(t.direction) ||
      !['enabled','arrival','reversed'].every(k=>typeof t[k]==='boolean') || !nonnegative(t.servicePriority) ||
      !nonnegative(t.distance) || !nonnegative(t.speed) || !nonnegative(t.load) || !Number.isFinite(t.dwell) ||
      !Number.isFinite(t.retry) || !nonnegative(t.wait) || !nonnegative(t.trips) || !nonnegative(t.revenue) || !nonnegative(t.expense) ||
      (t.load && (!m.sites[t.loadOrigin] || !m.sites[t.loadDest] || t.load > t.wagons.reduce((sum,w) => sum+STOCK[w][1],0))))
      throw new Error('Invalid train or service.');
    if (!t.leg) { checkBay(t.at,t.bay); continue; }
    const l = t.leg;
    if (!record(l) || !t.stops.includes(l.dest) || t.at === l.dest || !Array.isArray(l.nodes) || !Array.isArray(l.edges) ||
      l.nodes.length < 2 || new Set(l.nodes).size !== l.nodes.length || l.edges.length !== l.nodes.length-1 ||
      l.nodes[0] !== m.sites[t.at].n || l.nodes.at(-1) !== m.sites[l.dest].n ||
      l.edges.some((edge,i) => !m.edges[edge] || edge !== edgeKey(l.nodes[i],l.nodes[i+1]) ||
        (t.loco === 'electric' && !m.edges[edge].electric)) ||
      !Number.isInteger(l.originBay) || l.originBay !== t.bay || l.originBay < 0 || l.originBay >= stationCapacity(m))
      throw new Error('A train path is disconnected.');
    checkBay(l.dest,l.destBay);
    if (t.distance < berthLength + tailLength(t)) checkBay(t.at,l.originBay);
    const geo = trainGeometry(m,t);
    if (!Number.isInteger(l.granted) || l.granted<1 || l.granted>geo.bounds.length ||
      t.distance > (l.granted<geo.bounds.length ? geo.bounds[l.granted].start-.19 : geo.length)+.001) throw new Error('Invalid train position.');
    for (const b of geo.bounds.slice(0,l.granted).filter(b => b.end+.10 >= t.distance-tailLength(t))) {
      if (blocks.has(b.key)) throw new Error('Train reservations conflict.');
      blocks.add(b.key);
    }
  }
  return m;
}
