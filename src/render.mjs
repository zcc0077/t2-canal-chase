import {
  BANK_HEIGHT, BRIDGE_DEPTH, CENTER_PILLAR_HALF_WIDTH, GATE_Z, JUNCTION_Z,
  bridgeOnRoute, dividerRiderX, dividerSpan, firstBridgeFrom, hasCenterPillar, nextBridgeAfter,
} from './canal.mjs';
import { drawJunctionFlight } from './jump-view.mjs';
import { INTRO_DURATION, TRUCK_AXLES, TRUCK_EXPLOSION_TIME, TRUCK_HALF_TRACK } from './pursuit.mjs';
import { drawTruckEntry } from './truck-entry.mjs';
import { drawSteeredRearTruck, preloadTruckWheels } from './truck-wheels.mjs';
import { drawBike as paintBike, drawTruck as paintTruck, t800Muzzle } from './vehicles.mjs';

const TAU = Math.PI * 2;
const ENTRY_DUST_TIME = .32;
const TERRAIN_NEAR = 1.6;
const ACTOR_NEAR = 5.7;
const DIRT_BIKE_SCALE = 2.30;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const ease = n => {
  const t=clamp(n,0,1);
  return t*t*(3-2*t);
};
const noise = n => {
  const value = Math.sin(n * 127.1 + 19.2) * 43758.5453123;
  return value - Math.floor(value);
};

function polygon(ctx, color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fill();
}

function line(ctx, color, width, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.stroke();
}

const lightDiscs = new Map();
const vehicleArt = new Map();
let truckAtlas;

function glow(ctx, x, y, radius, color) {
  if (radius < 1) return;
  if (color.startsWith('#')) {
    if (!lightDiscs.has(color)) {
      const tile=document.createElement('canvas');
      tile.width=tile.height=64;
      const target=tile.getContext('2d');
      const ramp=target.createRadialGradient(32,32,0,32,32,32);
      ramp.addColorStop(0,color);
      ramp.addColorStop(1,'transparent');
      target.fillStyle=ramp;
      target.fillRect(0,0,64,64);
      lightDiscs.set(color,tile);
    }
    ctx.drawImage(lightDiscs.get(color),x-radius,y-radius,radius*2,radius*2);
    return;
  }
  const ramp=ctx.createRadialGradient(x,y,0,x,y,radius);
  ramp.addColorStop(0,color);
  ramp.addColorStop(1,'transparent');
  ctx.fillStyle=ramp;
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
}

function sprite(key, painter, options) {
  if (!vehicleArt.has(key)) {
    const image=document.createElement('canvas');
    image.width=options.kind==='john' && options.empty ? 260 : 180;
    image.height=218;
    painter(image.getContext('2d'),image.width/2,192,100,{...options,shadow:false});
    vehicleArt.set(key,image);
  }
  return vehicleArt.get(key);
}

function groundShadow(ctx, x, y, width) {
  ctx.fillStyle='#17283148';
  ctx.beginPath();
  ctx.ellipse(x,y+.012*width,width*.43,width*.087,0,0,TAU);
  ctx.fill();
}

function drawBike(ctx,x,y,width,options={}) {
  if (width<1.4) return;
  const {kind,passenger,empty,muzzle,aim,action}=options;
  const johnRiding=kind==='john' && !empty;
  const yawSteps=johnRiding ? 10 : 5;
  const angle=Math.round((options.angle || 0)*yawSteps)/yawSteps;
  const key=['bike',kind,angle,Boolean(passenger),Boolean(empty),Boolean(muzzle),aim,action].join('/');
  const view=sprite(key,paintBike,{kind,angle,passenger,empty,muzzle,aim,action});
  if (options.shadow!==false) groundShadow(ctx,x,y,width);
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate((options.bank || 0)*(johnRiding ? .112 : .15));
  ctx.drawImage(view,-width*.90,-width*1.92,width*1.80,width*2.18);
  ctx.restore();
}

function drawLooseBike(ctx, project, bike, viewAngle) {
  const sinceHit=bike.hitAt===null ? Infinity : bike.age-bike.hitAt;
  const shove=bike.axles===TRUCK_AXLES.length ? ease((sinceHit-.20)/.30) : 0;
  const [x,y,scale]=project(bike.x+bike.wheelSide*.76*shove,bike.z);
  const width=scale*DIRT_BIKE_SCALE;
  const kick=sinceHit<.31 ? Math.sin(Math.PI*sinceHit/.31)*(1-sinceHit*.9) : 0;
  const roll=Math.min(Math.PI/2,bike.roll-.38*kick+.14*shove);
  const rollStep=Math.round(roll*bike.fallSide*9)/9;
  const angle=Math.round((viewAngle+bike.fallSide*ease(bike.age/.62)*.70)*10)/10;
  const view=sprite('loose dirt bike '+angle+'/'+rollStep,paintBike,{kind:'john',empty:true,angle,roll:rollStep});
  const slide=ease((bike.roll-.42)/.8);

  ctx.save();
  ctx.globalAlpha=.42*slide;
  line(ctx,'#26342e',Math.max(1,scale*.10),[
    project(bike.x-bike.fallSide*.42,bike.z-1.62),
    project(bike.x-bike.fallSide*.12,bike.z-.62),[x,y],
  ]);
  ctx.restore();
  groundShadow(ctx,x+bike.fallSide*width*Math.sin(roll)*.36,y,width);
  ctx.save();
  ctx.translate(x,y-kick*scale*.31);
  ctx.scale(1,bike.hitAt===null ? 1 : .75);
  ctx.drawImage(view,-width*1.30,-width*1.92,width*2.60,width*2.18);
  ctx.restore();
}

function bikeImpact(ctx, project, bike) {
  const age=bike.age-bike.hitAt;
  if (age>=.57) return;
  ctx.save();
  for (let i=0; i<13; i++) {
    const speed=(4+noise(i+71)*7)*(i<7 ? 1 : .65);
    const across=bike.wheelSide*speed*age*(1-age*.8);
    const down=(noise(i+40)-.7)*4.2*age;
    const height=Math.max(.025,(2.3+noise(i+22)*6.4)*age-9.8*age*age);
    const x=bike.hitX+across, z=bike.hitZ+down;
    const q=project(x,z,height);
    ctx.globalAlpha=(1-age/.57)*(i<7 ? .94 : .31);
    if (i<3) {
      const size=clamp(q[2]*(i===1 ? .12 : .078),1.4,5.4);
      const skew=Math.cos(age*22+i*2);
      polygon(ctx,i===1 ? '#e3dbca' : '#b34b36',[
        [q[0]-size,q[1]+size*.27],[q[0]+size*skew,q[1]-size*.51],
        [q[0]+size,q[1]+size*.32],[q[0]-size*.12,q[1]+size*.76],
      ]);
    } else if (i<7) {
      line(ctx,i%3 ? '#ffe1a5' : '#ec8552',clamp(q[2]*.052,1,2.8),[
        project(x-across*.20,z-down*.16,Math.max(.02,height-.13)),q,
      ]);
    } else {
      glow(ctx,q[0],q[1],q[2]*(.12+age*.64),'#c6b498');
    }
  }
  ctx.restore();
}

