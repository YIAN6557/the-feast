// 只在顶桃返程的一局里改地形。所有时刻都由固定步推进，画面读这里的支点、角度和波面。
import { LAYOUT, POT, RICE } from './layout.js';
import { CELL, FA } from './world.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = u => (u = clamp(u), u * u * (3 - 2 * u));
export const FOOT = { x: 1.85, z: -13.61, r: .83, y0: 0, y1: .73, floor: true };
// 返程才有的笼盖棚：两只猫一头撞过来，笼盖震翻了，架在两只倒扣的茶杯上。底下钻得过、藏得住。
// 猫从高处看，盖子挡得严严的。站远了压低头，才看得见底下。拍中一次，盖子就掀飞了，不能赖在里头。
export const SHED = { r: .85, y0: .68, y1: .96, cup: .21, leg: .62 };
export const SHEDS = [ // 前四个在米山两边，后四个在火锅两头。左右各两个，挨着跑的路
  { x: -6.1, z: -14, yaw: 0 }, { x: -6.1, z: -7.6, yaw: 0 }, { x: 5.95, z: -18.2, yaw: 0 }, { x: 6.1, z: -11.2, yaw: 0 },
  { x: -6, z: -4.8, yaw: 0 }, { x: -6.05, z: 8.4, yaw: 0 }, { x: 6.1, z: -3.4, yaw: 0 }, { x: 6.1, z: 8.1, yaw: 0 }
];
// 头顶上是不是笼盖。只算还架着的
export const roofAt = (g, x, z, more = 0) => g.traps.returning?.sheds.find(s => s.t < 0 && Math.hypot(x - s.x, z - s.z) < SHED.r + more);
// 火锅里躲猫的地方。三处汤眼轮着翻：先咕嘟响，再涌上来一团大白汽，猫看不穿。汽散了就得走。
// 头一团正对着筷子头，后两团在铜烟囱两边，罩着三四块浮块。这一团快散，那一团正好起来。
export const VENTS = [{ x: 0, z: -1.3, r: 2.15, at: .9 }, { x: 2.75, z: 2.9, r: 2.3, at: 4.6 }, { x: -2.75, z: 2.9, r: 2.3, at: 4.6 }];
export const PUFF = { every: 7.4, boil: 1.1, rise: .4, hold: 3.3, fade: .7 };
// 这一处汤眼现在：soup 咕嘟到几成，thick 汽有多浓（0–1）
export function vent(v, t) {
  const u = t < v.at ? -1 : (t - v.at) % PUFF.every, { boil, rise, hold, fade } = PUFF, up = u - boil;
  return { soup: u < 0 || up > rise + hold ? 0 : clamp(u / boil), thick: up < 0 ? 0 : up < rise ? up / rise : clamp(1 - (up - rise - hold) / fade), up };
}
export const misty = (g, m) => !!g.traps.returning && g.traps.returning.mist(m.x, m.z) > .5 && m.y < 3;
// 猫（眼睛在 x、z）和老鼠中间隔着多厚的汽。够厚（WALL）才看不见：只蹲在汽的边上、猫就在这一边，照样看得见
const WALL = 1.25, SPREAD = 1.2; // 画出来的汽比出汽口宽两成
export function veiled(g, m, x, z) {
  const S = g.traps.returning?.steam; if (!S || m.y > 3) return false;
  const dx = x - m.x, dz = z - m.z, L = Math.hypot(dx, dz) || 1; let k = 0;
  for (const v of VENTS) {
    if (vent(v, S.t).thick <= .5) continue;
    const ox = m.x - v.x, oz = m.z - v.z, b = (ox * dx + oz * dz) / L, q = b * b - ox * ox - oz * oz + (v.r * SPREAD) ** 2;
    if (q > 0) k += Math.max(0, Math.min(L, -b + Math.sqrt(q)) - Math.max(0, -b - Math.sqrt(q)));
  }
  return k >= WALL;
}
export const TOWER = { x: 1.84, z: 9.9, pivot: .86, base: .62, drop: 1.58 };
// 第一排先倒，撞到的几棵随后滑开。近中线的梗连根横滑，给原来被三棵树堵住的路让位。
export const SWEEP = [6, 15, 11, 4, 14, 0, 8, 2, 10, 5].map((i, j) => {
  const { x, y, z, s } = LAYOUT.trees[i];
  return { x, y, z, s, dx: Math.max(.06, .95 - x), delay: .048 * j, tilt: 1.23 };
});

