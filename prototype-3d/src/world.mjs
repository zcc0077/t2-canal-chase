import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createRiders } from './rig.mjs';
import { mix, smooth } from './action.mjs';

const HEIGHT=5.8, BASE=5.85, CROWN=7.65, ROUTE=650, BACK=121;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const noise=x=>{
  const n=Math.sin(x*91.57+1.35)*42758.421;
  return n-Math.floor(n);
};

function canvas(sizeX,sizeY,draw,renderer) {
  const element=document.createElement('canvas');
  element.width=sizeX;
  element.height=sizeY;
  draw(element.getContext('2d'),sizeX,sizeY);
  const texture=new T.CanvasTexture(element);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

function concrete(renderer,base,wall) {
  return canvas(512,512,(ctx,w,h)=>{
    const pixels=ctx.createImageData(w,h);
    const data=pixels.data;
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const index=4*(y*w+x);
      const mottling=Math.cos(x*.054+y*.018)*2.5+Math.sin(y*.068-x*.023)*2.1+
        Math.sin(x*.69+y*2.38)*3.3;
      const grain=(noise(index)-.5)*23;
      const run=wall ? (noise(x)*7-3.5)*((h-y)/h) : 0;
      for(let c=0;c<3;c++) data[index+c]=base[c]+grain+mottling+run;
      data[index+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    if (wall) {
      for(let i=0;i<29;i++) {
        const x=noise(i*6)*w, streak=ctx.createLinearGradient(0,0,0,h*.84);
        const strength=noise(i*8)*.19;
        streak.addColorStop(0,'rgba(48,38,27,'+strength+')');
        streak.addColorStop(1,'rgba(48,38,27,0)');
        ctx.fillStyle=streak;
        ctx.fillRect(x,0,1+noise(i*13)*8,h*.84);
      }
      const baseDirt=ctx.createLinearGradient(0,h*.75,0,h);
      baseDirt.addColorStop(0,'#433b2900');
      baseDirt.addColorStop(1,'#453b2b64');
      ctx.fillStyle=baseDirt;
      ctx.fillRect(0,h*.75,w,h*.25);
      ctx.strokeStyle='#645a4d55';
      ctx.lineWidth=2;
      ctx.strokeRect(0,-3,w,h+6);
    } else {
      ctx.strokeStyle='#554a404f';
      ctx.lineWidth=2;
      ctx.beginPath();
      ctx.moveTo(0,1);
      ctx.lineTo(w,1);
      ctx.stroke();
      for(let i=0;i<180;i++) {
        ctx.fillStyle=i%7===0?'#92847465':'#564d4161';
        ctx.fillRect(w*noise(i*3),h*noise(i*7),.6+noise(i*4)*2.3,.8+noise(i*11)*1.4);
      }
    }
  },renderer);
}

function mesh(geometry,material,x,y,z) {
  const result=new T.Mesh(geometry,material);
  result.position.set(x,y,z);
  return result;
}
const surface = parameters=>new T.MeshStandardMaterial({roughness:.96,...parameters});

function layout(scene,renderer) {
  const driving=concrete(renderer,[149,140,127],false);
  driving.repeat.set(2,ROUTE/5.1);
  const pavement=mesh(new T.PlaneGeometry(BASE*2,ROUTE),surface({map:driving}),0,0,BACK-ROUTE/2);
  pavement.rotation.x=-Math.PI/2;
  pavement.receiveShadow=true;
  scene.add(pavement);

  const wall=concrete(renderer,[168,155,137],true);
  wall.repeat.set(ROUTE/4.5,1);
  const wallMat=surface({map:wall,side:T.DoubleSide});
  const crestMat=surface({color:0x948678});
  const seamMat=surface({color:0x63594e});
  const baseMat=surface({color:0x716355});
  const wireMat=new T.LineBasicMaterial({color:0x686052,transparent:true,opacity:.72});
  const divisions=Math.floor(ROUTE/4.5);
  const asphalt=surface({color:0x8b8275});

  for(const side of [-1,1]) {
    const near=BACK, far=BACK-ROUTE;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([
      side*BASE,.0,near,side*BASE,.0,far,
      side*CROWN,HEIGHT,near,side*CROWN,HEIGHT,far,
    ],3));
    geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1],2));
    geo.setIndex(side===-1?[0,2,1,1,2,3]:[0,1,2,1,3,2]);
    geo.computeVertexNormals();
    const bank=mesh(geo,wallMat,0,0,0);
    bank.receiveShadow=true;
    scene.add(bank,
      mesh(new T.BoxGeometry(.22,.24,ROUTE),crestMat,side*CROWN,HEIGHT-.035,(near+far)/2),
      mesh(new T.BoxGeometry(.19,.09,ROUTE),baseMat,side*(BASE-.075),.025,(near+far)/2));
    const plateau=mesh(new T.BoxGeometry(28,.32,ROUTE),asphalt,side*(CROWN+14),HEIGHT-.14,(near+far)/2);
    plateau.receiveShadow=true;
    scene.add(plateau);

    const seams=[];
    const fence=[];
    for(let i=0;i<divisions;i++) {
      const z=near-i*4.45;
      seams.push(side*(BASE-.002),.028,z,side*(CROWN-.002),HEIGHT-.18,z);
      fence.push(side*CROWN,HEIGHT,z,side*CROWN,HEIGHT+1.65,z);
      fence.push(side*CROWN,HEIGHT+.11,z,side*CROWN,HEIGHT+.11,z-4.45);
      fence.push(side*CROWN,HEIGHT+1.60,z,side*CROWN,HEIGHT+1.60,z-4.45);
      if(i%16<9) for(let j=0;j<12;j++) {
        const a=z-j*.37;
        fence.push(side*CROWN,HEIGHT+.12,a,side*CROWN,HEIGHT+1.59,a-.35);
        fence.push(side*CROWN,HEIGHT+.12,a-.28,side*CROWN,HEIGHT+1.59,a);
      }
    }
    const lines=(positions,material)=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      scene.add(new T.LineSegments(g,material));
    };
    lines(seams,new T.LineBasicMaterial({color:0x746654,transparent:true,opacity:.66}));
    lines(fence,wireMat);

    const wood=surface({color:0x595042}), branch=surface({color:0x4d5040});
    for(let i=0;i<28;i++) {
      const z=BACK-10-i*23.4, x=side*(CROWN+3.9+2.0*noise(i*13+side));
      if(i%3!==1) {
        const post=mesh(new T.CylinderGeometry(.08,.14,9.6,8),wood,x,HEIGHT+4.8,z);
        const cross=mesh(new T.BoxGeometry(2.2,.12,.14),wood,x,HEIGHT+8.95,z);
        scene.add(post,cross);
      }
      const building=mesh(new T.BoxGeometry(9+noise(i*12)*7,2.8+noise(i*11)*3.4,11+noise(i*7)*6),
        surface({color:[0x9a917e,0x8f8072,0xa39581,0x777e74][i%4]}),side*(CROWN+16),HEIGHT+1,z-2);
      scene.add(building);
      if(i%3!==0) {
        const branchBase=mesh(new T.CylinderGeometry(.045,.19,5,8),wood,x+side*6,HEIGHT+2.45,z+9);
        scene.add(branchBase);
        for(let j=0;j<5;j++) {
          const leaf=mesh(new T.IcosahedronGeometry(1.38+noise(i*12+j)*.72,1),branch,
            branchBase.position.x+(j-2)*.68,HEIGHT+4.1+noise(i+j*12)*1.4,z+9+(noise(j*17+i)-.5)*2.9);
          leaf.scale.set(.9,1.22,.83);
          scene.add(leaf);
        }
      }
    }
  }
  for(const s of [-97,-22,146,271,399,515]) {
    const beam=mesh(new T.BoxGeometry(18,1.22,5.8),crestMat,0,HEIGHT+.05,-s);
    beam.castShadow=true;
    beam.receiveShadow=true;
    scene.add(beam);
    for(const side of [-1,1]) scene.add(mesh(new T.BoxGeometry(.78,HEIGHT,5.9),seamMat,side*CROWN-side*.40,HEIGHT/2,-s));
  }
}

