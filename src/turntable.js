import { parkCup, pushCup } from './cup_push.js';
import { lights } from './cup_lights.js';
import { spinAngle, ease as blend } from './spin_cats.js';
// 最后一桌。盘面坐标以轴为原点，和 THREE.rotation.y 同向，按逻辑步走。
import { SURF } from './world.js';
import { GOAL } from './layout.js';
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
const TAU = 2*Math.PI, FPS = 60;
// 两次停在布旁边，中间转一圈。整趟 8.2 秒，停 3.4 秒，前后两次机会相隔 11.6 秒。
const TRIP = 8.2, STAY = 3.4, SPEED = .92, START = 1, BRAKE = .9;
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
    this.v=this.dock=this.missed=0;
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
  // 杯子停在哪儿离布最近。照它这会儿在盘上的位置算：够得着就正对着布停；
  // 坐得靠里的，挑一个直走过去撞不上菜的角度。
  berth(m) {
    const x0=m.x,z0=m.z-Z, a=Math.atan2(x0,z0), goal=GOAL.z-Z;
    let best=Infinity, turn=0;
    for(let i=-14;i<=14;i++) {
      const b=Math.PI-a+i*.08, c=Math.cos(b), s=Math.sin(b);
      const x=x0*c+z0*s, z=z0*c-x0*s, L=Math.hypot(x,goal-z), ux=-x/L, uz=(goal-z)/L;
      const walk=Math.max(0,L-GOAL.grab);
      let cost=walk+.12*Math.abs(i*.08);
      if(walk)for(const d of this.dishes) {
        const dx=d.x*c+(d.z-Z)*s-x, dz=(d.z-Z)*c-d.x*s-z, along=dx*ux+dz*uz;
        if(along>0 && along<walk+d.r)cost+=8*Math.max(0,d.r+.34-Math.abs(dx*uz-dz*ux));
      }
      if(cost<best-1e-9){best=cost;turn=b;}
    }
    return this.angle+turn;
  }
  // 走一步。真转和往前预看用同一段，s 是盘自己，或者抄出来的一份。
  // 头两程照旧：黑猫闻杯，轴回让一小截。第三程起，每一趟都把杯子送到布旁边。
  roll(s) {
    const i=s.leg, n=++s.frame;
    s.exit=false;
    if(i<2) {
      const [end,rest,arc]=i?[73,26,-.32]:[265,90,1.23], ramp=Math.min(39,Math.floor(end/3));
      s.brake=Math.max(0,n-(end-Math.min(58,end-2)));
      s.calm=clamp((n-end)/27);
      s.moving=n<=end;
      if(n>=end+rest){s.frame=0;s.leg++;}
      return arc/(end-ramp)*ease(clamp((n-.5)/ramp))*ease(clamp((end+.5-n)/ramp));
    }
    if(s.dock) {
      s.moving=false;s.exit=true;s.calm=clamp(s.dock/27);
      if(++s.dock>STAY*FPS){s.dock=s.frame=0;s.leg++;}
      return 0;
    }
    if(n===1) {
      // 刚躲开推杯，不再绕大圈，挑近的一边转回布旁边。
      const low=s.back?-Math.PI:i===2?-.9:.9;
      let left=i===2?1.4:TAU;
      if(s.home!=null)left=low+(((s.home-s.angle-low)%TAU)+TAU)%TAU;
      const time=s.back || i===2?4.97:TRIP, L=Math.abs(left);
      const v=L/(time-.7);
      s.cruise=Math.max(.2,Math.min(SPEED,L/(time-v*(.5/START+.5/BRAKE)-.12)));
      s.to=s.angle+left; s.v=s.brake=0; s.back=false;
    }
    const left=s.to-s.angle, slow=Math.sqrt(2*BRAKE*Math.abs(left));
    const want=Math.sign(left)*Math.min(s.cruise,slow), up=START/FPS*Math.min(1,n/21);
    s.v=want*s.v<0 || Math.abs(want)>Math.abs(s.v) ? s.v+Math.max(-up,Math.min(up,want-s.v)) : want;
    s.brake=slow<=s.cruise?s.brake+1:0;
    s.moving=true;s.calm=0;
    if(Math.abs(left)>Math.abs(s.v/FPS)+1e-7)return s.v/FPS;
    s.v=0;s.dock=1;
    return left;
  }
  // 往前看几秒：几秒后停到布旁边，再停多久；每一步盘转到哪儿。猫排班用，盘本身不动。
  ahead(seconds,see) {
    const {leg,frame,angle,v,to,cruise,dock,home,brake,back}=this, s={leg,frame,angle,v,to,cruise,dock,home,brake,back};
    for(let i=1;i<=seconds*FPS;i++) {
      s.angle+=this.roll(s);
      if(see(i/FPS,s.angle-angle,s.exit))return;
    }
  }
  get stay() { return this.dock ? STAY-this.dock/FPS : 0; }
  turn(g,dt) {
    // 杯架边有一道短停。两碟大菜始终从入口两侧过，不会随机将直行者挤过爪缝。
    if(!this.engaged && !this.on) {
      const lead=clamp((g.m.z+28.05)/3.4);
      return (.22*Math.sin(this.t*.86)*lead-this.angle)*Math.min(1,dt*8);
    }
    this.engaged=true;
    const i=this.leg, was=this.brake, stopped=this.exit;
    const delta=this.roll(this), n=this.frame;
    if (g.m.z < -22) {
      if(this.brake===1 && was!==1) g.ev('trayBrake',.85,0,Y,Z);
      if(n===1 && i) g.ev('trayStart',.6,0,Y,Z);
    }
    const a=clamp(this.brake/58);
    this.warn=this.brake?(.42+.58*Math.sin(Math.PI*a)**2)*clamp(this.brake/7)*(1-this.calm):0;
    // 这回没去扯布，记一次。错过两回，橘猫就来推。
    if(stopped && this.leg>i && this.on && g.m.cup)this.missed++;
    this.glance=i===0 && n>273 || i===1 && n<36 || this.exit;
    return delta;
  }
  restart() {
    this.leg=this.frame=this.ride=this.warn=0;
    this.v=this.brake=this.calm=this.dock=this.missed=0;
    this.home=this.lamp=this.seat=null;this.back=false;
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
      if(this.lamp){this.lamp=null;for(const c of g.cats){c.lamp=c.cupWatch=null;c.cause='patrol';if(c.how)c.how.cup=0;}} // 布扯了，不再轮流看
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
    // 在盘上挪过位置，停的角度跟着重算。还在走就等它站住。
    if(this.on && m.speed<.12 && !this.push) {
      const c=Math.cos(this.angle),s=Math.sin(this.angle),x=m.x*c-(m.z-Z)*s,z=m.x*s+(m.z-Z)*c;
      if(!this.seat || Math.hypot(x-this.seat[0],z-this.seat[1])>.02) {
        this.seat=[x,z];this.home=this.berth(m);
        if(this.to!=null && this.leg>1 && !this.dock)this.to=this.home+TAU*Math.round((this.to-this.home)/TAU);
      }
    }
    g.cup.y=m.cup?m.y:this.height(g.cup.x,g.cup.z);
    pushCup(g,dt);
    lights(g,dt);
  }
}
