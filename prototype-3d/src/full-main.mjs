import { alignedWithTruck } from '../../src/pursuit.mjs';
import { createSound } from '../../src/sound.mjs';
import { createChase, retryChase, stepChase } from './full-state.mjs';
import { createFullView } from './full-view.mjs';

const el=id=>document.getElementById(id);
const keys=new Map([
  ['KeyA','left'],['ArrowLeft','left'],['KeyD','right'],['ArrowRight','right'],
  ['ShiftLeft','boost'],['ShiftRight','boost'],['Space','fire'],
]);
const canvas=el('world'), cover=el('cover'), play=el('play'), pause=el('pause');
const status=el('status'), touch=matchMedia('(pointer: coarse)').matches;
const sound=createSound();
const pressed=new Map();
const dt=1/120;
const phaseNames={
  intro:'卡车冲入河道',john:'约翰 · 逃离',handoff:'T‑800 · 接管',ledge:'T‑800 · 隔堤追击',
  flight:'飞入汇流口',pass:'越过卡车',rescue:'接住约翰',escape:'带约翰冲出去',
  blast:'卡车失控',won:'脱离追击',lost:'追逐中断',
};
let mode='loading', chase=createChase(), world;
let last=performance.now(), accumulator=0, boostPressed=false, firePressed=false;

function embeddedModel() {
  const encoded=el('models').textContent.trim();
  return Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded).buffer :
    Uint8Array.from(atob(encoded),char=>char.charCodeAt(0)).buffer;
}

async function load() {
  try {
    world=await createFullView(canvas,embeddedModel());
    world.render(chase,0,true);
    play.disabled=false;
    play.textContent='开始追逐';
    canvas.dataset.phase='ready';
    mode='ready';
    requestAnimationFrame(frame);
  } catch(error) {
    canvas.dataset.phase='error';
    console.error(error);
    el('title').textContent='无法打开 3D 追逐';
    el('brief').textContent='请用支持 WebGL 2 的浏览器打开完整的单文件版。';
    play.textContent='加载失败';
  }
}
void load();

function clear() {
  pressed.clear();
  boostPressed=false;
  firePressed=false;
}

function begin() {
  if(!world) return;
  if(mode==='lost') retryChase(chase);
  else if(mode!=='paused') chase=createChase();
  clear();
  accumulator=0;
  last=performance.now();
  mode='playing';
  cover.hidden=true;
  pause.disabled=false;
  pause.textContent='暂停';
  el('reset').disabled=false;
  void sound.unlock();
  hud();
}

function reset() {
  mode='ready';
  begin();
}

function panel(name) {
  mode=name;
  clear();
  cover.hidden=false;
  el('touch').hidden=true;
  pause.textContent=name==='paused' ? '继续' : '暂停';
  pause.disabled=name!=='paused';
  const options={
    won:['追逐完成','约翰已脱离追击','卡车留在了桥下。','再跑一遍'],
    lost:['追逐中断',chase.run.failReason,'从最近的检查点继续。','从检查点重试'],
    paused:['追逐暂停','暂停','继续当前追逐，或按 R 从头再跑。','继续'],
  };
  const [eyebrow,title,brief,label]=options[name];
  el('eyebrow').textContent=eyebrow;
  el('title').textContent=title;
  el('brief').textContent=brief;
  play.textContent=label;
  sound.suspend();
}

function togglePause() {
  if(mode==='playing') panel('paused');
  else if(mode==='paused') begin();
}

function press(key,action) {
  if(pressed.has(key)) return;
  pressed.set(key,action);
  if (action==='fire') firePressed=true;
  if (action==='boost') boostPressed=true;
}

function active(action) {
  for(const value of pressed.values()) if(value===action) return true;
  return false;
}

