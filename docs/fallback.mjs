/** Canvas perspective mode for browsers without WebGL2. Shares geometry and physics with the 3D mode. */
export function createFallback(canvas,world){
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('Canvas 2D недоступен');
  let w=1,h=1,dpr=1;
  let sx=0,sz=0,sy=1.28,S=0,C=1,sp=0,cp=1,focal=400,cx=0,cy=0,range=280;
  const W=world.canvasLayout||{};
  const clamp=(a,b=0,c=1)=>Math.max(b,Math.min(c,a));
  const color=(x)=>x?.getHex?.()??0x938270;
  const hex=(k)=>[(k>>16)&255,(k>>8)&255,k&255];
  const mix=(a,b,t)=>'rgb('+hex(a).map((v,i)=>Math.round(v+(hex(b)[i]-v)*clamp(t))).join(',')+')';
  const rgb=(k,s=1)=>'rgb('+hex(k).map(x=>Math.min(255,Math.round(x*s))).join(',')+')';
  const near=.18;
  function classify(o){
    const dx=o[0]-sx,dz=o[2]-sz,d=Math.hypot(dx,dz),depth=-dx*S-dz*C, side=dx*C-dz*S;
    if(d-o[7]>range||depth+o[7]<near||Math.abs(side)>Math.max(depth,0)*1.9+o[7]+4)return null;
    return {d,depth,side};
  }
  function frame(A,x,y,z,yaw,pitch,vw,vh,narrow=false){
    sx=x;sy=y;sz=z;S=Math.sin(yaw);C=Math.cos(yaw);sp=Math.sin(pitch);cp=Math.cos(pitch);cx=A+vw/2;cy=vh/2;
    focal=(vh*.5)/Math.tan((narrow?.62:(vw<vh?.74:.67)));
  }
  function projected(x,y,z){
    const dx=x-sx,dz=z-sz,dy=y-sy,depth=-dx*S-dz*C;
    return [dx*C-dz*S,dy*cp-depth*sp,depth*cp+dy*sp];
  }
  function screen(p){return [cx+p[0]*focal/p[2],cy-p[1]*focal/p[2],p[2]];}
  function shape(pts,fill,stroke){
    const a=pts.map(p=>projected(...p)),clip=[];
    for(let i=0;i<a.length;i++){
      const p=a[i],q=a[(i+1)%a.length],vin=p[2]>=near,vout=q[2]>=near;
      if(vin)clip.push(p);
      if(vin!==vout){
        const t=(near-p[2])/(q[2]-p[2]);clip.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,near]);
      }
    }
    if(clip.length<3)return;
    const b=clip.map(screen);
    ctx.beginPath();ctx.moveTo(b[0][0],b[0][1]);for(let i=1;i<b.length;i++)ctx.lineTo(b[i][0],b[i][1]);ctx.closePath();
    if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function patch(o,col,y=o[1]){
    const [x,,z,a,,b]=o;shape([[x-a/2,y,z-b/2],[x+a/2,y,z-b/2],[x+a/2,y,z+b/2],[x-a/2,y,z+b/2]],col);
  }
  const prep=(l=[])=>l.map(o=>[...o.slice(0,7),Math.hypot(o[3],o[5])*.52,o[7]]);
  const road=prep(W.roadMeshes), sidewalks=prep(W.side), lines=prep(W.lines), cross=prep(W.cross);
  const blocks=prep(W.block), pitched=prep(W.pitched), flats=prep(W.flat);
  const trees=prep(W.trunks),toppers=prep(W.crowns), pines=prep(W.conifers), lamps=prep(W.poles).filter(o=>o[4]>4);
  function ell(x,y,rx,ry,col,ang=0){
    if(rx<=0||ry<=0||!Number.isFinite(x+y+rx+ry))return;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,ang,0,Math.PI*2);ctx.fillStyle=col;ctx.fill();
  }
  function gizmo(x,y,rx,ry,col,stroke,width=1){
    ctx.beginPath();ctx.ellipse(x,y,Math.max(1,rx),Math.max(1,ry),0,0,Math.PI*2);
    if(col){ctx.fillStyle=col;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function path(points,col,stroke,width=1){
    ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);
    if(col){ctx.closePath();ctx.fillStyle=col;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke();}
  }
  function coords(o,hh){
    const [x,y,z,wx,H,d]=o,l=x-wx*.5,r=x+wx*.5,a=z-d*.5,b=z+d*.5;
    return hh?[[l,y+H/2,a],[r,y+H/2,a],[r,y+H/2,b],[l,y+H/2,b]]:[[l,y-H/2,a],[r,y-H/2,a],[r,y-H/2,b],[l,y-H/2,b]];
  }
  function facade(o,day,night){
    const [x,yy,z,a,k,b]=o,base=coords(o,false),top=coords(o,true),ch=color(o[8]);
    const walls=[];
    for(let i=0;i<4;i++){
      const j=(i+1)%4,v=base[i],u=base[j],px=(v[0]+u[0])*.5,pz=(v[2]+u[2])*.5;
      // Outward directions are clockwise when seen from above.
      if((i===0&&sz>=pz)||(i===2&&sz<=pz)||(i===1&&sx<=px)||(i===3&&sx>=px))continue;
      walls.push({i,j,d:Math.hypot(px-sx,pz-sz)});
    }
    walls.sort((a,b)=>b.d-a.d);
    for(const {i,j,d} of walls){
      const factor=(i===0?.81:i===1?.93:i===2?1.09:1)*(.33+day*.68);
      shape([base[i],base[j],top[j],top[i]],rgb(ch,factor));
      if(d>145)continue;
      const len=i%2===0?a:b, count=Math.min(6,Math.max(2,Math.floor(len/2.65))),floors=Math.min(5,Math.max(1,Math.floor(k/2.64)));
      const v=base[i],u=base[j],bx=u[0]-v[0],bz=u[2]-v[2],offX=i===1?.018:i===3?-.018:0,offZ=i===0?-.018:i===2?.018:0;
      for(let f=0;f<floors;f++)for(let n=0;n<count;n++){
        const c=(n+.5)/count, r=Math.min(.46/count,.68/len), ly=(f+.34)*k/floors,hy=ly+Math.min(1.35,k/floors*.53);
        const point=(t,y)=>[v[0]+bx*t+offX,y,v[2]+bz*t+offZ];
        const gl=(n*43+f*7+Math.round(x*13+z*3))%5===0;
        shape([point(c-r,ly),point(c+r,ly),point(c+r,hy),point(c-r,hy)],gl?mix(0x415766,0xd78f4e,night*.93):mix(0x4d6370,0x293848,night*.8));
      }
    }
    if(sy>yy+k/2||walls.length)shape(top,rgb(0x504d47,.45+day*.65));
  }
  function roof(o,day){
    const [x,y,z,a,k,b]=o,l=x-a*.5,r=x+a*.5,p=z-b*.5,q=z+b*.5,ch=color(o[8]);
    const n=[x,y+k,p],s=[x,y+k,q],lu=[l,y,p],ld=[l,y,q],ru=[r,y,p],rd=[r,y,q];
    if(sz<p)shape([lu,n,ru],rgb(ch,.41+day*.55));if(sz>q)shape([rd,s,ld],rgb(ch,.48+day*.62));
    if(sx<x)shape([ld,s,n,lu],rgb(ch,.48+day*.60));else shape([ru,n,s,rd],rgb(ch,.38+day*.58));
  }
  function trunk(o,day){
    const p=projected(o[0],.02,o[2]),q=projected(o[0],o[1]+o[4]*.50,o[2]);
    if(p[2]<near||q[2]<near)return;
    const a=screen(p),b=screen(q);
    path([a.slice(0,2),b.slice(0,2)],null,rgb(color(o[8]),.37+day*.68),clamp(o[3]*focal/a[2],.55,24));
  }
  function branch(o,day,env,isPine){
    const time=env.time||0, wind=env.wind||0,d=Math.hypot(o[0]-sx,o[2]-sz);
    const sway=Math.sin(time*1.6+o[0]*.1+o[2]*.08)*wind*o[3]*.28;
    const p=projected(o[0]+sway,o[1],o[2]);
    if(p[2]<near)return;const [x,y,k]=screen(p),factor=focal/k;
    const shade=(.30+day*.72)*(1-.12*clamp(d/180));
    const summer=isPine?0x36563c:0x5e7548,fall=isPine?0x465746:0xa27241,winter=isPine?0x93a3a2:0xb1b5b1;
    const base=hex(summer).map((v,i)=>Math.round((v+(hex(fall)[i]-v)*(env.autumn||0))*(1-(env.snowCover??env.snow??0)) +hex(winter)[i]*(env.snowCover??env.snow??0)));
    const leaf=(light)=>'rgb('+base.map(k=>Math.round(Math.min(255,k*shade*light))).join(',')+')';
    if(isPine){
      const dx=Math.min(350,o[3]*factor),dy=Math.min(480,o[4]*factor*.61);
      path([[x-dx,y+dy*.57],[x-dx*.53,y+dy*.35],[x-dx*.69,y+dy*.23],[x-dx*.34,y+dy*.04],[x-dx*.46,y-dy*.04],[x,y-dy*.62],[x+dx*.44,y-dy*.06],[x+dx*.35,y+dy*.06],[x+dx*.66,y+dy*.26],[x+dx*.57,y+dy*.39],[x+dx,y+dy*.57]],leaf(.91));
    }else{
      const dx=Math.min(350,o[3]*factor),dy=Math.min(350,o[4]*factor);
      ell(x,y,dx,dy,leaf(.88),-.08);ell(x-dx*.16,y-dy*.18,dx*.83,dy*.75,leaf(1.12),.18);
      if(d<80)ell(x+dx*.29,y+dy*.19,dx*.60,dy*.63,leaf(.97),-.38);
    }
  }
  function streetLamp(o,night,wet,glowOnly=false){
    const x=o[0],z=o[2],a=projected(x,0,z),b=projected(x,6.43,z);
    if(a[2]<near||b[2]<near)return;
    const p=screen(a),q=screen(b),d=clamp(7.7*focal/b[2],8,145);
    const toward=(world.isRoad(x+3,z)?1:world.isRoad(x-3,z)?-1:0);
    const tz=toward?0:(world.isRoad(x,z+3)?1:-1);
    const edge=projected(x+toward,6.38,z+tz);
    if(edge[2]<near)return;const r=screen(edge);
    const beam=clamp(d*.018,1,6);
    if(!glowOnly)path([p.slice(0,2),q.slice(0,2),r.slice(0,2)],null,mix(0x46545b,0x222d38,night),beam);
    if(night>.08){
      const [a,b]=r,g=ctx.createRadialGradient(a,b,0,a,b,Math.max(4,d*.30));
      g.addColorStop(0,'rgba(255,221,158,'+(night*.88)+')');g.addColorStop(.14,'rgba(247,174,88,'+(night*.38)+')');g.addColorStop(1,'rgba(230,149,55,0)');
      ell(a,b,d*.32,d*.32,g);
      const gg=ctx.createRadialGradient(p[0],p[1],0,p[0],p[1],d*.77);
      gg.addColorStop(0,'rgba(240,150,62,'+(night*(.23+wet*.25))+')');gg.addColorStop(1,'rgba(240,150,62,0)');
      ell(p[0],p[1],d*.77,d*.22+wet*d*.43,gg);
    }
    if(!glowOnly)ell(r[0],r[1],beam*1.34,beam*.46,mix(0x56636a,0xffdca3,night));
  }

  let kit=[],cabinSprites={},assetsReady=false;
  async function loadImage(url){
    return new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=url.href;});
  }
  async function prepare(){
    try{
      const path=new URL('./assets/sprites/manifest.json',import.meta.url);
      const response=await fetch(path);
      if(!response.ok)return;
      const manifest=await response.json();
      const names=Object.keys(manifest.sprites||{});
      const loaded=await Promise.all(names.map(async name=>{
        const src=manifest.sprites[name];
        const views=(await Promise.all(src.views.map(async v=>({...v,image:await loadImage(new URL(v.src,path))})))).filter(v=>v.image);
        return {name,height:src.height,views};
      }));
      for(const row of loaded){
        if(!row.views.length)continue;
        const native=!['Cottage','BrickBlock','RowHouse','Commercial','Warehouse','PROP_PINE','PROP_BIRCH','PROP_OAK'].includes(row.name);
        for(const o of (world.modelPlacements?.[row.name]||[])){
          const height=native?row.height*o[4]:o[4],r=native?Math.max(row.height*.40,2):Math.hypot(o[3],o[5])*.52;
          kit.push({row,p:[...o.slice(0,7),r],height});
        }
      }
      assetsReady=kit.length>500;
      if(assetsReady)canvas.dataset.worldModels='blender';
    }catch{}
    await Promise.all(['center','left','right','down'].map(async name=>{
      const img=await loadImage(new URL('./assets/sprites/cabin-'+(name==='center'?'front':name)+'.png',import.meta.url));if(img)cabinSprites[name]=img;
    }));
    if(cabinSprites.center)canvas.dataset.cabinModels='blender';
  }
  function drawAuthored(WorldEnv,mini){
    const show=[];
    for(const entry of kit){if(mini&&(!entry.row.name.startsWith('PROP_LAMP')&&entry.row.name.startsWith('PROP_')))continue;
      const set=classify(entry.p);if(set)show.push([entry,set.d]);}
    show.sort((a,b)=>b[1]-a[1]);
    const day=WorldEnv.daylight??1,storm=Math.max(WorldEnv.rain||0,(WorldEnv.snowing||0)*.6),night=1-day;
    for(const [entry,d] of show){
      const o=entry.p,a=projected(o[0],o[1],o[2]);if(a[2]<.48)continue;
      const top=projected(o[0],o[1]+entry.height,o[2]);if(top[2]<.48)continue;
      const base=screen(a),rise=Math.max(0,base[1]-screen(top)[1]);
      if(rise<1||rise>h*8)continue;
      const [x,y,z,,, ,r]=o;
      const deg=((Math.atan2(sx-x,sz-z)-r)*180/Math.PI+720)%360;
      let v=entry.row.views[0],error=361;
      for(const vv of entry.row.views){const gap=Math.abs(vv.az-deg);const diff=Math.min(gap,360-gap);if(diff<error){v=vv;error=diff;}}
      const zoom=rise/v.heightPx,iw=v.image.width*zoom,ih=v.image.height*zoom;
      const px=base[0]-v.pivot[0]*iw,py=base[1]-v.pivot[1]*ih;
      if(px>cx*2+2||px+iw<0||py>cy*2+2||py+ih<0)continue;
      const tree=/OAK|BIRCH|PINE/.test(entry.row.name),leaf=WorldEnv.autumn||0,snow=WorldEnv.snow||0;
      const brightness=5*Math.round(20*(.48+day*.60-storm*.14));
      const hue=tree&&!/PINE/.test(entry.row.name)?-10*Math.round(leaf*4.5):0;
      const sat=10*Math.round((100-snow*35-night*18)/10);
      let pic=v.image;
      if(!mini&&('filter' in ctx)&&(brightness!==100||hue||sat!==100)){
        const key=brightness+':'+hue+':'+sat;
        v.graded??=new Map();
        if(!v.graded.has(key)){
          const color=document.createElement('canvas');color.width=pic.width;color.height=pic.height;
          const brush=color.getContext('2d');brush.filter='brightness('+brightness+'%) hue-rotate('+hue+'deg) saturate('+sat+'%)';
          brush.drawImage(pic,0,0);
          if(v.graded.size>6)v.graded.delete(v.graded.keys().next().value);
          v.graded.set(key,color);
        }
        pic=v.graded.get(key);
      }
      if(tree&&!mini){const wind=WorldEnv.wind||0;ctx.drawImage(pic,px+Math.sin((WorldEnv.time||0)*1.6+x*.66+z*.55)*Math.min(3,rise*wind*.019),py,iw,ih);}
      else ctx.drawImage(pic,px,py,iw,ih);
    }
    if(!mini&&('filter' in ctx))ctx.filter='none';
  }
  function skyAndGround(Wi,Hi,e,mini=false){
    const rain=e.rain||0,snow=e.snowCover??e.snow??0,day=e.daylight??1,night=e.night??1-day;
    const hy=clamp(cy+(sp/cp)*focal,-Hi*4,Hi*5);
    const edge=clamp(hy,0,Hi), top=mix(0x10213a,0x6da7c6,day*(1-rain*.67)),horizon=mix(0x33455a,0xc3dce3,day*(1-rain*.44));
    if(edge>0){
      const gr=ctx.createLinearGradient(0,0,0,Math.max(1,edge));
      gr.addColorStop(0,top);gr.addColorStop(1,horizon);ctx.fillStyle=gr;ctx.fillRect(0,0,Wi,edge);
      if(!mini&&hy>10){
        const cloudTop=mix(0x31445a,0xe5edf0,day*(1-rain*.56));
        for(let i=0;i<5;i++){
          const frac=(i*.39+Math.cos(i*13.4)*.1+.012*(e.time||0)+S*.25)%1, px=Wi*(frac<0?frac+1:frac),py=edge*(.22+(i*3%7)*.047);
          const base=Math.min(Wi*.16,edge*.22);
          ctx.globalAlpha=.11+rain*.28;
          ell(px,py,base*(1+i*.12),base*.27,cloudTop);
          ell(px+base*.32,py-base*.13,base*.71,base*.25,cloudTop);
        }
        ctx.globalAlpha=1;
        const sunX=Wi*(.71-.24*S),sunY=clamp(edge*(.28+rain*.14),20,Math.max(21,edge-12)),sunRad=Math.max(9,Math.min(Wi,Hi)*.026);
        if(rain<.68){
          const glow=ctx.createRadialGradient(sunX,sunY,0,sunX,sunY,sunRad*5);
          glow.addColorStop(0,day>.4?'rgba(255,235,174,.85)':'rgba(187,218,247,.46)');glow.addColorStop(1,'rgba(200,218,240,0)');
          ell(sunX,sunY,sunRad*5,sunRad*5,glow);
          ell(sunX,sunY,sunRad*.8,sunRad*.8,day>.4?'#fff5cf':'#dcebf7');
        }
      }
    }
    if(edge<Hi){
      const autumn=e.autumn||0,spring=e.spring||0;
      const groundHex=snow>.42?0xc1cfcd:autumn>.42?0x82805e:spring>.52?0x68714f:0x677c50;
      const surface=ctx.createLinearGradient(0,edge,0,Math.max(edge+1,Hi));
      surface.addColorStop(0,mix(0x263645,groundHex,day*.80));
      surface.addColorStop(.68,mix(0x252f35,groundHex,day*.96));
      surface.addColorStop(1,mix(0x172b30,groundHex,day*.8));
      ctx.fillStyle=surface;ctx.fillRect(0,edge-.5,Wi,Hi-edge+.5);
    }
    const asphalt=mix(0x222831,Math.max(rain,e.wet||0)>.25?0x41494b:0x535550,day*.95);
    const pathColor=mix(0x383942,0x86867a,day);
    if(!mini)for(const o of sidewalks)if(classify(o))patch(o,pathColor,.006);
    for(const o of road){const k=classify(o);if(k)patch(o,asphalt,.014);}
    if(!mini){
      const paint=mix(0x888a88,0xe5e7db,day*.84);
      for(const o of lines)if(classify(o))patch(o,paint,.024);
      for(const o of cross)if(classify(o))patch(o,paint,.025);
    }
    const draw=[];
    function queue(list,type){for(const o of list){const k=classify(o);if(k)draw.push([o,type,k.d]);}}
    if(assetsReady)drawAuthored(e,mini);
    if(!assetsReady){queue(blocks,0);if(!mini){queue(trees,1);queue(toppers,2);queue(pines,3);queue(pitched,4);}}
    if(!mini&&night>.08)queue(lamps,5);
    draw.sort((x,y)=>y[2]-x[2]||(x[1]-y[1]));
    for(const [o,k,dist] of draw){
      if(k===0)facade(o,day,night);
      else if(k===1)trunk(o,day);
      else if(k===2||k===3)branch(o,day,e,k===3);
      else if(k===4)roof(o,day);
      else if(k===5)streetLamp(o,night,e.wet||0,assetsReady);
    }
    if(!mini&&night>.2&&hy<Hi*.91){
      const height=Hi*.62, y=clamp(hy+Hi*.37,Hi*.18,Hi*.85);
      const gg=ctx.createRadialGradient(Wi*.5,y,0,Wi*.5,y,Math.max(5,height));
      gg.addColorStop(0,'rgba(244,249,217,'+(night*.17)+')');gg.addColorStop(.39,'rgba(236,245,219,'+(night*.07)+')');gg.addColorStop(1,'rgba(215,237,221,0)');
      ell(Wi*.5,y,height,height*.34,gg);
    }
    return {hy,night};
  }
  function round(x,y,a,b,r){
    ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,a,b,r);
    else ctx.rect(x,y,a,b);
  }
  function mirror(px,py,vw,vh,x,z,yaw,env,center){
    if(vw<15||vh<9||py>h||px> w||px+vw<0)return;
    const rr=Math.min(vh*.25,8);
    round(px-4,py-4,vw+8,vh+8,rr);ctx.fillStyle='#10151a';ctx.fill();
    round(px-1,py-1,vw+2,vh+2,rr);ctx.lineWidth=1.5;ctx.strokeStyle='#7a878c';ctx.stroke();
    ctx.save();round(px,py,vw,vh,rr);ctx.clip();ctx.translate(px+vw,py);ctx.scale(-1,1);
    frame(0,x,1.30,z,yaw+Math.PI,-.035,vw,vh,true);range=67;skyAndGround(vw,vh,env,true);
    if(center){
      const d=Math.min(vh*.62,vw*.24);
      ell(vw*.43,vh*.91,d*.58,d*.45,'#21272a');
      ell(vw*.43,vh*.52,d*.26,d*.33,mix(0x8c8580,0xc1a586,(env.daylight??1)*.52));
      ell(vw*.43,vh*.39,d*.28,d*.21,'#2b2b29');
    }
    ctx.restore();
    round(px,py,vw,vh,rr);ctx.fillStyle='rgba(151,187,209,.13)';ctx.fill();
    path([[px+rr+1,py+1],[px+vw-rr-1,py+1]],null,'rgba(213,227,233,.33)',1);
  }

  function blenderCockpit({x,z,yaw,pitch,env,state,lookYaw=0}){
    const wrapped=Math.atan2(Math.sin(lookYaw),Math.cos(lookYaw));
    const name=pitch<-.30?'down':wrapped>.32?'left':wrapped<-.32?'right':'center';
    const img=cabinSprites[name]||cabinSprites.center;if(!img)return false;
    const aw=Math.max(w,h*img.width/img.height),ah=aw*img.height/img.width;
    const ox=(w-aw)/2,oy=(h-ah)/2;
    const night=env.night??1-(env.daylight??1);
    ctx.save();
    if('filter' in ctx)ctx.filter='brightness('+Math.round(98-night*44-env.rain*8)+'%)';
    ctx.drawImage(img,ox,oy,aw,ah);
    ctx.restore();
    const base=state.carYaw??yaw-lookYaw;
    if(name==='center'){
      const at=(a,b)=>[ox+a*aw,oy+b*ah];
      const p=at(.8188,.2923);
      mirror(p[0]-aw*.114,p[1]-ah*.047,aw*.228,ah*.094,x,z,base,env,true);
      const q=at(.0559,.7796);
      if(q[0]+aw*.104>0)mirror(q[0]-aw*.089,q[1]-ah*.056,aw*.159,ah*.100,x-.85,z,base+.24,env,false);
      const dial=at(.5013,.686);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='700 '+Math.max(9,Math.round(ah*.020))+'px system-ui';
      ctx.fillStyle=night>.5?'#b4d7cc':'#e0f0e2';ctx.fillText(String(Math.round(state.speedKmh||0)),dial[0],dial[1]);
    }
    const rain=env.rain||0,sweep=state.wiperSweep||0;
    if(name==='center'&&rain>.085&&sweep>.03){
      const a=-.06-sweep*1.40,start=[w*.66,h*.72],len=w*.48;
      const end=[start[0]-Math.cos(a)*len,start[1]+Math.sin(a)*Math.min(len,h*.56)];
      path([start,[end[0]+w*.032,end[1]+h*.048],end],null,'#22292c',Math.max(2.2,h*.0056));
      path([[end[0]-w*.079,end[1]+h*.012],[end[0]+w*.102,end[1]-.016*h]],null,'#151c22',Math.max(2,h*.0061));
    }
    return true;
  }
  function cockpit({x,z,yaw,pitch,env,state,lookYaw=0}){
    const night=env.night??1-(env.daylight??1), shift=clamp(lookYaw,-1.45,1.45), side=w*.20*shift, dashboard=clamp(h*(.72+pitch*.35),h*.12,h*1.12);
    const left=.15+(shift>.7?shift*.03:0),right=.87+(shift<-.7?shift*.04:0);
    const cabin=ctx.createLinearGradient(0,dashboard-h*.05,0,h);
    cabin.addColorStop(0,mix(0x303d43,0x171f26,night));cabin.addColorStop(.31,'#151c22');cabin.addColorStop(.55,'#252b2e');cabin.addColorStop(1,'#0c1015');
    ctx.beginPath();ctx.moveTo(-w*.03,dashboard+h*.032);ctx.bezierCurveTo(w*.22,dashboard-h*.087,w*.56,dashboard-h*.048,w*.72,dashboard);
    ctx.bezierCurveTo(w*.88,dashboard+h*.018,w*.98,dashboard+h*.045,w*1.05,dashboard+h*.07);
    ctx.lineTo(w*1.05,h);ctx.lineTo(-w*.03,h);ctx.closePath();ctx.fillStyle=cabin;ctx.fill();
    ctx.strokeStyle='#46525b';ctx.lineWidth=Math.max(1.3,h*.005);ctx.stroke();
    const roofH=clamp(h*(.081+pitch*.23),-h*.25,h*.63), chrome=mix(0x42494d,0x222c36,night);
    path([[0,0],[w,0],[w,Math.max(0,roofH)+h*.023],[w*.84,roofH*.63],[w*.59,roofH*.82],[w*.26,roofH*.54],[0,roofH+h*.043]],'#141b21');
    path([[0,Math.max(0,roofH-h*.01)],[w*.057,roofH*.42],[w*left+side,dashboard-h*.017],[w*.084+side,dashboard+h*.031],[0,dashboard*.84]],mix(0x384048,0x1d2730,night));
    path([[w,Math.max(0,roofH+h*.01)],[w*.954,roofH*.59],[w*right+side,dashboard+h*.008],[w*.94+side,dashboard+h*.076],[w,dashboard*.89]],mix(0x353d45,0x202830,night));
    path([[w*.057,roofH*.42],[w*left+side,dashboard-h*.017]],null,chrome,1.8);
    path([[w*.954,roofH*.59],[w*right+side,dashboard+h*.008]],null,chrome,1.8);
    const mw=clamp(w*.159,54,205), mh=clamp(h*.063,21,55), mx=w*.552-mw*.5+side*.54, my=roofH+h*.035;
    const base=state.carYaw??yaw-lookYaw;
    path([[mx+mw*.5,my-h*.04],[mx+mw*.5,my]],null,'#1f272c',Math.max(3,Math.min(11,h*.015)));
    mirror(mx,my,mw,mh,x,z,base,env,true);
    const sw=clamp(w*.091,43,142),sh=clamp(h*.057,20,57);
    mirror(w*.032+side*.43,dashboard-h*.126,sw,sh,x-.78,z,base+.24,env,false);
    mirror(w*.902+side*.45,dashboard-h*.097,sw,sh,x+.78,z,base-.24,env,false);
    const wx=w*.285+side*.77, wy=dashboard+h*.181, wheelR=Math.min(h*.213,w*.215), dialR=wheelR*.48;
    ctx.save();
    const footY=dashboard+h*.33;
    ell(wx-wheelR*.4,footY+wheelR*.80,wheelR*.25,wheelR*.84,'#343c43',.10);
    ell(wx+wheelR*.42,footY+wheelR*.80,wheelR*.25,wheelR*.84,'#32383f',-.12);
    ell(wx-wheelR*.42,footY+h*.065,wheelR*.19,wheelR*.25,'#232a31',.23);
    ell(wx+wheelR*.43,footY+h*.065,wheelR*.19,wheelR*.25,'#22272f',-.15);
    ell(wx,wy-wheelR*.62,wheelR*1.12,wheelR*.65,'#14191e');
    function dial(cx,cy,value,label){
      gizmo(cx,cy,dialR,dialR*.77,'#121920','#49575f',Math.max(1.1,h*.002));
      for(let i=0;i<10;i++){
        const a=2.36+i*.38,s=Math.sin(a),c=Math.cos(a);
        path([[cx+c*dialR*.73,cy+s*dialR*.55],[cx+c*dialR*.90,cy+s*dialR*.69]],null,i>7?'#bf714a':'#819197',1);
      }
      const a=2.36+clamp(value)*3.42;
      path([[cx,cy],[cx+Math.cos(a)*dialR*.82,cy+Math.sin(a)*dialR*.64]],null,'#ea795a',Math.max(1.4,h*.0035));
      ell(cx,cy,2.4,2.4,'#a6b0b1');ctx.font=Math.max(6,Math.round(h*.012))+'px sans-serif';ctx.fillStyle='#92a6ae';ctx.textAlign='center';ctx.fillText(label,cx,cy+dialR*.34);
    }
    dial(wx-wheelR*.53,wy-wheelR*.64,(state.speedKmh||0)/220,'КМ/Ч');dial(wx+wheelR*.52,wy-wheelR*.64,((state.speedKmh||0)/(25+22*(state.gear||1)))%1,'RPM');
    ctx.translate(wx,wy);ctx.rotate((state.steering||0)*1.12);
    const rim=ctx.createLinearGradient(0,-wheelR,0,wheelR);rim.addColorStop(0,'#444a4e');rim.addColorStop(.42,'#171c22');rim.addColorStop(.76,'#2c3237');rim.addColorStop(1,'#0c1015');
    gizmo(0,0,wheelR,wheelR*.86,null,'rgba(2,7,10,.65)',wheelR*.24);
    gizmo(0,0,wheelR,wheelR*.86,null,rim,wheelR*.172);
    gizmo(0,0,wheelR*.995,wheelR*.81,null,'#505856',Math.max(1.1,wheelR*.012));
    path([[-wheelR*.94,wheelR*.027],[-wheelR*.31,-wheelR*.15],[wheelR*.3,-wheelR*.15],[wheelR*.94,wheelR*.027],[wheelR*.92,wheelR*.202],[wheelR*.22,wheelR*.12],[wheelR*.13,wheelR*.74],[-wheelR*.13,wheelR*.74],[-wheelR*.24,wheelR*.12],[-wheelR*.94,wheelR*.22]],'#242b30','#51585b',Math.max(1,wheelR*.014));
    gizmo(0,0,wheelR*.35,wheelR*.23,'#2c3338','#495057',1.4);
    ell(0,-wheelR*.016,wheelR*.082,wheelR*.055,'#949c9d');
    for(const s of [-1,1]){
      const hx=s*wheelR*.91,hy=-wheelR*.19,skin=mix(0x6f584b,0xb18a73,(env.daylight??1)*.78);
      ell(hx+s*wheelR*.12,hy+wheelR*.33,wheelR*.095,wheelR*.43,'#26323a',s*-.29);
      ell(hx,hy,wheelR*.11,wheelR*.21,skin,s*-.32);
      ell(hx-s*wheelR*.058,hy-wheelR*.025,wheelR*.04,wheelR*.113,skin,s*.35);
      path([[hx-s*wheelR*.047,hy-wheelR*.15],[hx-s*wheelR*.069,hy-wheelR*.02]],null,mix(0x6f584b,0xbd9b82,(env.daylight??1)*.7),1);
    }
    ctx.restore();
    const ventX=w*.69+side*.59, ventY=dashboard+h*.072;
    if(ventY<h){
      round(ventX-w*.085,ventY,w*.17,h*.045,5);ctx.fillStyle='#141b20';ctx.fill();
      ctx.strokeStyle='#3c484f';ctx.lineWidth=1.4;ctx.stroke();
      for(let i=0;i<3;i++)path([[ventX-w*.070,ventY+h*(.013+i*.009)],[ventX+w*.070,ventY+h*(.013+i*.009)]],null,'#303a3e',1);
      round(ventX-w*.073,ventY+h*.060,w*.146,h*.072,5);ctx.fillStyle='#161e24';ctx.fill();ctx.strokeStyle='#293840';ctx.stroke();
      ctx.font=`600 ${Math.max(8,h*.022)}px system-ui`;ctx.textAlign='center';ctx.fillStyle='#9fb7ba';ctx.fillText((state.gear||1)+'  /  7',ventX,ventY+h*.106);
    }
    const rain=env.rain||0, time=env.time||0, sweep=state.wiperSweep??((time%3.1)<1?Math.sin(Math.PI*(time%3.1)):0);
    if(rain>.085&&sweep>.03){
      const a=-.06-sweep*1.49,start=[w*.67+side*.3,dashboard+h*.017],len=w*.48;
      const end=[start[0]-Math.cos(a)*len,start[1]+Math.sin(a)*Math.min(len,h*.58)];
      path([start,[end[0]+w*.032,end[1]+h*.048],end],null,'#22292c',Math.max(2.2,h*.0056));
      path([[end[0]-w*.079,end[1]+h*.012],[end[0]+w*.102,end[1]-h*.016]],null,'#151c22',Math.max(2,h*.0061));
    }
  }
  return {
    prepare,
    resize(W,H,D=1){w=Math.max(1,W);h=Math.max(1,H);dpr=Math.max(1,D);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);},
    render(p){
      const {x=0,z=0,yaw=0,pitch=0,driving=false,env={},state={}}=p;
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalAlpha=1;
      frame(0,x,driving?1.28:3.33,z,yaw,clamp(pitch,-1.43,1.40),w,h);range=driving?300:400;
      skyAndGround(w,h,env);
      if(driving){
        const pose={...p,x,z,yaw,pitch,env,state};
        if(!blenderCockpit(pose))cockpit(pose);
      }
    },
  };
}
