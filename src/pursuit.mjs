import {
  BRIDGE_DEPTH, CENTER_PILLAR_HALF_WIDTH, GATE_CONTACT_Z, JUNCTION_Z, bridgeOnRoute,
  firstBridgeFrom, hasCenterPillar, nextBridgeAfter,
} from './canal.mjs';

export const INTRO_DURATION = 4.7;
export const FLIGHT_CONTACT_PROGRESS = .94;
export const TRUCK_EXPLOSION_TIME = .36;
const INTRO_BREACH_TIME = 1.08;
const INTRO_LAND_TIME = 2.9;
const LIMIT = 5.6;
const START_GAP = 17;
const HANDOFF_HEALTH = .55;
const SUPPORT_SHOT_START = 10;
const SUPPORT_SHOT_INTERVAL = 3.5;
const HANDOFF_TIME = 1.85;
const FLIGHT_TIME = 2.55;
const PASS_CYCLE = 3.25;
const PASS_OPENS = .27;
const PASS_CLOSES = .73;
const PASS_INPUT_GRACE = .10;
const SHOT_INPUT_BUFFER = .11;
const PASS_TIME = 1.08;
const RESCUE_TIME = 1.32;
const BLAST_TIME = 2.6;
const BIKE_HALF_WIDTH = .46;
const BIKE_HALF_LENGTH = .74;
const TRUCK_WALL_X = 6.32;
const TRUCK_WALL_MARGIN = .22;
const TRUCK_TRACK_LIMIT = 4.18;
const TRUCK_HALF_WIDTH = 1.62;
const TRUCK_HALF_LENGTH = 3.9;
const TRUCK_WHEELBASE = 5.05;
export const TRUCK_AXLES = [2.85, -.91, -2.20];
export const TRUCK_HALF_TRACK = 1.04;
const CINEMATIC_AXLES = [2.75, -1, -2.20];
const TRUCK_YAW_LIMIT = Math.PI*24/180;
const TRUCK_STEER_LIMIT = Math.PI*28/180;
const BIKE_FALL_TIME = .69;
const GROUND_PHASES = new Set(['john','pass','rescue','escape','blast']);

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const smooth = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (current, target, rate, dt) => mix(current, target, 1 - Math.exp(-rate * dt));

function fuelRoute() {
  return [
    [38, .4], [94, -2.5], [151, 2.8], [207, .1],
    [264, -3], [322, 2.4], [380, -.8], [444, 3],
    [509, -2.7], [576, .3], [637, -1.8], [696, 2.1],
    [757, .8], [819, -2.3],
  ].map(([z, x]) => ({ x, z, taken: false }));
}

export function createPursuit({skipIntro=false, cinematic=false}={}) {
  return {
    cinematic,
    phase: skipIntro ? 'john' : 'intro',
    phaseTime: 0,
    phaseProgress: 0,
    introBreached: false,
    introLanded: false,
    time: 0,
    distance: 0,
    speed: 21,
    playerX: 0,
    lateralSpeed: 0,
    lean: 0,
    steer: 0,
    truckX: 0,
    truckGap: START_GAP,
    truckYaw: 0,
    truckSteer: 0,
    truckForwardSpeed: 21,
    truckBridgeZ: null,
    truckBridgeSide: 0,
    crashBridgeZ: null,
    hp: 1,
    fuel: .57,
    danger: 0,
    barrels: fuelRoute(),
    rider: 'john',
    ledgeBlend: 0,
    ledgeStart: 0,
    ledgeRemaining: JUNCTION_Z,
    gateOpenedAt: null,
    johnX: 0,
    johnGap: 0,
    supportX: -.45,
    supportDistance: 8,
    supportSpeed: 23,
    supportLateralSpeed: 0,
    supportLean: 0,
    rescued: false,
    looseBike: null,
    window: null,
    boost: 0,
    cooldown: 0,
    fireBuffer: 0,
    nextSupportShot: SUPPORT_SHOT_START,
    passSide: 0,
    passStartX: 0,
    passStartGap: 0,
    rescueStartGap: 0,
    grabAt: null,
    hitFlash: 0,
    pickupFlash: 0,
    message: '',
    messageTime: 0,
    events: [],
    shots: [],
    pickups: 0,
    hits: 0,
    checkpoint: 'john',
    checkpointData: {},
    failReason: '',
  };
}

function cue(state, text, duration = 1.2) {
  state.message = text;
  state.messageTime = duration;
}

