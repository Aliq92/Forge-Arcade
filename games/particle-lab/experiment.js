(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./materials.js'):root.ParticleLabMaterials);if(typeof module==='object'&&module.exports)module.exports=api;else root.ParticleLabExperiment=api;})(globalThis,function(M){
'use strict';
const KEY='forge.particle-lab.sandbox.v2',PROGRESS_KEY='forge.elementerra.challenges.v3',LEGACY_PROGRESS_KEY='forge.particle-lab.challenges.v2';
function encode(world){const text=JSON.stringify({version:2,kind:'material-sandbox',world:world.export()});if(text.length>1500000)throw Error('Experiment exceeds the save limit.');return text;}
function decode(text){try{if(typeof text!=='string'||text.length>1500000)throw Error();const d=JSON.parse(text);if(d.version!==2||d.kind!=='material-sandbox')throw Error();const world=M.World.from(d.world);if(world.width!==96||world.height!==64||world.locked.some(Boolean))throw Error();return world;}catch{throw Error('This file is not a compatible material sandbox (version 2). Your lab is unchanged. Legacy experiments stay in their original storage slot.');}}
function save(storage,world){const text=encode(world);try{storage.setItem(KEY,text);}catch{throw Error('Browser storage is unavailable or full. Your experiment is still open; export a file to keep it.');}}
function load(storage){let text;try{text=storage.getItem(KEY);}catch{throw Error('Browser storage is unavailable. Your lab is unchanged.');}if(!text)throw Error('No version 2 sandbox saved yet. Legacy saves have been left untouched.');return decode(text);}
const LEGACY_NAMES=['Sandfall','Waterworks','The Dam','Icebreaker','Steam Lift','Oil and Water','Firebreak','Lava Crossing','Cooling Chamber','Pressure Path','Chain Reaction','The Grand Laboratory'];
function validIds(ids){
 return Array.isArray(ids)?[...new Set(ids.filter(id=>Number.isInteger(id)&&id>=0&&id<LEGACY_NAMES.length))].sort((a,b)=>a-b):[];
}
function readProgress(storage){
 let old;
 try{old=JSON.parse(storage.getItem(LEGACY_PROGRESS_KEY));}catch{/* Preserve unreadable legacy data in its original slot. */}
 const current=JSON.parse(storage.getItem(PROGRESS_KEY));
 if(current&&(current.version!==3||!Array.isArray(current.completed)))throw Error('Invalid progress');
 const prior=old?.version===2?validIds(old.completed):[];
 const archived=validIds([...prior,...validIds(current?.legacy)]);
 return {completed:validIds(current?.completed),legacy:archived.map(id=>LEGACY_NAMES[id]),archived,error:null};
}
function progress(storage){
 try{return readProgress(storage);}
 catch{return {completed:[],legacy:[],error:'Saved challenge progress could not be read. Your original data is still stored.'};}
}
function saveProgress(storage,completed){
 try{
  const current=readProgress(storage);
  storage.setItem(PROGRESS_KEY,JSON.stringify({version:3,completed:validIds([...current.completed,...completed]),legacy:current.archived}));
  return true;
 }catch{return false;}
}
return {KEY,PROGRESS_KEY,LEGACY_PROGRESS_KEY,encode,decode,save,load,progress,saveProgress};
});
