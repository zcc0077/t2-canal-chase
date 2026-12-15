import { drawBike } from './vehicles.mjs';
import { FLIGHT_CONTACT_PROGRESS } from './pursuit.mjs';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const noise = seed => {
  const value = Math.sin(seed * 41.89 + 23.12) * 26362.17;
  return value - Math.floor(value);
};

const leftBank = -6.5;
const rightBank = 12.8;
const dividerX = 3.75;
const dividerWidth = 4.3;
const dividerTip = 25.5;
const dividerHeight = 6.05;

function polygon(ctx, color, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function line(ctx, color, width, points) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function ellipse(ctx, color, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function sky(ctx, w, h, horizon) {
  const blue = ctx.createLinearGradient(0, 0, w * .21, h * .75);
  blue.addColorStop(0, '#78939a');
  blue.addColorStop(.59, '#b3c1b9');
  blue.addColorStop(1, '#cec5ad');
  ctx.fillStyle = blue;
  ctx.fillRect(0, 0, w, h);

  const sun = ctx.createRadialGradient(w * .14, h * .09, 0, w * .14, h * .09, w * .42);
  sun.addColorStop(0, '#fff1cb7d');
  sun.addColorStop(.52, '#f4ddb934');
  sun.addColorStop(1, '#f4ddb900');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);
  polygon(ctx, '#f2dfbc37', [[0,h*.17],[w*.21,h*.15],[w*.35,h*.17],[w*.56,h*.16],
    [w*.83,h*.2],[w*.96,h*.21],[w*.79,h*.21],[w*.43,h*.19],[w*.12,h*.2],[0,h*.2]]);
  polygon(ctx, '#7d8c81', [[0,horizon-.05*h],[w*.19,horizon-.13*h],
    [w*.33,horizon-.09*h],[w*.44,horizon-.114*h],[w*.62,horizon-.052*h],
    [w*.79,horizon-.11*h],[w,horizon-.08*h],[w,horizon],[0,horizon]]);
}

function tree(ctx, project, x, z, bankHeight, size, seed) {
  const root = project(x, bankHeight, z);
  const fork = project(x - .22, bankHeight + size * .52, z);
  const top = project(x, bankHeight + size, z);
  const height = root[1] - top[1];
  const width = height * (.33 + noise(seed) * .19);
  line(ctx, '#454239', Math.max(.5, height * .047), [root, fork, [top[0] + width * .17, top[1] + height * .15]]);
  line(ctx, '#514a3d', Math.max(.5, height * .034), [fork, [top[0] - width * .66, top[1] + height * .26]]);

  const canopy = ['#3a4b40', '#4c5b48', '#5a654c', '#706c50', '#858062'];
  ellipse(ctx, canopy[0], top[0], top[1] + height * .32, width * .98, height * .26);
  for (let lobe = 0; lobe < 10; lobe++) {
    const angle = (lobe + noise(seed + lobe + 41)) * Math.PI * .2;
    const radius = width * (.19 + noise(seed + lobe) * .29);
    const leafX = top[0] + Math.cos(angle) * width * .78;
    const leafY = top[1] + (.3 + Math.sin(angle) * .23) * height;
    ellipse(ctx, canopy[(lobe + seed) % canopy.length], leafX, leafY, radius, radius * .83);
    if (lobe % 2 === 0 && height > 18) {
      const glint = radius * (.35 + noise(seed + lobe * 3) * .27);
      ellipse(ctx, '#b7a67b21', leafX - radius * .24, leafY - radius * .39, glint, glint * .57);
    }
  }
}

function canalFloor(ctx, project, w, h, horizon) {
  const concrete = ctx.createLinearGradient(0, horizon, 0, h);
  concrete.addColorStop(0, '#8e9583');
  concrete.addColorStop(1, '#a49c84');
  ctx.fillStyle = concrete;
  ctx.fillRect(0, horizon, w, h - horizon);
  for (let z = 113; z >= 5; z -= 6) {
    const near = Math.max(4, z - 6);
    const tile = Math.floor(z / 6);
    polygon(ctx, tile % 2 ? '#e6cba01b' : '#44585612', [
      project(leftBank,0,z), project(rightBank,0,z), project(rightBank,0,near), project(leftBank,0,near),
    ]);
    line(ctx, '#555a4735', Math.max(.4, (125 - z) * .008), [project(leftBank,0,near), project(rightBank,0,near)]);
  }
  const runoff = [
    project(-1.05,0,125),project(-.72,0,80),project(-.77,0,58),project(-1.19,0,36),
    project(-1.27,0,18),project(-1.51,0,4),project(-2.55,0,4),project(-2.21,0,18),
    project(-2.28,0,42),project(-1.82,0,79),project(-1.62,0,125),
  ];
  polygon(ctx, '#52696248', runoff);
  line(ctx, '#e1d5ac48', .75, [project(-1.15,0,103),project(-1.0,0,45),project(-1.4,0,11)]);
  polygon(ctx, '#34413c43', [
    project(leftBank,0,117),project(leftBank + .2,0,117),project(leftBank + .58,0,4),project(leftBank,0,4),
  ]);
  for (let i = 0; i < 96; i++) {
    const z = 4 + Math.pow(noise(i * 3 + 1), 1.6) * 90;
    const x = i % 4 === 0 ? mix(leftBank, rightBank, noise(i * 3 + 2)) : leftBank + noise(i * 3 + 2) * 2.4;
    const pebble = project(x,.02,z);
    if (pebble[0] < -4 || pebble[0] > w + 4 || pebble[1] > h + 3) continue;
    const radius = clamp((.25 + noise(i * 3 + 3) * .42) * h / (z * 8), .34, 5);
    ellipse(ctx, i % 3 === 0 ? '#d4c6a371' : '#645f5157', ...pebble, radius, radius * .32);
  }
}

function leftWall(ctx, project) {
  const height = 4.85;
  const near = 4;
  const far = 132;
  const rim = .135;
  const floorNear = project(leftBank,0,near);
  const faceTop = project(leftBank,height,near);
  const faceFar = project(leftBank,height,far);
  const wash = ctx.createLinearGradient(0, faceTop[1], faceFar[0] * .73, floorNear[1]);
  wash.addColorStop(0, '#c1bba3');
  wash.addColorStop(.53, '#aaa894');
  wash.addColorStop(1, '#777f73');
  polygon(ctx,wash,[faceTop,faceFar,project(leftBank,0,far),floorNear]);
  polygon(ctx, '#59695828', [
    project(leftBank,0,near),project(leftBank,.29,near),project(leftBank,.39,16),project(leftBank,.23,24),
    project(leftBank,.37,43),project(leftBank,.2,55),project(leftBank,.35,96),project(leftBank,.16,far),
    project(leftBank,0,far),
  ]);

  for (let z = 128; z > near; z -= 3.5) {
    const streak = .1 + noise(z) * .37;
    const start = project(leftBank,height-rim,z);
    const mid = project(leftBank,height * streak,z);
    const foot = project(leftBank,.12,z);
    const width = clamp((floorNear[1]-faceTop[1]) * .0085 / (z / 4), .38, 3);
    line(ctx, '#5e645341', width,[start,mid,foot]);
    line(ctx, '#e9d5ad4b', width * .65,[project(leftBank,height-.13,z-.16),project(leftBank,.17,z-.16)]);
    polygon(ctx, z % 7 < 3.5 ? '#665d4321' : '#f2dbab18', [
      start, project(leftBank,height-rim,z+.25), project(leftBank,height * streak,z+.36), mid,
    ]);
  }
  const coping = [faceTop,faceFar,project(leftBank,height-rim,far),project(leftBank,height-rim,near)];
  polygon(ctx, '#c2b99d', coping);
  line(ctx, '#d6ccb17a', .9,[faceTop,faceFar]);
  line(ctx, '#434c4263', 1.85,[floorNear,project(leftBank,0,far)]);

  // A continuous mesh fence recedes with the longitudinal wall.
  const fenceX = leftBank - .16;
  const panels = 23;
  for (let panel = panels - 1; panel >= 0; panel--) {
    const z = 5.7 + panel * 5.04;
    const next = z + 5.04;
    const foot = project(fenceX,height,z);
    const top = project(fenceX,height+1.32,z);
    const farFoot = project(fenceX,height,next);
    const farTop = project(fenceX,height+1.32,next);
    polygon(ctx, '#283e372f',[top,farTop,farFoot,foot]);
    line(ctx, '#3d4e48', clamp(23/z,.54,2.3), [foot,top,farTop]);
    for (let strand = 1; strand < 9; strand++) {
      const at = mix(z,next,strand/9);
      const before = Math.max(z,at-1.22);
      const after = Math.min(next,at+1.22);
      line(ctx, '#41483a67', .62,[project(fenceX,height+.06,before),project(fenceX,height+1.28,after)]);
      line(ctx, '#41483a67', .62,[project(fenceX,height+1.28,before),project(fenceX,height+.06,after)]);
    }
  }
}

function divider(ctx, project) {
  const noseTop = project(dividerX,dividerHeight,dividerTip);
  const noseBase = project(dividerX,0,dividerTip);
  const farTop = project(dividerX,dividerHeight,125);
  const farBase = project(dividerX,0,125);
  const shadowSide = ctx.createLinearGradient(...farTop,...noseBase);
  shadowSide.addColorStop(0,'#828478');
  shadowSide.addColorStop(1,'#6d786e');
  polygon(ctx,shadowSide,[farTop,noseTop,noseBase,farBase]);
  for (let z = 123; z > dividerTip; z -= 5) {
    line(ctx,'#59665974',.9,[project(dividerX,dividerHeight-.05,z),project(dividerX,.03,z)]);
  }

  const outer = dividerX + dividerWidth;
  const outerTop = project(outer,dividerHeight,dividerTip);
  const outerBase = project(outer,0,dividerTip);
  const face = ctx.createLinearGradient(...noseTop,...outerBase);
  face.addColorStop(0,'#b0a58c');
  face.addColorStop(.61,'#9e9786');
  face.addColorStop(1,'#7c8075');
  polygon(ctx,face,[noseTop,outerTop,outerBase,noseBase]);
  polygon(ctx,'#aeb4a1',[noseTop,outerTop,project(outer,dividerHeight-.1,dividerTip),
    project(dividerX,dividerHeight-.1,dividerTip)]);
  line(ctx,'#d9cbaa',1.15,[noseBase,noseTop,outerTop]);
  for (let rib = 1; rib < 19; rib++) {
    const x = mix(dividerX,outer,rib/19);
    const lip = project(x,dividerHeight-.14,dividerTip);
    const base = project(x,.04,dividerTip);
    line(ctx,rib % 4 === 0 ? '#5d5d4e75' : '#6664552f',rib % 4 === 0 ? 1.35 : .7,[lip,base]);
    if (rib % 4 === 0) line(ctx,'#e1ccb753',.75,[
      project(x+.045,dividerHeight-.14,dividerTip),project(x+.045,.05,dividerTip),
    ]);
  }
  polygon(ctx,'#434b3b4f',[noseBase,outerBase,project(outer+.25,0,dividerTip-3.1),
    project(dividerX+.29,0,dividerTip-3.1)]);
}

function spray(ctx, x, y, scale, age) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, scale * .46);
  light.addColorStop(0, '#fff4d4e0');
  light.addColorStop(.35, '#e99f6395');
  light.addColorStop(1, '#e99f6300');
  ellipse(ctx, light, x, y, scale * .48, scale * .24);
  for (let i = 0; i < 38; i++) {
    const t = (age * 1.48 + noise(i + 160)) % 1;
    const spread = noise(i + 390);
    const dx = scale * (.07 + spread * 1.22) * t;
    const dy = -scale * (.06 + noise(i + 610) * .72) * Math.sin(t * Math.PI);
    ctx.globalAlpha = 1 - t;
    line(ctx, i % 3 === 0 ? '#fff5df' : '#ffb981', clamp(scale/110,.45,2), [
      [x + dx - scale * (.03 + spread * .055),y + dy + scale * .03],
      [x + dx,y + dy],
    ]);
  }
  ctx.globalAlpha = 1;
}

