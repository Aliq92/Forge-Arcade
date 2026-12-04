import { BUILDINGS, RESOURCES, SITES, TECH, WEATHER } from './data.mjs';
import { CAMPAIGN, TUTORIAL } from './campaign.mjs';
import { inWorld, keyOf } from './world.mjs';

const PREFIX='forge-arcade:frostline:v1:';
const modes=['campaign','endless','sandbox','tutorial'];
const number=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n,min,max)=>Number.isInteger(n)&&number(n,min,max);
const has=(obj,key)=>typeof key==='string'&&Object.hasOwn(obj,key);
const resources=(value,max)=>value&&Object.keys(RESOURCES).every(key=>number(value[key],0,max));
const siteIds=new Set(SITES.map(site=>site.id));
const techIds=new Set(Object.values(TECH).flat().map(item=>item[0]));
export const defaultProfile = () => ({unlocked:0,completed:[],record:0,music:0.26,effects:0.45,muted:false,lowMotion:false});

export function recordProgress(profile,state) {
  if (state.mode==='campaign'&&state.won) {
    if (profile.completed.includes(state.chapter)) return false;
    profile.completed.push(state.chapter);
    profile.unlocked=Math.max(profile.unlocked,Math.min(CAMPAIGN.length-1,state.chapter+1));
    return true;
  }
  if (state.mode==='endless'&&state.time>profile.record) {
    profile.record=state.time;
    return true;
  }
  return false;
}

export function validState(s,mode) {
  if (!s||s.mode!==mode||!modes.includes(mode)||!integer(s.seed,0,2**32-1)||
      !integer(s.chapter,0,CAMPAIGN.length-1)||!number(s.time,0,1e7)||!has(WEATHER,s.weather)||
      !integer(s.population,0,1000)||!number(s.health,0,100)||!number(s.rest,0,100)||
      !number(s.deathRisk,0,1)||!resources(s.resources,100000)||
      !integer(s.nextId,1,Number.MAX_SAFE_INTEGER)||!number(s.nextEvent,0,1e8)||!number(s.nextGrowth,0,1e8)||
      !integer(s.builders,0,6)||!integer(s.maintenance,0,6)||!integer(s.equipment,0,20)||
      !integer(s.tutorial,0,TUTORIAL.length)||typeof s.ended!=='boolean'||typeof s.won!=='boolean') return false;
  const options=s.options;
  if (!options||typeof options.free!=='boolean'||typeof options.disasters!=='boolean'||!number(options.temperature,-42,12)||
      !has(WEATHER,options.weather)||!['Gentle','Standard','Harsh'].includes(options.difficulty)) return false;
  const stats=s.stats;
  if (!stats||!resources(stats.produced,1e12)||!['gatheredWood','greenFood','coalMined','repaired','severe','nightFire','brownout'].every(key=>number(stats[key],0,1e12))||
      !number(stats.nightRun??0,0,1e12)||typeof stats.overlay!=='boolean'||typeof stats.forecast!=='boolean') return false;
  if (!Array.isArray(s.buildings)||s.buildings.length>624||!Array.isArray(s.gather)||s.gather.length>624||
      !Array.isArray(s.explored)||new Set(s.explored).size!==s.explored.length||!s.explored.every(x=>siteIds.has(x))||
      !Array.isArray(s.tech)||new Set(s.tech).size!==s.tech.length||!s.tech.every(x=>techIds.has(x))||
      !Array.isArray(s.logs)||s.logs.length>24||!s.logs.every(l=>l&&typeof l.text==='string'&&l.text.length<240&&number(l.time,0,1e7)&&['note','danger','success'].includes(l.kind))) return false;
  if (s.expedition) {
    const e=s.expedition;
    if (!siteIds.has(e.id)||!integer(e.crew,0,3)||!number(e.remaining,0,2)||
        !number(e.duration,0,2)||!number(e.exposure,0,10)||typeof e.recall!=='boolean') return false;
  }
  if (s.project&&(!has(TECH,s.project.branch)||!integer(s.project.index,0,4)||!number(s.project.remaining,0,1))) return false;
  const cells=new Set(),ids=new Set(),gather=new Set();
  let workers=s.builders+s.maintenance+(s.expedition?.crew??0);
  for (const b of s.buildings) {
    if (!b||!has(BUILDINGS,b.kind)||!integer(b.id,1,s.nextId-1)||ids.has(b.id)||
        !number(b.condition,0,100)||!integer(b.level,0,2)||!number(b.temp,-52,36)||
        typeof b.complete!=='boolean'||!number(b.remaining,0,0.22)||typeof b.on!=='boolean'||
        !['auto','wood','coal'].includes(b.fuel)||!integer(b.workers,0,BUILDINGS[b.kind].workers)) return false;
    workers+=b.workers;
    ids.add(b.id);
    const size=BUILDINGS[b.kind].size;
    if (!inWorld(b.x,b.y)||!inWorld(b.x+size-1,b.y+size-1)) return false;
    for (let y=b.y;y<b.y+size;y++) for (let x=b.x;x<b.x+size;x++) {
      const key=keyOf(x,y);
      if (cells.has(key)) return false;
      cells.add(key);
    }
  }
  for (const site of s.gather) {
    if (!site||!inWorld(site.x,site.y)||!integer(site.workers,0,3)||gather.has(keyOf(site.x,site.y))) return false;
    gather.add(keyOf(site.x,site.y));
    workers+=site.workers;
  }
  return workers<=s.population;
}

export class Saves {
  constructor(storage) {this.storage=storage;}
  read(key,validate) {
    try {
      const raw=this.storage.getItem(PREFIX+key);
      if (raw===null) return {status:'empty'};
      const envelope=JSON.parse(raw);
      return envelope?.version===1&&validate(envelope.data)?{status:'ok',data:envelope.data}:{status:'invalid'};
    } catch {return {status:'invalid'};}
  }
  write(key,data) {
    try {this.storage.setItem(PREFIX+key,JSON.stringify({version:1,data}));return true;}
    catch {return false;}
  }
  key(mode,slot=0) {return mode==='sandbox'?'sandbox-'+slot:mode;}
  load(mode,slot=0) {return this.read(this.key(mode,slot),s=>validState(s,mode));}
  save(state,slot=0,replace=false) {
    const key=this.key(state.mode,slot);
    if (!validState(state,state.mode)||(!replace&&this.load(state.mode,slot).status==='invalid')) return false;
    const {thermal,warnings,...data}=state;
    return this.write(key,data);
  }
  profile() {
    return this.read('profile',p=>p&&integer(p.unlocked,0,CAMPAIGN.length-1)&&Array.isArray(p.completed)&&
      p.completed.length<=CAMPAIGN.length&&p.completed.every(c=>integer(c,0,CAMPAIGN.length-1))&&number(p.record,0,1e7)&&
      number(p.music,0,1)&&number(p.effects,0,1)&&typeof p.muted==='boolean'&&typeof p.lowMotion==='boolean');
  }
  saveProfile(data) {
    const stored=this.profile();
    if (stored.status==='invalid') return false;
    if (stored.data) {
      data.completed=[...new Set([...stored.data.completed,...data.completed])].sort((a,b)=>a-b);
      data.unlocked=Math.max(stored.data.unlocked,data.unlocked);
      data.record=Math.max(stored.data.record,data.record);
    }
    return this.write('profile',data);
  }
}
