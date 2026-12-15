import * as T from 'three';
import { BANK_HEIGHT, BRIDGE_DEPTH, JUNCTION_Z, LOW_OVERPASS_Z, bridgeOnRoute, dividerRiderX, firstBridgeFrom } from '../../src/canal.mjs';
import { FLIGHT_CONTACT_PROGRESS, TRUCK_EXPLOSION_TIME } from '../../src/pursuit.mjs';
import { mix, smooth } from './action.mjs';
import { createEntry, ENTRY_END, ENTRY_LAND } from './entry-scene.mjs';
import { createCourse } from './full-course.mjs';
import { createRiders } from './rig.mjs';
import { createShotgun, updateShotgun } from './chase-shotgun.mjs';
import { blobTexture, contact, createStage, effects, loadModels } from './world.mjs';

const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
const v = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
const noise = x => {
  const n=Math.sin(x*91.57+1.35)*42758.421;
  return n-Math.floor(n);
};

export function frameJohnChase(eye,aim,john,truckX,truckS,aspect) {
  const narrow=aspect<.86;
  const setback=narrow ? 14.3+Math.max(0,.53-aspect)*12 : 12.1;
  const height=narrow ? 8.35+Math.max(0,.46-aspect)*8 : 8.1;
  const shoulder=clamp(4.35+truckX*.46,2.85,6.15);
  const gap=Math.max(0,john.s-truckS);
  eye.set(shoulder,height,-truckS+setback);

  // Frame both vehicles by their bearings, since the truck is much closer to the eye.
  const truckBearing=Math.atan2(truckX-shoulder,setback);
  const bikeBearing=Math.atan2(john.x-shoulder,setback+gap);
  const direction=mix(truckBearing,bikeBearing,.36);
  const lookDistance=setback+gap*.42;
  aim.set(shoulder+Math.tan(direction)*lookDistance,height-.42*lookDistance,eye.z-lookDistance);
  // Keep enough horizontal coverage for the tow bed on narrow displays.
  return narrow ? clamp(2*Math.atan(Math.tan(.337)/aspect)*180/Math.PI,57,83) : 49;
}

function controllers(get,prefix,truck=false) {
  const names=truck ? ['F','M','R'].flatMap(end=>['L','R'].map(side=>end+'_'+side)) : ['F','R'];
  const wheels=names.map(name=>get(prefix+'_Wheel_'+name));
  const pivots=truck ? ['L','R'].map(side=>get(prefix+'_Steer_'+side)) : [get(prefix+'_Steer')];
  const radii=truck ? [.49,.49,.49,.49,.49,.49] : prefix==='XR' ? [.328,.300] : [.333,.329];
  return {
    wheels,
    pose(travel,heading) {
      wheels.forEach((wheel,i)=>{wheel.rotation.x=-travel/radii[i];});
      pivots.forEach(pivot=>{pivot.rotation.y=heading;});
    },
  };
}

function setBike(model,{x,s,height=0,roll=0,yaw=0,pitch=0,fallen=false}) {
  const lean=Math.abs(Math.sin(roll));
  const lift=fallen ? Math.max(.052*lean,.353*lean-.996*Math.cos(roll)) : .059*lean;
  const clearance=Math.abs(Math.sin(pitch))*.82;
  model.position.set(x,Math.max(height,clearance)+lift,-s);
  model.rotation.set(pitch,yaw,roll,'YXZ');
}

