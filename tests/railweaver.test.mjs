import test from 'node:test';
import assert from 'node:assert/strict';
import { SIZE, STEP, MISSIONS, LOCOS, STOCK, key, xy, edgeKey } from '../games/railweaver/data.mjs';
import {
  newGame, findPath, buildTrack, place, changeSwitch, railDegree, terrainTool, buyTrain, trainCars, trainGeometry,
  step, reservations, signalState, deserialize, serialize, objectives, wagonFor, upgrade, planTrack, edgePoints, trafficWarning, retireTrain,
} from '../games/railweaver/simulation.mjs';

function advance(m, seconds) {
  for (let i=0;i<seconds/STEP;i++) step(m);
}
function line(m,a,b,kind) {
  const error=buildTrack(m,a,b,kind);
  assert.equal(error,'',`lay ${kind} from ${JSON.stringify(xy(a))} to ${JSON.stringify(xy(b))}: ${error}`);
}
function addSiteTool(m,n,tool,detail) { assert.equal(place(m,n,tool,detail),''); }
function connect(m,from,to,preferCurve=false) {
  const path=constructionPath(m,from,to);
  for (let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],id=edgeKey(a,b);
    if (m.edges[id]) continue;
    const needed=terrainTool(m,a,b);
    line(m,a,b,needed==='track'&&preferCurve?'curve':needed);
  }
  return path;
}
function constructionPath(m,from,to) {
  const pending=[[0,from]], costs=new Map([[from,0]]), previous=new Map();
  while (pending.length) {
    pending.sort((a,b)=>b[0]-a[0]);
    const [cost,n]=pending.pop();
    if (n===to) {
      const path=[n];
      while (previous.has(path[0])) path.unshift(previous.get(path[0]));
      return path;
    }
    if (cost!==costs.get(n)) continue;
    const {x,y}=xy(n);
    for (const [a,b] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
      if (a<0 || a>=SIZE || b<0 || b>=SIZE) continue;
      const next=key(a,b);
      const kind=terrainTool(m,n,next);
      const edge=m.edges[edgeKey(n,next)];
      const score=cost+(edge?.kind==='track'?.55:kind==='track'?1:kind==='bridge'?3.4:4.4);
      if (score>=(costs.get(next)??Infinity)) continue;
      costs.set(next,score);
      previous.set(next,n);
      pending.push([score,next]);
    }
  }
  throw Error('No construction route');
}
function straightCivil(m,x1,x2,y,mode) {
  for (let x=x1;x<x2;x++) {
    const a=key(x,y), b=key(x+1,y);
    if (!m.edges[edgeKey(a,b)]) line(m,a,b,mode ?? terrainTool(m,a,b));
  }
}
function makePassingLoop(m) {
  straightCivil(m,9,11,11);
  connect(m,key(9,11),key(9,10));
  straightCivil(m,9,11,10);
  connect(m,key(11,10),key(11,11));
}
function buildMission(m,mission) {
  for (const k of ['engineering','locomotives','logistics']) if (mission.works[k]) assert.equal(upgrade(m,k),'');
  if (mission.works.tunnel) straightCivil(m,5,10,4);
  if (mission.works.bridge || mission.works.loop) straightCivil(m,9,17,11);
  if (mission.works.loop) makePassingLoop(m);
  if (mission.works.electric) {
    straightCivil(m,4,9,11);
    line(m,key(4,11),key(9,11),'electric');
  }
  for (const [i,req] of mission.services.entries()) {
    const start=m.sites[req.from], end=m.sites[req.to];
    if (req.from==='alder'&&req.to==='brindle') straightCivil(m,4,9,11);
    else if (req.from==='brindle'&&req.to==='mill') straightCivil(m,9,17,11);
    else connect(m,start.n,end.n,Boolean(mission.works.curve)&&i===0);
    if (mission.works.electric && i===0) {
      // Keep the original service in the depot and run the electric train on the new line.
      m.trains.R01.enabled=false;
      const bought=buyTrain(m,{ ...req,loco:'electric',wagon:'coach',number:2 });
      assert.equal(bought.error,undefined);
    } else if (i>0) {
      const bought=buyTrain(m,{ ...req,loco:'highland',wagon:wagonFor(req.cargo),number:2 });
      assert.equal(bought.error,undefined,`${mission.name}: ${req.from} → ${req.to}`);
    }
  }
  if (mission.works.switch) {
    const nodes=Array.from({length:SIZE*SIZE},(_,n)=>n).filter(n=>railDegree(m,n)>=3);
    assert.ok(nodes.length>=mission.works.switch,`Switches in ${mission.name}`);
    for (const n of nodes.slice(0,mission.works.switch)) addSiteTool(m,n,'switch');
  }
  if (mission.works.signal) {
    const nodes=Array.from({length:SIZE*SIZE},(_,n)=>n).filter(n=>railDegree(m,n));
    for (const n of nodes.slice(0,mission.works.signal)) addSiteTool(m,n,'signal');
  }
  const req=mission.services[0];
  if (mission.works.trains>Object.keys(m.trains).length) {
    const bought=buyTrain(m,{...req,loco:'pioneer',wagon:wagonFor(req.cargo),number:1});
    assert.equal(bought.error,undefined);
  }
  assert.ok(m.funds>0,`Affordable construction in ${mission.name}`);
}
function assertProtected(m) {
  const all=new Set();
  for (const t of Object.values(m.trains)) {
    if (!t.leg) continue;
    const g=trainGeometry(m,t), rear=t.distance-t.wagons.length*.216-.098;
    for (const b of g.bounds.slice(0,t.leg.granted).filter(b=>b.end+.10>=rear)) {
      assert.ok(!all.has(b.key),`Train block conflict at ${b.key}`);
      all.add(b.key);
    }
  }
  assert.equal(all.size,reservations(m).reserved.size);
}

