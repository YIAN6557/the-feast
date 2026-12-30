// 坐姿沿用撞头后的骨架。眼睛、耳朵和两爪反应略错开，转盘停了头还在摆。
import { TRAY } from './turntable.js';
import { TABLE } from './layout.js';
import { spinAngle, ease } from './spin_cats.js';

const mix = (a, b, k) => a + (b - a) * k;
const leave = t => ease(t, 4.78, 5.07);

export function spinPose(v, c, pose) {
  const t = v.spinT;
  v.seatH = v.starRise = 0; v.seatK = v.starK = 1;
  if (t == null || t < 3.04) return;
  const s = c.side, delay = s < 0 ? .06 : 0;
  const sit = ease(t, 3.18, 3.50), wake = ease(t - delay, 4.62, 4.79), leap = leave(t);
  const a = spinAngle(t), drift = ease(t, 3.51, 3.72) * (1 - wake);
  const wave = Math.sin(2 * a - s * .65), flop = Math.sin(a + s * .83);
  const daze = sit * (1 - wake);
  const face = v.x;
  // 一只先眨眼，另一只才想起来松爪。瞬间收瞳，耳朵弹直，看到鼠了。
  const blink = ease(t - delay, 4.61, 4.69) * (1 - ease(t - delay, 4.69, 4.75));
  face.open = mix(face.open, 1.18, wake) * (1 - blink);
  face.pu = mix(face.pu, .36, wake);
  face.swirl *= 1 - ease(t - delay, 4.64, 4.70);
  face.flat = mix(face.flat, 0, wake);
  face.perk = wake * (1 - leap);
  face.earL += .31 * drift * wave;
  face.earR += .27 * drift * flop;
  v.starK = 1 - ease(t - delay, 4.61, 4.80);
  v.starRise = .38 * sit;
  v.seatH = TRAY.y;
  v.seatK = 1 - ease(t, 4.78, 4.89);

  // 后脚固定在盘上。头慢半拍，身体往盘外倒，前爪一高一低抓空。
  pose.lurch = -s * .13 * drift;
  pose.wig = .10 * flop * drift;
  pose.roll = mix(pose.roll, s * .32 + .27 * wave, daze) * (1 - wake);
  pose.pit = mix(pose.pit, .42 + .14 * flop, daze) * (1 - leap);
  pose.yaw = mix(pose.yaw, -.32 * drift - .60 * Math.sin(a), sit) * (1 - leap);
  pose.tail += .61 * drift + .8 * leap;
  pose.arch *= 1 - leap;
  pose.dy *= 1 - leap;
  pose.lean *= 1 - leap;
  for (const i of [0, 1]) {
    const p = pose.paws[i], f = pose.feet[i], sign = i ? 1 : -1;
    const flap = (.5 + .5 * Math.sin(2 * a - sign * 1.1 + s)) * drift;
    p.p.y += .10 * flap;
    p.p.z += sign * (.04 * flap + .025 * drift);
    p.roll = sign * .45 * flap;
    p.pit += .96 * flap;
    // 跃回长凳时伸开四肢，接上巡逻朝向和脚点。
    const name = i ? 'R' : 'L', home = v.D.home['F' + name];
    p.p.x = mix(p.p.x, home[0], leap);
    p.p.y = mix(p.p.y, v.rig.rp[v.rig.i('paw' + name)].y, leap);
    p.p.z = mix(p.p.z, home[1], leap);
    p.k *= 1 - leap;
    p.pit *= 1 - leap;
    f.k *= 1 - leap;
  }
}

// 挤扁、回弹时仍用原来两眉相接的支点。离开后才把坐标换到盘上。
export function spin(v, c) {
  const t = v.spinT;
  if (t == null || t < 3.04) return;
  const { g, D } = v, s = c.side;
  const sit = ease(t, 3.04, 3.47), a = spinAngle(t), leap = leave(t);
  const radius = s < 0 ? 2.33 : 2.31;
  const x = s * radius, z = s < 0 ? -.18 : .17;
  const yaw = -Math.PI / 2 - s * .21;
  const from = g.rotation.y;
  const turn = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
  g.rotation.y += a + sit * turn + s * .21 * leap;
  // 撞得缩成一团，蹬腿时再伸展开。
  g.scale.multiplyScalar(1 - .13 * sit * (1 - leap));
  const h = g.position.y + TRAY.y * sit;
  g.position.x = mix(g.position.x, x * Math.cos(a) + z * Math.sin(a), sit);
  g.position.z = mix(g.position.z, TRAY.z + z * Math.cos(a) - x * Math.sin(a), sit);
  g.position.y = h;
  if (leap) {
    v.sd = 1;
    g.position.x = mix(g.position.x, s * D.lane + D.S * v.eyeDn.z, leap);
    g.position.z = mix(g.position.z, c.z + 1.2 - D.S * v.eyeDn.x, leap);
    g.position.y = mix(h, TABLE.benchY, leap * leap) + .88 * Math.sin(leap * Math.PI);
  }
}
