export const PERIOD=4320, MAX=220;
export const clamp=(v,l=0,h=1)=>Math.min(h,Math.max(l,v));
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const bounds=[0,36,64,96,132,165,194,220];
const seasonNames=['Лето','Осень','Зима','Весна'];
export const spawn=()=>({x:0,z:0,yaw:0,v:0,gear:1,steering:0,brakeHold:0,hit:0});
export function shift(s,delta){s.gear=clamp(s.gear+delta,1,7);}
export function tick(s, input, dt, surface, blocked){
 const {pedal=0,brake=0,turn=0}=input, {wet=0,snow=0,road=true}=surface;
 const grip=(road?1:.64)*(1-.13*wet-.31*snow), km=s.v*3.6;
 const limit=bounds[s.gear], low=bounds[s.gear-1];
 const band=clamp(1.05-.70*Math.pow(Math.max(0,km)/limit,2),.20,1);
 const bog=clamp((km+17)/(low+17),.10,1);
 if(brake&&pedal===0&&s.v<.55)s.brakeHold+=dt; else s.brakeHold=0;
 if(pedal){
  if(s.v<0)s.v=Math.min(0,s.v+4.5*pedal*dt);
  else {
   const pull=4.2*(1-.53*(s.gear-1)/6)*band*bog*grip;
   s.v+=dt*(pull*pedal-.10-.00010*s.v*s.v-(road?0:.28));
   if(s.v>limit/3.6)s.v=Math.max(limit/3.6,s.v-(s.v-limit/3.6)*dt*1.6);
  }
 }else s.v-=Math.sign(s.v)*Math.min(Math.abs(s.v),dt*(.20+.00038*s.v*s.v+(road?0:.44)));
 if(brake){
  if(s.v>0)s.v=Math.max(0,s.v-9*grip*brake*dt);
  else if(s.brakeHold>.55)s.v=Math.max(-7,s.v-grip*2.7*brake*dt);
 }
 s.v=clamp(s.v,-7,MAX/3.6);
 s.steering+=(turn-s.steering)*(1-Math.exp(-dt*7));
 const angular=1.38*Math.tanh(Math.abs(s.v)/3)/(1+Math.pow(Math.abs(s.v)/24,1.30)*1.3);
 const old=s.yaw;
 s.yaw-=Math.sign(s.v)*s.steering*angular*grip*dt;
 const x=s.x-Math.sin(s.yaw)*s.v*dt, z=s.z-Math.cos(s.yaw)*s.v*dt;
 if(blocked(x,z,.80)){
   if(Math.abs(s.v)>1){s.hit=Math.min(1,.17+Math.abs(s.v)/26);s.v=-s.v*.12;}
   else s.v=0;
   s.yaw=old;
 }else{s.x=x;s.z=z;}
 s.hit=Math.max(0,s.hit-dt*1.5);
 return s;
}
export function climate(time,gameMinutes,seasonSec,override='auto',previous={rain:0,wet:0,snow:0},dt=0){
 const position=((seasonSec/PERIOD)%4+4)%4, idx=Math.floor(position), blend=smooth((position-idx-.86)/.14), next=(idx+1)%4;
 const hourly=((gameMinutes%1440)+1440)%1440, sun=Math.sin((hourly-360)/1440*Math.PI*2);
 const daylight=smooth((sun+.20)/.48);
 const weights=[0,0,0,0];weights[idx]=1-blend;weights[next]+=blend;
 const pulse=Math.sin(time*.021-.87)+.46*Math.sin(time*.009+1.5);
 const auto=smooth((pulse-.63)/.72);
 const wants={auto,clear:0,rain:.91,snow:.80}[override]??0;
 const icy=override==='snow'?1:override==='rain'?0:smooth(weights[2]*1.3);
 const rain=lerp(previous.rain,wants*(1-icy),dt,override==='auto'?13:5);
 const snowing=lerp(previous.snowing||0,wants*icy,dt,override==='auto'?15:6);
 const wet=lerp(previous.wet,Math.max(rain*.92,weights[3]*.26),dt,rain>.2?18:105);
 const ground=smooth(weights[2]*.94+weights[3]*.10);
 const snow=override==='snow'?lerp(previous.snow,Math.max(.78,ground),dt,29):Math.max(ground,lerp(previous.snow,ground,dt,65));
 return {time,daylight,night:1-daylight,sun,wet,snow,rain,snowing,autumn:weights[1],spring:weights[3],summer:weights[0],winter:weights[2],wind:.16+.52*Math.max(rain,snowing)+.18*weights[1],season:seasonNames[blend>.5?next:idx],minutes:hourly};
}
const lerp=(a,b,dt,tau)=>a+(b-a)*Math.min(1,Math.max(0,dt)/tau);
export function formatTime(min){return String(Math.floor(min/60)).padStart(2,'0')+':'+String(Math.floor(min%60)).padStart(2,'0');}
