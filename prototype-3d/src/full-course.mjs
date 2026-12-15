import * as T from 'three';
import {
  BANK_HEIGHT, BRIDGE_DEPTH, CENTER_PILLAR_HALF_WIDTH, GATE_CONTACT_Z, GATE_Z,
  JUNCTION_Z, LOW_OVERPASS_Z, bridgeOnRoute, dividerSpan, firstBridgeFrom, hasCenterPillar, nextBridgeAfter,
} from '../../src/canal.mjs';
import { TRUCK_EXPLOSION_TIME } from '../../src/pursuit.mjs';

const START=-75;
const END=3430;
const JOIN_START=JUNCTION_Z-66;
const JOIN_END=JUNCTION_Z+121;
const WALL=6.32;
const CREST=8.17;
const MID=13.15;
const GATE_HINGE=GATE_CONTACT_Z+.96;
const TAU=Math.PI*2;
const noise=n=>{
  const x=Math.sin(n*127.1+9.43)*43758.5453;
  return x-Math.floor(x);
};
const limit=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
const ease=n=>{const t=limit(n); return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;

function material(color,parameters={}) {
  return new T.MeshStandardMaterial({color,roughness:.87,...parameters});
}
function mesh(geometry,surface,x=0,y=0,z=0) {
  const result=new T.Mesh(geometry,surface);
  result.position.set(x,y,z);
  return result;
}
function box(surface,x,y,z,w,h,d) {
  return mesh(new T.BoxGeometry(w,h,d),surface,x,y,z);
}
function concrete(renderer,color,wall) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=384;
  const ctx=canvas.getContext('2d');
  const {width:size}=canvas;
  const frame=ctx.createImageData(size,size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const at=(y*size+x)*4;
    const aggregate=(noise(at+5)-.5)*22;
    const mineral=Math.cos(x*.066+y*.041)*2.4+Math.sin(x*.27-y*.05)*1.7;
    const seepage=wall ? (noise(x*4.2)*10-4.7)*(y/size)**.43 : Math.sin((x+y*.17)*.047)*3.5;
    for(let c=0;c<3;c++) frame.data[at+c]=color[c]+aggregate+mineral+seepage;
    frame.data[at+3]=255;
  }
  ctx.putImageData(frame,0,0);
  if(wall) {
    for(let i=0;i<27;i++) {
      const x=noise(i*13)*size;
      const length=noise(i*7+4)*size*.76;
      const fade=ctx.createLinearGradient(0,0,0,Math.max(3,length));
      fade.addColorStop(0,`rgba(76,53,37,${.20*noise(i*3)})`);
      fade.addColorStop(1,'rgba(76,53,37,0)');
      ctx.fillStyle=fade;
      ctx.fillRect(x,0,1+noise(i*31)*9,length);
    }
    const stain=ctx.createLinearGradient(0,size*.63,0,size);
    stain.addColorStop(0,'#48342000');
    stain.addColorStop(.94,'#4d392b54');
    stain.addColorStop(1,'#4a392b68');
    ctx.fillStyle=stain;
    ctx.fillRect(0,size*.63,size,size*.37);
    ctx.fillStyle='#ded1b447';
    ctx.fillRect(3,0,1,size);
  } else {
    for(let i=0;i<27;i++) {
      let x=noise(i*43)*size, y=noise(i*11+5)*size;
      ctx.strokeStyle=i%6===0 ? '#6c5c5044' : '#a691751e';
      ctx.lineWidth=.6+noise(i*11);
      ctx.beginPath(); ctx.moveTo(x,y);
      for(let p=0;p<3;p++) {
        x+=noise(i*4+p)*13-5;
        y+=noise(i*57+p)*13+.5;
        ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function ribbon(group,surface,from,to,step,a,b,pattern) {
  const points=[], uv=[], indices=[];
  const segments=Math.ceil((to-from)/step);
  for(let i=0;i<=segments;i++) {
    const s=mix(from,to,i/segments);
    const [xa,ya]=a(s),[xb,yb]=b(s);
    points.push(xa,ya,-s,xb,yb,-s);
    if(pattern==='wall') uv.push(s/4.5,0,s/4.5,1);
    else uv.push(xa/4.7,s/6.2,xb/4.7,s/6.2);
    if(i===0) continue;
    const at=(i-1)*2;
    indices.push(at,at+1,at+2,at+1,at+3,at+2);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const surfaceMesh=mesh(geometry,surface);
  surfaceMesh.receiveShadow=true;
  group.add(surfaceMesh);
}

function lines(group,surface,points) {
  if(!points.length) return;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  group.add(new T.LineSegments(geometry,surface));
}

function instances(group,geometry,surface,values,palette) {
  const runs=new Map();
  values.forEach((entry,index)=>{
    const key=Math.floor(-entry[2]/92);
    if(!runs.has(key)) runs.set(key,[]);
    runs.get(key).push([entry,palette?.[index%palette.length]]);
  });
  const dummy=new T.Object3D();
  for(const run of runs.values()) {
    const collection=new T.InstancedMesh(geometry,surface,run.length);
    run.forEach(([[x,y,z,w,h,d,r=0],color],index)=>{
      dummy.position.set(x,y,z);
      dummy.scale.set(w,h,d);
      dummy.rotation.set(0,r,0);
      dummy.updateMatrix();
      collection.setMatrixAt(index,dummy.matrix);
      if(color) collection.setColorAt(index,color);
    });
    collection.computeBoundingSphere();
    group.add(collection);
  }
}

function chain(points,length,height,spacing) {
  for(const slope of [-1,1]) {
    for(let x=-height; x<length+height; x+=spacing) {
      const start=Math.max(0,slope===1 ? -x : x-length);
      const end=Math.min(height,slope===1 ? length-x : x);
      if(start>=end) continue;
      points.push(x+slope*start,start,0,x+slope*end,end,0);
    }
  }
}

function longitudinalFence(group,wire,xAt,from,to,pitch=3.1,height=1.5) {
  const points=[];
  const total=Math.ceil((to-from)/pitch);
  for(let i=0;i<total;i++) {
    const start=from+(to-from)*i/total, end=from+(to-from)*(i+1)/total;
    const left=xAt(start), right=xAt(end), width=end-start;
    points.push(left,BANK_HEIGHT,-start,left,BANK_HEIGHT+height,-start);
    points.push(left,BANK_HEIGHT+height,-start,right,BANK_HEIGHT+height,-end);
    points.push(left,BANK_HEIGHT+.10,-start,right,BANK_HEIGHT+.10,-end);
    for(let u=0;u<width;u+=.29) {
      const ahead=Math.min(width,u+.31), k=u/width, q=ahead/width;
      points.push(mix(left,right,k),BANK_HEIGHT+.1,-start-u,mix(left,right,q),BANK_HEIGHT+height-.05,-start-ahead);
      points.push(mix(left,right,k),BANK_HEIGHT+height-.05,-start-u,mix(left,right,q),BANK_HEIGHT+.1,-start-ahead);
    }
  }
  lines(group,wire,points);
}

function makeGate(group,wire,metal) {
  const leaves=[];
  const span=dividerSpan(GATE_HINGE);
  for(const [i,sign] of [1,-1].entries()) {
    const x=span[i]+sign*.13;
    const width=Math.abs(MID-x)-.025;
    const support=mesh(new T.CylinderGeometry(.072,.094,1.90,10),metal,x,BANK_HEIGHT+.88,-GATE_HINGE);
    support.castShadow=true;
    support.receiveShadow=true;
    group.add(support);
    const leaf=new T.Group();
    leaf.position.set(x,BANK_HEIGHT+.1,-GATE_HINGE);
    group.add(leaf);
    leaves.push(leaf);
    for(const y of [.02,1.69]) {
      const rail=box(metal,sign*width/2,y,0,width,.052,.07);
      rail.castShadow=true;
      leaf.add(rail);
    }
    for(const x of [0,width]) {
      leaf.add(box(metal,sign*x,.856,0,.059,1.7,.063));
    }
    leaf.add(box(metal,sign*(width-.081),1.0,-.042,.135,.095,.105));
    leaf.add(box(material(0x937e61),sign*width*.6,.46,.038,.17,.39,.039));
    const pattern=[];
    chain(pattern,width,1.65,.105);
    if(sign<0) for(let i=0;i<pattern.length;i+=3) pattern[i]*=-1;
    lines(leaf,wire,pattern);
  }
  return age=>{
    const opened=age>0 ? ease(age/.19) : 0;
    const swing=opened*Math.sin(age*16)*Math.exp(-Math.max(0,age-.1)*3.4)*.175;
    leaves[0].rotation.y=opened*1.90+swing;
    leaves[1].rotation.y=-opened*1.68-swing;
    leaves[1].rotation.z=-opened*Math.min(.10,age*.18);
    leaves[1].position.y=BANK_HEIGHT+.1-opened*.055;
  };
}

function bridgeDeck(concrete,roof,dust,metal,center,section,clearance=4.455,depth=BRIDGE_DEPTH) {
  const bridge=new T.Group();
  const [left,right]=section;
  const width=right-left;
  const level=clearance-4.455;
  const deck=box(roof,(left+right)/2,4.89+level,-depth/2,width,.87,depth);
  deck.receiveShadow=true;
  deck.castShadow=true;
  bridge.add(deck);
  for(const z of [-.04,-depth+.04]) {
    const edge=box(concrete,(left+right)/2,5.43+level,z,width,.38,.29);
    edge.receiveShadow=true;
    bridge.add(edge);
    bridge.add(box(metal,(left+right)/2,5.69+level,z,width,.05,.05));
    for(let x=left+.5;x<right;x+=2.65) bridge.add(box(metal,x,5.76+level,z,.05,.42,.05));
  }
  for(const edge of [left,right]) {
    const footing=box(dust,edge,clearance/2,-depth/2,.94,clearance+.025,depth);
    footing.castShadow=footing.receiveShadow=true;
    bridge.add(footing);
  }
  if(center) {
    const pier=box(concrete,0,clearance/2,-depth/2,CENTER_PILLAR_HALF_WIDTH*2,clearance+.055,depth);
    pier.castShadow=pier.receiveShadow=true;
    bridge.add(pier);
    bridge.add(box(dust,0,.52,-.013,1.50,1.04,.04));
    const stripe=box(metal,-.05,.52,.023,1.57,.13,.026);
    stripe.rotation.z=.52;
    bridge.add(stripe);
  }
  return bridge;
}

function leafCluster() {
  const shape=new T.IcosahedronGeometry(1,2);
  const points=shape.getAttribute('position');
  const colors=new Float32Array(points.count*3);
  for(let i=0;i<points.count;i++) {
    const x=points.getX(i), y=points.getY(i), z=points.getZ(i);
    const lobe=Math.sin(x*8.4+z*4.0)*Math.sin(z*6.6+y*3.9)+.56*Math.cos(y*10.5-z*6.0);
    const texture=.90+lobe*.105;
    const value=.89+.087*Math.sin(y*5.5+x*3.3)+lobe*.049;
    points.setXYZ(i,x*texture,y*texture,z*texture);
    colors.set([value,value*.99,value*.95],i*3);
  }
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return shape;
}

function terrain(renderer,group) {
  const road=material(0xffffff,{map:concrete(renderer,[158,148,132],false)});
  const approach=material(0xffffff,{map:concrete(renderer,[135,122,103],false)});
  const wall=material(0xffffff,{map:concrete(renderer,[178,155,130],true),side:T.DoubleSide});
  const roof=material(0xffffff,{map:concrete(renderer,[158,143,120],true)});
  const dry=material(0xffffff,{map:concrete(renderer,[139,119,90],false)});
  const wet=material(0x665d47,{roughness:.55,transparent:true,opacity:.36,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const steel=material(0x6b6052,{roughness:.61,metalness:.50});
  const wire=new T.LineBasicMaterial({color:0x756a59,transparent:true,opacity:.74});
  const join=s=>ease((s-JUNCTION_Z)/(JOIN_END-JUNCTION_Z));
  const secondBottom=s=>mix(32.45,WALL,join(s));
  const secondTop=s=>mix(34.35,CREST,join(s));
  const leftFace=s=>mix(WALL,MID-.39,ease((s-JOIN_START)/(JUNCTION_Z-JOIN_START)));
  const rightFace=s=>2*MID-leftFace(s);
  const leftLip=s=>dividerSpan(s)[0];
  const rightLip=s=>dividerSpan(s)[1];

  ribbon(group,road,START,JUNCTION_Z,4,s=>[-WALL,0],s=>[leftFace(s),0]);
  ribbon(group,road,START,JUNCTION_Z,4,s=>[rightFace(s),0],s=>[secondBottom(s),0]);
  ribbon(group,road,JUNCTION_Z,END,4,s=>[-WALL,0],s=>[secondBottom(s),0]);
  ribbon(group,wall,START,END,10,s=>[-CREST,BANK_HEIGHT],s=>[-WALL,0],'wall');
  ribbon(group,wall,START,END,4,s=>[secondBottom(s),0],s=>[secondTop(s),BANK_HEIGHT],'wall');
  ribbon(group,wall,START,JUNCTION_Z,4,s=>[leftFace(s),0],s=>[leftLip(s),BANK_HEIGHT],'wall');
  ribbon(group,wall,START,JUNCTION_Z,4,s=>[rightLip(s),BANK_HEIGHT],s=>[rightFace(s),0],'wall');
  ribbon(group,approach,START,JUNCTION_Z,3,s=>[leftLip(s),BANK_HEIGHT],s=>[rightLip(s),BANK_HEIGHT]);
  ribbon(group,dry,START,END,8,s=>[-77,BANK_HEIGHT],s=>[-CREST,BANK_HEIGHT]);
  ribbon(group,dry,START,END,8,s=>[secondTop(s),BANK_HEIGHT],s=>[91,BANK_HEIGHT]);
  const nose=box(wall,MID,BANK_HEIGHT/2,-JUNCTION_Z,.73,BANK_HEIGHT,.017);
  nose.receiveShadow=true;
  group.add(nose);
  ribbon(group,roof,START,JUNCTION_Z,4,s=>[leftLip(s),BANK_HEIGHT+.015],s=>[leftLip(s)+.15,BANK_HEIGHT+.015]);
  ribbon(group,roof,START,JUNCTION_Z,4,s=>[rightLip(s)-.15,BANK_HEIGHT+.015],s=>[rightLip(s),BANK_HEIGHT+.015]);
  longitudinalFence(group,wire,s=>leftLip(s)+.095,START,GATE_HINGE-.10,3.0,1.54);
  longitudinalFence(group,wire,s=>rightLip(s)-.095,930,GATE_HINGE-.09,3.0,1.53);
  longitudinalFence(group,wire,()=>-CREST,923,1105,3.2,1.55);
  longitudinalFence(group,wire,secondTop,910,1200,3.2,1.57);
  const gate=makeGate(group,wire,steel);

  const slabLine=[], bankSeams=[];
  for(let s=5;s<END;s+=6.8) {
    slabLine.push(-WALL+.02,.009,-s,s<JUNCTION_Z ? leftFace(s)-.026 : secondBottom(s)-.025,.009,-s);
    if(s<JUNCTION_Z) slabLine.push(rightFace(s)+.02,.009,-s,secondBottom(s)-.02,.009,-s);
  }
  for(let s=2;s<END;s+=4.5) {
    bankSeams.push(-WALL-.012,.016,-s,-CREST+.004,BANK_HEIGHT-.015,-s);
    bankSeams.push(secondBottom(s)+.012,.015,-s,secondTop(s)-.008,BANK_HEIGHT-.019,-s);
    if(s>=JUNCTION_Z) continue;
    bankSeams.push(leftFace(s)+.008,.016,-s,leftLip(s)-.008,BANK_HEIGHT-.019,-s);
    bankSeams.push(rightFace(s)-.008,.016,-s,rightLip(s)+.008,BANK_HEIGHT-.019,-s);
  }
  lines(group,new T.LineBasicMaterial({color:0x88745d,transparent:true,opacity:.46}),slabLine);
  lines(group,new T.LineBasicMaterial({color:0x856e57,transparent:true,opacity:.38}),bankSeams);

  const grates=[];
  for(let start=33,i=0;start<END;start+=38,i++) {
    const finish=Math.min(END,start+23+noise(i*33)*14);
    const bend=s=>-.89+Math.sin(s*.071)*.14+Math.sin(s*.22)*.06;
    const width=s=>(.20+Math.sin(s*.47)*.07+Math.sin(s*.16)*.08)*Math.sin(Math.PI*(s-start)/(finish-start));
    ribbon(group,wet,start,finish,1.4,s=>[bend(s)-width(s),.006],s=>[bend(s)+width(s),.006]);
    if(i%3===1) grates.push([-5.76,.011,-start,.43,.015,.32]);
  }
  instances(group,new T.BoxGeometry(1,1,1),steel,grates);

  const foliage=[],stems=[],utility=[],buildings=[];
  for(const lateral of [-1,1]) {
    for(let s=25,i=0;s<END;s+=9.5,i++) {
      const bank=lateral<0 ? -CREST : secondTop(s);
      const density=s>960 && s<1128 ? .91 : .62;
      const x=bank+lateral*(1.35+noise(i*29+lateral)*14.5);
      if(i%3===0) {
        utility.push([bank+lateral*6.8,10.0,-s,.14,8.40,.15]);
        utility.push([bank+lateral*6.8,13.65,-s,2.34,.13,.15]);
      }
      if(i%5===1) buildings.push([bank+lateral*(15+noise(i*3)*12),BANK_HEIGHT+1.35,-s,
        8+noise(i*41)*10,2.7+noise(i*4)*4.7,8+noise(i*7)*8,.025*lateral]);
      if(noise(i*13+lateral)>density) continue;
      const height=2.4+noise(i*5+lateral)*4.1;
      const size=.78+height*.17;
      stems.push([x,BANK_HEIGHT+height*.46,-s,.17+noise(i*21)*.15,height,.17+noise(i*21)*.15]);
      for(let p=0;p<6;p++) foliage.push([x+(noise(i*4+p*16)-.5)*size*2.2,
        BANK_HEIGHT+height+(noise(i*9+p*78)-.55)*size*2.15,-s+(noise(i*11+p*22)-.5)*size*2.75,
        size*(.62+noise(i*8+p)*.66),size*(.73+noise(i*16+p)*.97),size*.83,noise(i*34+p)*TAU]);
    }
  }
  instances(group,new T.BoxGeometry(1,1,1),material(0x5b4636),utility);
  instances(group,new T.BoxGeometry(1,1,1),material(0xffffff),buildings,
    [0x948779,0xa09689,0xa7987c,0x867f6e].map(color=>new T.Color(color)));
  instances(group,new T.CylinderGeometry(.56,.79,1,7),material(0x716046),stems);
  instances(group,leafCluster(),material(0xffffff,{vertexColors:true}),foliage,
    [0x707650,0x666f47,0x8b8956,0x8a8550,0x586446,0x727953].map(color=>new T.Color(color)));

  for(let s=firstBridgeFrom(START);s<END;s=nextBridgeAfter(s)) {
    if(!bridgeOnRoute(s)) continue;
    const [left,right]=dividerSpan(s);
    const segments=s<JUNCTION_Z ? [[-CREST-.25,left-.02],[right+.02,secondTop(s)+.34]] : [[-CREST-.25,secondTop(s)+.34]];
    for(const segment of segments) {
      const bridge=bridgeDeck(wall,roof,dry,steel,hasCenterPillar(s),segment);
      bridge.position.z=-s;
      group.add(bridge);
    }
  }
  const lowBridge=bridgeDeck(wall,roof,dry,steel,false,[-CREST-.21,secondTop(LOW_OVERPASS_Z)+.34],3.09,3.25);
  lowBridge.position.z=-LOW_OVERPASS_Z;
  group.add(lowBridge);
  const crashBridge=bridgeDeck(wall,roof,dry,steel,true,[-CREST-.26,CREST+.26]);
  group.add(crashBridge);
  crashBridge.visible=false;
  return state=>{
    gate(state.gateOpenedAt==null ? 0 : Math.max(0,state.time-state.gateOpenedAt));
    crashBridge.visible=Number.isFinite(state.crashBridgeZ);
    if(crashBridge.visible) crashBridge.position.z=-state.crashBridgeZ;
  };
}

function fuel(group) {
  const barrelMesh=new T.CylinderGeometry(.24,.24,.68,12);
  const rimMesh=new T.CylinderGeometry(.258,.258,.06,12);
  const rim=material(0xffbb65,{roughness:.54,metalness:.32});
  const light=material(0xd47330,{emissive:0x70391a,emissiveIntensity:.56,roughness:.62});
  const panel=material(0xfbd88c,{emissive:0x8d4921,roughness:.74});
  const hoop=new T.TorusGeometry(.43,.014,8,28);
  const signal=new T.MeshBasicMaterial({color:0xfed38b,transparent:true,opacity:.82});
  const pickups=[];
  function make() {
    const result=new T.Group();
    const body=mesh(barrelMesh,light,0,.39,0);
    body.castShadow=true;
    result.add(body);
    for(const h of [.08,.40,.71]) result.add(mesh(rimMesh,rim,0,h,0));
    for(const side of [-.24,.24]) result.add(box(panel,0,.37,side,.20,.22,.018));
    const ring=mesh(hoop,signal,0,.045,0);
    ring.rotation.x=-Math.PI/2;
    result.add(ring);
    group.add(result);
    pickups.push(result);
  }
  return state=>{
    const barrels=state.barrels ?? [];
    while(pickups.length<barrels.length) make();
    pickups.forEach((pickup,index)=>{
      const barrel=barrels[index];
      pickup.visible=Boolean(barrel && !barrel.taken && (state.phase==='john'||state.phase==='handoff') &&
        barrel.z>=state.distance-6 && barrel.z<=state.distance+95);
      if(!pickup.visible) return;
      pickup.position.set(barrel.x,.032+Math.sin(state.time*4.6+index)*.045,-barrel.z);
      pickup.rotation.y=.47+state.time*.83+index*.42;
    });
  };
}

function volume(group,count,smoke) {
  const geometry=new T.PlaneGeometry(1,1);
  const density=new T.InstancedBufferAttribute(new Float32Array(count),1).setUsage(T.DynamicDrawUsage);
  const seed=new T.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>noise(i*57.2)),1);
  geometry.setAttribute('density',density);
  geometry.setAttribute('seed',seed);
  const surface=new T.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:!smoke, uniforms:{clock:{value:0},soot:{value:smoke?1:0}},
    vertexShader:`
      attribute float density;
      attribute float seed;
      varying vec2 pUv;
      varying float pSeed;
      varying float pDensity;
      void main() {
        pUv=uv; pSeed=seed; pDensity=density;
        vec4 viewCenter=modelViewMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0);
        vec2 size=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
        gl_Position=projectionMatrix*(viewCenter+vec4(position.xy*size,0.0,0.0));
      }`,
    fragmentShader:`
      varying vec2 pUv;
      varying float pSeed;
      varying float pDensity;
      uniform float clock;
      uniform float soot;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(59.9,127.5)))*12473.917); }
      float cloud(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
      }
      void main() {
        vec2 q=pUv*2.0-1.0;
        float distance=length(q*vec2(.96,1.07));
        if (pDensity<=.001 || distance>=1.0) discard;
        vec2 drift=vec2(pSeed*37.0,-clock*(2.8+pSeed*1.1));
        float billow=cloud(q*4.5+drift)*.51+cloud(q*9.5+drift*1.83)*.32+cloud(q*20.0+drift*2.53)*.17;
        float silhouette=1.0-smoothstep(.28,.98,distance);
        float heat=clamp(silhouette*(.70+billow*.63)+billow*.24,0.0,1.0);
        float alpha=clamp((silhouette+(billow-.57)*.43)*1.34,0.0,1.0)*pDensity;
        alpha*=1.0-smoothstep(.76,1.0,distance);
        vec3 fiery=mix(vec3(.57,.017,.001),vec3(1.98,.27,.012),smoothstep(.18,.67,heat));
        fiery=mix(fiery,vec3(4.5,2.37,.42),smoothstep(.64,1.0,heat));
        vec3 smoky=mix(vec3(.027,.021,.018),vec3(.105,.074,.057),billow*.75+silhouette*.25);
        gl_FragColor=vec4(mix(fiery,smoky,soot),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const billboards=new T.InstancedMesh(geometry,surface,count);
  billboards.instanceMatrix.setUsage(T.DynamicDrawUsage);
  billboards.frustumCulled=false;
  billboards.renderOrder=smoke?9:8;
  group.add(billboards);
  return {billboards,density,surface};
}

function fireEffects(group,scene) {
  const fire=volume(group,44,false), smoke=volume(group,30,true);
  const dynamic=new T.Object3D();
  const hotLight=new T.PointLight(0xf98732,0,43,1.64);
  // Toggling a light's visibility changes the material programs for the whole scene.
  scene.add(hotLight);

  const splash=box(new T.MeshBasicMaterial({color:0x6f3216,transparent:true,opacity:.41,depthWrite:false}),0,.008,0,1.28,.003,4.25);
  splash.rotation.y=.12;
  group.add(splash);
  const sparks=new T.BufferGeometry();
  const points=new T.Float32BufferAttribute(new Float32Array(60*6),3).setUsage(T.DynamicDrawUsage);
  sparks.setAttribute('position',points);
  const glowing=new T.LineSegments(sparks,new T.LineBasicMaterial({
    color:0xffbd60,transparent:true,opacity:.93,depthWrite:false,toneMapped:false,
  }));
  glowing.frustumCulled=false;
  glowing.renderOrder=10;
  group.add(glowing);
  const fragments=[];
  const fragmentsGeometry=new T.BoxGeometry(.20,.075,.23);
  const scraps=[0x231c18,0x5b5147,0x8c6a42,0xd77e46,0x402b26].map(x=>material(x,{metalness:.57}));
  for(let i=0;i<18;i++) {
    const piece=mesh(fragmentsGeometry,scraps[i%scraps.length]);
    group.add(piece);
    fragments.push(piece);
  }
  const fallback=new T.Vector3();
  const origin=new T.Vector3();
  let anchored=false;
  function place(pool,index,x,y,z,w,h,opacity) {
    dynamic.position.set(x,y,z);
    dynamic.scale.set(w,h,1);
    dynamic.updateMatrix();
    pool.billboards.setMatrixAt(index,dynamic.matrix);
    pool.density.setX(index,opacity);
  }
  function drawVolume(pool,age,soot) {
    pool.billboards.visible=age>0;
    if(!pool.billboards.visible) return;
    const count=pool.billboards.count;
    for(let i=0;i<count;i++) {
      const h=noise(i*11+(soot?13:42));
      const xi=noise(i*23+.28);
      const zi=noise(i*43);
      const release=noise(i*13)* (soot?.61:.31);
      const p=Math.max(0,age-release);
      const fade=soot ? .95*Math.min(1,p*4.1)*(1-ease((p-2.2)/3.9)) :
        (.24+.76*Math.min(1,p*7.2))*(1-ease((p-1.01)/2.42));
      const billow=soot?1.2+p*2.4:.94+p*3.65-p*p*.61;
      const cloudSize=Math.max(1.1,billow*(.63+noise(i*31)*.82));
      const side=(xi-.49)*((soot?7.6:7.0)+p*(soot?5.1:3.6));
      const depth=(zi-.48)*(6.15+p*(soot?6.35:4.14));
      const rise=soot?p*(3.1+h*4.05)+h*2.9 : p*(1.72+h*2.9)-p*p*.45+(h*.95+.22);
      place(pool,i,side+.38*p,Math.max(.21,rise),depth+p*.59,cloudSize*(soot?1.26:1),cloudSize,
        p>0 ? Math.max(0,fade)*(soot ? .29+noise(i*42)*.26 : .56+noise(i*60)*.40) : 0);
    }
    pool.surface.uniforms.clock.value=age;
    pool.billboards.instanceMatrix.needsUpdate=true;
    pool.density.needsUpdate=true;
  }

  return (state,position)=>{
    group.visible=state.phase==='blast'||state.phase==='won';
    if(!group.visible) {
      anchored=false;
      hotLight.intensity=0;
      return;
    }
    const age=(state.phase==='won' ? 2.6 : state.phaseTime)-TRUCK_EXPLOSION_TIME;
    fallback.set(state.truckX ?? 0,0,-(state.distance-state.truckGap));
    if(!anchored || age<0) origin.copy(position ?? fallback);
    if(age>=0) anchored=true;
    group.position.copy(origin);
    hotLight.position.copy(origin);
    hotLight.position.y+=2.3;
    splash.visible=age<1.6;
    splash.material.opacity=.27+.24*ease((age+TRUCK_EXPLOSION_TIME)/.44);
    splash.scale.z=.72+ease((age+TRUCK_EXPLOSION_TIME)*2.4)*1.14;
    splash.position.z=1.15;
    hotLight.intensity=age>=0 ? 143*(1-ease((age-.06)/1.9))*(.79+Math.sin(age*42)*.15)+18 : 2.5+18*ease((age+.14)*7.4);
    drawVolume(fire,age,false);
    drawVolume(smoke,age-.10,true);
    glowing.visible=age<1.29;
    if(glowing.visible) {
      for(let i=0;i<60;i++) {
        const t=age+.21-noise(i*12)*.34;
        const lateral=(noise(i*23)-.47)*11.3;
        const vertical=1.07+noise(i*43)*8.2;
        const depth=(noise(i*83)-.52)*13.2;
        const p=Math.max(0,t);
        const q=Math.max(0,p-.042-noise(i*9)*.039);
        const x=(noise(i*19)-.48)*1.69;
        const z=(noise(i*36)-.46)*2.98;
        const y=.22+noise(i*84)*.40;
        points.setXYZ(i*2,x+lateral*q,Math.max(.029,y+vertical*q-5.3*q*q),z+depth*q);
        points.setXYZ(i*2+1,x+lateral*p,Math.max(.029,y+vertical*p-5.3*p*p),z+depth*p);
      }
      points.needsUpdate=true;
      glowing.material.opacity=(1-ease((age-.16)/1.12))*(age>=0 ? .98 : .60);
    }
    fragments.forEach((piece,i)=>{
      const t=age-noise(i*33)*.16;
      piece.visible=t>=0 && t<2.2;
      if(!piece.visible) return;
      const time=Math.min(t,.91+noise(i*34)*.38);
      const peak=(2.3+noise(i*17)*5.4)*time-5.1*time*time;
      piece.position.set((noise(i*43)-.53)*(1.9+time*13),Math.max(.06,.92+peak),(noise(i*69)-.49)*(4.6+time*12.3));
      piece.rotation.set(i+time*12,time*7+i*.26,time*19+i*.54);
      piece.scale.set(.7+noise(i*69)*1.6,.6+noise(i*13)*.6,.7+noise(i*13)*1.5);
    });
  };
}

export function createCourse(scene,renderer) {
  const setting=new T.Group();
  setting.name='Flood channels';
  scene.add(setting);
  const animateTerrain=terrain(renderer,setting);
  const animateFuel=fuel(setting);
  const crash=new T.Group();
  crash.name='Underpass fire and debris';
  crash.visible=false;
  scene.add(crash);
  return {
    update(state) {animateTerrain(state); animateFuel(state);},
    blast:fireEffects(crash,scene),
  };
}
