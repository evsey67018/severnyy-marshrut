import * as T from './vendor/three.module.min.js';
import {createWorld} from './world.mjs';
import {createCabin} from './cabin.mjs';
import {spawn,shift,tick,climate,formatTime,PERIOD,clamp} from './sim.mjs';
const $=id=>document.getElementById(id);
const view=$('view'), paper=$('weather'), ctx=paper.getContext('2d',{alpha:true});
const params=new URLSearchParams(location.search);
const isTouch=params.get('touch')==='1'||matchMedia('(pointer:coarse)').matches||matchMedia('(hover:none)').matches;
const play=$('play');
let renderer, fallback;
document.body.classList.toggle('touch',isTouch);
try{
 if(params.get('lite')==='1')throw new Error('compatibility mode');
 renderer=new T.WebGLRenderer({canvas:view,antialias:!isTouch,powerPreference:'high-performance'});
 renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
 renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 renderer.toneMappingExposure=1.28;
}catch(e){console.info('Северный маршрут: включена совместимая графика.');}
const scene=new T.Scene(), camera=new T.PerspectiveCamera(70,1,.038,2500);
const sun=new T.DirectionalLight('#fff0d6',2.4), hemi=new T.HemisphereLight('#cee8ff','#525647',1.45);
scene.add(hemi,sun,sun.target);
if(renderer){
 sun.castShadow=true;sun.shadow.mapSize.set(isTouch?512:1024,isTouch?512:1024);
 Object.assign(sun.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:.4,far:138});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.018;sun.shadow.bias=-.0002;
}
const fogColor=new T.Color('#a9c1cb');scene.fog=new T.FogExp2(fogColor,.0013);
const palette={
 zenDay:new T.Color('#76aecf'),zenCloud:new T.Color('#667885'),zenNight:new T.Color('#101e36'),
 horDay:new T.Color('#c9dfdf'),horCloud:new T.Color('#899ba2'),horNight:new T.Color('#303d55'),
 sunDay:new T.Color('#fff5cc'),sunNight:new T.Color('#b6d8ff')
};
const skyMat=new T.ShaderMaterial({
 side:T.BackSide,depthWrite:false, fog:false,
 uniforms:{top:{value:palette.zenDay.clone()},bottom:{value:palette.horDay.clone()},lightDir:{value:new T.Vector3(0,1,0)},lightCol:{value:palette.sunDay.clone()},glow:{value:1},night:{value:0},cloud:{value:0},clock:{value:0}},
 vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 v;uniform vec3 top,bottom,lightDir,lightCol;uniform float glow,night,cloud,clock;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float n2(vec2 p){vec2 q=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(q),hash(q+vec2(1,0)),f.x),mix(hash(q+vec2(0,1)),hash(q+vec2(1,1)),f.x),f.y);}
 void main(){vec3 d=normalize(v);float h=max(d.y,0.);vec3 c=mix(bottom,top,pow(h,.47));float sd=max(dot(d,lightDir),0.);
 float l=(smoothstep(.9988,.9997,sd)*2.1+pow(sd,47.)*.16)*glow; c+=lightCol*l;
 vec2 p=d.xz/(max(d.y,.05)+.2)*6.+vec2(clock*.013,0.);float nr=n2(p)*.61+n2(p*2.7)*.28+n2(p*7.4)*.11;
 c=mix(c,mix(vec3(.83,.88,.90),vec3(.21,.26,.33),night),smoothstep(.63-cloud*.20,.79-cloud*.13,nr)*smoothstep(.025,.25,h)*(.33+cloud*.42));
 vec2 ss=vec2(atan(d.z,d.x)*124.,d.y*260.);
 float star=step(.994,hash(floor(ss)))*(1.-smoothstep(.06,.25,length(fract(ss)-.5)));
 c+=star*night*(1.-cloud*.9)*smoothstep(.1,.45,h)*.6;
 gl_FragColor=vec4(c,1.); #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`.replace('); #include',');\n #include')
});
const sky=new T.Mesh(new T.SphereGeometry(1600,25,15),skyMat);sky.renderOrder=-20;scene.add(sky);
const world=createWorld(scene,{legacyVisuals:false}), rig=new T.Group();scene.add(rig);
if(!renderer){
 const {createFallback}=await import('./fallback.mjs');
 fallback=createFallback(view,world);
 view.dataset.engine='canvas';
}else view.dataset.engine='webgl2';
const cabin=createCabin(rig);
if(renderer){
 const {GLTFLoader}=await import('./vendor/loaders/GLTFLoader.mjs');
 const loader=new GLTFLoader();
 async function loadModel(key){
   try{return (await loader.loadAsync(new URL('./assets/blender-'+key+'.glb',import.meta.url).href)).scene;}
   catch(e){console.warn('Asset unavailable:',key,e);return null;}
 }
 const [city,props,ground,carModel,dashboard]=await Promise.all(['city','props','ground','cabin','dashboard'].map(loadModel));
 if(props&&ground)props.add(...[...ground.children]);
 const kit=world.installBlenderModels(city,props);
 view.dataset.worldModels=kit.city&&kit.props?'blender':'partial';
 if(carModel&&typeof cabin.installBlender==='function')cabin.installBlender(carModel);
 if(dashboard){dashboard.name='Blender dashboard';cabin.cabin.add(dashboard);cabin.dashboardLegacy.visible=false;view.dataset.dashboard='blender';}
}else{
 await fallback.prepare?.();
}
if(renderer)for(const m of cabin.mirrors){
 m.target=new T.WebGLRenderTarget(isTouch?144:224,m.kind==='center'?(isTouch?54:74):(isTouch?85:121),{depthBuffer:true});
 m.target.texture.colorSpace=T.SRGBColorSpace;
 m.target.texture.repeat.x=-1;m.target.texture.offset.x=1;
 m.mesh.material=new T.MeshBasicMaterial({map:m.target.texture,color:0xdfebec,toneMapped:false,side:T.DoubleSide});
 m.camera=new T.PerspectiveCamera(m.kind==='center'?53:59,m.target.width/m.target.height,m.kind==='center'?.09:.18,255);
 if(m.kind==='center')m.camera.layers.enable(2);
}
const temp=new T.Vector3(), q=new T.Quaternion(), side=new T.Vector3();
const pointCar=new T.SpotLight('#fff3d3',140,95,.45,.5,1.6);
pointCar.position.set(0,.67,-1.7);pointCar.target.position.set(0,.24,-28);rig.add(pointCar,pointCar.target);
const lampFill=new T.PointLight('#d2dfd5',9,23,2);lampFill.position.set(0,.63,-2.35);rig.add(lampFill);
const input={keys:new Set(),gas:0,brake:0,turn:0,look:null,steerId:null};
let car=spawn(), driving=false, hasStarted=false, menuRunning=0, time=0, seasonSec=0, gameMinutes=495, weatherMode=0;
let env=climate(0,495,0), menuEnv=climate(0,570,0), lookY=0,lookX=0,lastTrackX=0,lastTrackZ=0,last=0,frame=0, effectiveEnv=env;
const eye=new T.Vector3(-.40,1.28,.05), fwd=new T.Vector3();
let width=0,height=0, weatherScale=1, modeTimer=0, drops=[], snowDots=[];
let audio, tone, filter, volume;
const state={speedKmh:0,gear:1,steering:0,pedal:0,time:0};
const weatherModes=['auto','clear','rain','snow'];
const weatherLabels=['Автопогода','Ясно','Дождь','Снег'];
function startAudio(){
 try{
  if(!audio){audio=new (window.AudioContext||window.webkitAudioContext)();tone=audio.createOscillator();tone.type='sawtooth';filter=audio.createBiquadFilter();filter.type='lowpass';filter.frequency.value=105;volume=audio.createGain();volume.gain.value=0;tone.connect(filter).connect(volume).connect(audio.destination);tone.start();}
  audio.resume().catch(()=>{});
 }catch{}
}
function start(){if(!hasStarted){hasStarted=true;car=spawn();}startAudio();driving=true;$('hud').hidden=false;$('menu').hidden=true;$('previewSeason').hidden=true;document.body.classList.add('driving');}
function stop(){if(!driving)return;driving=false;$('hud').hidden=true;$('menu').hidden=false;$('previewSeason').hidden=false;document.body.classList.remove('driving');play.lastElementChild.textContent='Продолжить';menuRunning=0;clearInput();}
function reset(){car=spawn();lookX=lookY=0;lastTrackX=lastTrackZ=0;}
function clearInput(){input.keys.clear();input.turn=input.gas=input.brake=0;input.look=null;input.steerId=null;$('steerDisc').style.transform='';$('steer').setAttribute('aria-valuenow','0');for(const id of ['gas','brake'])$(id).classList.remove('active');}
play.addEventListener('click',start);$('pause').addEventListener('click',stop);$('reset').addEventListener('click',reset);
$('timeShift').addEventListener('click',()=>{gameMinutes=env.night>.6?9*60:23*60;modeTimer=2;$('mode').textContent=gameMinutes<720?'Утро':'Ночь';});
$('weatherShift').addEventListener('click',()=>{weatherMode=(weatherMode+1)%weatherModes.length;modeTimer=3;$('mode').textContent=weatherLabels[weatherMode];});
const movementKeys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyE','KeyR'];
addEventListener('keydown',e=>{
 if(e.code==='Escape'){stop();return;}
 if(!driving||!movementKeys.includes(e.code))return;
 e.preventDefault();input.keys.add(e.code);
 if(!e.repeat&&e.code==='KeyE')shift(car,1);
 if(!e.repeat&&e.code==='KeyR')shift(car,-1);
});
addEventListener('keyup',e=>input.keys.delete(e.code));addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{last=0;clearInput();});
$('up').addEventListener('click',()=>shift(car,1));$('down').addEventListener('click',()=>shift(car,-1));
for(const [id,key] of [['gas','gas'],['brake','brake']]){
 const b=$(id);
 b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);input[key]=1;b.classList.add('active');e.preventDefault();});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,()=>{input[key]=0;b.classList.remove('active');});
}
const wheel=$('steer');
function steerAt(e){
 const r=wheel.getBoundingClientRect();
 input.turn=clamp((e.clientX-r.left-r.width/2)/(r.width*.37),-1,1);
 $('steerDisc').style.transform='rotate('+input.turn*82+'deg)';wheel.setAttribute('aria-valuenow',String(Math.round(input.turn*100)));
}
wheel.addEventListener('pointerdown',e=>{input.steerId=e.pointerId;wheel.setPointerCapture(e.pointerId);steerAt(e);e.preventDefault();});
wheel.addEventListener('pointermove',e=>{if(input.steerId===e.pointerId)steerAt(e);});
for(const type of ['pointerup','pointercancel','lostpointercapture'])wheel.addEventListener(type,e=>{if(input.steerId===e.pointerId){input.steerId=null;input.turn=0;$('steerDisc').style.transform='';wheel.setAttribute('aria-valuenow','0');}});
view.addEventListener('pointerdown',e=>{if(!driving||input.look)return;view.setPointerCapture(e.pointerId);input.look={id:e.pointerId,x:e.clientX,y:e.clientY};});
view.addEventListener('pointermove',e=>{const p=input.look;if(!p||e.pointerId!==p.id)return;lookX-=(e.clientX-p.x)*(isTouch?.0065:.0049);lookY=clamp(lookY-(e.clientY-p.y)*.005,-1.45,1.38);p.x=e.clientX;p.y=e.clientY;});
for(const type of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(type,e=>{if(input.look?.id===e.pointerId)input.look=null;});
view.addEventListener('dblclick',()=>{lookX=lookY=0;});
view.addEventListener('contextmenu',e=>e.preventDefault());
function resize(){
 width=innerWidth;height=innerHeight;const dpr=Math.min(devicePixelRatio,isTouch?1.26:1.55);
 if(renderer){renderer.setPixelRatio(dpr);renderer.setSize(width,height,false);}
 else fallback.resize(width,height,dpr);
 camera.aspect=width/height;
 camera.fov=width<height?84:70;camera.updateProjectionMatrix();
 weatherScale=Math.min(devicePixelRatio,1.35);paper.width=Math.round(width*weatherScale);paper.height=Math.round(height*weatherScale);
}
addEventListener('resize',resize);resize();
function lighting(e,px,pz){
 const u=skyMat.uniforms, storm=Math.max(e.rain,e.snowing*.7);
 const day=e.daylight, a=(e.minutes-360)*Math.PI*2/1440;
 temp.set(Math.cos(a)*-.64, Math.max(.055,Math.abs(Math.sin(a)))*.83,-.44).normalize();
 u.lightDir.value.copy(temp);u.night.value=e.night;
 u.top.value.copy(palette.zenNight).lerp(palette.zenDay,day).lerp(palette.zenCloud,storm*.82);
 u.bottom.value.copy(palette.horNight).lerp(palette.horDay,day).lerp(palette.horCloud,storm*.8);
 u.lightCol.value.copy(palette.sunNight).lerp(palette.sunDay,day);
 u.glow.value=(.42+.70*day)*(1-.9*storm);
 u.cloud.value=storm;u.clock.value=time;
 sun.position.copy(temp).multiplyScalar(44).add(side.set(px,0,pz));
 sun.target.position.set(px,0,pz);
 sun.intensity=day*(2.12-1.42*storm)+.10;
 sun.color.copy(u.lightCol.value);
 hemi.intensity=.33+day*(1.55-.47*storm);hemi.color.copy(u.bottom.value).lerp(palette.sunNight,.37);
 scene.fog.color.copy(u.bottom.value);scene.fog.density=.00138+.0024*storm+.0005*e.night;
 pointCar.intensity=(75+21*storm)*Math.pow(e.night,1.7)+15*storm;
 lampFill.intensity=(5+5*storm)*e.night;
}
function glass(e,dt){
 ctx.setTransform(weatherScale,0,0,weatherScale,0,0);ctx.clearRect(0,0,width,height);
 const w=width,h=height,front=Math.max(0,Math.cos(lookX))*(1-Math.min(1,Math.abs(lookY)*.9));
 if(!driving||Math.abs(lookY)>1.30)return;
 const n=1-Math.exp(-dt*e.rain*46);
 if(drops.length<115&&Math.random()<n)drops.push([Math.random(),.03+Math.random()*.66,1+Math.random()*2,0,3+Math.random()*8]);
 if(snowDots.length<120&&Math.random()<Math.min(.95,dt*e.snowing*52))snowDots.push([Math.random(),-.02,1+Math.random()*1.7,30+Math.random()*46]);
 for(let i=drops.length-1;i>=0;i--){
  const d=drops[i];d[3]+=dt;d[1]+=dt*(.007+d[2]*.0045+e.rain*.012);
  const wipe=(cabin.wiperSweep||0);
  if(d[3]>d[4]||d[1]>.82||(front>.50&&wipe>.09&&wipe<.97&&d[1]>.13&&d[1]<.69&&Math.abs(d[0]-(.16+wipe*.72))<.075)){drops.splice(i,1);continue;}
  const alpha=Math.min(1,d[3]*4,(d[4]-d[3]))*.63;
  const x=d[0]*w,y=d[1]*h;
  ctx.beginPath();ctx.ellipse(x,y,d[2]*.73,d[2]*1.18,.18,0,Math.PI*2);
  ctx.strokeStyle='rgba(15,35,49,'+alpha+')';ctx.lineWidth=1.2;ctx.stroke();
  ctx.beginPath();ctx.ellipse(x-.35,y-.63,d[2]*.48,d[2]*.54,.15,-2.8,-.4);
  ctx.strokeStyle='rgba(222,239,250,'+(alpha*.88)+')';ctx.lineWidth=.85;ctx.stroke();
 }
 if(e.rain>.06&&front>.12){ctx.beginPath();const count=Math.round(e.rain*38);for(let i=0;i<count;i++){const x=Math.random()*w,y=Math.random()*h*.69;ctx.moveTo(x,y);ctx.lineTo(x-3-e.wind*8,y+7+e.rain*13);}ctx.strokeStyle='rgba(212,230,242,'+(.03+e.rain*.10)+')';ctx.lineWidth=.8;ctx.stroke();}
 for(let i=snowDots.length-1;i>=0;i--){const d=snowDots[i];d[1]+=dt*d[3]/h;d[0]+=dt*(-.035*e.wind+.011*Math.sin(time+d[2]));if(d[1]>.77||d[0]<-.05){snowDots.splice(i,1);continue;}ctx.beginPath();ctx.arc(w*d[0],h*d[1],d[2],0,6.3);ctx.fillStyle='rgba(240,249,250,'+(.35+e.snowing*.35)+')';ctx.fill();}
}
let mirrorCursor=0;
function reflect(){
 for(const m of cabin.mirrors)m.mesh.visible=false;
 for(const m of [cabin.mirrors[mirrorCursor++%cabin.mirrors.length]]){
  m.mount.getWorldPosition(m.camera.position);
  rig.getWorldQuaternion(q);
  const k=m.kind;
  fwd.set(k==='left'?-.31:k==='right'?.30:0,k==='center'?-.045:-.065,1).applyQuaternion(q);
  m.camera.up.set(0,1,0);m.camera.lookAt(temp.copy(m.camera.position).add(fwd));
  renderer.setRenderTarget(m.target);renderer.render(scene,m.camera);
 }
 renderer.setRenderTarget(null);
 for(const m of cabin.mirrors)m.mesh.visible=true;
}
function frameLoop(ms){
 requestAnimationFrame(frameLoop);
 const elapsed=last?Math.min(.30,Math.max(0,(ms-last)/1000)):0;last=ms;
 const dt=Math.min(.09,elapsed);time+=elapsed;
 let X,Z,Y;
 if(driving){
  gameMinutes+=elapsed;seasonSec+=elapsed;
  env=climate(time,gameMinutes,seasonSec,weatherModes[weatherMode],env,dt);
  const k=input.keys, pedal=Math.max(input.gas,k.has('KeyW')||k.has('ArrowUp')?1:0),brake=Math.max(input.brake,k.has('KeyS')||k.has('ArrowDown')?1:0);
  const turn=clamp(input.turn+((k.has('KeyD')||k.has('ArrowRight'))?1:0)-((k.has('KeyA')||k.has('ArrowLeft'))?1:0),-1,1);
  const road=world.isRoad(car.x,car.z);
  const slices=Math.max(1,Math.ceil(dt*65));
  for(let i=0;i<slices;i++)tick(car,{pedal,brake,turn},dt/slices,{road,wet:env.wet,snow:env.snow},world.collide);
  if(Math.hypot(car.x-lastTrackX,car.z-lastTrackZ)>1.4){
   world.recordTracks?.(car.x,car.z,car.yaw,Math.max(env.wet*.65,env.snow,env.spring*.6));
   lastTrackX=car.x;lastTrackZ=car.z;
  }
  state.speedKmh=Math.abs(car.v)*3.6;state.gear=car.gear;state.steering=car.steering;state.pedal=pedal;state.time=time;
  X=car.x;Z=car.z;Y=car.yaw;effectiveEnv=env;
  rig.position.set(X,0,Z);rig.rotation.y=Y;rig.updateMatrixWorld(true);
  camera.position.copy(eye).applyMatrix4(rig.matrixWorld);
  const rough=road?.003:.013;
  camera.position.y+=(Math.sin(time*32)*rough+Math.sin(time*18)*rough*.5)*Math.min(1,Math.abs(car.v)/9)+(Math.random()-.5)*.035*car.hit;
  camera.rotation.set(lookY+car.hit*.025,Y+lookX,-car.steering*Math.min(.024,Math.abs(car.v)*.0011),'YXZ');
  $('speed').textContent=Math.round(state.speedKmh);$('gear').textContent=car.v<-.22?'R':state.gear;
  $('clock').textContent=formatTime(env.minutes);$('dayIcon').classList.toggle('night',env.night>.60);$('season').textContent=env.season;
  document.body.classList.toggle('crash',car.hit>.16);
  if(modeTimer>0){modeTimer-=dt;if(modeTimer<=0)$('mode').textContent='';}
  if(audio){const t=audio.currentTime;tone.frequency.setTargetAtTime(33+state.speedKmh/(1+state.gear*.52)*1.24+15*pedal,t,.14);filter.frequency.setTargetAtTime(90+state.speedKmh*2.2+40*pedal,t,.18);volume.gain.setTargetAtTime(.017+pedal*.018+Math.min(.025,state.speedKmh*.00016),t,.20);}
 }else{
  menuRunning+=elapsed;
  const p=menuRunning/10,seasonSlot=(Math.floor(p)%4+4)%4,phase=p%1;
  const ramp=Math.max(0,(phase-.76)/.24);
  const visualTime=(seasonSlot+.05+ramp*.95)*PERIOD;
  menuEnv=climate(time,650+95*Math.sin(menuRunning*.16),visualTime,'clear',{rain:0,wet:.12,snow:0},dt);
  effectiveEnv=menuEnv;$('menuSeason').textContent=menuEnv.season;
  X=8+Math.sin(menuRunning*.079)*5;Z=12-menuRunning%19*.32;Y=0;
  rig.position.set(car.x,0,car.z);rig.rotation.y=car.yaw;
  camera.position.set(X,3.8,Z);camera.lookAt(-5.6,2.1,Z-83);
  if(audio)volume.gain.setTargetAtTime(0,audio.currentTime,.12);
 }
 rig.visible=driving;effectiveEnv.x=X;effectiveEnv.z=Z;
 cabin.update(state,effectiveEnv,dt);
 lighting(effectiveEnv,X,Z);world.update(effectiveEnv,dt);
 sky.position.set(X,0,Z);
 if(renderer){
  if(driving&&frame%(isTouch?2:1)===0)reflect();
  if(frame%(isTouch?6:3)===0)renderer.shadowMap.needsUpdate=true;
  renderer.render(scene,camera);
 }else fallback.render({x:X,z:Z,yaw:driving?Y+lookX:Y,pitch:driving?lookY:0,lookYaw:lookX,driving,env:effectiveEnv,state:{...state,carYaw:Y,wiperSweep:cabin.wiperSweep||0}});
 glass(effectiveEnv,dt);
 if(++frame===1){play.lastElementChild.textContent='Играть';play.disabled=false;view.dataset.ready='true';}
}
view.addEventListener('webglcontextlost',e=>{e.preventDefault();stop();$('error').textContent='Браузер остановил 3D. Перезагрузи страницу для восстановления.';});
requestAnimationFrame(frameLoop);