function changePhase(state, phase) {
  state.phase = phase;
  state.phaseTime = 0;
  state.phaseProgress = 0;
  state.events.push(phase);
}

function remember(state, checkpoint) {
  state.checkpoint = checkpoint;
  state.checkpointData = {
    distance: state.distance,
    hp: state.hp,
    time: state.time,
    speed: state.speed,
    playerX: state.playerX,
    ledgeStart: state.ledgeStart,
    ledgeRemaining: state.ledgeRemaining,
    gateOpenedAt: state.gateOpenedAt,
    truckGap: state.truckGap,
    truckX: state.truckX,
    truckYaw: state.truckYaw,
    truckSteer: state.truckSteer,
    truckForwardSpeed: state.truckForwardSpeed,
    truckBridgeZ: state.truckBridgeZ,
    truckBridgeSide: state.truckBridgeSide,
    johnX: state.johnX,
    johnGap: state.johnGap,
    looseBike: state.looseBike && {...state.looseBike},
    pickups: state.pickups,
    hits: state.hits,
  };
}

export function restartCheckpoint(state) {
  const { checkpoint, checkpointData, cinematic } = state;
  Object.assign(state, createPursuit({skipIntro:true,cinematic}));
  if (checkpoint === 'john') return state;
  Object.assign(state, checkpointData, { checkpoint, checkpointData, phase: checkpoint });
  if (state.looseBike) state.looseBike = {...state.looseBike};
  state.rider = 't800';
  state.fuel = 1;
  state.ledgeBlend = checkpoint === 'ledge' ? 1 : 0;
  state.rescued = checkpoint === 'escape';
  return state;
}

function shoot(state, origin, damage, hit) {
  state.fireBuffer = 0;
  const targetX = hit ? state.truckX : state.playerX;
  state.shots.push({
    origin, targetX, targetZ: state.distance - state.truckGap,
    age: 0, hit,
  });
  state.events.push('shot');
  if (!hit) return;
  state.hp = Math.max(0, state.hp - damage);
  state.hitFlash = 1;
  state.hits += 1;
  state.events.push('hit');
}

function moveBike(state, input, dt, targetSpeed, steering = 1) {
  const previousX = state.playerX;
  const previousZ = state.distance;
  const desired = clamp(input.steer || 0, -1, 1) * steering;
  state.steer = desired;
  const velocity = desired * (7.7 + state.boost * 1.7);
  state.lateralSpeed = damp(state.lateralSpeed, velocity, desired ? 15.5 : 21, dt);
  state.playerX = clamp(state.playerX + state.lateralSpeed * dt, -LIMIT, LIMIT);
  if (state.playerX === -LIMIT || state.playerX === LIMIT) state.lateralSpeed = 0;
  state.lean = damp(state.lean, desired * .82 + state.lateralSpeed * .018, 12.5, dt);
  state.speed = damp(state.speed, targetSpeed, 3.3, dt);
  state.distance += state.speed * dt;
  return { previousX, previousZ };
}

function moveSupport(state, dt, steer) {
  const routeX = -.45 + .76 * Math.sin(state.supportDistance / 43);
  const desired = steer === undefined
    ? clamp((routeX-state.supportX)*1.45,-.32,.32)
    : clamp(steer,-1,1)*.82;
  const pace = 22.95 + .56 * Math.sin(state.supportDistance / 76);
  state.supportLateralSpeed = damp(state.supportLateralSpeed,desired*7.7,15.5,dt);
  state.supportX = clamp(state.supportX+state.supportLateralSpeed*dt,-LIMIT,LIMIT);
  if (Math.abs(state.supportX)===LIMIT) state.supportLateralSpeed=0;
  state.supportLean = damp(state.supportLean,desired*.82+state.supportLateralSpeed*.018,12.5,dt);
  state.supportSpeed = damp(state.supportSpeed,pace,2.4,dt);
  state.supportDistance += state.supportSpeed*dt;
}

function fail(state, text) {
  state.failReason = text;
  state.window = null;
  changePhase(state, 'lost');
}

function runIntro(state) {
  state.phaseProgress = clamp(state.phaseTime / INTRO_DURATION, 0, 1);
  if (!state.introBreached && state.phaseTime >= INTRO_BREACH_TIME) {
    state.introBreached = true;
    state.events.push('truckBreach');
  }
  if (!state.introLanded && state.phaseTime >= INTRO_LAND_TIME) {
    state.introLanded = true;
    state.events.push('truckLand');
  }
  if (state.phaseProgress === 1) changePhase(state, 'john');
}