for (const mission of MISSIONS) test(`Mission ${mission.index+1}: ${mission.name}`,context=>{
  const m=newGame('campaign','ignored',mission.index,Array.from({length:mission.index},(_,i)=>i));
  buildMission(m,mission);
  for (let seconds=0;seconds<1400&&!m.complete;seconds++) {
    advance(m,1);
    assertProtected(m);
    if (seconds%30===8) {
      const r=deserialize(serialize(m),m.mode);
      assert.deepEqual([...reservations(r).reserved],[...reservations(m).reserved]);
    }
  }
  assert.ok(m.complete,JSON.stringify({goals:objectives(m),trains:Object.values(m.trains).map(t=>[t.id,t.note,t.trips,t.load]), funds:m.funds}));
  assert.equal(m.ledger.categories['Mission rewards'].revenue,mission.reward);
  assert.ok(m.progress.includes(mission.index));
  if (process.env.ARCADE_RAILWEAVER_MISSION_REPORT) context.diagnostic(JSON.stringify({
    mission:mission.index+1,
    simulationSeconds:Math.round(m.clock),
    reward:mission.reward,
    remainingCredits:m.funds,
    objectives:objectives(m).map(({label,value,target})=>({label,value,target})),
  }));
  advance(m,12);
  assert.equal(m.ledger.categories['Mission rewards'].revenue,mission.reward);
  for (const t of Object.values(m.trains)) assert.ok(t.revenue>=0 && t.expense>=0);
  for (const s of Object.values(m.sites)) for (const value of Object.values(s.inventory)) assert.ok(value>=0);
  assert.equal(m.funds,Math.round((mission.funds+m.ledger.revenue-m.ledger.expense)*100)/100);
});

test('atomic construction, curved alignment, diagonal crossing, switch throws and electric connectivity',()=>{
  const m=newGame('sandbox','track');
  for (let x=5;x<12;x++) for (let y=19;y<23;y++) {
    if (!Object.values(m.sites).some(s=>s.n===key(x,y))) addSiteTool(m,key(x,y),'terrain','grass');
  }
  const a=key(5,19),b=key(6,19),c=key(7,19),d=key(6,20);
  line(m,a,b,'curve'); line(m,b,c,'track'); line(m,b,d,'track');
  const points=edgePoints(m.edges[edgeKey(a,b)]);
  assert.notEqual(points[6].y,19);
  addSiteTool(m,b,'signal'); addSiteTool(m,b,'switch');
  assert.equal(signalState(m,b),'green');
  assert.ok(findPath(m,a,c));
  assert.equal(findPath(m,a,c,{electric:true}),null);
  line(m,a,c,'electric');
  assert.ok(findPath(m,a,c,{electric:true}));
  changeSwitch(m,b); changeSwitch(m,b); changeSwitch(m,b);
  assert.equal(m.switches[b].branch,d);
  assert.equal(findPath(m,a,c),null);
  assert.ok(findPath(m,a,d));
  const diag1=key(8,20),diag2=key(9,21),diag3=key(8,21),diag4=key(9,20);
  line(m,diag1,diag2,'track');
  assert.match(planTrack(m,diag3,diag4,'track').error,/cross/);
  const before=Object.keys(m.edges).length;
  assert.match(buildTrack(m,diag3,diag4,'track'),/cross/);
  assert.equal(Object.keys(m.edges).length,before);
});