play.addEventListener('click',begin);
el('reset').addEventListener('click',reset);
pause.addEventListener('click',togglePause);
el('sound').addEventListener('click',()=>{
  const on=sound.toggle();
  el('sound').setAttribute('aria-pressed',on);
  el('sound').textContent=on ? '声音开' : '声音关';
});
window.addEventListener('keydown',event=>{
  if(!world || event.altKey || event.metaKey || event.ctrlKey) return;
  if(event.code==='Escape' && !event.repeat) {togglePause();return;}
  if(event.code==='KeyR' && !event.repeat) {reset();return;}
  if(mode!=='playing' || !keys.has(event.code)) return;
  event.preventDefault();
  press(event.code,keys.get(event.code));
});
window.addEventListener('keyup',event=>pressed.delete(event.code));
window.addEventListener('blur',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='playing') panel('paused');});
for(const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('pointerdown',event=>{
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    press(event.pointerId,button.dataset.action);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(type,event=>pressed.delete(event.pointerId));
  }
}

function text(node,value) {
  if(node.textContent!==value) node.textContent=value;
}

function hud() {
  const state=chase.run;
  const phase=state.phase;
  canvas.dataset.phase=phase;
  status.hidden=phase==='intro';
  el('speed').hidden=phase==='intro';
  el('touch').hidden=!touch||phase==='intro';
  const rescueReady=phase==='rescue' && state.grabAt===null && state.phaseTime>=.85;
  const passReady=phase==='pass' && Boolean(state.window?.open);
  const ready=rescueReady||passReady||phase==='escape'&&alignedWithTruck(state);
  status.toggleAttribute('data-ready',ready);
  text(el('phase'),phaseNames[phase]);
  let hint='';
  if(phase==='john') hint='找发光油桶续油，甩开卡车';
  else if(phase==='handoff') hint=state.rider==='john' ? '继续沿渠逃离' : '镜头正移到隔堤';
  else if(phase==='ledge') hint=state.ledgeRemaining<33 ? '稳住方向，从隔堤尽头飞下去' :
    state.gateOpenedAt===null && state.ledgeRemaining<66 ? '沿隔堤冲开铁网门' : (touch?'按住「开火」削弱卡车':'按住空格削弱卡车');
  else if(phase==='flight') hint='从两渠汇流口落地';
  else if(phase==='pass') {
    const side=state.window?.side??state.passSide;
    const lane=side<0?'左':'右';
    hint=state.passSide ? '从'+lane+'侧超过卡车' : passReady ?
      lane+'侧让开了 · '+(touch?'点「加速」':'按 Shift') : '等卡车让出'+lane+'侧空档';
  } else if(phase==='rescue') hint=state.grabAt!==null ? '把约翰拉到哈雷前座' : rescueReady ?
    (touch?'已并排 · 点「接人」':'已并排 · 按空格接人') : '靠到约翰身边';
  else if(phase==='escape') hint=state.looseBike && state.looseBike.axles<3 ? '空车滑进卡车轮迹' :
    ready ? (touch?'已对准 · 按住「开火」':'已对准 · 按住空格开火') : '左右调整，对准后方卡车';
  else if(phase==='blast') hint='离开桥洞';
  if(state.message && !passReady && !rescueReady) hint=state.message;
  text(el('instruction'),hint);
  const isJohn=state.rider==='john';
  el('power').hidden=!isJohn && !['pass','escape'].includes(phase);
  const reserve=isJohn?state.fuel:1-state.danger;
  text(el('power-label'),isJohn?'油量':'安全');
  el('power-fill').style.transform='scaleX('+reserve+')';
  text(el('power-value'),String(Math.round(reserve*100)));
  el('damage-fill').style.transform='scaleX('+state.hp+')';
  text(el('damage-value'),String(Math.round(state.hp*100)));
  text(el('speed-number'),String(Math.round(state.speed*3.6)).padStart(2,'0'));
  el('boost').hidden=!['pass','escape'].includes(phase);
  el('boost').classList.toggle('ready',passReady);
  el('fire').hidden=!['ledge','rescue','escape'].includes(phase);
  el('fire').classList.toggle('ready',rescueReady);
  text(el('fire'),phase==='rescue'?'接人':'开火');
}

function handleEvent(event) {
  if(event==='roofStrike') sound.play('gate');
  else if(event==='tandem') sound.play('hit');
  else sound.play(event);
}

function frame(now) {
  const elapsed=Math.max(0,Math.min(.075,(now-last)/1000));
  last=now;
  if(mode==='playing') {
    accumulator+=elapsed;
    while(accumulator>=dt) {
      stepChase(chase,{
        steer:Number(active('right'))-Number(active('left')),
        fire:active('fire'),firePressed,boostPressed,
      },dt);
      accumulator-=dt;
      firePressed=false;
      boostPressed=false;
      chase.run.events.forEach(handleEvent);
      if(chase.run.phase==='lost'||chase.run.phase==='won') {
        hud();
        panel(chase.run.phase);
        break;
      }
    }
    if(mode==='playing') {
      sound.update(chase.run);
      hud();
    }
  }
  world.render(chase,elapsed,mode==='ready');
  requestAnimationFrame(frame);
}
