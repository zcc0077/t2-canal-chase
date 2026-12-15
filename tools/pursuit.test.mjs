import assert from 'node:assert/strict';
import test from 'node:test';
import { createPursuit, restartCheckpoint, stepPursuit, TRUCK_AXLES, TRUCK_HALF_TRACK } from '../src/pursuit.mjs';
import { BRIDGE_DEPTH, dividerRiderX, dividerSpan, firstBridgeFrom, GATE_Z, JUNCTION_Z } from '../src/canal.mjs';

const DT = 1 / 120;

function followBarrels(state) {
  const barrel = state.barrels.find(({ z, taken }) => !taken && z > state.distance);
  const offset = (barrel?.x ?? state.playerX) - state.playerX;
  return { steer: Math.max(-1, Math.min(1, offset * 1.2)) };
}

function playUntil(state, target, input, budget = 60) {
  const events = [];
  for (let elapsed = 0; elapsed < budget && state.phase !== target; elapsed += DT) {
    stepPursuit(state, input(state), DT);
    events.push(...state.events);
  }
  assert.equal(state.phase, target);
  return events;
}

test('the truck breaches and lands once before steering passes to John', () => {
  const state = createPursuit();
  assert.equal(state.phase, 'intro');
  assert.equal(state.introBreached, false);
  assert.equal(state.introLanded, false);
  const events = playUntil(state, 'john', () => ({steer:1, fire:true, boostPressed:true}), 5);
  assert.deepEqual(events, ['truckBreach', 'truckLand', 'john']);
  assert.equal(state.introBreached, true);
  assert.equal(state.introLanded, true);
  assert.equal(state.distance, 0);
  assert.equal(state.playerX, 0);
  assert.equal(state.pickups, 0);
  assert.equal(state.hits, 0);
  assert.equal(state.phaseTime, 0);
  stepPursuit(state, {steer:1}, DT);
  assert(state.playerX > 0);
  assert(state.distance > 0);
});

test('T-800 follows his own speed and steering while John is controllable', () => {
  const left = createPursuit({skipIntro:true});
  const right = createPursuit({skipIntro:true});
  right.fuel = .10;
  for (let tick = 0; tick < 120; tick++) {
    stepPursuit(left,{steer:-1},DT);
    stepPursuit(right,{steer:1},DT);
  }
  assert(left.playerX < -5 && right.playerX > 5);
  assert(left.distance-right.distance > 3);
  for (const key of ['supportX','supportDistance','supportSpeed','supportLean']) {
    assert.equal(left[key],right[key]);
  }
  assert(left.supportDistance > 25);
});

test('the opening chase and the run along the divider leave time before the jump', () => {
  const state = createPursuit({skipIntro:true});
  playUntil(state,'handoff',followBarrels,37);
  assert(state.time >= 34 && state.time <= 36);
  playUntil(state,'ledge',() => ({}),2);
  const ledgeStart = state.time;
  assert.equal(state.distance,state.supportDistance);
  assert.equal(state.playerX,state.supportX);
  playUntil(state,'flight',() => ({}),11);
  assert(state.time-ledgeStart >= 9 && state.time-ledgeStart <= 10.5);
});

test('a center bridge pier stops the motorcycle from the front and side', () => {
  const bridge = firstBridgeFrom(JUNCTION_Z+185);
  const ride = (distance, playerX) => Object.assign(createPursuit({skipIntro:true}),
    {phase:'pass',distance,playerX,rider:'t800',truckGap:-6});
  const center = ride(bridge-3,0);
  playUntil(center,'lost',() => ({}),.5);
  assert.equal(center.failReason,'撞上了桥墩');
  assert(center.distance<bridge && center.distance>bridge-1);
  assert.equal(center.speed,0);

  for (const side of [-1,1]) {
    const clear = ride(bridge-3,side*3.5);
    for (let tick=0; tick<90; tick++) stepPursuit(clear,{},DT);
    assert.equal(clear.phase,'pass');
    assert(clear.distance>bridge+BRIDGE_DEPTH);
  }

  const sideHit = ride(bridge+1,1.7);
  playUntil(sideHit,'lost',() => ({steer:-1}),.5);
  assert.equal(sideHit.failReason,'撞上了桥墩');
  assert(sideHit.playerX>=1.235);
});

