import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { BUILDINGS, RESOURCES, WEATHER } from '../games/frostline/data.mjs';
import { CAMPAIGN, TUTORIAL } from '../games/frostline/campaign.mjs';
import { Settlement, STEP } from '../games/frostline/simulation.mjs';
import { heatLoss } from '../games/frostline/thermal.mjs';
import { Saves, defaultProfile, recordProgress, validState } from '../games/frostline/storage.mjs';
import { CENTER } from '../games/frostline/world.mjs';

const xy=(x,y)=>[CENTER.x+x,CENTER.y+y];
const lookup=(game,kind)=>game.state.buildings.find(building=>building.kind===kind);
const wait=(game,predicate=()=>false,limit=650)=>{
  for (let turn=0;turn<limit&&!predicate()&&!game.state.ended;turn++) game.step();
};
const at=(game,x,y)=>game.at(...xy(x,y));
const build=(game,kind,x,y,complete=false)=>{
  const site=xy(x,y);
  assert.equal(game.placement(kind,...site),'',kind+' at '+x+','+y);
  const b=game.construct(kind,...site);
  assert.ok(b);
  if (complete) {wait(game,()=>b.complete);assert.ok(b.complete);}
  return b;
};
function staff(game,target,count) {
  const b=typeof target==='string'?lookup(game,target):target;
  while (b.workers<count) assert.ok(game.assign(b,1));
  while (b.workers>count) assert.ok(game.assign(b,-1));
}
function gather(game,x,y,count) {
  const site=game.gatherAt(...xy(x,y),true);
  assert.ok(site);
  staff(game,site,count);
  return site;
}
function send(game,site) {
  assert.ok(game.send(site),site);
  wait(game,()=>!game.state.expedition);
  assert.ok(game.state.explored.includes(site));
}
function memory() {
  const values=new Map();
  return [new Saves({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}), values];
}

const solutions = [
  g=>gather(g,-3,0,2),
  g=>{assert.ok(g.assign('builders',1));build(g,'shelter',0,1);},
  g=>{
    assert.ok(g.assign('builders',1));assert.ok(g.assign('builders',1));
    build(g,'wood',-2,0,true);build(g,'hunt',-2,1,true);
    staff(g,'wood',2);staff(g,'hunt',2);
  },
  g=>{
    assert.ok(g.assign('builders',1));assert.ok(g.assign('builders',1));
    build(g,'generator',2,0);
    for (const [x,y] of [[1,0],[1,1],[1,-1],[0,-1],[-1,-1]]) build(g,'pipe',x,y);
  },
  g=>gather(g,-3,0,3),
  g=>{staff(g,'coal',3);staff(g,'research',1);assert.ok(g.research('Heating',0));},
  g=>build(g,'junction',1,0),
  g=>{build(g,'pipe',2,1,true);staff(g,'greenhouse',3);},
  g=>{build(g,'shelter',-1,1,true);send(g,'camp');},
  g=>{
    staff(g,'wood',1);build(g,'quarry',3,1,true);
    staff(g,'quarry',2);staff(g,'coal',2);send(g,'mine');send(g,'seam');
  },
  g=>assert.ok(g.repair(at(g,1,0))),
  g=>{staff(g,'coal',3);lookup(g,'generator').fuel='coal';},
  g=>{build(g,'pipe',0,2);build(g,'pipe',-1,2);staff(g,'hunt',3);},
  g=>{build(g,'relay',1,0);build(g,'relay',-1,-1);staff(g,'greenhouse',3);staff(g,'hunt',3);},
  g=>{build(g,'relay',0,2);staff(g,'greenhouse',3);staff(g,'hunt',3);staff(g,'coal',3);},
];

const profile=defaultProfile();
const [store]=memory();
for (const [chapter,scenario] of CAMPAIGN.entries()) {
  test('campaign '+(chapter+1)+' · '+scenario.name,()=>{
    const game=new Settlement({chapter});
    const start=structuredClone(game.state.resources);
    const layout=game.state.buildings.map(b=>[b.id,b.x,b.y,b.condition]);
    assert.ok(game.available>=0);
    assert.ok(game.allows('wood')&&game.allows('hunt'));
    assert.equal(game.allows('generator'),chapter>=3);
    assert.equal(game.allows('plant'),chapter>=12);
    for (const kind of Object.keys(RESOURCES)) assert.ok(start[kind]>0&&start[kind]<=game.capacity);
    assert.ok(game.objectives().some(goal=>!goal.done));
    assert.ok(validState(game.state,'campaign'));
    assert.ok(store.save(game.state));
    const saved=new Settlement({state:store.load('campaign').data});
    assert.deepEqual(saved.state.resources,start);
    assert.equal(saved.state.time,game.state.time);
    solutions[chapter](game);
    wait(game,()=>game.state.won);
    assert.ok(game.state.won,JSON.stringify(game.objectives().filter(goal=>!goal.done)));
    assert.ok(game.objectives().every(goal=>goal.done));
    assert.ok(recordProgress(profile,game.state));
    assert.ok(store.saveProfile(profile));
    assert.equal(store.profile().data.unlocked,Math.min(chapter+1,CAMPAIGN.length-1));
    assert.ok(store.profile().data.completed.includes(chapter));
    assert.ok(store.save(game.state));
    assert.ok(store.load('campaign').data.won);
    const restart=new Settlement({chapter});
    assert.equal(restart.state.time,scenario.start??0.27);
    assert.deepEqual(restart.state.resources,start);
    assert.deepEqual(restart.state.buildings.map(b=>[b.id,b.x,b.y,b.condition]),layout);
    assert.equal(restart.state.won,false);
    assert.ok(store.profile().data.completed.includes(chapter));
  });
}