export function drawJunctionFlight(ctx, w, h, state) {
  const progress = clamp(state.phaseProgress,0,1);
  const descent = Math.min(1,progress/FLIGHT_CONTACT_PROGRESS);
  const airborne = progress<FLIGHT_CONTACT_PROGRESS;
  const touchdown = Math.max(0,(progress-FLIGHT_CONTACT_PROGRESS)/(1-FLIGHT_CONTACT_PROGRESS));
  const horizon = h * mix(.865,.754,smooth(progress));
  const focal = h * 1.84;
  const horizontalFocal = Math.min(focal,w * 1.12);
  const eye = mix(.69,.91,progress);
  const center = w * .48;
  const project = (x,y,z) => [center + (x+.62) * horizontalFocal/z, horizon + (eye-y) * focal/z];

  sky(ctx,w,h,horizon);
  for (let i = 12; i >= 0; i--) {
    const z = 16 + i * 6.7;
    tree(ctx,project,leftBank-1.35-noise(i + 25)*3.4,z,4.8,2.3+noise(i + 55)*3.45,i + 13);
    tree(ctx,project,rightBank+1.2+noise(i + 33)*4.2,z+4,5.45,2.55+noise(i + 70)*3.83,i + 31);
  }
  canalFloor(ctx,project,w,h,horizon);
  polygon(ctx,'#929283',[
    project(rightBank,5.4,4),project(rightBank,5.4,140),project(rightBank,0,140),project(rightBank,0,4),
  ]);
  line(ctx,'#c0b49e8c',1.4,[project(rightBank,5.4,4),project(rightBank,5.4,140)]);
  for (let z = 130; z > 4; z -= 5) {
    line(ctx,'#666c5e54',Math.max(.55,13/z),[project(rightBank,5.37,z),project(rightBank,.11,z)]);
  }
  leftWall(ctx,project);
  divider(ctx,project);

  // The front wheel leaves the divider lip and drops toward the center of the merged channel.
  const z = mix(dividerTip - .55, 12.05, progress ** 1.19);
  const steering = clamp(state.playerX ?? 0,-4.5,4.5);
  const x = mix(dividerX + .59,-.31,smooth(Math.min(1,descent * 1.12))) + steering * progress * .33;
  const y = (dividerHeight+.37)*(1-descent**1.58) + Math.sin(descent*Math.PI)*.42 +
    Math.sin(touchdown*Math.PI)*.081;
  const bike = project(x,y,z);
  const ground = project(x,0,z);
  const width = 1.58*focal/z;
  const shadow = ctx.createRadialGradient(...ground,0,...ground,width*(.51+y*.054));
  shadow.addColorStop(0,airborne ? '#303d3952' : '#2d373567');
  shadow.addColorStop(1,'#303d3900');
  ellipse(ctx,shadow,...ground,width*(.51+y*.054),width*(.094+y*.008));
  if (touchdown > 0) spray(ctx, ground[0]+width*.11, ground[1], width, touchdown);
  drawBike(ctx,...bike,width,{
    kind:'t800',front:true,airborne,shadow:false,
    angle:clamp((state.lean ?? 0)*.54,-.55,.55),
    bank:clamp((state.lean ?? 0)*.43,-.48,.48),
  });
}
