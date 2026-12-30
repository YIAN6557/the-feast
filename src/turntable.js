import { parkCup, pushCup } from './cup_push.js';
import { spinAngle, ease as blend } from './spin_cats.js';
// 最后一桌。盘面坐标以轴为原点，和 THREE.rotation.y 同向，按逻辑步走。
import { SURF } from './world.js';
export const TRAY = { x:0, z:-32.95, r:3.31, y:.092 };
export const DISHES = [
  { kind:'duck',    x:-1.29, z: 1.22, r:.76, h:.65, yaw: .65 },
  { kind:'lobster', x: 1.25, z:-1.19, r:.77, h:.55, yaw:-.72 },
  { kind:'steamer', x:-1.21, z:-1.25, r:.73, h:1.28,yaw: .23 },
  { kind:'cup',     x: 1.46, z: 1.34, r:.38, h:.62, yaw:-.35 }
];
const {z:Z,r:R,y:Y}=TRAY;
const ease = t=>t*t*(3-2*t);
const clamp = x=>Math.max(0,Math.min(1,x));
const radius = (x,z)=>x*x+(z-Z)*(z-Z);
export const aboard = (x,z)=>radius(x,z)<=R*R+1e-9;

// 不把盘速加到鼠的行走速度里。这样杯子在猫看来没迈步，离盘、起跳也不会再推一次。
function carry(o,c,s) {
  const x=o.x,z=o.z-Z;
  o.x=x*c+z*s; o.z=Z+z*c-x*s;
}
export class Turntable {
  constructor(g) {
    this.angle=this.warn=this.t=this.ride=0;
    this.on=this.moving=false;
    this.deck=Y; this.leg=0; this.frame=0;
    this.dishes=DISHES.map(d=>({...d,z:Z+d.z}));
    this.freeCup=g.cup;
    this.parked=false;
    // 两道小点心也跟着漆面走，外圈一碟，近轴一碟。不得挡在盘上的大菜底下。
    this.food=g.snacks.items.filter(p=>p.z<-30);
    for(const p of this.food){
      if (p.x<0) { p.x=-2.88; p.z=Z; }
      else { p.x=.14; p.z=Z-.1; }
      p.y=Y;
    }
  }
  pose(angle) {
    this.angle=angle;
    const c=Math.cos(angle), s=Math.sin(angle);
    for(let i=0;i<DISHES.length;i++){
      const d=DISHES[i], p=this.dishes[i];
      p.x=c*d.x+s*d.z; p.z=Z+c*d.z-s*d.x;
    }
  }
  // 同一套位置供脚底、绕行、猫眼、镜头和画面查询。
  height(x,z) {
    if(!aboard(x,z))return 0;
    for(const p of this.dishes)if ((x-p.x)**2+(z-p.z)**2 < p.r*p.r) return Y+p.h;
    return Y;
  }
  solid(x,y,z,margin) {
    if(y<Y+margin && aboard(x,z))return true;
    for(const p of this.dishes)if(y < Y+p.h+margin && (x-p.x)**2+(z-p.z)**2 < (p.r+margin)**2)return true;
    return false;
  }
  // 顶杯时朝向跟盘转过了，照旧「往身后放」可能正放在去绸带的路上。
  // 优先摆在盘面朝外的侧方，离鼠足够远，也让 E 还够得回。
  setDown(m) {
    const c=this.freeCup;
    if(!aboard(m.x,m.z))return;
    const side=m.x<0?-1:1;
    let best=-Infinity;
    for(let i=0;i<24;i++) {
      const a=Math.PI*i/12, dx=Math.cos(a)*side, dz=Math.sin(a);
      const x=m.x+dx*.82, z=m.z+dz*.82;
      if(!aboard(x,z))continue;
      const clearance=Math.min(...this.dishes.map(d=>Math.hypot(d.x-x,d.z-z)-d.r));
      const score=Math.min(0,clearance-.43)*12 + dx + .22*dz - Math.max(0,Math.hypot(x,z-Z)-R+.25)*3;
      if(score>best){best=score;c.x=x;c.z=z;}
    }
    this.parked=true;
  }
  contact(x,z,y,r,step,hit) {
    if(this.parked && y<Y+.43) {
      const dx=x-this.freeCup.x,dz=z-this.freeCup.z,d=Math.hypot(dx,dz);
      if(d<.405+r){hit.nx+=dx/(d||1)*12; hit.nz+=dz/(d||1)*12; hit.n+=12; hit.top=99; hit.id=SURF.china;}
    }
    for(const p of this.dishes) {
      if(y+step>=Y+p.h)continue;
      const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
      if(d>=p.r+r-.026)continue;
      hit.nx+=dx/(d||1)*12; hit.nz+=dz/(d||1)*12; hit.n+=12;
      hit.top=Math.max(hit.top,Y+p.h); hit.id=SURF.wood;
    }
  }
  // 踏上盘沿才带动第一程。黑猫闻杯，轴回让一小截，随后第二停留给下盘。
  // 以转角作插值，两端匀速收放。视角和按键都不影响这一拍要走多远。
  turn(g,dt) {
    // 杯架边有一道短停。两碟大菜始终从入口两侧过，不会随机将直行者挤过爪缝。
    if(!this.engaged && !this.on) {
      const lead=clamp((g.m.z+28.05)/3.4);
      return (.22*Math.sin(this.t*.86)*lead-this.angle)*Math.min(1,dt*8);
    }
    this.engaged=true;
    const i=this.leg, n=++this.frame;
    const [end,rest,arc]=i===0?[265,90,1.23]:
      i===1?[73,26,-.32]:i===2?[298,137,1.40]:
      i===3?[228,50,2.12]:[358,64,i%2?-3.55:3.55];
    const brake=end-Math.min(58,end-2), ramp=Math.min(39,Math.floor(end/3));
    if (g.m.z < -22) {
      if(n===brake) g.ev('trayBrake',.85,0,Y,Z);
      if(n===1 && i) g.ev('trayStart',.6,0,Y,Z);
    }
    const a=clamp((n-brake)/(end-brake));
    this.warn=n<brake?0:(.42+.58*Math.sin(Math.PI*a)**2)*clamp((n-brake)/7)*clamp(1-(n-end)/27);
    const delta=arc/(end-ramp)*ease(clamp((n-.5)/ramp))*ease(clamp((end+.5-n)/ramp));
    this.moving=n<=end;
    this.exit=i===2 && !this.moving;
    this.glance=i===0 && n>end+8 || i===1 && n<36 || this.exit;
    if(n>=end+rest){this.frame=0;this.leg++;}
    return delta;
  }
  restart() {
    this.leg=this.frame=this.ride=this.warn=0;
    this.on=this.exit=this.glance=this.engaged=this.moving=false;
  }
  step(g,dt) {
    const m=g.m;
    if(!this.t && m.z>-24.5)return;
    this.t+=dt;
    let delta;
    if(g.over && !g.escape) {
      delta=-this.angle*clamp(g.over.t*.42);
    } else if(g.win) {
      // 拉绸带顺势把盘拉到相邻的一道空隙，给落桃和两只猫让出直线。
      this.stop ??= this.angle;
      this.warn=0;
      delta=this.stop+(Math.round(this.stop/(Math.PI/2))*Math.PI/2-this.stop)*ease(clamp(g.win.t/.43))-this.angle;
      if(g.escape){
        // 猫落座前，菜向前后缘滑开；猫起身后仍给返程留出盘心直道。
        const t=g.win.t+dt;
        this.clearance=blend(t,2.86,3.46);
        this.quarter=Math.round(this.stop/(Math.PI/2));
        delta+=spinAngle(t);
      }
    } else delta=parkCup(g,dt) ?? this.turn(g,dt);
    this.rate=delta/dt;
    if(!delta)return;
    this.pose(this.angle+delta);
    const c=Math.cos(delta),s=Math.sin(delta);
    if (!m.air && !g.over && !g.win && m.mode==='play' && aboard(m.x,m.z)) {
      carry(m,c,s);
      if(m.speed<.12)m.yaw+=delta;
    }
    if(!m.cup && !g.win && aboard(g.cup.x,g.cup.z)) {
      carry(g.cup,c,s); g.cup.yaw+=delta;
    }
    for (const p of this.food) if(p.st==='table') carry(p,c,s);
    for (const p of g.snacks.items) if(p.st==='loose' && aboard(p.x,p.z))carry(p,c,s);
  }
  after(g,dt) {
    const m=g.m;
    if(m.cup || !aboard(g.cup.x,g.cup.z))this.parked=false;
    this.on=m.mode==='play' && !m.air && aboard(m.x,m.z);
    this.ride=this.on && m.cup && m.speed<.12 && !m.wish ? this.ride+dt : 0;
    g.cup.y=m.cup?m.y:this.height(g.cup.x,g.cup.z);
    pushCup(g,dt);
  }
}
