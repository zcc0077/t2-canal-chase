import { BRIDGE_DEPTH, LOW_OVERPASS_Z, bridgeOnRoute, firstBridgeFrom } from '../../src/canal.mjs';
import { createPursuit, restartCheckpoint, stepPursuit } from '../../src/pursuit.mjs';

export const CAB_FRONT = 2.39;
export const BUMPER = 3.64;

export function createChase() {
  return {
    run:createPursuit({cinematic:true}),
    roofAt:null,
    roofSource:null,
    crash:null,
    tandem:[],
  };
}

export function retryChase(chase) {
  restartCheckpoint(chase.run);
  chase.roofAt=chase.run.distance>LOW_OVERPASS_Z ? chase.run.time-5 : null;
  chase.roofSource=null;
  chase.crash=null;
  chase.tandem=[];
}

export function stepChase(chase,input,dt) {
  const state=chase.run;
  const truckBefore=state.distance-state.truckGap;
  const phaseBefore=state.phase;
  stepPursuit(state,input,dt);
  const truckS=state.distance-state.truckGap;
  if (chase.roofAt===null && truckBefore+CAB_FRONT<LOW_OVERPASS_Z && truckS+CAB_FRONT>=LOW_OVERPASS_Z) {
    chase.roofAt=state.time;
    chase.roofSource={x:state.truckX,s:LOW_OVERPASS_Z};
    state.events.push('roofStrike');
  }
  if (state.looseBike && state.events.some(e=>e==='bikeCrush'||e==='tandem')) {
    chase.tandem.push({age:state.time,x:state.looseBike.hitX,s:state.looseBike.z});
  }
  if (phaseBefore!=='blast' && state.phase==='blast') {
    const nearby=firstBridgeFrom(truckS+BUMPER+1.5);
    const reachable=bridgeOnRoute(nearby) && nearby-truckS>=5.1 && nearby-truckS<=12;
    const bridge=reachable ? nearby : truckS+Math.max(5.15,Math.min(10.8,state.truckGap-BRIDGE_DEPTH-1.45));
    // The crash camera, masonry and sound all reference the same bumper contact.
    state.crashBridgeZ=reachable ? null : bridge;
    chase.crash={s:truckS,x:state.truckX,yaw:state.truckYaw,impactS:bridge-BUMPER+.12,bridge};
  }
  return chase;
}