test('production, construction, cancellation, storage and worker constraints',()=>{
  const g=new Settlement({mode:'sandbox',options:{free:false}});
  const s=g.state;
  const opening=s.resources.wood;
  const b=build(g,'wood',-2,0);
  assert.equal(s.resources.wood,opening-BUILDINGS.wood.cost.wood);
  assert.match(g.placement('shelter',...xy(-2,0)),/occupied/);
  assert.match(g.placement('hunt',...xy(-3,0)),/snow/);
  assert.match(g.placement('coal',...xy(-1,1)),/coal/);
  assert.ok(g.demolish(b));
  assert.equal(s.resources.wood,opening-14+Math.floor(.85*14));
  const wood=build(g,'wood',-2,0,true);
  staff(g,wood,3);
  assert.equal(g.assign(wood,1),false);
  gather(g,-3,0,3);
  gather(g,-3,-1,2);
  assert.equal(g.assign('maintenance',1),false);
  assert.equal(g.available,0);
  g.step();
  assert.ok(g.lastRates.wood>0);
  assert.ok(wood.rate>0&&wood.rate<=BUILDINGS.wood.rate*3);
  assert.ok(g.demolish(wood));
  assert.equal(g.available,3);
  const depot=build(g,'depot',1,1,true);
  const previousCap=g.capacity;
  g.change('wood',1e6);
  assert.equal(s.resources.wood,previousCap);
  g.demolish(depot);
  assert.equal(s.resources.wood,g.capacity);
  g.change('wood',-1e6);
  assert.equal(s.resources.wood,0);
  assert.equal(g.canPay({wood:1}),false);
});

test('network output is bounded, broken edges block heat, and weather and insulation change demand',()=>{
  const g=new Settlement({mode:'sandbox',options:{free:false}});
  const s=g.state;
  lookup(g,'fire').on=false;
  const shelter=lookup(g,'shelter');
  const generator=build(g,'generator',-1,2,true);
  const pipe=build(g,'pipe',-1,1,true);
  const fuel=s.resources.coal;
  g.step();
  assert.ok(s.resources.coal<fuel);
  assert.ok(shelter.network>0);
  assert.ok(s.thermal.used<=s.thermal.capacity+1e-8);
  assert.ok(s.buildings.reduce((sum,b)=>sum+b.heat,0)<=s.thermal.used+1e-8);
  for (const edge of s.thermal.edges) assert.ok(edge.load>=0&&edge.load<=edge.capacity+1e-8);
  assert.ok(g.demolish(pipe));
  assert.equal(shelter.network,0);
  const broken=build(g,'pipe',-1,1,true);
  broken.condition=0;
  g.graph=null;g.measure();
  assert.equal(shelter.network,0);
  const indoor=shelter.temp;
  const ambientLoss=heatLoss(s,shelter),demand=shelter.demand;
  s.options.weather='blizzard';g.weatherAt(s.time);g.measure();
  assert.ok(heatLoss(s,shelter)>ambientLoss&&shelter.demand>demand);
  g.step();
  assert.ok(shelter.temp<indoor&&shelter.temp>s.outdoor);
  assert.ok(g.repair(broken));
  assert.ok(shelter.network>0);
  const beforeUpgrade=heatLoss(s,shelter);
  assert.ok(g.upgrade(shelter));
  assert.ok(heatLoss(s,shelter)<beforeUpgrade);
  generator.fuel='coal';
  g.change('coal',-1e6);
  g.step();
  assert.equal(s.thermal.capacity,0);
  assert.equal(shelter.network,0);
});