test('the truck turns into its lane changes and settles when it stops moving sideways', () => {
  const state = Object.assign(createPursuit({skipIntro:true}),{phase:'pass'});
  for (let tick=0; tick<100; tick++) stepPursuit(state,{},DT);
  assert(state.truckX>1.4 && state.truckYaw>.25);
  for (let tick=0; tick<159; tick++) stepPursuit(state,{},DT);
  assert(Math.abs(state.truckYaw)<.15);
  for (let tick=0; tick<110; tick++) stepPursuit(state,{},DT);
  assert(state.truckYaw<-.22);
});

test('the truck turns its front wheels before the first visible chassis pose', () => {
  for (const dt of [DT, 1/30]) {
    for (const steer of [-1,-.4,.4,1]) {
      const state = createPursuit({skipIntro:true});
      const direction = Math.sign(steer);
      const visibleWheel = Math.abs(steer)===1 ? 2 : .6;
      let firstWheel;
      let firstBody;
      for (let tick=0; tick<.5/dt; tick++) {
        state.fuel=1;
        stepPursuit(state,{steer},dt);
        const wheel = state.truckSteer*28*direction;
        const body = state.truckYaw*24*direction;
        if (firstWheel===undefined && wheel>=visibleWheel) firstWheel=tick;
        if (body>=1) {
          firstBody=tick;
          if (Math.abs(steer)===1) assert(wheel>=3.5);
          break;
        }
      }
      assert(Number.isInteger(firstWheel));
      assert(Number.isInteger(firstBody));
      assert(firstWheel<firstBody);
    }
  }
});

test('the full truck stays clear of the walls and its front wheels counter-steer', () => {
  for (const dt of [DT, 1/30]) {
    const state = createPursuit({skipIntro:true});
    let turnedRight = false, turnedLeft = false, counterSteered = false;
    for (const direction of [1,-1]) {
      for (let elapsed=0; elapsed<4; elapsed+=dt) {
        state.fuel=1;
        const previousX=state.truckX;
        stepPursuit(state,{steer:direction},dt);
        const heading=state.truckYaw*Math.PI*24/180;
        const bodyEdge=Math.abs(state.truckX)+1.62*Math.cos(heading)+3.9*Math.abs(Math.sin(heading));
        assert(bodyEdge<6.10);
        assert(Math.abs(state.truckSteer)<=1);
        if (Math.abs(heading)>.01) assert.equal(Math.sign(heading),Math.sign(state.truckX-previousX));
        turnedRight ||= state.truckSteer>.08;
        turnedLeft ||= state.truckSteer<-.08;
        counterSteered ||= state.truckYaw>.1 && state.truckSteer<-.05;
      }
      assert(state.truckX*direction>2.8);
      assert(Math.abs(state.truckYaw)<.13);
    }
    assert(turnedRight && turnedLeft && counterSteered);
  }
});

test('the truck commits to one side before passing a center bridge pier', () => {
  const bridge = firstBridgeFrom(JUNCTION_Z+185);
  const state = Object.assign(createPursuit({skipIntro:true}),{
    phase:'pass',distance:bridge-40,playerX:-3.5,truckX:.6,truckGap:-5.8,rider:'t800',
  });
  while (state.distance-state.truckGap<bridge) stepPursuit(state,{},DT);
  assert(state.truckX>3);
  assert.equal(state.window.side,-1);
  while (state.distance-state.truckGap<bridge+BRIDGE_DEPTH) {
    stepPursuit(state,{},DT);
    assert(state.truckX>3);
  }
});

test('pursuit transitions from fuel pickups to truck destruction with one timed shift', () => {
  const state = createPursuit();
  const first = playUntil(state, 'pass', next => (
    next.phase === 'john' ? followBarrels(next) : {}
  ));
  assert(state.pickups >= 4);
  assert(state.hp > .49 && state.hp <= .55);
  assert(first.includes('gate') && first.includes('jump') && first.includes('land'));
  assert(first.indexOf('gate') < first.indexOf('jump'));
  assert(first.indexOf('jump') < first.indexOf('land'));
  assert.equal(state.rider, 't800');

  stepPursuit(state, { boostPressed: true }, DT);
  assert(state.events.includes('earlyBoost'));
  assert(state.danger > 0);
  assert(state.messageTime > 0);
  let pressed = false;
  const pass = playUntil(state, 'escape', next => {
    const boostPressed = Boolean(next.window?.open && !pressed);
    pressed ||= boostPressed;
    return { boostPressed };
  }, 8);
  assert(pressed);
  assert(pass.includes('boost') && pass.includes('rescue'));
  assert(state.rescued);

  const finish = playUntil(state, 'won', next => ({
    steer: Math.max(-1, Math.min(1, (next.truckX - next.playerX) * 1.8)),
    fire: true,
  }), 16);
  assert.equal(state.hp, 0);
  assert(finish.indexOf('blast') < finish.indexOf('explosion'));
  assert(finish.indexOf('explosion') < finish.indexOf('won'));

  restartCheckpoint(state);
  assert.equal(state.phase, 'escape');
  assert.equal(state.rescued, true);
  assert(state.hp > 0);
  assert.equal(state.danger, 0);
});