function clearPath(w) {
  // 只复制这局的菜林层。右半盘的梗和树冠另算，不能改共用的高度图。
  w.ftop = w.ftop.slice(); w.fbot = w.fbot.slice();
  const cut = Math.round((-.46 - FA.x0) / CELL);
  for (let j = 0; j < FA.nz; j++) {
    w.ftop.fill(-1, j * FA.nx + cut, (j + 1) * FA.nx);
    w.fbot.fill(99, j * FA.nx + cut, (j + 1) * FA.nx);
  }
}

// 每棵横倒的菜按根、梗、花冠取截面，写回菜林的上下表面。镜头和碰撞同看这一层。
function plant(w, f) {
  const { x, z, s, tilt, dx } = f;
  for (const [u, r, h] of [[.10, .115, .14], [.29, .12, .14], [.51, .24, .26], [.73, .34, .42]]) {
    const cx = x + dx + u * s * Math.sin(tilt), cy = .16 + u * s * Math.cos(tilt);
    const a = Math.round((cx - FA.x0) / CELL), b = Math.round((z - FA.z0) / CELL), R = r * s / CELL;
    for (let j = -Math.floor(R); j <= R; j++) {
      const d = Math.floor(Math.sqrt(R * R - j * j));
      for (let i = -d; i <= d && a + i < FA.nx; i++) {
        const k = (b + j) * FA.nx + a + i, half = s * h * Math.sqrt(1 - (i * i + j * j) / (R * R));
        w.fbot[k] = Math.min(w.fbot[k], Math.max(0, cy - half));
        w.ftop[k] = Math.max(w.ftop[k], cy + half);
      }
    }
  }
}

// 落爪后先起一圈浪尖，后面拖一条低谷。波谷浅，跳在浮块中央不会因为这一下落汤。
export function swell(wave, x, z) {
  if (!wave) return 0;
  const d = Math.sqrt((x - wave.x) ** 2 + (z - wave.z) ** 2), u = wave.t * 5.6 - d;
  if (u < -.9 || u > 3) return 0;
  const crest = Math.max(0, 1 - (u / .9) ** 2), trough = Math.max(0, 1 - ((u - 1.25) / 1.05) ** 2);
  return (.17 * crest * crest - .035 * trough * trough) * clamp(wave.t * 10) / (1 + d * .085);
}

export class ReturnTraps {
  constructor(g, b) {
    this.forest = null;
    this.tower = null;
    this.events = g.events.length;
    g.world.solids.push(FOOT);
    // 蒸笼街要留给躲猫：那两只夹子已经被震合了
    for (const s of g.traps.snaps) if ((s.z === 16.9 || s.z === 20.4) && s.t < 0) s.t = 9;
    this.sheds = SHEDS.map(s => {
      const c = Math.cos(s.yaw) * SHED.leg, n = Math.sin(s.yaw) * SHED.leg;
      const parts = [{ x: s.x, z: s.z, r: SHED.r, y0: SHED.y0, y1: SHED.y1, floor: true, roof: true },
        ...[-1, 1].map(k => ({ x: s.x + k * c, z: s.z + k * n, r: SHED.cup, y0: 0, y1: SHED.y0 }))];
      g.world.solids.push(...parts);
      return { ...s, t: -1, parts };
    });
    // 靠米山顶偏右，给爬山、接筷子的老鼠让一条道。
    Object.assign(b, { x: RICE.x + .55, z: RICE.z, r: .94, t: 0 });
    b.y = g.world.smoothTop(b.x, b.z) + b.r;
  }

