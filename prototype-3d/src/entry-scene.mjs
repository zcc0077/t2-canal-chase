import * as THREE from 'three';

export const ENTRY_LIP = 34.4;
export const ENTRY_DECK = 5.45;
export const ENTRY_IMPACT = 1.08;
export const ENTRY_LAND = 2.90;
export const ENTRY_END = 4.70;

const REAR_OFF = 2.20;
const FRONT_OFF = 2.75;
const RADIUS = .49;
const START_Z = 44.95;
const IMPACT_Z = 38.64;
const LEAVE_TIME = 1.875;
const LEAVE_Z = ENTRY_LIP-REAR_OFF;
const LAND_Z = 24.0;
const REAR_TOUCH = 3.23;
const REBOUND = ENTRY_LAND+.063;
const END_Z = 17;
const LEAVE_PITCH = -.155;
const LAND_PITCH = -.415;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = value => {
  const t = clamp(value);
  return t*t*(3-2*t);
};

function noise(i) {
  const n=Math.sin(i*122.71+9.312)*41348.71;
  return n-Math.floor(n);
}

function wheelBottom(pitch, offset) {
  return RADIUS*(Math.cos(pitch)-1)-offset*Math.sin(pitch);
}

function rootOverRear(pitch) {
  return ENTRY_DECK-wheelBottom(pitch,REAR_OFF);
}

function lobe(t,start,end) {
  if (t<=start || t>=end) return 0;
  return Math.sin(Math.PI*(t-start)/(end-start));
}

export function entryPose(t) {
  const time=clamp(t,0,ENTRY_END);
  let z, y, pitch=0, roll=0;
  if (time<ENTRY_IMPACT) {
    const run=time/ENTRY_IMPACT;
    z=mix(START_Z,IMPACT_Z,run*(.89+.11*run));
    y=ENTRY_DECK;
  } else if (time<LEAVE_TIME) {
    const run=(time-ENTRY_IMPACT)/(LEAVE_TIME-ENTRY_IMPACT);
    z=mix(IMPACT_Z,LEAVE_Z,run);
    const overhang=smooth((ENTRY_LIP+FRONT_OFF-z)/4.95);
    pitch=LEAVE_PITCH*overhang;
    y=rootOverRear(pitch);
  } else if (time<ENTRY_LAND) {
    const flight=(time-LEAVE_TIME)/(ENTRY_LAND-LEAVE_TIME);
    z=mix(LEAVE_Z,LAND_Z,flight);
    pitch=mix(LEAVE_PITCH,LAND_PITCH,flight);
    const frontOnGround=-wheelBottom(LAND_PITCH,-FRONT_OFF);
    y=mix(rootOverRear(LEAVE_PITCH),frontOnGround,flight*flight);
    roll=.066*(Math.sin(Math.PI*flight)**2);
  } else {
    const road=(time-ENTRY_LAND)/(ENTRY_END-ENTRY_LAND);
    z=mix(LAND_Z,END_Z,road*(1.38-.38*road));
    if (time<REAR_TOUCH) {
      const compression=lobe(time,ENTRY_LAND,REBOUND+.045);
      pitch=LAND_PITCH*(1-smooth((time-ENTRY_LAND)/(REAR_TOUCH-ENTRY_LAND)))-.058*compression;
      // Hold the front contact through compression, then let the unloading axle rise once.
      y=-wheelBottom(pitch,-FRONT_OFF)+.215*lobe(time,REBOUND,REAR_TOUCH)**1.34;
    } else {
      const settle=time-REAR_TOUCH;
      pitch=.035*Math.sin(settle*19)*Math.exp(-settle*9.3)*(1-smooth((settle-.31)/.17));
      // The short rear kick pivots on the tires rather than lifting the whole truck again.
      y=Math.max(0,-wheelBottom(pitch,-FRONT_OFF),-wheelBottom(pitch,REAR_OFF));
    }
  }
  return {x:0,y,z,pitch,roll,yaw:0,travel:START_Z-z};
}