function runJohn(state, input, dt) {
  const fuelPower = smooth(state.fuel / .19);
  const { previousX, previousZ } = moveBike(state, input, dt, mix(12.8, 23.2, fuelPower));
  moveSupport(state,dt);
  state.johnX = state.playerX;
  const johnLead = clamp(state.playerX+state.lateralSpeed*.16,-LIMIT,LIMIT);
  moveTruckSideways(state,johnLead*.67+1.15*Math.sin(state.phaseTime*.62),1.8,dt,null);
  const pursuitGap = 14 + 1.6 * Math.sin(state.phaseTime * .48);
  state.truckGap = damp(state.truckGap, mix(1.9, pursuitGap, fuelPower), 1.25, dt);

  for (const barrel of state.barrels) {
    if (barrel.taken || barrel.z < previousZ - 1.7 || barrel.z > state.distance + 1.7) continue;
    const along = clamp((barrel.z - previousZ) / (state.distance - previousZ || 1), 0, 1);
    if (Math.abs(mix(previousX, state.playerX, along) - barrel.x) > 1.2) continue;
    barrel.taken = true;
    state.pickups += 1;
    state.fuel = Math.min(1, state.fuel + .34);
    state.pickupFlash = 1;
    state.events.push('pickup');
  }

  state.fuel = Math.max(0, state.fuel - .052 * dt);
  const dangerChange = state.truckGap < 6
    ? .10 + (6 - state.truckGap) * .068
    : -.26;
  state.danger = clamp(state.danger + dangerChange * dt, 0, 1);
  if (state.fuel < .19 && state.messageTime <= 0) cue(state, '油量偏低 · 找前方油桶', .8);
  if (state.danger === 1) {
    fail(state, '卡车追上了约翰');
    return;
  }

  if (state.phaseTime >= state.nextSupportShot) {
    shoot(state, 'ledge', .057, true);
    state.nextSupportShot += SUPPORT_SHOT_INTERVAL;
  }
  if (state.hp <= HANDOFF_HEALTH) {
    state.johnX = state.playerX;
    state.johnGap = 0;
    changePhase(state, 'handoff');
  }
}

function runHandoff(state, input, dt) {
  const progress = state.phaseTime / HANDOFF_TIME;
  state.phaseProgress = clamp(progress, 0, 1);
  state.ledgeBlend = smooth(progress);
  const controllingSupport = progress >= .52;
  const johnInput = controllingSupport ? {
    steer: (Math.sin(state.time*.5)*.65-state.playerX)*.48,
  } : input;
  state.rider = controllingSupport ? 't800' : 'john';
  moveBike(state,johnInput,dt,mix(12.8,23.2,smooth(state.fuel/.19)),.82);
  moveSupport(state,dt,controllingSupport ? input.steer || 0 : undefined);
  state.johnX = state.playerX;
  moveTruckSideways(state,state.johnX*.8,1.2,dt,null);
  state.truckGap = damp(state.truckGap, 8.6, 1.7, dt);
  if (progress >= 1) {
    const johnDistance = state.distance;
    state.distance = state.supportDistance;
    state.playerX = state.supportX;
    state.speed = state.supportSpeed;
    state.lateralSpeed = state.supportLateralSpeed;
    state.lean = state.supportLean;
    state.steer = clamp(input.steer || 0,-1,1)*.82;
    state.johnGap = state.distance-johnDistance;
    state.truckGap += state.johnGap;
    state.fuel = 1;
    state.danger = Math.min(state.danger, .22);
    state.ledgeStart = state.distance;
    state.ledgeRemaining = Math.max(0, JUNCTION_Z - state.distance);
    changePhase(state, 'ledge');
    remember(state, 'ledge');
  }
}