test('running out of fuel and missing timed passes can recover at the current checkpoint', () => {
  const state = createPursuit();
  playUntil(state, 'lost', () => ({ steer: -1 }), 24);
  assert.equal(state.checkpoint, 'john');
  assert.equal(state.fuel, 0);
  assert.match(state.failReason, /约翰/);

  restartCheckpoint(state);
  assert(state.fuel > 0);
  playUntil(state, 'pass', next => next.phase === 'john' ? followBarrels(next) : {});
  assert.equal(state.checkpoint, 'ledge');
  for (let count = 0; count < 5; count += 1) stepPursuit(state, { boostPressed: true }, DT);
  assert.equal(state.phase, 'lost');
  restartCheckpoint(state);
  assert.equal(state.phase, 'ledge');
  assert.equal(state.ledgeBlend, 1);
  assert.equal(state.ledgeRemaining, JUNCTION_Z-state.distance);
  assert.equal(state.gateOpenedAt, null);
});

test('the gate opens once, before the rider leaves the pointed divider at its fixed end', () => {
  const state = createPursuit();
  playUntil(state, 'ledge', followBarrels);
  assert(state.distance < GATE_Z);
  const events = playUntil(state, 'flight', () => ({steer:1, fire:true}));
  assert.equal(events.filter(event => event==='gate').length, 1);
  assert(events.indexOf('gate') < events.indexOf('jump'));
  assert(state.distance>=JUNCTION_Z && state.distance<JUNCTION_Z+.25);
  assert.equal(state.ledgeRemaining, 0);
  const [gateLeft,gateRight] = dividerSpan(GATE_Z);
  const [tipLeft,tipRight] = dividerSpan(JUNCTION_Z);
  assert(gateRight-gateLeft > 4);
  assert(tipRight-tipLeft < 1);
  for (const steer of [-5.6,5.6]) {
    const throughGate = dividerRiderX(GATE_Z,steer);
    assert(throughGate-gateLeft > 1.5 && gateRight-throughGate > 1.5);
  }
  const landing = playUntil(state, 'pass', () => ({steer:-1}), 3);
  assert(landing.includes('land'));
  assert.equal(state.ledgeBlend, 0);
});

test('steering responds promptly without jumping across the canal', () => {
  const state = createPursuit({skipIntro:true});
  for (let index = 0; index < 6; index += 1) stepPursuit(state, { steer: 1 }, DT);
  assert(state.playerX > .09 && state.playerX < .3);
  assert(state.lean > 0);
  const forward = state.playerX;
  for (let index = 0; index < 18; index += 1) stepPursuit(state, { steer: -1 }, DT);
  assert(state.playerX < forward);
  assert(state.lean < 0);

  const ninetyHz = createPursuit({skipIntro:true});
  const thirtyHz = createPursuit({skipIntro:true});
  for (let index = 0; index < 90; index += 1) stepPursuit(ninetyHz, { steer: .38 }, 1 / 90);
  for (let index = 0; index < 30; index += 1) stepPursuit(thirtyHz, { steer: .38 }, 1 / 30);
  assert(Math.abs(ninetyHz.playerX - thirtyHz.playerX) < .06);
  assert(Math.abs(ninetyHz.distance - thirtyHz.distance) < .05);
});

test('a Shift following the last visible green frame still uses that side', () => {
  const close = 3.25 * .73;
  const state = Object.assign(createPursuit(), { phase: 'pass', phaseTime: close - .001 });
  stepPursuit(state, {}, .0001);
  assert.equal(state.window.open, true);
  state.message = '再等半拍';
  state.messageTime = 1;

  stepPursuit(state, { boostPressed: true }, DT);
  assert.equal(state.passSide, -1);
  assert(state.events.includes('boost'));
  assert.equal(state.danger, 0);
  assert.equal(state.message, '');
  assert.equal(state.messageTime, 0);

  const late = Object.assign(createPursuit(), { phase: 'pass', phaseTime: close + .20 });
  stepPursuit(late, { boostPressed: true }, DT);
  assert.equal(late.passSide, 0);
  assert.match(late.message, /窗口已过/);
});