const truckTile=384;
const truckColumns=7;
const denseRearFirstRow=2;
const denseYawStep=2;
const maxTruckYaw=24;
const truckDropFirstRow=6;
const truckDropStep=4;
const truckDropLastFrame=8;
// These frames share the front axle contact point and one orthographic projection.
const truckDropAnchor=[151,354];
const truckDropNominalWidth=184;

function rearTruckContact(ctx,degrees,scaleX,scaleY,anchorY) {
  // Reuse the rear atlas camera and wheel coordinates for the ground footprint.
  const yaw=degrees*Math.PI/180;
  const pixelsPerMetre=61.803;
  const pitch=Math.sin(.175);
  const alongX=pixelsPerMetre*Math.sin(yaw);
  const alongY=-pixelsPerMetre*pitch*Math.cos(yaw);
  const axle=offset=>[192+alongX*offset,295+alongY*offset];
  const [front,middle,rear]=TRUCK_AXLES.map(axle);
  const [frontX,frontY]=front;
  const [rearX,rearY]=rear;
  const trackX=TRUCK_HALF_TRACK*pixelsPerMetre*Math.cos(yaw);
  const trackY=TRUCK_HALF_TRACK*pitch*alongX;
  const lengthX=rearX-frontX, lengthY=rearY-frontY;
  ctx.save();
  ctx.scale(scaleX,scaleY);
  ctx.translate(-192,-anchorY);
  polygon(ctx,'#1e302d39',[
    [frontX-lengthX*.18-trackX*.81,frontY-lengthY*.18-trackY*.81],
    [frontX-lengthX*.18+trackX*.81,frontY-lengthY*.18+trackY*.81],
    [rearX+lengthX*.14+trackX*1.02,rearY+lengthY*.14+trackY*1.02],
    [rearX+lengthX*.14-trackX*1.02,rearY+lengthY*.14-trackY*1.02],
  ]);
  for (const [axleX,axleY] of [front,middle,rear]) {
    for (const side of [-1,1]) {
      const x=axleX+trackX*side, y=axleY+trackY*side;
      ctx.fillStyle='#22332d32';
      ctx.beginPath();
      ctx.ellipse(x,y+.8,16,5.4,0,0,TAU);
      ctx.fill();
      ctx.fillStyle='#18262161';
      ctx.beginPath();
      ctx.ellipse(x,y+.6,10.8,2.9,0,0,TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawTruck(ctx,x,y,width,options={}) {
  if (width<1.4) return;
  const {front,brake}=options;
  const hasDropPitch=front && Number.isFinite(options.dropPitch);
  if (truckAtlas?.complete && truckAtlas.naturalWidth) {
    const denseRear=!front && truckAtlas.naturalHeight>=truckTile*6;
    const dropPose=hasDropPitch && truckAtlas.naturalHeight>=truckTile*8;
    const yawStep=denseRear ? denseYawStep : 8;
    const degrees=hasDropPitch ? maxTruckYaw :
      Math.round(clamp(options.angle ?? 0,-1,1)*maxTruckYaw/yawStep)*yawStep;
    const frame=dropPose ? clamp(Math.round(options.dropPitch/truckDropStep),0,truckDropLastFrame) :
      (degrees+maxTruckYaw)/yawStep;
    const column=frame%truckColumns;
    const row=dropPose ? truckDropFirstRow+Math.floor(frame/truckColumns) :
      denseRear ? denseRearFirstRow+Math.floor(frame/truckColumns) : front ? 0 : 1;
    const factor=width/(dropPose ? truckDropNominalWidth : 200);
    const [anchorX,anchorY]=dropPose ? truckDropAnchor :
      hasDropPitch ? [120.36,304.61] : [192,front ? 294 : 320];
    const heightFactor=factor*(front ? 1 : .87);
    const shadow=options.shadow!==false;
    if (front && shadow) groundShadow(ctx,x,y+(hasDropPitch ? 0 : factor*30),width*1.27);
    ctx.save();
    ctx.translate(x,y);
    if (!front && shadow) rearTruckContact(ctx,degrees,factor,heightFactor,anchorY);
    const steered=denseRear && drawSteeredRearTruck(ctx,truckAtlas,{
      column,row,degrees,steer:options.steer,factor,heightFactor,anchorY,
    });
    if (!steered) {
      ctx.drawImage(truckAtlas,column*truckTile,row*truckTile,truckTile,truckTile,
        -anchorX*factor,-anchorY*heightFactor,truckTile*factor,truckTile*heightFactor);
    }
    ctx.restore();
    if (options.flash>0) {
      ctx.save();
      ctx.globalAlpha=options.flash*.62;
      glow(ctx,x-width*.15,y-width*.58,width*.46,'#ffd595');
      ctx.restore();
    }
    return;
  }
  const damage=Math.round(clamp(options.damage || 0,0,1)*4)/4;
  const key=['truck',Boolean(front),Boolean(brake),damage].join('/');
  const view=sprite(key,paintTruck,{front,brake,damage});
  if (options.shadow!==false) groundShadow(ctx,x,y,width*1.33);
  ctx.save();
  ctx.translate(x,y);
  ctx.drawImage(view,-width*.90,-width*1.92,width*1.80,width*2.18);
  if (options.flash>0) {
    ctx.globalAlpha=options.flash*.6;
    glow(ctx,-width*.16,-width*.57,width*.45,'#ffd595');
  }
  ctx.restore();
}

function sky(ctx, w, h, drift, far, panorama) {
  const horizon = far + h*.085;
  const gradient = ctx.createLinearGradient(0, 0, 0, horizon);
  gradient.addColorStop(0, '#355364');
  gradient.addColorStop(.57, '#718e91');
  gradient.addColorStop(1, '#b8ac90');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,w,h);
  if (!panorama.complete || !panorama.naturalWidth) return;

  const zoom = Math.max((w + 100)/panorama.naturalWidth, horizon/525);
  const offsetX = (w-panorama.naturalWidth*zoom)*.5 - drift*2.75;
  const verticalZoom = zoom * (w/h > 1.1 ? .71 : .93);
  const offsetY = horizon - panorama.naturalHeight*.935*verticalZoom;
  ctx.drawImage(panorama,offsetX,offsetY,panorama.naturalWidth*zoom,panorama.naturalHeight*verticalZoom);
  const haze = ctx.createLinearGradient(0, 0, 0, horizon);
  haze.addColorStop(0,'#17394042');
  haze.addColorStop(.71,'#8b9c8803');
  haze.addColorStop(1,'#9da99a7a');
  ctx.fillStyle=haze;
  ctx.fillRect(0,0,w,horizon);
}

function leftBank(z) {
  const pinch=ease((z-108)/94)*(1-ease((z-JUNCTION_Z-38)/115));
  return [
    [-135,BANK_HEIGHT], [-12.4,BANK_HEIGHT], [mix(-8.1,-6.98,pinch),BANK_HEIGHT],
    [-6.32,0], [-5.6,0],
    [-2.62,0], [-.85,0], [5.65,0], [6.35,0],
  ];
}

const groundColors = [
  ['#99876e','#93846e'], ['#777e76','#707970'], ['#aaa695','#9a9b8e'],
  ['#65716b','#5a6963'], ['#92968b','#879088'], ['#48666b','#50747a'],
  ['#939b90','#89938a'], ['#75827b','#6a7a74'],
];
const dividerColors = [
  ['#909d92','#87978a'], ['#96988b','#878d81'], ['#ae9673','#a99172'],
  ['#9b9d8c','#929686'], ['#81918c','#7a8986'], ['#466b74','#517783'],
  ['#82948e','#788c89'], ['#949c8b','#899284'], ['#92907c','#898a77'],
];
const mergeColors = [
  ['#849591','#7b8e8c'], ['#849591','#7b8e8c'], ['#466b74','#517783'],
  ['#849591','#798d89'], ['#949c8b','#899284'], ['#92907c','#898a77'],
];

function rightBank(z, beforeJunction) {
  if (beforeJunction) {
    const [left, right] = dividerSpan(z);
    const toe = ease((z - JUNCTION_Z + 47) / 47);
    const outerGround = BANK_HEIGHT * (1 - ease((z - (JUNCTION_Z-212)) / 92));
    return [[6.35,0],[mix(6.36,left-.82,toe),0],[left,BANK_HEIGHT],[right,BANK_HEIGHT],
      [mix(18.0,right+.82,toe),outerGround],[20.15,outerGround],[21.55,outerGround],
      [25.25,outerGround],[29.1,BANK_HEIGHT],[135,BANK_HEIGHT]];
  }
  const merge = ease((z-JUNCTION_Z)/63);
  return [[6.35,0],[mix(16.7,6.42,merge),0],[mix(20.15,6.44,merge),0],
    [mix(21.55,6.47,merge),0],[mix(25.25,6.48,merge),0],
    [mix(29.1,8.2,merge),BANK_HEIGHT],[135,BANK_HEIGHT]];
}

function groundStrips(ctx, project, near, far, nearSection, farSection, colors, light) {
  for (let i=0; i<colors.length; i++) {
    const [ax,ay]=nearSection[i], [bx,by]=nearSection[i+1];
    const [cx,cy]=farSection[i], [dx,dy]=farSection[i+1];
    polygon(ctx,colors[i][light],[project(cx,far,cy),project(dx,far,dy),
      project(bx,near-.025,by),project(ax,near-.025,ay)]);
  }
}

function road(ctx, project, baseDistance, first, last) {
  for (let z = last; z > first; z -= 6) {
    const near = Math.max(first, z - 6);
    const band = Math.floor((z + .001) / 6);
    const light = band % 5 === 0 ? 1 : 0;
    const beforeJunction = z <= JUNCTION_Z;
    const nearLeft = leftBank(near);
    const farLeft = leftBank(z);
    const nearRight = rightBank(near,beforeJunction);
    const farRight = rightBank(z,beforeJunction);
    groundStrips(ctx,project,near,z,nearLeft,farLeft,groundColors,light);
    if (z === JUNCTION_Z) {
      const [left, right] = dividerSpan(z);
      polygon(ctx,'#8a8b7c',[project(left-.83,z,0),project(right+.83,z,0),
        project(right,z,BANK_HEIGHT),project(left,z,BANK_HEIGHT)]);
      line(ctx,'#d4c6a6',Math.max(.6,project(left,z,BANK_HEIGHT)[2]*.04),
        [project(left,z,BANK_HEIGHT),project(right,z,BANK_HEIGHT)]);
    }
    groundStrips(ctx,project,near,z,nearRight,farRight,beforeJunction ? dividerColors : mergeColors,light);
    if (z - baseDistance > 240) continue;
    const leftRim=farLeft[2][0], nearLeftRim=nearLeft[2][0];
    for (const [a,b,el] of [[-6.3,6.3,.01],[leftRim,-12.4,BANK_HEIGHT+.01]]) {
      const p = project(a, z, el);
      line(ctx, band % 4 === 0 ? '#283e425b' : '#5c74756a',
        clamp(p[2] * .016,.42,1.45), [p,project(b,z,el)]);
    }
    for (const [a,b,y,color] of [[-6.38,-6.23,.025,'#cee0d17a'],[6.21,6.35,.025,'#d8e1cf82']]) {
      polygon(ctx,color,[project(a,z,y),project(b,z,y),project(b,near,y),project(a,near,y)]);
    }
    const lipHeight=BANK_HEIGHT+.025;
    polygon(ctx,'#c4c7b1',[project(leftRim-.14,z,lipHeight),project(leftRim+.07,z,lipHeight),
      project(nearLeftRim+.07,near,lipHeight),project(nearLeftRim-.14,near,lipHeight)]);
    if (beforeJunction) {
      const [left, right] = dividerSpan(z);
      const [nearLeft, nearRightEdge] = dividerSpan(near);
      for (const [edge, edgeNear] of [[left,nearLeft],[right,nearRightEdge]]) {
        const top = project(edge,z,BANK_HEIGHT+.025);
        line(ctx,'#d4c4a47a',clamp(top[2]*.055,.48,2.3),
          [top,project(edgeNear,near,BANK_HEIGHT+.025)]);
      }
      const rut = (right-left)*.25;
      if (rut>.17) {
        const middle = (left+right)/2;
        const rutNear = (nearRightEdge-nearLeft)*.25;
        const a = project(middle-rut,z,BANK_HEIGHT+.021);
        const b = project(middle+rut,z,BANK_HEIGHT+.022);
        line(ctx,'#79665149',clamp(a[2]*.073,.38,2.4),[a,project(middle-rutNear,near,BANK_HEIGHT+.021)]);
        line(ctx,'#79665149',clamp(b[2]*.073,.38,2.4),[b,project(middle+rutNear,near,BANK_HEIGHT+.021)]);
      }
    }
    for (const wall of [-1,1]) {
      const lowX = wall<0 ? farLeft[3][0] : farRight[beforeJunction ? 1 : 4][0];
      const nearLowX = wall<0 ? nearLeft[3][0] : nearRight[beforeJunction ? 1 : 4][0];
      const highX = wall<0 ? leftRim : farRight[beforeJunction ? 2 : 5][0];
      const seamDepth = z-.016;
      const bottom = project(lowX,seamDepth,.035);
      const top = project(highX,seamDepth,BANK_HEIGHT-.045);
      line(ctx,band%3===0 ? '#545d515f' : '#555f5342',clamp(bottom[2]*.035,.4,1.6),[top,bottom]);
      if (band % 2 === 0) {
        for (let n=0; n<2; n++) {
          const depth = z-noise(band*7+n*41+wall)*6;
          const ratio = .2 + noise(band*3+n*41+wall)*.48;
          const a = project(mix(lowX,highX,ratio),depth,ratio*5.8);
          const b = project(mix(lowX,highX,ratio+.12),depth+.9,(ratio+.12)*5.8);
          line(ctx,n===0?'#465e6369':'#d1d2b264',clamp(a[2]*.014,.42,1.63),[a,b]);
        }
      }
      const edge=project(lowX,z,.035);
      line(ctx,'#243e464f',clamp(edge[2]*.07,.45,5.2),[edge,project(nearLowX,near,.035)]);
    }
    for (let n = 0; n < 3; n++) {
      const x = mix(-2.57,-.8,noise(band * 13 + n));
      const a = project(x,z-noise(band+n)*3,.026);
      const b = project(x+.12+(n*.06),z-.5,.026);
      line(ctx,n === 0 ? '#adccca76' : '#395f6480',clamp(a[2]*.016,.3,2),[a,b]);
    }
    if (band % 4 === 0) {
      const x = band % 8 ? -4.9 : 5.03;
      polygon(ctx,'#556b72',[project(x-.30,z,.03),project(x+.30,z,.03),
        project(x+.30,z-1.3,.03),project(x-.30,z-1.3,.03)]);
      for (let n=0;n<4;n++) {
        const a=project(x-.28,z-.20-n*.29,.039);
        line(ctx,'#273944ab',clamp(a[2]*.072,.44,4.4),[a,project(x+.26,z-.20-n*.29,.039)]);
      }
    }
    if (band % 2 === 0) {
      const x = mix(.8, 5.6, noise(band + 123) * .92);
      const a = project(x,z-.4,.018);
      const b = project(x + .062,z-2.6,.018);
      line(ctx,'#51686d87',clamp(a[2]*.014,.3,1.5),[a,b]);
    }
  }
}

function scenery(ctx, project, z, seed, reveal) {
  const i = seed;
  if (reveal < .015) return;
  ctx.globalAlpha = reveal;
  for (const side of [-1,1]) {
    const fork = side>0 ? ease((z-(JUNCTION_Z-228))/92)*(1-ease((z-JUNCTION_Z-44)/94)) : 0;
    const x = side * (16 + noise(i * 7 + side) * 11) + fork*16;
    const p = project(x,z,5.8);
    const width = .9 + noise(i + 27 * side) * 4.4;
    const height = 1.1 + noise(i + side * 20) * 3.8;
    const a = project(x-width*.5,z,5.8+height);
    const b = project(x+width*.5,z,5.8+height);
    const c = project(x+width*.5,z,5.8);
    const d = project(x-width*.5,z,5.8);
    const e = project(x-width*.5,z+3.3,5.8+height);
    const f = project(x+width*.5,z+3.3,5.8+height);
    polygon(ctx,i%2 ? '#7a7d72' : '#647778',[a,b,c,d]);
    polygon(ctx,'#abb1a0',[a,e,f,b]);
    polygon(ctx,'#576e70',[a,e,project(x-width*.5,z+3.3,5.8),d]);
    const winA = project(x-width*.4,z-.02,5.8+height*.68);
    const winB = project(x+width*.39,z-.02,5.8+height*.68);
    line(ctx,'#43595b', Math.max(.38,p[2]*.18), [winA,winB]);
    const vent = project(x-width*.26,z-.04,5.8+height*.23);
    line(ctx,'#d4c8ab80', Math.max(.36,p[2]*.042), [vent,project(x+width*.35,z-.04,5.8+height*.23)]);
    if (i%3===0 && p[2]>1.5) {
      const bushX=x+(side===1 ? -2.9 : 2.8);
      const bush=project(bushX,z,5.8);
      ctx.beginPath();
      ctx.ellipse(bush[0],bush[1]-bush[2]*.34,bush[2]*1.05,bush[2]*.47,0,0,TAU);
      ctx.fillStyle='#657860';
      ctx.fill();
    }
    if (i % 2 === 0) {
      const pole = side*(side===1 ? 16.2 : 12.1)+fork*14.9;
      const height = i%4 === 0 ? 5.25 : 3.6;
      const base = project(pole,z,5.8);
      const top = project(pole,z,5.8+height);
      const arm = project(pole-side*1.3,z,5.8+height+.02);
      line(ctx,'#425a60',clamp(p[2]*.065,.65,4),[base,top,arm]);
      line(ctx,'#d2c29f',clamp(p[2]*.035,.8,3),[arm,project(pole-side*1.6,z,5.8+height-.02)]);
    }
  }
  ctx.globalAlpha = 1;
}

function bankTrees(ctx, project, z) {
  for (const side of [-1,1]) {
    const seed=z+side*51;
    const edge=side===-1 ? leftBank(z)[2][0]-1.15 : rightBank(z,z<JUNCTION_Z).at(-2)[0]+.3;
    const x=edge+side*noise(seed+5)*3.1;
    const height=3.4+noise(seed+14)*4.8;
    const root=project(x,z,BANK_HEIGHT);
    const top=project(x+side*.35,z,BANK_HEIGHT+height);
    line(ctx,'#565a49',clamp(root[2]*.16,.5,4.8),[root,top]);
    for (let i=0;i<16;i++) {
      const lat=noise(seed+i*25+.5)-.5;
      const crown=project(x+lat*height*.71,z+(noise(seed+i*37)-.5)*2,
        BANK_HEIGHT+height*(.63+noise(seed+i*19+.8)*.38)-Math.abs(lat)*height*.27);
      const radius=crown[2]*height*(.10+noise(seed+i*31+.3)*.105);
      ctx.fillStyle=['#3d5047','#65715a','#82836a','#aa9472'][i%4];
      ctx.beginPath();
      ctx.ellipse(crown[0],crown[1],radius*1.19,radius*.78,lat*.76,0,TAU);
      ctx.fill();
    }
  }
}

function dividerFence(ctx, project, z) {
  const end = z+12;
  const [left,right] = dividerSpan(z);
  const [farLeft,farRight] = dividerSpan(end);
  const lo = BANK_HEIGHT+.19, hi = BANK_HEIGHT+1.16;
  for (const [x,farX] of [[left+.10,farLeft+.10],[right-.10,farRight-.10]]) {
    const top = project(x,z,hi);
    const width=clamp(top[2]*.038,.38,2);
    line(ctx,'#37474d',width,[project(x,z,BANK_HEIGHT),top,project(farX,end,hi)]);
    line(ctx,'#43535985',width*.72,[project(x,z,lo),project(farX,end,lo)]);
    for (let i=0;i<6;i++) {
      const a = i/6, b = (i+1)/6;
      const fromZ = mix(z,end,a), toZ = mix(z,end,b);
      const fromX = mix(x,farX,a), toX = mix(x,farX,b);
      line(ctx,'#374b5066',width*.6,[project(fromX,fromZ,lo),project(toX,toZ,hi)]);
      line(ctx,'#52606369',width*.6,[project(fromX,fromZ,hi),project(toX,toZ,lo)]);
    }
  }
}

function gate(ctx, project, elapsed) {
  const [left,right] = dividerSpan(GATE_Z);
  const low = BANK_HEIGHT+.12, high = BANK_HEIGHT+1.72;
  const swing = 1.47 * (1-(1-clamp(elapsed/.23,0,1))**3);
  const leafWidth = (right-left)/2-.14;
  for (const side of [-1,1]) {
    const post = side<0 ? left+.1 : right-.1;
    const at = (across,height) => project(post-side*across*Math.cos(swing),GATE_Z+across*Math.sin(swing),height);
    const top = at(0,high);
    const size = clamp(top[2],.3,155);
    const width = clamp(size*.067,.65,5.8);
    line(ctx,'#334348',width*1.45,[at(0,BANK_HEIGHT),at(0,high+.17)]);
    line(ctx,'#c0bcaa',width*.39,[at(-side*.026,BANK_HEIGHT+.05),at(-side*.026,high+.12)]);
    const mesh = (a,b)=>at(a*leafWidth,mix(low,high,b));
    const edges = [mesh(0,0),mesh(1,0),mesh(1,1),mesh(0,1),mesh(0,0)];
    polygon(ctx,'#34444822',edges);
    const rows = 7, columns = 11;
    for (let c=-rows;c<=columns;c++) {
      const start = Math.max(0,-c), end = Math.min(rows,columns-c);
      if (end<=start) continue;
      line(ctx,'#3c4e52be',clamp(size*.017,.3,.96),
        [mesh((c+start)/columns,start/rows),mesh((c+end)/columns,end/rows)]);
      line(ctx,'#a8aca0a0',clamp(size*.017,.3,.96),
        [mesh((c+start)/columns,1-start/rows),mesh((c+end)/columns,1-end/rows)]);
    }
    line(ctx,'#3b4b4d',width,edges);
    line(ctx,'#5c6864',width*.72,[mesh(.025,.04),mesh(.975,.96)]);
    line(ctx,'#b7b4a286',width*.33,[mesh(0,1),mesh(1,1),mesh(1,0)]);
    if (side===1) {
      polygon(ctx,'#c0b48e',[mesh(.4,.68),mesh(.67,.68),mesh(.67,.86),mesh(.4,.86)]);
      line(ctx,'#695b48',width*.29,[mesh(.44,.77),mesh(.64,.77)]);
    }
  }
}

function bridge(ctx, project, z, centerPillar) {
  const far = z + BRIDGE_DEPTH;
  const top = 9.12, bottom = 7.82;
  const left = -11.3, right = rightBank(z,z<JUNCTION_Z).at(-2)[0];
  const deckEnd = z<JUNCTION_Z ? Math.min(right,9.65) : right;
  polygon(ctx, '#89928c', [project(left,far,top),project(deckEnd,far,top),project(deckEnd,z,top),project(left,z,top)]);
  polygon(ctx, '#677575', [project(left,z,top),project(deckEnd,z,top),project(deckEnd,z,bottom),project(left,z,bottom)]);
  polygon(ctx, '#435761', [project(left,z,bottom),project(deckEnd,z,bottom),project(deckEnd,far,bottom),project(left,far,bottom)]);
  line(ctx, '#c6bda1', clamp(project(0,z,top)[2]*.05,.5,3),
    [project(left,z,top+.38),project(deckEnd,z,top+.38)]);
  for (const x of [leftBank(z)[2][0]-.51,deckEnd-1.6, ...(centerPillar ? [0] : [])]) {
    const half = x === 0 ? CENTER_PILLAR_HALF_WIDTH : .585;
    const a = project(x-half,z,0);
    const b = project(x+half,z,0);
    const c = project(x+half,z,bottom);
    const d = project(x-half,z,bottom);
    polygon(ctx, '#718080', [a,b,c,d]);
    polygon(ctx, '#4b6066', [b,project(x+half,far,0),project(x+half,far,bottom),c]);
    if (x===0) {
      const wide = .61;
      polygon(ctx,'#b5ac87',[project(x-wide,z-.03,1.45),project(x+wide,z-.03,1.45),
        project(x+wide,z-.03,.37),project(x-wide,z-.03,.37)]);
      line(ctx,'#454a43',Math.max(.6,b[2]*.1),[project(x-wide,z-.04,.39),project(x+wide,z-.04,1.42)]);
    }
  }
}

function barrel(ctx, x, y, size, time, nearest) {
  if (size < 1.8) return;
  ctx.save();
  ctx.translate(x,y);
  const pulse = .5+.5*Math.sin(time*5.1);
  const w = size * .74;
  const h = size * 1.03;
  glow(ctx,0,-h*.42,size*(1.8+pulse*.35),nearest ? '#ffd08b80' : '#ebb7714f');
  ctx.strokeStyle = nearest ? '#ffdc8cbd' : '#edb76a94';
  ctx.lineWidth = clamp(size*.034, .65,2.1);
  ctx.beginPath();
  ctx.ellipse(0,1,w*.81,h*.20,0,0,TAU);
  ctx.stroke();
  const drum = ctx.createLinearGradient(-w/2, 0, w/2, 0);
  drum.addColorStop(0,'#482632'); drum.addColorStop(.37,'#e78954'); drum.addColorStop(.64,'#c1513d'); drum.addColorStop(1,'#582d37');
  ctx.fillStyle = drum;
  ctx.fillRect(-w/2,-h,w,h*.93);
  ctx.fillStyle = '#65493e';
  ctx.beginPath();
  ctx.ellipse(0,-h,w*.5,h*.16,0,0,TAU);
  ctx.fill();
  ctx.strokeStyle = '#f6b779';
  ctx.stroke();
  for (const yy of [-h*.72,-h*.21]) line(ctx,'#ffd398ab',Math.max(.4,size*.045),[[-w*.49,yy],[w*.49,yy]]);
  polygon(ctx,'#ffe4a4',[[0,-h*.6],[w*.19,-h*.45],[0,-h*.29],[-w*.19,-h*.45]]);
  ctx.restore();
}

function wheelTrail(ctx, project, x, z, time, strength) {
  for (let i = 0; i < 9; i++) {
    const seed = 160 + i * 41;
    const age = (time * (1.3 + noise(seed)*.37) + noise(seed+17)) % 1;
    const point = project(x + (noise(seed+11)-.5)*age*2.4,z - age*8.9,.045+age*.25);
    if (point[2] <= 0) continue;
    ctx.globalAlpha = (1-age) * .36 * strength;
    glow(ctx,point[0],point[1],Math.max(1.1, point[2] * (.16+age*.64)),'#e1d1b0');
  }
  ctx.globalAlpha = 1;
}

function guidance(ctx, project, p, state) {
  const {window: gap} = state;
  if (!gap) return;
  const x = gap.side * 4.32;
  const from = state.distance + 2;
  const to = state.distance + 27;
  const color = gap.open ? '#aef6d399' : '#f4bc8090';
  polygon(ctx, gap.open ? '#81e9bc39' : '#ffca6f25', [
    project(x-.52,from,.03),project(x+.52,from,.03),project(x+.52,to,.03),project(x-.52,to,.03),
  ]);
  for (let i = 0; i < 4; i++) {
    const z = from + i*5.1 + (state.time% .5)*6.0;
    line(ctx,color,clamp(p[2]*.05,1,4),[project(x-.42,z,.045),project(x,z+1.3,.045),project(x+.42,z,.045)]);
  }
}

function blast(ctx, project, z, x, time) {
  const p = project(x,z,1.55);
  if (p[2] <= 0) return;
  const intensity = Math.max(0,1-time*.31);
  glow(ctx,p[0],p[1],p[2]*(7+time*3),'rgba(245,106,43,'+intensity*.8+')');
  glow(ctx,p[0],p[1],p[2]*(4+time),'rgba(255,231,150,'+intensity*.92+')');
  for (let i = 0; i < 30; i++) {
    const age = time * (.5+noise(i+95)*.58);
    const px = x+(noise(i+81)-.5)*age*12;
    const py = 1.2+Math.max(.1,age*(7.1+noise(i+12)*8)-age*age*2.52);
    const pos = project(px,z+(noise(i+42)-.5)*age*24,py);
    const radius = Math.max(1,pos[2]*(.47+noise(i)*.6)*Math.max(.09,1-age*.45));
    ctx.globalAlpha = Math.max(.08, .9-age*.39);
    glow(ctx,pos[0],pos[1],radius*2.9,i%3 === 0 ? '#2d383b' : i%2 === 0 ? '#ffad60' : '#c75938');
    if (age < 1.42) line(ctx,'#ffe0a1',Math.max(.45,radius*.24),[pos,[pos[0]-px*radius*.25,pos[1]+radius*.9]]);
  }
  ctx.globalAlpha = 1;
}

function entryDust(ctx, w, h, opacity) {
  if (opacity<.005) return;
  const dust = ctx.createLinearGradient(w*.18,0,w*.73,h);
  dust.addColorStop(0,'#c9c1a6');
  dust.addColorStop(.67,'#a99c80');
  dust.addColorStop(1,'#807966');
  ctx.save();
  ctx.globalAlpha=opacity;
  ctx.fillStyle=dust;
  ctx.fillRect(0,0,w,h);
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d', { alpha:false });
  const panorama = new Image();
  panorama.src = document.getElementById('valley-art').content;
  truckAtlas = new Image();
  truckAtlas.src = document.getElementById('truck-art').content;
  preloadTruckWheels();
  let w=0, h=0, ratio=1;
  let cameraX=0, back=34, cameraHeight=11.2, skyLine=0;
  let burst=null;
  let landing=null;
  let previousPhase='';
  const motion=matchMedia('(prefers-reduced-motion: reduce)');

  function resize() {
    const bounds=canvas.getBoundingClientRect();
    const nextW=Math.max(1,Math.round(bounds.width));
    const nextH=Math.max(1,Math.round(bounds.height));
    const nextRatio=Math.min(devicePixelRatio || 1,1.35,1220/nextW,840/nextH);
    if (nextW===w && nextH===h && nextRatio===ratio) return;
    w=nextW; h=nextH; ratio=nextRatio;
    canvas.width=Math.round(w*ratio);
    canvas.height=Math.round(h*ratio);
  }

  resize();
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize',resize);

  function render(state, dt, clock, idle=false) {
    ctx.setTransform(ratio,0,0,ratio,0,0);
    if (state.phase==='intro') {
      if (previousPhase!=='intro') {
        cameraX = w<h ? 4.42 : 3.62;
        back = 34;
        cameraHeight = 11.2;
        skyLine = h*.284;
      }
      previousPhase='intro';
      drawTruckEntry(ctx,w,h,{
        time:state.phaseTime,
        breached:state.introBreached,
        landed:state.introLanded,
        motion:!motion.matches,
      },drawTruck,panorama);
      entryDust(ctx,w,h,ease((state.phaseTime-INTRO_DURATION+ENTRY_DUST_TIME)/ENTRY_DUST_TIME));
      return;
    }
    const time = state.time + (idle ? clock*.0007 : 0);
    const explosionAge = state.phase==='blast' ? state.phaseTime-TRUCK_EXPLOSION_TIME : -1;
    const blend = state.ledgeBlend;
    const transferring=state.phase==='handoff';
    const supportZ=state.supportDistance ?? state.distance+6;
    const supportX=dividerRiderX(supportZ,state.supportX ?? 0);
    const activeZ=transferring ? mix(state.distance,supportZ,blend) : state.distance;
    const upperX=transferring ? supportX : dividerRiderX(state.distance,state.playerX);
    const rideX = mix(state.playerX,upperX,blend);
    const riderHeight = BANK_HEIGHT*blend;
    const passingControl = transferring ? 1-blend : 0;
    const johnCamera = state.phase==='john' ? 1 : passingControl;
    const bike=state.looseBike;
    const bikeView=bike ? 1-ease((bike.age-1.28)/.55) : 0;
    const escapeCamera = state.phase==='escape' || state.phase==='blast' ? 1-bikeView*.77 : 0;
    const rearChase=Math.max(johnCamera,escapeCamera);
    const portrait=w/h<1;
    // The offset keeps the small dirt bike visible beside the truck's larger silhouette.
    const shoulder=(portrait ? 5.8 : 5)*johnCamera+(portrait ? 6.9 : 6.5)*escapeCamera;
    const truckOffset=clamp((state.truckX-state.playerX)*1.4,0,2.5)*rearChase;
    const bikeShoulder=bike ? bike.wheelSide*1.8*bikeView : 0;
    const shoulderX=rideX*.77+mix(-1.38,-2.15,blend)+shoulder+truckOffset+bikeShoulder;
    const cameraTarget = Math.min(shoulderX,mix(18,6.4,rearChase));
    const targetBack = clamp(state.truckGap+18.2,25.6,40.5)+(state.boost ? 2.15 : 0);
    const viewRise=mix(portrait ? .255 : .245,portrait ? .34 : .35,johnCamera)+escapeCamera*.04;
    const targetHeight = targetBack*(viewRise+bikeView*.038)+riderHeight*.94;
    const focal = Math.min(h*1.015,w*mix(1.44,1.22,blend));
    const alpha = 1-Math.exp(-(motion.matches ? 9 : 4.7)*dt);
    cameraX = mix(cameraX, idle ? 0.5 : cameraTarget,alpha);
    back = mix(back,targetBack,alpha);
    skyLine = mix(skyLine,h*mix(.284,.31,blend),alpha);
    const horizon = skyLine || h*.284;
    const bankClearance = BANK_HEIGHT+(h-horizon+8)*TERRAIN_NEAR/focal;
    cameraHeight = Math.max(bankClearance,mix(cameraHeight,targetHeight,alpha));
    const dropShock = landing ? Math.max(0,1-(state.time-landing.t)*6)*1.9 : 0;
    const gateAge = state.gateOpenedAt===null ? Infinity : state.time-state.gateOpenedAt;
    const gateShock = 1.25 * Math.max(0,1-gateAge*6);
    const shake = motion.matches ? 0 : state.hitFlash*.65+dropShock+gateShock+
      (explosionAge>=0 ? 2.6*(1-state.phaseProgress) : 0);
    const joltX = Math.sin(time*80) * shake;
    const joltY = Math.cos(time*67) * shake;
    const baseDistance = activeZ + (idle ? clock*.003 : 0);
    const lateralScale = portrait ? mix(.83,.96,blend) : mix(1.10,1.25,blend);
    const truckZ=state.distance-state.truckGap;
    const truckYaw=idle ? 0 : state.truckYaw ?? 0;
    const depth=(z,near=ACTOR_NEAR)=>Math.max(near,z-baseDistance+back);
    const bend=z=>(Math.sin(z/130)-Math.sin(baseDistance/130))*4.9+Math.sin(z/52)*.4;
    const truckWidth=Math.min(w*.50,focal/depth(truckZ)*(portrait ? 4.78 : 5.23));
    const vanishingCenter=w*(.5+(portrait ? .086 : .035)*rearChase);
    const truckCenter=vanishingCenter+(state.truckX-cameraX+bend(truckZ))*focal/depth(truckZ)*lateralScale;
    const leftClearance=truckWidth*(.53+Math.max(-truckYaw*.34,truckYaw*.26));
    const frameTruck=Math.max(rearChase,portrait ? blend : 0);
    const edgePadding=w*(portrait ? mix(.104,.138,blend) : .104);
    const truckPadding=clamp(leftClearance+w*.021-truckCenter,0,edgePadding)*frameTruck;
    const vanishingX=vanishingCenter+truckPadding;
    function project(x,z,elevation=0,near=ACTOR_NEAR) {
      const scale=focal/depth(z,near);
      return [vanishingX + (x-cameraX+bend(z))*scale*lateralScale+joltX,
        horizon+(cameraHeight-elevation)*scale+joltY,scale];
    }
    const dirtBikeAngle=(x,z,lean=0)=>Math.atan2(cameraX-x,depth(z))/1.08+lean*.23;

    if (state.distance < 1 || state.phase==='john') {
      burst=null;
      landing=null;
    }
    if (state.phase==='blast' && previousPhase!=='blast') {
      burst={x:state.truckX,z:state.distance-state.truckGap};
    }
    if (state.phase==='pass' && previousPhase==='flight') {
      landing={x:state.playerX,z:state.distance,t:state.time};
    }
    previousPhase=state.phase;
    if (state.phase==='flight') {
      drawJunctionFlight(ctx,w,h,state);
      return;
    }
    sky(ctx,w,h,cameraX,horizon,panorama);

    const first = baseDistance-back+ACTOR_NEAR;
    const last = Math.ceil((baseDistance+270)/6)*6;
    // The banks extend closer to camera than the visibility cutoff for vehicles and scenery.
    const groundFirst = baseDistance-back+TERRAIN_NEAR;
    const projectGround=(x,z,elevation=0)=>project(x,z,elevation,TERRAIN_NEAR);
    road(ctx,projectGround,baseDistance,groundFirst,last);
    const p=project(rideX,activeZ,riderHeight);
    guidance(ctx,project,p,state);

    const entries=[];
    const enqueue=(z,draw) => {
      if (z >= first && z <= last) entries.push({z,draw});
    };
    for (let z = Math.ceil(first/18)*18; z < last; z+=18) {
      enqueue(z,()=>scenery(ctx,project,z,Math.round(z/18),clamp(1-(z-baseDistance-118)/200,0,1)));
    }
    for (let z=JUNCTION_Z-101; z<=JUNCTION_Z+35; z+=8) enqueue(z,()=>bankTrees(ctx,project,z));
    for (let z=GATE_Z-12*Math.floor((GATE_Z-first)/12)-12; z<GATE_Z; z+=12) {
      enqueue(z,()=>dividerFence(ctx,project,z));
    }
    enqueue(GATE_Z,()=>gate(ctx,project,state.gateOpenedAt===null ? 0 : gateAge));
    for (let z=firstBridgeFrom(first); z<last; z=nextBridgeAfter(z)) {
      if (bridgeOnRoute(z)) enqueue(z,()=>bridge(ctx,project,z,hasCenterPillar(z)));
    }
    if (state.phase==='john' || state.phase==='handoff') {
      const next=state.barrels.find(item=>!item.taken && item.z>state.distance-2);
      for (const item of state.barrels) {
        if (item.taken || item.z<state.distance-4 || item.z>state.distance+150) continue;
        enqueue(item.z,()=>{
          const a=project(item.x,item.z,0);
          barrel(ctx,a[0],a[1],a[2]*.70,time,item===next);
        });
      }
    }

    const truck=project(state.truckX,truckZ,0);
    if (state.phase!=='won' && explosionAge<.06) {
      enqueue(truckZ,()=>{
        wheelTrail(ctx,project,state.truckX,truckZ,time,.8);
        const impactAge=bike?.hitAt!=null ? bike.age-bike.hitAt : Infinity;
        const bounce=impactAge<.28 ? Math.sin(Math.PI*impactAge/.28)*(1-impactAge*2.2)*truck[2]*.11 : 0;
        drawTruck(ctx,truck[0],truck[1]-bounce,truckWidth,{
          front:false,angle:truckYaw,steer:state.truckSteer,damage:1-state.hp,
          flash:state.hitFlash,brake:state.phase==='pass',
        });
        if (impactAge<.57) bikeImpact(ctx,project,bike);
        if (state.hp<.5) {
          for(let i=0;i<5;i++) {
            const t=(time*.94+i/5)%1;
            const f=project(state.truckX+.8+(noise(i+20)-.5)*t,truckZ-t*6,2.9+t*3.2);
            ctx.globalAlpha=(1-t)*.40;
            glow(ctx,f[0],f[1],f[2]*(.27+t*.93),'#232c2c');
          }
          ctx.globalAlpha=1;
        }
      });
    }
    const latestShot=state.shots.at(-1);
    function firingPose(origin) {
      if (latestShot?.origin!==origin || latestShot.age>=.66) return {};
      return {
        aim:origin==='ledge' ? 'side' : 'rear',
        action:Math.round(latestShot.age/.66*16)/16,
        muzzle:latestShot.age<.071 ? 1 : 0,
      };
    }
    const sidePose=firingPose('ledge'), rearPose=firingPose('rear');
    let sideMuzzle, rearMuzzle;
    function muzzlePoint(point, width, bank, pose) {
      const [x,y] = t800Muzzle(pose.aim,pose.action);
      const yaw=bank*.15;
      return [point[0]+(x*Math.cos(yaw)-y*Math.sin(yaw))*width/100,
        point[1]+(x*Math.sin(yaw)+y*Math.cos(yaw))*width/100, point[2]];
    }
    if ((state.phase==='john' && state.phaseTime>1.1) || transferring) {
      const a=project(supportX,supportZ,BANK_HEIGHT);
      const width=a[2]*2.30, bank=state.supportLean ?? 0;
      if (sidePose.aim) sideMuzzle=muzzlePoint(a,width,bank,sidePose);
      enqueue(supportZ,()=>{
        drawBike(ctx,a[0],a[1],width,{kind:'t800',bank,...sidePose});
      });
    }

    if (transferring) {
      enqueue(state.distance,()=>{
        const q=project(state.playerX,state.distance,0);
        wheelTrail(ctx,project,state.playerX,state.distance,time,.8);
        drawBike(ctx,q[0],q[1],q[2]*DIRT_BIKE_SCALE,{
          kind:'john',angle:dirtBikeAngle(state.playerX,state.distance,state.lean),bank:state.lean,
        });
      });
    } else if (state.rider==='t800' && !state.rescued) {
      const z=state.distance-state.johnGap;
      enqueue(z,()=>{
        const q=project(state.johnX,z,0);
        drawBike(ctx,q[0],q[1],q[2]*DIRT_BIKE_SCALE,{kind:'john',angle:dirtBikeAngle(state.johnX,z),
          bank:state.phase==='rescue' ? state.phaseProgress*.62 : 0});
      });
    }
    if (bike) {
      const drawDepth=bike.axles>0 && bike.axles<TRUCK_AXLES.length ? truckZ+.01 : bike.z;
      enqueue(drawDepth,()=>drawLooseBike(ctx,project,bike,dirtBikeAngle(bike.x,bike.z)));
    }
    if (!transferring) {
      const width=p[2]*(state.rider==='john' ? DIRT_BIKE_SCALE : 2.30);
      const pose=state.phase==='ledge' ? sidePose : rearPose;
      if (state.phase==='ledge' && pose.aim) sideMuzzle=muzzlePoint(p,width,state.lean,pose);
      if (pose.aim==='rear') rearMuzzle=muzzlePoint(p,width,state.lean,pose);
      enqueue(state.distance,()=>{
        if (riderHeight<.1) wheelTrail(ctx,project,rideX,state.distance,time,state.boost ? 1.5 : .81);
        drawBike(ctx,p[0],p[1],width,{
          kind:state.rider, angle:state.rider==='john' ? dirtBikeAngle(rideX,activeZ,state.lean) : 0,
          bank:state.lean, passenger:state.rescued,
          ...pose,
        });
      });
    }
    if (landing && state.time-landing.t < .74) {
      const t=state.time-landing.t;
      enqueue(landing.z,()=>{
        for (let i=0;i<12;i++) {
          const x=landing.x+(noise(i+19)-.5)*t*5;
          const z=landing.z-noise(i+51)*t*14;
          const height=Math.max(.06,t*(1+noise(i)*5)-t*t*5.1);
          const a=project(x,z,height);
          ctx.globalAlpha=1-t/.74;
          line(ctx,'#f8ce92',clamp(a[2]*.035,.55,2.2),[a,project(x+(x-landing.x)*.16,z-.6,height*.8)]);
        }
        ctx.globalAlpha=1;
      });
    }
    if (burst && state.phase==='blast') {
      const z=Math.max(first + 1.4,burst.z);
      if (state.crashBridgeZ != null) enqueue(state.crashBridgeZ,()=>bridge(ctx,project,state.crashBridgeZ,true));
      if (explosionAge>=0) enqueue(z,()=>blast(ctx,project,z,burst.x,explosionAge));
    }
    entries.sort((left,right)=>right.z-left.z);
    for (const entry of entries) entry.draw();

    if (state.pickupFlash>.005 && state.phase==='john') {
      const travel=1-state.pickupFlash;
      ctx.globalAlpha=state.pickupFlash;
      ctx.strokeStyle='#ffe7a6';
      ctx.lineWidth=1.8;
      ctx.beginPath();
      ctx.ellipse(p[0],p[1],p[2]*(.55+travel*1.3),p[2]*(.12+travel*.31),0,0,TAU);
      ctx.stroke();
      ctx.fillStyle='#ffe3a9';
      ctx.font='800 13px system-ui,sans-serif';
      ctx.textAlign='center';
      ctx.fillText('+ 补油',p[0],p[1]-p[2]*3.1-travel*18);
      ctx.textAlign='left';
      ctx.globalAlpha=1;
    }
    for (const shot of state.shots) {
      if (shot.age > .125) continue;
      const ledgeShot=shot.origin==='ledge';
      const from = ledgeShot ? sideMuzzle : rearMuzzle;
      if (!from) continue;
      const to = project(shot.targetX, shot.targetZ, 1.32);
      const opacity=1-shot.age/.125;
      ctx.globalAlpha=opacity*.87;
      line(ctx,'#ffddaa',clamp(from[2]*.05,.48,2.1),[from,to]);
      if(shot.hit) glow(ctx,to[0],to[1],Math.max(2,to[2]*.64),'#ffb56d');
      ctx.globalAlpha=1;
    }

    if (state.boost > .001 && !motion.matches) {
      for (let i=0;i<19;i++) {
        const a=noise(i+800)*TAU;
        const pos=(time*1.8 + noise(i+257))%1;
        const x=w*.5+Math.cos(a)*w*(.35+pos*.25);
        const y=h*.49+Math.sin(a)*h*(.24+pos*.39);
        line(ctx,'#f5e9c54e',.7,[[x,y],[x+Math.cos(a)*38*pos,y+Math.sin(a)*32*pos]]);
      }
    }
    if (explosionAge>=0 && explosionAge<.53 && !motion.matches) {
      ctx.fillStyle = 'rgba(255,205,143,' + (.31*(1-explosionAge/.53)) + ')';
      ctx.fillRect(0,0,w,h);
    }
    if (state.phase==='john' && state.introLanded && state.phaseTime<ENTRY_DUST_TIME) {
      entryDust(ctx,w,h,1-ease(state.phaseTime/ENTRY_DUST_TIME));
    }
  }

  return { render };
}
