const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../experiment.js'),{World,ID}=require('../materials.js'),{templates}=require('../challenges.js');
const store=()=>{const data=new Map([['forge.particle-lab.experiment.v1','legacy-sentinel']]);return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),data};};
test('version2 sandbox roundtrip is independent of progress and preserves legacy saves',()=>{const s=store(),w=templates('basin');E.save(s,w);E.saveProgress(s,[0,1]);assert.deepEqual(E.load(s).export(),w.export());assert.deepEqual(E.progress(s).completed,[0,1]);assert.equal(s.getItem('forge.particle-lab.experiment.v1'),'legacy-sentinel');assert.notEqual(E.KEY,E.PROGRESS_KEY);});
test('invalid import and unavailable storage never mutate the live world',()=>{const w=new World(),before=w.export();w.set(30,20,ID.ice);const current=w.export();for(const value of ['{oops',JSON.stringify({version:1}),JSON.stringify({version:2,kind:'material-sandbox',world:{...current,temp:[NaN]}})])assert.throws(()=>E.decode(value));assert.deepEqual(w.export(),current);const blocked={getItem(){throw Error();},setItem(){throw Error();}};assert.throws(()=>E.save(blocked,w),/storage/);assert.throws(()=>E.load(blocked),/storage/);assert.equal(E.saveProgress(blocked,[0]),false);assert.deepEqual(E.progress(blocked).completed,[]);assert.notDeepEqual(current,before);});
test('challenge fixtures cannot be imported as editable sandbox data',()=>{const w=new World();w.set(1,1,ID.stone,20,true);assert.throws(()=>E.decode(E.encode(w)));});

test('v2 challenge wins are archived by name and do not complete rewritten objectives',()=>{
 const storage=store();
 const old=JSON.stringify({version:2,completed:[0,2,11]});
 storage.setItem(E.LEGACY_PROGRESS_KEY,old);
 assert.deepEqual(E.progress(storage).completed,[]);
 assert.deepEqual(E.progress(storage).legacy,['Sandfall','The Dam','The Grand Laboratory']);
 assert.equal(E.saveProgress(storage,[1]),true);
 assert.equal(storage.getItem(E.LEGACY_PROGRESS_KEY),old);
 assert.deepEqual(E.progress(storage).completed,[1]);
 assert.deepEqual(JSON.parse(storage.getItem(E.PROGRESS_KEY)).legacy,[0,2,11]);
});
