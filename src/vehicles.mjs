const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function paint(ctx, points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(ctx, points, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function box(ctx, fill, x, y, width, height) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
}

function ellipse(ctx, x, y, radiusX, radiusY, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, radiusX, radiusY, 0, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function ramp(ctx, x1, y1, x2, y2, stops) {
  const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
  stops.forEach(([point, color]) => gradient.addColorStop(point, color));
  return gradient;
}

function shadow(ctx, width, height) {
  const glow = ctx.createRadialGradient(1, -3, 0, 1, -3, width);
  glow.addColorStop(0, '#131b22aa');
  glow.addColorStop(.56, '#17212a74');
  glow.addColorStop(1, '#17212a00');
  ctx.save();
  ctx.scale(1, height / width);
  ellipse(ctx, 1, -3, width, width, glow);
  ctx.restore();
}

function lamp(ctx, x, y, width, height, skin, core, intensity = 0) {
  box(ctx, skin, x, y, width, height);
  box(ctx, core, x + width * .12, y + height * .22, width * .76, height * .31);
  if (intensity <= 0) return;
  ctx.save();
  ctx.globalAlpha *= intensity;
  const bloom = ctx.createRadialGradient(x + width / 2, y + height / 2, 0, x + width / 2, y + height / 2, width * 1.35);
  bloom.addColorStop(0, core);
  bloom.addColorStop(1, 'transparent');
  ellipse(ctx, x + width / 2, y + height / 2, width * 1.35, width * .9, bloom);
  ctx.restore();
}

function rearTire(ctx, x, y, width, height, chunky, detail) {
  const bottom = y + height;
  paint(ctx, [x + 3, y, x + width - 3, y, x + width, y + 3, x + width, bottom - 4,
    x + width - 4, bottom, x + 4, bottom, x, bottom - 4, x, y + 4],
  ramp(ctx, x, y, x + width, y, [[0, '#10141a'], [.24, '#2d333b'], [.66, '#22272f'], [1, '#0e1319']]));
  if (!detail) return;
  for (let offset = 5; offset < height - 3; offset += chunky ? 5.6 : 4.8) {
    const row = y + offset;
    line(ctx, [x + 1, row - 1, x + width * .34, row + .9, x + width * .49, row - .5], '#060a10', chunky ? 1.45 : .66);
    line(ctx, [x + width * .58, row + .2, x + width * .78, row + .7, x + width - 2, row - .8], '#090d13', chunky ? 1.58 : .7);
    if (chunky) line(ctx, [x + width * .85, row - .9, x + width - 1, row - 2.1], '#51545a', .48);
  }
}

function exhaust(ctx, x, y, width, endX, endY) {
  const chrome = ramp(ctx, x - width * .5, y, x + width * .55, y, [
    [0, '#343f49'], [.18, '#748898'], [.39, '#c8d5d9'], [.51, '#eef0e4'], [.63, '#7f919d'], [1, '#39424b'],
  ]);
  paint(ctx, [x - width * .52, y, x + width * .46, y - 1, endX + width * .54, endY,
    endX + width * .46, endY + 3, endX - width * .45, endY + 4, endX - width * .55, endY + 1], chrome);
  ellipse(ctx, endX, endY + 2, width * .43, width * .17, '#19202a');
}

function dirtBikeWheel(ctx, project, z, radius, halfTread, yaw, detail) {
  const [x,y] = project(0,radius,z);
  const side = Math.sin(yaw);
  const tread = halfTread*Math.cos(yaw);
  const sideWidth = radius*Math.abs(side);
  const center = x-sideWidth*.13;
  const width = tread+sideWidth;
  ellipse(ctx,center,y,width,radius,ramp(ctx,center-width,y-4,center+width,y+11,
    [[0,'#171b1d'],[.27,'#47494a'],[.54,'#2b2c2b'],[.86,'#181d20'],[1,'#121719']]));
  if (detail) {
    const patch = x-side*radius*.55;
    for (let offset=-.77; offset<.82; offset+=.20) {
      const row = y+offset*radius;
      const shoulder = tread*Math.sqrt(1-offset*offset);
      line(ctx,[patch-shoulder,row-1,patch-shoulder*.48,row-1.1,patch-shoulder*.18,row+1.35], '#101518',2.05);
      line(ctx,[patch+shoulder*.11,row+1.4,patch+shoulder*.52,row-1,patch+shoulder,row-.7], '#121718',1.8);
      line(ctx,[patch-shoulder*.75,row+.6,patch-shoulder*.42,row+.5], '#777063',.8);
    }
  }
  if (Math.abs(side) < .055) return;

  const rimRadius = radius-4.6;
  const rimX = x+Math.sign(side)*tread*.24;
  const rimWidth = rimRadius*Math.abs(side);
  ellipse(ctx,rimX,y,rimWidth,rimRadius,'#aaa99e');
  ellipse(ctx,rimX,y,rimWidth*.84,rimRadius-1.55,'#262b2e');
  if (detail) {
    for (let spoke=0; spoke<12; spoke++) {
      const angle = spoke*TAU/12;
      const root = angle+(spoke%2 ? .68 : -.68);
      line(ctx,[rimX+Math.sin(root)*rimWidth*.23,y+Math.cos(root)*4,
        rimX+Math.sin(angle)*rimWidth*.88,y+Math.cos(angle)*(rimRadius-1.7)], '#ccc7ad',.72);
    }
  }
  ellipse(ctx,rimX,y,Math.max(1.2,rimWidth*.27),5,'#7e817b');
  ellipse(ctx,rimX,y-.3,Math.max(.75,rimWidth*.115),1.8,'#d8d7c4');
}

function rolledDirtBikeWheel(ctx, project, z, radius, tread, nearSide, detail) {
  const point = (x,size,angle) => project(x,radius+size*Math.cos(angle),z+size*Math.sin(angle));
  const ring = (x,size) => Array.from({length:20},(_,index)=>point(x,size,index*TAU/20));
  const near = tread*nearSide;
  const farRing = ring(-near,radius);
  const nearRing = ring(near,radius);
  paint(ctx,farRing.flat(),'#202426');
  for (let i=0; i<nearRing.length; i++) {
    const next = (i+1)%nearRing.length;
    paint(ctx,[...farRing[i],...farRing[next],...nearRing[next],...nearRing[i]],i%2 ? '#2d302f' : '#383a38');
  }
  paint(ctx,nearRing.flat(),'#25282a');
  paint(ctx,ring(near,radius-4.6).flat(),'#a5a798');
  paint(ctx,ring(near,radius-6.3).flat(),'#303635');
  if (detail) {
    const hub = project(near,radius,z);
    for (let spoke=0; spoke<12; spoke++) {
      line(ctx,[...hub,...point(near,radius-6.6,spoke*TAU/12)],'#b9b7a8',.84);
    }
  }
  paint(ctx,ring(near,4.7).flat(),'#7c837c');
}

function dirtBikeFrame(ctx, detail, angle, roll=0) {
  const yaw = angle*1.08;
  const side = Math.sin(yaw);
  const axial = Math.cos(yaw);
  const lean = Math.sin(roll);
  const rise = Math.cos(roll);
  // The tread and, as it falls, the outer handlebar set the bike's clearance above the road.
  const floor = Math.max(9.3*Math.abs(lean),34*Math.abs(lean)-82*rise);
  const project = (x,y,z) => {
    const across = x*rise+y*lean;
    return [across*axial+z*side,-(y*rise-x*lean+floor)-(z*axial-across*side)*.24];
  };
  const wheels = (z,radius,tread) => {
    if (roll) rolledDirtBikeWheel(ctx,project,z,radius,tread,Math.sign(side-.24*lean) || 1,detail);
    else dirtBikeWheel(ctx,project,z,radius,tread,yaw,detail);
  };
  const panels = (vertices,color) => paint(ctx,vertices.flatMap(vertex=>project(...vertex)),color);
  const tubes = (vertices,color,width) => line(ctx,vertices.flatMap(vertex=>project(...vertex)),color,width);
  const farSide = side < 0 ? 1 : -1;
  const nearSide = -farSide;
  const steel = ramp(ctx,-12,-62,46,-29,[[0,'#555c5b'],[.45,'#acb1a6'],[.65,'#838980'],[1,'#44494a']]);
  const plastic = ramp(ctx,-18,-81,23,-55,[[0,'#f5efe2'],[.62,'#d9d6c8'],[1,'#8f938b']]);
  const red = ramp(ctx,-12,-84,35,-57,[[0,'#e76647'],[.37,'#c24231'],[.77,'#963025'],[1,'#652320']]);

  wheels(65,28,6.6);
  for (const fork of [farSide,nearSide]) {
    tubes([[fork*8,73,47],[fork*8,57,54],[fork*8,28,65]],'#32393c',5.2);
    tubes([[fork*8,72,48],[fork*8,54,55],[fork*8,29,65]],steel,3.35);
    if (detail) tubes([[fork*8-.8,69,49],[fork*8-.8,44,59],[fork*8-.8,32,64]],'#d5d4c4',.9);
  }
  panels([[-8.5,57,53],[8.5,57,53],[10.5,58,66],[8.5,52,86],[4.6,51,89],
    [-4.6,51,89],[-8.5,52,86],[-10.5,58,66]], '#a9ada0');
  panels([[-8.5,58,53],[8.5,58,53],[10.5,60,66],[8.5,54,86],[4.6,53,89],
    [-4.6,53,89],[-8.5,54,86],[-10.5,60,66]],plastic);

  tubes([[farSide*8,24,0],[farSide*9,32,31],[farSide*9,49,39]], '#383c3a',5);
  panels([[-11,39,18],[11,39,18],[13,36,34],[10,24,43],[7,20,29],
    [-7,20,29],[-10,24,42],[-13,35,32]],'#4c514a');
  // Keep the cylinder and crankcase visible below the seat, including in a straight rear view.
  panels([[-12,43,22],[11,43,22],[14,36,26],[13,26,28],[8,22,28],
    [-8,22,28],[-14,27,27],[-15,34,25]],steel);
  panels([[nearSide*10,50,29],[nearSide*11,47,40],[nearSide*13,31,43],
    [nearSide*14,25,34],[nearSide*14,26,22],[nearSide*12,34,23]],steel);
  const [caseX,caseY] = project(nearSide*13,30,29);
  ellipse(ctx,caseX,caseY,5.8,5.4,'#777f77');
  ellipse(ctx,caseX-.55,caseY-.45,4.4,4.0,'#a9ab98');
  if (detail) {
    for (let height=36; height<=47; height+=2.3) {
      tubes([[nearSide*11.5,height,26],[nearSide*11.5,height,39]],'#c2bfa8',1.05);
      tubes([[-11,height-2,21],[11,height-2,21]],'#c3c3ae',.7);
    }
  }
  wheels(0,25.2,9.3);
  tubes([[nearSide*10,25,0],[nearSide*12,30,24],[nearSide*10,36,34]],'#3c4747',5.4);
  tubes([[nearSide*10,26.6,0],[nearSide*12,30.8,24],[nearSide*10,36,34]],'#949b90',2.45);
  tubes([[nearSide*7,31,39],[nearSide*8,44,45],[nearSide*8,72,45]],'#a94432',3.4);
  tubes([[nearSide*9,33,24],[nearSide*10,53,16],[nearSide*10,65,10]],'#8b8e80',3.05);
  tubes([[nearSide*9,36,28],[nearSide*18,36,27]],'#313a3c',3.65);
  if (detail) {
    tubes([[nearSide*12,27,21],[nearSide*12,25,2]],'#4b3e30',1.05);
    tubes([[nearSide*9,36.7,29],[nearSide*17,36.7,28]],'#949793',.7);
  }
  // The XR's silencer sits under the right fender, with a single small offset outlet.
  tubes([[12,51,30],[14,53,8],[14,52,-10]],'#2d3030',6.7);
  tubes([[12,52,28],[14,54,8],[14,53,-10]],'#94978e',4.8);
  if (detail) tubes([[13,54,15],[14,55,5],[14,54,-8]],'#ded9bd',1.2);
  const [outletX,outletY] = project(14,53,-11);
  ellipse(ctx,outletX,outletY,3.15,2.5,'#858780');
  ellipse(ctx,outletX-.25,outletY+.25,1.85,1.45,'#262928');

  for (const panel of [farSide,nearSide]) {
    panels([[panel*11,62,7],[panel*16,64,28],[panel*17,56,32],[panel*15,43,23],
      [panel*10,46,7],[panel*10,57,2]],'#b7b8a8');
    panels([[panel*10,63,9],[panel*16,65,28],[panel*16,57,29],[panel*14,48,23],
      [panel*11,51,10]],plastic);
    panels([[panel*8,69,12],[panel*17,72,31],[panel*16,70,43],[panel*13,62,45],
      [panel*17,53,31],[panel*17,55,18],[panel*13,54,4],[panel*11,63,5]],red);
    panels([[panel*11,63,4],[panel*13,54,4],[panel*17,55,18],[panel*16,60,18]],'#ab3b28');
    if (detail) tubes([[panel*14,62,10],[panel*16.5,67,26],[panel*17,69,33],[panel*15,66,39]],'#f49a66',.9);
  }
  panels([[-12,69,16],[-13,74,34],[-9,72,45],[9,72,45],[13,74,34],[12,69,16]],red);
  panels([[-10,65,4],[-10,68,24],[-7,70,33],[7,70,33],[10,68,25],[10,65,4],
    [6,63,-5],[-6,63,-5]],'#2c3843');
  if (detail) tubes([[-7,65,0],[-8,67,9],[-8,69,23]],'#606e76',.83);
  panels([[-11,63,9],[11,63,9],[15.5,59,-7],[13,55,-13],[-13,55,-13],[-15.5,59,-7]],red);

  // The white high rear mudguard sits above open space and overhangs the knobby wheel.
  panels([[-10,61,7],[10,61,7],[13.5,57,-10],[10.5,52,-24],[5.5,50,-27],
    [-5.5,50,-27],[-10.5,52,-24],[-13.5,57,-10]],'#777f75');
  panels([[-10,64,8],[10,64,8],[13.5,60,-10],[10.5,54,-24],[5.5,52,-27],
    [-5.5,52,-27],[-10.5,54,-24],[-13.5,60,-10]],plastic);
  if (detail) tubes([[-8.7,54,-23],[-4.5,52.6,-26],[4.5,52.6,-26],[8.7,54,-23]],'#faf0db',1.1);

  tubes([[-7,73,45],[7,73,45]],'#495150',3.3);
  tubes([[-33,79,52],[-24,79,51],[-12,74,48],[12,74,48],[24,79,51],[33,79,52]],'#b5b7a9',2.8);
  tubes([[-33,79,52],[-25,79,51]],'#292d2c',4.2);
  tubes([[25,79,51],[33,79,52]],'#292d2c',4.2);
  if (detail) tubes([[-12,75,48],[-6,68,45],[-7,61,43]],'#303636',1.05);
  return [project(-29,79,51.5),project(29,79,51.5)];
}

function cruiserFrame(ctx, detail) {
  rearTire(ctx,-14,-50,28,50,false,detail);
  paint(ctx,[-30,-49,-15,-76,13,-76,30,-50,25,-37,-24,-37],
    ramp(ctx,0,-75,0,-35,[[0,'#1e2b38'],[1,'#151e29']]));
  line(ctx,[-22,-56,-15,-33,-11,-15],'#9baab0',5.3);
  line(ctx,[20,-56,15,-33,11,-15],'#687e8c',5.1);
  if (detail) {
    line(ctx,[-22,-57,-15,-35,-13,-24],'#dad9cc',1);
    line(ctx,[20,-53,16,-34,13,-24],'#b7c4c8',1);
  }
  exhaust(ctx,29,-50,10.5,25,-13);
  exhaust(ctx,-27,-45,9,-23,-13);
  const fender = ramp(ctx,-29,-66,25,-47,
    [[0,'#10141b'],[.42,'#2b343c'],[.63,'#40494d'],[1,'#1a2d40']]);
  paint(ctx,[-29,-56,-22,-72,-12,-75,15,-74,24,-65,28,-51,17,-45,-19,-45],fender);
  if (detail) {
    line(ctx,[-25,-54,-17,-59,12,-59,25,-53],'#687781',1.1);
    line(ctx,[-26,-51,-17,-46,15,-46,25,-51],'#80919b',1.2);
  }
  paint(ctx,[-21,-48,22,-48,18,-39,-17,-39],
    ramp(ctx,0,-48,0,-39,[[0,'#4a5963'],[.4,'#1c2731'],[1,'#0c141b']]));
  lamp(ctx,-12,-47,24,5.3,'#9d312a','#ff8868',.24);
  if (detail) {
    box(ctx,'#b1aa93',-8,-35,16,6);
    box(ctx,'#4a4e49',-6,-33,11,.85);
    box(ctx,'#666863',-4,-31,7,.84);
  }
}

function frontCruiserRider(ctx, detail, airborne) {
  drawLegs(ctx, true, detail);
  ctx.save();
  if (airborne) ctx.translate(0, 4);
  const leather = ramp(ctx, -39,-126,35,-84, [
    [0,'#5d676a'], [.21,'#29343d'], [.53,'#111a23'], [.76,'#292f36'], [1,'#141b22'],
  ]);
  paint(ctx, [-11,-127,-25,-125,-36,-119,-43,-108,-44,-100,-38,-96,-31,-100,
    -25,-109,-23,-91,-14,-79,14,-79,24,-91,25,-110,32,-99,39,-96,45,-100,
    43,-108,36,-119,25,-125,11,-127], leather);
  paint(ctx, [-11,-127,-3,-122,7,-123,12,-128,17,-121,16,-105,5,-94,-6,-98,-17,-118], '#1c2227');
  paint(ctx, [-15,-124,-24,-119,-20,-112,-23,-108,-7,-97,-11,-114], '#434a4d');
  paint(ctx, [13,-124,22,-121,17,-111,18,-108,8,-99,10,-115], '#343d45');
  if (detail) {
    line(ctx, [-35,-118,-30,-120,-24,-120], '#8e94946f', 1.1);
    line(ctx, [-38,-112,-41,-106,-40,-101], '#7f8b934e', 1.2);
    line(ctx, [35,-116,39,-111,41,-104], '#78848a68', 1.1);
    line(ctx, [-4,-99,10,-85], '#898c855e', 1.04);
    line(ctx, [-18,-107,-10,-99], '#a9aba36f', .76);
  }

  paint(ctx, [-8,-132,8,-132,10,-123,5,-119,-5,-119,-10,-124], '#885f4f');
  ellipse(ctx,-12,-138,2.4,4.5,'#9e7158');
  ellipse(ctx,12,-138,2.4,4.4,'#a4795d');
  paint(ctx, [-12,-147,-8,-152,7,-152,12,-146,12,-136,10,-128,6,-124,-6,-124,-11,-129,-13,-139],
    ramp(ctx,-12,-149,12,-128,[[0,'#d4a483'],[.4,'#bd8d6b'],[.71,'#a87557'],[1,'#765343']]));
  paint(ctx, [-13,-139,-15,-149,-11,-155,-6,-157,-2,-159,2,-158,8,-158,13,-153,14,-148,
    12,-139,10,-146,6,-149,1,-148,-6,-148,-11,-144,-11,-139],
  ramp(ctx,-15,-155,10,-142,[[0,'#615344'],[.31,'#423a34'],[1,'#1c1d20']]));
  paint(ctx, [-13,-142,-5,-143,-.7,-141,.8,-141,5,-143,13,-142,11,-137,7,-135,2,-136,
    .5,-139,-.7,-139,-2,-136,-7,-135,-11,-137], '#151a20');
  if (detail) {
    line(ctx, [-11,-141,-6,-141.7,-3,-141.1], '#738088', .9);
    line(ctx, [3,-141,6,-141.7,10,-141.3], '#646e73', .85);
    line(ctx, [-.6,-136,-1.4,-132,1.7,-132], '#8a5745', .9);
    line(ctx, [-4,-129,-.5,-129.5,4.4,-129], '#68453b', .85);
    line(ctx, [-9,-153,-4,-155,4,-155,9,-154], '#9080718f', .87);
    line(ctx, [-7,-126,-2,-125,4,-126], '#d4a17d69', .8);
  }
  ctx.restore();
}

function frontCruiser(ctx, detail, options) {
  if (!options.empty) frontCruiserRider(ctx, detail, options.airborne);
  paint(ctx, [-11,-89,11,-89,22,-78,29,-61,24,-43,12,-37,-12,-37,-25,-45,
    -29,-60,-23,-76], '#141e27');
  if (detail) {
    for (const side of [-1,1]) {
      ctx.save();
      ctx.scale(side, 1);
      line(ctx, [14,-70,24,-59,20,-47], '#828f95', 2.25);
      line(ctx, [15,-64,23,-57,19,-48], '#415362', 2.15);
      line(ctx, [23,-48,34,-47], '#52616b', 2.8);
      ctx.restore();
    }
  }
  rearTire(ctx, -12.5,-58,25,58,false,detail);
  const chrome = ramp(ctx, 11,-61,22,-61, [
    [0,'#314552'], [.22,'#728994'], [.43,'#dde4dc'], [.58,'#bac7c7'], [.77,'#657883'], [1,'#293c46'],
  ]);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    paint(ctx, [13,-93,22,-93,21,-55,19,-24,13,-24,12,-55], chrome);
    paint(ctx, [11,-79,22,-79,22,-57,11,-57], chrome);
    if (detail) line(ctx, [12,-58,21,-58], '#121c24', 1.45);
    ellipse(ctx,16,-26,3.75,3.9,'#607783');
    if (detail) ellipse(ctx,16,-26,1.8,1.9,'#bdc9c6');
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(-15,-32);
  ctx.bezierCurveTo(-15,-48,-11,-56,0,-56);
  ctx.bezierCurveTo(11,-56,15,-48,15,-32);
  ctx.quadraticCurveTo(0,-37,-15,-32);
  ctx.fillStyle = ramp(ctx, -15,-48,15,-37,[[0,'#111c26'],[.31,'#435460'],[.59,'#25323d'],[1,'#111b24']]);
  ctx.fill();
  if (detail) line(ctx, [-12,-43,-8,-50,-2,-53,3,-53,10,-49], '#899da578', 1.04);

  line(ctx, [-43,-99,-35,-100,-23,-93,-15,-91,15,-91,23,-93,36,-100,44,-99], '#151f27', 5.1);
  line(ctx, [-43,-100,-35,-101,-22,-94,-14,-92,14,-92,23,-94,36,-101,44,-100], '#9ba9a9', 2.6);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    line(ctx, [31,-99,42,-109,48,-112], '#778b92', 1.6);
    ellipse(ctx, 51,-112,6.5,3.05,'#222e36');
    if (detail) line(ctx, [46,-113,50,-114,55,-113], '#9baaa577', .95);
    line(ctx, [30,-83,34,-88], '#536672', 2);
    ellipse(ctx, 33,-84,4.35,2.9,'#513c2d');
    ellipse(ctx, 33,-84.25,3.25,2.24,'#c08045');
    line(ctx, [40,-99,47,-99], '#222b32', 4);
    if (!options.empty) {
      paint(ctx, [36,-104,42,-105,46,-102,45,-97,40,-96,36,-100],
        ramp(ctx,37,-105,46,-98,[[0,'#b38b70'],[.4,'#9d7358'],[1,'#5f493e']]));
      if (detail) line(ctx, [38,-102,41,-103,44,-102], '#d5a8899b', .92);
    }
    ctx.restore();
  }

  ellipse(ctx,0,-81,17.6,18.2,'#111c24');
  ellipse(ctx,0,-82,16.2,16.55,ramp(ctx,-14,-94,14,-69,[
    [0,'#92a6b2'],[.22,'#edf1e5'],[.45,'#647780'],[.59,'#89989b'],[.77,'#d8dcd0'],[1,'#424c51'],
  ]));
  ellipse(ctx,0,-82,12.8,13.15,'#3d4c51');
  ellipse(ctx,0,-82,11.55,11.85,ramp(ctx,-8,-92,8,-72,[
    [0,'#b8bfb0'],[.2,'#efebce'],[.51,'#f4e5bd'],[.79,'#d4c8a2'],[1,'#8c9487'],
  ]));
  if (detail) {
    for (const x of [-6,-3,0,3,6]) line(ctx, [x,-89,x,-75], '#67766b48', .74);
    line(ctx, [-7,-87,-4,-89,1,-89,6,-87], '#fff7dbb8', 1.22);
    line(ctx, [-8,-75,-4,-72,4,-72,8,-75], '#fff1d878', .92);
  }
}

function drawLegs(ctx, cruiser, detail) {
  const dark = cruiser ? '#182530' : '#202c39';
  const light = cruiser ? '#44505a' : '#637b91';
  const denim = ramp(ctx, -26, -79, 14, -58, [[0, dark], [.27, light], [.56, dark], [1, '#121d28']]);
  paint(ctx, [-18, -94, -35, -81, -33, -62, -24, -46, -13, -48, -21, -67, -11, -80], denim);
  paint(ctx, [18, -93, 33, -79, 34, -59, 25, -46, 13, -47, 22, -65, 11, -83], denim);
  paint(ctx, [-29, -52, -15, -50, -12, -45, -17, -42, -30, -44, -33, -48], '#141d25');
  paint(ctx, [29, -53, 15, -48, 11, -43, 20, -42, 32, -44, 33, -48], '#1b2630');
  if (!detail) return;
  line(ctx, [-35, -81, -31, -66, -25, -54], '#8a92931f', 1.5);
  line(ctx, [27, -83, 30, -65, 25, -56], '#93a0a335', 1.1);
}

function drawHair(ctx, cruiser, detail) {
  const jaw = cruiser ? [-12,-127,-15,-141,-10,-150,-3,-154,10,-150,14,-141,12,-128,6,-123,-7,-123]
    : [-12,-122,-15,-133,-11,-142,-3,-146,7,-147,14,-142,17,-135,12,-123,8,-117,-9,-117];
  paint(ctx, jaw, cruiser ? '#ae8063' : '#b99072');
  const hair = cruiser ? [-14,-130,-17,-145,-11,-152,-6,-153,-2,-157,1,-153,9,-154,14,-150,17,-145,14,-132,10,-130,9,-126,-8,-126,-11,-132]
    : [-15,-120,-18,-129,-18,-137,-13,-144,-4,-149,7,-148,14,-144,18,-138,18,-128,13,-120,9,-126,6,-124,3,-128,-3,-125,-7,-129,-10,-123];
  paint(ctx, hair, ramp(ctx,-18,-145,15,-123, [[0,cruiser ? '#55463b' : '#947553'],
    [.38,cruiser ? '#363434' : '#66472f'],[1,'#191a20']]));
  if (!detail) return;
  line(ctx, cruiser ? [-11,-146,-7,-150,1,-152,7,-151] : [-14,-140,-7,-145,2,-146,9,-143],
    cruiser ? '#a2967970' : '#d6a77692',1.2);
  line(ctx, cruiser ? [-13,-139,-10,-131] : [0,-144,7,-139,9,-130,13,-127], '#ae835d8f',1);
  if (!cruiser) line(ctx, [-11,-139,-14,-131,-13,-124], '#ca996b65',.9);
  line(ctx, [-7,cruiser ? -125 : -121,0,cruiser ? -123 : -118,7,cruiser ? -124 : -121], '#d4a48092',.9);
}

function rider(ctx, cruiser, detail, width, freeSide = 0, grips) {
  ctx.save();
  const height = cruiser ? width : width*1.04;
  ctx.scale(width,height);
  const upper = cruiser ? -129 : -121;
  const sleeve = cruiser ? '#24313c' : '#505c49';
  const highlight = cruiser ? '#67747b' : '#899071';
  const low = cruiser ? '#121a23' : '#343e34';
  const cloth = ramp(ctx, -36, -119, 24, -77, [[0, highlight], [.32, sleeve], [.71, low], [1, '#17222b']]);
  const left = grips || freeSide === -1 ? [-30, upper + 12, -28, -101, -26, -90]
    : [-37, upper + 12, -45, upper + 28, -43, -94, -34, -95, -30, -99, -26, -90];
  const right = grips || freeSide === 1 ? [29, -106, 31, upper + 12]
    : [32, -99, 37, -95, 46, -98, 45, -109, 34, upper + 11];
  if (grips) {
    for (const [index,grip] of grips.entries()) {
      const side = index === 0 ? -1 : 1;
      const x = grip[0]/width;
      const y = grip[1]/height;
      const elbowX = side*37+(x-side*40)*.64;
      const elbowY = y+9+(upper+8-y)*.24;
      const arm = [side*24,upper+7,elbowX,elbowY,x,y];
      line(ctx,arm,'#2f3c34',12.5);
      line(ctx,arm,sleeve,9.8);
      if (detail) line(ctx,[elbowX-1.5,elbowY-2.3,x,y-2.3],'#828964',1.1);
      ellipse(ctx,x,y,4.75,3.5,index === 0 ? '#a78063' : '#ad896d');
    }
  }
  paint(ctx, [-13, upper, -23, upper + 4, ...left, -24, -73, -11, -68, 18, -68, 28, -76,
    28, -94, ...right, 22, upper + 4, 12, upper], cloth);
  if (!grips && freeSide !== -1) {
    paint(ctx, [-22, upper + 3, -31, upper + 9, -37, upper + 19, -28, -98, -26, -93, -21, upper + 16],
      cruiser ? '#61707855' : '#a2ab6762');
    paint(ctx, [-41, -101, -46, -98, -48, -93, -45, -90, -38, -92, -35, -95], '#9e7b61');
  }
  if (!grips && freeSide !== 1) {
    paint(ctx, [17, upper + 4, 30, upper + 9, 40, -100, 31, -100, 24, -94, 21, -108], '#111c2ba0');
    paint(ctx, [39, -100, 45, -99, 48, -95, 46, -91, 39, -92, 36, -94], '#ab8664');
  }
  paint(ctx, [-15, upper - 2, -17, upper + 4, -10, upper + 12, 7, upper + 13, 16, upper + 7, 15, upper - 1],
    cruiser ? '#2c3034' : '#354039');
  if (!cruiser) {
    paint(ctx, [-29,-112,-21,-115,-16,-107,-20,-101,-28,-100,-34,-104], '#717b5469');
    paint(ctx, [-11,-112,1,-114,6,-108,1,-101,-10,-102,-14,-107], '#84926850');
    if (!grips) paint(ctx, [19,-113,27,-111,28,-104,37,-100,31,-96,21,-100,16,-105], '#6d765667');
    paint(ctx, [-22,-97,-17,-99,-11,-93,-13,-85,-23,-87], '#23352865');
    paint(ctx, [10,-93,22,-98,24,-88,18,-85,13,-87], '#89926545');
    paint(ctx, [-26,-80,-18,-76,-4,-74,16,-77,27,-82,27,-73,12,-68,-10,-69,-19,-67,-28,-73], '#313c34');
  }
  drawHair(ctx, cruiser, detail);
  if (detail) {
    line(ctx, [-23, upper + 4, -12, upper + 13, 11, upper + 14, 24, upper + 7], cruiser ? '#8791987a' : '#c8bd8968', 1.15);
    line(ctx, [-26, -75, -10, -72, 13, -72, 26, -77], '#90969557', .95);
    line(ctx, [16, upper + 16, 21, -100, 23, -84], '#0c172373', 1.45);
    line(ctx, [-23, upper + 11, -25, -98, -26, -86], '#212a30a0', 1.55);
    if (cruiser) {
      line(ctx, [-11,-111,4,-108,14,-111], '#8e91914d', .85);
      line(ctx, [-12,-86,-7,-84,7,-84,13,-87], '#666e714d', .72);
    } else {
      paint(ctx, [-21,-115,-13,-113,-15,-105,-18,-103,-23,-107], '#b199654f');
      line(ctx, [-13,-110,-7,-106,-2,-105], '#b2a77a6e', .9);
    }
  }
  ctx.restore();
}

function cruiserPose(aim, action) {
  const motion = clamp(Number.isFinite(action) ? action : 1, 0, 1);
  const arc = clamp((motion - .13) / .74, 0, 1);
  const turn = arc * arc * (3 - 2 * arc);
  const lift = Math.sin(arc * Math.PI);
  const recoil = Math.sin(Math.PI * clamp(motion / .18, 0, 1)) * (motion < .18 ? 1 : 0);
  const side = aim === 'side' ? -1 : 1;
  return {
    shoulder: [side * 23, -118],
    elbow: [side * (39 + lift * 4), (side < 0 ? -108 : -103) - lift * 10],
    hand: [side * ((side < 0 ? 53 : 50) - recoil * 4), (side < 0 ? -108 : -95) - lift * 25 - recoil * 6],
    bearing: (side < 0 ? Math.PI - .25 : 1.17) - side * turn * TAU + side * recoil * .24,
  };
}

// The rear and side views use the same pose for the painted barrel and hit effect.
export function t800Muzzle(aim, action) {
  const { hand, bearing } = cruiserPose(aim, action);
  return [hand[0] + Math.cos(bearing) * 26, hand[1] + Math.sin(bearing) * 26];
}

function propFlash(ctx, strength) {
  ctx.save();
  ctx.globalAlpha *= strength;
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 15);
  glow.addColorStop(0, '#fff5c3');
  glow.addColorStop(.36, '#ffc96cc4');
  glow.addColorStop(1, '#ed761300');
  ellipse(ctx, 0, 0, 15, 12, glow);
  paint(ctx, [0,-2,4,-3,5,-8,8,-3,14,0,8,2,9,6,4,2,0,2], '#ffcb71');
  paint(ctx, [0,-1,5,-2,9,0,4,2,0,1], '#fff5c6');
  ctx.restore();
}

