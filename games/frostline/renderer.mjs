import { BUILDINGS, WEATHER, thermalState } from './data.mjs';
import { CENTER, WIDTH, HEIGHT, clamp, neighbors, random } from './world.mjs';
import { isNight } from './simulation.mjs';

const HW=34, HH=18;
const project=(x,y)=>({x:(x-y)*HW,y:(x+y)*HH});
const origin=project(CENTER.x,CENTER.y);
const palette={snow:['#c0d3d9','#a8c1cd','#b7cdd6','#cbdce0','#b1c9d3'],
  ice:['#789eb1','#8dafc1','#91b5c4','#83aabc'],forest:['#a7c0c9','#adc5ce','#b3cbd3'],
  rock:['#aac2cb','#a6bdc7'],coal:['#a1b8c2','#b3c6cd'],mountain:['#9cb5c1','#a8bfca']};

function polygon(ctx,points,fill,stroke) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  if (fill) {ctx.fillStyle=fill;ctx.fill();}
  if (stroke) {ctx.strokeStyle=stroke;ctx.stroke();}
}
function ellipse(ctx,x,y,rx,ry,color) {
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
}
function line(ctx,points,color,width=1) {
  ctx.beginPath();ctx.moveTo(...points[0]);
  for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
  ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
}
const tileShape=(x,y,s=1)=>[[x,y-HH],[x+HW*s,y+HH*(s-1)],[x,y+HH*(2*s-1)],[x-HW*s,y+HH*(s-1)]];
const shadow=(ctx,x,y,r,night)=>ellipse(ctx,x+r*0.36,y+3,r*1.02,r*0.38,night?'#182e48a0':'#416a8070');
function prism(ctx,x,y,w,h,z,top,left,right) {
  polygon(ctx,[[x-w,y],[x,y+h],[x,y+h-z],[x-w,y-z]],left);
  polygon(ctx,[[x,y+h],[x+w,y],[x+w,y-z],[x,y+h-z]],right);
  polygon(ctx,[[x-w,y-z],[x,y-h-z],[x+w,y-z],[x,y+h-z]],top);
}
function tree(ctx,x,y,g,v) {
  shadow(ctx,x,y,18*g,false);
  line(ctx,[[x,y+2],[x,y-29*g]],'#46555d',Math.max(2,g*3));
  for (let i=0;i<4;i++) {
    const by=y-(i*10+5)*g, w=(18-i*3.3)*g;
    polygon(ctx,[[x+v,by-30*g],[x+w,by],[x+3*g,by+5*g],[x-w,by+1*g]],'#305668');
    polygon(ctx,[[x+v,by-30*g],[x+w,by],[x+3*g,by+5*g],[x+v,by-6*g]],'#254958');
    polygon(ctx,[[x+v,by-29*g],[x+w*0.62,by-7*g],[x+4*g,by-9*g],[x-w*0.73,by-4*g]],'#d0dfe1');
    polygon(ctx,[[x+v,by-29*g],[x+w*0.62,by-7*g],[x+4*g,by-9*g]],'#a5becb');
    line(ctx,[[x-w*0.63,by+1*g],[x-2*g,by-4*g],[x+w*0.4,by-1*g]],'#70919c');
  }
}
function mountain(ctx,x,y,v) {
  const w=46+v*13,h=100+v*43;
  shadow(ctx,x,y,w*0.9,false);
  polygon(ctx,[[x-w,y],[x-13,y-h*0.67],[x+2,y-h],[x+17,y-h*0.64],[x+w,y-6],[x+4,y+12]],'#7294a6');
  polygon(ctx,[[x+2,y-h],[x+15,y-h*0.58],[x+w,y-6],[x+4,y+12],[x-2,y-h*0.25]],'#4b728a');
  polygon(ctx,[[x-29,y-h*0.31],[x-13,y-h*0.67],[x+2,y-h],[x+17,y-h*0.64],[x+27,y-h*0.34],[x+9,y-h*0.49],[x+4,y-h*0.34],[x-4,y-h*0.5]],'#d6e4e8');
  polygon(ctx,[[x+2,y-h],[x+17,y-h*0.64],[x+27,y-h*0.34],[x+9,y-h*0.49]],'#a3bccb');
  line(ctx,[[x+4,y-h*0.34],[x-10,y-h*0.18],[x-8,y+1]],'#a1b8c388',1.6);
}
function mineral(ctx,x,y,coal,detail) {
  shadow(ctx,x,y,18,false);
  for (let i=0;i<3;i++) {
    const offset=i===0?0:i===1?13:-14;
    const h=(i===0?19:11)*(0.77+detail*0.43);
    prism(ctx,x+offset,y+i*3, i===0?12:7,5,h,coal?'#5a7280':'#a4b4bd',coal?'#374e5b':'#657c88',coal?'#273f4d':'#4c6776');
    polygon(ctx,[[x+offset-7,y+i*3-h],[x+offset,y+i*3-h-5],[x+offset+7,y+i*3-h],[x+offset,y+i*3-h+2]],'#dbe6e8');
  }
}
function cabin(ctx,x,y,kind,lit,large=false) {
  const scale=large?1.61:1;
  ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
  const greener=kind==='greenhouse',service=['research','observatory','medical','workshop','outpost','depot'].includes(kind);
  const wood=greener?'#436a63':service?'#615754':'#65514c';
  shadow(ctx,0,5,31,false);
  prism(ctx,0,0,24,12,23,'#76685b',wood,greener?'#41665b':'#473e40');
  for (const n of [5,10,15,20]) {
    line(ctx,[[-24,-n],[0,12-n],[24,-n]],'#c6a79834',1);
  }
  polygon(ctx,[[-26,-22],[-5,-47],[26,-28],[26,-21],[1,-9]],greener?'#81b9a9':'#7c9cac');
  polygon(ctx,[[-26,-22],[-26,-25],[-3,-47],[27,-30],[14,-27],[2,-32],[-9,-28],[-17,-23]],'#e0eaec');
  polygon(ctx,[[-26,-25],[-3,-47],[5,-30],[1,-10]],greener?'#93bfb3':'#c7d9e0');
  line(ctx,[[-3,-47],[27,-30]],'#edeeee',1.8);
  if (greener) for (let i=0;i<4;i++) {
    const offset=i*6;
    line(ctx,[[1+offset,-13-offset*0.27],[-3+offset,-45+offset*0.57]],'#d5e9e2',1.3);
  }
  if (!greener) prism(ctx,12,-25,4.7,2.7,14,'#9b8b7c','#5d514e','#433f41');
  polygon(ctx,[[8,7],[16,3],[16,-11],[8,-7]],'#2d3037');
  const windowColor=lit?'#ffca77':'#9bb5c1';
  for (const wx of [-19,-9]) {
    polygon(ctx,[[wx,-12],[wx+6,-9],[wx+6,-2],[wx,-5]],windowColor,'#342d2b');
    if (lit) polygon(ctx,[[wx-2,-12],[wx+9,-8],[wx+10,0],[wx-3,-4]],'#f9a35c3b');
  }
  polygon(ctx,[[18,-12],[23,-15],[23,-8],[18,-5]],windowColor,'#342d2b');
  if (kind==='medical') {
    line(ctx,[[1,-25],[7,-20]],'#f68a7b',2.4);
    line(ctx,[[5,-26],[3,-19]],'#f68a7b',2.4);
  }
  if (kind==='observatory') {
    ellipse(ctx,-5,-36,10,7,'#7c9fa8');line(ctx,[[-7,-40],[4,-49]],'#e0e8e7',4);
  }
  ctx.restore();
}
function machine(ctx,x,y,kind,on,time) {
  const large=kind==='plant';
  ctx.save();ctx.translate(x,y);ctx.scale(large?1.72:1,large?1.72:1);
  shadow(ctx,0,6,34,false);
  prism(ctx,0,0,25,13,9,'#9ba5a9','#606e76','#455964');
  prism(ctx,-4,-5,18,9,21,'#ccdce2','#567481','#304958');
  prism(ctx,13,-8,8,5,32,'#a1b7bc','#4a616a','#32414a');
  prism(ctx,13,-36,7,4,4,'#17232d','#849ba4','#617e87');
  ellipse(ctx,-11,-17,7,8,'#263644');
  ellipse(ctx,-11,-17,4,5,on?'#f6ae61':'#7b9ca6');
  line(ctx,[[-11,-17],[-11+Math.sin(time*8)*3,-17+Math.cos(time*8)*3]],'#584b50',1.2);
  for(let i=0;i<4;i++) line(ctx,[[2+i*2,-20-i],[2+i*2,-13-i]],'#e2b47a',0.9);
  line(ctx,[[-23,-2],[-12,4],[-5,0]],'#dd964d',3);
  ctx.restore();
}