function particles(scene) {
  const tracerMaterial=new T.LineBasicMaterial({color:0xffc877,transparent:true,opacity:0});
  const tracerGeo=new T.BufferGeometry();
  tracerGeo.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(6),3));
  const tracer=new T.Line(tracerGeo,tracerMaterial);
  tracer.frustumCulled=false;
  scene.add(tracer);
  const flash=new T.PointLight(0xffab56,0,4,2);
  scene.add(flash);
  const chipGeometry=new T.BoxGeometry(.39,.05,.23);
  const chips=Array.from({length:18},(_,i)=>{
    const part=new T.Mesh(chipGeometry,new T.MeshStandardMaterial({
      color:i%3 ? 0x263341 : 0xbab09f,metalness:.4,roughness:.52,
    }));
    part.visible=false;
    scene.add(part);
    return part;
  });
  return (chase,latest,muzzleAnchor,launch)=>{
    const state=chase.run;
    tracer.visible=Boolean(latest && latest.age<.115);
    flash.intensity=0;
    if (tracer.visible) {
      const muzzle=muzzleAnchor.getWorldPosition(v());
      const target=v(latest.targetX,.85,-latest.targetZ);
      const start=muzzle.clone().lerp(target,Math.min(.8,latest.age*5.3));
      const end=muzzle.clone().lerp(target,Math.min(.93,latest.age*5.3+.16));
      const data=tracerGeo.attributes.position;
      data.setXYZ(0,start.x,start.y,start.z);
      data.setXYZ(1,end.x,end.y,end.z);
      data.needsUpdate=true;
      tracerMaterial.opacity=(1-latest.age/.115)*.8;
      flash.position.copy(muzzle);
      flash.intensity=130*(1-latest.age/.115);
    }
    const roof=chase.roofSource;
    for(const [i,chip] of chips.entries()) {
      const roofAge=roof ? state.time-chase.roofAt-i*.012 : 2;
      const landing=launch!==null && state.time-launch<.5;
      const age=landing ? state.time-launch-i*.018 : roofAge;
      chip.visible=age>=0 && age<(landing ? .42 : 1.21);
      if (!chip.visible) continue;
      const f=landing ? Math.max(0,age*(1+noise(i)*3)-age*age*9) : Math.max(.07,3.09+age*(.1+noise(i)*2)-age*age*5.2);
      chip.position.set((landing ? state.playerX : roof.x)+(noise(i*7)-.5)*age*(landing ? 4 : 8),
        f, (landing ? -state.distance+4*age : -roof.s-age*(4+noise(i*8)*10)));
      chip.rotation.set(i+age*11,i*3+age*16,i*2);
      chip.scale.setScalar((landing ? .32 : .78)+noise(i*7)*.45);
    }
  };
}

function clearBridge(point,temporary,padding,margin=0) {
  const at=-point.z;
  function clearance(start,length,height) {
    const distance=Math.max(0,start-at-margin,at-start-length-margin);
    const under=1-smooth(distance/padding);
    point.y=mix(point.y,Math.min(point.y,height),under);
  }
  clearance(LOW_OVERPASS_Z,3.25,2.74);
  const regular=firstBridgeFrom(at-BRIDGE_DEPTH-padding-margin);
  if(bridgeOnRoute(regular)) clearance(regular,BRIDGE_DEPTH,4.13);
  if(Number.isFinite(temporary)) clearance(temporary,BRIDGE_DEPTH,4.13);
}

