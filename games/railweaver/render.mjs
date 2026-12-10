import { SIZE, LOCOS, STOCK, MISSIONS, xy, key } from './data.mjs';
import { tileHash, railDegree, reservations, signalState, edgePoints, trainCars, season, timeOfDay } from './simulation.mjs';

const WIDTH = 41, HEIGHT = 21;
const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const project = (x,y) => ({ x: (x-y)*WIDTH, y: (x+y)*HEIGHT });
const unproject = (x,y) => ({ x: (x/WIDTH+y/HEIGHT)/2, y: (y/HEIGHT-x/WIDTH)/2 });
const palette = {
  Spring: { grass: ['#a6b871','#afbd75','#9caf69','#a9b974','#a0b571'], forest: ['#8ca45e','#91a863','#859d58'], farm: ['#b6b66a','#bec176','#aeb762'], pine: ['#276850','#397b53','#4d8b57','#5d975b'] },
  Summer: { grass: ['#a6b66d','#b0bb72','#9cac63','#a7b36a'], forest: ['#839b55','#8fa05b','#7d9651'], farm: ['#c0ad59','#bdb36a','#c9b460'], pine: ['#28674b','#3f794b','#4f8550','#629458'] },
  Autumn: { grass: ['#b7ad67','#c3b771','#b7b06c','#aea461'], forest: ['#9d9a57','#a5a060','#979254'], farm: ['#ccb471','#bfaa65','#bda367'], pine: ['#756942','#a37543','#b58947','#a8944e'] },
  Winter: { grass: ['#d1d9ce','#dbe1d6','#c9d2c9','#d9e3db'], forest: ['#b0c4b5','#c1cfc3','#b1c6ba'], farm: ['#c7cbb9','#d4d8c6'], pine: ['#446873','#538386','#6b9991','#91b1a6'] },
};
const choose = (array,n) => array[Math.floor(n*array.length) % array.length];
const hash = (x,y,seed=0) => tileHash(Math.round(x*24),Math.round(y*24),seed);
function polygon(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x,p.y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}
function poly(ctx, points, fill) {
  polygon(ctx,points.map(([x,y]) => ({ x,y })),fill);
}
function line(ctx,points,color,width=1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x,points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x,p.y);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}
function oval(ctx,x,y,rx,ry,fill) {
  ctx.beginPath();
  ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  ctx.fillStyle = fill;
  ctx.fill();
}
function face(ctx,x,y,w,h,depth,front,side,roof) {
  poly(ctx,[[x-w,y],[x,y+w*.52],[x,y+w*.52-h],[x-w,y-h]],front);
  poly(ctx,[[x,y+w*.52],[x+depth,y+(w-depth)*.52],[x+depth,y+(w-depth)*.52-h],[x,y+w*.52-h]],side);
  poly(ctx,[[x-w,y-h],[x-w+depth,y-h-depth*.52],[x+depth,y+(w-depth)*.52-h],[x,y+w*.52-h]],roof);
}
function pine(ctx,x,y,h,colors,variant=0) {
  ctx.save();
  ctx.translate(x,y);
  oval(ctx,h*.23,2,h*.57,h*.16,'#243e3337');
  ctx.fillStyle='#664932';
  ctx.fillRect(-1.5,-h*.52,3,h*.55);
  for (let i=0;i<3;i++) {
    const tip = -h + i*h*.22, spread = h*(.19+i*.055), base=tip+h*.51;
    poly(ctx,[[0,tip],[-spread,base-3],[2,base+3]],colors[(i+variant)%colors.length]);
    poly(ctx,[[0,tip],[2,base+3],[spread,base-4]],colors[(i+variant+2)%colors.length]);
  }
  ctx.restore();
}
function rock(ctx,x,y,h,variant) {
  ctx.save();
  ctx.translate(x,y);
  const w = h*.81;
  oval(ctx,w*.1,1,w*1.13,w*.32,'#263b3b38');
  const peak = -w*(.28+variant*.26);
  poly(ctx,[[-w,0],[peak,-h],[w*.12,-h*.66],[w*.96,-5],[w*.32,w*.27],[-w*.55,w*.15]],'#727e75');
  poly(ctx,[[-w,0],[peak,-h],[w*.04,-h*.24],[-w*.55,w*.15]],'#a2a397');
  poly(ctx,[[peak,-h],[w*.12,-h*.66],[w*.96,-5],[w*.04,-h*.24]],'#889289');
  poly(ctx,[[w*.04,-h*.24],[w*.96,-5],[w*.32,w*.27]],'#556f62');
  poly(ctx,[[peak,-h],[-w*.64,-h*.53],[-w*.23,-h*.57],[w*.04,-h*.49],[w*.12,-h*.66]],h>57?'#dfdfc9':'#b9b9a5');
  line(ctx,[{x:peak+2,y:-h*.73},{x:w*.14,y:-h*.38},{x:w*.32,y:-h*.25}],'#d3d7c64c',1);
  ctx.restore();
}
function house(ctx,x,y,scale,style,night) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(scale,scale);
  const roof = ['#a94734','#7c5044','#bb6840','#657b6b','#ab5036'][style%5];
  const facade = ['#edce91','#e7dac0','#d7bd8d','#f2d7a1','#d6986e'][style%5];
  oval(ctx,9,2,26,9,'#313d2c3a');
  face(ctx,1,1,17,20,20,facade,'#bd9a70','#daad82');
  poly(ctx,[[-18,-19],[-7,-31],[14,-22],[2,-9]],roof);
  poly(ctx,[[-7,-31],[13,-42],[34,-32],[14,-22]],roof);
  poly(ctx,[[2,-9],[14,-22],[34,-32],[22,-19]],'#614738');
  line(ctx,[{x:-7,y:-31},{x:13,y:-42}],'#eec19b99',1.5);
  line(ctx,[{x:-15,y:-18},{x:2,y:-9},{x:22,y:-19}],'#674337',1.7);
  ctx.fillStyle='#70564a';
  ctx.fillRect(16,-40,4,11);
  ctx.fillStyle='#b39274';
  ctx.fillRect(15,-42,6,3);
  poly(ctx,[[-10,-9],[-5,-6],[-5,3],[-10,0]],'#665443');
  for (const u of [-15,-1,8,17]) {
    ctx.fillStyle = night ? '#ffcb71' : '#58766c';
    ctx.fillRect(u,(u<0?-13:-9) + (u===17?-5:0),3,4);
  }
  ctx.restore();
}
function industry(ctx,x,y,kind) {
  ctx.save();
  ctx.translate(x,y);
  if (['farm','forest','coal','iron','quarry'].includes(kind)) {
    house(ctx,-4,2,.77,kind === 'farm' ? 2 : 1);
    if (kind === 'forest') {
      for (let i=0;i<5;i++) line(ctx,[{x:-23+i*5,y:10},{x:-12+i*5,y:16}],'#724d35',3.8);
    } else if (kind === 'farm') {
      for (let i=0;i<5;i++) line(ctx,[{x:7+i*4,y:13-i},{x:23+i*4,y:4-i}],'#d2a954',2.5);
    } else {
      poly(ctx,[[5,5],[16,-7],[32,-10],[29,4],[17,10]],'#555e57');
      line(ctx,[{x:1,y:12},{x:27,y:0}],'#b1a18b',2);
    }
  } else {
    oval(ctx,12,4,32,10,'#283c3152');
    face(ctx,1,3,23,24,24,'#b97653','#a05c47','#836d5c');
    face(ctx,20,-10,14,34,16,'#d1ad74','#ae815f','#e1c897');
    for (let i=0;i<3;i++) {
      ctx.fillStyle='#454e42';
      ctx.fillRect(-17+i*7,-15+i*3,4,6);
    }
    if (['refinery','oil'].includes(kind)) {
      ctx.fillStyle='#b7bbb0';
      ctx.fillRect(7,-14,17,16);
      oval(ctx,15.5,-14,8.5,4,'#dbd8ba');
      oval(ctx,15.5,2,8.5,3,'#a2a89e');
    }
    oval(ctx,26,-8,6,6,'#6a5442');
    ctx.fillStyle='#8a5744';
    ctx.fillRect(-9,-42,6,20);
    ctx.fillStyle='#dbad82';
    ctx.fillRect(-10,-42,8,3);
  }
  ctx.restore();
}
function industryMotion(ctx,x,y,phase) {
  const wheel=phase*.6;
  line(ctx,[{x:x+26+Math.cos(wheel)*5,y:y-8+Math.sin(wheel)*5},
    {x:x+26-Math.cos(wheel)*5,y:y-8-Math.sin(wheel)*5}],'#d6b884',1.6);
  for (let i=0;i<3;i++) {
    const p=(phase*.38+i/3)%1;
    oval(ctx,x-6+p*16,y-43-p*23,2+p*4,1.5+p*2,`rgba(243,235,210,${.31*(1-p)})`);
  }
}