function sky(scene,daylight) {
  const meshSky=new T.Mesh(new T.SphereGeometry(510,22,14),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false, fog:false,
    uniforms:{daylight:{value:daylight}},
    vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 p;
      uniform float daylight;
      void main(){
        vec3 n=normalize(p);
        vec3 horizon=mix(vec3(.74,.68,.61),vec3(.69,.78,.87),daylight);
        vec3 dome=mix(vec3(.30,.51,.69),vec3(.20,.43,.72),daylight);
        float h=smoothstep(-.08,mix(.78,.57,daylight),n.y);
        vec3 c=mix(horizon,dome,h);
        float sun=max(0.,dot(n,normalize(vec3(-.75,.46,-.46))));
        c+=vec3(.48,.35,.21)*pow(sun,28.)+vec3(.75,.61,.41)*pow(sun,480.);
        float clouds=sin(n.x*31.+n.z*13.)*sin(n.z*21.-n.y*17.)+.6*sin(n.z*60.+n.y*33.);
        c=mix(c,vec3(.82,.79,.75), smoothstep(.55,1.55,clouds)*smoothstep(.06,.22,n.y)*.16);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  meshSky.renderOrder=-1;
  scene.add(meshSky);
  return meshSky;
}

export function blobTexture(renderer) {
  return canvas(64,64,(ctx,w,h)=>{
    const fade=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
    fade.addColorStop(0,'#463829');
    fade.addColorStop(.39,'#4f3d2bb3');
    fade.addColorStop(1,'#4f3d2b00');
    ctx.fillStyle=fade; ctx.fillRect(0,0,w,h);
  },renderer);
}

export function contact(scene,texture,width,length,alpha) {
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,opacity:alpha,depthWrite:false});
  const shade=mesh(new T.PlaneGeometry(width,length),material,0,.007,0);
  shade.rotation.x=-Math.PI/2;
  scene.add(shade);
  return shade;
}

