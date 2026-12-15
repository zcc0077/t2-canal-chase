import { alignedWithTruck, createPursuit, stepPursuit, restartCheckpoint } from './pursuit.mjs';
import { createRenderer } from './render.mjs';
import { createSound } from './sound.mjs';
import { GATE_Z } from './canal.mjs';

const element = id => document.getElementById(id);
const canvas = element('world');
const renderer = createRenderer(canvas);
const sound = createSound();
const held = new Set();
const step = 1/120;
const touchInput = matchMedia('(pointer: coarse)').matches;
const boostPrompt = touchInput ? '点「加速」' : '按 Shift';
const firePrompt = touchInput ? '按住「开火」' : '按住空格';
const phaseInfo = {
  intro:['','T‑1000 · 冲入河道','卡车冲下排洪渠。落地后开始控制约翰。'],
  john:['01','约翰 · 逃离','左右转向，骑过发光油桶补油。'],
  handoff:['02','T‑800 · 接管','镜头升到高处，方向键继续控制。'],
  ledge:['02','T‑800 · 高处追击','撞开铁网门，沿两渠之间的隔堤驶到底。'+firePrompt+'可以继续削弱卡车。'],
  flight:['02','T‑800 · 飞入汇流口','保持方向，准备落地。'],
  pass:['03','T‑800 · 超越卡车','等卡车让出一侧，亮起时'+boostPrompt+'。'],
  rescue:['03','T‑800 · 接住约翰','靠近约翰，把他接上哈雷。'],
  escape:['04','双人 · 甩掉卡车','左右对准后方卡车，'+firePrompt+'持续攻击。'],
  blast:['04','双人 · 冲出桥下','卡车失控，驶离爆炸范围。'],
  won:['04','脱离追击','追逐结束。'],
  lost:['','追逐中断','从当前阶段重试。'],
};
const keys = new Map([
  ['KeyA','left'], ['ArrowLeft','left'], ['KeyD','right'], ['ArrowRight','right'],
  ['ShiftLeft','boost'], ['ShiftRight','boost'], ['Space','fire'],
]);
const hud = {
  group: element('hud'), telemetry: element('telemetry'), touch: element('touch'),
  code: element('phase-code'), name: element('phase-name'), objective: element('objective'),
  fuelLabel: element('fuel-label'), fuel: element('fuel-fill'), number: element('fuel-number'),
  hp: element('truck-fill'), hpNumber: element('truck-number'), speed: element('speed'), danger: element('danger'),
  cue: element('world-cue'), cueTag: element('cue-tag'), cueText: element('cue-text'), cueFill: element('cue-fill'),
};
const cover = element('cover');
const play = element('play');
const restart = element('restart');
const pause = element('pause');
const soundButton = element('sound');
const cabDialog = element('cab-dialog');
let resumeAfterCab = false;

let state = createPursuit();
let mode = 'ready';
let priorStamp = performance.now();
let elapsed = 0;
let boostPressed = false;
let firePressed = false;
let shownPhase = '';

function actionDown(action,key) {
  if (held.has(key)) return;
  held.add(key);
  if (action === 'boost') boostPressed = true;
  if (action === 'fire') firePressed = true;
}

function clearInput() {
  held.clear();
  boostPressed = false;
  firePressed = false;
}

function actionActive(action) {
  for (const key of held) {
    if (keys.get(key) === action || key === action) return true;
  }
  return false;
}

function begin() {
  clearInput();
  elapsed = 0;
  priorStamp = performance.now();
  mode = 'playing';
  shownPhase = '';
  cover.hidden = true;
  pause.disabled = false;
  pause.textContent = '暂停';
  drawHud();
  void sound.unlock();
}

function reset() {
  state = createPursuit();
  begin();
}

function showCover(kind) {
  mode = kind;
  clearInput();
  elapsed = 0;
  hud.touch.hidden = true;
  hud.cue.hidden = true;
  cover.hidden = false;
  cover.classList.add('is-centered');
  restart.hidden = kind === 'won';
  const content = {
    paused:['追逐暂停','暂停',phaseInfo[state.phase][2],'继续追逐'],
    lost:['追逐中断',state.failReason,'从当前阶段重试，继续完成救援。','从检查点重试'],
    won:['约翰已脱离追击','冲出河道', '用时 '+state.time.toFixed(1)+' 秒　·　油桶 '+state.pickups+'　·　命中 '+state.hits,'再跑一局'],
  }[kind];
  element('cover-kicker').textContent = content[0];
  element('cover-title').textContent = content[1];
  element('cover-detail').textContent = content[2];
  element('play-label').textContent = content[3];
  pause.disabled = kind !== 'paused';
  pause.textContent = kind === 'paused' ? '继续' : '暂停';
  if (kind !== 'won') sound.suspend();
}

function togglePause() {
  if (mode === 'playing') showCover('paused');
  else if (mode === 'paused') begin();
}

function primaryAction() {
  if (mode === 'paused') begin();
  else if (mode === 'lost') {
    restartCheckpoint(state);
    begin();
  } else reset();
}