function shooter(ctx, aim, action, flash, detail) {
  const { shoulder, elbow, hand, bearing } = cruiserPose(aim, action);
  const sleeve = ramp(ctx, ...shoulder, ...hand, [[0, '#273745'], [.39, '#445364'], [1, '#1c2934']]);
  line(ctx, [...shoulder, ...elbow, ...hand], '#101a22', 13);
  line(ctx, [...shoulder, ...elbow, ...hand], sleeve, 10.6);
  if (detail) {
    line(ctx, [shoulder[0], shoulder[1] - 3.2, elbow[0], elbow[1] - 3.5, hand[0], hand[1] - 2.6],
      '#7d8b915e', 1.23);
  }

  ctx.save();
  ctx.translate(...hand);
  ctx.rotate(bearing);
  paint(ctx, [-19,-3.9,-12,-3.9,-5,-2.2,4,-2.2,3,2.6,-6,3,-15,7,-19,5.6], '#58423b');
  paint(ctx, [-7,-3.9,23,-3.9,26,-2,26,1,11,1.8,6,3.2,-4,3.4,-7,1.5],
    ramp(ctx, 0,-4,0,4,[[0,'#a5afb2'],[.35,'#758897'],[1,'#253642']]));
  if (detail) line(ctx, [-5,-3.2,23,-3.2], '#c2cbbe', .67);
  paint(ctx, [-4,.5,-5,4,-2,6.6,2,5.4,5,2.6,4,-1.2,1,-1.9], '#99816e');
  if (flash > 0) {
    ctx.translate(26,0);
    propFlash(ctx, flash);
  }
  ctx.restore();
}