export function effects(scene,renderer) {
  const puff=canvas(64,64,(ctx,w,h)=>{
    const gradient=ctx.createRadialGradient(32,32,0,32,32,31);
    gradient.addColorStop(0,'#cbb494');
    gradient.addColorStop(.36,'#c2a889c5');
    gradient.addColorStop(1,'#b8a18300');
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,w,h);
  },renderer);
  const dust=Array.from({length:36},()=>{
    const cloud=new T.Sprite(new T.SpriteMaterial({map:puff,transparent:true,depthWrite:false,opacity:0}));
    scene.add(cloud);
    return cloud;
  });
  const debrisGeometry=new T.BoxGeometry(.17,.041,.11);
  const debris=Array.from({length:14},(_,i)=>{
    const part=mesh(debrisGeometry,surface({color:[0xc54230,0xe2d7ba,0x44484a,0x85857a][i%4]}),0,0,0);
    part.castShadow=true; part.visible=false; scene.add(part); return part;
  });
  const skid=contact(scene,blobTexture(renderer),.22,4.8,.37);
  skid.position.y=.009;
  return state=>{
    const hits=state.skid?.hits || [];
    skid.visible=Boolean(state.skid?.drop);
    if (skid.visible) {
      const vehicle=state.xr;
      const length=state.skid.when===null ? Math.min(4.8,(state.phaseTime-.72)*14) : 4.8;
      skid.scale.y=Math.max(.001,length/4.8);
      skid.position.x=vehicle.x+.09;
      skid.position.z=-vehicle.s+length/2;
    }
    dust.forEach((cloud,i)=>{
      const hit=hits[Math.floor(i/12)];
      const local=i%12;
      const age=hit ? state.time-hit.age-local*.025 : -1;
      cloud.visible=age>=0 && age<.82;
      if (!cloud.visible) return;
      cloud.material.opacity=(1-age/.82)*(.18+noise(i+42)*.17);
      const size=.22+age*(.77+noise(i)*.7);
      cloud.scale.set(size*1.5,size,1);
      cloud.position.set(hit.x-(.5+noise(i*9))*age, .07+age*noise(i+3)*.58,
        -hit.s+(noise(i*7)-.09)*age*8);
      cloud.material.rotation=(noise(i*11)-.5)*2;
    });
    const hit=hits[0];
    for(let i=0;i<debris.length;i++) {
      const part=debris[i], age=hit ? state.time-hit.age-i*.014 : -1;
      part.visible=age>=0 && age<1.65;
      if (!part.visible) continue;
      const flight=Math.min(age,.56);
      const rise=Math.max(0, (.9+noise(i+32)*1.72)*flight-4.9*flight*flight);
      const distance=age/(1+age*.85);
      part.position.set(hit.x-(.65+noise(i*41)*2.5)*distance,.045+rise,-hit.s+distance*(.22+noise(i*12)*3.5));
      part.rotation.set(i+flight*13,i*2+flight*9,i*3+flight*17);
      part.scale.setScalar(.48+noise(i*6)*.75);
    }
  };
}

