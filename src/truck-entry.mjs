const impactAt = 1.08;
const departureAt = 1.60;
const landingAt = 2.90;
const settleAt = 3.22;
const runTime = 4.7;

const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(n, hi));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const noise = seed => {
  const n = Math.sin(seed * 57.17 + 12.76) * 39417.13;
  return n - Math.floor(n);
};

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

function disc(ctx, color, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function sky(ctx, w, h, panorama, horizon, shift) {
  const wash = ctx.createLinearGradient(0, 0, 0, h * .68);
  wash.addColorStop(0, '#476877');
  wash.addColorStop(.64, '#8ca1a1');
  wash.addColorStop(1, '#c4bcab');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  if (panorama?.complete && panorama.naturalWidth > 0) {
    const zoom = Math.max(w * 1.12 / panorama.naturalWidth, horizon / (panorama.naturalHeight * .9));
    const width = panorama.naturalWidth * zoom;
    const height = panorama.naturalHeight * zoom;
    ctx.drawImage(panorama,(w-width)*.5+shift,horizon-height*.90,width,height);
    ctx.fillStyle='#566d6926';
    ctx.fillRect(0,0,w,horizon);
  }
  const tint = ctx.createRadialGradient(w * .16,h * .12,0,w * .16,h * .12,Math.max(w,h) * .48);
  tint.addColorStop(0,'#ffe8b66b');
  tint.addColorStop(1,'#ffe8b600');
  ctx.fillStyle=tint;
  ctx.fillRect(0,0,w,horizon);
}

function dust(ctx, x, y, age, size, drift, opacity) {
  if (age < 0 || age > 1.65) return;
  const deposited = Math.min(1,age * 5 + .15);
  for (let i = 0; i < 15; i++) {
    const side = noise(800 + i) - .49;
    const rise = noise(190 + i * 2);
    const radius = size * (.08 + noise(471 + i) * .15) * (deposited + age * .34);
    const px = x + (side * size * 1.85 + drift) * age + side * size * .32;
    const py = y - size * ((age * .25 + .11) * rise + .046);
    const plume = ctx.createRadialGradient(px,py,0,px,py,radius);
    plume.addColorStop(0,i % 3 === 0 ? '#d7cdb9bc' : '#c7b99c9e');
    plume.addColorStop(.42,'#c0ae8e73');
    plume.addColorStop(1,'#b0a38300');
    ctx.globalAlpha=opacity*deposited*clamp(1-age/1.65);
    disc(ctx,plume,px,py,radius,radius * .79);
  }
  ctx.globalAlpha=1;
}

function fragments(ctx, x, y, age, size, spread, floor) {
  if (age < 0 || age > 2.2) return;
  const colors=['#d6cbb5','#a49c8a','#7d786b','#c9bca5','#969080'];
  for (let i = 0; i < 58; i++) {
    const n = noise(i + 71);
    const t = age - noise(i + 138) * .15;
    if (t < 0 && i >= 12) continue;
    const elapsed = Math.max(0,t);
    const leftRight = noise(i + 410) - .5;
    const step = size * Math.pow(n,2.25) * .077 + .56;
    const px = x + (leftRight * size * spread + step * 2.1) * elapsed + leftRight * size * .61;
    const base = y + size * .052 * noise(81 + i);
    const py = Math.min(floor,base + size * (elapsed * elapsed * .91 - elapsed * (.12 + noise(i + 95) * .87)));
    const roll = (n - .5) * 3 + elapsed * (leftRight + .25) * 10;
    ctx.globalAlpha = clamp(1.2 - age * .48);
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(roll);
    polygon(ctx,colors[i % colors.length],[[-step * .84,-step * .22],[step * .62,-step * .54],
      [step,step * .16],[step * .16,step * .61],[-step * .73,step * .34]]);
    if (step > 2) line(ctx,'#e3d7c4b5',.7,[[-step*.76,-step*.23],[step*.62,-step*.52],[step*.94,step*.13]]);
    ctx.restore();
  }
  ctx.globalAlpha=1;
}

const floorHalf = 4.65;
const bankHalf = 5.25;
const bankHeight = 4.25;
const deckHeight = 5.15;
const launchZ = 20;
const approachStartZ = 30.5;
const bridgeEndZ = 39;
const pixelsPerMeter = 61.803;
const truckWheelbase = 5.05;
const canalNear = 1.9;
const canalFar = 106;

function openingView(w,h,eye,horizon,cameraX,focusZ,zoom=1) {
  const focal = Math.min(h*1.39*zoom,w*1.29);
  const pan = Math.atan2(-cameraX,focusZ);
  const cos = Math.cos(pan), sin = Math.sin(pan);
  const project = (x,y,z) => {
    const lateral = x-cameraX;
    const scale = focal / Math.max(canalNear,z*cos+lateral*sin);
    return [w*.5+(lateral*cos-z*sin)*scale, h*horizon+(eye-y)*scale, scale];
  };
  return project;
}

function drawCanal(ctx,project,w,h,panorama,horizon) {
  const near = canalNear, far = canalFar;
  sky(ctx,w,h,panorama,h*horizon,0);
  const concrete = ctx.createLinearGradient(0,h*horizon,0,h);
  concrete.addColorStop(0,'#9e9c8b');
  concrete.addColorStop(1,'#b2a996');
  polygon(ctx,concrete,[project(-floorHalf,0,near),project(floorHalf,0,near),
    project(floorHalf,0,far),project(-floorHalf,0,far)]);
  polygon(ctx,'#516c6a91',[project(-1.65,.015,near),project(-.66,.015,near),
    project(-.66,.015,far),project(-1.65,.015,far)]);
  line(ctx,'#b0b8a374',1,[project(-.62,.022,near),project(-.62,.022,far)]);

  for (const side of [-1,1]) {
    const foot = side*floorHalf, lip = side*bankHalf, outer=side*110;
    const face = ctx.createLinearGradient(0,h*.28,0,h*.89);
    face.addColorStop(0,side<0 ? '#beb69e' : '#aaa48e');
    face.addColorStop(1,side<0 ? '#8c9387' : '#79847d');
    polygon(ctx,'#898d73', [project(lip,bankHeight,near),project(outer,bankHeight,near),
      project(outer,bankHeight,far),project(lip,bankHeight,far)]);
    polygon(ctx,face,[project(lip,bankHeight,near),project(lip,bankHeight,far),
      project(foot,0,far),project(foot,0,near)]);
    line(ctx,'#d1c6a892',1.3,[project(lip,bankHeight,near),project(lip,bankHeight,far)]);
    line(ctx,'#5b685e96',1.4,[project(foot,0,near),project(foot,0,far)]);

    for (let z=102; z>=3.3; z-=3.25) {
      const top=project(lip,bankHeight,z);
      const base=project(foot,0,z);
      const post=project(lip,bankHeight+.61,z);
      line(ctx,'#535c525f',clamp(top[2]*.024,.46,2.4),[top,base]);
      line(ctx,'#455b4c9c',clamp(top[2]*.031,.44,2.4),[top,post]);
    }
    line(ctx,'#536452b6',1.25,[project(lip,bankHeight+.61,near),project(lip,bankHeight+.61,far)]);
  }

  for (let z=102; z>2; z-=4.8) {
    const edge=project(-floorHalf,.018,z);
    line(ctx,'#5e685648',clamp(edge[2]*.018,.45,1.65),[edge,project(floorHalf,.018,z)]);
  }
  for (let i=0;i<77;i++) {
    const x=(noise(i+126)-.5)*(floorHalf*1.93);
    const z=2.2+19*noise(193+i)**1.58;
    const [px,py,scale]=project(x,.022,z);
    const spot=Math.min(4.8,scale*(.025+noise(i+644)*.026));
    disc(ctx,i%6===0 ? '#ddd1b66b' : '#65736556',px,py,spot,spot*.28);
  }
}

function drawBridge(ctx,project,breach) {
  const left=-11,right=11,z=launchZ;
  const deckFront=(x,y)=>project(x,y,z);
  const face=[deckFront(left,deckHeight),deckFront(right,deckHeight),
    deckFront(right,deckHeight-.64),deckFront(left,deckHeight-.64)];
  polygon(ctx,'#b6af98',face);
  polygon(ctx,'#56615a',[face[3],face[2],project(right,deckHeight-.64,bridgeEndZ),
    project(left,deckHeight-.64,bridgeEndZ)]);
  line(ctx,'#e4d3b5b5',1.5,[face[0],face[1]]);

  const opening = breach<0 ? 0 : 1.93*smooth(clamp(breach/.30));
  const railTop = deckHeight+1.0;
  for (const [a,b] of [[left,-opening],[opening,right]]) {
    const top=deckFront(a,railTop);
    polygon(ctx,'#bbb198',[top,deckFront(b,railTop),deckFront(b,deckHeight),deckFront(a,deckHeight)]);
    line(ctx,'#e4d5bbad',1.2,[top,deckFront(b,railTop)]);
    for (let x=Math.ceil(a);x<b;x++) {
      line(ctx,'#76786878',.9,[deckFront(x,railTop-.04),deckFront(x,deckHeight+.02)]);
    }
  }
  if (opening>.12) {
    for (const edge of [-1,1]) {
      const x=opening*edge;
      const points=[deckFront(x,railTop),deckFront(x-edge*.12,railTop-.22),
        deckFront(x+edge*.09,railTop-.48),deckFront(x-edge*.10,railTop-.72),deckFront(x,deckHeight)];
      polygon(ctx,'#777669',points);
      line(ctx,'#e6d6b4aa',1.15,points);
    }
  }
}

function paintEntryTruck(ctx,drawTruck,axle,pitch) {
  const [x,y,scale]=axle;
  const factor = scale / pixelsPerMeter;
  if(pitch===undefined) {
    drawTruck(ctx,x,y+(294-305.62)*factor,200*factor,{front:true,shadow:false});
  } else {
    drawTruck(ctx,x,y,200*factor,{front:true,dropPitch:pitch,shadow:false});
  }
}

function truckGround(ctx,project,z,fly,landing) {
  const wheel = (axle,side) => project(side,.025,z+axle);
  const footprint = [wheel(-.24,-1.2),wheel(-.24,1.2),
    wheel(truckWheelbase+.30,1.2),wheel(truckWheelbase+.30,-1.2)];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(...project(-floorHalf,0,canalNear).slice(0,2));
  ctx.lineTo(...project(floorHalf,0,canalNear).slice(0,2));
  ctx.lineTo(...project(floorHalf,0,canalFar).slice(0,2));
  ctx.lineTo(...project(-floorHalf,0,canalFar).slice(0,2));
  ctx.closePath();
  ctx.clip();
  ctx.globalAlpha=landing<0 ? mix(.25,.60,fly) : .89;
  polygon(ctx,'#26393050',footprint);
  if (landing>=0) {
    for (const axle of [0,truckWheelbase-1.29,truckWheelbase]) {
      const weight = axle===0 ? 1 : smooth(clamp(landing/(settleAt-landingAt)));
      ctx.globalAlpha=weight;
      for (const side of [-1.04,1.04]) {
        const [px,py,scale]=wheel(axle,side);
        disc(ctx,'#293a3173',px,py+.025*scale,.24*scale,.087*scale);
      }
    }
  }
  ctx.restore();
}

function bridgeApproach(ctx,w,h,time,breach,shake,drawTruck,panorama) {
  const progress = smooth(clamp(time/departureAt));
  const horizon=.61;
  const project=openingView(w,h,2.05,horizon,0,launchZ,1.14);
  const axle=project(0,deckHeight,mix(approachStartZ,launchZ,progress));
  ctx.save();
  ctx.translate(...shake);
  drawCanal(ctx,project,w,h,panorama,horizon);

  // This head-on camera is below the road. The deck hides the truck at and below its front edge.
  const deckEdgeY=project(0,deckHeight,launchZ)[1];
  ctx.save();
  ctx.beginPath();
  ctx.rect(-4,-4,w+8,deckEdgeY+4);
  ctx.clip();
  paintEntryTruck(ctx,drawTruck,axle);
  ctx.restore();
  drawBridge(ctx,project,breach);
  if (breach>=0) {
    const [x,y,scale]=project(0,deckHeight+.4,launchZ);
    const floor=project(0,0,launchZ)[1];
    dust(ctx,x,y,breach,4.1*scale,0,1);
    fragments(ctx,x,y,breach,3.4*scale,2.2,floor);
  }
  ctx.restore();
}

function contact(ctx, x, y, age, size) {
  if (age < 0 || age > .24) return;
  const hot=ctx.createRadialGradient(x,y,0,x,y,size*.18);
  hot.addColorStop(0,'#fff0cc8f');
  hot.addColorStop(.36,'#e7ad6775');
  hot.addColorStop(1,'#e7ad6700');
  ctx.globalAlpha=clamp(1-age/.24);
  disc(ctx,hot,x,y,size*.23,size*.052);
  for(let i=0;i<22;i++){
    const t=age+noise(i+19)*.07;
    const dx=t*size*(.28+noise(i+1222)*1.1);
    const dy=t*size*(.16+noise(i+207)*.56);
    line(ctx,i%3===0?'#fff3d0':'#f8c484',Math.max(.65,size*.0021),
      [[x+dx-size*.027,y-dy*.76],[x+dx,y-dy]]);
  }
  ctx.globalAlpha=1;
}

function truckDrop(ctx,w,h,time,breach,landing,shake,drawTruck,panorama) {
  const fly=clamp((time-departureAt)/(landingAt-departureAt));
  const roll=clamp(landing/(runTime-landingAt));
  const horizon=mix(.61,.565,fly);
  const eye=mix(2.10,1.99,fly);
  const project=openingView(w,h,eye,horizon,4.1,14.7);
  const z=mix(launchZ,10.2,fly)-2.05*roll;
  const height=landing<0 ? deckHeight*(1-fly**1.82)+.23*Math.sin(fly*Math.PI) : 0;
  const settle=smooth(clamp(landing/(settleAt-landingAt)));
  const pitch=32*smooth(fly)*(1-settle);
  const axle=project(0,height,z);
  const ground=project(0,0,z);
  const lip=project(0,deckHeight+.36,launchZ);

  ctx.save();
  ctx.translate(...shake);
  drawCanal(ctx,project,w,h,panorama,horizon);
  drawBridge(ctx,project,breach);
  truckGround(ctx,project,z,fly,landing);
  dust(ctx,lip[0],lip[1],breach-.36,4.4*lip[2],-1.4*lip[2],.78);
  if (landing>=0) {
    dust(ctx,ground[0]+ground[2]*1.32,ground[1],landing,4.2*ground[2],ground[2]*.74,.92);
  }
  paintEntryTruck(ctx,drawTruck,axle,pitch);
  fragments(ctx,lip[0],lip[1],breach-.37,3.4*lip[2],2.2,ground[1]);
  if (landing>=0) {
    contact(ctx,ground[0],ground[1],landing,2.8*ground[2]);
    dust(ctx,ground[0],ground[1],landing,3.05*ground[2],-ground[2]*.56,.58);
  }
  ctx.restore();
}

export function drawTruckEntry(ctx,w,h,scene,drawTruck,panorama) {
  const time = clamp(scene.time,0,runTime);
  const breach = (scene.breached ?? time >= impactAt) ? Math.max(0,time-impactAt) : -1;
  const landing = (scene.landed ?? time >= landingAt) ? Math.max(0,time-landingAt) : -1;
  const size = Math.min(h,w*.94);
  const shakeAmount = scene.motion === false ? 0 : size*.009*(
    (breach >= 0 ? clamp(1-breach/.26) : 0) + (landing >= 0 ? clamp(1-landing/.36) : 0)
  );
  const shake = [Math.sin(time*101)*shakeAmount,Math.cos(time*80)*shakeAmount*.48];
  if (time < departureAt) {
    bridgeApproach(ctx,w,h,time,breach,shake,drawTruck,panorama);
  } else {
    truckDrop(ctx,w,h,time,breach,landing,shake,drawTruck,panorama);
  }
}