function runLedge(state, input, dt) {
  const canAttack = (input.fire || state.fireBuffer > 0) && state.cooldown === 0 && state.hp > .47;
  if (canAttack) {
    shoot(state, 'ledge', Math.min(.034, state.hp - .47), true);
    state.cooldown = .76;
  }
  const { previousZ } = moveBike(state, input, dt, 24.5, .73);
  state.ledgeRemaining = Math.max(0, JUNCTION_Z - state.distance);
  state.phaseProgress = clamp(1 - state.ledgeRemaining / Math.max(1, JUNCTION_Z - state.ledgeStart), 0, 1);
  if (previousZ < GATE_CONTACT_Z && state.distance >= GATE_CONTACT_Z) {
    state.gateOpenedAt = state.time;
    state.events.push('gate');
  }
  state.johnGap = damp(state.johnGap, -9, 1.7, dt);
  state.truckGap = damp(state.truckGap, 3.7, 1.18, dt);
  moveTruckSideways(state,state.johnX*.8,1.1,dt,null);
  if (state.ledgeRemaining === 0) {
    changePhase(state, 'flight');
    state.events.push('jump');
  }
}

function runFlight(state, input, dt) {
  const previousProgress = state.phaseProgress;
  const progress = clamp(state.phaseTime / FLIGHT_TIME, 0, 1);
  state.phaseProgress = progress;
  state.ledgeBlend = 1 - smooth(progress);
  moveBike(state, input, dt, 24.2, .62);
  state.johnGap = damp(state.johnGap, -12, 1.4, dt);
  state.truckGap = damp(state.truckGap, -5.8, 2.6, dt);
  moveTruckSideways(state,state.truckX,2,dt,null);
  if (previousProgress < FLIGHT_CONTACT_PROGRESS && progress >= FLIGHT_CONTACT_PROGRESS) {
    state.events.push('land');
  }
  if (progress >= 1) {
    state.ledgeBlend = 0;
    changePhase(state, 'pass');
  }
}

function truckBridgeLane(state) {
  const truckZ = state.distance-state.truckGap;
  const bridge = firstBridgeFrom(truckZ-BRIDGE_DEPTH-16);
  if (!hasCenterPillar(bridge) || truckZ<bridge-36) return null;
  if (state.truckBridgeZ!==bridge) {
    state.truckBridgeZ=bridge;
    state.truckBridgeSide=Math.sign(state.truckX) || 1;
  }
  const approach = smooth((truckZ-bridge+36)/23);
  const exit = smooth((truckZ-bridge-BRIDGE_DEPTH-4)/12);
  return {side:state.truckBridgeSide, weight:approach*(1-exit)};
}

function moveTruckSideways(state, target, rate, dt, lane = truckBridgeLane(state)) {
  if (lane) target=mix(target,lane.side*3.45,lane.weight);
  const forward = state.truckForwardSpeed;
  const lateral = clamp((clamp(target,-TRUCK_TRACK_LIMIT,TRUCK_TRACK_LIMIT)-state.truckX)*rate,-6,6);
  // Reserve space for both ends of the chassis, plus a short roll-out while steering.
  const clearance = TRUCK_WALL_X-TRUCK_WALL_MARGIN-TRUCK_HALF_WIDTH-Math.abs(state.truckX);
  const safeYaw = Math.min(TRUCK_YAW_LIMIT,Math.asin(clamp(clearance/(TRUCK_HALF_LENGTH+forward*.12),0,1)));
  const desired = clamp(Math.atan2(lateral,forward),-safeYaw,safeYaw);
  const heading = state.truckYaw*TRUCK_YAW_LIMIT;
  const steer = Math.atan((desired-heading)*8*TRUCK_WHEELBASE/forward)/TRUCK_STEER_LIMIT;
  state.truckSteer = damp(state.truckSteer,clamp(steer,-1,1),24,dt);
  const turnRate = forward*Math.tan(state.truckSteer*TRUCK_STEER_LIMIT)/TRUCK_WHEELBASE;
  const followedHeading = heading+turnRate*dt;
  const nextHeading = clamp(followedHeading,-safeYaw,safeYaw);
  state.truckX += Math.tan(nextHeading)*forward*dt;
  state.truckYaw = nextHeading/TRUCK_YAW_LIMIT;
  if (nextHeading!==followedHeading) {
    const boundedSteer = Math.atan((nextHeading-heading)*TRUCK_WHEELBASE/(forward*dt));
    state.truckSteer = clamp(boundedSteer/TRUCK_STEER_LIMIT,-1,1);
  }
}

