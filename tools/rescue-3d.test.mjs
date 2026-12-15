import assert from 'node:assert/strict';
import test from 'node:test';
import { AXLES, alignment, createRun, stepRun } from '../prototype-3d/src/action.mjs';

const step=1/120;
function advance(state, count, control) {
  const events=[];
  for(let frame=0;frame<count;frame++) {
    stepRun(state,control(state,frame),step);
    events.push(...state.events.map(type=>({type,time:state.time,axles:state.truck.axles})));
  }
  return events;
}
function match(state) {
  const close=alignment(state);
  return {throttle:true,steer:close.separation>1.1 ? -1 : 0,grab:close.ready};
}

test('a grab needs the rider to be alongside, and steering starts on the first tick',()=>{
  const state=createRun();
  const firstX=state.harley.x;
  const events=advance(state,5,(_state,tick)=>({steer:-1,grab:tick===0}));
  assert.equal(events[0].type,'miss');
  assert.equal(state.phase,'approach');
  assert(state.harley.x<firstX-.03);
  advance(state,69,()=>({steer:-1,throttle:true}));
  assert.equal(state.phase,'approach');
  const close=alignment(state);
  assert(close.separation>=.83-1e-10);
  assert(close.ready);
  advance(state,1,()=>({grab:true}));
  assert.equal(state.phase,'transfer');
});

test('the empty dirt bike settles and slides before front and tandem tire contact',()=>{
  const state=createRun();
  const events=advance(state,960,run=>run.phase==='approach' ? match(run) : {throttle:true,steer:.28});
  assert.equal(state.phase,'done');
  assert.deepEqual(events.map(({type})=>type),[
    'transfer','skid','bikeDrop','bikeCrush','tandem','tandem','escape','done',
  ]);
  assert(events[3].time-events[2].time>.27);
  assert(events[4].time>events[3].time);
  assert(events[5].time>events[4].time);
  assert.equal(state.truck.axles,AXLES.length);
  assert(state.harley.x>1);
  assert.equal(createRun().skid,null);
});
