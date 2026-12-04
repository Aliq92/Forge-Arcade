import { BUILDINGS, WEATHER } from './data.mjs';
import { clamp, inWorld, keyOf, neighbors } from './world.mjs';

const active = b => b.complete && b.condition > 0;
const exposure = s => WEATHER[s.weather].wind;

export function heatLoss(s,b) {
  return (0.19 + exposure(s)*0.19) * BUILDINGS[b.kind].size /
    (BUILDINGS[b.kind].insulation * (1 + b.level*0.22)) *
    (s.tech.includes('insulation') ? 0.8 : 1) *
    (1 + (100-b.condition)*0.003);
}

export function buildNetwork(s, occupancy) {
  const nodes = new Map();
  const edges = [];
  for (const b of s.buildings) {
    if (active(b) && (BUILDINGS[b.kind].infra || BUILDINGS[b.kind].output)) nodes.set(b.id,[]);
  }
  const connected = new Set();
  for (const b of s.buildings) {
    if (!active(b)) continue;
    const d = BUILDINGS[b.kind];
    for (let y=b.y;y<b.y+d.size;y++) for (let x=b.x;x<b.x+d.size;x++) for (const [dx,dy] of neighbors) {
      if (!inWorld(x+dx,y+dy)) continue;
      const other=occupancy.get(keyOf(x+dx,y+dy));
      if (!other || other.id===b.id || !active(other)) continue;
      const od = BUILDINGS[other.kind];
      if ((!d.infra && !od.infra) || (d.output && d.radius) || (od.output && od.radius)) continue;
      const pair = [b.id,other.id].sort((a,z)=>a-z).join(':');
      if (connected.has(pair)) continue;
      connected.add(pair);
      if (!nodes.has(b.id)) nodes.set(b.id,[]);
      if (!nodes.has(other.id)) nodes.set(other.id,[]);
      const edge={a:b,b:other,base:Math.min(d.capacity??Infinity,od.capacity??Infinity),
        loss: d.capacity===65 || od.capacity===65 ? 0.027 : 0.052};
      edges.push(edge);
      nodes.get(b.id).push([other,edge]);
      nodes.get(other.id).push([b,edge]);
    }
  }
  const routes=new Map();
  for (const source of s.buildings.filter(b=>active(b) && BUILDINGS[b.kind].output && !BUILDINGS[b.kind].radius)) {
    const paths = new Map([[source.id,[]]]);
    const queue = [source];
    for (const node of queue) {
      for (const [next,edge] of nodes.get(node.id)??[]) {
        if (paths.has(next.id)) continue;
        paths.set(next.id,[...paths.get(node.id),edge]);
        if (BUILDINGS[next.kind].infra) queue.push(next);
      }
    }
    routes.set(source.id,paths);
  }
  return {edges,routes,nodes};
}

function residualPath(nodes,source,target) {
  const queue=[source], parents=new Map([[source.id,null]]);
  for (const next of queue) {
    for (const [candidate,edge] of nodes.get(next.id)??[]) {
      if (edge.remaining<0.01||parents.has(candidate.id)) continue;
      parents.set(candidate.id,{node:next,edge});
      if (candidate===target) {
        const path=[];
        let entry=parents.get(candidate.id);
        while (entry) {path.push(entry.edge);entry=parents.get(entry.node.id);}
        return path.reverse();
      }
      if (BUILDINGS[candidate.kind].infra) queue.push(candidate);
    }
  }
  return null;
}

function consumeFuel(s,b,dt,spend) {
  const d=BUILDINGS[b.kind];
  let fuel=b.fuel==='auto'?(d.radius || s.resources.coal<0.025 ? 'wood' : 'coal'):b.fuel;
  let rate=d.draw*(fuel==='wood'&&!d.radius?2.1:1) * (s.tech.includes(d.radius?'fireEfficiency':'generatorEfficiency')?0.75:1);
  if (!b.on || !active(b)) return {available:0,fuel,rate:0};
  const needed=rate*dt;
  const fraction=s.options.free ? 1 : needed>0?Math.min(1,s.resources[fuel]/needed):Number(s.resources[fuel]>0);
  if (dt>0) spend(fuel,needed*fraction);
  const boost=b.kind==='plant'&&s.tech.includes('plantPower') ? 1.25 : 1;
  return {available:d.output*(b.condition/100)*(1+b.level*0.16)*boost*fraction,fuel,rate:rate*fraction};
}