test('train service waits for a disconnected or partially electrified railway, then obeys geometry and red signals',()=>{
  const m=newGame('campaign');
  const t=m.trains.R01;
  assert.equal(findPath(m,m.sites.alder.n,m.sites.brindle.n),null);
  advance(m,3);
  const parked=trainCars(m,t);
  assert.match(t.note,/connected/);
  assert.equal(t.trips,0);
  assert.deepEqual(trainCars(m,t),parked);
  straightCivil(m,4,9,11);
  addSiteTool(m,key(7,11),'signal');
  let departed=false, sawRed=false, sawTwoEdges=false;
  for (let i=0;i<30*30&&!m.complete;i++) {
    const previous=trainCars(m,t)[0];
    step(m);
    const current=trainCars(m,t)[0];
    assert.ok(Math.hypot(current.x-previous.x,current.y-previous.y)<.14,'Locomotive moves continuously');
    if (t.leg) {
      departed=true;
      sawRed||=signalState(m,key(7,11))==='red';
      sawTwoEdges||=[...reservations(m).occupied.keys()].filter(k=>k.startsWith('e')).length>=2;
    }
  }
  assert.ok(departed&&sawRed&&sawTwoEdges&&m.complete);
});

test('seeded worlds, version and save corruption, sandbox spending, and processing feedstocks',()=>{
  const a=newGame('endless','mercer'), b=newGame('endless','mercer'), c=newGame('endless','highfell');
  assert.deepEqual(a.terrain,b.terrain);
  assert.deepEqual(a.sites,b.sites);
  assert.notDeepEqual(a.terrain,c.terrain);
  assert.equal(Object.keys(a.sites).length,18);
  assert.throws(()=>deserialize(serialize(a),'sandbox'),/Unrecognized/);
  assert.throws(()=>deserialize('{garbage','endless'));
  assert.throws(()=>deserialize(serialize({...a,clock:-1}),'endless'),/Unrecognized/);
  assert.throws(()=>deserialize(serialize(a).replace('"version":1','"version":0'),'endless'),/Unrecognized/);
  const m=newGame('sandbox','mercer');
  const s=m.sites.sawmill;
  advance(m,9);
  assert.equal(s.inventory['Wooden planks'],undefined);
  s.inventory.Timber=4;
  advance(m,9);
  assert.equal(s.inventory.Timber,0);
  assert.equal(s.inventory['Wooden planks'],10);
  assert.equal(upgrade(m,'logistics'),'');
  assert.equal(m.funds,18500);
  assert.equal(m.ledger.expense,0);
  assert.equal(Object.keys(LOCOS).length,8);
  assert.equal(Object.keys(STOCK).length,7);
});

test('a following train can enter an earlier signal block while the leader remains on the line',()=>{
  const m=newGame('campaign');
  straightCivil(m,4,9,11);
  for (const x of [6,7,8]) addSiteTool(m,key(x,11),'signal');
  const starter=m.trains.R01;
  starter.loco='highland';
  const {train:follower,error}=buyTrain(m,{from:'alder',to:'brindle',loco:'diesel',cargo:'Passengers',wagon:'coach',number:2});
  assert.equal(error,undefined);
  let runningTogether=false, restricted=false, redStop=false;
  for (let i=0;i<30*40;i++) {
    step(m);
    assertProtected(m);
    if (starter.leg&&follower.leg) runningTogether=true;
    if (!restricted && follower.leg && follower.leg.granted < trainGeometry(m,follower).bounds.length) {
      restricted=true;
      starter.speed=0;
      starter.dwell=5;
    }
    if (follower.note==='Waiting at red signal') redStop=true;
  }
  assert.ok(runningTogether && restricted && redStop,JSON.stringify({runningTogether,restricted,redStop}));
  assert.ok(starter.trips && follower.trips);
});