const treeCache = new Map();
function treeSprite(colors,variant,size) {
  const id=colors[0]+'/'+variant+'/'+size;
  if (treeCache.has(id)) return treeCache.get(id);
  const sprite=document.createElement('canvas');
  sprite.width=Math.ceil(size*1.7);
  sprite.height=size+12;
  pine(sprite.getContext('2d'),size*.7,size+3,size,colors,variant);
  treeCache.set(id,sprite);
  return sprite;
}
function ground(ctx,m,colors) {
  for (let sum=0;sum<=2*(SIZE-1);sum++) for (let x=Math.max(0,sum-SIZE+1);x<=Math.min(SIZE-1,sum);x++) {
    const y=sum-x, n=key(x,y), type=m.terrain[n], r=hash(x,y,m.seed);
    const corners=[project(x-.51,y-.51),project(x+.51,y-.51),project(x+.51,y+.51),project(x-.51,y+.51)];
    const faceColor= type==='water'?'#438b88': type==='rock'?'#8a926c':choose(colors[type],r);
    if (x===SIZE-1 || y===SIZE-1) {
      const pieces=[];
      if (x===SIZE-1) pieces.push([corners[1],corners[2],'#677a59']);
      if (y===SIZE-1) pieces.push([corners[2],corners[3],'#536c53']);
      for (const [a,b,color] of pieces) {
        polygon(ctx,[a,b,{x:b.x,y:b.y+23},{x:a.x,y:a.y+23}],type==='water'?'#34777a':color);
        line(ctx,[{x:a.x,y:a.y+7},{x:b.x,y:b.y+7}],'#e4dfaf36',2);
      }
    }
    polygon(ctx,corners,faceColor);
    if (type==='water') {
      for (let i=0;i<12;i++) {
        const p=project(x+(hash(x+i,y+.4)-.5)*.91,y+(hash(x+.4,y+i+31)-.5)*.91);
        line(ctx,[p,{x:p.x+2+hash(x+i,y)*11,y:p.y-.7}],i%3===0?'#dbf1d66b':'#97d2bd4a',i%2===0?1.05:.7);
      }
      for (const [dx,dy,i,j] of [[-1,0,0,3],[0,-1,0,1],[1,0,1,2],[0,1,2,3]]) {
        if (x+dx<0 || x+dx>=SIZE || y+dy<0 || y+dy>=SIZE || m.terrain[key(x+dx,y+dy)]==='water') continue;
        line(ctx,[corners[i],corners[j]],'#668c625e',9);
        line(ctx,[corners[i],corners[j]],'#e4d39f',3.1);
      }
      continue;
    }
    if (type==='farm') {
      for (let i=0;i<9;i++) {
        const offset=-.42+i*.102;
        const points=[project(x-.43,y+offset),project(x+.43,y+offset)];
        line(ctx,points,i%2?'#857f4666':'#e7cf818f',i%3===0?2.8:1.7);
      }
    }
    for (let i=0;i<11;i++) {
      const p=project(x+(hash(x+i,y+.07)-.5)*.94,y+(hash(x+.03,y+i+9)-.5)*.94);
      const c=['#f2e5a55b','#51774c44','#e5db9c55','#667b5453'][i%4];
      oval(ctx,p.x,p.y,1+hash(x+i,y)*3,.45+hash(x,y+i)*.95,c);
    }
  }
}
function station(ctx,x,y,kind) {
  ctx.save();
  ctx.translate(x,y);
  const slab=[project(-.64,.11),project(.69,.11),project(.69,.5),project(-.64,.5)];
  polygon(ctx,slab,'#cfba8b','#e5d5ad',1.5);
  line(ctx,[project(-.57,.17),project(.63,.17)],'#7e7255',1.2);
  face(ctx,-15,-7,14,11,15,'#e3ce9b','#b38f63','#a94e38');
  poly(ctx,[[-30,-19],[-12,-12],[6,-21],[-14,-30]],kind==='town'?'#8f4937':'#627d70');
  ctx.fillStyle='#e9dbaf';
  ctx.fillRect(-21,-12,5,5);
  ctx.restore();
}
function drawRail(ctx,e) {
  const pts=edgePoints(e).map(p => project(p.x,p.y));
  if (e.kind==='tunnel') {
    line(ctx,pts,'#3d4a4560',5);
    return;
  }
  const layers = e.kind==='bridge' ? [['#243b3a55',20],['#793e31',16],['#b76746',13],['#d5b084',7]] :
    [['#52664e63',12],['#b4a68b',9],['#544f41',4.5]];
  for (const [color,width] of layers) line(ctx,pts,color,width);
  const normal = (p,q,s) => {
    const l=Math.hypot(q.x-p.x,q.y-p.y);
    return { x:(q.y-p.y)*s/l,y:-(q.x-p.x)*s/l };
  };
  for (const s of [-2.2,2.2]) {
    const offset=pts.map((p,i) => {
      const n=normal(pts[Math.max(0,i-1)],pts[Math.min(pts.length-1,i+1)],s);
      return {x:p.x+n.x,y:p.y+n.y};
    });
    line(ctx,offset,e.kind==='bridge'?'#f3cf9a':'#ded6b6',1.25);
  }
  for (let i=0;i<11;i++) {
    const t=(i+.5)/11*(pts.length-1), a=Math.floor(t);
    const p=pts[a],q=pts[a+1],n=normal(p,q,e.kind==='bridge'?6:4.6);
    const x=p.x+(q.x-p.x)*(t-a), y=p.y+(q.y-p.y)*(t-a);
    line(ctx,[{x:x-n.x,y:y-n.y},{x:x+n.x,y:y+n.y}],'#4e42389a',1);
  }
  if (e.kind==='bridge') for (const direction of [-1,1]) {
    const p=pts[0],q=pts.at(-1), n=normal(p,q,7.6*direction);
    const a={x:p.x+n.x,y:p.y+n.y},b={x:q.x+n.x,y:q.y+n.y};
    line(ctx,[a,{x:a.x,y:a.y-10},{x:b.x,y:b.y-10},b],'#8f4030',2.4);
    for (let i=0;i<4;i++) {
      const t=i*.25,u=(i+1)*.25;
      line(ctx,[{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t-(i%2?10:0)},
        {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u-(i%2?0:10)}],'#aa4a35',2);
    }
  }
  if (e.electric) {
    const a=pts[0], b=pts.at(-1);
    line(ctx,[{x:a.x,y:a.y-17},{x:b.x,y:b.y-17}],'#456c6c',1.2);
    line(ctx,[{x:b.x,y:b.y+3},{x:b.x,y:b.y-17}],'#334e49',2.3);
  }
}
function tunnelPortal(ctx,x,y) {
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#596359';
  ctx.beginPath();
  ctx.moveTo(-13,3); ctx.lineTo(-13,-7); ctx.quadraticCurveTo(0,-27,13,-7); ctx.lineTo(13,3); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#263934';
  ctx.beginPath();
  ctx.moveTo(-9,3); ctx.lineTo(-9,-6); ctx.quadraticCurveTo(0,-20,9,-6); ctx.lineTo(9,3); ctx.closePath(); ctx.fill();
  ctx.strokeStyle='#bab69c'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(-13,-5); ctx.quadraticCurveTo(0,-25,13,-5); ctx.stroke();
  ctx.restore();
}
function car(ctx,p,kind,engine,direction,phase,cargo,night,isMoving) {
  const v=project(p.dx*direction,p.dy*direction);
  const a=Math.atan2(v.y,v.x), x=p.x,y=p.y;
  const color = engine ? LOCOS[kind][6] : STOCK[kind][4];
  ctx.save();
  ctx.translate(x,y);
  oval(ctx,3,2,10,4,'#142a2c77');
  ctx.rotate(a);
  ctx.fillStyle='#2a302b';
  ctx.fillRect(-8,-3,16,6);
  for (const d of [-5,4]) {
    oval(ctx,d,2,2.6,2.6,'#292f2d');
    line(ctx,[{x:d,y:2},{x:d+Math.cos(phase+d)*2,y:2+Math.sin(phase+d)*2}],'#c6bca0',.8);
  }
  ctx.fillStyle=color;
  ctx.fillRect(-8,-7,16,7.5);
  ctx.fillStyle='#ffffff53';
  ctx.fillRect(-8,-7,16,1.4);
  if (engine) {
    const steam=['pioneer','highland','express','heritage'].includes(kind);
    ctx.fillStyle=steam?'#181f21':'#d2b68a';
    ctx.fillRect(-7,-9,6,3);
    ctx.fillStyle='#eac583';
    ctx.fillRect(-5,-7,3,2);
    ctx.fillStyle='#c0924c';
    ctx.fillRect(4,-9,2,3);
    oval(ctx,7,-4,1.4,1.4,'#fff1ac');
    if (night) poly(ctx,[[7,-4],[38,-12],[38,1]],'#ffeea240');
    if (steam && isMoving && !reduce?.matches) {
      ctx.rotate(-a);
      for (let i=0;i<4;i++) {
        const f=(phase*.09+i*.25)%1;
        oval(ctx,-f*14,-10-f*19,2+f*5,1.7+f*3,`rgba(246,240,218,${.53*(1-f)})`);
      }
    }
  } else if (['timber','coal','ore','container'].includes(kind) && cargo) {
    for (let i=0;i<5;i++) {
      ctx.fillStyle=choose(['#dcc080','#443b38','#b67859','#e3ba68'],['timber','coal','ore','container'].indexOf(kind)/4);
      ctx.fillRect(-6+i*2.7,-8,1.9,4);
    }
  } else if (kind==='coach') {
    ctx.fillStyle=night?'#ffd074':'#374f4f';
    for (let i=0;i<4;i++) ctx.fillRect(-6+i*3.5,-6,2.4,2.6);
  } else if (kind==='tank') {
    oval(ctx,0,-5,7.2,3.4,'#ded2ae');
  }
  ctx.restore();
}
function transfer(ctx,p,t) {
  if (reduce?.matches || t.dwell<=0 || !t.activity) return;
  const loading=t.activity.startsWith('Loading');
  const wave=t.dwell*2.15;
  for (let i=0;i<3;i++) {
    const f=((i/3-wave)%1+1)%1;
    const approach=(loading?f:1-f);
    const x=p.x-15+approach*13+i*2, y=p.y+10-approach*11;
    if (t.cargo==='Passengers') {
      oval(ctx,x,y+1,2.2,1.0,'#344d3c70');
      line(ctx,[{x,y:y-5},{x,y}],i%2?'#c07b48':'#466f65',2.1);
      oval(ctx,x,y-6,1.45,1.45,'#f5ce9a');
    } else {
      const lift=Math.sin(f*Math.PI)*5;
      face(ctx,x,y-lift,3.9,4.6,4,'#c69c69','#876446','#f2c78c');
    }
  }
}
function precipitation(ctx,w,h,weather,phase) {
  if (reduce?.matches || !['Snowfall','Rain','Thunderstorm'].includes(weather)) return;
  const snow=weather==='Snowfall';
  if (weather==='Thunderstorm' && phase%13>.0 && phase%13<.15) {
    ctx.fillStyle='#e8edcf40';
    ctx.fillRect(0,0,w,h);
  }
  ctx.strokeStyle=snow?'#fff9e4ba':'#d0e9e58c';
  ctx.lineWidth=snow?2.3:1;
  ctx.beginPath();
  for (let i=0;i<(snow?70:95);i++) {
    const x=(hash(i,53)*w+phase*(snow?13:60))%w;
    const y=(hash(12,i)*h+phase*(snow?32:225))%h;
    ctx.moveTo(x,y); ctx.lineTo(x+(snow?2:5),y+(snow?1:15));
  }
  ctx.stroke();
}