export function distributeHeat(s,graph,dt,spend) {
  const reinforced=s.tech.includes('pipes');
  for (const edge of graph.edges) {
    edge.capacity=edge.base*(reinforced?1.4:1)*Math.sqrt(edge.a.condition*edge.b.condition)/100;
    edge.remaining=edge.capacity;
  }
  const sources=[];
  for (const b of s.buildings) {
    b.heat=0; b.network=0; b.demand=0; b.fuelRate=0;
    if (BUILDINGS[b.kind].output) {
      const source=consumeFuel(s,b,dt,spend);
      b.fuelRate=source.rate;
      b.actualFuel=source.fuel;
      sources.push({b,capacity:source.available,remaining:source.available,paths:graph.routes.get(b.id)});
    }
  }
  sources.sort((a,b)=>Number(Boolean(BUILDINGS[a.b.kind].radius))-Number(Boolean(BUILDINGS[b.b.kind].radius)));
  const targets=s.buildings.filter(b=>active(b)&&!BUILDINGS[b.kind].infra&&!BUILDINGS[b.kind].output)
    .sort((a,b)=>Number(Boolean(BUILDINGS[b.kind].beds))-Number(Boolean(BUILDINGS[a.kind].beds)) || a.temp-b.temp || a.id-b.id);
  let demand=0;
  const connections=[];
  for (const b of targets) {
    const d=BUILDINGS[b.kind];
    const baseDemand=heatLoss(s,b)*Math.max(0,14-s.outdoor);
    b.demand=baseDemand+Math.max(0,12-b.temp)*0.16;
    demand+=b.demand;
    let connected=false;
    for (const source of sources) {
      const radius=BUILDINGS[source.b.kind].radius;
      const distance=Math.hypot(source.b.x-b.x,source.b.y-b.y);
      let path=source.paths?.get(b.id);
      if (radius ? distance>radius : !path) continue;
      if (path?.length) connected=true;
      if (source.remaining<0.01 || b.demand-b.heat<0.01) continue;
      if (radius) {
        const efficiency=Math.max(0.58,1-distance*0.13);
        const sent=Math.min(source.remaining,(b.demand-b.heat)/efficiency);
        source.remaining-=sent;
        b.heat+=sent*efficiency;
        continue;
      }
      while (path&&source.remaining>=0.01&&b.demand-b.heat>=0.01) {
        const available=path.reduce((left,edge)=>Math.min(left,edge.remaining),source.remaining);
        if (available>=0.01) {
          const efficiency=path.reduce((left,edge)=>left*(1-edge.loss*(reinforced?0.62:1)),1);
          const sent=Math.min(available,(b.demand-b.heat)/efficiency);
          const received=sent*efficiency;
          source.remaining-=sent;
          for (const edge of path) edge.remaining-=sent;
          b.heat+=received;
          b.network+=received;
        }
        if (source.remaining<0.01||b.demand-b.heat<0.01) break;
        path=residualPath(graph.nodes,source.b,b);
      }
    }
    b.connected=connected;
    connections.push({id:b.id,beds:d.beds??0,connected,network:b.network});
  }
  for (const b of s.buildings) {
    const d=BUILDINGS[b.kind];
    if (dt<=0 || d.infra) continue;
    const change = (b.heat - heatLoss(s,b)*(b.temp-s.outdoor))*dt*4.2/(1+d.size*0.32);
    b.temp=clamp(b.temp+change,Math.min(s.outdoor,b.temp),36);
  }
  return {capacity:sources.reduce((sum,source)=>sum+source.capacity,0),
    used:sources.reduce((sum,source)=>sum+source.capacity-source.remaining,0),demand,
    overloaded:graph.edges.filter(edge=>edge.capacity>0 && edge.remaining<0.01).length,
    edges:graph.edges.map(edge=>({a:edge.a.id,b:edge.b.id,load:edge.capacity-edge.remaining,capacity:edge.capacity})),
    connections};
}
