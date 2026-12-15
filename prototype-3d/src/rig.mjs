import { Matrix4, Quaternion, Vector3 } from 'three';
import { LIFT_END, LIFT_START, TRANSFER_TIME, smooth } from './action.mjs';

const Y = new Vector3(0,1,0);
const Z = new Vector3(0,0,1);
const X = new Vector3(1,0,0);
const p = (x,y,z) => new Vector3(x,y,z);
const pos = object => object.getWorldPosition(new Vector3());
const rot = object => object.getWorldQuaternion(new Quaternion());
const ids = ['L','R'];

function directionQuaternion(direction, reference) {
  const y=direction.clone().normalize();
  const z=reference.clone().addScaledVector(y,-reference.dot(y));
  if (z.lengthSq()<.0001) z.copy(X).addScaledVector(y,-X.dot(y));
  z.normalize();
  const x=y.clone().cross(z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));
}

function worldRotation(node,quaternion) {
  node.quaternion.copy(rot(node.parent).invert().multiply(quaternion));
  node.updateMatrixWorld(true);
}

function limb(root,prefix,first,second,tip,side) {
  const node=name=>root.getObjectByName(prefix+'_'+name+'_'+side);
  const upper=node(first), lower=node(second), end=node(tip);
  return {upper,lower,end,a:lower.position.length(),b:end.position.length()};
}

function solve({upper,lower,end,a,b},goal,pole,orientation,reference) {
  const start=pos(upper);
  const delta=goal.clone().sub(start);
  const axis=delta.normalize();
  const distance=Math.min(goal.distanceTo(start),a+b-.002);
  const reach=Math.max(distance,Math.abs(a-b)+.002);
  const perpendicular=pole.clone().addScaledVector(axis,-pole.dot(axis)).normalize();
  const along=(a*a-b*b+reach*reach)/(2*reach);
  const bend=Math.sqrt(Math.max(.000001,a*a-along*along));
  const elbow=axis.clone().multiplyScalar(along).addScaledVector(perpendicular,bend);
  worldRotation(upper,directionQuaternion(elbow,reference));
  const second=axis.clone().multiplyScalar(reach).sub(elbow);
  worldRotation(lower,directionQuaternion(second,reference));
  worldRotation(end,orientation);
}