test('opposing trains automatically use both roads of a passing loop when each gets a clear path',()=>{
  const m=newGame('sandbox','passing test');
  const row=20;
  for (let x=3;x<=11;x++) for (const y of [row-1,row,row+1]) {
    if (Object.values(m.sites).some(s=>s.n===key(x,y))) {
      const site = Object.values(m.sites).find(s=>s.n===key(x,y));
      if (site.station) addSiteTool(m,site.n,'demolish');
      addSiteTool(m,site.n,'demolish');
    }
    addSiteTool(m,key(x,y),'terrain','grass');
  }
  const local=(x,y)=>key(x,y);
  const stop=(x,y)=>{
    const n=local(x,y);
    addSiteTool(m,n,'station');
    return Object.values(m.sites).find(s=>s.n===n).id;
  };
  const a=stop(3,row-1), b=stop(11,row-1), c=stop(3,row+1), d=stop(11,row+1);
  straightCivil(m,3,11,row-1);
  straightCivil(m,3,11,row+1);
  for (const x of [5,9]) {
    line(m,local(x,row-1),local(x,row),'track');
    line(m,local(x,row),local(x,row+1),'track');
    addSiteTool(m,local(x,row-1),'switch');
    addSiteTool(m,local(x,row+1),'switch');
  }
  const commission=(from,to)=>buyTrain(m,{from,to,loco:'pioneer',cargo:'Passengers',wagon:'coach',number:2}).train;
  const east=commission(a,b), west=commission(d,c);
  advance(m,3);
  assert.ok(east.leg && west.leg);
  assert.ok(east.leg.nodes.every(n=>xy(n).y===row-1));
  assert.ok(west.leg.nodes.every(n=>xy(n).y===row+1));
  assertProtected(m);
  advance(m,18);
  assert.ok(east.trips && west.trips);
});

test('campaign sources cannot be demolished and settlement supplies materially support growth',()=>{
  const m=newGame('campaign','ignored',4,[0,1,2,3]);
  const target=m.sites.brindle;
  const populated=m.sites.port;
  addSiteTool(m,populated.n,'demolish');
  assert.match(place(m,populated.n,'demolish'),/campaign map/);
  const draft=deserialize(serialize(m),'campaign');
  const both=[target,draft.sites.brindle];
  for (const town of both) { town.lastService=0; town.delivered=12; }
  target.inventory.Food=3;
  advance(m,6);
  advance(draft,6);
  assert.ok(target.population>draft.sites.brindle.population);
  assert.ok(target.inventory.Food<3);
});

test('platform deadlocks are detected and releasing an idle platform resumes trains',()=>{
  const m=newGame('campaign','ignored',10);
  straightCivil(m,4,9,11);
  const commission=(from,to)=>buyTrain(m,{from,to,cargo:'Passengers',loco:'pioneer',wagon:'coach',number:1}).train;
  const a=[m.trains.R01,commission('alder','brindle'),commission('alder','brindle')];
  const b=Array.from({length:3},()=>commission('brindle','alder'));
  advance(m,7);
  for (const t of [...a,...b]) {
    assert.match(trafficWarning(m,t),/Deadlock detected/);
    assert.equal(t.leg,null);
  }
  assert.equal(retireTrain(m,b[0].id),'');
  advance(m,25);
  assert.ok(a.some(t=>t.trips>0));
  for (const t of Object.values(m.trains)) assert.doesNotMatch(trafficWarning(m,t),/Deadlock detected/);
  assertProtected(m);
});

test('a moving train resumes deterministically and mission replay cannot pay the same reward twice',()=>{
  const m=newGame('campaign');
  straightCivil(m,4,9,11);
  advance(m,6);
  assert.ok(m.trains.R01.leg);
  const restored=deserialize(serialize(m),'campaign');
  assert.deepEqual(trainCars(m,m.trains.R01),trainCars(restored,restored.trains.R01));
  advance(m,35);
  advance(restored,35);
  assert.deepEqual(restored,m);
  const replay=newGame('campaign','ignored',0,m.progress);
  straightCivil(replay,4,9,11);
  advance(replay,35);
  assert.ok(replay.complete);
  assert.equal(replay.ledger.categories['Mission rewards'],undefined);
  assert.deepEqual(replay.progress,[0]);
});