function runPass(state, input, dt) {
  if (state.passSide) {
    const progress = clamp(state.phaseTime / PASS_TIME, 0, 1);
    state.phaseProgress = progress;
    moveBike(state, input, dt, 33.3, .3);
    state.playerX = mix(state.passStartX, state.passSide * 4.22, smooth(progress * 2));
    state.lean = damp(state.lean, state.passSide * (1 - progress) * .55, 10, dt);
    state.truckGap = mix(state.passStartGap, 10.8, smooth(progress));
    moveTruckSideways(state,state.truckX,4.4,dt);
    state.johnGap = damp(state.johnGap, -5.6, 2.5, dt);
    if (state.cinematic) state.johnX = damp(state.johnX,state.passSide*2.3,6,dt);
    if (progress >= 1) {
      state.johnX = state.passSide * 2.3;
      state.rescueStartGap = state.johnGap;
      state.cooldown = 0;
      changePhase(state, 'rescue');
    }
    return;
  }

  if (state.cinematic && state.phaseTime>19) {
    fail(state,'错过了超车空档');
    return;
  }
  const cycle = Math.floor(state.phaseTime / PASS_CYCLE);
  const progress = state.phaseTime / PASS_CYCLE - cycle;
  const lane = truckBridgeLane(state);
  const firstSide = state.cinematic ? 1 : -1;
  const side = lane?.weight>.5 ? -lane.side : cycle % 2 === 0 ? firstSide : -firstSide;
  const open = progress >= PASS_OPENS && progress <= PASS_CLOSES;
  state.phaseProgress = progress;
  state.window = { side, open, progress, opens: PASS_OPENS, closes: PASS_CLOSES };
  state.johnGap = damp(state.johnGap, -12, 1.1, dt);
  state.truckGap = damp(state.truckGap, -5.8, 1.9, dt);
  const preview = smooth(progress / .37) * (1 - smooth((progress - .75) / .25));
  moveTruckSideways(state,-side*3.15*preview,4.4,dt,lane);
  state.danger = Math.max(0, state.danger - .031 * dt);
  moveBike(state, input, dt, 22.1, .85);

  if (!input.boostPressed) return;
  const afterClosing = (progress - PASS_CLOSES) * PASS_CYCLE;
  const justClosed = afterClosing > 0 && afterClosing <= PASS_INPUT_GRACE;
  if (!open && !justClosed) {
    state.danger = Math.min(1, state.danger + .21);
    state.events.push('earlyBoost');
    cue(state, afterClosing > 0 ? '窗口已过 · 等另一侧让出通道' : '再等半拍 · 卡车让出通道时加速', 1.15);
    if (state.danger === 1) fail(state, '超车时撞上卡车');
    return;
  }

  state.passSide = side;
  state.passStartX = state.playerX;
  state.passStartGap = state.truckGap;
  state.phaseTime = 0;
  state.phaseProgress = 0;
  state.window = null;
  cue(state, '', 0);
  state.boost = PASS_TIME + .18;
  state.events.push('boost');
}

function runRescue(state, input, dt) {
  const alongsideTime=state.cinematic ? .85 : RESCUE_TIME;
  const closing=clamp(state.phaseTime/alongsideTime,0,1);
  if (state.cinematic && closing>=1 && state.grabAt===null && (input.fire || input.firePressed)) {
    state.grabAt=state.phaseTime;
    state.events.push('grab');
  }
  if (state.cinematic && state.phaseTime>8 && state.grabAt===null) {
    fail(state,'错过了接应时机');
    return;
  }
  const progress=state.cinematic ? clamp((state.phaseTime-(state.grabAt ?? state.phaseTime))/1.34,0,1) : closing;
  state.phaseProgress=progress;
  moveBike(state, input, dt, 23.4, .28);
  const alongside = state.johnX+state.passSide*1.05;
  state.playerX = damp(state.playerX, alongside, mix(3.8, 13.2, smooth(closing)), dt);
  state.johnGap = mix(state.rescueStartGap, 0, smooth(closing));
  state.truckGap = damp(state.truckGap, 15.3, 1.5, dt);
  moveTruckSideways(state,state.truckX,4.4,dt);
  if (progress >= 1) {
    state.rescued = true;
    state.danger = 0;
    const wheelSide = Math.sign(state.johnX-state.truckX) || state.passSide || 1;
    const wheelX = state.truckX+wheelSide*TRUCK_HALF_TRACK;
    const bikeZ = state.distance-state.johnGap;
    const bridge = firstBridgeFrom(bikeZ);
    const pierAhead = bridge-bikeZ;
    const slideTime = hasCenterPillar(bridge) && pierAhead>=10 && pierAhead<=19 ? .78 : .98;
    state.looseBike = {
      x:state.johnX, z:bikeZ, startX:state.johnX, slideTime,
      speed:state.speed, age:0, roll:0,
      fallSide:Math.sign(wheelX-state.johnX) || wheelSide,
      truckLane:state.truckX, wheelSide, axles:0, hitAt:null, hitX:0, hitZ:0,
    };
    changePhase(state, 'escape');
    remember(state, 'escape');
  }
}