  // 这一点的白汽有多浓
  mist(x, z) { let k = 0; if (this.steam) for (const v of VENTS) if (Math.hypot(x - v.x, z - v.z) < v.r) k = Math.max(k, vent(v, this.steam.t).thick); return k; }
  misty(m) { return this.mist(m.x, m.z) > .5; }

  step(dt, g, ev, b) {
    const w = g.world, m = g.m;
    if (!this.steam && m.z > -8.2) this.steam = { t: 0 };
    if (this.steam) {
      const t0 = this.steam.t, t = this.steam.t += dt;
      if (Math.abs(m.z - POT.z) < 12) for (const v of VENTS) {
        const a = vent(v, t0), q = vent(v, t);
        if (q.soup > 0 && !(a.soup > 0)) ev('simmer', 1, v.x, POT.broth, v.z);
        if (q.up >= 0 && a.up < 0 && q.soup) ev('gush', 1, v.x, POT.broth, v.z);
      }
    }
    if (!this.forest && m.z >= -27.1) {
      this.forest = SWEEP.map(f => ({ ...f, t: -f.delay, a: 0, slide: 0 }));
      ev('whoosh', .82, -.5, 1, -24);
    }
    if (this.forest && !this.rest) {
      for (const f of this.forest) {
        if ((f.t += dt) < 0) continue;
        const u = clamp(f.t / .55), bounce = Math.max(0, f.t - .55);
        f.a = f.t > 1.1 ? f.tilt : f.tilt * u * u - Math.sin(bounce * 22) * Math.exp(-bounce * 9) * .18;
        f.slide = ease((u - .25) / .75);
        if (!this.cleared && u > .72) { clearPath(w); this.cleared = true; }
        if (!f.down && u >= 1) {
          f.down = true; plant(w, f);
          if (f.s >= 1.9) {
            ev('land', .85, f.x + f.dx + f.s * .72, .12, f.z);
            g.shake(.32, f.x, f.z);
          }
        }
      }
      this.rest = this.forest.at(-1).t > 1.1;
    }
    this.roll(dt, g, ev, b);
    // 猫在陷阱之后落爪，读上一拍刚落的那一掌。
    while (this.events < g.events.length) {
      const e = g.events[this.events++];
      if (e.name === 'slap' && Math.hypot(e.x - POT.x, e.z - POT.z) < POT.R) this.slap(g, ev, e.x, e.z);
      if (e.name === 'slap') { const s = roofAt(g, e.x, e.z); if (s) this.lift(g, ev, s); }
    }
    for (const s of this.sheds) if (s.t >= 0 && s.t < 9) s.t += dt;
    if (w.wave) {
      if ((w.wave.t += dt) > 2.5) w.wave = null;
      for (const p of w.plats) p.swell = swell(w.wave, p.x, p.z);
    }
    if (m.z >= 6.9 || this.tower) this.tip(dt, g, ev);
  }

  // 一爪拍在盖子上：里头的老鼠没事，盖子掀飞出桌沿，藏不成了
  lift(g, ev, s) {
    const w = g.world; s.t = 0; w.solids = w.solids.filter(q => !s.parts.includes(q));
    ev('basket_fall', .9, s.x, 1, s.z); g.shake(.5, s.x, s.z);
  }

  slap(g, ev, x, z) {
    g.world.wave = { x, z, t: 0 };
    ev('splash', .82, x, POT.broth, z);
    g.shake(.36, x, z);
  }

