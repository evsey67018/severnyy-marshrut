import * as T from './vendor/three.module.min.js';

// The runtime owns pivots, display updates and weather only. The visible
// vehicle and driver geometry are authored and exported from Blender.
const v=(x,y,z)=>new T.Vector3(x,y,z);
const UP=v(0,1,0), clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function put(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o;}
function mesh(p,g,m,x=0,y=0,z=0){return put(p,new T.Mesh(g,m),x,y,z);}
function connect(o,a,b){
  const delta=new T.Vector3().subVectors(b,a);
  o.position.addVectors(a,b).multiplyScalar(.5);
  o.quaternion.setFromUnitVectors(UP,delta.clone().normalize());
  o.scale.y=delta.length();
}
function makeDials() {
  const c=document.createElement('canvas');c.width=720;c.height=256;
  const g=c.getContext('2d',{alpha:false});
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
  tex.minFilter=T.LinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=false;
  const screen=new T.MeshBasicMaterial({map:tex,color:0xffffff,toneMapped:false});
  function dial(x,y,r,num,max,inc,label,alert){
    const from=Math.PI*.77,to=Math.PI*2.23; 
    g.beginPath();g.arc(x,y,r+3,0,Math.PI*2);g.fillStyle='#192025';g.fill();
    g.beginPath();g.arc(x,y,r-2,0,Math.PI*2);g.fillStyle='#080b0f';g.fill();
    g.beginPath();g.arc(x,y,r+2,0,Math.PI*2);g.lineWidth=2;g.strokeStyle='#4b555c';g.stroke();
    for(let i=0;i<=max;i+=inc){
      const a=from+(to-from)*i/max, cs=Math.cos(a),sn=Math.sin(a), heavy=Math.round(i/inc)%2===0;
      g.beginPath();g.moveTo(x+cs*(r-8),y+sn*(r-8));g.lineTo(x+cs*(r-(heavy?20:14)),y+sn*(r-(heavy?20:14)));
      g.lineWidth=heavy?2.2:1.2;g.strokeStyle=i>max*.8&&alert?'#dd6651':heavy?'#dce4e5':'#829198';g.stroke();
      if(heavy){
        g.textAlign='center';g.textBaseline='middle';g.font='600 15px system-ui';g.fillStyle='#d5dedf';
        g.fillText(String(i),x+cs*(r-31),y+sn*(r-32));
      }
    }
    const a=from+(to-from)*clamp(num/max,0,1);
    g.strokeStyle='#fa705b';g.lineWidth=3.4;g.beginPath();g.moveTo(x-Math.cos(a)*11,y-Math.sin(a)*11);
    g.lineTo(x+Math.cos(a)*(r-19),y+Math.sin(a)*(r-19));g.stroke();
    g.beginPath();g.arc(x,y,6,0,Math.PI*2);g.fillStyle='#9a9c9b';g.fill();
    g.textAlign='center';g.font='500 14px system-ui';g.fillStyle='#a5b6b9';g.fillText(label,x,y+44);
  }
  return {screen,draw(speed,gear,pedal){
    g.fillStyle='#080b0d';g.fillRect(0,0,720,256);
    dial(143,125,109,Math.abs(speed),240,20,'km/h',false);
    const lim=[0,32,55,80,113,147,185,220][gear]||34;
    const rpm=Math.min(8,1+Math.abs(speed)/lim*6.45+(Number(pedal)||0)*.25);
    dial(577,125,109,rpm,8,1,'×1000 rpm',true);
    g.fillStyle='#181f23';g.fillRect(265,57,190,141);g.fillStyle='#0a131a';g.fillRect(267,59,186,137);
    g.textAlign='center';g.textBaseline='middle';g.font='600 51px monospace';g.fillStyle='#e2f4ef';
    g.fillText(Math.round(Math.abs(speed)),360,105);
    g.font='600 16px system-ui';g.fillStyle='#7fa49e';g.fillText('km/h',360,143);
    g.font='600 16px monospace';g.fillStyle='#71e7b6';g.fillText('GEAR  '+gear,360,174);
    tex.needsUpdate=true;
  }};
}

