import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { BANK_HEIGHT, JUNCTION_Z, LOW_OVERPASS_Z, firstBridgeFrom, hasCenterPillar } from '../src/canal.mjs';
import { BUMPER, createChase, stepChase } from '../prototype-3d/src/full-state.mjs';
import { entryPose, ENTRY_END, ENTRY_IMPACT, ENTRY_LAND } from '../prototype-3d/src/entry-scene.mjs';
import { createShotgun, updateShotgun } from '../prototype-3d/src/chase-shotgun.mjs';
import { frameJohnChase } from '../prototype-3d/src/full-view.mjs';

const step=1/120;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

test('John chase keeps the truck, rider and next oil barrel in view on desktop and portrait',()=>{
  for (const aspect of [1422/1014, 390/844]) {
    for (const [gap,johnX,truckX,barrelX] of [[17,0,0,.4],[14.7,1.9,-1.25,2.1],[11,-4,-2.6,-3]]) {
      const eye=new Vector3(), aim=new Vector3();
      const fov=frameJohnChase(eye,aim,{x:johnX,s:0},truckX,-gap,aspect);
      const camera=new PerspectiveCamera(fov,aspect,.12,410);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      const points=[new Vector3(johnX,1.4,0),new Vector3(johnX,0,0),new Vector3(barrelX,.35,-46)];
      for(const x of [-1.4,1.56]) for(const y of [0,3.56]) for(const z of [-3.68,3.4]) {
        points.push(new Vector3(truckX+x,y,gap+z));
      }
      for(const point of points) {
        const projected=point.project(camera);
        assert(Math.abs(projected.x)<.97 && Math.abs(projected.y)<.95 && projected.z<1);
      }
    }
  }
});

test('the opening truck stays on the canal axis and lands nose first',()=>{
  const start=entryPose(ENTRY_IMPACT-.02);
  const air=entryPose((ENTRY_IMPACT+ENTRY_LAND)/2);
  const land=entryPose(ENTRY_LAND);
  const end=entryPose(ENTRY_END);
  assert.deepEqual([start.x,air.x,land.x,end.x],[0,0,0,0]);
  assert(start.z>air.z && air.z>land.z && land.z>end.z);
  assert(air.y>0 && air.y<BANK_HEIGHT);
  assert(land.pitch<0);
  assert.deepEqual([end.y,end.z],[0,17]);
});

test('the front axle rebounds once and settles by the tandem touchdown',()=>{
  const height=(t,axle)=>{
    const pose=entryPose(t);
    return pose.y+.49*(Math.cos(pose.pitch)-1)-axle*Math.sin(pose.pitch);
  };
  assert(Math.abs(height(ENTRY_LAND,-2.75))<.001);
  assert(Math.abs(height(2.95,-2.75))<.001);
  assert(height(3.096,-2.75)>.20);
  assert(height(3.096,2.20)>.40);
  for (const axle of [-2.75,-1,2.20]) assert(Math.abs(height(3.23,axle))<.001);
});

test('the T-800 carries and raises the shotgun with the left hand during the pursuit',()=>{
  const harley=new Group();
  const leftHand=new Group();
  harley.add(leftHand);
  const gun=createShotgun(leftHand);
  const state={time:1,shots:[],grabAt:null};
  const carry=updateShotgun(gun,harley,state,'ledge');
  assert(gun.visible && gun.parent===leftHand && carry.aim.side===-1);
  const shot={origin:'ledge',targetX:-8,targetZ:15,age:.05};
  state.shots.push(shot);
  const fired=updateShotgun(gun,harley,state,'ledge');
  assert.equal(fired.latest,shot);
  assert.equal(fired.aim.side,-1);
  assert(gun.getObjectByName('ChaseShotgunTip'));
  assert.equal(updateShotgun(gun,harley,state,'flight').aim,null);
  assert.equal(gun.parent,harley);
});

test('full 3D mode plays through gate, airborne landing, manual pickup and three-axle crush into bridge impact',()=>{
  const chase=createChase(), state=chase.run;
  const phases=[], events=[];
  let grabHold=0;
  for(let i=0;i<75/step&&state.phase!=='won'&&state.phase!=='lost';i++){
    const barrel=state.barrels.find(({z,taken})=>!taken&&z>state.distance);
    let steer=0;
    if(state.phase==='john') steer=clamp(((barrel?.x??state.playerX)-state.playerX)*1.2,-1,1);
    if(state.phase==='escape'){
      const bridge=firstBridgeFrom(state.distance-7);
      const target=hasCenterPillar(bridge)&&bridge-state.distance<19 ? Math.sign(state.playerX||1)*Math.max(1.86,Math.abs(state.truckX)) : state.truckX;
      steer=clamp((target-state.playerX)*1.54,-1,1);
    }
    let fire=state.phase==='escape'||state.phase==='ledge';
    if(state.phase==='rescue'&&state.phaseTime<1.6) {
      assert.equal(state.grabAt,null);
      assert.equal(state.rescued,false);
      grabHold++;
    } else if(state.phase==='rescue') fire=true;
    const boostPressed=state.phase==='pass'&&state.window?.side===1&&state.window.open;
    stepChase(chase,{steer,fire,boostPressed},step);
    if(!phases.includes(state.phase))phases.push(state.phase);
    events.push(...state.events);
  }
  assert.equal(state.phase,'won',state.failReason);
  assert.deepEqual(phases,['intro','john','handoff','ledge','flight','pass','rescue','escape','blast','won']);
  assert(grabHold>170 && state.pickups>=4);
  for(const name of ['truckBreach','truckLand','gate','jump','land','roofStrike','grab','bikeDrop','bikeCrush','explosion']){
    assert.equal(events.filter(event=>event===name).length,1,name);
  }
  assert.equal(events.filter(event=>event==='tandem').length,2);
  assert.equal(chase.roofSource.s,LOW_OVERPASS_Z);
  assert(chase.crash.s>JUNCTION_Z);
  assert(Math.abs(chase.crash.impactS+BUMPER-chase.crash.bridge)<.15);
  assert(events.indexOf('grab')>events.indexOf('roofStrike'));
  assert(events.indexOf('bikeCrush')<events.indexOf('explosion'));
});
