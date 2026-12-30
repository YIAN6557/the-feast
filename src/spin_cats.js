// 转盘和两只猫都按拉绸后的秒数走。两头各留一小段加减速，中间匀速，两圈正好回到起跳方向。
import { TRAY } from './turntable.js';

const start = 3.50, stop = 4.79, up = .15, down = .26;
const unit = x => Math.max(0, Math.min(1, x));
export const ease = (t, a, b) => {
  const x = unit((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
export function spinAngle(t) {
  if (t <= start) return 0;
  if (t >= stop) return Math.PI * 4;
  const span = stop - start - (up + down) / 2;
  // 缓动速度的积分。起、停时的角速度和角加速度都是零。
  const ramp = u => u * u * u * (1 - u / 2);
  const d = t < start + up ? up * ramp((t - start) / up)
    : t > stop - down ? span - down * ramp((stop - t) / down)
    : t - start - up / 2;
  return Math.PI * 4 * d / span;
}

// 撞响时从两猫胯下钻出去。在轴心停一拍，等两只猫最后一次从身前掠过再冲向盘沿。
export function spinRun(g, dt) {
  const { win: w, m } = g, t = w.t;
  if (t < 2.90) { m.vz = 0; return; }
  const into = ease(t, 2.90, 3.56);
  // 收尾时留给玩家向前的速度，接手时不会原地急停。
  const out = unit((t - 4.48) / .60);
  const z = w.z + (TRAY.z - w.z) * into + 2.13 * out * out * (2.20 - 1.20 * out);
  w.sp = m.vz = (z - m.z) / dt;
  m.phase += (z - m.z) / .7;
  m.z = z;
  m.x = w.x * (1 - into);
  m.yaw = Math.PI;
}

// 撞头时维持原机位。随着两猫弹起抬高视线，再看整张盘，避免前猫的脑袋遮掉后猫。
// 等猫瞪圆眼再推近鼠脸。搁在前景的杯子靠得太近时，从另一侧抬高看。
export function spinCamera(cam, g) {
  const t = g.win.t, widen = ease(t, 2.95, 3.68);
  if (!widen) return;
  const push = ease(t, 4.33, 5.02), close = ease(t, 4.77, 5.04);
  const mix = (a, b, u) => a + (b - a) * u;
  const field = (height, width) => 360 / Math.PI * Math.atan(Math.max(height, width / cam.as));
  const cup = g.cup;
  const front = cup && Math.abs(cup.x) < .60 && cup.z > TRAY.z + 2.4 && cup.z < TRAY.z + 5.25;
  const side = cup && cup.x >= 0 ? -1 : 1;
  const p = [
    mix(.24, side * (front ? .65 : .32), push),
    mix(11.1, front ? 1.08 : .48, push),
    mix(TRAY.z + 7.5, g.m.z + 2.66, close)
  ];
  const l = [0, mix(1.94 + .35 * push, .91, close), mix(TRAY.z, g.m.z, push)];
  for (let i = 0; i < 3; i++) {
    cam.p[i] = mix(cam.p[i], p[i], widen);
    cam.l[i] = mix(cam.l[i], l[i], widen);
  }
  cam.l[1] += .89 * ease(t, 2.95, 3.24) * (1 - ease(t, 3.24, 3.51));
  const arc = mix(field(.437, .47), field(.546, .68), ease(t, 4.36, 4.76));
  cam.endFov = mix(cam.endFov, mix(arc, field(.49, .41), close), widen);
}
