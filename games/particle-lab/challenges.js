(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./materials.js'):root.ParticleLabMaterials);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.ParticleLabChallenges=api;
})(globalThis,function(materials){
'use strict';
const {World,ID}=materials;
const W=96,H=64;
const {air,sand,water,stone,metal,wood,fire,lava,ice,steam}=ID;
const zone=(x,y,w,h,material,label)=>({x,y,w,h,material,label});
const collector=(x,y,r,b,material,label)=>zone(x+1,y,r-x-1,b-y,material,label);
const draw=(material,x,y,radius=4)=>({tool:'brush',material,x,y,radius});
const line=(material,x,y,x2,y2,radius=0)=>({tool:'line',material,x,y,x2,y2,radius});
const thermal=(tool,x,y,radius)=>({tool,x,y,radius});
const wait=n=>({wait:n});
const wall=(w,x,y,r,b)=>w.line(x,y,r,b,metal,0,{locked:true});
function fill(w,x,y,r,b,id,temp){
 for(let yy=y;yy<=b;yy++)for(let xx=x;xx<=r;xx++)if(w.get(xx,yy)===air)w.set(xx,yy,id,temp);
}
function cup(w,x,y,r,b){
 wall(w,x,y,x,b);wall(w,r,y,r,b);wall(w,x,b,r,b);
}
function shaft(w,x,y,r,b){
 cup(w,x,y,r,b);wall(w,x,y,r,y);
}
function base(){
 const w=new World(W,H,23);
 wall(w,0,0,W-1,0);wall(w,0,H-1,W-1,H-1);
 wall(w,0,0,0,H-1);wall(w,W-1,0,W-1,H-1);
 return w;
}
const collect=(s,i,need,origin)=>s.count(s.level.zones[i].material,i,origin)/need;
const LEVELS=[
 {
  name:'Sand Mountain',materials:[sand],
  objective:'Draw a pile of sand above the marked tray and let it settle inside.',
  hint:'Use a medium Sand brush above the tray. Gravity does the rest.',
  zones:[collector(29,43,66,60,sand,'Sand tray')],
  setup(w){cup(w,29,43,66,60);},
  score:s=>collect(s,0,26),
  solution:[draw(sand,48,35),wait(75)]
 },
 {
  name:'Fill the Pool',materials:[water],
  objective:'Pour water into the marked pool.',
  hint:'Draw a patch of Water just above the open pool. A bigger brush fills it faster.',
  zones:[collector(25,40,70,60,water,'Pool')],
  setup(w){cup(w,25,40,70,60);},
  score:s=>collect(s,0,35),
  solution:[draw(water,48,32,5),wait(90)]
 },
 {
  name:'Build a Dam',materials:[stone],
  objective:'Close the open side with stone so the water stays in the marked reservoir.',
  hint:'Draw a vertical Stone line across the orange opening. Touch the floor with the bottom of your line.',
  zones:[zone(25,37,39,20,water,'Reservoir'),zone(60,37,6,21,stone,'Dam')],
  setup(w){wall(w,24,36,24,57);wall(w,24,57,66,57);fill(w,35,27,48,32,water);},
  score(s){
   return s.holdFor(collect(s,0,65)>=1&&collect(s,1,15)>=1,35);
  },
  solution:[line(stone,62,35,62,57,1),wait(100)]
 },
 {
  name:'Melt the Ice',materials:[fire],
  objective:'Melt the ice with fire and collect the meltwater in the bowl below.',
  hint:'Paint Fire directly underneath the ice. Flames rise and heat the block.',
  zones:[collector(30,46,65,60,water,'Meltwater')],
  setup(w){cup(w,30,46,65,60);fill(w,42,29,53,32,ice);},
  score:s=>collect(s,0,15,ice),
  solution:[line(fire,40,33,55,33,1),wait(100)]
 },
 {
  name:'Firefighter',materials:[water],
  objective:'Put out the flames with water while at least half of the wooden structure survives.',
  hint:'Draw Water right above the flames while paused, then press Play. Keep pouring if you see fire spread.',
  zones:[zone(30,37,36,21,wood,'Save the wood')],
  setup(w){wall(w,25,58,72,58);fill(w,36,50,59,57,wood);fill(w,42,49,53,49,fire);},
  score(s){
   const extinguished=s.world.stats.extinguished;
   const steady=s.holdFor(extinguished>=6&&s.world.count(fire)===0,12);
   return Math.min(collect(s,0,96),.85*Math.min(1,extinguished/6)+.15*steady);
  },
  solution:[line(water,39,46,56,46,2),wait(95)]
 },
 {
  name:'Lava Cooler',materials:[water],
  objective:'Pour water onto the lava to produce steam and turn the flow into stone.',
  hint:'Place Water just above the lava so the two liquids touch.',
  zones:[collector(32,40,63,59,stone,'Cooled lava')],
  setup(w){cup(w,32,40,63,59);fill(w,42,52,53,56,lava);},
  score(s){
   const cooled=Math.min(collect(s,0,10,lava),s.world.stats.boiled/10);
   return Math.min(cooled,.85+.15*s.holdFor(cooled>=1,14));
  },
  solution:[line(water,39,48,56,48,2),wait(80)]
 },
 {
  name:'River Builder',materials:[stone],
  objective:'Build a stone channel across the gap in the riverbed. Guide the falling water to the pool.',
  hint:'Use a diagonal Stone line from the left of the spring to the near rim of the pool. The lowest end should reach inside the pool.',
  zones:[collector(57,43,88,60,water,'River pool'),zone(21,27,47,20,stone,'Channel route')],
  setup(w){cup(w,57,43,88,60);fill(w,29,12,36,17,water);},
  score:s=>Math.min(collect(s,0,19),collect(s,1,25)),
  solution:[line(stone,22,28,66,41,1),wait(130)]
 },
 {
  name:'Protect the Forest',materials:[stone],
  objective:'Build a stone firebreak between the flames and the grove. Keep most of the grove alive until the flames die down.',
  hint:'Draw a vertical Stone line through the marked gap, from the canopy down to the ground.',
  zones:[zone(48,40,30,18,wood,'Protected grove'),zone(43,40,5,17,stone,'Firebreak')],
  setup(w){
   wall(w,21,57,79,57);wall(w,21,39,79,39);
   fill(w,25,40,40,55,wood);
   fill(w,41,40,41,55,fire);
   fill(w,47,40,72,55,wood,215);
  },
  score(s){
   const foughtFire=s.world.stats.ignited>=3;
   const quiet=s.holdFor(foughtFire&&s.world.count(fire)===0,18);
   const fireProgress=.4+.45*Math.min(1,s.world.stats.ignited/48)+.15*quiet;
   return Math.min(collect(s,0,350),collect(s,1,15),fireProgress);
  },
  solution:[line(stone,45,40,45,57,1),wait(205)]
 },
 {
  name:'Sand and Water',materials:[sand,water],
  objective:'Send sand into the left tray and water into the right tray.',
  hint:'Draw Sand above the gold tray, then switch to Water and draw above the blue tray.',
  zones:[collector(13,43,43,60,sand,'Sand'),collector(52,43,82,60,water,'Water')],
  setup(w){cup(w,13,43,43,60);cup(w,52,43,82,60);},
  score:s=>Math.min(collect(s,0,25),collect(s,1,25)),
  solution:[draw(sand,28,34),draw(water,67,34),wait(90)]
 },
 {
  name:'Steam Journey',materials:[],extraTools:['heat'],
  objective:'Heat the water at the base of the shaft. Collect the rising steam in the chamber above.',
  hint:'Open More tools and use Heat on the water with a large brush. The shaft guides the steam up.',
  zones:[zone(37,10,22,17,steam,'Steam chamber')],
  setup(w){shaft(w,36,9,59,59);fill(w,42,55,53,58,water);},
  score:s=>collect(s,0,15,water),
  solution:[thermal('heat',48,56,8),wait(90)]
 },
 {
  name:'Frozen Reservoir',materials:[fire],
  objective:'Melt the ice reservoir. Let water travel down the spillway into the lower tank.',
  hint:'Draw Fire just under the ice. Keep the spillway clear for the meltwater.',
  zones:[collector(52,46,84,61,water,'Lower tank')],
  setup(w){
   cup(w,52,46,84,61);
   wall(w,22,31,59,44);
   wall(w,22,32,59,45);
   wall(w,22,23,22,32);
   fill(w,28,26,41,30,ice);
  },
  score:s=>collect(s,0,8,ice),
  solution:[line(fire,26,27,42,30,2),wait(170)]
 },
 {
  name:'Master of Matter',materials:[stone,fire],
  objective:'Build the mixing basin wall, then melt the ice above it. Use meltwater to turn the lava into stone.',
  hint:'Close the marked gap on the right with Stone. Draw Fire just under the ice so meltwater drips onto the lava.',
  zones:[zone(27,42,40,18,stone,'Mixing basin'),zone(63,42,5,18,stone,'Basin wall')],
  setup(w){
   wall(w,26,41,26,60);wall(w,26,60,68,60);
   fill(w,37,53,46,57,lava);
   fill(w,36,26,49,30,ice);
  },
  score:s=>Math.min(collect(s,0,9,lava),collect(s,1,15),s.world.stats.boiled/9),
  solution:[line(stone,65,42,65,60,1),line(fire,35,31,51,31,1),wait(130)]
 }
];

for(const [i,level] of LEVELS.entries()){
 level.tier=['Beginner','Intermediate','Advanced'][Math.floor(i/4)];
 level.tools=[...(level.materials.length?['brush','line','rect']:[]),'erase',...(level.extraTools??[])];
}

class Session {
 constructor(index=0){
  this.index=Math.max(0,Math.min(LEVELS.length-1,index|0));
  this.level=LEVELS[this.index];
  this.retry();
 }
 retry(){
  this.world=base();
  this.level.setup(this.world);
  this.world.supplied.set(this.world.cells);
  this.status='playing';
  this.percent=0;
  this.progress='0% complete';
  this.hold=0;
  this.edits=0;
 }
 count(id,index,origin){return this.world.count(id,this.level.zones[index],origin);}
 holdFor(condition,ticks){
  this.hold=condition?this.hold+1:0;
  return this.hold/ticks;
 }
 apply({tool,x,y,x2=x,y2=y,material,radius=0}={}){
  if(this.status!=='playing'||!this.level.tools.includes(tool)||!this.world.inside(x,y)||!this.world.inside(x2,y2))return false;
  const w=this.world;
  let placed;
  if(tool==='erase'){
   // Supplied materials are part of the puzzle. Erase only player-placed cells.
   placed=w.line(x,y,x2,y2,air,radius,{preserveSupplied:true});
  }else if(tool==='heat'){
   placed=w.heat(x,y,160,radius);
  }else {
   if(!this.level.materials.includes(material))return false;
   if(tool==='rect')placed=w.rect(x,y,x2,y2,material);
   else if(tool==='line')placed=w.line(x,y,x2,y2,material,radius);
   else placed=w.paint(x,y,material,radius);
  }
  this.edits+=placed;
  return placed>0;
 }
 step(n=1,effect,verticalMotion){
  for(let i=0;i<Math.min(2000,Math.max(0,n|0))&&this.status==='playing';i++){
   this.world.step(effect,verticalMotion);
   const score=this.level.score(this);
   this.percent=Math.max(0,Math.min(100,Math.floor(score*100)));
   this.progress=this.percent+'% complete';
   if(this.edits&&score>=1)this.status='won';
  }
  return this.status;
 }
}

function templates(key='empty'){
 const w=new World(W,H,23);
 if(key==='basin'){
  cup(w,15,32,80,59);
  wall(w,28,47,45,47);wall(w,59,40,68,47);
  fill(w,20,52,42,58,water);
 }else if(key==='volcano'){
  wall(w,18,60,41,23);wall(w,55,23,78,60);
  wall(w,40,43,56,43);
  fill(w,42,33,53,42,lava);
 }else if(key==='frozen'){
  wall(w,5,58,90,58);
  fill(w,20,52,75,57,ice);fill(w,29,48,66,51,water);
 }else if(key==='combustion'){
  wall(w,10,58,85,58);
  for(const x of [20,36,52,68]){
   fill(w,x,42,x+3,57,wood);fill(w,x-4,38,x+7,45,wood);
  }
  fill(w,18,54,19,57,fire);
 }else if(key==='mountain'){
  for(let y=25;y<62;y++){
   const half=y-25;
   fill(w,48-half,y,48+half,y,sand);
  }
 }
 w.locked.fill(0);
 return w;
}
return {LEVELS,Session,templates};
});
