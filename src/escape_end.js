// 返程的最后一跳。篮口、鼠脚和绳结读同一套轨迹。只用规则时间，暂停时不会来回晃。
import { TABLE } from './layout.js';

const clamp = x => Math.min(1, Math.max(0, x));
const mix = (a,b,u) => a + (b-a)*u;
const ease = x => (x = clamp(x), x*x*(3-2*x));
const { PI, sin, cos, abs, atan2, exp } = Math;
const rimZ = TABLE.z + 1.17, catZ = TABLE.z - 1.03;
const seat = .24;
export const END = { land: 1.04, leap: .68, hit: 1.49, done: 3.65 };

// 左右两根红绳一长一短，篮子斜着接人。落进篮里才放绳，过了最低点还要荡回来。
export function ferry(g) {
  const f = g.finish, t = f?.t || 0, u = Math.max(0,t-END.land);
  const from = f ? f.x : g.m.x, catchX = from * .58;
  const swing = cos(2.55*u) * (1 - ease((u-.48)/.71));
  const kick = sin(12.3*u)*exp(-4.3*u);
  const lower = 2.28*ease((t-2.14)/1.32);
  return {
    x: mix(from*.69, catchX, ease(t/END.land))*swing,
    y: .45 + .045*sin(4.7*g.t)*(1-ease(t/.8)) - 1.32*ease(u/.42) - .36*kick - lower,
    lower,
    z: rimZ + .16*sin(7*u)*exp(-2.3*u),
    roll: -.045*sin(4.7*g.t)*(1-ease(t/.8)) + .16*kick
  };
}

export function arrive(g) {
  const m = g.m;
  // 主路上冲两步，在茶壶、盘子旁或跳着过线就直接腾空。
  const run = !m.air && m.y < .03 && (abs(m.x+3.35)<.44 || abs(m.x)>5.75);
  const launch = run ? .22 : .04;
  g.finish = {t:0, time:g.t-g.haul.start, x:m.x, y:m.y, z:m.z, yaw:m.yaw,
    launch, edge:m.z+(run ? .83 : 0)};
  Object.assign(m, {mode:'script', ghost:0, duck:0, back:0, lit:0, wob:0, slide:false, ledge:null});
  g.near = null;
  g.dash = g.runT = 0;
  for (const c of g.cats) {
    c.finishBait();
    c.go('walk');
    c.sus = c.bonk = c.aimK = c.warned = 0;
    c.slapT = -1;
    c.can = false;
  }
}

export function finishStep(g,dt) {
  const f = g.finish, m = g.m, t0 = f.t, t = f.t += dt;
  const at = s => t0 < s && t >= s;
  const { land, leap, hit, done } = END;
  const b = ferry(g), u = clamp((t-f.launch)/(land-f.launch)), d = t-land;
  const x = m.x, y = m.y, z = m.z;
  m.step(0,0,dt,g.ev); // script 只更新身体弹簧。
  if (t < f.launch) {
    m.z = mix(f.z,f.edge,t/f.launch);
    m.phase += (m.z-z)/.92;
  } else if (d < 0) {
    m.air = true;
    m.airT = t-f.launch;
    // 茶壶旁先直起，越过壶嘴再向前。空道上保留冲刺的前速。
    const bend = u*u*(2-u);
    m.x = mix(f.x,f.x*.58,bend);
    m.z = mix(f.edge,rimZ,abs(f.x)<1.5 ? bend : u);
    if (abs(f.x)<1.5) m.x += (f.x<0 ? -.19 : .19)*sin(PI*u);
    m.y = mix(f.y,.45-seat,u) + 5.55*u*(1-u);
    // 贴在茶杯边时，沿杯壁再让开一点。
    const w = g.world;
    for (let i=0; i<6 && u<.4 && w.blocked(m.x,m.z,m.y,true); i++) {
      m.x += .018*w.hit.nx;
      m.z += .018*w.hit.nz;
    }
  } else {
    m.air = false;
    m.airT = 0;
    m.x = b.x;
    m.y = b.y-seat + .08*sin(15*d)*exp(-5*d);
    m.z = b.z;
  }
  m.vx = (m.x-x)/dt;
  m.vy = (m.y-y)/dt;
  m.vz = (m.z-z)/dt;
  const face = PI + atan2(-f.x*.42, rimZ-f.edge)*(1-ease((u-.45)/.55));
  m.yaw = face + atan2(sin(f.yaw-face),cos(f.yaw-face))*(1-ease(t/.26))
    + .26*sin(5*(d-.84))*ease((d-.68)/.28)*(1-ease((d-1.1)/.64));
  if (g.peach) Object.assign(g.peach,{x:m.x,y:m.y+.6,z:m.z});
  for (const c of g.cats) {
    c.look = Math.max(0,c.look-4*dt);
    if (t < leap) {
      c.t += dt;
      c.v = (catZ-c.z)/(leap-t0);
      c.z += c.v*dt;
      if (abs(c.v)>.1) c.dir = Math.sign(c.v);
    } else {
      if (c.st !== 'bonk') c.go('bonk');
      else c.t = t-leap;
      c.bonk = clamp(c.t/3); // 与桃塔同一段动画，0.27 时两额头相接。
      c.z = catZ;
      c.v = 0;
    }
  }
  if (at(f.launch)) { m.squash(2.1); g.ev('jump',1); }
  if (at(leap)) g.ev('meow',.83,0,1,catZ);
  if (at(land)) { m.squash(-6); g.ev('land',1); g.ev('basket_prop',.52); g.shake(.36); }
  if (at(hit)) { g.ev('bonk',1,0,4.53,catZ); g.shake(1,0,catZ); }
  if (at(hit+.86)) g.ev('squeak',.9);
  if (at(hit+1.1)) g.ev('win',1);
  if (t >= done) g.escaped = f.time;
}