export function drawBike(ctx, x, y, width, options = {}) {
  if (!(width > 1)) return;
  const cruiser = options.kind === 't800';
  const detail = width >= 20;
  const scale = width / 100;
  const bank = clamp(options.bank ?? 0, -1, 1);
  const angle = clamp(options.angle ?? 0, -1, 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (options.shadow !== false) shadow(ctx, 52, cruiser ? 11 : 8);
  ctx.rotate(bank * .15);
  if (cruiser) ctx.transform(1, 0, .07 * angle, 1, 0, 0);
  if (cruiser && options.front) {
    frontCruiser(ctx, detail, options);
    ctx.restore();
    return;
  }
  if (cruiser) cruiserFrame(ctx, detail);
  if (!options.empty) {
    ctx.save();
    if (!cruiser) ctx.scale(.76,.91);
    drawLegs(ctx, cruiser, detail);
    ctx.restore();
  }
  const grips = cruiser ? null : dirtBikeFrame(ctx, detail, angle, options.roll);
  if (cruiser) line(ctx, [-48,-95,-41,-96,-16,-90,18,-90,41,-96,48,-95], '#8a9ba5', 4.4);
  if (cruiser && detail) {
    line(ctx, [-35, -96, -42, -111], '#9ba8ad', 2.45);
    ellipse(ctx, -44, -111, 5.4, 2.6, '#9aabaa');
  }
  const aim = cruiser && !options.empty ? options.aim : undefined;
  if (aim) shooter(ctx, aim, options.action, clamp(options.muzzle ?? 0, 0, 1), detail);
  if (!options.empty) rider(ctx, cruiser, detail, cruiser ? 1 : .75,
    aim ? (aim === 'side' ? -1 : 1) : 0,grips);
  if (!options.empty && options.passenger && cruiser) {
    ctx.save();
    ctx.translate(-3, -4);
    ctx.scale(.76, .79);
    drawLegs(ctx, false, detail);
    rider(ctx, false, detail, .82);
    ctx.restore();
  }
  ctx.restore();
}

function truckTires(ctx, detail) {
  rearTire(ctx, -50, -29, 20, 29, true, detail);
  rearTire(ctx, -27, -26, 8.5, 21.5, false, detail);
  rearTire(ctx, 19, -26, 8.5, 21.5, false, detail);
  rearTire(ctx, 30, -29, 20, 29, true, detail);
  if (detail) {
    box(ctx, '#757a777a', -46.9, -11, 1, 5);
    box(ctx, '#757a777a', 45.9, -11, 1, 5);
  }
}

function truckOutline(ctx, front, detail) {
  const body = ramp(ctx,-49,-96,45,-42, [
    [0,'#1b2933'],[.19,'#3d5058'],[.22,'#141e26'],[.73,'#111a22'],[1,'#2a3940'],
  ]);
  const outline = [-50,-43,-49,-80,-46,-97,-40,-103,-33,-106,33,-106,42,-103,47,-97,
    50,-77,50,-41,47,-21,-47,-21];
  paint(ctx,outline,body);
  paint(ctx,[-47,-99,-38,-105,-30,-106,32,-106,42,-103,46,-99,43,-96,-44,-96],
    ramp(ctx,-43,-106,39,-96,[[0,'#334c58'],[.44,'#22353f'],[1,'#131c23']]));
  paint(ctx,[-50,-80,-47,-94,-45,-92,-46,-64,-50,-47], '#465c6569');
  paint(ctx,[48,-94,50,-77,50,-43,47,-26,44,-27,47,-48,46,-79], '#080f17');
  line(ctx,[-46,-98,-37,-103,30,-104,44,-99],'#9fb0ac66',1.12);

  if (!front) {
    paint(ctx,[-32,-89,-26,-92,27,-92,32,-87,30,-71,-31,-71], '#889893');
    paint(ctx,[-31,-87,-27,-90,26,-90,30,-86,28,-73,-29,-73],
      ramp(ctx,-28,-90,27,-72,[[0,'#4b5a5d'],[.34,'#26363e'],[1,'#13202a']]));
    if (detail) {
      paint(ctx,[-23,-88,-18,-88,-26,-74,-29,-74],'#8c9f983e');
      line(ctx,[-44,-65,-44,-84], '#8298956e',1);
      line(ctx,[43,-66,43,-83], '#3c525c',1);
    }
  }
}

function truckPipe(ctx, side, front) {
  ctx.save();
  ctx.scale(side,1);
  const y = front ? -50 : -29;
  const chrome = ramp(ctx,40.3,-94,48.6,-94,[[0,'#2a3d4a'],[.21,'#566f79'],[.37,'#b7bcb0'],
    [.49,'#edf0d9'],[.6,'#96a7a4'],[.77,'#445a66'],[1,'#283943']]);
  paint(ctx,[41.5,y,41.5,-101,42.7,-111,46.2,-111,48.4,-105,48.1,y,46.3,y+2,42.8,y+2],chrome);
  ellipse(ctx,44.55,-110.5,2.0,.91,'#122331');
  line(ctx,[43.9,-107,44.1,y-2],'#d3d4b794',.7);
  line(ctx,[46.3,-103,46.7,-75],'#193240',.9);
  box(ctx,'#18242d',41.3,-72,7.2,1.6);
  box(ctx,'#96aaa5',41.8,-71.8,5.3,.58);
  if (front) {
    line(ctx,[43,-96,54.5,-96,55.2,-91,54.3,-73,44,-72],'#768b8f',1.25);
    paint(ctx,[51.2,-94.8,54.4,-95,55.7,-93.8,55.3,-76.9,52,-76,50.9,-77.6],
      ramp(ctx,51,-93,56,-93,[[0,'#414f55'],[.38,'#a8b5af'],[.75,'#6e8287'],[1,'#23343e']]));
    lamp(ctx,45.5,-75.5,4.3,3.1,'#a65c32','#f7af58',.08);
  } else {
    line(ctx,[47,-89,53,-88,53,-75,47,-73],'#71858b',1.35);
    paint(ctx,[51,-90,55.5,-89,55.5,-76,51.5,-76],
      ramp(ctx,51,-87,55,-87,[[0,'#6e8588'],[1,'#243742']]));
  }
  ctx.restore();
}

function truckBumper(ctx, front, detail) {
  const chromium = ramp(ctx,-47,-35,51,-18,[[0,'#30414a'],[.13,'#84928d'],[.31,'#bac5b9'],
    [.65,'#8f9a99'],[.87,'#4d656c'],[1,'#263644']]);
  paint(ctx,[-50,-32,-47,-34,47,-34,50,-31,50,-18,46,-15,-46,-15,-50,-18],chromium);
  paint(ctx,[-47,-31,47,-31,47,-18,43,-16,-43,-16,-47,-18],
    ramp(ctx,0,-31,0,-16,[[0,'#414b4c'],[.24,'#1d292e'],[.68,'#16212a'],[1,'#232f34']]));
  line(ctx,[-49,-18,-44,-15,43,-15,48,-18],'#b0b8a6',1.05);
  if (detail) {
    for (const x of [-38,-16,16,38]) ellipse(ctx,x,-26,1.12,.95,'#a3aaa17e');
    box(ctx,'#b9b2a0',-8,-23,16,5);
    box(ctx,'#64655f',-5,-20.6,10,.87);
    if (!front) {
      box(ctx,'#17242f',-4,-15,8,8);
      ellipse(ctx,0,-5.5,4.8,2.5,'#637484');
      ellipse(ctx,0,-5.3,2.8,1.2,'#1c2833');
    }
  }
}

function truckBack(ctx, brake, detail) {
  const bed = ramp(ctx,-50,-61,48,-40,[[0,'#372f31'],[.24,'#64504b'],[.54,'#4a3c3f'],[1,'#332a34']]);
  paint(ctx,[-49,-60,-43,-64,-33,-64,-28,-54,27,-54,33,-64,43,-64,48,-60,50,-28,
    44,-22,-45,-22,-50,-30],bed);
  paint(ctx,[-46,-59,-38,-63,-34,-63,-24,-51,24,-51,34,-63,43,-62,47,-57,35,-49,-35,-49], '#8b7a663f');
  paint(ctx,[-34,-54,-22,-58,21,-58,32,-54,25,-31,-26,-31], '#25313a');
  paint(ctx,[-33,-51,-21,-51,-18,-33,-36,-30,-40,-34,-36,-41], '#211c22');
  paint(ctx,[34,-51,22,-51,19,-33,36,-30,40,-34,36,-41], '#211c22');

  const steel = ramp(ctx,-21,-69,19,-56,[[0,'#0e1923'],[.22,'#4f626d'],[.37,'#7d8d90'],
    [.51,'#2f4151'],[.82,'#162936'],[1,'#4b6067']]);
  paint(ctx,[-24,-47,-17,-43,-10,-57,4,-88,1,-92,-6,-88,-12,-77],steel);
  paint(ctx,[24,-47,18,-42,10,-55,-4,-88,-2,-92,6,-88,12,-76],steel);
  paint(ctx,[-11,-68,-7,-68,11,-68,13,-64,-13,-64], '#263642');
  paint(ctx,[-7,-80,7,-80,9,-76,-9,-76], '#354855');
  line(ctx,[-22,-46,-15,-51,-9,-63,-4,-77,-1,-89],'#8b969380',.95);
  line(ctx,[22,-46,15,-51,9,-62,4,-74,1,-89],'#a7b0a482',.81);
  ellipse(ctx,0,-89,4,2.8,'#222c33');
  ellipse(ctx,0,-89,1.85,1.7,'#87928c');
  line(ctx,[.25,-86,.55,-62,.5,-54],'#9c9f99',.75);
  line(ctx,[.3,-55,3.1,-50,2.4,-46,-1.6,-45,-3,-47],'#192733',2.6);
  line(ctx,[1,-51,2.1,-47,.1,-46],'#7e9599',.74);

  if (detail) {
    for (const side of [-1,1]) {
      ctx.save();
      ctx.scale(side,1);
      line(ctx,[25,-57,43,-57,44,-41,23,-41,25,-57],'#27252a',.9);
      box(ctx,'#a4a59a',30,-48,7.4,1.55);
      line(ctx,[31,-60,41,-60],'#c6b2a76e',.9);
      line(ctx,[27,-44,41,-44],'#82736f',.64);
      ellipse(ctx,42,-56.2,.75,.7,'#9e928b');
      line(ctx,[24,-37,42,-37],'#745853',.76);
      ctx.restore();
    }
    box(ctx,'#2e2d2f',-42,-36,84,7);
    for (let i = 0; i < 12; i++) {
      box(ctx,i%3===0 ? '#a96345' : '#9b8766',-40+i*6.9,-34,3.25,.89);
    }
  }
  for (const x of [-48,35]) {
    lamp(ctx,x,-38,12,6.2,'#692733',brake ? '#ffbb84' : '#f77f67',brake ? .55 : .11);
    box(ctx,'#231e24',x + 6,-38,.8,6.2);
  }
}

function truckWindshield(ctx, detail) {
  paint(ctx,[-42,-98,-5,-98,-3,-79,-40,-79], '#8b9691');
  paint(ctx,[5,-98,42,-98,40,-79,3,-79], '#8b9691');
  const glass = ramp(ctx,0,-98,2,-79,[[0,'#20303b'],[.52,'#172731'],[1,'#485f67']]);
  paint(ctx,[-40,-96,-7,-96,-5,-81,-39,-81],glass);
  paint(ctx,[7,-96,40,-96,38.5,-81,5,-81],glass);
  paint(ctx,[-9,-99,9,-99,9,-96,-9,-96], '#212e35');
  line(ctx,[0,-98,0,-77],'#64797d',1.4);
  if (!detail) return;

  // The driver remains legible behind the blue-gray glass even in the inset.
  paint(ctx,[15,-81,17,-87,22,-90,26,-90,31,-87,34,-81], '#263948');
  paint(ctx,[18,-85,20,-90,22,-91,27,-91,29,-89,29,-85,26,-83,22,-83], '#b8a18b');
  paint(ctx,[19,-89,19,-94,22,-96,26,-95,29,-93,30,-90,27,-92,23,-93,21,-90], '#363738');
  line(ctx,[20.7,-88.7,23,-89.05,25,-88.9,27.4,-88.9],'#474651',.7);
  paint(ctx,[21,-83,23,-86,26,-85.5,30,-84,29,-81,24,-81], '#546874b0');
  box(ctx,'#bbbaa0',28.2,-83.7,1.5,1.1);
  line(ctx,[13,-81,18,-83,25,-82,28,-81],'#171e25',1.2);
  paint(ctx,[-36,-95,-27,-95,-32,-83,-38,-83],'#8aa1a13d');
  paint(ctx,[34,-95,38,-95,35,-82,32,-82],'#9aa9a653');
  line(ctx,[-39,-80,-24,-82,-17,-87],'#080d15a8',1.44);
  line(ctx,[5,-80,16,-81.5,24,-85],'#10131c87',1.1);
  line(ctx,[-40,-77,40,-77],'#bec0a86a',.82);
}

function truckFront(ctx, detail) {
  truckWindshield(ctx, detail);
  const fascia = ramp(ctx,-48,-76,48,-40,[[0,'#1a2b35'],[.11,'#394b53'],
    [.38,'#101b25'],[.67,'#0b151f'],[1,'#222e36']]);
  paint(ctx,[-42,-76,41,-76,47,-66,48,-34,-49,-34,-47,-65],fascia);
  const radiator = ramp(ctx,-22,-72,20,-35,[[0,'#52666e'],[.22,'#b0b5a4'],
    [.5,'#4d666c'],[.74,'#abb5ae'],[1,'#708382']]);
  paint(ctx,[-22,-72,-17,-74,19,-74,23,-71,22,-33,-22,-33],radiator);
  paint(ctx,[-19,-69,19,-69,20,-36,-20,-36], '#1b2429');
  const fins = detail ? 1.72 : 3.1;
  for (let y=-67; y<-37; y+=fins) {
    box(ctx,y<-51 ? '#6b7c7d' : '#526a6e',-18.6,y,37.2,detail ? .72 : .93);
  }
  box(ctx,'#213039',-10,-72,20,3.3);
  line(ctx,[-8,-70.8,8,-70.8],'#9ca694',.65);
  line(ctx,[-48,-67,-24,-67,-20,-64,20,-64,24,-67,47,-67],'#94b8b5',1);
  line(ctx,[-48,-66,-24,-66,-21,-63,21,-63,24,-66,47,-66],'#a85e59',.68);
  if (detail) {
    for (const x of [-44,44]) {
      const sign = Math.sign(x);
      line(ctx,[x,-72,x+sign*1.6,-52,x+sign*.1,-49],'#60727a56',.85);
      box(ctx,'#666c63',x-sign*4,-76.2,4.8,1.2);
      ellipse(ctx,x,-53.5,1.1,.95,'#6c797b');
    }
  }
  for (const x of [-48,32]) {
    box(ctx,'#36484f',x,-46,16.4,9.4);
    lamp(ctx,x+.5,-44.8,7.6,5.5,'#bfc1aa','#fcf0c2',.26);
    lamp(ctx,x+8.5,-44.8,6.8,5.5,'#a7ad9c','#f6e7b8',.19);
    box(ctx,'#dcceac',x+1,-38.6,13.8,.7);
    lamp(ctx,x+3,-36.5,9,2.1,'#744932','#ed9d5f',.08);
  }
}

function wearTruck(ctx, damage, flash, front) {
  ctx.save();
  if (damage > .17) {
    ctx.globalAlpha *= Math.min(.86, damage);
    line(ctx, [-45,-53,-32,-52,-39,-48,-24,-48], '#81959a', .7);
    line(ctx, [44,-49,36,-45,44,-44,31,-43], '#b2a691', 1.15);
    line(ctx, [30,-94,23,-92,19,-88,12,-89], '#111c28', 1);
    paint(ctx, [-35,-64,-31,-58,-38,-56,-36,-61], '#111d29');
  }
  if (damage > .54) {
    line(ctx, [-22,-79,-12,-74,-6,-76,0,-69], '#a7b4b467', .8);
    paint(ctx, [34,-64,29,-63,34,-58,29,-55,42,-54,40,-62], '#1b24309e');
    paint(ctx, [-40,-81,-31,-84,-31,-74,-42,-74], '#1c273299');
    if (front) line(ctx, [5,-86,8,-81,2,-76,7,-73], '#c6c2a1', .85);
  }
  ctx.restore();

  if (flash > 0) {
    ctx.save();
    ctx.globalAlpha *= flash * .6;
    const glow = ctx.createRadialGradient(-21,-60,0,-21,-60,53);
    glow.addColorStop(0,'#ffecaa');
    glow.addColorStop(.25,'#ed964f');
    glow.addColorStop(1,'#ea723b00');
    paint(ctx, [-46,-89,-32,-96,33,-96,47,-64,48,-27,40,-19,-45,-19,-49,-43], glow);
    ctx.restore();
  }
}

export function drawTruck(ctx, x, y, width, options = {}) {
  if (!(width > 1)) return;
  const scale = width / 100;
  const angle = clamp(options.angle ?? 0, -1, 1);
  const detail = width >= 28;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (options.shadow !== false) shadow(ctx, 67, 16);
  ctx.transform(1, 0, .105 * angle, 1, 0, 0);
  truckTires(ctx, detail);
  truckOutline(ctx, Boolean(options.front), detail);
  if (detail) {
    truckPipe(ctx, -1, options.front);
    truckPipe(ctx, 1, options.front);
  }
  if (options.front) truckFront(ctx, detail);
  else truckBack(ctx, Boolean(options.brake), detail);
  truckBumper(ctx, options.front, detail);
  for (const x of [-31,-16,-2,12,27]) lamp(ctx,x,-107,4.4,2.8,'#956640','#ffc477',.15);
  if (detail) wearTruck(ctx, clamp(options.damage ?? 0, 0, 1), clamp(options.flash ?? 0, 0, 1), Boolean(options.front));
  ctx.restore();
}
