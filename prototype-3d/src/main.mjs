import { createSound } from '../../src/sound.mjs';
import { alignment, createRun, stepRun } from './action.mjs';
import { createView } from './world.mjs';

const el = id => document.getElementById(id);
const keys = new Map([
  ['KeyA','left'],['ArrowLeft','left'],['KeyD','right'],['ArrowRight','right'],
  ['KeyW','throttle'],['ArrowUp','throttle'],['KeyS','brake'],['ArrowDown','brake'],
  ['Space','grab'],
]);
const step=1/120;
const touch=matchMedia('(pointer: coarse)').matches;
const sound=createSound();
const canvas=el('world'), cover=el('cover'), play=el('play'), reset=el('reset');
const pressed=new Map();
let view, state=createRun(), mode='loading', edge=false, prior=performance.now(), carry=0;

function unpack() {
  const embedded=el('models')?.textContent;
  if (!embedded) throw new Error('缺少 3D 资源，请打开构建好的单文件版。');
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(embedded.trim()).buffer;
  return Uint8Array.from(atob(embedded.trim()), character=>character.charCodeAt(0)).buffer;
}

async function boot() {
  try {
    view=await createView(canvas,unpack());
    view.render(state,0,true);
    canvas.dataset.phase='ready';
    mode='ready';
    play.disabled=false;
    play.textContent='开始接应';
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    canvas.dataset.phase='error';
    el('title').textContent='无法打开 3D 样片';
    el('brief').textContent='请用支持 WebGL 2 的浏览器打开完整的单文件版。';
    play.textContent='加载失败';
  }
}
void boot();

function clear() {
  pressed.clear();
  edge=false;
}

function start() {
  if (!view) return;
  const resuming=mode==='paused';
  if (!resuming) state=createRun();
  clear();
  carry=0;
  prior=performance.now();
  mode='playing';
  cover.hidden=true;
  el('status').hidden=false;
  el('speed').hidden=false;
  el('touch').hidden=!touch;
  reset.disabled=false;
  void sound.unlock();
  hud();
}

function panel(name) {
  if (mode!== 'playing') return;
  clear();
  mode=name;
  cover.hidden=false;
  el('touch').hidden=true;
  const outcomes={
    done:['接应完成','约翰已上车','空车留在了卡车后方。','再跑一遍'],
    paused:['追逐暂停','暂停','继续接应或按 R 从头再跑。','继续'],
    missed:['时机已过','重新追上约翰','靠近后与越野车并排，再按空格接人。','重试'],
  };
  const [eyebrow,title,brief,label]=outcomes[name];
  el('eyebrow').textContent=eyebrow;
  el('title').textContent=title;
  el('brief').textContent=brief;
  play.textContent=label;
  sound.suspend();
}

function markSound() {
  el('sound').setAttribute('aria-pressed',String(sound.toggle()));
  el('sound').textContent=el('sound').getAttribute('aria-pressed')==='true' ? '声音开' : '声音关';
}

function beginInput(id,action) {
  if (pressed.has(id)) return;
  pressed.set(id,action);
  if (action==='grab') edge=true;
}

function active(action) {
  for(const value of pressed.values()) if (value===action) return true;
  return false;
}

play.addEventListener('click',start);
reset.addEventListener('click',()=>{
  mode='ready'; start();
});
el('sound').addEventListener('click',markSound);
window.addEventListener('keydown',event=>{
  if (!view || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.code==='Escape' && !event.repeat) {
    if (mode==='playing') panel('paused');
    else if (mode==='paused') start();
    return;
  }
  if (event.code==='KeyR' && !event.repeat) {
    mode='ready'; start(); return;
  }
  if (mode!=='playing' || !keys.has(event.code)) return;
  event.preventDefault();
  beginInput(event.code,keys.get(event.code));
});
window.addEventListener('keyup',event=>pressed.delete(event.code));
window.addEventListener('blur',clear);
document.addEventListener('visibilitychange',()=>{if(document.hidden) panel('paused');});
for(const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('pointerdown',event=>{
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    beginInput(event.pointerId,button.dataset.action);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']) {
    button.addEventListener(type,event=>pressed.delete(event.pointerId));
  }
}

function setText(node,value) {
  if(node.textContent!==value) node.textContent=value;
}

const names={
  approach:'并排接应',transfer:'约翰正在换车',skid:'空车滑入车轮下',escape:'带约翰驶离',done:'接应完成',missed:'时机已过',
};

function hud() {
  canvas.dataset.phase=state.phase;
  const info=alignment(state);
  const ready=state.phase==='approach' && info.ready;
  el('status').toggleAttribute('data-ready',ready);
  el('grab').classList.toggle('ready',ready);
  el('grab').hidden=state.phase!=='approach';
  const impact=state.phase==='skid' && state.truck.axles>0;
  setText(el('phase'),impact ? '卡车碾过越野车' : names[state.phase]);
  let line=state.phase==='transfer' ? '保持并排，接住约翰' : '继续转向驶离';
  if (state.phase==='approach') {
    if (ready) line=touch ? '已并排 · 点「接人」' : '已并排 · 按空格接人';
    else if (info.separation>1.41) line=touch ? '向左靠近约翰' : '按 A 向左靠近约翰';
    else if (info.gap>.72) line=touch ? '加速追到并排' : '按 W 追到并排';
    else line=touch ? '减速与约翰并排' : '按 S 减速并排';
  }
  setText(el('instruction'),line);
  el('gap').hidden=state.phase!=='approach';
  setText(el('gap-number'),Math.abs(info.gap).toFixed(1)+' M');
  setText(el('speed-number'),String(Math.round(state.harley.speed*3.6)).padStart(2,'0'));
}

function playEvent(event) {
  if (event==='tandem') sound.play('hit');
  else if(event==='miss' || event==='bikeDrop' || event==='bikeCrush') sound.play(event);
}

function frame(now) {
  const dt=Math.min(.07,(now-prior)/1000);
  prior=now;
  if (mode==='playing') {
    carry+=dt;
    while(carry>=step) {
      stepRun(state,{
        steer:Number(active('right'))-Number(active('left')),throttle:active('throttle'),
        brake:active('brake'),grab:edge,
      },step);
      edge=false;
      carry-=step;
      state.events.forEach(playEvent);
    }
    sound.update({
      time:state.time,phase:state.phase==='approach' ? 'rescue' : 'escape',
      phaseTime:state.phaseTime,speed:state.harley.speed,
    });
    hud();
    if(state.phase==='done' || state.phase==='missed') panel(state.phase);
  }
  view.render(state,Math.max(0,dt),mode==='ready');
  requestAnimationFrame(frame);
}