export class RailwayView {
  constructor(canvas,mini) {
    this.canvas=canvas;
    this.ctx=canvas.getContext('2d');
    this.mini=mini;
    this.bg=document.createElement('canvas');
    this.nightLayer=document.createElement('div');
    this.weatherLayer=document.createElement('div');
    this.bounds={ x:-SIZE*WIDTH-120, y:-145, w:2*SIZE*WIDTH+240, h:2*SIZE*HEIGHT+220 };
    this.bg.width=this.bounds.w;
    this.bg.height=this.bounds.h;
    this.bg.className='terrain-layer';
    this.nightLayer.className='night-layer';
    this.weatherLayer.className='weather-layer';
    for (const layer of [this.bg,this.nightLayer,this.weatherLayer]) layer.setAttribute('aria-hidden','true');
    canvas.before(this.bg,this.nightLayer,this.weatherLayer);
    this.camera={ x:0,y:0,z:1 };
    this.signature='';
    this.labels=[];
    this.w=0;
    this.h=0;
    this.dpr=1;
    this.miniFrame=null;
    this.scenery=[];
    this.dynamic=[];
    this.foreground=new Map();
  }
  resize() {
    const rect=this.canvas.getBoundingClientRect();
    this.w=rect.width; this.h=rect.height; this.dpr=Math.min(devicePixelRatio,2);
    this.canvas.width=Math.round(this.w*this.dpr);
    this.canvas.height=Math.round(this.h*this.dpr);
  }
  center(x,y) { const p=project(x,y); this.camera.x=p.x; this.camera.y=p.y; }
  fit(m,whole=false) {
    if (whole || m.mode!=='campaign') this.center(12,11);
    else this.center(this.w<650 ? 6.25 : 9.65,this.w<650 ? 10.65 : 10.55);
    if (m.mode==='campaign' && m.missionIndex>0 && this.w<650) {
      const s=xy(m.sites[MISSIONS[m.missionIndex].services[0].from].n);
      this.center(s.x,s.y);
    }
    this.camera.z=whole ? Math.min(this.w/2020,this.h/1100)*.96 : this.w<650 ? (this.w>480?.67:.73) : Math.min(1.16,Math.max(.77,this.w/1250));
  }
  canvasPoint(x,y) {
    const p=project(x,y),c=this.camera;
    return { x:(p.x-c.x)*c.z+this.w/2,y:(p.y-c.y)*c.z+this.h/2 };
  }
  worldPoint(x,y) {
    const c=this.camera;
    return unproject((x-this.w/2)/c.z+c.x,(y-this.h/2)/c.z+c.y);
  }
  cell(x,y) {
    const p=this.worldPoint(x,y),a=Math.round(p.x),b=Math.round(p.y);
    return a>=0 && b>=0 && a<SIZE && b<SIZE ? key(a,b) : null;
  }
  zoom(factor,x=this.w/2,y=this.h/2) {
    const p=this.worldPoint(x,y);
    const c=this.camera;
    c.z=Math.min(2.65,Math.max(.19,c.z*factor));
    const q=this.canvasPoint(p.x,p.y);
    this.pan(x-q.x,y-q.y);
  }
  pan(dx,dy) {
    const c=this.camera;
    c.x=Math.min(900,Math.max(-900,c.x-dx/c.z));
    c.y=Math.min(1020,Math.max(-20,c.y-dy/c.z));
  }
  rebuild(m,seasonName,night,signature) {
    const colors=palette[seasonName];
    const ctx=this.bg.getContext('2d');
    ctx.setTransform(1,0,0,1,-this.bounds.x,-this.bounds.y);
    ctx.clearRect(this.bounds.x,this.bounds.y,this.bounds.w,this.bounds.h);
    const a=project(-.5,-.5),b=project(SIZE-.5,-.5),z=project(SIZE-.5,SIZE-.5),d=project(-.5,SIZE-.5);
    ctx.shadowColor='#34473458'; ctx.shadowBlur=25; ctx.shadowOffsetY=14;
    polygon(ctx,[a,b,{x:z.x,y:z.y+23},d],'#7d946b');
    ctx.shadowBlur=0; ctx.shadowOffsetY=0;
    ground(ctx,m,colors);
    const sites=Object.values(m.sites);
    const siteNodes=new Set(sites.map(s=>s.n));
    const railNodes=new Set(Object.values(m.edges).flatMap(e=>[e.a,e.b]));
    this.scenery=[];
    this.water=[];
    for (let n=0;n<SIZE*SIZE;n++) {
      const type=m.terrain[n], {x,y}=xy(n), r=hash(x,y,m.seed);
      if (type==='water') {
        if (r<.44) this.water.push({x,y,r});
        continue;
      }
      if (siteNodes.has(n)) continue;
      if (type==='rock') {
        this.scenery.push({ kind:'rock',x:x+.1,y:y+.1,h:(railNodes.has(n)?44:59)+r*33,r });
      } else if (!railNodes.has(n) && (type==='forest' || (type==='grass' && r<.055))) {
        const count=type==='forest'?4+Math.round(r*3):2;
        for (let k=0;k<count;k++) {
          const a=x-.36+hash(x+k,y+.43,m.seed)*.75, b=y-.36+hash(x+.73,y+k,m.seed)*.76;
          this.scenery.push({ kind:'tree',x:a,y:b,h:Math.round((20+hash(a,b)*24)/4)*4,r:Math.floor(hash(a,b,m.seed)*4), colors:colors.pine });
        }
      }
    }
    for (const site of sites) {
      const {x,y}=xy(site.n);
      if (site.station) this.scenery.push({ kind:'station',site,x,y });
      if (site.kind!=='town') this.scenery.push({ kind:'industry',site,x:x-.42,y:y-.73 });
      else {
        const offsets=[[-.55,-.92],[.03,-.99],[-1.03,-.47],[.7,-.63],[-.86,.18],[.32,.94],[1.17,-.75],[-.85,.83],[1.18,.68],[-1.24,-.98],[-.48,1.37],[1.6,.87],[.12,-1.48]];
        for (let i=0;i<Math.min(offsets.length,3+site.stage*2);i++) {
          const [a,b]=offsets[i], r=hash(x+i,y);
          this.scenery.push({kind:'house',x:x+a,y:y+b, scale:.67+r*.25+site.stage*.036,style:Math.floor(r*5), road:i<3,site});
        }
        this.scenery.push({kind:'people',x:x-.2,y:y+.18,site});
      }
    }
    for (const obj of this.scenery.filter(o=>o.road)) {
      const site=xy(obj.site.n), p=project(obj.x,obj.y), q=project(site.x-.2,site.y+.21);
      line(ctx,[p,q],'#d8c69a88',5.6);
      line(ctx,[p,q],'#e5d1a474',2.4);
    }
    this.drawTrackLayer(ctx,m);
    const portals=new Set();
    for (const e of Object.values(m.edges)) {
      if (e.kind==='tunnel') for (const n of [e.a,e.b]) if (m.terrain[n]!=='rock') portals.add(n);
    }
    for (const n of portals) this.scenery.push({ kind:'portal', ...xy(n) });
    this.scenery.sort((a,b)=>a.x+a.y-b.x-b.y);
    this.foreground.clear();
    for (const o of this.scenery) {
      o.point=project(o.x,o.y);
      if (o.kind!=='people') this.paintObject(ctx,o,night);
      const col=Math.floor(o.point.x/64), row=Math.floor(o.point.y/64);
      const id=col+','+row;
      if (!this.foreground.has(id)) this.foreground.set(id,[]);
      this.foreground.get(id).push(o);
    }
    this.dynamic=this.scenery.filter(o=>o.kind==='people' || (o.kind==='industry' && !['farm','forest','coal','iron','quarry'].includes(o.site.kind)));
    this.falls=[];
    for (let x=1;x<SIZE-1;x++) {
      if (m.terrain[key(x,8)]!=='water' || m.terrain[key(x,9)]!=='water') continue;
      const a=project(x-.47,8.42), b=project(x+.47,8.42);
      this.falls.push([a,b]);
    }
    this.signature=signature;
  }
  paintObject(ctx,o,night) {
    const {x,y}=o.point;
    if (o.kind==='tree') ctx.drawImage(treeSprite(o.colors,o.r,o.h),x-o.h*.7,y-o.h-3);
    else if (o.kind==='rock') rock(ctx,x,y,o.h,o.r);
    else if (o.kind==='house') house(ctx,x,y,o.scale,o.style,night);
    else if (o.kind==='station') station(ctx,x,y,o.site.kind);
    else if (o.kind==='industry') industry(ctx,x,y,o.site.kind);
    else if (o.kind==='portal') tunnelPortal(ctx,x,y);
  }
  drawTrackLayer(ctx,m) {
    ctx.lineCap='round';
    for (const e of Object.values(m.edges)) drawRail(ctx,e);
    for (const site of Object.values(m.sites)) {
      if (!site.station || !railDegree(m,site.n)) continue;
      const t=xy(site.n);
      const center=project(t.x,t.y);
      for (const angle of [2.5,.78,-.88,-2.3,1.63,-1.58].slice(0,3+m.research.logistics)) {
        const end=project(t.x+Math.cos(angle)*1.66,t.y+Math.sin(angle)*1.66);
        line(ctx,[center,end],'#9b9b777a',4);
        line(ctx,[center,end],'#e3d1a68c',1.2);
      }
    }
  }
  label(ctx,text,x,y,target,kind) {
    ctx.font=(target?'700 ':'600 ')+(kind==='town'?'12px ':'10px ')+'system-ui';
    const width=ctx.measureText(text).width+19;
    ctx.fillStyle=target?'#fff0c8':'#f7ecd3eb';
    ctx.beginPath(); ctx.roundRect(x-width/2,y-10,width,20,5); ctx.fill();
    ctx.strokeStyle=target?'#bd8240':'#67795382'; ctx.lineWidth=target?1.3:.7; ctx.stroke();
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillStyle='#31483c'; ctx.fillText(text,x,y+.25);
  }
  draw(m, ui, phase, offset=0) {
    if (!this.w || !this.h) return;
    const {ctx,w,h,dpr,camera:c,bounds}=this;
    const seasonName=season(m), sites=Object.values(m.sites);
    const hour=timeOfDay(m), night=hour>19 || hour<5;
    const signature=`${m.seed}/${m.revision}/${m.scenery}/${seasonName}/${night}/${m.research.logistics}/`+sites.map(s=>s.stage).join();
    if (signature!==this.signature) this.rebuild(m,seasonName,night,signature);
    const follow=m.trains[ui.follow];
    if (follow) {
      const v=trainCars(m,follow,offset*follow.speed)[0], p=project(v.x,v.y);
      c.x+=(p.x-c.x)*.075; c.y+=(p.y-9-c.y)*.075;
    }
    const cameraKey=`${w}/${h}/${c.x}/${c.y}/${c.z}`;
    if (cameraKey!==this.cameraKey) {
      this.bg.style.transform=`translate3d(${w/2+(bounds.x-c.x)*c.z}px,${h/2+(bounds.y-c.y)*c.z}px,0) scale(${c.z})`;
      this.cameraKey=cameraKey;
    }
    const shade=Math.round(Math.max(0,Math.cos((hour-1)*Math.PI/12)) * 37);
    if (shade!==this.shade) {
      this.nightLayer.style.opacity=String(shade/100);
      this.shade=shade;
    }
    const weather=m.weatherOn?m.weather:'Clear';
    if (this.weatherLayer.dataset.weather!==weather) this.weatherLayer.dataset.weather=weather;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(w/2-c.x*c.z,h/2-c.y*c.z); ctx.scale(c.z,c.z);
    for (const ripple of this.water) {
      const t=reduce?.matches?0:(phase*.32+ripple.r*8)%1;
      const p=project(ripple.x-.40+t*.72,ripple.y+.19);
      line(ctx,[p,{x:p.x+6+10*ripple.r,y:p.y-1}],`rgba(236,252,221,${Math.sin(t*Math.PI)*.55})`,1.8);
    }
    // A contour step in the northern river, with a moving line of spray at its base.
    for (const [a,b] of this.falls) {
      line(ctx,[a,b],'#c4e1c6ab',4);
      for (let j=0;j<6;j++) {
        const k=(j/6+(reduce?.matches?0:phase*.32))%1;
        oval(ctx,a.x+(b.x-a.x)*k-3,a.y+(b.y-a.y)*k+5,4,1.7,'#eff4d8ba');
      }
    }
    const lock=reservations(m).reserved;
    if (ui.traffic) for (const [id,e] of Object.entries(m.edges)) {
      const owner=lock.get('e'+id);
      if (owner) line(ctx,edgePoints(e).map(p=>project(p.x,p.y)), '#f39e56aa',3.2);
    }
    const items=[...this.dynamic];
    const foreground=new Set();
    for (const n of Object.keys(m.signals)) items.push({ kind:'signal', n:Number(n), ...xy(Number(n)) });
    for (const n of Object.keys(m.switches)) items.push({ kind:'switch', n:Number(n), ...xy(Number(n)) });
    for (const t of Object.values(m.trains)) for (const p of trainCars(m,t,offset*t.speed)) {
      if (m.terrain[key(Math.round(p.x),Math.round(p.y))]==='rock' && t.leg) continue;
      const position=project(p.x,p.y);
      if (Math.abs(position.x-c.x)>w/(2*c.z)+50 || Math.abs(position.y-c.y)>h/(2*c.z)+45) continue;
      items.push({ ...p, point:position, stock:p.kind, kind:'car',t });
      const col=Math.floor(position.x/64), row=Math.floor(position.y/64);
      for (let a=col-1;a<=col+1;a++) for (let b=row;b<=row+2;b++) {
        for (const obj of this.foreground.get(a+','+b) ?? []) {
          const height=obj.h ?? 29;
          if (['tree','rock','house','portal'].includes(obj.kind) && obj.point.y>position.y &&
            obj.point.y-position.y<height+13 && Math.abs(obj.point.x-position.x)<height*.64+7) foreground.add(obj);
        }
      }
    }
    items.push(...foreground);
    items.sort((a,b)=>a.x+a.y-b.x-b.y);
    for (const item of items) {
      const p=item.point??project(item.x,item.y);
      if (Math.abs(p.x-c.x)>w/(2*c.z)+65 || Math.abs(p.y-c.y)>h/(2*c.z)+90) continue;
      if (foreground.has(item)) this.paintObject(ctx,item,night);
      else if (item.kind==='industry') industryMotion(ctx,p.x,p.y,reduce?.matches?0:phase);
      else if (item.kind==='signal') {
        line(ctx,[{x:p.x+10,y:p.y+4},{x:p.x+10,y:p.y-20}],'#31473e',2.1);
        oval(ctx,p.x+10,p.y-20,4.3,5.2,'#28433a');
        oval(ctx,p.x+10,p.y-21,2.65,2.65,signalState(m,item.n,lock)==='green'?'#91ec9a':'#ed7059');
      } else if (item.kind==='switch') {
        const manual=m.switches[item.n].branch;
        const active=m.trains[lock.get('n'+item.n)]?.leg?.nodes;
        const choice=manual??active?.[active.indexOf(item.n)+1]??null;
        const color=manual===null?'#a5dcb0':'#ffbf62';
        oval(ctx,p.x,p.y,4.3,3.1,color);
        if (choice!==null) {
          const q=xy(choice), v=project(q.x,q.y);
          line(ctx,[p,{x:p.x+(v.x-p.x)*.38,y:p.y+(v.y-p.y)*.38}],color,2.3);
        }
      } else if (item.kind==='car') {
        car(ctx,p,item.stock,item.engine,item.direction,item.t.distance*23+phase*.23,item.t.load,night,item.t.speed>.1);
        if (item.index===1) transfer(ctx,p,item.t);
      } else if (item.kind==='people') {
        for (let i=0;i<1+item.site.stage;i++) {
          const f=reduce?.matches?0:Math.sin(phase*(.7+i*.1)+i*6+item.x);
          const x=p.x+f*18+i*4,y=p.y+f*7+(i%2)*4;
          oval(ctx,x+2,y+1,3,1.2,'#44523d63');
          line(ctx,[{x,y:y-5},{x,y}],i%2?'#a35c48':'#3c7769',2);
          oval(ctx,x,y-6.3,1.3,1.4,'#e4b585');
        }
      }
    }
    if (ui.tool!=='inspect' && !ui.follow && (ui.hover!==null || ui.anchor!==null || ui.pending)) {
      const path=ui.preview?.parts;
      if (path) for (const e of path) {
        line(ctx,edgePoints({ ...e,kind:e.tool }).map(p=>project(p.x,p.y)),ui.preview.error?'#d85f43':'#fff0a6',5);
      }
      for (const n of [ui.hover,ui.anchor,ui.pending?.n]) if (Number.isInteger(n)) {
        const p=xy(n);
        polygon(ctx,[project(p.x-.49,p.y-.49),project(p.x+.49,p.y-.49),project(p.x+.49,p.y+.49),project(p.x-.49,p.y+.49)],
          '#ffe6a44a','#fff1c8',2.6);
      }
    }
    ctx.restore();
    precipitation(ctx,w,h,weather,phase);
    this.labels=[];
    if (!ui.clean && !follow) {
      const targets=ui.targets ?? new Set();
      for (const site of sites) {
        if (site.kind!=='town' && !targets.has(site.id) && ui.site!==site.id && c.z<.9) continue;
        const point=xy(site.n), p=this.canvasPoint(point.x,point.y);
        const y=p.y-28*c.z;
        if (p.x<15 || p.x>w-15 || y<14 || y>h-12) continue;
        this.label(ctx,site.name,p.x,y,targets.has(site.id)||ui.site===site.id,site.kind);
        this.labels.push({ id:site.id,x:p.x,y,width:site.name.length*7+14 });
      }
    }
  }
  drawMini(m,ui) {
    const canvas=this.mini,ctx=canvas.getContext('2d');
    const w=canvas.width,h=canvas.height;
    const miniature=(x,y)=>({x:7+x*(w-14)/(SIZE-1),y:6+y*(h-12)/(SIZE-1)});
    this.miniFrame={ points:[], miniature };
    ctx.fillStyle='#273e38'; ctx.fillRect(0,0,w,h);
    for (let n=0;n<m.terrain.length;n++) {
      const {x,y}=xy(n),p=miniature(x,y);
      ctx.fillStyle={grass:'#5b7555',forest:'#365c46',water:'#59a3a2',farm:'#ab9f61',rock:'#8b9785'}[m.terrain[n]];
      ctx.fillRect(p.x-3,p.y-2,(w-14)/24+1,(h-12)/24+1);
    }
    const locks=reservations(m).reserved;
    for (const [id,e] of Object.entries(m.edges)) {
      const a=xy(e.a),b=xy(e.b);
      line(ctx,[miniature(a.x,a.y),miniature(b.x,b.y)],locks.has('e'+id)?'#ffab5b':'#f3deb2',1.55);
    }
    for (const s of Object.values(m.sites)) {
      const {x,y}=xy(s.n),p=miniature(x,y);
      if (ui.targets?.has(s.id)) oval(ctx,p.x,p.y,5,5,'#fff0a560');
      if (s.kind==='town') oval(ctx,p.x,p.y,3.2,3.2,s.station?'#fff4d7':'#bbbca5');
      else {
        ctx.fillStyle=s.station?'#efae69':'#aba476';
        ctx.fillRect(p.x-2,p.y-2,4,4);
      }
      this.miniFrame.points.push({ ...p,site:s.id });
    }
    for (const t of Object.values(m.trains)) {
      const p=trainCars(m,t)[0], q=miniature(p.x,p.y);
      const dx=p.dx*p.direction,dy=p.dy*p.direction, angle=Math.atan2(dy,dx);
      ctx.save(); ctx.translate(q.x,q.y); ctx.rotate(angle);
      poly(ctx,[[5,0],[-3,-3],[-3,3]],'#83f1cd');
      ctx.restore();
      this.miniFrame.points.push({ ...q,train:t.id });
    }
    const corners=[[0,0],[this.w,0],[this.w,this.h],[0,this.h]].map(([x,y])=>{
      const p=this.worldPoint(x,y); return miniature(p.x,p.y);
    });
    polygon(ctx,corners,null,'#f8e2aeb0',1);
  }
  miniAt(x,y) {
    const data=this.miniFrame;
    if (!data) return null;
    const hit=data.points.toReversed().map(p=>({ ...p,d:Math.hypot(p.x-x,p.y-y) })).sort((a,b)=>a.d-b.d)[0];
    return hit?.d<5.5 ? hit : { world:{x:(x-7)*24/(this.mini.width-14),y:(y-6)*24/(this.mini.height-12)} };
  }
}
