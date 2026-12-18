import * as T from './vendor/three.module.min.js';

const working=new T.Object3D();
const tint=new T.Color();
const cellSize=220;
const dawn=new T.Color(0xffffff), autumnTint=new T.Color(0xe0a44c), winterTint=new T.Color(0x9ca8a3);
function cells(rows){
 const map=new Map();
 for(const r of rows){
  const u=Math.floor(r[0]/cellSize),v=Math.floor(r[2]/cellSize),key=u+':'+v;
  if(!map.has(key))map.set(key,{x:(u+.5)*cellSize,z:(v+.5)*cellSize,rows:[]});
  map.get(key).rows.push(r);
 }
 return [...map.values()];
}
function authoredTemplates(assetScene,name,modify){
 const actor=assetScene?.getObjectByName(name);if(!actor)return null;
 assetScene.updateWorldMatrix(true,true);
 const size=new T.Box3().setFromObject(actor,true);
 if(size.isEmpty())return null;
 const extent=size.getSize(new T.Vector3()), center=size.getCenter(new T.Vector3());
 const origin=new T.Matrix4().makeTranslation(-center.x,-size.min.y,-center.z);
 if(/^PROP_/.test(name))origin.identity();
 const parts=[];
 actor.traverse(node=>{
  if(!node.isMesh||!node.geometry?.getAttribute('position')||Array.isArray(node.material))return;
  const geometry=node.geometry.clone().applyMatrix4(origin.clone().multiply(node.matrixWorld));
  let material=node.material.clone();
  if(modify)material=modify(material,node);
  parts.push({geometry,material});
 });
 return {name,parts,extent};
}
function foliageShader(m,key,uniforms){
 m.onBeforeCompile=shader=>{
  shader.uniforms.routeTime=uniforms.time;shader.uniforms.routeWind=uniforms.wind;
  shader.vertexShader='uniform float routeTime;uniform float routeWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   #ifdef USE_INSTANCING
   float wave=sin(instanceMatrix[3].x*.074+instanceMatrix[3].z*.051+routeTime*1.72);
   float lift=max(0.,position.y)*.105;
   transformed.x+=wave*(.052+routeWind*.23)*lift;
   transformed.z+=cos(routeTime*1.08+instanceMatrix[3].z*.081)*routeWind*lift*.15;
   #endif
  `);
 };
 m.customProgramCacheKey=()=>key;return m;
}
export function attachBlenderWorld(root,placement,city,props,asphalt){
 const group=new T.Group();group.name='Blender world assets';root.add(group);
 const chunks=[],palette=[],nightLights=[],categories=new Set();
 const uniforms={time:{value:0},wind:{value:0}};
 function draw(name,rows,scene,limit,mode='fit',isRoad=false,near=0){
  if(!rows?.length)return false;
  const template=authoredTemplates(scene,name,(m,node)=>{
   if(isRoad)return asphalt;
   if(/Foliage/i.test(m.name+' '+node.name)){
    const evergreen=/evergreen|pine/i.test(m.name+' '+name);
    palette.push({m,base:m.color.clone(),evergreen});
    foliageShader(m,'north-authored-wind-'+(evergreen?'pine':'broadleaf'),uniforms);
   }
   if(/lens|lit window|window.?lit|window.?warm|glass.?warm|shop.?glass/i.test(m.name+' '+node.name)&&m.emissive){
    nightLights.push({m,original:m.emissive.clone(),isLamp:/lens|lamp/i.test(m.name+' '+node.name)});
   }
   return m;
  });
  if(!template)return false;
  for(const c of cells(rows)){
   const tile=new T.Group();tile.name=name+' tile';
   for(const {geometry,material} of template.parts){
    const instance=new T.InstancedMesh(geometry,material,c.rows.length);
    for(let i=0;i<c.rows.length;i++){
     const [x,y,z,sx,sy,sz,a,cl]=c.rows[i];
     const s=mode==='native'?[sx||1,sy||1,sz||1]:[sx/Math.max(.002,template.extent.x),sy/Math.max(.003,template.extent.y),sz/Math.max(.002,template.extent.z)];
     working.position.set(x,y,z);working.rotation.set(0,a||0,0);working.scale.set(...s);working.updateMatrix();instance.setMatrixAt(i,working.matrix);
     if(cl&&mode==='fit'&&!isRoad){tint.copy(dawn).lerp(cl,.13);instance.setColorAt(i,tint);}
    }
    instance.castShadow=!isRoad&&near===0;instance.receiveShadow=true;
    instance.computeBoundingSphere();tile.add(instance);
   }
   chunks.push({tile,x:c.x,z:c.z,limit,near});group.add(tile);
  }
  categories.add(name);return true;
 }
 function drawCity(){
  const needs=['Cottage','BrickBlock','RowHouse','Commercial','Warehouse'];
  if(!needs.every(n=>city?.getObjectByName(n)))return false;
  for(const n of needs)draw(n,placement[n],city,625);
  return true;
 }
 function drawProps(){
  const needs=['PROP_OAK','PROP_BIRCH','PROP_PINE','PROP_LAMP','PROP_SIGN','PROP_GUARDRAIL','PROP_SHELTER'];
  if(!needs.every(n=>props?.getObjectByName(n)))return false;
  for(const n of needs){
   const tree=['PROP_OAK','PROP_BIRCH','PROP_PINE'].includes(n);
   const lod=tree&&props.getObjectByName(n+'_LOD');
   if(lod){draw(n,placement[n],props,320,'fit');draw(n+'_LOD',placement[n],props,740,'fit',false,320);}
   else draw(n,placement[n],props,n==='PROP_LAMP'?760:625,tree?'fit':'native');
  }
  for(const n of ['PROP_ROCK','PROP_GRASS'])draw(n,placement[n],props,250);
  return true;
 }
 const built={city:drawCity(),props:drawProps(),roads:false};
 // Use the Blender asphalt mesh only if it is an isolated source surface, not a lane strip containing painted mesh details.
 const roadName=city?.getObjectByName('RoadAsphalt')?'RoadAsphalt':null;
 if(roadName)built.roads=draw(roadName,placement.ROAD,city,1150,'fit',true);
 function update(env){
  uniforms.time.value=env.time||0;uniforms.wind.value=env.wind||0;
  const x=env.x||0,z=env.z||0;
  for(const c of chunks){
   const d=(c.x-x)**2+(c.z-z)**2;
   c.tile.visible=d<(c.limit+154)**2&&(!c.near||d>=(c.near+154)**2);
  }
  for(const {m,base,evergreen} of palette){
   m.color.copy(base).multiply(tint.copy(dawn).lerp(autumnTint,(env.autumn||0)*(evergreen?.14:.88)).lerp(winterTint,(env.snow||0)*.62));
  }
  for(const {m,original,isLamp} of nightLights){
   m.emissive.copy(original);
   if(m.emissive.r+m.emissive.g+m.emissive.b<.015)m.emissive.set(0xffc183);
   m.emissiveIntensity=(env.night||0)*(isLamp?2.45:.61);
  }
 }
 return {built,update,categories};
}