test('a single Space tap near the end of the firing cooldown is carried to the next ready frame', () => {
  const state = Object.assign(createPursuit(), { phase: 'escape', cooldown: .04, truckGap: 14 });
  stepPursuit(state, { firePressed: true }, DT);
  assert.equal(state.hits, 0);

  for (let tick = 0; tick < 12; tick += 1) stepPursuit(state, {}, DT);
  assert.equal(state.hits, 1);
  assert(state.hp < 1);

  const tooEarly = Object.assign(createPursuit(), { phase: 'escape', cooldown: .24, truckGap: 14 });
  stepPursuit(tooEarly, { firePressed: true }, DT);
  for (let tick = 0; tick < 40; tick += 1) stepPursuit(tooEarly, {}, DT);
  assert.equal(tooEarly.hits, 0);
});

test('both rescue lanes can restart the final chapter and still win after taking time to line up', () => {
  for (const side of [-1, 1]) {
    const state = createPursuit();
    playUntil(state, 'escape', next => next.phase === 'john' ? followBarrels(next) : ({
      boostPressed: Boolean(next.window?.open && next.window.side === side),
    }), 68);
    assert.equal(state.passSide, side);
    playUntil(state, 'lost', () => ({ steer: side }), 20);
    assert.equal(state.checkpoint, 'escape');

    restartCheckpoint(state);
    assert.equal(state.phase, 'escape');
    assert.equal(state.rescued, true);
    assert.equal(state.danger, 0);
    assert.equal(state.phaseTime, 0);
    assert.equal(state.cooldown, 0);
    assert.equal(state.lateralSpeed, 0);
    assert.deepEqual(state.shots, []);
    assert.deepEqual(state.events, []);

    for (let tick = 0; tick < 4 / DT; tick += 1) stepPursuit(state, { steer: side }, DT);
    assert.equal(state.phase, 'escape');
    assert(state.truckGap > 9);
    playUntil(state, 'won', next => ({
      steer: (next.truckX - next.playerX) * 1.6,
      fire: true,
    }), 16);
    assert.equal(state.hp, 0);
  }
});

test('the riderless dirt bike falls, slides into the truck wheels and is crushed once', () => {
  for (const side of [-1, 1]) {
    const state = createPursuit({skipIntro:true});
    playUntil(state, 'escape', next => next.phase === 'john' ? followBarrels(next) : ({
      boostPressed: Boolean(next.window?.open && next.window.side === side),
    }), 64);
    const bike = state.looseBike;
    assert.equal(bike.age, 0);
    assert.equal(bike.roll, 0);
    assert.equal(bike.x, state.johnX);
    assert.equal(bike.z, state.distance-state.johnGap);
    assert.equal(bike.speed, state.speed);
    assert(Math.abs(bike.x-state.playerX)>.8);

    const soundEvents = [];
    let slideTime, rearCleared = false;
    for (let tick=0; tick<3/DT; tick++) {
      stepPursuit(state, {boostPressed:tick===2, fire:true}, DT);
      if (state.events.includes('bikeDrop')) {
        assert(bike.roll>1.45);
        assert.equal(bike.axles, 0);
        slideTime = bike.age;
        soundEvents.push('drop');
      }
      if (state.events.includes('bikeCrush')) {
        assert(bike.age-slideTime>.32);
        assert.equal(bike.axles, 1);
        const yaw = state.truckYaw*Math.PI*24/180;
        const track = bike.wheelSide*TRUCK_HALF_TRACK;
        const wheelX = state.truckX+Math.sin(yaw)*TRUCK_AXLES[0]+Math.cos(yaw)*track;
        const wheelZ = state.distance-state.truckGap+Math.cos(yaw)*TRUCK_AXLES[0]-Math.sin(yaw)*track;
        assert(Math.abs(bike.x-wheelX)<.7);
        assert(Math.abs(bike.z-wheelZ)<.65);
        soundEvents.push('crush');
      }
      rearCleared ||= bike.axles===TRUCK_AXLES.length;
    }
    assert.deepEqual(soundEvents, ['drop','crush']);
    assert(rearCleared);
    assert.equal(state.looseBike, null);

    restartCheckpoint(state);
    assert.equal(state.looseBike.age, 0);
    assert.equal(state.looseBike.axles, 0);
    assert.notEqual(state.looseBike, bike);
  }
});