export function entryCamera(t) {
  const time=clamp(t,0,ENTRY_END);
  const pose=entryPose(time);
  const side=smooth((time-(ENTRY_IMPACT+.17))/.98);
  const land=smooth((time-(ENTRY_LAND-.50))/1.25);
  const closing=smooth((time-3.27)/1.42);
  const impactAge=time-ENTRY_IMPACT;
  const contactAge=time-ENTRY_LAND;
  const tandemAge=time-REAR_TOUCH;
  const tremor=(impactAge>=0 ? .12*Math.exp(-impactAge*8.5) : 0)+
    (contactAge>=0 ? .145*Math.exp(-contactAge*8.5) : 0)+
    (tandemAge>=0 ? .055*Math.exp(-tandemAge*12) : 0);
  const position=[
    mix(0,4.65,side)+(Math.sin(time*72)*tremor),
    mix(3.91,1.32,side)+.63*closing+(Math.cos(time*70)*tremor),
    mix(mix(20.9,15.5,side),pose.z-mix(12.48,8.95,closing),land),
  ];
  const target=[-.12*side,mix(7.38,pose.y+2.03,side),mix(ENTRY_LIP+1.85,pose.z-.8,side)];
  return {position,target,fov:mix(31,46,side)+5*closing};
}

const material = (color, roughness=.9, metalness=0) =>
  new THREE.MeshStandardMaterial({color,roughness,metalness});

function block(group, mat, size, at, shadow=true) {
  const result=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);
  result.position.set(...at);
  result.castShadow=shadow;
  result.receiveShadow=true;
  group.add(result);
  return result;
}

function cylinderBetween(group,mat,from,to,radius) {
  const start=new THREE.Vector3(...from),end=new THREE.Vector3(...to);
  const difference=end.clone().sub(start);
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,difference.length(),9),mat);
  mesh.position.copy(start).addScaledVector(difference,.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),difference.normalize());
  mesh.castShadow=true;
  group.add(mesh);
  return mesh;
}

function canvasMap(w,h,paint) {
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const image=new THREE.CanvasTexture(canvas);
  image.colorSpace=THREE.SRGBColorSpace;
  return image;
}

function masonryMaterial() {
  const map=canvasMap(512,128,(ctx,w,h)=>{
    ctx.fillStyle='#a49179';
    ctx.fillRect(0,0,w,h);
    for(let y=0;y<h;y+=16) {
      const offset=y%32 ? 31 : 0;
      for(let x=-64;x<w+64;x+=64) {
        const n=noise(x*3+y*7);
        const shade=153+Math.floor(n*24);
        ctx.fillStyle='rgb('+shade+','+(shade-16)+','+(shade-33)+')';
        ctx.fillRect(x+offset,y,63,14);
      }
      ctx.fillStyle='#7366527a';
      ctx.fillRect(0,y+14,w,1);
      ctx.fillStyle='#d6c2a052';
      ctx.fillRect(0,y,w,1);
    }
    for(let i=0;i<12000;i++) {
      const light=noise(i*9)>.5;
      ctx.fillStyle=light?'#fcebd016':'#554a391c';
      ctx.fillRect(noise(i+29)*w,noise(i+311)*h,1.1+noise(i+149)*1.25,1.3);
    }
  });
  map.wrapS=THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({map,roughness:1});
}

function masonryBlock(group,mat,size,at) {
  const body=block(group,mat,size,at);
  const position=body.geometry.getAttribute('position');
  const normal=body.geometry.getAttribute('normal');
  const uv=body.geometry.getAttribute('uv');
  for(let i=0;i<uv.count;i++) {
    const horizontal=Math.abs(normal.getX(i))>.5 ? position.getZ(i)+at[2] : position.getX(i)+at[0];
    uv.setX(i,horizontal/4.2);
  }
  return body;
}