export function createCabin(rig){
  const cabin=put(rig,new T.Group());cabin.name='Blender cabin rig';
  const dashboardLegacy=new T.Group();dashboardLegacy.name='Reserved dashboard anchor';cabin.add(dashboardLegacy);
  const gauges=makeDials();gauges.draw(0,1,0);
  const dashScreen=mesh(cabin,new T.BufferGeometry(),gauges.screen,-.398,1.104,-.632);
  dashScreen.rotation.x=-.088;
  const shifter=put(cabin,new T.Group(),.125,.656,-.135);
  const driverHead=put(cabin,new T.Group(),-.412,1.302,.112);
  driverHead.layers.set(2);
  const wheel=put(cabin,new T.Group(),-.409,.995,-.432);
  wheel.rotation.x=-.21;
  const spin=put(wheel,new T.Group());
  const arms=[];
  for(const s of [-1,1]){
    const grip=put(spin,new T.Group(),s*.163,.046,.023);grip.rotation.z=s*.25;
    const upper=put(cabin,new T.Group()),lower=put(cabin,new T.Group()),cuff=put(cabin,new T.Group());
    const shoulder=s<0?v(-.575,.982,.237):v(-.230,.982,.237);
    arms.push({s,grip,upper,lower,cuff,shoulder});
  }
  const mirrors=[];
  function mirror(kind,x,y,z,ang){
    const base=put(cabin,new T.Group(),x,y,z);base.rotation.y=ang;
    const mount=put(cabin,new T.Object3D(),x,y,z+.08);
    const faceMesh=mesh(base,new T.BufferGeometry(),new T.MeshBasicMaterial({color:0x8cabb7,toneMapped:false,side:T.DoubleSide}),0,0,.026);
    faceMesh.name=kind+' reflective glass';
    mirrors.push({mesh:faceMesh,mount,kind});
  }
  mirror('center',.015,1.449,-.557,0);
  mirror('left',-1.015,1.038,-.594,.25);
  mirror('right',1.015,1.038,-.594,-.25);
  let sweep=0;
  const wipers=[];
  for(const [x,rest] of [[-.45,-1.34],[.259,-1.27]]){
    const pivot=put(cabin,new T.Group(),x,1.039,-.941);pivot.rotation.x=-.78;
    const bend=put(pivot,new T.Group());bend.rotation.z=rest;
    wipers.push({bend,rest});
  }
  const dropletMat=new T.MeshBasicMaterial({color:0xa8bec4,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide});
  const drops=new T.InstancedMesh(new T.CircleGeometry(1,6),dropletMat,88);
  cabin.add(drops);drops.renderOrder=3;drops.visible=false;
  const d=new T.Object3D();
  for(let i=0;i<88;i++){
    const s=i<44?-1:1, fy=((i*317)%907)/907, fz=((i*139)%811)/811;
    d.position.set(s*(.813-.107*fy),1.019+.514*fy,-.83+.58*fy+(1.33-.58*fy)*fz);
    d.rotation.set(0,Math.PI*.5,0);
    const r=.0013+((i*73)%23)*.0001;d.scale.set(r,r*1.42,r);d.updateMatrix();drops.setMatrixAt(i,d.matrix);
  }
  drops.instanceMatrix.needsUpdate=true;
  const joint=v(0,0,0), elbow=v(0,0,0), wrist=v(0,0,0), gripLocal=v(0,0,0), cuffBase=v(0,0,0);
  let dialTime=0,blenderInstalled=false;
  function installBlender(model){
    if(blenderInstalled)return true;
    const names=['CABIN_STATIC','WHEEL','HAND_LEFT','HAND_RIGHT','ARM_UPPER','ARM_LOWER','ARM_CUFF','SHIFTER',
      'WIPER_LEFT','WIPER_RIGHT','DRIVER_HEAD','MIRROR_CENTER','MIRROR_LEFT','MIRROR_RIGHT','GAUGE_SURFACE'];
    const asset=Object.fromEntries(names.map(name=>[name,model.getObjectByName(name)]));
    if(names.some(name=>!asset[name]))throw new Error('Missing Blender vehicle part: '+names.filter(name=>!asset[name]).join(', '));
    function liveSurface(source,target){
      let m;source.traverse(o=>{if(o.isMesh&&!m)m=o;});
      if(!m)throw new Error('Missing Blender-authored UV surface: '+source.name);
      const geometry=m.geometry.clone();
      geometry.computeBoundingBox();
      const bounds=geometry.boundingBox, p=geometry.getAttribute('position'), uv=geometry.getAttribute('uv');
      const width=bounds.max.x-bounds.min.x,height=bounds.max.y-bounds.min.y;
      // Prepare authored glass UVs for a runtime CanvasTexture or render target.
      if(uv&&width>0&&height>0){
        for(let i=0;i<uv.count;i++)uv.setXY(i,(p.getX(i)-bounds.min.x)/width,(p.getY(i)-bounds.min.y)/height);
        uv.needsUpdate=true;
      }
      target.geometry.dispose();target.geometry=geometry;
    }
    asset.CABIN_STATIC.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material;
      if(m?.name==='Subtle dark window glass'){
        o.renderOrder=2;m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;
      }
    });
    cabin.add(asset.CABIN_STATIC);spin.add(asset.WHEEL);shifter.add(asset.SHIFTER);
    wipers[0].bend.add(asset.WIPER_LEFT);wipers[1].bend.add(asset.WIPER_RIGHT);
    arms[0].grip.add(asset.HAND_LEFT);arms[1].grip.add(asset.HAND_RIGHT);
    for(const arm of arms){
      arm.upper.add(asset.ARM_UPPER.clone(true));arm.lower.add(asset.ARM_LOWER.clone(true));arm.cuff.add(asset.ARM_CUFF.clone(true));
    }
    driverHead.add(asset.DRIVER_HEAD);
    driverHead.traverse(o=>o.layers.set(2));
    for(const mirror of mirrors)liveSurface(asset['MIRROR_'+mirror.kind.toUpperCase()],mirror.mesh);
    liveSurface(asset.GAUGE_SURFACE,dashScreen);
    gauges.screen.side=T.DoubleSide;
    cabin.userData.authoredAsset='blender';
    blenderInstalled=true;
    return true;
  }
  function update(state={},env={},dt=.016){
    const steer=clamp(Number(state.steering)||0,-1,1);spin.rotation.z=-steer*1.28;
    wheel.updateWorldMatrix(true,true);
    for(const arm of arms){
      arm.grip.getWorldPosition(joint);
      gripLocal.copy(joint);cabin.worldToLocal(gripLocal);
      elbow.set(arm.shoulder.x+arm.s*.040,.775,-.053);
      wrist.copy(gripLocal).lerp(elbow,.065);
      cuffBase.copy(wrist).lerp(elbow,.09);
      connect(arm.upper,arm.shoulder,elbow);
      connect(arm.lower,elbow,wrist);
      connect(arm.cuff,cuffBase,wrist);
    }
    dialTime+=dt;
    if(dialTime>.072){gauges.draw(state.speedKmh||0,state.gear||1,state.pedal);dialTime=0;}
    const gear=state.gear||1;
    shifter.rotation.z=(gear%2?-.08:.10);
    shifter.rotation.x=(Math.floor((gear-1)/2)-1.4)*.045;
    const rain=clamp(env.rain||0,0,1),t=Number(env.time||state.time||0);
    const cycle=4.8-rain*3.1,phase=(t%cycle)/.94;
    const target=rain>.10&&phase<1?Math.sin(phase*Math.PI):0;
    sweep=T.MathUtils.lerp(sweep,target,Math.min(1,dt*22));
    for(const w of wipers)w.bend.rotation.z=w.rest+(Math.PI*.60)*sweep;
    const sideWet=Math.max(rain,Number(env.wet||0)*.36);
    drops.visible=sideWet>.06;dropletMat.opacity=.46*sideWet;
  }
  update({gear:1},{},.05);
  return {update,installBlender,mirrors,cabin,dashboardLegacy,driverHead,get wiperSweep(){return sweep;}};
}
