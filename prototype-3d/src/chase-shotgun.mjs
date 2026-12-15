import * as T from 'three';
import { smooth } from './action.mjs';

const vector=(x,y,z)=>new T.Vector3(x,y,z);
const holders=new WeakMap();
const chasePhases=new Set(['john','handoff','ledge','flight','pass','rescue','escape','blast','won']);

function finish(color,metalness,roughness) {
  return new T.MeshStandardMaterial({color,metalness,roughness});
}

function addMesh(gun,geometry,material,x=0,y=0,z=0) {
  const model=new T.Mesh(geometry,material);
  model.position.set(x,y,z);
  model.castShadow=true;
  gun.add(model);
  return model;
}

function silhouette(gun,sideProfile,thickness,material,bevelSize) {
  const side=new T.Shape(sideProfile.map(([y,z])=>new T.Vector2(-z,y)));
  const geometry=new T.ExtrudeGeometry(side,{
    depth:thickness,bevelEnabled:true,bevelThickness:bevelSize,bevelSize,bevelSegments:2,
  });
  geometry.translate(0,0,-thickness/2);
  geometry.rotateY(Math.PI/2);
  return addMesh(gun,geometry,material);
}

// Render-only prop. Its local +Y axis follows the actor's hand direction.
export function createShotgun(holder) {
  const gun=new T.Group();
  gun.name='ChaseShotgun';
  const steel=finish(0x323838,.76,.34);
  const trim=finish(0x616768,.64,.36);
  const grain=finish(0x69412d,.04,.59);
  const wornWood=finish(0x9e694f,.05,.69);
  const shadow=finish(0x161718,.31,.63);

  silhouette(gun,[[-.288,-.056],[-.291,.019],[-.258,.049],[-.191,.047],[-.129,.025],
    [-.066,.015],[-.025,.028],[.035,.020],[.037,-.020],[-.035,-.026],
    [-.122,-.035],[-.216,-.051]],.039,grain,.008);
  silhouette(gun,[[-.299,-.059],[-.302,.027],[-.283,.049],[-.274,.048],[-.280,-.056]],
    .045,shadow,.003);
  silhouette(gun,[[.020,-.030],[.101,-.036],[.192,-.023],[.202,.032],[.095,.042],
    [.031,.030],[-.023,.018],[-.023,-.016]],.039,steel,.005);
  const barrel=new T.CylinderGeometry(.0157,.0195,.504,12);
  addMesh(gun,barrel,steel,0,.411,.019);
  addMesh(gun,new T.CylinderGeometry(.012,.013,.373,12),steel,0,.349,-.009);
  addMesh(gun,new T.CylinderGeometry(.0157,.0157,.005,12),trim,0,.664,.019);
  addMesh(gun,new T.CylinderGeometry(.0105,.0105,.002,12),shadow,0,.667,.019);
  silhouette(gun,[[.137,-.036],[.170,-.047],[.313,-.048],[.351,-.037],[.350,.003],
    [.174,.007],[.140,-.004]],.039,grain,.009);
  silhouette(gun,[[-.264,.029],[-.220,.036],[-.142,.018],[-.087,.008],[-.142,.012],
    [-.225,.027]],.001,wornWood,.0004).position.x=-.021;
  for (const x of [-.025,.025]) {
    const join=addMesh(gun,new T.CylinderGeometry(.0047,.0047,.002,10),trim,x,.058,.010);
    join.rotation.z=Math.PI/2;
    const brightEdge=addMesh(gun,new T.BoxGeometry(.003,.105,.0035),trim,x,.084,.024);
    brightEdge.rotation.x=-.066;
  }

  const loop=[];
  for(let i=0;i<20;i++) {
    const a=i/20*Math.PI*2;
    loop.push(vector(0,.015+.065*Math.cos(a),-.041+.037*Math.sin(a)));
  }
  addMesh(gun,new T.TubeGeometry(new T.CatmullRomCurve3(loop,true),24,.0047,6,true),steel);
  const tip=new T.Object3D();
  tip.name='ChaseShotgunTip';
  tip.position.set(0,.669,.019);
  gun.add(tip);
  gun.visible=false;
  holders.set(gun,holder);
  holder.add(gun);
  return gun;
}

function carryOnBike(gun,harley) {
  if (gun.parent!==harley) harley.add(gun);
  gun.position.set(-.47,.71,.02);
  gun.rotation.set(-1.48,0,-.07);
}

function carryInHand(gun) {
  const holder=holders.get(gun);
  if (gun.parent!==holder) holder.add(gun);
  gun.position.set(0,.031,.009);
  gun.rotation.set(0,0,0);
}

export function updateShotgun(gun,harley,state,phase,intro=false) {
  gun.visible=!intro&&chasePhases.has(phase);
  if (!gun.visible) return {aim:null,latest:null};

  const liftingJohn=phase==='rescue'&&state.grabAt!=null;
  if (phase==='flight'||liftingJohn) {
    carryOnBike(gun,harley);
    return {aim:null,latest:null};
  }

  carryInHand(gun);
  const lastShot=state.shots.at(-1);
  const bank=phase==='john'||phase==='handoff'||phase==='ledge';
  const finish=phase==='blast'||phase==='won';
  const matches=lastShot?.origin===(bank?'ledge':'rear');
  const latest=matches&&lastShot.age<.49&&(bank||phase==='escape'||phase==='blast') ? lastShot : null;
  const sway=Math.sin(state.time*13)*.018;
  const wrist=harley.localToWorld(vector(-.45+sway,.98,finish?.06:-.21));
  const orientation=harley.getWorldQuaternion(new T.Quaternion());
  const position=finish ? vector(-.08,-.13,-1) : vector(-.17,.53,-.86);
  const direction=position.applyQuaternion(orientation).normalize();
  const up=vector(0,1,0).applyQuaternion(orientation);
  let lookYaw=0;

  if (latest) {
    const pose=1-smooth((latest.age-.07)/.40);
    const side=harley.localToWorld(bank ? vector(-.59,1.16,-.16) : vector(-.60,1.18,.155));
    wrist.lerp(side,pose);
    const target=vector(latest.targetX,.94,-latest.targetZ).sub(wrist);
    direction.lerp(target.normalize(),pose).normalize();
    lookYaw=pose*(bank ? .56 : 1.08);
    gun.rotation.x=Math.sin(Math.PI*smooth((latest.age-.06)/.25))*.17;
  }

  return {aim:{side:-1,wrist,direction,up,weight:1,lookYaw},latest};
}
