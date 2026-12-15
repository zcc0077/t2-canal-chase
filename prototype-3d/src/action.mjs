export const AXLES = [2.75, -1, -2.20];
export const WHEEL_TRACK = 1.03;
export const LIFT_START = .31;
export const LIFT_END = 1.04;
export const TRANSFER_TIME = 1.34;

const JOHN_X = -.82;
const ROAD_PACE = 21.4;
const SKID_FALL = .72;
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
export const smooth = value => {
  const t = clamp(value, 0, 1);
  return t*t*(3-2*t);
};
export const mix = (a,b,t) => a+(b-a)*t;
const damp = (value, target, rate, dt) => mix(value, target, 1-Math.exp(-rate*dt));
const bike = (x,s,speed) => ({x,s,speed,sideSpeed:0,lean:0,yaw:0,steer:0});

export function createRun() {
  return {
    phase:'approach', phaseTime:0, time:0, events:[], catchBuffer:0,
    harley:bike(.83,0,21.7), xr:bike(JOHN_X,2.05,ROAD_PACE),
    truck:{x:.055,s:-6.9,speed:ROAD_PACE,axles:0},
    transfer:null, skid:null,
  };
}

export function alignment(state) {
  const gap = state.xr.s - state.harley.s;
  const separation = state.harley.x-state.xr.x;
  return {
    gap,separation,
    ready: gap>=-.59 && gap<=.72 && separation>=.77 && separation<=1.41,
  };
}

function phase(state,name) {
  state.phase=name;
  state.phaseTime=0;
  state.events.push(name);
}

function steerHarley(ride, input, targetSpeed, dt, low, high) {
  ride.speed=damp(ride.speed,targetSpeed,4.2,dt);
  ride.sideSpeed=damp(ride.sideSpeed,(input.steer || 0)*3.45,input.steer ? 15 : 24,dt);
  ride.x=clamp(ride.x+ride.sideSpeed*dt,low,high);
  ride.s+=ride.speed*dt;
  ride.lean=damp(ride.lean,-ride.sideSpeed*.083,15,dt);
  ride.yaw=damp(ride.yaw,-Math.atan2(ride.sideSpeed,ride.speed),13,dt);
  ride.steer=damp(ride.steer,-(input.steer || 0)*.095,21,dt);
}

function followTruck(state, lead, dt) {
  const truck=state.truck;
  truck.speed=damp(truck.speed,clamp(ROAD_PACE+(lead-truck.s-9.25)*1.8,17.4,24.5),2.9,dt);
  truck.s+=truck.speed*dt;
}

function approach(state,input,dt) {
  const xr=state.xr, harley=state.harley;
  xr.s+=xr.speed*dt;
  const ahead=harley.s-xr.s;
  const pace = input.brake ? 17.9 : input.throttle ? 25.3 : 22.33;
  steerHarley(harley,input,pace-3.8*smooth((ahead-.38)/1.1),dt,xr.x+.83,4.45);
  followTruck(state,xr.s,dt);
  const {ready}=alignment(state);
  if (ready && state.catchBuffer>0) {
    state.transfer={gap:xr.s-harley.s, lateral:harley.x-xr.x};
    state.catchBuffer=0;
    phase(state,'transfer');
  } else if (state.phaseTime>=17) {
    phase(state,'missed');
  }
}

function transfer(state,input,dt) {
  const {xr,harley}=state;
  xr.s+=xr.speed*dt;
  const t=smooth(state.phaseTime/.59);
  const targetX=xr.x+mix(state.transfer.lateral,1.02,t)+clamp(input.steer || 0,-1,1)*.13;
  harley.x=damp(harley.x,targetX,11.5,dt);
  harley.s=xr.s-mix(state.transfer.gap,-.16,t);
  harley.lean=damp(harley.lean,-(input.steer || 0)*.059,11,dt);
  harley.yaw=damp(harley.yaw,0,10,dt);
  harley.steer=damp(harley.steer,0,14,dt);
  harley.sideSpeed=0;
  harley.speed=xr.speed;
  followTruck(state,xr.s,dt);
  if (state.phaseTime>=TRANSFER_TIME) {
    state.skid={x:xr.x,s:xr.s,track:state.truck.x-WHEEL_TRACK,when:null,drop:false,hits:[]};
    phase(state,'skid');
  }
}

function skid(state,input,dt) {
  const {xr,harley,truck}=state;
  const wreck=state.skid;
  steerHarley(harley,input,input.brake ? 19.8 : input.throttle ? 28 : 23.5,dt,-.12,4.5);
  truck.speed=damp(truck.speed,22.8,4,dt);
  truck.s+=truck.speed*dt;

  if (truck.axles===0) {
    const falling=smooth((state.phaseTime-.16)/(SKID_FALL-.16));
    xr.lean=falling*1.48;
    xr.yaw=.27*falling;
    xr.steer=.41*falling;
    xr.x=mix(wreck.x,wreck.track,smooth((state.phaseTime-.17)/.82));
    xr.speed=Math.max(0,xr.speed-(state.phaseTime<.38 ? 4.5 : 15.6)*dt);
    xr.s+=xr.speed*dt;
    if (!wreck.drop && state.phaseTime>=SKID_FALL) {
      wreck.drop=true;
      state.events.push('bikeDrop');
    }
  } else {
    xr.s+=xr.speed*dt;
    xr.speed=Math.max(0,xr.speed-13*dt);
    const age=state.time-wreck.when;
    xr.steer=mix(.41,.78,smooth(age/.23));
    xr.lean=1.48-.21*Math.sin(Math.PI*smooth(age/.37));
    xr.yaw=.27+.22*smooth((age-.12)/.34);
    if (truck.axles===3) xr.x=mix(wreck.track,wreck.track-.34,smooth((age-.21)/.37));
  }

  if (truck.axles<AXLES.length && wreck.drop && Math.abs(xr.x-wreck.track)<.43 &&
      truck.s+AXLES[truck.axles]>=xr.s-.18) {
    const axle=truck.axles++;
    wreck.hits.push({age:state.time,x:wreck.track,s:xr.s});
    if (axle===0) {
      wreck.when=state.time;
      xr.speed*=.17;
      state.events.push('bikeCrush');
    } else {
      state.events.push('tandem');
    }
  }
  if (truck.axles===3 && state.time-wreck.hits[2].age>.74) phase(state,'escape');
}

export function stepRun(state,input={},dt=1/120) {
  state.events.length=0;
  if (!Number.isFinite(dt) || dt<=0 || (state.phase==='done' || state.phase==='missed')) return state;
  const tick=Math.min(dt,.04);
  state.time+=tick;
  state.phaseTime+=tick;
  state.catchBuffer=Math.max(0,state.catchBuffer-tick);
  if (input.grab && state.phase==='approach') {
    state.catchBuffer=.26;
    if (!alignment(state).ready) state.events.push('miss');
  }
  if (state.phase==='approach') approach(state,input,tick);
  else if (state.phase==='transfer') transfer(state,input,tick);
  else if (state.phase==='skid') skid(state,input,tick);
  else if (state.phase==='escape') {
    steerHarley(state.harley,input,input.throttle ? 29 : 25,tick,-3.85,4.65);
    state.truck.s+=state.truck.speed*tick;
    if (state.phaseTime>1.7) phase(state,'done');
  }
  return state;
}