function makeBridge(group) {
  const concrete=material(0x9d9080), underside=material(0x837668), asphalt=material(0x665f56);
  const roadStripe=material(0xaca386), silver=material(0x97988a,.67,.49);
  const masonry=masonryMaterial();
  const barrierH=1.08, bridgeDepth=17.6, barrierZ=ENTRY_LIP+.26;
  block(group,concrete,[26,.43,bridgeDepth],[0,ENTRY_DECK-.265,ENTRY_LIP+bridgeDepth*.5]);
  block(group,underside,[25.9,.62,bridgeDepth-.015],[0,ENTRY_DECK-.765,ENTRY_LIP+bridgeDepth*.5]);
  block(group,concrete,[25.95,.25,.25],[0,ENTRY_DECK-.16,ENTRY_LIP+.085]);
  block(group,asphalt,[12.4,.094,bridgeDepth],[0,ENTRY_DECK-.04,ENTRY_LIP+bridgeDepth*.5],false);
  for(const x of [-5.68,5.68]) {
    block(group,roadStripe,[.068,.005,bridgeDepth-.45],[x,ENTRY_DECK+.014,ENTRY_LIP+bridgeDepth*.5],false);
  }
  for(let i=0;i<5;i++) {
    block(group,roadStripe,[.082,.004,1.17],[0,ENTRY_DECK+.015,ENTRY_LIP+2.4+i*3],false);
  }
  for(const s of [-1,1]) {
    const solidWidth=11.35;
    const side=s*(solidWidth*.5+1.65);
    masonryBlock(group,masonry,[solidWidth,barrierH,.55],[side,ENTRY_DECK+barrierH*.5,barrierZ]);
    block(group,concrete,[solidWidth,.08,.58],[side,ENTRY_DECK+barrierH+.023,barrierZ-.01]);
    block(group,underside,[1.26,ENTRY_DECK-1.05,8.7],[s*8.30,(ENTRY_DECK-1.05)*.5,ENTRY_LIP+6.70]);
    cylinderBetween(group,silver,[s*1.64,ENTRY_DECK+1.27,barrierZ+.03],
      [s*13,ENTRY_DECK+1.27,barrierZ+.03],.036);
    for(let i=0;i<6;i++) {
      const x=s*(1.79+2.15*i);
      cylinderBetween(group,silver,[x,ENTRY_DECK+barrierH,barrierZ+.03],
        [x,ENTRY_DECK+1.28,barrierZ+.03],.025);
    }
    for(let i=0;i<4;i++) {
      const edge=block(group,i%2===0?concrete:underside,[.16,.23,.41],
        [s*(1.6+.085*noise(i*3+s)),ENTRY_DECK+.15+i*.26,barrierZ-.017]);
      edge.rotation.z=s*(.16-.41*noise(i+19));
    }
  }
  const signPoleX=3.73, signZ=ENTRY_LIP+4.05;
  cylinderBetween(group,silver,[signPoleX,ENTRY_DECK,signZ],[signPoleX,ENTRY_DECK+4.20,signZ],.095);
  const sign=block(group,material(0x365a84,.59),[1.41,.37,.052],[signPoleX+.49,ENTRY_DECK+2.53,signZ-.07]);
  const lettering=canvasMap(256,64,(ctx,w,h)=>{
    ctx.fillStyle='#355c8b'; ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#ddddcf'; ctx.lineWidth=2; ctx.strokeRect(3,3,w-6,h-6);
    ctx.fillStyle='#f1efe4'; ctx.font='bold 44px sans-serif'; ctx.textAlign='center';
    ctx.textBaseline='middle'; ctx.fillText('Plummer',w/2,h/2+3);
  });
  const signFace=new THREE.Mesh(new THREE.PlaneGeometry(1.37,.337),
    new THREE.MeshStandardMaterial({map:lettering,roughness:.68,side:THREE.DoubleSide}));
  signFace.rotation.y=Math.PI;
  signFace.position.copy(sign.position);
  signFace.position.z-=.029;
  group.add(signFace);
  const casing=material(0x403d32,.84);
  block(group,casing,[.256,.70,.249],[signPoleX-.30,ENTRY_DECK+.92,signZ-.195]);
  const bulbs=[0x613c2f,0x7d592d,0x6d976b].map(color=>material(color,.49));
  for(let i=0;i<3;i++) {
    const c=bulbs[i];
    if(i===2) {c.emissive=new THREE.Color(0x608b57);c.emissiveIntensity=.43;}
    const light=new THREE.Mesh(new THREE.SphereGeometry(.073,10,8),c);
    light.position.set(signPoleX-.30,ENTRY_DECK+1.1-i*.182,signZ-.326);
    light.scale.z=.52;
    group.add(light);
  }
  return {
    wall:masonryBlock(group,masonry,[3.30,barrierH,.548],[0,ENTRY_DECK+barrierH*.5,barrierZ]),
    coping:block(group,concrete,[3.30,.08,.578],[0,ENTRY_DECK+barrierH+.023,barrierZ-.01]),
    rail:cylinderBetween(group,silver,[-1.65,ENTRY_DECK+1.27,barrierZ+.03],
      [1.65,ENTRY_DECK+1.27,barrierZ+.03],.036),
  };
}

