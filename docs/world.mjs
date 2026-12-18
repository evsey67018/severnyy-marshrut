import * as T from './vendor/three.module.min.js';
import {attachBlenderWorld} from './blender-world.mjs';

const XA=[-1320,-1040,-790,-550,-340,-160,0,145,320,530,800,1040,1320];
const ZA=[-1290,-1100,-820,-550,-340,-195,-85,75,220,425,690,950,1250];
const clamp=(v)=>Math.max(0,Math.min(1,v));
const random=(seed=41024)=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const boxGeo=new T.BoxGeometry(1,1,1);
const dummy=new T.Object3D();
const add=(list,x,y,z,sx,sy,sz,a=0,c)=>list.push([x,y,z,sx,sy,sz,a,c]);
function matrix(m,i,x,y,z,sx,sy,sz,ry=0){
  dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.rotation.set(0,ry,0);dummy.updateMatrix();
  m.setMatrixAt(i,dummy.matrix);
}
function batch(root,geo,mat,list,leaf=false){
  if(!list.length)return null;
  if(!leaf&&list.length>=570){
    // Put heavy assets in spatial cells so each mirror / main camera only submits nearby visible sectors.
    const groups=new Map();
    for(const entry of list){
      const k=Math.floor(entry[0]/300+.5)+':'+Math.floor(entry[2]/300+.5);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(entry);
    }
    if(groups.size>1){
      const group=new T.Group();root.add(group);
      for(const rows of groups.values())batch(group,geo,mat,rows,true);
      return group;
    }
  }
  const m=new T.InstancedMesh(geo,mat,list.length);
  for(let i=0;i<list.length;i++){
    const [x,y,z,sx,sy,sz,a,c]=list[i];matrix(m,i,x,y,z,sx,sy,sz,a);if(c)m.setColorAt(i,c);
  }
  m.computeBoundingSphere();root.add(m);return m;
}
function grainTexture(){
  const rng=random(12),sz=64,d=new Uint8Array(sz*sz*4);
  for(let y=0;y<sz;y++)for(let x=0;x<sz;x++){
    const i=4*(y*sz+x),g=rng(),k=clamp(.17+g*.64+.095*Math.sin((x+y*2)*Math.PI/8)+.065*Math.cos((x*2-y)*Math.PI/16));
    d[i]=d[i+1]=d[i+2]=Math.floor(k*255);d[i+3]=255;
  }
  const texture=new T.DataTexture(d,sz,sz);texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.needsUpdate=true;
  return texture;
}
function radialTexture(){
  const n=32,d=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x),v=Math.hypot((x+.5)/n*2-1,(y+.5)/n*2-1);
    d[i]=d[i+1]=d[i+2]=255;d[i+3]=255*Math.pow(clamp(1-v),2);
  }
  const t=new T.DataTexture(d,n,n);t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t;
}
function diffuseSurface(texture,kind){
  const u={worldGrain:{value:texture},uWet:{value:0},uSnow:{value:0},uAutumn:{value:0},uSpring:{value:0},uAuthored:{value:0}};
  const ground=kind==='ground';
  const m=new T.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:0});
  m.onBeforeCompile=(s)=>{
    Object.assign(s.uniforms,u);
    s.vertexShader='varying vec3 vSurfaceWorld;\n'+s.vertexShader.replace('#include <project_vertex>',`
      vec4 weatherPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        weatherPos=instanceMatrix*weatherPos;
      #endif
      vSurfaceWorld=(modelMatrix*weatherPos).xyz;
      #include <project_vertex>
    `);
    s.fragmentShader=`varying vec3 vSurfaceWorld;
      uniform sampler2D worldGrain;
      uniform float uWet,uSnow,uAutumn,uSpring,uAuthored;
    `+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 gPos=vSurfaceWorld.xz;
      float grain=texture2D(worldGrain,gPos*1.35).r;
      float patch=texture2D(worldGrain,gPos*.007).r;
      ${ground?`
      vec3 grass=mix(vec3(.107,.145,.066),vec3(.113,.087,.042),uAutumn*.80);
      grass=mix(grass,vec3(.082,.045,.022),uSpring*uWet*smoothstep(.30,.75,patch)*.95);
      float cover=smoothstep(.15,.80,uSnow+(patch-.45)*.38);
      vec3 groundSnow=mix(vec3(.55,.65,.71),vec3(.84,.90,.94),grain);
      diffuseColor.rgb=mix(grass*(.48+grain*.82+patch*.47),groundSnow,cover);
      `:`
      vec3 dryRoad=vec3(.043,.047,.049)*(.70+grain*.48+patch*.23);
      vec3 damp=vec3(.022,.028,.034)*(.65+grain*.5+patch*.45);
      float dampness=uWet*(.6+.4*smoothstep(.27,.75,patch));
      float slush=smoothstep(.61,.96,uSnow+(patch-.45)*.18)*.14;
      vec3 authored=diffuseColor.rgb;
      vec3 roadBase=mix(dryRoad,authored*(.72+grain*.39),uAuthored);
      vec3 roadWet=mix(damp,authored*vec3(.62,.67,.71),uAuthored);
      diffuseColor.rgb=mix(mix(roadBase,roadWet,dampness),vec3(.18,.22,.24),slush);
      `}
    `);
  };
  m.customProgramCacheKey=()=> 'north-surface-'+kind;
  return {m,u};
}
function pitchedGeometry(){
  const v=[[-.5,0,-.5],[.5,0,-.5],[.5,0,.5],[-.5,0,.5],[0,1,-.5],[0,1,.5]];
  const faces=[[0,4,1],[3,2,5],[0,3,5],[0,5,4],[1,4,5],[1,5,2],[0,1,2],[0,2,3]];
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(faces.flatMap(f=>f.flatMap(i=>v[i])),3));g.computeVertexNormals();return g;
}
function createSpatial(binSize=55){
  const bins=new Map(),key=(x,z)=>x+':'+z;
  function addBox(b){
    for(let i=Math.floor(b.l/binSize);i<=Math.floor(b.r/binSize);i++)for(let j=Math.floor(b.t/binSize);j<=Math.floor(b.b/binSize);j++){
      const k=key(i,j);if(!bins.has(k))bins.set(k,[]);bins.get(k).push(b);
    }
  }
  function visit(x,z,r,fn){
    const l=Math.floor((x-r)/binSize),right=Math.floor((x+r)/binSize),t=Math.floor((z-r)/binSize),b=Math.floor((z+r)/binSize);
    for(let i=l;i<=right;i++)for(let j=t;j<=b;j++)for(const a of bins.get(key(i,j))||[])if(fn(a))return true;
    return false;
  }
  return {addBox,visit};
}

export function createWorld(scene,{legacyVisuals=true}={}){
  const root=new T.Group();root.name='Nord Route / world';scene.add(root);
  const oldCity=new T.Group(),oldProps=new T.Group(),oldRoad=new T.Group();root.add(oldCity,oldProps,oldRoad);
  const modelPlacements={};
  function model(name,x,y,z,sx=1,sy=1,sz=1,a=0,color){(modelPlacements[name]??=[]).push([x,y,z,sx,sy,sz,a,color]);}
  let blenderWorld=null;
  const rng=random(),sample=(arr)=>arr[Math.min(arr.length-1,Math.floor(rng()*arr.length))];
  const roads=createSpatial(90),obstacles=createSpatial(22);
  function obstacle(x,z,sx,sz){obstacles.addBox({l:x-sx*.5,r:x+sx*.5,t:z-sz*.5,b:z+sz*.5});}
  const isRoad=(x,z)=>roads.visit(x,z,0,b=>x>=b.l&&x<=b.r&&z>=b.t&&z<=b.b);
  const collide=(x,z,r=.7)=>Math.abs(x)>1428||Math.abs(z)>1398||obstacles.visit(x,z,r,b=>{
    const a=Math.max(b.l,Math.min(x,b.r)),c=Math.max(b.t,Math.min(z,b.b));return (a-x)**2+(c-z)**2<r*r;
  });

  const baseCols=grainTexture(),ground=diffuseSurface(baseCols,'ground'),asphalt=diffuseSurface(baseCols,'road');
  const terrain=new T.Mesh(new T.PlaneGeometry(6400,6400),ground.m);terrain.rotation.x=-Math.PI*.5;terrain.position.y=-.018;terrain.receiveShadow=true;root.add(terrain);
  const roadMeshes=[],side=[],sideEdge=[],lines=[],cross=[],poles=[],heads=[],pools=[],wetPools=[],signs=[],signEdges=[];
  const district=(x,z)=>Math.abs(x)<560&&z>-620&&z<640;
  const up=(ix,iz)=>ix===6||ix===2||ix===10||ix===0||ix===12||
      (ix>=3&&ix<=10&&iz>=2&&iz<=10&&((ix*11+iz*7)%13>1))||((ix+iz*2)%7===0);
  const sideway=(ix,iz)=>iz===6||iz===2||iz===10||iz===0||iz===12||
      (ix>=2&&ix<=10&&iz>=3&&iz<=10&&((ix*7+iz*11)%13>1))||((ix*2+iz)%7===0);
  function road(x,z,length,w,vertical,city,major){
    const hx=vertical?w/2:length/2,hz=vertical?length/2:w/2,hd=vertical?x:z;
    roads.addBox({l:x-hx,r:x+hx,t:z-hz,b:z+hz});
    const roadY=vertical?.012:.016;
    add(roadMeshes,x,roadY,z,hx*2,.011,hz*2);
    model('ROAD',x,roadY-.0055,z,hx*2,.011,hz*2);
    if(city){
      add(side,x,.005,z,2*hx+(vertical?3.5:0),.011,2*hz+(vertical?0:3.5));
      for(const s of [-1,1]){
        const d=w/2+1.67;
        add(sideEdge,x+(vertical?s*d:0),.014,z+(vertical?0:s*d),vertical?.16:length,.027,vertical?length:.16);
      }
    }
    const cut=city?7.2:5.7;
    for(let v=-length/2+cut+.9;v<length/2-cut-.4;v+=10.2){
      add(lines,x+(vertical?0:v),.026,z+(vertical?v:0),vertical?.115:3.1,.003,vertical?3.1:.115);
    }
    for(const s of [-1,1]){
      const e=s*(w/2-.29);
      add(lines,x+(vertical?e:0),.026,z+(vertical?0:e),vertical?.10:length-cut*2,.003,vertical?length-cut*2:.10);
    }
    if(city&&major&&length>70){
      for(const v of [-1,1])for(let q=-3.3;q<=3.35;q+=.77){
        const off=v*(length/2-9.2);
        add(cross,x+(vertical?q:off),.028,z+(vertical?off:q),vertical?.42:2.1,.004,vertical?2.1:.42);
      }
    }
    if(city||major){
      const jump=city?34:67;
      for(let d=-length/2+13,i=0;d<length/2-12;d+=jump,i++){
        const s=((Math.round(hd)+i)&1)*2-1, off=s*(w/2+(city?1.18:.82));
        const lx=x+(vertical?off:d),lz=z+(vertical?d:off);
        const toward=s*-.97,ox=vertical?toward:0,oz=vertical?0:toward;
        model('PROP_LAMP',lx,0,lz,1,1,1,Math.atan2(-oz,ox));
        add(poles,lx,3.2,lz,.105,6.4,.105);
        add(poles,lx+ox*.5,6.39,lz+oz*.5,vertical?1.05:.074,.07,vertical?.074:1.05);
        add(heads,lx+ox,6.34,lz+oz,vertical?.40:.22,.11,vertical?.22:.40);
        add(pools,lx+ox*3.1,.023,lz+oz*3.1,9.3,1,9.3);
        add(wetPools,lx+ox*2.7,.025,lz+oz*2.7,vertical?1.65:10,1,vertical?10:1.65);
        obstacle(lx,lz,.37,.37);
      }
    }
  }
  for(let ix=0;ix<XA.length;ix++)for(let iz=0;iz<ZA.length;iz++){
    if(iz+1<ZA.length&&up(ix,iz)){
      const x=XA[ix],z=(ZA[iz]+ZA[iz+1])/2,len=ZA[iz+1]-ZA[iz]+.04;
      road(x,z,len,ix===6?10.3:8.6,true,district(x,z),ix===6||ix===2||ix===10);
    }
    if(ix+1<XA.length&&sideway(ix,iz)){
      const x=(XA[ix]+XA[ix+1])/2,z=ZA[iz],len=XA[ix+1]-XA[ix]+.04;
      road(x,z,len,iz===6?10.25:8.55,false,district(x,z),iz===6||iz===2||iz===10);
    }
    if(ix===6&&iz>=4&&iz<=9){
      const z=ZA[iz]+8,x=6.7;model('PROP_SIGN',x,0,z);add(poles,x,1.53,z,.066,3.06,.066);
      add(signEdges,x,2.50,z,.61,.62,.055,0,new T.Color(0x263645));add(signs,x,2.50,z+.031,.48,.48,.02,0,new T.Color(0x3977a1));
    }
  }
  const legacyAsphalt=legacyVisuals?batch(oldRoad,boxGeo,asphalt.m,roadMeshes):null;legacyAsphalt?.traverse(o=>{if(o.isMesh)o.receiveShadow=true;});
  const sidewalkMat=new T.MeshStandardMaterial({color:0x85817d,roughness:.97});
  batch(root,boxGeo,sidewalkMat,side);
  batch(root,boxGeo,new T.MeshStandardMaterial({color:0x9e9c92,roughness:.88}),sideEdge);
  const paint=new T.MeshStandardMaterial({color:0xd9dfd9,roughness:.8});
  const paintedPlane=new T.PlaneGeometry();paintedPlane.rotateX(-Math.PI/2);
  batch(root,paintedPlane,paint,lines);batch(root,paintedPlane,paint,cross);
  (legacyVisuals?batch(oldProps,boxGeo,new T.MeshStandardMaterial({color:0x424b51,metalness:.40,roughness:.65}),poles):null);
  const bulbs=new T.MeshStandardMaterial({color:0xd6c6a9,emissive:0xffb858,emissiveIntensity:0,roughness:.41});
  (legacyVisuals?batch(oldProps,boxGeo,bulbs,heads):null);
  const puddle=radialTexture();
  const lampPool=new T.MeshBasicMaterial({color:0xffbd73,map:puddle,transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const lampWet=lampPool.clone();lampWet.color.set(0xffd5a5);
  const glowMesh=batch(root,paintedPlane,lampPool,pools),wetMesh=batch(root,paintedPlane,lampWet,wetPools);
  (legacyVisuals?batch(oldProps,boxGeo,new T.MeshStandardMaterial({color:0xffffff,roughness:.65}),signs):null);
  (legacyVisuals?batch(oldProps,boxGeo,new T.MeshStandardMaterial({color:0xffffff,roughness:.65}),signEdges):null);
  
  const block=[],flat=[],pitched=[],frames=[],glass=[],lit=[],accents=[],chimneys=[],shopCanopy=[],doors=[],roofBits=[];
  const bCols=[
    [0x807569,0x897665,0x747c7a,0xaea49a,0x97706a,0x80798a,0x9e9277],
    [0xa99687,0x8c6558,0xa88770,0x9f907c,0x817772,0x697478,0xbaaa94],
    [0x677374,0x808a86,0x90867b,0x777e83,0x858477,0x986c5b],
  ], rCols=[0x3e4543,0x484145,0x464d51,0x734843,0x514b44,0x5c4337];
  const accentCols=[0x718181,0x516567,0x8b6254,0x726963,0x646e79,0x8d8377];
  const colorBuff=new Map();
  function col(n){if(!colorBuff.has(n))colorBuff.set(n,new T.Color(n));return colorBuff.get(n);}
  function building(x,z,w,d,h,style,face){
    const near=Math.abs(x)<585&&Math.abs(z)<740;
    const c=col(sample(bCols[(style+1)%bCols.length])),rc=col(sample(rCols)),ac=col(sample(accentCols));
    const top=style===0?1.6+rng()*1.65:style===3?1.2+rng()*2.2:.26+rng()*.70;
    add(block,x,h/2,z,w,h,d,0,c);
    obstacle(x,z,w,d);
    const which=style===0?'Cottage':style===2?'Warehouse':style===3?'RowHouse':(Math.abs(Math.round(x+z))%7<2?'Commercial':'BrickBlock');
    model(which,x,0,z,w+.18,h+top,d+.18,face===1?0:Math.PI,c);
    add(accents,x,Math.min(h*.25,1.05),z,w+.19,Math.min(h*.5,2.1),d+.19,0,ac);
    if(style===0||style===3){
      add(pitched,x,h,z,w+.55,top,d+.66,0,rc);
      if(rng()<.72)add(chimneys,x+(rng()-.5)*w*.52,h+top*.64,z+(rng()-.5)*d*.55,.76,top*1.10,.77,0,col(0x6f584d));
    }else{
      add(flat,x,h,z,w+.77,.45,d+.77,0,rc);
      if(style===1||style===2){
        add(roofBits,x+w*.17,h+.7,z-d*.20,Math.min(w*.23,4),.84,Math.min(d*.34,5),0,ac);
        if(near)add(accents,x,h*.45,z,w+.18,.135,d+.18,0,c);
      }
    }
    if(!near)return;
    const floors=Math.min(5,Math.round((h-.5)/2.75));
    const count=Math.max(2,Math.min(style===2?5:7,Math.floor(w/(style===2?4.7:2.45))));
    const sideCount=Math.max(2,Math.min(5,Math.floor(d/3.1)));
    function window(px,py,pz,szx,szy,_depth){
      add(frames,px,py,pz,szx+.13,szy+.15,1);
      const arr=rng()<.22?lit:glass;
      add(arr,px,py,pz+Math.sign(pz-z)*.018,szx,szy,1);
    }
    for(let f=0;f<floors;f++){
      const y=1.53+f*((h-1.6)/Math.max(1,floors));
      for(let u=0;u<count;u++){
        const wx=x+(u-(count-1)/2)*(w/count);
        if(!(f===0&&style===2)){
          window(wx,y,z+face*(d/2+.033),style===2?1.61:.97,style===2?.76:1.25,.04);
          if(f>0||rng()<.61)window(wx,y,z-face*(d/2+.033),style===2?1.39:.91,1.14,.04);
        }
      }
      if(f>0||style!==2)for(let u=0;u<sideCount;u++){
        const wz=z+(u-(sideCount-1)/2)*(d/sideCount);
        for(const s of (style===2?[1]:[-1,1])){
          const px=x+s*(w/2+.035);
          add(frames,px,y,wz,1.15,1.16,1,Math.PI/2);
          add(rng()<.20?lit:glass,px+s*.018,y,wz,1,1.01,1,Math.PI/2);
        }
      }
    }
    add(doors,x+w*.14,1.03,z+face*(d*.5+.054),style===2?Math.min(4.5,w*.43):1.24,2.07,.15,0,ac);
    if(style===1&&rng()<.55)add(shopCanopy,x-w*.21,2.64,z+face*(d*.5+.52),w*.45,.22,1.62,0,ac);
    if(style===2&&rng()<.72)add(accents,x,3.05,z+face*(d*.5+.03),w*.84,.17,.13,0,ac);
  }
  for(let ix=0;ix+1<XA.length;ix++)for(let iz=0;iz+1<ZA.length;iz++){
    const l=XA[ix],r=XA[ix+1],t=ZA[iz],b=ZA[iz+1],mx=(l+r)/2,mz=(t+b)/2;
    const core=Math.abs(mx)<420&&mz>-455&&mz<480;
    const fringe=district(mx,mz)||Math.abs(mx)<700&&Math.abs(mz)<780;
    if(!fringe&&rng()<.79)continue;
    if(core&&((ix*13+iz*17)%10===0))continue;
    const industrial=(mx>100&&mz>260)||(mx<-320&&mz<-150);
    for(const dir of [-1,1]){
      const active=dir<0?sideway(ix,iz):sideway(ix,iz+1);
      const n=core?(industrial?2+(rng()<.4?1:0):3+Math.floor(rng()*3)):fringe?1+Math.floor(rng()*3):1;
      for(let k=0;k<n;k++){
        if(!active&&rng()<.53)continue;
        if(!core&&rng()<.22)continue;
        const span=(r-l-24)/n,x=l+12+span*(k+.5)+(rng()-.5)*span*.20;
        const s=industrial?(rng()<.71?2:1):(core?sample([0,1,1,3,1,0,3]):sample([0,0,2,3]));
        const w=Math.min(span*.86,(s===2?15:7)+rng()*(s===2?17:10));
        const d=s===2?13+rng()*14:7.5+rng()*8;
        const h=s===2?5+rng()*5:s===1?8+rng()*8:s===3?5+rng()*4:4.7+rng()*3.8;
        const z=dir<0?t+10+d/2+rng()*10:b-10-d/2-rng()*10;
        if(!collide(x,z,1.4)&&!isRoad(x-w/2-1,z)&&!isRoad(x+w/2+1,z))building(x,z,w,d,h,s,dir);
      }
    }
  }
  const walls=new T.MeshStandardMaterial({color:0xffffff,roughness:.91});
  (legacyVisuals?batch(oldCity,boxGeo,walls,block):null);
  (legacyVisuals?batch(oldCity,boxGeo,new T.MeshStandardMaterial({color:0xffffff,roughness:.88}),flat):null);
  (legacyVisuals?batch(oldCity,pitchedGeometry(),new T.MeshStandardMaterial({color:0xffffff,roughness:.89,side:T.DoubleSide}),pitched):null);
  (legacyVisuals?batch(oldCity,boxGeo,walls,accents):null);(legacyVisuals?batch(oldCity,boxGeo,walls,chimneys):null);(legacyVisuals?batch(oldCity,boxGeo,walls,doors):null);(legacyVisuals?batch(oldCity,boxGeo,walls,roofBits):null);(legacyVisuals?batch(oldCity,boxGeo,walls,shopCanopy):null);
  const facadeQuad=new T.PlaneGeometry();
  (legacyVisuals?batch(oldCity,facadeQuad,new T.MeshStandardMaterial({color:0x8e8d85,roughness:.69,side:T.DoubleSide}),frames):null);
  const darkGlass=new T.MeshStandardMaterial({color:0x2d3e48,roughness:.28,metalness:.18,side:T.DoubleSide});
  (legacyVisuals?batch(oldCity,facadeQuad,darkGlass,glass):null);
  const litMat=new T.MeshStandardMaterial({color:0x4c4940,roughness:.37,emissive:0xffbf73,emissiveIntensity:0,side:T.DoubleSide});
  (legacyVisuals?batch(oldCity,facadeQuad,litMat,lit):null);

  const trunks=[],conifers=[],crowns=[],branches=[];
  const forestRng=random(35846);
  const garnish=[];
  function tree(x,z,small=false){
    if(isRoad(x,z)||isRoad(x+2.6,z)||isRoad(x-2.6,z)||isRoad(x,z-2.6)||isRoad(x,z+2.6)||collide(x,z,1.65))return;
    const k=forestRng(),h=(small?3.2:4.6)+forestRng()*(small?5.0:7.8),r=h*(.18+forestRng()*.09),g=forestRng(), p=forestRng()*Math.PI;
    const base=col(k<.2?0xa9a29a:k<.62?0x574839:0x73604c);
    add(trunks,x,h*.28,z,h*.032,h*.57,h*.032,p,base);
    model(k<.39?'PROP_PINE':k<.63?'PROP_BIRCH':'PROP_OAK',x,0,z,r*2.7,h,r*2.7,p);
    obstacle(x,z,h*.057+.38,h*.057+.38);
    const tint=new T.Color().setRGB(.60+g*.39,.69+g*.26,.60+g*.39);
    if(k<.39){
      add(conifers,x,h*.53,z,r*1.08,h*.64,r*1.08,p,tint);
      add(conifers,x,h*.72,z,r*.84,h*.58,r*.84,p,tint);
    }else{
      add(crowns,x,h*.72,z,r*1.12,h*.31,r*1.12,p,tint);
      // The separate silhouette lobes barely cost draw calls, but avoid the ball-on-a-stick look.
      add(crowns,x+Math.cos(p)*r*.58,h*.66,z+Math.sin(p)*r*.58,r*.74,h*.25,r*.78,p,tint);
      if(g>.28)add(crowns,x-Math.sin(p)*r*.52,h*.79,z-Math.cos(p)*r*.51,r*.71,h*.23,r*.76,p,tint);
      if(g>.71)add(branches,x,h*.35,z,h*.055,h*.38,h*.043,p,base);
    }
  }
  for(let i=0;i<1520;i++){
    const x=(forestRng()-.5)*2850,z=(forestRng()-.5)*2750;
    if(district(x,z)&&forestRng()<.53)continue;
    if(Math.sin(x*.017)+Math.cos(z*.014)<-.68&&forestRng()<.65)continue;
    tree(x,z,district(x,z));
  }
  for(const s of [-1,1])for(let i=0;i<31;i++){
    const z=100-i*19+(forestRng()-.5)*6,x=s*(9.6+forestRng()*5.6);
    tree(x,z,true);
  }
  const trunkM=new T.MeshStandardMaterial({color:0xffffff,roughness:1});
  const trunkGeo=new T.CylinderGeometry(.56,1,1,6);
  (legacyVisuals?batch(oldProps,trunkGeo,trunkM,trunks):null);(legacyVisuals?batch(oldProps,boxGeo,trunkM,branches):null);
  function floraMat(isPine){
    const color=new T.Color(isPine?0x294a3d:0x597044);
    const u={uWind:{value:0},uTime:{value:0}};
    const m=new T.MeshStandardMaterial({color,roughness:1,flatShading:false});
    m.onBeforeCompile=(s)=>{
      Object.assign(s.uniforms,u);
      s.vertexShader='uniform float uWind,uTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float phase=instanceMatrix[3].x*.095+instanceMatrix[3].z*.073;
        float gain=(.052+uWind*.108)*max(0.,position.y+.13);
        transformed.x+=sin(uTime*1.65+phase)*gain;
        transformed.z+=cos(uTime*1.1+phase*.75)*gain*.72;
      #endif
      `);
    };
    m.customProgramCacheKey=()=>'nord-tree-wind1';
    return {m,u};
  }
  const globe=floraMat(false),pine=floraMat(true);
  (legacyVisuals?batch(oldProps,new T.IcosahedronGeometry(1,1),globe.m,crowns):null);
  const cone=new T.ConeGeometry(1,1,8);cone.translate(0,.15,0);
  (legacyVisuals?batch(oldProps,cone,pine.m,conifers):null);
  for(let i=0;i<350;i++){
    const x=(rng()-.5)*1350,z=(rng()-.5)*1350;
    if(isRoad(x,z)||collide(x,z,.8))continue;
    const k=.08+rng()*.14;model('PROP_GRASS',x,0,z,k*3.4,k*2.4,k*3.1,Math.abs(x*z)%6.28);add(garnish,x,k*.5,z,k*2.7,k,k*1.3,rng()*Math.PI,col(sample([0x68735e,0x8e8e7c,0x626e64])));
  }
  (legacyVisuals?batch(oldProps,new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0xffffff,roughness:1}),garnish):null);
  
  const tileGravel=[];for(let i=0;i<105;i++){
    const side=(i%2===0?-1:1), z=(i-50)*9.4+(rng()-.5)*4, x=side*(8.4+rng()*3.3);
    if(isRoad(x,z)||collide(x,z,.65))continue;
    const a=.15+rng()*.46;model('PROP_ROCK',x,0,z,a,a,a,Math.abs(x*z)%6.28);add(tileGravel,x,a*.26,z,a,a*.61,a*(.77+rng()),rng()*6.28,col(sample([0x818075,0x625e55,0x888575])));
  }
  (legacyVisuals?batch(oldProps,new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0xffffff,roughness:1}),tileGravel):null);
  // Roadside details with physically meaningful placement. No traffic or animated pedestrians.
  const metal=[],glassPanels=[],timber=[],rails=[],stone=[];
  const silver=col(0x687579),charcoal=col(0x41494b),warm=col(0x746451);
  for(const z of [-310,255]){
    const x=z<0?8.8:-8.7, flip=x>0?1:-1;model('PROP_SHELTER',x,0,z,1,1,1,flip>0?0:Math.PI);
    add(metal,x,2.38,z,2.08,.14,4.84,0,charcoal);
    for(const d of [-2.08,2.08]){
      add(metal,x+flip*.9,1.14,z+d,.11,2.28,.13,0,charcoal);
      add(metal,x-flip*.75,1.14,z+d,.11,2.28,.13,0,charcoal);
      add(glassPanels,x,1.34,z+d,1.65,1.82,.032);
    }
    add(glassPanels,x+flip*.87,1.34,z,.044,1.82,4.16);
    add(timber,x+flip*.51,.51,z,.43,.12,3.72,0,warm);
    add(stone,x,.017,z,2.26,.034,5.25);
    for(const d of [-2.08,2.08])obstacle(x+flip*.9,z+d,.18,.18);
    add(metal,x-flip*1.25,1.41,z+3.65,.079,2.82,.079,0,silver);
    add(metal,x-flip*1.25,2.37,z+3.65,.43,.50,.07,0,col(0x437aa4));
  }
  for(const side of [-1,1])for(let n=0;n<21;n++){
    const x=side*6.37,z=450+n*4.25;model('PROP_GUARDRAIL',x,0,z,1,1,1,side>0?0:Math.PI);
    add(rails,x,.62,z,.14,.12,4.28,0,silver);add(rails,x,.83,z,.14,.12,4.28,0,silver);
    add(rails,x,.38,z,.12,.76,.10,0,charcoal);
    obstacle(x,z,.24,.31);
  }
  (legacyVisuals?batch(oldProps,boxGeo,walls,metal):null);(legacyVisuals?batch(oldProps,boxGeo,walls,timber):null);(legacyVisuals?batch(oldProps,boxGeo,walls,rails):null);
  (legacyVisuals?batch(oldProps,boxGeo,sidewalkMat,stone):null);
  (legacyVisuals?batch(oldProps,boxGeo,new T.MeshStandardMaterial({color:0x9caab2,transparent:true,opacity:.30,roughness:.27,depthWrite:false}),glassPanels):null);
  
  // Bounded trail ring. Snow reveals the ground, wet asphalt takes darker tracks,
  // and mud picks up onto the road for a few metres after coming off the verge.
  const capacity=720, trailMaterial=new T.MeshBasicMaterial({color:0xffffff,
    transparent:true,opacity:.47,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
  const trails=new T.InstancedMesh(paintedPlane,trailMaterial,capacity);trails.count=0;trails.frustumCulled=false;
  trails.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(trails);
  const trailInfo=new Array(capacity);
  let tail=0,frame=0,lastTrackX=NaN,lastTrackZ=NaN,mudLoad=0,current={time:0,snow:0,wet:0,spring:0};
  const trackColor=new T.Color(), asphaltTrackColor=new T.Color(0x272b2c);
  function recordTracks(x,z,yaw,amount=1){
    const road=isRoad(x,z),dt=Number.isFinite(lastTrackX)?Math.hypot(x-lastTrackX,z-lastTrackZ):1.4;
    if(dt<.74)return;
    const wet=clamp(current.wet||0),snow=clamp(current.snowCover??current.snow??0),spring=clamp(current.spring||0);
    lastTrackX=x;lastTrackZ=z;
    mudLoad=road?Math.max(0,mudLoad-dt*.063):clamp(mudLoad+wet*(spring*.37+.15)*dt);
    if(wet<.18&&snow<.21&&mudLoad<.08)return;
    const c=Math.cos(yaw),s=Math.sin(yaw), decay=road?Math.max(.15,mudLoad):1;
    if(snow>.3&&!road)trackColor.set(0x778389);
    else if(mudLoad>.12)trackColor.set(road?0x59402d:0x3e3022).lerp(asphaltTrackColor,road?(1-decay)*.48:0);
    else trackColor.set(road?0x14191c:0x4e4934);
    for(const wheel of [-.79,.79]){
      const px=x+c*wheel,pz=z-s*wheel,i=tail++%capacity;
      matrix(trails,i,px,.032,pz,.18+clamp(amount)*.042,1,Math.min(3.2,dt+.19),yaw);
      trails.setColorAt(i,trackColor);
      trailInfo[i]=(current.time||0)+(snow>.29?96:Math.max(26,wet*64));
    }
    trails.count=Math.min(capacity,tail);
    trails.instanceMatrix.needsUpdate=true;
    if(trails.instanceColor)trails.instanceColor.needsUpdate=true;
  }
  const scatter=new T.BufferGeometry(),leafN=95,leafData=new Float32Array(leafN*3),leafState=[];
  const leafRng=random(538);
  for(let i=0;i<leafN;i++)leafState.push([(leafRng()-.5)*68,3+leafRng()*9,(leafRng()-.5)*68,leafRng()*Math.PI*2,.52+leafRng()*.86]);
  const leafPos=new T.BufferAttribute(leafData,3);leafPos.setUsage(T.DynamicDrawUsage);
  scatter.setAttribute('position',leafPos);
  const leafM=new T.PointsMaterial({color:0xb76f29,size:.145,transparent:true,opacity:0,depthWrite:false,map:puddle,alphaTest:.06});
  const leaves=new T.Points(scatter,leafM);leaves.frustumCulled=false;root.add(leaves);
  const summerCol=new T.Color(0x597044),fallCol=new T.Color(0xa67234),winterCol=new T.Color(0x88938b),springCol=new T.Color(0x63805c);
  const firS=new T.Color(0x294a3d),firW=new T.Color(0x54726b),gCol=new T.Color();
  function update(env,dt=.016){
    current=env;dt=Math.min(.09,Math.max(0,dt||0));
    blenderWorld?.update(env);
    const time=env.time||0,night=clamp(env.night??(1-(env.daylight??1))),wet=clamp(env.wet??env.rain??0),snow=clamp(env.snowCover??env.snow??0),spring=clamp(env.spring||0),autumn=clamp(env.autumn||0);
    for(const surface of [ground,asphalt]){
      surface.u.uSnow.value=snow;surface.u.uWet.value=wet;surface.u.uAutumn.value=autumn;surface.u.uSpring.value=spring;
    }
    asphalt.m.roughness=.91-wet*.51;asphalt.m.metalness=.025+wet*.145;
    bulbs.emissiveIntensity=night*2.7;
    lampPool.opacity=night*(.66+wet*.60);
    lampWet.opacity=wet*night*.92;
    if(glowMesh)glowMesh.visible=night>.015;
    if(wetMesh)wetMesh.visible=night*wet>.016;
    litMat.emissiveIntensity=night*.86;
    litMat.color.set(0x384950).lerp(summerCol,night*.06);
    for(const f of [globe,pine]){
      f.u.uTime.value=time;f.u.uWind.value=clamp(env.wind||0);
    }
    gCol.copy(summerCol).lerp(springCol,spring*.8).lerp(fallCol,autumn).lerp(winterCol,snow*.70);
    globe.m.color.copy(gCol);pine.m.color.copy(firS).lerp(firW,snow*.68);
    leafM.opacity=autumn*.72;
    leaves.visible=autumn>.045;
    if(leaves.visible){
      const carX=env.x||0,carZ=env.z||0,wind=.75+(env.wind||0)*3.25;
      for(let i=0;i<leafN;i++){
        const s=leafState[i];
        s[0]+=dt*wind;s[2]+=dt*Math.sin(time*1.6+s[3])*wind;
        s[1]-=dt*s[4];
        if(s[1]<.14||s[0]>35||Math.abs(s[2])>35){
          s[0]=(leafRng()-.5)*68;s[1]=7+leafRng()*7;s[2]=(leafRng()-.5)*68;
        }
        leafData[i*3]=carX+s[0]+Math.sin(time*2+s[3])*.20;
        leafData[i*3+1]=s[1];leafData[i*3+2]=carZ+s[2];
      }
      leafPos.needsUpdate=true;
    }
    if((frame++&31)===0&&trails.count){
      let dirty=false;
      for(let i=0;i<trails.count;i++)if(trailInfo[i]&&time>trailInfo[i]){
        matrix(trails,i,0,-48,0,0,0,0);trailInfo[i]=0;dirty=true;
      }
      if(dirty)trails.instanceMatrix.needsUpdate=true;
    }
  }
  function installBlenderModels(city,props){
    if(blenderWorld)return blenderWorld.built;
    const roadAsset=city?.getObjectByName('RoadAsphalt');
    roadAsset?.traverse(o=>{if(o.isMesh&&o.material?.map&&!asphalt.m.map){asphalt.m.map=o.material.map;asphalt.u.uAuthored.value=1;asphalt.m.needsUpdate=true;}});
    blenderWorld=attachBlenderWorld(root,modelPlacements,city,props,asphalt.m);
    if(blenderWorld.built.city)oldCity.visible=false;
    if(blenderWorld.built.props)oldProps.visible=false;
    if(blenderWorld.built.roads)oldRoad.visible=false;
    return blenderWorld.built;
  }
  return {update,isRoad,collide,recordTracks,installBlenderModels,modelPlacements,canvasLayout:{roadMeshes,side,lines,cross,block,pitched,flat,poles,heads,trunks,crowns,conifers},roadLength:Math.round(roadMeshes.reduce((n,r)=>n+Math.max(r[3],r[5]),0))};
}