play.addEventListener('click',primaryAction);
pause.addEventListener('click',togglePause);
restart.addEventListener('click',reset);
element('cab').addEventListener('click',()=>{
  resumeAfterCab = mode === 'playing';
  if (resumeAfterCab) showCover('paused');
  cabDialog.showModal();
});
element('cab-close').addEventListener('click',()=>cabDialog.close());
cabDialog.addEventListener('close',()=>{
  if (resumeAfterCab) begin();
  resumeAfterCab = false;
});
soundButton.addEventListener('click',()=>{
  const enabled = sound.toggle();
  soundButton.setAttribute('aria-pressed',String(enabled));
  soundButton.textContent = enabled ? '声音开' : '声音关';
});
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && mode === 'playing') showCover('paused');
});
window.addEventListener('blur',()=>{
  if (mode === 'playing') showCover('paused');
});
window.addEventListener('keydown',event=>{
  if (cabDialog.open || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === 'Escape' || event.code === 'KeyP') {
    if (!event.repeat) togglePause();
    return;
  }
  if (event.code === 'Enter' && mode !== 'playing' && event.target.tagName !== 'BUTTON') {
    event.preventDefault();
    if (!event.repeat) primaryAction();
    return;
  }
  const action = keys.get(event.code);
  if (!action || mode !== 'playing') return;
  event.preventDefault();
  if (!event.repeat) actionDown(action,event.code);
});
window.addEventListener('keyup',event=>held.delete(event.code));
for (const name of ['left','right','boost','fire']) {
  const button=element(name);
  button.addEventListener('pointerdown',event=>{
    if (mode !== 'playing') return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    actionDown(name,name);
  });
  for (const phase of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(phase,()=>held.delete(name));
  }
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function showCue(tag, text, progress = 1, open = false) {
  hud.cue.hidden = false;
  hud.cue.classList.toggle('open',open);
  setText(hud.cueTag,tag);
  setText(hud.cueText,text);
  hud.cueFill.style.transform = 'scaleX('+progress+')';
}

function drawHud() {
  const phase = state.phase;
  if (shownPhase !== phase) {
    const [number,name,hint] = phaseInfo[phase];
    overlayPhase(phase,number,name,hint);
  }
  if (phase === 'intro') {
    hud.cue.hidden = true;
    return;
  }
  const john = state.rider === 'john';
  const reserve = john ? state.fuel : 1-state.danger;
  setText(hud.fuelLabel,john ? '油量' : '安全');
  hud.fuel.parentElement.parentElement.classList.toggle('low',reserve < .24);
  hud.fuel.style.transform = 'scaleX('+reserve+')';
  hud.hp.style.transform = 'scaleX('+state.hp+')';
  setText(hud.number,String(Math.round(reserve*100)));
  setText(hud.hpNumber,String(Math.round(state.hp*100)));
  setText(hud.speed,String(Math.round(state.speed*3.6)).padStart(2,'0'));
  const warning = state.danger > .35;
  const aligned = phase === 'escape' && alignedWithTruck(state);
  hud.danger.classList.toggle('aligned',aligned && !warning);
  setText(hud.danger,warning ? '卡车逼近' : aligned ? '已对准卡车' : '');

  if (state.message && (phase !== 'pass' || !state.window?.open)) {
    showCue('注意',state.message,state.messageTime/.85);
  } else if (phase === 'handoff') {
    showCue('控制交接', '切到高处的 T‑800', state.phaseProgress);
  } else if (phase === 'ledge' && state.distance >= GATE_Z-26 && state.gateOpenedAt === null) {
    showCue('前方铁网门', '沿隔堤正面冲开', Math.max(0, 1-(GATE_Z-state.distance)/26));
  } else if (phase === 'ledge' && state.ledgeRemaining < 35) {
    showCue('隔堤尽头', '从两渠之间飞入汇流口', state.phaseProgress);
  } else if (phase === 'pass' && state.window) {
    const {side,open,progress,opens,closes} = state.window;
    const direction = side<0 ? '左侧' : '右侧';
    const remaining = open ? (closes-progress)/(closes-opens) : progress < opens ? progress/opens : 1;
    showCue(open ? direction+'空档' : '观察卡车摆向',open ? '现在'+boostPrompt : '准备从'+direction+'越过',remaining,open);
  } else if (phase === 'pass' && state.passSide) {
    showCue('加速越过', '从'+(state.passSide<0?'左':'右')+'侧通过', state.phaseProgress, true);
  } else if (phase === 'rescue') {
    showCue('并行接人','正在接上约翰',state.phaseProgress,true);
  } else if (phase === 'escape' && state.phaseTime < 2.3) {
    showCue('约翰已上车',firePrompt+'，攻击后方卡车', 1-state.phaseTime/2.3,true);
  } else if (phase === 'blast') {
    showCue('卡车失控','冲出桥下',state.phaseProgress,true);
  } else {
    hud.cue.hidden = true;
  }
}

function overlayPhase(phase, number, name, hint) {
  canvas.dataset.phase = phase;
  const intro = phase === 'intro';
  for (const item of [hud.group,hud.telemetry,hud.touch]) item.hidden = intro;
  setText(hud.code,number);
  setText(hud.name,name);
  setText(hud.objective,hint);
  element('fire').hidden = !['ledge','escape'].includes(phase);
  element('boost').hidden = !['pass','escape'].includes(phase);
  shownPhase = phase;
}

function tick(stamp) {
  const dt = Math.min(.08,Math.max(0,(stamp-priorStamp)/1000));
  priorStamp = stamp;
  if (mode === 'playing') {
    elapsed += dt;
    while (elapsed >= step) {
      const steer = Number(actionActive('right')) - Number(actionActive('left'));
      stepPursuit(state,{steer, boostPressed, firePressed, fire:actionActive('fire')},step);
      boostPressed = false;
      firePressed = false;
      elapsed -= step;
      for (const event of state.events) sound.play(event);
      if (state.phase === 'lost' || state.phase === 'won') {
        drawHud();
        showCover(state.phase);
        break;
      }
    }
    sound.update(state,dt);
    if (mode === 'playing') drawHud();
  }
  renderer.render(state,dt,stamp,mode==='ready');
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