export class View {
  constructor(canvas,game) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.ground=document.createElement('canvas');
    this.sprites=new Map();
    this.snow=Array.from({length:140},(_,i)=>({x:(i*79%173)/173,y:(i*43%157)/157,size:0.55+(i*17%11)/10,drift:1+(i%4)*0.28}));
    this.zoom=1;this.panX=0;this.panY=0;this.thermal=false;this.lowMotion=false;
    this.resize();
    this.setGame(game);
  }
  setGame(game) {
    this.game=game;this.panX=0;this.panY=0;this.zoom=1;this.cursor=null;this.groundStamp=null;
  }
  resize() {
    const rect=this.canvas.getBoundingClientRect();
    this.width=rect.width;this.height=rect.height;
    this.dpr=Math.min(1.75,devicePixelRatio||1);
    this.atmosphereStamp=null;
    this.canvas.width=Math.max(1,Math.round(this.width*this.dpr));
    this.canvas.height=Math.max(1,Math.round(this.height*this.dpr));
    this.base=Math.min(1.15,Math.max(0.68,Math.min(this.width/870,this.height/470)));
  }
  get scale() {return this.zoom*this.base;}
  location(x,y) {
    const p=project(x,y);
    return {x:this.width/2+this.panX+(p.x-origin.x)*this.scale,
      y:this.height*0.52+this.panY+(p.y-origin.y)*this.scale};
  }
  grid(screenX,screenY) {
    const dx=(screenX-this.width/2-this.panX)/this.scale+origin.x;
    const dy=(screenY-this.height*0.52-this.panY)/this.scale+origin.y;
    return {x:Math.round((dx/HW+dy/HH)/2),y:Math.round((dy/HH-dx/HW)/2)};
  }
  pick(x,y) {
    const tile=this.grid(x,y);
    const scale=this.scale;
    let hit=null,depth=-Infinity;
    for (const b of this.game.state.buildings) {
      const def=BUILDINGS[b.kind];
      if (def.infra||!b.complete) continue;
      const p=this.location(b.x,b.y);
      p.y+=(def.size-1)*HH*scale;
      if (p.y<=depth) continue;
      const dx=(x-p.x)/scale,dy=(y-p.y)/scale;
      const dimensions=def.size===2?1.65:1;
      const width=b.kind==='fire'?14:25;
      const height=b.kind==='fire'?23:43;
      if (Math.abs(dx)<=width*dimensions && dy<=5*dimensions && dy>=-height*dimensions &&
          (dy>-height*dimensions*0.54||Math.abs(dx)<width*dimensions*0.66)) {
        hit=b;depth=p.y;
      }
    }
    return hit??tile;
  }
  pan(dx,dy) {
    this.panX=clamp(this.panX+dx,-850*this.scale,850*this.scale);
    this.panY=clamp(this.panY+dy,-470*this.scale,470*this.scale);
  }
  zoomAt(factor,x,y) {
    const old=this.zoom;
    this.zoom=clamp(old*factor,0.65,2.45);
    const ratio=this.zoom/old;
    this.pan((x-this.width/2-this.panX)*(1-ratio),(y-this.height*0.52-this.panY)*(1-ratio));
  }
  buildGround() {
    const stamp=this.game.state.seed+':'+this.game.state.explored.includes('seam');
    if (stamp===this.groundStamp) return;
    this.groundStamp=stamp;
    this.ground.width=(WIDTH+HEIGHT+2)*HW;
    this.ground.height=(WIDTH+HEIGHT+2)*HH;
    this.offset=HEIGHT*HW;
    const ctx=this.ground.getContext('2d');
    ctx.translate(this.offset,HH*2);
    ctx.lineWidth=0.8;
    const rng=random(this.game.state.seed+221);
    this.props=[];
    for (const tile of this.game.tiles) {
      const {x,y,terrain,detail}=tile,p=project(x,y), colors=palette[terrain];
      polygon(ctx,tileShape(p.x,p.y),colors[Math.floor(detail*colors.length)],terrain==='ice'?'#a7c5d388':'#8ca9b52d');
      if (terrain==='ice') {
        for(let i=0;i<3;i++) {
          const x0=p.x+(rng()-.5)*29,y0=p.y+(rng()-.5)*13;
          line(ctx,[[x0-12,y0+3],[x0,y0],[x0+5,y0+2],[x0+15,y0-3]],i===0?'#d7edf1a0':'#a9c8d68c',i===0?0.7:1);
        }
      } else {
        for (let i=0;i<7;i++) {
          const vx=(rng()-.5)*HW*1.55;
          const vy=(rng()-.5)*HH*(1.7-Math.abs(vx)/HW);
          ellipse(ctx,p.x+vx,p.y+vy,rng()*3.8+0.3,rng()*1.4+0.3,i<4?'#edf5f576':'#5681972b');
        }
      }
      if (['forest','mountain','rock','coal'].includes(terrain)||tile.site) this.props.push({...tile,...p,tx:x,ty:y});
    }
  }
  sprite(terrain,variation) {
    const key=terrain+':'+variation;
    if (this.sprites.has(key)) return this.sprites.get(key);
    const sprite=document.createElement('canvas');
    const [width,height,anchor]=terrain==='forest'?[84,95,80]:terrain==='mountain'?[132,164,144]:[62,38,26];
    sprite.width=width;sprite.height=height;
    const ctx=sprite.getContext('2d');
    const center=width/2;
    if (terrain==='forest') {
      tree(ctx,center-13,anchor-3,0.78+variation*0.075,variation-2);
      if (variation%3!==1) tree(ctx,center+7,anchor+4,0.58+variation*0.036,2);
      if (variation%3===0) tree(ctx,center-26,anchor+7,0.49,-2);
    } else if (terrain==='mountain') mountain(ctx,center,anchor,variation*0.19);
    else mineral(ctx,center,anchor,terrain==='coal',variation*0.2);
    const asset={sprite,x:center,y:anchor};
    this.sprites.set(key,asset);
    return asset;
  }
  atmosphere(ctx,w,h,weather,night) {
    const stamp=[w,h,Boolean(weather.severe),night].join(':');
    if (this.atmosphereStamp!==stamp) {
      this.atmosphereStamp=stamp;
      const mist=ctx.createLinearGradient(0,0,0,h*.82);
      mist.addColorStop(0,night?'#526b885f':'#d2e1e792');
      mist.addColorStop(weather.severe?0.66:0.44,weather.severe?'#bfd8e271':'#c6d8dd24');
      mist.addColorStop(1,'#c6d8dd00');
      const rim=ctx.createRadialGradient(w*.52,h*.54,Math.min(w,h)*.22,w*.52,h*.54,Math.max(w,h)*.64);
      rim.addColorStop(0,'#1b3a4a00');
      rim.addColorStop(1,night?'#1726388c':'#36576c73');
      this.mist=mist;this.rim=rim;
    }
    ctx.fillStyle=this.mist;ctx.fillRect(0,0,w,h);
    ctx.fillStyle=this.rim;ctx.fillRect(0,0,w,h);
  }
  draw(time) {
    if (!this.width||!this.height) return;
    this.buildGround();
    const s=this.game.state, ctx=this.ctx, w=this.width,h=this.height;
    const weather=WEATHER[s.weather],night=isNight(s.time);
    const motion=this.lowMotion?0:time;
    ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
    ctx.fillStyle=night?'#263f55':'#91abbc';ctx.fillRect(0,0,w,h);
    const pos=this.location(0,0),scale=this.scale;
    ctx.save();ctx.translate(pos.x,pos.y);ctx.scale(scale,scale);
    ctx.drawImage(this.ground,-this.offset,-HH*2);
    this.drawMap(ctx,s,night,motion,pos,scale);
    ctx.restore();
    if (night) {
      ctx.fillStyle='#172b5430';ctx.fillRect(0,0,w,h);
    }
    this.atmosphere(ctx,w,h,weather,night);
    if (this.thermal) this.drawReadings(ctx,s,scale);
    this.drawSnow(ctx,w,h,weather,motion);
  }
  drawMap(ctx,s,night,time,pos,scale) {
    const visible=(x,y)=>x*scale+pos.x>-140&&x*scale+pos.x<this.width+140&&y*scale+pos.y>-100&&y*scale+pos.y<this.height+210;
    const list=[];
    if (s.expedition) {
      const site=this.game.sites().find(location=>location.id===s.expedition.id);
      const to=project(CENTER.x+site.x,CENTER.y+site.y);
      ctx.setLineDash([5,7]);line(ctx,[[origin.x,origin.y],[to.x,to.y]],'#638f9a',2);ctx.setLineDash([]);
      const progress=s.expedition.recall?clamp(s.expedition.remaining/s.expedition.duration,0,1):1-s.expedition.remaining/s.expedition.duration;
      ellipse(ctx,origin.x+(to.x-origin.x)*progress,origin.y+(to.y-origin.y)*progress,4,3,'#d28249');
    }
    if (this.thermal) {
      for (const b of s.buildings) {
        const d=BUILDINGS[b.kind], p=project(b.x,b.y);
        if (!visible(p.x,p.y)) continue;
        if (d.radius && b.on) ellipse(ctx,p.x,p.y,d.radius*HW*1.38,d.radius*HH*1.38,b.fuelRate?'#ffbb5c40':'#5978ae30');
        if (!d.infra) polygon(ctx,tileShape(p.x,p.y,d.size),thermalState(b.temp)[1]+'b0',thermalState(b.temp)[1]);
      }
    }
    for (const b of s.buildings) {
      const d=BUILDINGS[b.kind],p=project(b.x,b.y);
      p.y+=(d.size-1)*HH;
      if (!visible(p.x,p.y)) continue;
      if (d.infra) {
        polygon(ctx,tileShape(p.x,p.y),b.condition<=0?'#a6767380':'#88a6af80');
        ellipse(ctx,p.x,p.y,9,5,b.condition<=0?'#a45651':'#50747e');
        ellipse(ctx,p.x,p.y-1,6,3,d.capacity>30?'#c5a477':'#a6bec2');
        if (!b.complete) ellipse(ctx,p.x,p.y,4,2,'#ffca72');
      } else list.push({p,b});
    }
    const byId=new Map(s.buildings.map(b=>[b.id,b]));
    for (const edge of s.thermal.edges) {
      const a=byId.get(edge.a), b=byId.get(edge.b);
      const ai=BUILDINGS[a.kind].infra,bi=BUILDINGS[b.kind].infra;
      const local=(from,to)=> {
        const size=BUILDINGS[from.kind].size;
        return project(clamp(to.x,from.x,from.x+size-1),clamp(to.y,from.y,from.y+size-1));
      };
      const p=local(a,b),q=local(b,a);
      if (!visible(p.x,p.y)&&!visible(q.x,q.y)) continue;
      const segment=[[p.x,p.y],[q.x,q.y]];
      const live=edge.load>0.03;
      line(ctx,segment,'#34545e',6.6);
      line(ctx,segment,this.thermal?(edge.capacity-edge.load<0.03?'#ed7964':live?'#ffbf77':'#739fb5'):live?'#bd926c':'#78949a',ai&&bi?3.2:2.6);
    }
    for (const prop of this.props) if (visible(prop.x,prop.y)) list.push({p:prop,prop});
    list.sort((a,b)=>a.p.y-b.p.y);
    for (const item of list) {
      if (item.b) this.drawBuilding(ctx,item.p,item.b,night,time);
      else this.drawProp(ctx,item.prop,s,time);
    }
    for (const site of s.gather) {
      if (!site.workers) continue;
      const p=project(site.x,site.y);
      if (!visible(p.x,p.y)) continue;
      const walk=Math.sin(time*1.4+site.x)*6;
      ellipse(ctx,p.x+20+walk,p.y+3,2.7,3.4,'#995941');
      ellipse(ctx,p.x+20+walk,p.y,1.8,1.7,'#eac7a1');
    }
    const selected=this.selection;
    if (selected&&!this.cursor) {
      const p=project(selected.x,selected.y);
      const size=selected.kind?BUILDINGS[selected.kind].size:1;
      ctx.lineWidth=2;polygon(ctx,tileShape(p.x,p.y,size),null,'#fff0c5');
    }
    if (this.cursor) {
      const {x,y,kind}=this.cursor,p=project(x,y),d=BUILDINGS[kind];
      const valid=!this.game.placement(kind,x,y);
      if (d.radius) {
        ellipse(ctx,p.x,p.y,d.radius*HW*1.38,d.radius*HH*1.38,'#f4a65138');
        ctx.strokeStyle='#f7b669';ctx.lineWidth=1.2;ctx.stroke();
      }
      ctx.lineWidth=2;
      polygon(ctx,tileShape(p.x,p.y,d.size),valid?'#ffd58a66':'#d78a826e',valid?'#ffdc90':'#ed7770');
      if (valid&&!d.radius) {
        ctx.setLineDash([4,4]);
        for (let sy=y;sy<y+d.size;sy++) for (let sx=x;sx<x+d.size;sx++) for (const [dx,dy] of neighbors) {
          const b=this.game.at(sx+dx,sy+dy), target=BUILDINGS[b?.kind];
          if (!b?.complete||b.condition<=0||target.radius||(!d.infra&&!target.infra)) continue;
          const from=project(sx,sy),to=project(sx+dx,sy+dy);
          line(ctx,[[from.x,from.y],[to.x,to.y]],'#ffd79b',2);
        }
        ctx.setLineDash([]);
      }
    }
  }
  drawReadings(ctx,s,scale) {
    ctx.font='bold 11px system-ui';
    ctx.textAlign='center';
    const labels=[];
    for (const b of s.buildings) {
      const d=BUILDINGS[b.kind];
      if (!b.complete||d.infra) continue;
      const p=this.location(b.x,b.y);
      if (p.x<0||p.x>this.width||p.y<0||p.y>this.height+10) continue;
      const y=p.y-(d.output&&!d.radius?48:38)*scale;
      const [,color,sign]=thermalState(b.temp);
      const text=b.condition<=0?'× Broken':d.output?(b.fuelRate?'● Active':'○ Off'):
        (sign+' '+Math.round(b.temp)+'°'+(b.connected?'':' ·'));
      labels.push({x:p.x,y,color:b.condition<=0?'#ff8e83':d.output?'#ffbf77':b.temp<-12?'#acbdff':color,text});
    }
    const placed=[];
    for (const label of labels.sort((a,b)=>a.y-b.y)) {
      const width=ctx.measureText(label.text).width+12;
      const x=clamp(label.x-width/2,0,Math.max(0,this.width-width));
      let top=label.y-16;
      while (placed.some(rect=>x<rect.x+rect.width+2&&x+width+2>rect.x&&Math.abs(rect.y-top)<19)) top-=19;
      placed.push({x,y:top,width});
      if (top<label.y-17) line(ctx,[[x+width/2,top+16],[label.x,label.y]],'#2d4b59',1);
      ctx.beginPath();ctx.roundRect(x,top,width,17,4);
      ctx.fillStyle='#182c36';ctx.fill();
      ctx.fillStyle=label.color;ctx.fillText(label.text,x+width/2,top+12);
    }
  }
  drawProp(ctx,tile,s,time) {
    const {terrain,x,y,detail}=tile;
    if (tile.site) {
      const site=this.game.sites().find(site=>site.id===tile.site);
      if (!site||s.explored.includes(site.id)) return;
      ctx.globalAlpha=0.88;
      if (['cabin','camp','warehouse'].includes(tile.site)) cabin(ctx,x,y,'shelter',false);
      else mineral(ctx,x,y,tile.site==='mine'||tile.site==='seam',detail);
      ctx.globalAlpha=1;
      polygon(ctx,[[x,y-59],[x+6,y-52],[x,y-45],[x-6,y-52]],'#b9e2e6','#32596a');
      return;
    }
    const sway=terrain==='forest'?Math.sin(time*1.4+detail*16)*(0.5+WEATHER[s.weather].wind*1.25):0;
    const asset=this.sprite(terrain,Math.floor(detail*6));
    ctx.drawImage(asset.sprite,x-asset.x+sway,y-asset.y);
  }
  drawBuilding(ctx,p,b,night,time) {
    const d=BUILDINGS[b.kind],{x,y}=p;
    const warm=b.temp>=0;
    const active=b.on&&b.fuelRate>0;
    if (b.kind==='fire'&&active || warm&&night) {
      const radius=b.kind==='fire'?75:50;
      const glow=ctx.createRadialGradient(x,y-10,2,x,y-10,radius);
      glow.addColorStop(0,b.kind==='fire'?'#ffb85d99':'#ffb85765');glow.addColorStop(1,'#ffc67c00');
      ctx.fillStyle=glow;ctx.fillRect(x-radius,y-radius-10,radius*2,radius*2);
    }
    if (!b.complete) {
      ctx.setLineDash([4,3]);polygon(ctx,tileShape(x,y-(d.size-1)*HH,d.size),'#72868783','#e9b970');ctx.setLineDash([]);
      prism(ctx,x,y,16,8,8,'#b5a68c','#75675d','#62534a');
      return;
    }
    if (b.kind==='fire') {
      shadow(ctx,x,y,20,night);
      ellipse(ctx,x,y,17,9,'#717a7e');ellipse(ctx,x,y,12,6,'#4f4544');
      for(let a=0;a<9;a++) ellipse(ctx,x+Math.cos(a*.7)*15,y+Math.sin(a*.7)*7,3.7,2.6,'#acb7b4');
      line(ctx,[[x-8,y+2],[x+8,y-4]],'#a67e5c',3.6);
      line(ctx,[[x+8,y+2],[x-8,y-4]],'#835b47',4);
      if (active) {
        const flicker=Math.sin(time*9)*3;
        polygon(ctx,[[x-10,y],[x-10,y-12],[x-3,y-9],[x+1+flicker,y-29],[x+6,y-12],[x+11,y-7],[x+7,y+2]],'#ed7846');
        polygon(ctx,[[x-7,y],[x-4,y-9],[x+flicker,y-18],[x+6,y-6],[x+5,y+2]],'#ffc66e');
        ellipse(ctx,x,y-2,4,3,'#fff0b5');
      }
    } else if (d.output) machine(ctx,x,y,b.kind,active,time);
    else cabin(ctx,x,y,b.kind,warm||night&&b.condition>0,d.size>1);
    if ((active||warm&&b.workers>0)&&b.kind!=='greenhouse') {
      for(let i=0;i<4;i++) {
        const rise=(time*.42+i*.26+b.id*.12)%1;
        ellipse(ctx,x+(b.kind==='fire'?0:12)+rise*(9+WEATHER[this.game.state.weather].wind*20),
          y-(b.kind==='fire'?18:40)-rise*41,2+rise*7,1.5+rise*4,'rgba(217,228,230,'+((1-rise)*0.26)+')');
      }
    }
    if (b.workers>0&&b.condition>0) {
      const walk=Math.sin(time*.85+b.id)*12;
      ellipse(ctx,x+walk-13,y+9,2.4,3.2,'#b36a52');
      ellipse(ctx,x+walk-13,y+6,1.6,1.7,'#f4d0a0');
    }
    if (b.condition<50) {
      ellipse(ctx,x+15,y-41,8,8,'#923f41');
      ctx.fillStyle='#fff3e5';ctx.textAlign='center';ctx.font='bold 12px system-ui';ctx.fillText('!',x+15,y-37);
    }
  }
  drawSnow(ctx,w,h,weather,time) {
    ctx.lineWidth=1;
    const n=this.lowMotion?15:Math.floor(26+weather.snow*114);
    for(let i=0;i<n;i++) {
      const p=this.snow[i],x=((p.x+time*.017*weather.wind*p.drift)%1)*w,y=((p.y+time*.033*p.drift)%1)*h;
      if (weather.severe) line(ctx,[[x,y],[x+6*p.size,y+3*p.size]],'#effbff9c',p.size);
      else ellipse(ctx,x,y,p.size,p.size*.85,'#effbffc8');
    }
  }
}
