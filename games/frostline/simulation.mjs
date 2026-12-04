import { BUILDINGS, RESOURCES, SITES, TECH, WEATHER } from './data.mjs';
import { CAMPAIGN, LAYOUTS, TUTORIAL } from './campaign.mjs';
import { CENTER, WIDTH, HEIGHT, clamp, depositNear, generateWorld, inWorld, keyOf, random } from './world.mjs';
import { buildNetwork, distributeHeat } from './thermal.mjs';

export const STEP=1/160;
export const DAY_SECONDS=52;
const zero=()=>Object.fromEntries(Object.keys(RESOURCES).map(key=>[key,0]));
const starter={wood:78,coal:18,stone:55,metal:34,food:48,medicine:12};
export const dayClock = time => {
  const hour=Math.floor((time%1)*24);
  const minute=Math.floor(((time%1)*24-hour)*60/5)*5;
  return [hour,minute].map(n=>String(n).padStart(2,'0')).join(':');
};
export const isNight=time=>time%1<0.24||time%1>0.76;
const seedFor=chapter=>32941+chapter*4273;

export class Settlement {
  constructor({mode='campaign',chapter=0,seed=seedFor(chapter),options={},state}={}) {
    const scenario=mode==='campaign'?CAMPAIGN[chapter]:null;
    this.state=state??{
      mode,chapter,seed,time:scenario?.start??0.27,weather:'clear',outdoor:-12,
      options:{free:mode==='sandbox',disasters:mode==='endless',temperature:-12,weather:'clear',difficulty:'Standard',...options},
      resources:{...starter,...(chapter>=4?{wood:94,coal:48,stone:85,metal:65,food:64}:{}),
        ...(mode==='campaign'&&chapter===4?{wood:8,coal:4}:{}),
        ...(mode==='campaign'&&chapter===11?{wood:14,coal:12}:{}),
        ...(mode==='campaign'&&chapter>=12?{wood:112,coal:60,stone:87,metal:75,food:78}:{})},
      population:scenario?.population??8,health:100,rest:100,warmth:8,housed:0,deathRisk:0,
      buildings:[],gather:[],builders:0,maintenance:0,expedition:null,explored:[],equipment:0,tech:[],project:null,
      nextId:1,nextEvent:1.35,nextGrowth:2.2,logs:[],warnings:[],ended:false,won:false,tutorial:0,
      stats:{gatheredWood:0,produced:zero(),greenFood:0,coalMined:0,repaired:0,severe:0,nightFire:0,nightRun:0,brownout:0,overlay:false,forecast:false},
    };
    const s=this.state;
    this.tiles=generateWorld(s.seed,SITES);
    this.occupancy=new Map();
    this.terrainChecks=new Map();
    this.rates=zero();
    this.lastRates=zero();
    this.flows={produced:zero(),used:zero()};
    this.lastFlow=this.flows;
    this.weatherAt(s.time);
    if (!state) {
      const layout=LAYOUTS[scenario?.layout??'core'];
      for (const [kind,x,y,workers=0,condition=100] of layout) {
        const b=this.addBuilding(kind,CENTER.x+x,CENTER.y+y,true);
        b.workers=workers;
        b.condition=condition;
      }
      if (mode==='tutorial') s.buildings[0].on=false;
      if (mode==='campaign'&&chapter===10) this.log('A burst pipe has cut the heating line. Select the damaged pipe to repair it.','danger');
      else this.log(mode==='campaign'?scenario.objective:'The survivors have reached the valley.');
    } else if (s.explored.includes('seam')) this.exposeSeam();
    this.reindex();
    this.measure();
    this.updateWarnings();
  }