  roll(dt, g, ev, b) {
    const m = g.m, w = g.world;
    b.t += dt;
    if (b.st === 'top') {
      if (m.z < RICE.z + .45) return;
      b.st = 'loose'; b.t = 0;
      ev('ball_loose', 1, b.x, b.y, b.z);
      return;
    }
    if (b.st === 'loose') {
      if (b.t < .46) return;
      b.st = 'roll'; b.t = 0; b.tick = 0; b.v = 1.95;
      b.target = clamp(m.x, 2.13, 3.22);
      b.stop = POT.z - Math.sqrt((POT.R + POT.lip + .8) ** 2 - (b.target - POT.x) ** 2);
    }
    if (b.st !== 'roll') return;
    const x = b.x, z = b.z;
    b.v = Math.min(5.45, b.v + 5.1 * dt);
    if (g.over?.kind === 'ball') b.v = Math.max(0, b.v - 14 * dt);
    // 沿下坡偏向鼠刚选的路，到了碗边不再拐弯。
    b.z = Math.min(b.stop, z + b.v * dt);
    b.x = RICE.x + .55 + (b.target - RICE.x - .55) * ease((b.z - RICE.z) / 3.3);
    b.d += Math.hypot(b.x - x, b.z - z); b.roll = b.d / b.r;
    if (b.z > z) b.yaw = Math.atan2(b.x - x, b.z - z);
    b.vy -= 13 * dt; b.y += b.vy * dt;
    const floor = w.smoothTop(b.x, b.z) + b.r;
    if (b.y <= floor) {
      b.y = floor;
      if (b.vy < -2.8) { ev('land', .9, b.x, floor, b.z); b.vy *= -.25; } else b.vy = 0;
    }
    if ((b.tick -= dt) <= 0) { b.tick = .26; ev('ball_roll', clamp(b.v / 4), b.x, b.y, b.z); }
    if (m.mode === 'play' && !m.ghost && Math.hypot(m.x - b.x, m.z - b.z, m.y + .36 - b.y) < b.r + .095)
      g.hurt('ball', { a0: b.roll, dir: b.yaw });
    if (b.z >= b.stop && b.y < floor + .08) {
      b.st = 'stuck'; b.t = 0; b.y = floor;
      ev('ball_stuck', 1, b.x, b.y, b.z);
      g.shake(.6, b.x, b.z);
      w.solids.push({ x: b.x, z: b.z, r: b.r, y0: 0, y1: b.r * 2 });
      if (!w.wave || w.wave.t > .8) this.slap(g, ev, b.x * .81, -2.9);
    }
  }

  tip(dt, g, ev) {
    const m = g.m, w = g.world, { x, z, drop } = TOWER;
    if (!this.tower) {
      this.tower = { t: 0, a: 0, down: false };
      ev('basket_prop', 1, x, 1.45, z);
    }
    const f = this.tower, t = f.t += dt, u = clamp((t - .83) / (drop - .83));
    const after = Math.max(0, t - drop);
    f.a = .115 * ease(t / .83) + .041 * Math.sin(t * 16) * (1 - u) + 1.54 * u * u
      - Math.sin(after * 21) * Math.exp(-after * 8) * .11;
    if (after > .84) f.a = 1.655;
    const under = Math.abs(m.x) < 1.1 && Math.abs(m.z - z) < .61;
    if (!f.down && t >= drop) {
      f.down = true;
      ev('basket_fall', 1, 0, .54, z); g.shake(.88, 0, z);
      // 侧倒在对面的笼沿上，底下留一条缝。夹子被笼沿震合，慢钻也能过。
      const trap = g.traps.snaps.find(s => s.z === 10.5);
      if (trap && trap.t < 0) { trap.t = 0; ev('trap_snap', .72, trap.x, .08, trap.z); }
      if (under && m.mode === 'play' && m.ghost <= 0 && m.duck < .42 && m.y < 2.28)
        g.hurt('basket', { tower: true, lid: { x: 0, z, R: 1 } });
      // 近似横放的圆柱，中间最低。侧边的圆弧只影响跳跃和镜头。
      for (const dx of [-.72, -.36, 0, .36, .72]) {
        w.solids.push({ x: dx, z, r: .46, y0: .57, y1: 2.41, arch: f });
        for (const side of [-1, 1]) w.solids.push({ x: dx, z: z + side * .57, r: .31, y0: .76, y1: 2.18 });
      }
    }
    if (f.down) {
      // 刚钻进去就松键时，先保持低头，出笼再直身。重生的闪烁期也能直接通过。
      if (under && (f.low || m.ghost > 0) && m.mode === 'play' && !m.air) m.duck = 1;
      f.low = m.duck >= .42 || m.ghost > 0;
    }
  }
}