export async function createFullView(canvas,buffer) {
  const {renderer,scene,background,sun}=createStage(canvas,{daylight:.83});
  scene.fog.density=.0075;
  background.scale.setScalar(.69);
  const course=createCourse(scene,renderer);
  const entry=createEntry(scene);
  const models=await loadModels(buffer);
  const get=name=>models.get(name);
  const [xr,harley,damaged,intact,john,t800]=models.mount(scene,['XR100R','FatBoy','Truck','TruckIntact','John','T800']);
  const xrRoll=controllers(get,'XR');
  const hRoll=controllers(get,'Harley');
  const damagedRoll=controllers(get,'Truck',true);
  const intactRoll=controllers(get,'TruckIntact',true);
  const body=get('Truck_Body');
  const grille=get('TruckIntact_Grille');
  const bentGrille=get('TruckIntact_GrilleBent');
  const fender=get('XR_Fender_F');
  const ride=createRiders(john,t800,xr,harley);
  const gun=createShotgun(get('T800_Hand_L'));
  const muzzle=gun.getObjectByName('ChaseShotgunTip');
  const camera=new T.PerspectiveCamera(50,1,.12,410);
  const eye=v(), aim=v(), focus=v();
  const shadows=blobTexture(renderer);
  const modelShadows=[contact(scene,shadows,1.2,2.35,.65),contact(scene,shadows,1.48,2.8,.65),
    contact(scene,shadows,3.18,7.45,.67)];
  const truckShadows=Array.from({length:6},()=>contact(scene,shadows,.58,.64,.75));
  const showCrashDust=effects(scene,renderer);
  const showParticles=particles(scene);
  const crashStartEye=v(), crashStartFocus=v();
  let beforeTime=-1, beforeAnchor=0, beforePhase='', previousPose='';
  let previousHarleyS=0, previousTruckS=0, crashSide=1, crashStartFov=48;
  let landingAt=null, blendFov=48;
  let travel=[0,0,0], oldS=null;

  function resize() {
    const w=Math.max(1,canvas.clientWidth), h=Math.max(1,canvas.clientHeight);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  await renderer.compileAsync(scene,camera);

  function render(chase,dt,idle=false) {
    const state=chase.run;
    const reset=beforeTime<0 || state.time<beforeTime;
    const phase=state.phase==='lost' ? previousPose || 'john' : state.phase;
    if (state.phase!=='lost') previousPose=state.phase;
    if (reset) {
      landingAt=null;
      travel=[0,0,0];
      oldS=null;
    }
    const t=state.phaseTime;
    const s=state.distance;
    const along=state.lateralSpeed;
    const pX=state.playerX;
    const roof=chase.roofAt!==null;
    const wreck=state.looseBike;
    const skid=Boolean(wreck);
    const flight=phase==='flight';
    const riderOnBank=phase==='ledge'||phase==='handoff'||phase==='john';
    const intro=phase==='intro';
    const runningJohn=phase==='john'||phase==='handoff';
    const afterRescue=state.rescued || ['escape','blast','won'].includes(phase);
    const grabTime=state.grabAt===null ? 0 : clamp(t-state.grabAt,0,1.34);
    let truckX=state.truckX, truckS=s-state.truckGap;
    let truckY=0, truckYaw=-state.truckYaw*24*Math.PI/180, truckPitch=0, truckRoll=0;
    const h={x:pX,s,height:0,roll:-state.lean*.29,yaw:-Math.atan2(along,Math.max(15,state.speed)),pitch:0};
    const j={x:state.johnX,s:s-state.johnGap,height:0,roll:0,yaw:0,pitch:0};

    if (runningJohn) {
      j.x=pX; j.s=s; j.roll=-state.lean*.29; j.yaw=h.yaw;
      h.x=dividerRiderX(state.supportDistance,state.supportX);
      h.s=state.supportDistance;
      h.height=BANK_HEIGHT;
      h.roll=-state.supportLean*.27;
      h.yaw=-Math.atan2(state.supportLateralSpeed*.45,state.supportSpeed);
    } else if (phase==='ledge') {
      h.x=dividerRiderX(s,pX);
      h.height=BANK_HEIGHT;
      h.roll=-state.lean*.23;
    } else if (flight) {
      const p=state.phaseProgress;
      const fall=clamp(p/FLIGHT_CONTACT_PROGRESS,0,1);
      const off=smooth((p-.22)/.71);
      h.x=mix(dividerRiderX(JUNCTION_Z,0),pX,off);
      h.height=BANK_HEIGHT*(1-fall*fall)+.38*Math.sin(fall*Math.PI);
      h.pitch=.12*(1-smooth(p/.38))-.17*smooth((p-.45)/.38)*(1-smooth((p-.91)/.09));
      h.roll=-state.lean*.27*off;
      h.yaw=Math.atan2(13.15-pX,41)*Math.sin(off*Math.PI)-Math.atan2(along,25)*off;
      if (fall>=1 && landingAt===null) landingAt=state.time;
    }
    if (skid) {
      const elapsed=wreck.hitAt===null ? 0 : wreck.age-wreck.hitAt;
      j.x=wreck.x-(wreck.axles===3 ? (wreck.fallSide||1)*-.28*smooth(elapsed/.45) : 0);
      j.s=wreck.z;
      j.roll=-wreck.roll*wreck.fallSide*(1-.14*Math.sin(Math.PI*smooth(elapsed/.38)));
      j.yaw=-wreck.fallSide*(.25*(wreck.roll/1.51)+.15*smooth(elapsed/.32));
      j.fallen=true;
    }
    if (intro) {
      const model=entry.pose(idle ? .27 : t);
      truckX=model.x;truckS=-model.z;truckY=model.y;truckYaw=model.yaw;truckPitch=model.pitch;truckRoll=model.roll;
    }
    const crash=chase.crash;
    if (crash && (phase==='blast'||phase==='won')) {
      const contact=clamp(t/TRUCK_EXPLOSION_TIME,0,1);
      const fin=phase==='won' ? 1 : contact;
      truckS=mix(crash.s,crash.impactS,fin);
      truckX=mix(crash.x,0,smooth(fin));
      truckYaw=mix(-crash.yaw*24*Math.PI/180,-.045,smooth(fin));
      const struck=phase==='won' ? 1 : smooth((t-.24)/.42);
      const settle=phase==='won' ? 1 : smooth((t-.82)/.74);
      truckPitch=-mix(.24,.13,settle)*struck;
      truckRoll=-mix(.17,.105,settle)*struck;
      truckY=2.75*Math.sin(-truckPitch)+1.03*Math.sin(-truckRoll);
    }

    const liveTruck=roof ? damaged : intact;
    const rigTruck=roof ? damagedRoll : intactRoll;
    damaged.visible=roof;
    intact.visible=!roof;
    grille.visible=intro && t<ENTRY_LAND;
    bentGrille.visible=!grille.visible;
    liveTruck.position.set(truckX,truckY,-truckS);
    liveTruck.rotation.set(truckPitch,truckYaw,truckRoll,'YXZ');

    const current=[j.s,h.s,truckS];
    if (!oldS || reset) oldS=current;
    travel.forEach((value,i)=>{travel[i]=value+clamp(current[i]-oldS[i],0,2.7);});
    oldS=current;
    if (intro) travel[2]=entry.pose(idle ? .27 : t).travel;
    rigTruck.pose(travel[2],intro ? 0 : -state.truckSteer*.49);
    const lastHit=chase.tandem.at(-1);
    const sinceBump=lastHit ? state.time-lastHit.age : 1;
    const bounce=sinceBump<.24 ? Math.sin(Math.PI*sinceBump/.24) : 0;
    body.rotation.set(-bounce*.014,0,-bounce*.019);
    body.position.y=.042*bounce;

    setBike(xr,j); setBike(harley,h);
    xr.visible=!intro&&(!afterRescue||skid);
    john.visible=!intro;
    harley.visible=!intro;
    t800.visible=!intro;
    fender.visible=!skid||wreck.axles===0;
    const xrSteer=skid ? -wreck.fallSide*(.32*smooth(wreck.age/.67)+.34*(wreck.axles>0))
      : runningJohn ? -state.steer*.105 : 0;
    const harleySteer=runningJohn ? h.roll*.22 : -state.steer*.105;
    xrRoll.pose(travel[0],xrSteer);
    hRoll.pose(travel[1],harleySteer);

    const {aim:action,latest}=updateShotgun(gun,harley,state,phase,intro);
    if(!intro) {
      ride({phase:afterRescue ? 'escape' : phase==='rescue' && state.grabAt!==null ? 'transfer' : 'approach',
        phaseTime:grabTime},{side:state.passSide||1,aim:action});
    }
    modelShadows[0].visible=xr.visible;
    modelShadows[1].visible=harley.visible&&!riderOnBank&&h.height<.8;
    modelShadows[2].visible=truckY<1.7;
    for(const [i,model] of [xr,harley,liveTruck].entries()) {
      modelShadows[i].position.x=model.position.x;
      modelShadows[i].position.z=model.position.z;
    }
    rigTruck.wheels.forEach((wheel,i)=>{
      const center=wheel.getWorldPosition(v());
      const sh=truckShadows[i];
      sh.visible=center.y<.67;
      sh.position.set(center.x,.011,center.z);
    });
    course.update(state);
    const fireOrigin=crash ? v(truckX,.08,-truckS-1) : null;
    course.blast(state,fireOrigin);
    entry.update(intro ? (idle ? .27 : t) : ENTRY_END);
    showCrashDust({...state,phaseTime:wreck?.age||0,skid:wreck ? {
      hits:chase.tandem,drop:wreck.roll>1.42,when:wreck.hitAt,
    }:null,xr:j});
    showParticles(chase,latest,muzzle,landingAt);

    const narrow=camera.aspect<.86;
    let anchor=s, fov=narrow ? 66 : 48;
    let travelDelta=null;
    if (intro) {
      const shot=entry.camera(idle ? .27 : t);
      eye.fromArray(shot.position);
      aim.fromArray(shot.target);
      fov=shot.fov+(narrow ? 13+8*smooth((t-2.38)/.38)*(1-smooth((t-3.42)/.36)) : 0);
      anchor=0;
    } else if(runningJohn) {
      const blend=phase==='handoff' ? state.ledgeBlend : 0;
      const lookPull=phase==='handoff' ? smooth(blend/.78) : 0;
      anchor=mix(truckS,h.s,blend);
      fov=mix(frameJohnChase(eye,aim,j,truckX,truckS,camera.aspect),fov,blend);
      eye.set(mix(eye.x,h.x-2.65,blend),mix(eye.y,10.0,lookPull),mix(eye.z,-h.s+7.7,blend));
      aim.set(mix(aim.x,h.x-.45,blend),mix(aim.y,BANK_HEIGHT+.68,blend),mix(aim.z,-h.s-7.0,blend));
    } else if(phase==='ledge') {
      anchor=h.s;
      const edge=smooth((24-state.ledgeRemaining)/23);
      eye.set(h.x-mix(2.42,1.10,edge),h.height+mix(3.85,2.48,edge),-h.s+mix(7.5,5.6,edge));
      aim.set(h.x-.8,h.height+.38,-h.s-7.5);
    } else if(flight) {
      const p=state.phaseProgress;
      const establish=smooth(p/.13);
      const orbit=smooth((p-.32)/.33);
      const landing=smooth((p-.71)/.29);
      const fixed=Math.min(h.s,JUNCTION_Z+3.3);
      anchor=mix(fixed,h.s,orbit);
      const tipViewX=mix(h.x-1.1,narrow?16.45:17.25,establish);
      const tipViewY=mix(h.height+2.48,narrow?12.3:10.9,establish);
      const tipViewZ=mix(-h.s+5.6,-fixed+(narrow?13.2:11.1),establish);
      const closeX=h.x-mix(narrow?4.70:3.80,narrow?1.90:2.55,landing);
      const closeY=h.height+mix(1.58,narrow?4.10:3.62,landing);
      const closeZ=-h.s+mix(narrow?-5.55:-4.1,narrow?8.55:6.9,landing);
      eye.set(mix(tipViewX,closeX,orbit),mix(tipViewY,closeY,orbit),mix(tipViewZ,closeZ,orbit));
      aim.set(mix(mix(12.3,narrow?11.1:9.3,establish),h.x-(narrow?.15:.34),orbit),
        mix(mix(h.height+.38,3.65,establish),h.height+mix(1.05,.71,landing),orbit),
        -h.s-mix(mix(7.5,1.2,establish),mix(.16,2.9,landing),orbit));
      fov=narrow?73:mix(58,48,orbit);
    } else if(phase==='rescue') {
      const side=state.passSide||1;
      const ready=smooth(t/.80), reveal=smooth((grabTime-.15)/.48);
      const faces=smooth((grabTime-.72)/.45);
      anchor=(j.s+h.s)/2;
      eye.set(mix(mix(h.x-side*2.7,j.x-side*(narrow?4.75:4.25),ready),h.x-side*(narrow?2.48:2.32),faces),
        mix(mix(3.32,narrow?2.10:1.72,ready),1.57,faces),-anchor+mix(6.3,-3.9,reveal));
      aim.set(mix(mix(h.x,j.x+side*.44,ready),h.x-side*.16,faces),mix(mix(.83,1.24,ready),1.49,faces),-anchor-.26);
      fov=mix(fov,narrow?63:42,faces);
    } else if(skid&&wreck.age<1.8) {
      const detail=smooth(wreck.age/.68);
      const side=wreck.wheelSide||-1;
      anchor=j.s;
      eye.set(j.x+side*(narrow?3.7:2.95),mix(1.77,1.02,detail),-j.s-mix(4.45,1.32,detail));
      aim.set(j.x-side*.35,mix(.76,.45,detail),-j.s+.32);
    } else if(crash && (phase==='blast'||phase==='won')) {
      if(beforePhase!=='blast' && beforePhase!=='won') {
        crashStartEye.copy(camera.position);
        crashStartEye.z+=previousHarleyS;
        crashStartFocus.copy(focus);
        crashStartFocus.z+=previousHarleyS;
        crashSide=Math.sign(camera.position.x-crash.x)||1;
        crashStartFov=blendFov;
      }
      const reframe=phase==='won' ? 1 : smooth(t/.54);
      const finish=phase==='won' ? 1 : smooth((t-1.24)/1.28);
      const side=smooth((t-.21)/.71);
      anchor=mix(truckS,h.s,finish);
      eye.set(mix(mix(crash.x+crashSide*4.25,crashSide*5.25,side),h.x+crashSide*3.0,finish),
        mix(mix(3.4,2.48,side),3.55,finish),mix(-truckS+mix(7.6,1.7,side),-h.s+7.1,finish));
      aim.set(mix(truckX*.72,h.x,finish),mix(1.35,.98,finish),mix(-truckS-1.25,-h.s-4.4,finish));
      eye.set(mix(crashStartEye.x,eye.x,reframe),mix(crashStartEye.y,eye.y,reframe),
        mix(crashStartEye.z-h.s,eye.z,reframe));
      aim.set(mix(crashStartFocus.x,aim.x,reframe),mix(crashStartFocus.y,aim.y,reframe),
        mix(crashStartFocus.z-h.s,aim.z,reframe));
      fov=mix(crashStartFov,fov,reframe);
      travelDelta=mix(h.s-previousHarleyS,truckS-previousTruckS,reframe*(1-finish));
    } else {
      const pass=phase==='pass';
      const behind=pass ? 7.3 : clamp(state.truckGap+5.0,12,23);
      const shoulder=pass ? (state.window?.side||state.passSide||1)*2.03 : state.truckX>=0 ? -3.9 : 3.9;
      eye.set(clamp(h.x*.52+shoulder,-5.0,5.0),pass ? 3.85 : clamp(behind*.21,3.4,5.7),-h.s+behind);
      aim.set(pass ? mix(h.x,truckX,.28) : (h.x+truckX*.45)/1.45,
        pass ? .76 : .93,-h.s-(pass ? 7.5 : 1.3));
    }
    const groundShot=['john','pass','rescue','escape','blast','won'].includes(phase) ||
      phase==='handoff'&&state.ledgeBlend<.3;
    const chaseMargin=runningJohn ? 3.5 : 0;
    if(groundShot) clearBridge(eye,state.crashBridgeZ,8,chaseMargin);
    const dtSafe=Math.min(.08,Math.max(.001,dt));
    const hardCut=reset || (intro&&beforePhase!=='intro') || (!intro&&beforePhase==='intro');
    if (hardCut || intro) {
      camera.position.copy(eye);
      focus.copy(aim);
      blendFov=fov;
    } else {
      const advance=clamp(travelDelta ?? anchor-beforeAnchor,-state.speed*dtSafe,state.speed*dtSafe);
      camera.position.z-=advance;
      focus.z-=advance;
      const alpha=1-Math.exp(-(skid?12.5:8.7)*dtSafe);
      camera.position.lerp(eye,alpha);
      const centeredJump=flight&&narrow&&state.phaseProgress>.43&&state.phaseProgress<.86;
      focus.lerp(aim,centeredJump ? 1-Math.exp(-28*dtSafe) : alpha);
      blendFov=mix(blendFov,fov,alpha);
    }
    if(groundShot) clearBridge(camera.position,state.crashBridgeZ,.72,chaseMargin);
    beforeTime=state.time;beforeAnchor=anchor;beforePhase=phase;
    previousHarleyS=h.s;previousTruckS=truckS;
    camera.fov=blendFov;camera.updateProjectionMatrix();
    camera.lookAt(focus);
    background.position.copy(camera.position);
    const lightTarget=intro ? -truckS : focus.z;
    sun.position.set(focus.x-14,19,lightTarget-13);
    sun.target.position.set(focus.x,0,lightTarget);
    renderer.render(scene,camera);
  }

  return {render};
}