  get scenario() {return this.state.mode==='campaign'?CAMPAIGN[this.state.chapter]:null;}
  get tier() {return this.scenario?this.state.chapter+1:15;}
  allows(kind) {return BUILDINGS[kind]?.tier<=this.tier;}
  get capacity() {
    return 125+this.state.buildings.reduce((sum,b)=>sum+(b.complete&&b.condition>0?(BUILDINGS[b.kind].storage??0):0),0)
      +(this.state.tech.includes('storage')?70:0);
  }
  get available() {
    const s=this.state;
    return s.population-s.builders-s.maintenance-(s.expedition?.crew??0)-
      s.buildings.reduce((sum,b)=>sum+b.workers,0)-s.gather.reduce((sum,g)=>sum+g.workers,0);
  }
  at(x,y) {return inWorld(x,y)?this.occupancy.get(keyOf(x,y)):null;}
  tile(x,y) {return inWorld(x,y)?this.tiles[keyOf(x,y)]:null;}
  log(text,kind='note') {
    const s=this.state;
    s.logs.unshift({text,kind,time:s.time});
    s.logs.length=Math.min(24,s.logs.length);
  }
  weatherAt(time,apply=true) {
    const s=this.state, scenario=this.scenario;
    const season=s.mode==='endless'?Math.floor(time/4):0;
    const difficulty={Gentle:3,Standard:0,Harsh:-4}[s.options.difficulty]??0;
    let kind='clear',base=-9-Math.min(16,season*2)+difficulty;
    if (s.mode==='sandbox') {
      kind=s.options.weather;
      base=s.options.temperature;
    } else if (scenario) {
      const storm=scenario.storm;
      if (storm && time>=storm[0] && time<=storm[1]+STEP) kind=storm[2];
      else if (!storm && time>1.45) kind=['clear','snow','wind'][Math.floor(time*2)%3];
      base=-8-Math.floor(s.chapter/5)*2;
    } else if (s.mode==='tutorial') {
      kind=time%5>=4.4?'blizzard':time>2?'snow':'clear';
      base=-8;
    } else if (time>0.7) {
      const roll=random((s.seed+Math.floor(time*2)*7199)>>>0)();
      const severe=Math.min(0.52,0.08+season*0.06+(s.options.difficulty==='Harsh'?0.09:0));
      kind=roll<severe*0.34&&season>0?'whiteout':roll<severe?'blizzard':roll<0.36?'wind':roll<0.72?'snow':'clear';
    }
    const daylight=Math.sin((time%1-0.24)*Math.PI*2)*2.4;
    const outdoor=clamp(base+WEATHER[kind].temp+daylight,-52,12);
    if (apply) {s.weather=kind;s.outdoor=outdoor;}
    return {kind,outdoor};
  }
  forecast() {
    const s=this.state;
    const accurate=s.buildings.some(b=>b.kind==='observatory'&&b.complete&&b.workers&&b.condition>0)||s.tech.includes('reliability');
    const periods=[0.25,0.5,0.75,...(accurate?[1,1.25]:[])].map(offset=>{
      const time=s.time+offset, weather=this.weatherAt(time,false);
      return {time,...weather,outdoor:accurate?Math.round(weather.outdoor):Math.round(weather.outdoor/3)*3,accurate};
    });
    const storm=this.scenario?.storm;
    if (storm&&storm[0]>s.time&&!periods.some(p=>p.kind===storm[2])) {
      periods.push({time:storm[0],...this.weatherAt(storm[0],false),accurate});
    }
    return periods.sort((a,b)=>a.time-b.time);
  }
  addBuilding(kind,x,y,complete=false) {
    const s=this.state,d=BUILDINGS[kind];
    const b={kind,x,y,id:s.nextId++,on:true,fuel:d.radius?'wood':'auto',condition:100,
      complete,remaining:complete?0:(d.infra?0.026:0.105*d.size),
      temp:complete?(d.beds?7:4):s.outdoor,workers:0,level:0};
    s.buildings.push(b);
    return b;
  }
  reindex() {
    this.occupancy.clear();
    for (const b of this.state.buildings) {
      const size=BUILDINGS[b.kind].size;
      for (let dy=0;dy<size;dy++) for (let dx=0;dx<size;dx++) this.occupancy.set(keyOf(b.x+dx,b.y+dy),b);
    }
    this.graph=null;
  }
  measure(dt=0) {
    this.graph??=buildNetwork(this.state,this.occupancy);
    this.state.thermal=distributeHeat(this.state,this.graph,dt,(resource,amount)=>this.change(resource,-amount));
    this.measureHousing();
  }
  measureHousing() {
    const s=this.state;
    const homes=s.buildings.filter(b=>b.complete&&b.condition>0&&BUILDINGS[b.kind].beds)
      .sort((a,b)=>b.temp-a.temp || a.id-b.id);
    let unhoused=s.population,weighted=0;
    for (const b of s.buildings) b.occupancy=0;
    for (const b of homes) {
      b.occupancy=Math.min(unhoused,BUILDINGS[b.kind].beds+(s.tech.includes('shelters')?2:0)+b.level);
      unhoused-=b.occupancy;
      weighted+=b.occupancy*b.temp;
    }
    s.housed=s.population-unhoused;
    s.warmth=(weighted+unhoused*(s.outdoor+2))/Math.max(1,s.population);
  }
  canPay(cost) {return this.state.options.free||Object.entries(cost).every(([key,amount])=>this.state.resources[key]+1e-7>=amount);}
  pay(cost) {
    if (!this.canPay(cost)) return false;
    if (!this.state.options.free) for (const [key,amount] of Object.entries(cost)) this.change(key,-amount);
    return true;
  }
  change(resource,delta) {
    const s=this.state;
    const previous=s.resources[resource];
    const applied=delta<0&&s.options.free?0:delta;
    s.resources[resource]=clamp(previous+applied,0,this.capacity);
    const actual=s.resources[resource]-previous;
    this.rates[resource]+=actual;
    if (actual>0) this.flows.produced[resource]+=actual;
    else this.flows.used[resource]-=actual;
    return actual;
  }
  placement(kind,x,y) {
    const d=BUILDINGS[kind];
    if (!this.allows(kind)) return 'Locked in this scenario';
    for (let dy=0;dy<d.size;dy++) for (let dx=0;dx<d.size;dx++) {
      const tile=this.tile(x+dx,y+dy);
      if (!tile||tile.terrain!=='snow'||tile.site) return 'Choose clear snow terrain';
      if (this.at(x+dx,y+dy)) return 'This footprint is occupied';
    }
    if (d.near) {
      const key=kind+':'+keyOf(x,y);
      if (!this.terrainChecks.has(key)) this.terrainChecks.set(key,depositNear(this.tiles,x,y,d.near));
      if (!this.terrainChecks.get(key)) return 'Requires nearby '+({forest:'pines',coal:'coal',rock:'rocks'})[d.near];
    }
    if (!this.canPay(d.cost)) return 'Insufficient materials';
    return '';
  }
  construct(kind,x,y) {
    if (this.state.ended||this.placement(kind,x,y)||!this.pay(BUILDINGS[kind].cost)) return null;
    const b=this.addBuilding(kind,x,y,this.state.mode==='sandbox'&&this.state.options.free);
    this.reindex();
    this.measure();
    if (b.complete) this.log(BUILDINGS[kind].name+' completed.');
    return b;
  }
  demolish(b) {
    const s=this.state;
    const index=s.buildings.indexOf(b);
    if (index<0||s.ended) return false;
    s.buildings.splice(index,1);
    this.reindex();
    const proportion=b.complete ? (0.25+b.condition*0.002) : 0.85;
    for (const [resource,amount] of Object.entries(BUILDINGS[b.kind].cost)) this.change(resource,Math.floor(amount*proportion));
    for (const key of Object.keys(RESOURCES)) s.resources[key]=Math.min(s.resources[key],this.capacity);
    this.measure();
    this.log((b.complete?'Salvaged ':'Cancelled ')+BUILDINGS[b.kind].name+'.');
    return true;
  }
  assign(target,delta) {
    const s=this.state;
    if (s.ended||Math.abs(delta)!==1||this.available<delta) return false;
    if (typeof target==='string') {
      if (!['builders','maintenance'].includes(target)||s[target]+delta<0||s[target]+delta>6) return false;
      s[target]+=delta;
      return true;
    }
    if (!target || target.workers+delta<0) return false;
    const max=target.kind ? ((target.complete&&target.condition>0)?BUILDINGS[target.kind].workers:target.workers) : 3;
    if (target.workers+delta>max) return false;
    target.workers+=delta;
    return true;
  }
  gatherAt(x,y,create=false) {
    const s=this.state,tile=this.tile(x,y);
    if (!tile||!['forest','coal','rock'].includes(tile.terrain)) return null;
    let site=s.gather.find(g=>g.x===x&&g.y===y);
    if (!site&&create) {site={x,y,workers:0};s.gather.push(site);}
    return site;
  }
  repairCost(b) {return BUILDINGS[b.kind].infra?{stone:2,metal:2}:{wood:6,stone:4,metal:2};}
  repair(b) {
    if (this.state.ended||!b.complete||b.condition>=99.95||!this.pay(this.repairCost(b))) return false;
    b.condition=100;
    this.state.stats.repaired++;
    this.graph=null;
    this.measure();
    this.log(BUILDINGS[b.kind].name+' repaired.');
    return true;
  }
  upgradeCost(b) {return {wood:8+b.level*6,metal:5+b.level*4};}
  upgradeNeedsWorkshop(b) {return b.level===1&&this.staff('workshop')===0;}
  upgrade(b) {
    if (this.state.ended||!b.complete||b.condition<=0||b.level>=2||BUILDINGS[b.kind].infra||this.tier<4||this.upgradeNeedsWorkshop(b)||!this.pay(this.upgradeCost(b))) return false;
    b.level++;
    this.measure();
    return true;
  }
  research(branch,index) {
    const s=this.state, tech=TECH[branch]?.[index];
    if (!tech||s.ended||s.project||this.tier<6||s.tech.includes(tech[0])||
        (index>0&&!s.tech.includes(TECH[branch][index-1][0]))||!this.staff('research')||!this.pay(tech[2])) return false;
    s.project={branch,index,remaining:0.22+index*0.07};
    this.log('Research started. '+tech[1]+'.');
    return true;
  }
  staff(kind) {
    return this.state.buildings.filter(b=>b.kind===kind&&b.complete&&b.condition>0)
      .reduce((total,b)=>total+b.workers*b.condition/100,0);
  }
  sites() {
    return SITES.filter(site=>(site.tier??1)<=this.tier&&(!site.after||this.state.explored.includes(site.after)));
  }
  expeditionIssue(site) {
    const s=this.state;
    if (!site||!this.sites().includes(site)||s.explored.includes(site.id)) return 'Route unavailable';
    if (s.expedition) return 'A team is already away';
    if (site.remote && !this.staff('outpost')) return 'Requires a staffed Exploration Outpost';
    if (WEATHER[s.weather].severe) return 'Wait for the storm to pass';
    if (this.available<site.crew) return 'Free more workers';
    if (!this.canPay({food:site.food,metal:site.metal})) return 'Insufficient supplies';
    return '';
  }
  send(id) {
    const s=this.state, site=SITES.find(location=>location.id===id);
    if (s.ended||this.expeditionIssue(site)||!this.pay({food:site.food,metal:site.metal})) return false;
    const duration=site.days/(1+Math.min(0.55,this.staff('outpost')*0.32+s.equipment*0.12));
    s.expedition={id,crew:site.crew,remaining:duration,duration,exposure:0,recall:false};
    this.log('Team departed for '+site.name+'.');
    return true;
  }
  recall() {
    const expedition=this.state.expedition;
    if (!expedition||expedition.recall) return false;
    expedition.recall=true;
    expedition.remaining=clamp((expedition.duration-expedition.remaining)*0.35,0.02,0.24);
    this.log('Expedition recalled. The crew is returning.');
    return true;
  }
  exposeSeam() {
    const tile=this.tile(CENTER.x+8,CENTER.y-5);
    if (!this.at(tile.x,tile.y)) tile.terrain='coal';
    this.terrainChecks.clear();
  }
  production(b,workFactor) {
    const s=this.state,d=BUILDINGS[b.kind],condition=b.condition/100;
    const cold=clamp((b.temp+17)/23,0.25,1);
    return b.workers*condition*(1+b.level*0.14)*workFactor*(d.outdoor?WEATHER[s.weather].work*(0.75+0.25*cold):cold);
  }
  step(dt=STEP) {
    const s=this.state;
    if (s.ended || !Number.isFinite(dt) || dt<=0) return;
    const elapsed=Math.min(dt,STEP);
    const populationBefore=s.population;
    s.time+=elapsed;
    const weatherBefore=s.weather;
    this.weatherAt(s.time);
    if (weatherBefore!==s.weather) this.log(WEATHER[s.weather].name+' has arrived.',WEATHER[s.weather].severe?'danger':'note');
    this.rates=zero();
    this.flows={produced:zero(),used:zero()};
    const waiting=s.buildings.filter(b=>!b.complete);
    if (waiting.length) {
      const work=(0.75+s.builders*0.68)*(s.tech.includes('construction')?1.45:1)*Math.max(0.45,WEATHER[s.weather].work);
      for (const b of waiting) {
        b.remaining=Math.max(0,b.remaining-elapsed*work/waiting.length);
        if (b.remaining<=0) {
          b.complete=true;
          this.graph=null;
          this.log(BUILDINGS[b.kind].name+' completed.');
        }
      }
    }
    this.measure(elapsed);
    const weather=WEATHER[s.weather];
    const workFactor=clamp((s.health+s.rest*0.35)/120,0.35,1);
    const industryBoost=s.tech.includes('gathering')?1.2:1;
    const produce=(resource,rate)=> {
      const amount=this.change(resource,rate*elapsed);
      s.stats.produced[resource]+=amount;
      return amount;
    };
    for (const site of s.gather) {
      const terrain=this.tile(site.x,site.y).terrain;
      const resource={forest:'wood',rock:'stone',coal:'coal'}[terrain];
      if (!resource) continue;
      const amount=produce(resource,site.workers*2.85*weather.work*industryBoost*workFactor);
      if (resource==='wood') s.stats.gatheredWood+=amount;
      if (resource==='coal') s.stats.coalMined+=amount;
      if (resource==='stone') produce('metal',site.workers*0.45*weather.work*workFactor);
    }
    let healing=0;
    let foodOutput=0;
    const previousFood=this.rates.food;
    for (const b of s.buildings) {
      b.rate=0;
      if (!b.complete||b.condition<=0||!b.workers) continue;
      const d=BUILDINGS[b.kind];
      const work=this.production(b,workFactor);
      if (d.resource && (b.kind!=='greenhouse'||b.temp>=2)) {
        const boost=d.outdoor?industryBoost:b.kind==='greenhouse'&&s.tech.includes('crops')?1.35:1;
        const amount=produce(d.resource,d.rate*work*boost);
        b.rate=amount/elapsed;
        if (b.kind==='wood') s.stats.gatheredWood+=amount;
        if (b.kind==='coal') s.stats.coalMined+=amount;
        if (b.kind==='greenhouse') s.stats.greenFood+=amount;
        if (b.kind==='quarry') produce('metal',work*1.5*boost);
      }
      if (b.kind==='workshop'&&s.resources.wood>1&&s.resources.stone>1) {
        this.change('wood',-work*elapsed*0.65);this.change('stone',-work*elapsed*0.4);
        b.rate=produce('metal',work*(s.tech.includes('workshop')?2.7:1.8))/elapsed;
      }
      if (b.kind==='medical') {
        if (s.health<98 && s.resources.medicine>0) {
          const used=s.options.free?work*elapsed:Math.min(s.resources.medicine,work*elapsed);
          this.change('medicine',-used);
          healing+=used/elapsed*(s.tech.includes('treatment')?11:7.5);
        } else if (s.resources.food>5 && s.resources.medicine<12) {
          this.change('food',-work*elapsed*0.35);
          b.rate=produce('medicine',work*0.65)/elapsed;
        }
      }
    }
    foodOutput=Math.max(0,(this.rates.food-previousFood)/elapsed);
    const foodNeed=s.population*0.66*(s.tech.includes('storageFood')?0.85:1);
    const eaten=s.options.free?1:Math.min(1,s.resources.food/(foodNeed*elapsed||1));
    this.change('food',-foodNeed*elapsed);
    s.foodOutput=foodOutput;
    s.foodNeed=foodNeed;
    const poorRest=(1-s.housed/Math.max(1,s.population))*29+Math.max(0,2-s.warmth)*0.49;
    const refuge=s.buildings.some(b=>b.kind==='refuge'&&b.occupancy>0)?0.76:1;
    s.rest=clamp(s.rest+((isNight(s.time)?17:9)-poorRest)*elapsed,0,100);
    const healthChange=(eaten<0.98?-27*(1-eaten):3.8) + healing -
      Math.max(0,3-s.warmth)*0.68*refuge - Math.max(0,68-s.rest)*0.13;
    const peaceful=s.mode==='tutorial'||(s.mode==='sandbox'&&!s.options.disasters);
    s.health=clamp(s.health+(peaceful?Math.max(0,healthChange):healthChange)*elapsed,0,100);
    if (!peaceful&&s.health<24) {
      s.deathRisk+=elapsed*(24-s.health)/19;
      if (s.deathRisk>=0.23) {
        s.deathRisk=0;s.population--;this.releaseWorker();
        this.log('A survivor was lost to the winter. Improve warmth, food and medical care.','danger');
      }
    } else s.deathRisk=Math.max(0,s.deathRisk-elapsed);
    if (s.population<=0) {
      s.ended=true;
      this.log('The settlement has fallen. Open the settlement menu to restart.','danger');
    }
    this.processTasks(elapsed,weather);
    this.processEvents(elapsed,weather);
    if (s.population!==populationBefore) this.measureHousing();
    this.lastRates=Object.fromEntries(Object.entries(this.rates).map(([resource,amount])=>[resource,amount/elapsed]));
    for (const rates of Object.values(this.flows)) for (const key of Object.keys(rates)) rates[key]/=elapsed;
    this.lastFlow=this.flows;
    this.flows={produced:zero(),used:zero()};
    this.updateWarnings();
    if (this.scenario && !s.ended && this.objectives().every(item=>item.done)) {
      s.won=true;s.ended=true;
      this.log('Scenario complete. The next campaign chapter is unlocked.','success');
    }
    if (s.mode==='tutorial') this.advanceTutorial();
  }
  releaseWorker() {
    const s=this.state;
    if (this.available>=0) return;
    if (s.builders) s.builders--;
    else if (s.maintenance) s.maintenance--;
    else {
      const assigned=[...s.gather,...s.buildings].find(b=>b.workers>0);
      if (assigned) assigned.workers--;
      else if (s.expedition) s.expedition.crew--;
    }
  }
  processTasks(dt,weather) {
    const s=this.state;
    if (s.project) {
      const {branch,index}=s.project;
      s.project.remaining-=dt*this.staff('research');
      if (s.project.remaining<=0) {
        const [id,name]=TECH[branch][index];
        s.tech.push(id);s.project=null;
        if (id==='supplies') {this.change('food',25);this.change('coal',15);}
        this.log(name+' research complete.','success');
      }
    }
    const expedition=s.expedition;
    if (expedition) {
      const site=SITES.find(item=>item.id===expedition.id);
      expedition.remaining-=dt*(weather.severe?0.48:1);
      if (weather.severe) expedition.exposure+=dt;
      if (expedition.remaining<=0) {
        s.expedition=null;
        if (expedition.recall||expedition.crew<1) this.log('The recalled expedition is back.');
        else {
          s.explored.push(site.id);
          for (const [key,amount] of Object.entries(site.rewards)) this.change(key,amount);
          if (site.people) s.population+=site.people;
          if (site.equipment) s.equipment+=site.equipment;
          if (site.tech&&!s.tech.includes(site.tech)) s.tech.push(site.tech);
          if (site.id==='seam') this.exposeSeam();
          if (expedition.exposure>0.42+s.equipment*0.15) {
            s.health=Math.max(4,s.health-9);
            this.log('The team returned chilled. Staff a Medical Station to help recovery.','danger');
          }
          this.log(site.response,'success');
        }
      }
    }
  }
  processEvents(dt,weather) {
    const s=this.state;
    if (weather.severe) s.stats.severe+=dt;
    const fire=s.buildings.find(b=>b.kind==='fire'&&b.on&&b.fuelRate>0);
    s.stats.nightRun=isNight(s.time)&&fire?(s.stats.nightRun??0)+dt:0;
    s.stats.nightFire=Math.max(s.stats.nightFire,s.stats.nightRun);
    if (s.time>=0.6&&s.time<=1.13&&!s.thermal.connections.some(b=>b.network>0)) s.stats.brownout+=dt;
    if (s.mode==='endless'&&s.time>=s.nextGrowth) {
      s.nextGrowth+=1.35;
      if (s.health>=76&&s.housed>=s.population&&s.resources.food>12&&s.population<80) {
        s.population+=Math.min(3,Math.max(1,Math.floor(s.population/8)));
        this.log('New survivors arrived. Check housing space.','success');
      }
    }
    const wear=(s.tech.includes('reliability')?0.48:0.96)*dt;
    for (const b of s.buildings) if (b.fuelRate>0 && BUILDINGS[b.kind].output && !BUILDINGS[b.kind].radius) {
      b.condition=Math.max(0,b.condition-wear);
      if (b.condition===0) this.graph=null;
    }
    const upkeep=s.maintenance+this.staff('workshop')*0.4;
    if (upkeep>0) {
      const damaged=s.buildings.filter(b=>b.complete&&b.condition<100).sort((a,b)=>a.condition-b.condition)[0];
      if (damaged&&s.resources.stone>0.2) {
        const before=damaged.condition;
        damaged.condition=clamp(before+upkeep*dt*12,0,100);
        this.change('stone',-upkeep*dt*0.22);
        if (before===0) this.graph=null;
        if (before<99&&damaged.condition>=99) this.log(BUILDINGS[damaged.kind].name+' maintained.','success');
      }
    }
    if (!s.options.disasters||s.time<s.nextEvent||s.ended) return;
    const roll=random((s.seed+Math.floor(s.nextEvent*100)*817)>>>0)();
    s.nextEvent+=({Gentle:2.65,Standard:1.75,Harsh:1.22}[s.options.difficulty]??1.75)+roll*0.5;
    const damage=(s.tech.includes('reliability')?0.5:1)*Math.max(0.26,1-upkeep*0.12);
    const kind=roll<0.22?'pipe':roll<0.4?'generator':'depot';
    const building=s.buildings.find(b=>b.kind===kind&&b.complete&&b.condition>25);
    if (building&&(roll<0.59)) {
      building.condition=Math.max(0,building.condition-(kind==='pipe'?100:43)*damage);
      this.graph=null;
      for (const resource of Object.keys(RESOURCES)) s.resources[resource]=Math.min(s.resources[resource],this.capacity);
      this.log(BUILDINGS[kind].name+' damaged. Repair it or assign a maintenance crew.','danger');
    } else if (roll<0.61) {
      this.change('coal',-Math.min(8,s.resources.coal*0.25));
      this.log('Some coal was lost. Check generator fuel and staff the mine.','danger');
    } else if (roll<0.82) {
      s.health=Math.max(12,s.health-6*damage);
      this.log('Workers were injured clearing ice. A staffed Medical Station can help.','danger');
    } else {
      this.change('food',14);this.change('wood',17);
      this.log('Scouts discovered an emergency cache. Food and wood were added to storage.','success');
    }
  }
  updateWarnings() {
    const s=this.state,warnings=[];
    if (s.resources.food<Math.max(5,s.population*0.65)&&!s.options.free) warnings.push('Food running low');
    if (s.resources.wood<8&&s.resources.coal<7&&!s.options.free) warnings.push('Heating fuel running low');
    if (s.housed<s.population) warnings.push((s.population-s.housed)+' without shelter');
    if (s.buildings.some(b=>b.occupancy&&b.temp<-5)) warnings.push('Occupied shelter freezing');
    if (s.buildings.some(b=>b.complete&&b.condition<55)) warnings.push('Infrastructure needs repair');
    if (!WEATHER[s.weather].severe) {
      const storm=this.forecast().find(period=>period.time-s.time<=0.55&&WEATHER[period.kind].severe);
      if (storm) warnings.push(WEATHER[storm.kind].name+' approaching');
    }
    s.warnings=warnings;
  }
  advanceTutorial() {
    const s=this.state;
    while (s.tutorial<TUTORIAL.length&&TUTORIAL[s.tutorial][2](s)) {
      s.tutorial++;
      if (s.tutorial===TUTORIAL.length) this.log('Field training complete. You can keep building or choose a settlement mode.','success');
    }
  }
  objectives() {
    const s=this.state, chapter=s.chapter;
    if (!this.scenario) return [];
    const goals=[];
    const goal=(label,value,target,unit='')=>{
      goals.push({label,value,target,unit,done:value+1e-7>=target});
    };
    const produce=kind=>s.buildings.filter(b=>b.kind===kind).reduce((sum,b)=>sum+(b.rate??0),0);
    const homes=s.buildings.filter(b=>b.occupancy>0);
    const warm=(minimum,network=false,all=false)=>(all?s.buildings.filter(b=>BUILDINGS[b.kind].beds&&b.complete&&b.condition>0):homes).filter(b=>b.temp>=minimum&&(!network||b.network>0.05)).length;
    const connected=s.thermal.connections.filter(b=>b.network>0.05).length;
    const allHoused=()=>goal('Survivors housed',s.housed,s.population);
    const health=min=>goal('Population health',s.health,min,'%');
    switch (chapter) {
      case 0: goal('Wood gathered',s.stats.gatheredWood,3);goal('Night with the fire lit',s.stats.nightFire,0.46,'d');goal('Dawn reached',s.time,1.24,'d');break;
      case 1: allHoused(); break;
      case 2: goal('Timber production',produce('wood'),5,'/d');goal('Food production',s.foodOutput??0,5,'/d');break;
      case 3: goal('Occupied homes with network heat ≥2°C',warm(2,true),2);break;
      case 4: goal('Survivors kept safe',s.population,8);allHoused(); health(70);goal('Reserve fuel',s.resources.wood+s.resources.coal,10);goal('Blizzard endured',s.stats.severe,0.16,'d');break;
      case 5: goal('Coal mined',s.stats.coalMined,10);goal('Efficient Campfires researched',Number(s.tech.includes('fireEfficiency')),1);break;
      case 6: goal('Working junction flow',s.thermal.edges.some(e=>e.load>0&&[e.a,e.b].some(id=>s.buildings.find(b=>b.id===id)?.kind==='junction'))?1:0,1);goal('Network heated buildings',connected,3);break;
      case 7: goal('Greenhouse food harvested',s.stats.greenFood,8);break;
      case 8: goal('Population after rescue',s.population,11);allHoused();goal('Occupied homes above freezing',warm(0),homes.length||1);break;
      case 9: goal('Mining routes explored',s.explored.filter(id=>id==='mine'||id==='seam').length,2);goal('Coal production',produce('coal'),5,'/d');goal('Stone production',produce('quarry'),4,'/d');break;
      case 10: goal('Burst pipe repaired',s.stats.repaired&&this.at(CENTER.x+1,CENTER.y)?.condition>0?1:0,1);goal('Network heated buildings',connected,2);break;
      case 11: goal('Coal reserves',s.resources.coal,15);goal('Network remained active through crisis',0.25-s.stats.brownout,0.21,'d');goal('Network heated buildings',connected,2);break;
      case 12: goal('Survivors kept safe',s.population,10);allHoused();health(65);goal('Network heated homes ≥2°C',warm(2,true,true),3);goal('Whiteout endured',s.stats.severe,0.83,'d');break;
      case 13: goal('Population housed',s.housed,16);goal('Network heated homes ≥2°C',warm(2,true,true),3);goal('Food production',s.foodOutput??0,(s.foodNeed??s.population*0.66)+0.01,'/d');break;
      case 14: goal('Survivors housed',s.housed,20);health(72);goal('Network heated homes ≥2°C',warm(2,true,true),4);goal('Coal reserves',s.resources.coal,20);goal('Food production',s.foodOutput??0,(s.foodNeed??s.population*0.66)+0.01,'/d');goal('Whiteout endured',s.stats.severe,1,'d');break;
    }
    if (chapter!==0) goal('Settlement time elapsed',s.time,this.scenario.until,'d');
    return goals;
  }
}