test('housing, hunger, medical treatment and expedition recall',()=>{
  const g=new Settlement({mode:'sandbox',options:{free:false,disasters:true}});
  const s=g.state;
  assert.equal(s.housed,4);
  const cabin=build(g,'cabin',0,1,true);
  assert.equal(s.housed,8);
  const medicine=build(g,'medical',1,0,true);
  const start=s.health;
  g.change('food',-1e6);
  wait(g,()=>false,22);
  assert.ok(s.health<start);
  g.change('food',40);
  staff(g,medicine,2);
  const before=s.health,stock=s.resources.medicine;
  wait(g,()=>false,22);
  assert.ok(s.health>before&&s.resources.medicine<stock);
  assert.ok(g.send('cabin'));assert.ok(g.recall());
  wait(g,()=>!s.expedition);
  assert.equal(s.explored.length,0);
  send(g,'camp');
  assert.equal(s.population,11);
  assert.equal(s.housed,11);
  assert.ok(cabin.occupancy>0);
});

test('tutorial can complete all nine gameplay steps',()=>{
  const g=new Settlement({mode:'tutorial'});
  const s=g.state;
  gather(g,-3,0,1);
  wait(g,()=>s.tutorial>=1);
  assert.equal(s.tutorial,1);
  lookup(g,'fire').on=true;g.advanceTutorial();
  assert.equal(s.tutorial,2);
  build(g,'shelter',0,1,true);
  assert.equal(s.tutorial,3);
  build(g,'hunt',-2,1,true);
  staff(g,'hunt',1);g.advanceTutorial();
  assert.equal(s.tutorial,4);
  wait(g,()=>s.tutorial>=5);
  assert.equal(s.tutorial,5);
  build(g,'generator',2,1,true);
  assert.equal(s.tutorial,6);
  build(g,'pipe',1,1,true);
  assert.equal(s.tutorial,7);
  s.stats.overlay=true;g.advanceTutorial();
  assert.equal(s.tutorial,8);
  s.stats.forecast=true;g.advanceTutorial();
  assert.equal(s.tutorial,TUTORIAL.length);
});

test('independent save slots, corrupt data protection, deterministic endless weather and bounded simulation',()=>{
  const [saves,values]=memory();
  const sandbox=new Settlement({mode:'sandbox',seed:303});
  const endless=new Settlement({mode:'endless',seed:487,options:{difficulty:'Harsh'}});
  const twin=new Settlement({mode:'endless',seed:487,options:{difficulty:'Harsh'}});
  assert.deepEqual(endless.tiles,twin.tiles);
  assert.notDeepEqual(endless.tiles,sandbox.tiles);
  assert.deepEqual(endless.forecast(),twin.forecast());
  assert.ok(Object.hasOwn(WEATHER,endless.weatherAt(6,false).kind));
  assert.equal(endless.state.time,0.27);
  endless.step(60);
  assert.equal(endless.state.time,0.27+STEP);
  assert.ok(saves.save(sandbox.state,1)&&saves.save(endless.state));
  assert.equal(saves.load('sandbox',0).status,'empty');
  assert.equal(saves.load('sandbox',1).data.seed,303);
  assert.equal(saves.load('endless').data.seed,487);
  const key=[...values.keys()].find(key=>key.endsWith('endless'));
  values.set(key,'{oops');
  assert.equal(saves.load('endless').status,'invalid');
  assert.equal(saves.save(endless.state),false);
  assert.equal(values.get(key),'{oops');
  assert.ok(saves.save(endless.state,0,true));
  assert.ok(saves.saveProfile(defaultProfile()));
  const data=saves.load('endless').data;
  data.buildings[1].x=data.buildings[0].x;
  assert.equal(validState(data,'endless'),false);
  const state=sandbox.state;
  state.options.temperature=-42;
  state.options.weather='whiteout';
  build(sandbox,'plant',2,0);
  build(sandbox,'pipe',1,0);
  build(sandbox,'pipe',1,1);
  build(sandbox,'cabin',0,1);
  const start=performance.now();
  wait(sandbox,()=>false,160*50);
  const elapsed=performance.now()-start;
  assert.ok(elapsed>0);
  assert.ok(state.health===100);
  assert.ok(state.buildings.every(b=>Number.isFinite(b.temp)&&b.temp>=-52&&b.temp<=36));
  assert.ok(Object.values(state.resources).every(value=>value>=0&&value<=sandbox.capacity));
  assert.equal(saves.load('campaign').status,'empty');
});

test('a shared branch saturates and a second path carries more heat without exceeding either limit',()=>{
  const g=new Settlement({mode:'sandbox',options:{temperature:-42,weather:'whiteout'}});
  assert.ok(g.demolish(lookup(g,'fire')));
  build(g,'plant',2,0);
  build(g,'pipe',1,0);
  build(g,'shelter',0,0);
  const north=build(g,'shelter',1,-1);
  build(g,'shelter',1,1);
  g.measure();
  const used=g.state.thermal.used;
  assert.ok(g.state.thermal.overloaded>0);
  assert.ok(used<=30+1e-8);
  build(g,'pipe',2,-1);
  assert.ok(g.state.thermal.used>used);
  assert.ok(north.network>0);
  assert.ok(g.state.thermal.edges.every(edge=>edge.load<=edge.capacity+1e-8));
});