function updateLooseBike(state, dt) {
  const bike = state.looseBike;
  const truckZ = state.distance-state.truckGap;
  const heading = state.truckYaw*TRUCK_YAW_LIMIT;
  const across = bike.wheelSide*(state.cinematic ? 1.03 : TRUCK_HALF_TRACK);
  const axle = (state.cinematic ? CINEMATIC_AXLES : TRUCK_AXLES)[bike.axles];
  const wheelX = state.truckX+Math.sin(heading)*axle+Math.cos(heading)*across;
  const wheelZ = truckZ+Math.cos(heading)*axle-Math.sin(heading)*across;

  if (bike.axles === 0) {
    const fall = smooth((bike.age-.10)/(BIKE_FALL_TIME-.10));
    bike.roll = Math.PI*.48*fall;
    const slide = smooth((bike.age-.08)/bike.slideTime);
    bike.x = mix(bike.startX,wheelX,slide);
    const deceleration = state.cinematic ? (bike.age < .38 ? 4.5 : 20.4) : (bike.age < .52 ? 9 : 24);
    bike.speed = Math.max(0,bike.speed-deceleration*dt);
    bike.z += bike.speed*dt;
    if (bike.age-dt < BIKE_FALL_TIME && bike.age >= BIKE_FALL_TIME) state.events.push('bikeDrop');
    if (bike.age >= BIKE_FALL_TIME && wheelZ >= bike.z-.38 && Math.abs(wheelX-bike.x) < .7) {
      bike.speed *= .15;
      bike.hitX = wheelX;
      bike.hitZ = bike.z;
      bike.axles = 1;
      bike.hitAt = bike.age;
      state.events.push('bikeCrush');
    }
  } else {
    bike.z += bike.speed*dt;
    bike.speed = Math.max(0,bike.speed-16*dt);
    if (wheelZ >= bike.z-.27) {
      bike.axles += 1;
      if (state.cinematic) state.events.push('tandem');
    }
  }
}

export function alignedWithTruck(state) {
  return Math.abs(state.playerX - state.truckX) <= 2.55;
}

function runEscape(state, input, dt) {
  const bike = state.looseBike;
  const truckZ = state.distance-state.truckGap;
  const runningOverBike = bike !== null && bike.axles < TRUCK_AXLES.length;
  const swing = Math.sin(state.phaseTime * .94) * 2.85 + Math.sin(state.phaseTime * .41) * .78;
  moveTruckSideways(state,runningOverBike ? bike.truckLane : swing,2.1,dt);
  if (input.boostPressed && state.boost === 0) {
    state.boost = .73;
    state.events.push('boost');
  }
  moveBike(state, input, dt, state.boost ? 28.2 : 23.1);
  const pressuring = state.hitFlash < .2 && state.boost === 0;
  if (runningOverBike) {
    state.truckGap = state.distance-truckZ-24.1*dt;
    updateLooseBike(state,dt);
  } else {
    state.truckGap = clamp(state.truckGap + (pressuring ? -1.04 : 1.5) * dt, 2, 20);
  }
  state.danger = clamp(state.danger + (state.truckGap < 6 ? .17 : -.18) * dt, 0, 1);
  state.johnX = state.playerX;
  if (state.hp > 0 && (input.fire || state.fireBuffer > 0) && state.cooldown === 0) {
    const aligned = alignedWithTruck(state);
    shoot(state, 'rear', .077, aligned);
    state.cooldown = .69;
    if (aligned && !runningOverBike) {
      state.truckGap = Math.min(20, state.truckGap + 1.34);
    } else if (!aligned) {
      cue(state, '横移对准卡车，再开火', .64);
    }
  }
  if (state.hp === 0 && !runningOverBike) {
    state.danger = 0;
    const truckZ = state.distance-state.truckGap;
    const nearbyBridge = firstBridgeFrom(truckZ-22);
    if (nearbyBridge>truckZ+22 || !bridgeOnRoute(nearbyBridge)) {
      state.crashBridgeZ = Math.min(truckZ+4.3,state.distance-BRIDGE_DEPTH-BIKE_HALF_LENGTH-1.2);
    }
    changePhase(state, 'blast');
    return;
  }
  if (state.danger === 1) fail(state, '卡车逼上了哈雷');
}