function unevenChunk() {
  const geo=new THREE.IcosahedronGeometry(1,0);
  const vertices=geo.getAttribute('position');
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
    const factor=.86+.16*noise(Math.floor(x*15+y*151+z*650));
    vertices.setXYZ(i,x*factor,y*(.9+.23*factor),z*factor);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeGroundSparks(group) {
  const bursts=[
    {t:ENTRY_LAND,axle:-FRONT_OFF+.47,count:122,release:.19,strength:1.13},
    {t:REAR_TOUCH,axle:1.60,count:164,release:.26,strength:1.38},
  ];
  const motes=bursts.flatMap(({t,axle,count,release,strength},groupIndex)=>Array.from({length:count},(_,i)=>{
    const id=i+groupIndex*201;
    const side=i%2 ? 1 : -1;
    const spread=noise(id+45);
    const born=t+release*noise(id+65)**1.55;
    return {
      born,life:.155+noise(id+74)*.47,
      x:side*(.61+.44*noise(id+879)),
      z:entryPose(born).z+axle+(noise(id+280)-.40)*.82,
      y:.026+.049*noise(id+127),
      vx:side*(.78+7.15*spread)*strength,
      vy:.64+4.7*noise(id+502)**1.31,
      vz:(-.91+9.9*noise(id+99))*strength,
      trail:.043+.094*noise(id+210),
      halfWidth:.012+.022*noise(id+313)**2,
      glow:.68+.32*noise(id+413),
    };
  }));
  const geometry=new THREE.BufferGeometry();
  const positions=new THREE.BufferAttribute(new Float32Array(motes.length*18),3).setUsage(THREE.DynamicDrawUsage);
  const glow=new THREE.BufferAttribute(new Float32Array(motes.length*6),1).setUsage(THREE.DynamicDrawUsage);
  const uvs=new Float32Array(motes.length*12);
  for(let i=0;i<motes.length;i++) uvs.set([0,0,1,0,1,1,0,0,1,1,0,1],i*12);
  geometry.setAttribute('position',positions);
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  geometry.setAttribute('glow',glow);
  geometry.setDrawRange(0,0);
  const surface=new THREE.ShaderMaterial({
    vertexShader:`attribute float glow;
      varying vec2 vUV;
      varying float vGlow;
      void main(){
        vUV=uv; vGlow=glow;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec2 vUV;
      varying float vGlow;
      void main(){
        float edge=1.-abs(vUV.y*2.-1.);
        float core=pow(edge,1.2)*pow(vUV.x,.52);
        vec3 ember=mix(vec3(1.,.30,.025),vec3(1.,.97,.71),core);
        float life=vGlow*pow(edge,.59)*smoothstep(0.,.17,vUV.x)*( .44+.56*vUV.x );
        gl_FragColor=vec4(ember,life);
      }`,
    side:THREE.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
  });
  const ribbons=new THREE.Mesh(geometry,surface);
  ribbons.frustumCulled=false;
  ribbons.renderOrder=5;
  group.add(ribbons);
  const lights=bursts.map(()=>{
    const light=new THREE.PointLight(0xff9236,0,4.4,2);
    group.add(light);
    return light;
  });
  const flashMap=canvasMap(48,48,ctx=>{
    const ramp=ctx.createRadialGradient(24,24,0,24,24,24);
    ramp.addColorStop(0,'#fffdda');
    ramp.addColorStop(.22,'#ffdf6ed0');
    ramp.addColorStop(.50,'#ffa52a72');
    ramp.addColorStop(1,'#ff7e0500');
    ctx.fillStyle=ramp;
    ctx.fillRect(0,0,48,48);
  });
  const flashes=bursts.map(()=>{
    const fleck=new THREE.Sprite(new THREE.SpriteMaterial({
      map:flashMap,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,
    }));
    fleck.renderOrder=6;
    group.add(fleck);
    return fleck;
  });
  const eye=new THREE.Vector3(), head=new THREE.Vector3(), tail=new THREE.Vector3();
  const along=new THREE.Vector3(), across=new THREE.Vector3(), view=new THREE.Vector3();
  const vertexOrder=[-1,-2,2,-1,2,1];
  function point(mote,age,target) {
    const drag=(1-Math.exp(-age*1.83))/1.83;
    const height=mote.y+mote.vy*age-6.9*age*age;
    // As a spark hits the concrete it keeps sliding in the plane until it burns out.
    target.set(mote.x+mote.vx*drag,Math.max(.022,height),mote.z+mote.vz*drag);
  }
  return t=>{
    const active=t>=ENTRY_LAND && t<REAR_TOUCH+.9;
    ribbons.visible=active;
    bursts.forEach((event,i)=>{
      const age=t-event.t;
      const retained=age>=0 && age<.24;
      lights[i].intensity=retained ? (i===0 ? 13 : 18)*Math.exp(-age*18) : 0;
      if (retained) lights[i].position.set(.43,.16,entryPose(t).z+event.axle);
      const spark=flashes[i];
      spark.visible=age>=0 && age<.12;
      if (spark.visible) {
        const scale=(i===0 ? .36 : .43)+age*.73;
        spark.material.opacity=.93*(1-age/.12)**1.68;
        spark.scale.set(scale*1.6,scale,1);
        spark.position.set(.95,.065,entryPose(t).z+event.axle);
      }
    });
    if (!active) return;
    eye.fromArray(entryCamera(t).position);
    let count=0;
    for(const mote of motes) {
      const age=t-mote.born;
      if (age<=0 || age>mote.life) continue;
      point(mote,age,head);
      point(mote,Math.max(0,age-mote.trail),tail);
      along.subVectors(head,tail);
      view.subVectors(eye,head);
      across.crossVectors(along,view).normalize().multiplyScalar(mote.halfWidth);
      const life=mote.glow*(1-(age/mote.life)**2.2);
      for(const end of vertexOrder) {
        const isHead=Math.abs(end)===2;
        const point=isHead ? head : tail;
        const edge=Math.sign(end)*(isHead ? 1 : .4);
        positions.setXYZ(count,point.x+across.x*edge,point.y+across.y*edge,point.z+across.z*edge);
        glow.setX(count,life);
        count++;
      }
    }
    geometry.setDrawRange(0,count);
    positions.needsUpdate=true;
    glow.needsUpdate=true;
  };
}

function makeEffects(group) {
  const chunks=new THREE.InstancedMesh(unevenChunk(),material(0xc9b8a1),138);
  chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for(let i=0;i<chunks.count;i++) {
    chunks.setColorAt(i,new THREE.Color([0xfff0d9,0xbeb0a2,0xd7c0a3,0x998878,0xe5d0b6][i%5]));
  }
  chunks.frustumCulled=false;
  chunks.castShadow=true;
  group.add(chunks);

  const dustMap=canvasMap(96,96,(ctx,w,h)=>{
    const ramp=ctx.createRadialGradient(48,48,2,48,48,47);
    ramp.addColorStop(0,'#e4ceb0c7');
    ramp.addColorStop(.26,'#d9c3a6b2');
    ramp.addColorStop(.56,'#c7b1946f');
    ramp.addColorStop(.82,'#c7b1942e');
    ramp.addColorStop(1,'#c7b19400');
    ctx.fillStyle=ramp;
    ctx.fillRect(0,0,w,h);
  });
  const dust=Array.from({length:53},()=>{
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:dustMap,transparent:true,opacity:0,depthWrite:false}));
    sprite.visible=false;
    group.add(sprite);
    return sprite;
  });
  const sparks=makeGroundSparks(group);
  const contactMap=canvasMap(48,48,ctx=>{
    const ramp=ctx.createRadialGradient(24,24,0,24,24,24);
    ramp.addColorStop(0,'#241b14d0');
    ramp.addColorStop(.41,'#31251996');
    ramp.addColorStop(1,'#31251900');
    ctx.fillStyle=ramp;
    ctx.fillRect(0,0,48,48);
  });
  const wheelPositions=[-FRONT_OFF,1,REAR_OFF].flatMap(z=>[-1.03,1.03].map(x=>({x,z})));
  const contactShadows=wheelPositions.map(()=>{
    const patch=new THREE.Mesh(new THREE.PlaneGeometry(.65,.52),new THREE.MeshBasicMaterial({
      map:contactMap,transparent:true,depthWrite:false,
    }));
    patch.rotation.x=-Math.PI/2;
    group.add(patch);
    return patch;
  });
  const parent=new THREE.Object3D();

  return t=>{
    const age=t-ENTRY_IMPACT, grounded=t-ENTRY_LAND;
    if (t>=ENTRY_LAND-.14 && t<ENTRY_END) {
      const pose=entryPose(t);
      for(const [i,contact] of wheelPositions.entries()) {
        const ground=pose.y+wheelBottom(pose.pitch,contact.z);
        const patch=contactShadows[i];
        patch.visible=ground<.41;
        patch.material.opacity=.71*(1-clamp(ground/.41));
        patch.position.set(contact.x,.014,pose.z+RADIUS*Math.sin(pose.pitch)+contact.z*Math.cos(pose.pitch));
      }
    } else {
      contactShadows.forEach(patch=>{patch.visible=false;});
    }
    chunks.visible=age>=0;
    if (chunks.visible) {
      for(let i=0;i<chunks.count;i++) {
        const a=Math.max(0,age-.082*noise(i+42));
        const speed=2.15+7.05*noise(i+111);
        const xx=(noise(i+471)-.5)*3+((noise(i+26)-.5)*5.45)*a;
        const yy=ENTRY_DECK+.36+.85*noise(i+11)+(1.08+noise(i+214)*2.1)*a-4.85*a*a;
        const zz=ENTRY_LIP-.06-speed*a/(1+a*.18);
        const size=i<17 ? .081+.113*noise(i+113) : .013+.061*noise(i+44);
        const settled=Math.max(.08,1-(age-2.28)*1.4);
        parent.position.set(xx,Math.max(size*.63,yy),zz);
        parent.rotation.set(i+a*2.8,i+noise(i)*a*4,i*.3+a*6.1);
        parent.scale.set(size*settled*1.15,size*settled*.79,size*settled);
        parent.updateMatrix();
        chunks.setMatrixAt(i,parent.matrix);
      }
      chunks.instanceMatrix.needsUpdate=true;
    }
    dust.forEach((sprite,i)=>{
      const landing=i>=32;
      const age=(landing?grounded: t-ENTRY_IMPACT)-noise(i+344)*(landing?.32:.43);
      const duration=landing?1.16:2.35;
      sprite.visible=age>=0 && age<duration && t<ENTRY_END;
      if (!sprite.visible) return;
      const side=(noise(i+2130)-.5);
      const originZ=landing?LAND_Z-1.2:ENTRY_LIP-.65;
      sprite.position.set(side*(2.66+age*(2.3+noise(i+23)*1.1)),
        landing ? .12+(noise(i+308)*1.1+.2)*age : Math.max(.3,ENTRY_DECK+.29+noise(i+64)*.75+age*.9-2.8*age*age),
        originZ+(landing ? (noise(i+431)-.35)*5.25 : -4.45-noise(i+1)*3.3)*age);
      const size=(.44+noise(i+25)*.70)+age*(landing?2.25:2.75);
      sprite.scale.set(size*1.31,size,1);
      sprite.material.rotation=side*2.9;
      const strength=landing ? .79 : .91;
      sprite.material.opacity=strength*Math.min(1,age*9+.25)*Math.max(0,1-(age/duration)**.76);
    });
    sparks(t);
  };
}

export function createEntry(scene) {
  const group=new THREE.Group();
  group.name='Plummer street breach';
  scene.add(group);
  const {wall,coping,rail}=makeBridge(group);
  const effects=makeEffects(group);
  let shownTime=-1;
  function update(t) {
    if (t===shownTime) return;
    shownTime=t;
    const intact=t<ENTRY_IMPACT;
    wall.visible=intact;
    coping.visible=intact;
    rail.visible=intact;
    effects(t);
  }
  update(0);
  return {update,pose:entryPose,camera:entryCamera};
}