export function createStage(canvasElement,{daylight=0}={}) {
  const renderer = new T.WebGLRenderer({canvas:canvasElement,alpha:false,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0xb6aa96);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.55));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.16;
  const scene=new T.Scene();
  scene.fog=new T.FogExp2(0xb6aca0,.009);
  const environmentRoom=new RoomEnvironment();
  const environmentGenerator=new T.PMREMGenerator(renderer);
  const environment=environmentGenerator.fromScene(environmentRoom,.08);
  scene.environment=environment.texture;
  scene.environmentIntensity=.49;
  environmentRoom.dispose();
  environmentGenerator.dispose();

  scene.add(new T.HemisphereLight(0xe4ecff,0x807263,1.64));
  const sun=new T.DirectionalLight(0xffe4c3,2.37);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.35,far:78});
  sun.shadow.bias=-.00021;
  sun.shadow.normalBias=.026;
  sun.shadow.radius=3;
  scene.add(sun,sun.target);
  const background=sky(scene,daylight);
  return {renderer,scene,background,sun};
}

export async function loadModels(buffer) {
  const library=(await new GLTFLoader().parseAsync(buffer,'')).scene;
  const modelNodes=new Map();
  library.traverse(node=>modelNodes.set(node.name,node));
  return {
    get(name) {
      const node=modelNodes.get(name);
      if (!node) throw new Error('模型缺少节点 '+name);
      return node;
    },
    mount(scene,names) {
      return names.map(name=>{
        const root=this.get(name);
        root.traverse(node=>{
          if (!node.isMesh) return;
          node.castShadow=true;
          node.receiveShadow=true;
        });
        scene.add(root);
        return root;
      });
    },
  };
}