function runBlast(state, input, dt) {
  const progress = clamp(state.phaseTime / BLAST_TIME, 0, 1);
  state.phaseProgress = progress;
  if (state.phaseTime - dt < TRUCK_EXPLOSION_TIME && state.phaseTime >= TRUCK_EXPLOSION_TIME) {
    state.events.push('explosion');
  }
  moveBike(state, input, dt, mix(25.2, 13.7, progress), .38);
  state.truckGap += mix(18, 9, progress) * dt;
  moveTruckSideways(state,state.truckX,2,dt,null);
  if (progress >= 1) changePhase(state, 'won');
}

const updatePhase = {
  intro: runIntro,
  john: runJohn,
  handoff: runHandoff,
  ledge: runLedge,
  flight: runFlight,
  pass: runPass,
  rescue: runRescue,
  escape: runEscape,
  blast: runBlast,
};

function checkBridgeCollision(state, startX, startZ) {
  const forward = state.distance-startZ;
  if (forward<=0) return;
  const across = state.playerX-startX;
  const limit = CENTER_PILLAR_HALF_WIDTH+BIKE_HALF_WIDTH;
  for (let z=firstBridgeFrom(startZ-BRIDGE_DEPTH-BIKE_HALF_LENGTH);
    z<=state.distance+BIKE_HALF_LENGTH; z=nextBridgeAfter(z)) {
    if (!hasCenterPillar(z)) continue;
    const enter = Math.max(0,(z-BIKE_HALF_LENGTH-startZ)/forward);
    const exit = Math.min(1,(z+BRIDGE_DEPTH+BIKE_HALF_LENGTH-startZ)/forward);
    const atEntry = startX+across*enter;
    const atExit = startX+across*exit;
    if (Math.min(atEntry,atExit)>limit || Math.max(atEntry,atExit)<-limit) continue;
    const contact = Math.abs(atEntry)<=limit ? enter : (Math.sign(atEntry)*limit-startX)/across;
    const stop = Math.max(0,contact-.002);
    const remaining = forward*(1-stop);
    state.distance -= remaining;
    state.playerX = startX+across*stop;
    state.truckGap -= remaining;
    state.johnGap -= remaining;
    state.speed = 0;
    state.lateralSpeed = 0;
    fail(state,'撞上了桥墩');
    return;
  }
}

export function stepPursuit(state, input = {}, dt) {
  state.events.length = 0;
  if (!Number.isFinite(dt) || dt <= 0) return state;
  const step = Math.min(dt, .05);
  const phase = state.phase;
  const update = updatePhase[phase];
  if (!update) return state;

  state.time += step;
  state.phaseTime += step;
  if (state.looseBike) {
    const bike = state.looseBike;
    bike.age += step;
    if (bike.axles === TRUCK_AXLES.length && bike.age-bike.hitAt>.9) state.looseBike = null;
  }
  state.boost = Math.max(0, state.boost - step);
  state.cooldown = Math.max(0, state.cooldown - step);
  state.fireBuffer = Math.max(0, state.fireBuffer - step);
  if (input.firePressed && (state.phase === 'ledge' || state.phase === 'escape')) {
    state.fireBuffer = SHOT_INPUT_BUFFER;
  }
  state.hitFlash = Math.max(0, state.hitFlash - 3.8 * step);
  state.pickupFlash = Math.max(0, state.pickupFlash - 2.9 * step);
  state.messageTime = Math.max(0, state.messageTime - step);
  if (state.messageTime === 0) state.message = '';
  for (const shot of state.shots) shot.age += step;
  while (state.shots.length && state.shots[0].age > .72) state.shots.shift();

  const startX = state.playerX, startZ = state.distance;
  const truckStartZ = state.distance-state.truckGap;
  update(state, input, step);
  if (GROUND_PHASES.has(phase) && state.phase!=='lost' && state.phase!=='won') {
    checkBridgeCollision(state,startX,startZ);
  }
  const truckSpeed = (state.distance-state.truckGap-truckStartZ)/step;
  // The damage knockback moves the gap instantly, independent of the truck's forward motion.
  if (truckSpeed>0) state.truckForwardSpeed = damp(state.truckForwardSpeed,clamp(truckSpeed,11,34),10,step);
  return state;
}
