(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ParticleLabMaterials=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const ID=Object.freeze({air:0,sand:1,water:2,stone:3,metal:4,wood:5,oil:6,lava:7,ice:8,steam:9,fire:10,smoke:11});
const rows=[
 ['Air','gas',0,20,.015,[10,16,28],'Empty space carries heat.'],
 ['Sand','powder',1.6,20,.12,[224,185,105],'Falls and slides into piles.'],
 ['Water','liquid',1,20,.32,[54,143,235],'Flows into low spots, puts out fire and cools lava.'],
 ['Stone','solid',3,20,.18,[119,128,147],'Build walls, floors and dams that hold their shape.'],
 ['Metal','solid',5,20,.85,[173,193,211],'A durable conductor of heat.'],
 ['Wood','solid',.7,20,.10,[153,99,55],'Blocks flow and burns when touched by fire or lava.'],
 ['Oil','liquid',.8,20,.12,[139,105,39],'Floats on water and burns readily.'],
 ['Lava','liquid',2.5,1100,.35,[255,91,29],'Flows slowly, ignites wood and cools into stone.'],
 ['Ice','solid',.9,-15,.38,[163,232,246],'A solid block that melts into water near heat.'],
 ['Steam','gas',.05,120,.06,[191,219,235],'Rises and turns back into water as it cools.'],
 ['Fire','gas',.01,800,.24,[255,174,57],'Melts ice and sets wood alight. Water puts it out.'],
 ['Smoke','gas',.02,110,.04,[124,133,155],'Rises and eventually dissipates.']
];
const MATERIALS=Object.freeze(rows.map((r,id)=>Object.freeze({id,key:Object.keys(ID)[id],name:r[0],state:r[1],density:r[2],temp:r[3],temperature:r[3],conductivity:r[4],color:r[5],description:r[6],flammable:id===5||id===6,ignition:id===5?280:id===6?230:Infinity,...(id===8?{melting:0}:id===2?{boiling:100}:id===9?{condensation:75}:id===7?{solidification:650}:{})})));
const clamp=t=>Math.max(-100,Math.min(1500,t));
const WET=1, HOT=2, QUENCH=4, SCALD=8;
const SIZE=MATERIALS.length;
const rates=new Float64Array(SIZE*SIZE);
const contactFlags=new Uint8Array(SIZE*SIZE);
function flags(a,b){
 if(a===ID.fire&&b===ID.water)return WET;
 if(a===ID.lava&&b===ID.water)return QUENCH;
 if(a===ID.water&&b===ID.lava)return SCALD;
 return b===ID.fire||b===ID.lava?HOT:0;
}
for(const a of MATERIALS){
 for(const b of MATERIALS){
  const pair=a.id*SIZE+b.id;
  rates[pair]=Math.min(a.conductivity,b.conductivity)*.20;
  if(a.id&&b.id)contactFlags[pair]=flags(a.id,b.id)|(flags(b.id,a.id)<<4);
 }
}
function exchange(a,b,i,j,temp,delta,contacts){
 const pair=a*SIZE+b;
 const difference=temp[j]-temp[i];
 if(difference){
  const q=difference*rates[pair];
  delta[i]+=q;
  delta[j]-=q;
 }
 const mask=contactFlags[pair];
 if(mask){
  contacts[i]|=mask&15;
  contacts[j]|=mask>>4;
 }
}
class World{
 constructor(width=96,height=64,seed=23){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>256||height>256)throw Error('Invalid world dimensions');
  this.width=width;this.height=height;this.seed=seed>>>0;this.tick=0;const n=width*height;
  this.cells=new Uint8Array(n);this.temp=new Float32Array(n).fill(20);this.locked=new Uint8Array(n);this.origin=new Uint8Array(n);this.life=new Uint16Array(n);this.moved=new Uint8Array(n);this.supplied=new Uint8Array(n);this.delta=new Float32Array(n);this.stats={melted:0,boiled:0,condensed:0,cooled:0,ignited:0,extinguished:0};
 }
 inside(x,y){return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<this.width&&y<this.height;}
 get(x,y){return this.inside(x,y)?this.cells[y*this.width+x]:-1;}
 set(x,y,id,temp=MATERIALS[id]?.temp,locked=false){
  if(!this.inside(x,y)||!MATERIALS[id]||!Number.isFinite(temp))return false;
  this.#setCell(y*this.width+x,id,temp,locked);
  return true;
 }
 #setCell(index,id,temp,locked=false){
  this.cells[index]=id;
  this.temp[index]=clamp(temp);
  this.locked[index]=locked?1:0;
  this.origin[index]=id;
  this.life[index]=id===ID.fire?45:id===ID.smoke?100:0;
  this.supplied[index]=0;
 }
 paint(x,y,id,radius=0,options){
  const material=MATERIALS[id];
  if(!material||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius))return 0;
  radius=Math.min(20,Math.max(0,Math.floor(radius)));
  const limit=radius*radius;
  const left=Math.max(0,Math.floor(x)-radius),right=Math.min(this.width-1,Math.floor(x)+radius);
  const top=Math.max(0,Math.floor(y)-radius),bottom=Math.min(this.height-1,Math.floor(y)+radius);
  let placed=0;
  for(let yy=top;yy<=bottom;yy++){
   const dy=(yy-y)**2;
   for(let xx=left;xx<=right;xx++){
    if((xx-x)**2+dy>limit)continue;
    const i=yy*this.width+xx,current=this.cells[i];
    if(this.locked[i]||(options?.preserveSupplied&&this.supplied[i]))continue;
    if(id===ID.air?current===ID.air:current!==ID.air&&!options?.overwrite)continue;
    this.#setCell(i,id,material.temp,options?.locked);
    placed++;
   }
  }
  return placed;
 }
 line(x1,y1,x2,y2,id,radius=0,options){if(![x1,y1,x2,y2,radius].every(Number.isFinite))return 0;x1=Math.round(Math.max(0,Math.min(this.width-1,x1)));x2=Math.round(Math.max(0,Math.min(this.width-1,x2)));y1=Math.round(Math.max(0,Math.min(this.height-1,y1)));y2=Math.round(Math.max(0,Math.min(this.height-1,y2)));const steps=Math.max(Math.abs(x2-x1),Math.abs(y2-y1));let n=0;for(let k=0;k<=steps;k++){const t=steps?k/steps:0;n+=this.paint(Math.round(x1+(x2-x1)*t),Math.round(y1+(y2-y1)*t),id,radius,options);}return n;}
 rect(x1,y1,x2,y2,id,filled=true,options){if(![x1,y1,x2,y2].every(Number.isFinite))return 0;let n=0;for(let y=Math.max(0,Math.min(y1,y2));y<=Math.min(this.height-1,Math.max(y1,y2));y++)for(let x=Math.max(0,Math.min(x1,x2));x<=Math.min(this.width-1,Math.max(x1,x2));x++)if(filled||x===x1||x===x2||y===y1||y===y2)n+=this.paint(x,y,id,0,options);return n;}
 heat(x,y,delta,radius=2){if(![x,y,delta,radius].every(Number.isFinite))return 0;let n=0;radius=Math.min(20,Math.max(0,Math.floor(radius)));for(let yy=y-radius;yy<=y+radius;yy++)for(let xx=x-radius;xx<=x+radius;xx++)if(this.inside(xx,yy)&&(xx-x)**2+(yy-y)**2<=radius*radius){const i=yy*this.width+xx;if(!this.locked[i]){this.temp[i]=clamp(this.temp[i]+delta);n++;}}return n;}
 count(id,rect,origin){
  const {width,height,cells}=this;
  const left=Math.max(0,rect?.x??0), top=Math.max(0,rect?.y??0);
  const right=rect?Math.min(width,rect.x+rect.w):width, bottom=rect?Math.min(height,rect.y+rect.h):height;
  let total=0;
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
   const i=y*width+x;
   if(cells[i]===id&&(origin===undefined||this.origin[i]===origin))total++;
  }
  return total;
 }
 change(i,id,stat,effect){this.cells[i]=id;this.life[i]=id===ID.fire?45:id===ID.smoke?100:0;if(stat){this.stats[stat]++;effect?.(i,id,stat);}}
 step(effect,verticalMotion){
  const {width:w,height:h,cells,temp,delta,origin,life,moved}=this,n=cells.length;
  this.tick++;delta.fill(0);moved.fill(0);
  verticalMotion?.fill(0);
  // Contacts and heat are read from the same pre-reaction grid.
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
   const id=cells[i];
   if(x+1<w)exchange(id,cells[i+1],i,i+1,temp,delta,moved);
   if(y+1<h)exchange(id,cells[i+w],i,i+w,temp,delta,moved);
  }
  for(let i=0;i<n;i++){
   const id=cells[i],contact=moved[i],hot=contact&HOT;
   let t=clamp(temp[i]+delta[i]);
   if(id===ID.air){
    if(t!==20)temp[i]=t+(20-t)*.025;
    continue;
   }
   if(id===ID.lava)t-=.7;
   if(id===ID.steam)t-=.24;
   if(id===ID.fire)t=Math.max(650,t);
   if(hot&&id===ID.ice)t+=12;
   if(hot&&MATERIALS[id].flammable)t+=32;
   if(hot&&id===ID.water&&!(contact&SCALD))t=Math.min(t,96);
   this.temp[i]=clamp(t);
   if(id===ID.ice&&t>=0){
    this.temp[i]=Math.max(5,Math.min(65,t));
    this.change(i,ID.water,'melted',effect);
   }else if(id===ID.water&&(t>=100||(contact&SCALD))){
    this.temp[i]=Math.max(115,t);
    this.change(i,ID.steam,'boiled',effect);
   }else if(id===ID.steam&&t<=75){
    this.change(i,ID.water,'condensed',effect);
   }else if(id===ID.lava&&(t<=650||(contact&QUENCH))){
    this.temp[i]=contact&QUENCH?95:t;
    this.change(i,ID.stone,'cooled',effect);
   }else if(MATERIALS[id].flammable&&t>=MATERIALS[id].ignition){
    this.change(i,ID.fire,'ignited',effect);
    this.temp[i]=800;
   }else if(id===ID.fire){
    if(contact&WET){this.change(i,ID.smoke,'extinguished',effect);this.temp[i]=100;}
    else if(--life[i]===0)this.change(i,ID.smoke);
   }else if(id===ID.smoke&&--life[i]===0){this.change(i,ID.air);this.supplied[i]=0;origin[i]=ID.air;}
  }
  moved.fill(0);
  const dynamicLayers=[cells,temp,origin,life,this.supplied];
  const move=(i,x,y,gas,fromX,fromY)=>{
   if(x<0||x>=w||y<0||y>=h)return false;
   const j=y*w+x;
   // A diagonal move cannot cut through a sealed corner.
   if(x!==fromX&&y!==fromY&&MATERIALS[cells[y*w+fromX]].state==='solid'&&MATERIALS[cells[i-fromX+x]].state==='solid')return false;
   if(moved[j]||this.locked[j])return false;
   const a=MATERIALS[cells[i]],b=MATERIALS[cells[j]];
   if(b.id!==ID.air&&!(gas?b.state==='gas'&&a.density<b.density:(b.state==='liquid'||b.state==='gas')&&a.density>b.density))return false;
   for(const layer of dynamicLayers){const value=layer[i];layer[i]=layer[j];layer[j]=value;}
   moved[i]=moved[j]=1;
   if((verticalMotion||effect)&&b.id===ID.air){
    const dy=y-fromY;
    if(verticalMotion)verticalMotion[j]=dy;
    if(effect&&dy>0){
     const below=cells[j+w];
     if(below===undefined||MATERIALS[below].state==='solid'||
      (a.state==='liquid'&&below===a.id&&cells[i-w]!==a.id))effect(j,a.id,'impact');
    }
   }
   return true;
  };
  for(let y=h-1;y>=0;y--)for(let k=0;k<w;k++){
   const x=this.tick%2?k:w-1-k,i=y*w+x,id=this.cells[i],m=MATERIALS[id];if(moved[i]||this.locked[i]||id===ID.air||m.state==='solid'||(id===ID.fire&&origin[i]===ID.wood))continue;
   const gas=m.state==='gas',dy=gas?-1:1,dir=((this.tick+x+y+this.seed)&1)?1:-1;
   if(id===ID.lava&&this.tick%3!==0)continue;
   if(move(i,x,y+dy,gas,x,y)||move(i,x+dir,y+dy,gas,x,y)||move(i,x-dir,y+dy,gas,x,y))continue;
   if(m.state==='liquid'||gas){if(move(i,x+dir,y,gas,x,y))continue;move(i,x-dir,y,gas,x,y);}
  }
  return this;
 }
 export(){return {version:2,width:this.width,height:this.height,seed:this.seed,tick:this.tick,cells:Array.from(this.cells),temp:Array.from(this.temp),locked:Array.from(this.locked),origin:Array.from(this.origin),life:Array.from(this.life),stats:{...this.stats}};}
 clone(){return World.from(this.export());}
 static from(data){
  if(!data||data.version!==2)throw Error('Unsupported laboratory save');const world=new World(data.width,data.height,data.seed),n=world.cells.length;
  for(const [key,max] of [['cells',11],['temp',1500],['locked',1],['origin',11],['life',65535]]){const values=data[key];if(!Array.isArray(values)||values.length!==n||values.some(v=>!Number.isFinite(v)||v<(key==='temp'?-100:0)||v>max||(key!=='temp'&&!Number.isInteger(v))))throw Error('Invalid save '+key);world[key].set(values);}
  for(let i=0;i<n;i++)if((world.cells[i]===ID.fire||world.cells[i]===ID.smoke)&&world.life[i]===0)throw Error('Invalid reactive lifetime');
  if(!Number.isSafeInteger(data.tick)||data.tick<0)throw Error('Invalid save tick');world.tick=data.tick;for(const key of Object.keys(world.stats)){if(!Number.isSafeInteger(data.stats?.[key])||data.stats[key]<0)throw Error('Invalid save statistics');world.stats[key]=data.stats[key];}return world;
 }
}
return {World,MATERIALS,ID};
});