export async function createView(canvasElement,buffer) {
  const {renderer,scene,background,sun}=createStage(canvasElement);
  layout(scene,renderer);
  const models=await loadModels(buffer);
  const get=name=>models.get(name);
  const [xr,harley,truck,john,t800]=models.mount(scene,['XR100R','FatBoy','Truck','John','T800']);
  const xrWheels=['F','R'].map(id=>get('XR_Wheel_'+id));
  const hWheels=['F','R'].map(id=>get('Harley_Wheel_'+id));
  const tWheels=['F','M','R'].flatMap(id=>['L','R'].map(side=>get('Truck_Wheel_'+id+'_'+side)));
  const xrSteer=get('XR_Steer'), hSteer=get('Harley_Steer'), body=get('Truck_Body');
  const fender=get('XR_Fender_F');
  const ride=createRiders(john,t800,xr,harley);
  const shadowMap=blobTexture(renderer);
  const shadows=[contact(scene,shadowMap,1.22,2.55,.64),contact(scene,shadowMap,1.50,2.88,.64),
    contact(scene,shadowMap,3.2,7.3,.67)];
  const wheelShadows=tWheels.map(()=>contact(scene,shadowMap,.59,.66,.86));
  const showEffects=effects(scene,renderer);
  const camera=new T.PerspectiveCamera(50,1,.12,580);
  const goal=v(), look=v(), cameraAim=v();
  let lastTime=-1;
  let previousHarley=0, previousXR=0;
  const wheelRotations=[0,0,0];
  const aim=(x,y,z)=>cameraAim.set(x,y,z);

  function resize() {
    const w=Math.max(1,Math.round(canvasElement.clientWidth));
    const h=Math.max(1,Math.round(canvasElement.clientHeight));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.fov=camera.aspect<.85 ? 67 : 48;
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(canvasElement);

  function bikePose(object,data,fallen=false) {
    object.rotation.set(0,data.yaw,data.lean,'YXZ');
    let lift=Math.abs(Math.sin(data.lean))*.062;
    if (fallen) lift=Math.max(.052*Math.sin(data.lean), .353*Math.sin(data.lean)-.996*Math.cos(data.lean));
    object.position.set(data.x,Math.max(0,lift),-data.s);
  }

  function render(state,dt,idle=false) {
    const resetting=state.time<lastTime || lastTime<0 || idle || (lastTime===0 && state.time>0);
    if (resetting) wheelRotations.fill(0);
    for(const [i,data] of [state.xr,state.harley,state.truck].entries()) {
      if (state.time>lastTime) wheelRotations[i]+=data.speed*dt;
    }
    lastTime=state.time;
    bikePose(xr,state.xr,Boolean(state.skid));
    bikePose(harley,state.harley);
    xrSteer.rotation.y=state.xr.steer;
    hSteer.rotation.y=state.harley.steer;
    xrWheels.forEach((node,i)=>{node.rotation.x=-wheelRotations[0]/(i===0?.328:.300);});
    hWheels.forEach((node,i)=>{node.rotation.x=-wheelRotations[1]/(i===0?.333:.329);});
    tWheels.forEach(node=>{node.rotation.x=-wheelRotations[2]/.49;});
    const lastHit=state.skid?.hits.at(-1);
    const bumped=lastHit ? state.time-lastHit.age : 1;
    const pulse=bumped<.23 ? Math.sin(Math.PI*bumped/.23)*(1-bumped*2) : 0;
    truck.position.set(state.truck.x,0,-state.truck.s);
    body.rotation.z=-.025*pulse;
    body.rotation.x=-.018*pulse;
    body.position.y=.042*pulse;
    fender.visible=state.truck.axles===0;
    scene.updateMatrixWorld(true);
    ride(state);
    [xr,harley,truck].forEach((model,i)=>{
      shadows[i].position.x=model.position.x;
      shadows[i].position.z=model.position.z;
    });
    tWheels.forEach((wheel,i)=>{
      const center=wheel.getWorldPosition(v());
      wheelShadows[i].position.set(center.x,.011,center.z);
    });
    showEffects(state);

    const {harley:h,xr:j,phase}=state;
    const portrait=camera.aspect<.85;
    const pair=(h.s+j.s)/2;
    let travel=h.s-previousHarley;
    const xrTravel=j.s-previousXR;
    previousHarley=h.s;
    previousXR=j.s;
    if (idle) {
      goal.set(portrait ? -3.7 : -2.95,1.77,-pair-(portrait ? 6.6 : 5.2));
      aim(.29,1.19,-pair+1.45);
    } else if (phase==='approach' || phase==='missed') {
      goal.set(-3.7+h.x*.38,portrait ? 3.9 : 3.45,-h.s+(portrait ? 8.15 : 6.95));
      aim((h.x+j.x)/2,.94,-pair-1.1);
    } else if (phase==='transfer') {
      const angle=smooth(state.phaseTime/.83);
      goal.set(mix(-3.8,portrait ? -5.25 : -4.65,angle)+h.x*.15,
        mix(3.4,portrait ? 2.14 : 1.76,angle),-pair+mix(6.65,portrait ? -4.3 : -3.95,angle));
      aim(mix(j.x,h.x,.37),1.21,-pair-.12);
    } else if (phase==='skid') {
      const side=smooth((state.phaseTime-.32)/.94);
      goal.set(mix(portrait ? -5.1 : -4.45,portrait ? -4.2 : -3.72,side),mix(1.83,1.02,side),
        -j.s-mix(portrait ? 4.1 : 3.65,portrait ? 1.6 : .77,side));
      aim(mix(j.x,-.05,side),mix(.85,.53,side),-j.s+.42);
      travel=xrTravel;
    } else {
      const fly=phase==='done' ? 1 : smooth(state.phaseTime/.72);
      goal.set(mix(-3.41,h.x-2.9,fly),mix(1.25,2.65,fly),mix(-j.s-.65,-h.s+6.4,fly));
      aim(mix(j.x,h.x,fly),mix(.54,1.04,fly),mix(-j.s+.3,-h.s-1.8,fly));
      travel=mix(xrTravel,travel,fly);
    }
    if (resetting) {camera.position.copy(goal); look.copy(cameraAim);}
    else {
      const rate=phase==='skid' ? 12 : 8.2;
      const blend=1-Math.exp(-rate*Math.max(.001,dt));
      camera.position.z-=travel;
      look.z-=travel;
      camera.position.lerp(goal,blend);
      look.lerp(cameraAim,blend);
    }
    camera.lookAt(look);
    background.position.copy(camera.position);
    const center=mix(h.s,j.s,.53);
    sun.position.set(-16,19,-center-12.5);
    sun.target.position.set(0,0,-center);
    renderer.render(scene,camera);
  }
  return {render};
}
