// 橘猫试杯。盘停在左侧才伸爪，第一次挪一小截，最后一下前还要在桌沿停足一拍。
import { TABLE, CUP } from './layout.js';
import { TRAY } from './turntable.js';

const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const edge = -TABLE.x;

// 有人走到了盘心再松手。沿 -x 检查从当前位置到桌边的整条路，必要时多转一点让开盘里的菜。
// 盘上原本就贴着菜站的，允许从贴着的这一面往外推，不能继续推到菜里。
function aim(tray, m) {
  const a = Math.atan2(m.x, m.z - TRAY.z);
  let best = -Infinity, turn = 0;
  for (let i = 0; i < 96; i++) {
    const b = -Math.PI / 2 - a + (i % 2 ? i + 1 : -i) * Math.PI / 96;
    const c = Math.cos(b), s = Math.sin(b);
    const x = m.x * c + (m.z - TRAY.z) * s, z = (m.z - TRAY.z) * c - m.x * s;
    if (Math.abs(z) > 1.25) continue;
    let gap = CUP.r;
    for (const d of tray.dishes) {
      const dx = d.x - m.x, dz = d.z - m.z;
      if (dx * c + dz * s < 0) gap = Math.min(gap, Math.abs(dz * c - dx * s) - d.r);
    }
    const score = gap * 12 - Math.abs(z) + .3 * (z - x);
    if (score > best) { best = score; turn = b; }
    if (gap === CUP.r && x <= 0) break;
  }
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

// 返回 null 时转盘走原来的节奏。角度仍交给 Turntable.step，盘、菜、食物和鼠一起缓停。
export function parkCup(g, dt) {
  const { tray, m } = g;
  if (g.escape || g.haul) return null;
  if (tray.push) { tray.moving = false; tray.warn = 0; return 0; }
  // 错过两回扯布的机会，还坐着不动，橘猫才来推。
  if (g.over || tray.missed < 2 || tray.ride < 2.5) { tray.parkAt = null; return null; }
  if (tray.parkAt == null) tray.parkAt = tray.angle + aim(tray, m);
  tray.glance = tray.exit = false;
  const left = tray.parkAt - tray.angle;
  const v = Math.min(.78, Math.sqrt(3.6 * Math.abs(left)));
  tray.warn = 0;
  tray.moving = v > 0;
  return Math.sign(left) * Math.min(Math.abs(left), v * dt);
}

// 相对触杯时刻。每次接触后有一次短滑，回勾比滑行先停，下一拍前伸爪有预告。
const taps = [0, 2.30, 3.89, 5.52];
const travel = [.32, .51, .59, .39];
const lead = [1.07, .79, .74, .92];
function beat(p, dt, g) {
  const { m, cup } = g;
  if (p.i + 1 < taps.length && p.t >= taps[p.i + 1] - lead[p.i + 1]) {
    p.i++;
    p.from = m.x;
  }
  const i = p.i, q = p.q = p.t - taps[i], u = clamp(q / travel[i]);
  const e = (a, b) => smooth((q - a) / (b - a));
  p.warn = e(-lead[i], .16 - lead[i]) * (1 - e(-.04, .09));
  p.reach = e(-lead[i], -.11) * (1 - e(.21, .78));
  p.touch = e(-.18, 0) * (1 - e(.095, .29));
  p.away = i === 0 ? e(.43, .64) * (1 - e(1.26, 1.48)) :
    i === 1 ? e(.39, .57) * (1 - e(.66, .85)) : 0;
  const to = i === 0 ? p.from - .33 : i === 1 ? .53 * p.from + .47 * (edge + .52) :
    i === 2 ? edge + .52 : edge - .49;
  // 加速时间短，最后在桌布上滑停。最后一下保留离桌的水平速度。
  const run = i === 3 ? u * u * (2 - u) : u * u * (6 + u * (-8 + 3 * u));
  const x = p.from + (to - p.from) * run;
  if (q >= 0 && q - dt < 0) {
    g.ev('clink', [.37, .55, .68, .84][i], m.x, m.y + .28, m.z);
    g.shake(.055 + .023 * i);
  }
  if (q >= -.61 && q - dt < -.61) g.ev('ear', .44, m.x, m.y + .6, m.z);
  p.x = cup.x = m.x = x;
  p.y = cup.y = m.y;
  if (x < edge) {
    p.fall = dt;
    m.vx = -1.98;
    m.air = true; m.airT = 0; m.fallY = m.y;
    g.ev('teeter', .8);
  }
}

function release(g, p, cat) {
  const { m, tray, cup } = g;
  tray.push = tray.parkAt = cat.cupPush = null;
  tray.missed = 0; // 躲开了，再给两回机会
  if (g.over || g.win) return;
  if (m.cup && tray.leg > 1) { tray.frame = 0; tray.back = true; } // 盘就近转回布旁边
  // 杯子已经被推离漆盘了。避免按 E 时按鼠的朝向把杯子放到桌外。
  if (!m.cup && !tray.parked && cup.x < edge + CUP.r) {
    cup.x = Math.max(m.x, edge + CUP.r);
    cup.z = m.z + .79;
  }
  // 玩家当帧就能走。猫用接下来的几帧把刚伸出去的手收回来。
  if (p.reach > .01) {
    cat.cupPush = p;
    tray.retract = { cat, t: 0, reach: p.reach, touch: p.touch };
  } else cat.go('down');
}

export function pushCup(g, dt) {
  const { m, tray, cup } = g;
  if (g.escape || g.haul) return;
  if (tray.retract) {
    const r = tray.retract, cat = r.cat, p = cat.cupPush;
    if (p && !g.over && !g.win && !cat.bait && (r.t += dt) < .31) {
      p.reach = r.reach * (1 - smooth(r.t / .31));
      p.touch = r.touch * (1 - smooth(r.t / .13));
      return;
    }
    tray.retract = cat.cupPush = null;
    if (!g.over && !g.win && !cat.bait) cat.go('down');
    return;
  }
  let p = tray.push;
  if (!p && (tray.parkAt == null || Math.abs(tray.parkAt - tray.angle) > .00001)) return;
  const cat = g.cats.find(c => c.id === 'orange');
  if (p?.fall) {
    p.fall += dt;
    p.q += dt;
    p.reach = 1 - smooth((p.q - .21) / .57);
    p.touch = 1 - smooth((p.q - .095) / .195);
    cup.x = m.x; cup.y = m.y; cup.z = m.z;
    if (g.over) { g.over.cupFall = true; release(g, p, cat); }
    return;
  }
  if (g.over || g.win || m.mode !== 'play' || !m.cup || m.air || m.wish || m.speed >= .12) {
    if (p) release(g, p, cat);
    return;
  }
  if (!p) {
    // 黑猫还在看就等它看完。两只不同时盯着。
    if (cat.bait || cat.away > 0 || cat.st === 'aim' || cat.st === 'slap' || tray.lamp?.k !== 'off') return;
    const z = m.z - 1.85;
    const rest = z - 1.2;
    const wind = Math.max(.72, Math.abs(rest - cat.z) / 4.7);
    p = tray.push = cat.cupPush = { i: 0, t: -wind - lead[0], wind, start: cat.z, rest,
      from: m.x, x: m.x, y: m.y, z: m.z, gx: cat.gaze.x, gz: cat.gaze.z };
    cat.go('look');
    cat.alert = null; cat.sniffing = cat.can = false;
    cat.sus = cat.warned = cat.aimK = cat.v = 0;
    cat.dir = 1;
    g.ev('cat_up', .58, edge, 0, z);
  }
  p.t += dt;
  cat.z = p.rest + (p.start - p.rest) * smooth((-p.t - lead[0]) / p.wind);
  cat.look = Math.min(1, cat.look + dt / cat.K.rise);
  beat(p, dt, g);
  // 目光先离开，头再跟过去。光斑、瞳孔、歪头读的是同一个瞬间。
  const see = smooth((p.t + p.wind + lead[0]) / .45); // 从刚才看的东西那儿转过来
  cat.gaze.x = p.gx + (p.x + (edge + 1.7 - p.x) * p.away - p.gx) * see;
  cat.gaze.z = p.gz + (p.z + 2.96 * p.away - p.gz) * see;
}