export function createRiders(john,t800,xr,harley) {
  function rider(root,name) {
    return {
      root, torso:root.getObjectByName(name+'_Torso'),head:root.getObjectByName(name+'_Head'),
      arms:ids.map(side=>limb(root,name,'UpperArm','Forearm','Hand',side)),
      legs:ids.map(side=>limb(root,name,'Thigh','Shin','Boot',side)),
    };
  }
  const boy=rider(john,'John'), protector=rider(t800,'T800');
  const find=(model,prefix,name)=>model.getObjectByName(prefix+'_'+name);
  const xrSeat=find(xr,'XR','Seat'), hs=find(harley,'Harley','Seat'), rescue=find(harley,'Harley','RescueSeat');
  const grips=(bike,prefix)=>ids.map(side=>find(bike,prefix,'Grip_'+side));
  const xrGrips=grips(xr,'XR'), hGrips=grips(harley,'Harley');

  function seat(rig,position,orientation,lean,headYaw,bank=0) {
    rig.root.position.copy(position);
    rig.root.quaternion.copy(orientation);
    rig.torso.rotation.set(-lean,0,bank);
    rig.head.rotation.set(lean*.28,headYaw,0);
    rig.root.updateMatrixWorld(true);
  }

  function pose(rig,targets,ankles,handAngles) {
    const orientation=rot(rig.root);
    const forward=Z.clone().applyQuaternion(orientation);
    ids.forEach((side,i)=>{
      const sign=i===0 ? -1 : 1;
      const elbow=p(sign*.66,-.49,.49).applyQuaternion(orientation);
      const knee=p(sign*.24,.06,-1).applyQuaternion(orientation);
      solve(rig.arms[i],targets[i],elbow,handAngles[i],forward);
      solve(rig.legs[i],ankles[i],knee,orientation,forward);
    });
  }

  function wrist(marker,model,offset) {
    return pos(marker).add(offset.clone().applyQuaternion(rot(model)));
  }

  function markerLeg(model,prefix,side,fallback) {
    const marker=find(model,prefix,'Peg_'+side);
    return marker ? pos(marker).add(p(0,.075,.018).applyQuaternion(rot(model))) : model.localToWorld(fallback);
  }

  return (state,action={}) => {
    const hRot=rot(harley), bRot=rot(xr);
    const lifting=state.phase==='transfer';
    const rescued=state.phase!=='approach' && !lifting;
    const elapsed=lifting ? state.phaseTime : rescued ? TRANSFER_TIME : 0;
    const slide=smooth((elapsed-LIFT_START)/(LIFT_END-LIFT_START));
    const lift=Math.sin(slide*Math.PI);
    const hHip=pos(hs).add(p(0,.085,.024).applyQuaternion(hRot));
    const xrHip=pos(xrSeat).add(p(0,.09,0).applyQuaternion(bRot));
    const frontHip=pos(rescue).add(p(0,.055,-.06).applyQuaternion(hRot));
    const jHip=xrHip.lerp(frontHip,slide).addScaledVector(Y,lift*.33);
    const jRot=bRot.slerp(hRot,slide);
    const reachingSide=action.side ?? 1;
    jRot.multiply(new Quaternion().setFromAxisAngle(Z,-.24*lift*reachingSide));
    seat(boy,jHip,jRot,.31+.18*lift,elapsed>0 ? -.45*Math.sin(Math.PI*Math.min(1,elapsed/LIFT_END)) : -.14);

    const reaching=action.aim ? 0 : smooth(elapsed/.26)*(1-smooth((elapsed-.91)/.36));
    const glance=action.aim?.lookYaw??(.18*reaching*reachingSide);
    seat(protector,hHip,hRot,.23+.07*reaching,glance,.21*reaching*reachingSide);
    const holdLeft=wrist(hGrips[0],harley,p(0,.02,.04));
    const holdRight=wrist(hGrips[1],harley,p(0,.02,.04));
    const reachTarget=boy.torso.localToWorld(p(.15*reachingSide,.355,.04));
    const reachContact=reachTarget.clone().add(p(.028*reachingSide,.015,.012));
    const handTargets=[holdLeft,holdRight];
    const fists=hGrips.map(pos);
    const reachIndex=reachingSide>0 ? 0 : 1;
    handTargets[reachIndex].lerp(reachContact,reaching);
    fists[reachIndex].lerp(reachTarget,reaching);
    const hAnkles=ids.map((side,i)=>markerLeg(harley,'Harley',side,p(i===0?-.25:.25,.30,-.16)));
    const hForward=Z.clone().applyQuaternion(hRot);
    const angles=fists.map((fist,i)=>directionQuaternion(fist.sub(handTargets[i]),hForward));
    if (action.aim) {
      const aim=action.aim;
      const hand=aim.side===-1 ? 0 : 1;
      const weight=aim.weight??1;
      handTargets[hand].lerp(aim.wrist,weight);
      angles[hand].slerp(directionQuaternion(aim.direction,aim.up??hForward),weight);
    }
    pose(protector,handTargets,hAnkles,angles);

    const release=smooth((elapsed-.26)/.22);
    const elbows=[-.31,.28].map(x=>jHip.clone().add(p(x,.34+.11*lift,-.28).applyQuaternion(jRot)));
    const boyArms=xrGrips.map((marker,i)=>wrist(marker,xr,p(0,.015,.027)).lerp(elbows[i],release));
    const gripsAgain=smooth((elapsed-.63)/.5);
    const jForward=Z.clone().applyQuaternion(jRot);
    const jHands=boyArms.map((arm,i)=>{
      const center=wrist(hGrips[i],harley,p(i===0?.12:-.12,0,.032));
      arm.lerp(center.clone().add(p(0,.025,.03).applyQuaternion(hRot)),gripsAgain);
      const target=pos(xrGrips[i]).lerp(elbows[i].clone().add(p(0,-.01,-.04)),release).lerp(center,gripsAgain);
      return directionQuaternion(target.sub(arm),jForward);
    });
    const jAnkles=ids.map((side,i)=>{
      const sign=i===0?-1:1;
      const from=markerLeg(xr,'XR',side,p(sign*.17,.30,-.04));
      const to=harley.localToWorld(p(sign*.155,.54,-.40));
      return from.lerp(to,slide).add(p(sign*.09*lift,.39*lift,.06*lift));
    });
    pose(boy,boyArms,jAnkles,jHands);
  };
}
