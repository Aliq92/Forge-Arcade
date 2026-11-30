const test=require('node:test');
const assert=require('node:assert/strict');
const {ID}=require('../materials.js');
const {LEVELS,Session,templates}=require('../challenges.js');

test('every recipe solves through public edits, reports progress and can be retried',()=>{
 assert.equal(LEVELS.length,12);
 for(let i=0;i<LEVELS.length;i++){
  const session=new Session(i), {level}=session;
  const initial=session.world.export();
  for(const action of level.solution){
   if(action.wait)session.step(action.wait);
   else assert.equal(session.apply(action),true,level.name);
  }
  assert.equal(session.status,'won',level.name);
  assert.equal(session.percent,100);
  session.retry();
  assert.equal(session.status,'playing');
  assert.equal(session.edits,0);
  assert.deepEqual(session.world.export(),initial);
 }
});

test('idle play never awards completion and there is no time limit',()=>{
 for(let i=0;i<LEVELS.length;i++){
  const session=new Session(i);
  session.step(1601);
  assert.equal(session.status,'playing',session.level.name);
  assert.equal(session.world.tick,1601);
 }
});

test('fixture, disabled material, and invalid-coordinate edits are rejected',()=>{
 const session=new Session(0);
 for(const action of [
  {tool:'brush',material:ID.steam,x:42,y:35},
  {tool:'brush',material:ID.sand,x:29,y:48},
  {tool:'erase',x:29,y:48},
  {tool:'brush',material:ID.sand,x:NaN,y:35}
 ])assert.equal(session.apply(action),false);
 assert.equal(session.edits,0);
 const fire=new Session(4);
 assert.equal(fire.apply({tool:'erase',x:42,y:49,radius:8}),false);
 assert.equal(fire.world.count(ID.fire),12);
});

test('unprotected forest burns and irrelevant dam edits do not stop flow',()=>{
 const forest=new Session(7),dam=new Session(2);
 forest.step(300);
 dam.apply({tool:'brush',material:ID.stone,x:4,y:5,radius:4});
 dam.step(300);
 assert.ok(forest.count(ID.wood,0)<350);
 assert.ok(dam.count(ID.water,0)<65);
 assert.equal(dam.status,'playing');
});

test('sandbox environments are independent and editable',()=>{
 for(const key of ['empty','basin','volcano','frozen','combustion','mountain']){
  const a=templates(key),b=templates(key);
  assert.notEqual(a.cells,b.cells);
  assert.deepEqual(a.cells,b.cells);
  assert.equal(a.locked.some(Boolean),false);
  assert.equal(a.cells.some(Boolean),key!=='empty');
 }
});
