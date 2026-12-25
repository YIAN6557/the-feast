// 两只猫：在桌子两边的长凳上巡逻，停下、抬头、扫一遍，看见老鼠就拍。只有数学，画面在 view_cats.js。
// 给画面读的：{ id, side, z, dir, v, st, t, look, gaze:{x,z}, hit:{x,y,z}, slapT, bonk }，另外 sus 是有多起疑（0..1）、aimK 是爪影有多实（0..1）。
import { rng } from './rng.js';
import { TABLE, POT, BARE, EDGE } from './layout.js';
import { SURF } from './world.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
// 性子：walk 巡逻速度，look 看多久，rise 抬头要多久，far 前后看多远，deep 横着看多远，gap 两次抬头之间走多久
export const KIND = {
  orange: { side: -1, walk: 1.8, look: 2.7, rise: 0.45, down: 0.75, far: 10, deep: TABLE.x + 3, gap: [1.8, 3.2], turn: 0.12, start: [13, 33], zMax: 34, zMin: -36.5 },
  black: { side: 1, walk: 3.1, look: 1.8, rise: 0.28, down: 0.5, far: 7, deep: TABLE.x, gap: [1.3, 2.4], turn: 0.45, start: [2, 21], zMax: 22, zMin: -36.5 },
};
export const TUNE = { spot: 0.35, pair: 0.3, run: 2, still: 0.5, aim: 0.62, fast: 0.5, long: 2.4 }; // spot：光斑照到身上多久才认出来；pair：两只一起看的机会；run、still：老鼠跑着、站着不动时，认出来快几倍；aim：爪影落下来到拍下去多久（和 view_cats.js 里爪子举着的时间一样）；fast：你是一路跑过来的，就快一点，而且算着你往哪跑；long：连着跑了多久算「一路跑过来」
export const CATCH = 4.8, STOP = 0.7, FALL = 0.12, PAW = 0.8, TRACK = 0.33, LEAD = [0.05, 0.3], SPOT_R = 2.6, SNAPV = 13; // SPOT_R：桌布上那个光斑多大，照到身上才算看见，照不到一定不算；SNAPV：猫闻到你、转头盯过来的时候，光斑移得多快
// 锅上有热气、锅里咕嘟响，米饭是软的：在这两个地方跑跳，不比走着更惹眼，也没有脚步声
export const quiet = m => Math.hypot(m.x - POT.x, m.z - POT.z) < POT.R + POT.lip || m.surf === SURF.rice;
export const NOSE = { x: 1.6, z: 2.5, t: 0.5 }, HEAR = 4; // NOSE：离桌沿多近、在猫前后多远会被闻到，站住多久才抬头。HEAR：响声离它这么近，就不用走过去，当场站住听
export const CAMP = { r: 1.2, t: 13, again: 3 }; // 老鼠在 r 这么大的一块地方赖了 t 秒（顶着茶杯不算），猫就闻着味找过来：专挑一个看得见它的位置站住抬头。没有这条，有几处蒸笼缝里永远没猫看得见
export const GCUT = 0.1, GULP = 0.42, MOUTH = -1.9; // 掉下桌子以后多久进嘴、嘴在多高
export const eyeOf = (side, look, z, dir, out = [0, 0, 0]) => { out[0] = side * (7.6 - 0.9 * look); out[1] = -0.5 + 2.6 * look; out[2] = z + dir * 1.2; return out; };

// 给界面的「猫盯上你了」：level 0 没事，0.2 猫站住竖耳朵，0.4 抬头在扫，0.5–0.9 光斑照到你、越来越起疑，1 爪子要拍下来。cat 是最凶的那一只
export function alertOf(g) {
  let level = 0, cat = null; if (!g.over && !g.win && g.m.mode === 'play') for (const c of g.cats) { const d = Math.abs(c.z - g.m.z), a = c.st === 'aim' || c.st === 'slap' ? 1 : c.st === 'look' ? (c.sus > 0.02 ? 0.5 + 0.4 * c.sus : d < c.K.far + 3 ? 0.4 : 0) : c.st === 'stop' && d < c.K.far + 3 ? 0.2 : 0; if (a > level) { level = a; cat = c; } } return { level, cat };
}

export class Cat {
  constructor(id, seed) {
    const K = KIND[id]; this.id = id; this.K = K; this.side = K.side; this.rnd = rng(seed ^ (id === 'orange' ? 0x51ed : 0xb1ac)); this.z = this.R(...K.start); this.dir = this.rnd() < 0.5 ? 1 : -1; this.pace = this.R(0.85, 1.2); this.lazy = this.R(0.75, 1.35); /* 每一局的起点、先往哪头走、走得快慢、多久看一次都不一样 */ this.edge = EDGE.filter(e => e.x * K.side > 0); this.v = 0; this.st = 'walk'; this.t = 0; this.look = 0;
    this.gaze = { x: this.side * 5, z: this.z }; this.hit = { x: 0, y: 0, z: 0 }; this.slapT = -1; this.bonk = 0; this.sus = 0; this.aimK = 0; this.can = false; this.eye = [0, 0, 0]; this.wait = 2.5 + this.rnd() * 2.5; this.tz = this.z; this.alert = null; this.slaps = 0; this.stepD = 0; this.sweep = 1; this.long = STOP; this.first = id === 'orange'; this.pick(37);
  }
  go(st) { this.st = st; this.t = 0; }
  R(a, b) { return a + (b - a) * this.rnd(); }
  // 下一段往哪走：在老鼠附近来回，不精确知道它在哪
  pick(mz) { const K = this.K, a = this.R(-9, 2), z = clamp(mz + a, K.zMin, K.zMax); this.tz = Math.abs(z - this.z) < 3 ? clamp(this.z + (this.rnd() < 0.5 ? -1 : 1) * this.R(3.5, 7), K.zMin, K.zMax) : z; if (Math.abs(this.tz - this.z) < 1) this.tz = clamp(this.z - 5, K.zMin, K.zMax); this.tz = this.fit(this.tz); }
  // 桌沿上有挡路菜的地方不抬头：头会钻进碗里。clear：站在 z、脸朝 d 行不行；fit：不行就挪到最近的行的地方
  clear(z = this.z, d = this.dir) { return !this.edge.some(e => Math.abs(z + d * 1.2 - e.z) < 1.5); }
  fit(z) { const d = Math.sign(z - this.z) || this.dir, e = this.edge.find(e => Math.abs(z + d * 1.2 - e.z) < 1.5); return e ? clamp(e.z - d * 1.2 + (z + d * 1.2 < e.z ? -1.55 : 1.55), this.K.zMin, this.K.zMax + 4) : z; }
  // 桌边哪一处抬头能看见老鼠：离自己近的先挑，左右挪一点还看得见才算；一处都没有就是够不着
  spy(g) {
    const K = this.K, m = g.m, w = g.world; if (TABLE.x - m.x * this.side > K.deep - 0.3) return null; const L = [], see = (z, d) => { const e = eyeOf(this.side, 1, z, d); return (w.see(e[0], e[1], e[2], m.x, m.y + 0.5, m.z) ? 1 : 0) + (w.see(e[0], e[1], e[2], m.x, m.y + 0.26, m.z) ? 1 : 0); };
    for (let i = -Math.floor((K.far - 0.8) * 2); i <= (K.far - 0.8) * 2; i++) { const z = m.z + i / 2, a = Math.sign(m.z - z); if (z < K.zMin || z > K.zMax + 4) continue; const d = Math.abs(m.z - z) > 1.5 && this.clear(z, a) ? a : Math.sign(z - this.z) || this.dir; if (!this.clear(z, d)) continue; const v = Math.min(see(z - 0.3, d), see(z + 0.3, d)) * 2 + see(z, d); if (v) L.push([Math.abs(z - this.z) - v * 1.5, z]); }
    return L.length ? L.sort((p, q) => p[0] - q[0])[Math.floor(this.rnd() * Math.min(3, L.length))][1] : null;
  }
  // 听见响声：走过去看看
  hear(x, z, loud) { if (this.st === 'walk' || this.st === 'down') { this.alert = { x, z, loud }; this.tz = this.fit(clamp(z + this.R(-1.2, 1.2) - this.dir * 1.2, this.K.zMin, this.K.zMax + 4)); this.wait = 0; } else if (this.st === 'stop' || this.st === 'look') { this.alert = { x, z, loud }; } }

  step(dt, g, ev) {
    const K = this.K, m = g.m, live = m.mode === 'play'; this.t += dt; if (this.slapT >= 0) { this.slapT += dt; if (this.slapT > 1.2) this.slapT = -1; }
    const L = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r));
    if (this.st === 'bonk') return;
    if (this.st === 'catch') { if (this.t >= GCUT) this.z = this.hit.z - this.dir * (this.id === 'orange' ? 2.6 : 1.9); /* 镜头切过去的那一刻，猫已经在底下了 */ this.look = Math.max(0, this.look - dt * 4); this.v = 0; this.sus = 0; this.aimK = 0; this.open = this.t < GULP ? ease(this.t / 0.22) : 1 - clamp((this.t - GULP) / 0.09); this.gaze.x = this.side * 5; this.gaze.z = this.z; return; } // 老鼠掉下来了：张着嘴等
    if (this.st === 'walk') {
      const far = Math.abs(m.z - this.z), guard = live && m.z < -20.5 && this.z > -30, behind = guard || live && this.z - m.z > 3.5; if (guard) { this.tz = this.side > 0 ? -31.5 : -34; this.alert = null; this.wait = Math.max(this.wait, 0.3); } /* 最后一桌：两只都先跑去桃子那头守着 */ const d = this.tz - this.z, want = Math.sign(d) * Math.max(K.walk * this.pace * (this.alert ? 1.55 : 1), guard ? 8.5 : behind || far > 13 ? CATCH : 0); /* 落后了就小跑赶到老鼠前头 */ this.look = L(this.look, 0, 8); this.sus = Math.max(0, this.sus - dt);
      const w = Math.abs(d) < 0.35 ? 0 : want; this.v += clamp(w - this.v, -6 * dt, 6 * dt); this.z += this.v * dt; if (Math.abs(this.v) > 0.2) this.dir = this.v > 0 ? 1 : -1;
      this.stepD += Math.abs(this.v) * dt; if (this.stepD > 0.95) { this.stepD = 0; ev('cat_step', 0.35, this.side * 7.8, -4.6, this.z); }
      if (live && !guard && !m.cup && g.camp.t > CAMP.t && !this.alert?.at && (this.sniff = (this.sniff || 0) - dt) <= 0) { this.sniff = CAMP.again; const z = this.spy(g); if (z !== null) { this.alert = { x: m.x, z: m.z, loud: 0, at: true }; this.tz = z; } }
      const o = g.cats[0] === this ? g.cats[1] : g.cats[0], last = live && m.z < BARE + 1.5; // 两只猫错开看：一只刚看完，另一只过一会儿才抬头，中间就是跑的时候；偶尔（pair）一起看
      if (live && Math.abs(m.z - this.z) < NOSE.z && TABLE.x - m.x * this.side < NOSE.x && !m.cup) { this.wait = Math.min(this.wait, 0); this.smell = NOSE.t; this.alert = null; } // 贴着桌边走，猫从旁边过就闻到了：站住，耳朵先动，过半秒抬头
      if (last && !m.cup && m.z < BARE && m.speed > 0.5 && far < 9) { this.wait = 0; this.smell = 0.35; } // 光秃秃的空桌布上有东西在动：两只都马上抬头
      if (!this.alert && !this.smell && (last || !this.pair) && o.st !== 'walk' && o.st !== 'bonk' && Math.abs(o.z - m.z) < o.K.far + 3) this.wait = Math.max(this.wait, last ? 1.5 : 1.7);
      this.wait -= dt * (last ? 1.6 : 1); const there = Math.abs(d) < 0.4; if ((this.alert ? there || !this.alert.at && Math.abs(this.alert.z - this.z) < HEAR : this.wait <= 0 && far < 15) && this.clear()) { this.stop(ev); } else if (there) { if (this.clear()) this.pick(m.z); else this.tz = this.fit(this.z + this.dir * 2); }
      this.gaze.x = L(this.gaze.x, this.side * 5, 3); this.gaze.z = L(this.gaze.z, this.z + this.dir * 2, 3);
    } else if (this.st === 'stop') { // 站住，耳朵转过来：给玩家躲的时间
      this.v += clamp(-this.v, -9 * dt, 9 * dt); this.z += this.v * dt; if (this.alert) { const a = Math.sign(this.alert.z - this.z); if (a && Math.abs(this.alert.z - this.z) > 1.5 && this.clear(this.z, a)) this.dir = a; }
      if (this.t >= this.long) { this.v = 0; this.go('look'); ev('cat_up', 0.8, this.side * 7, 0, this.z); this.sweep = this.rnd() < 0.5 ? 1 : -1; this.slaps = 0; this.sus = 0; this.dur = K.look + (this.first ? 0.6 : 0); this.mid = this.alert ? { x: this.alert.x, z: this.alert.z, a: 0.45 } : { x: this.side * (TABLE.x - K.deep * 0.5), z: this.z, a: 1 }; const p = this.path(0); this.gaze.x = p[0]; this.gaze.z = p[1]; this.alert = null; this.first = false; }
    } else if (this.st === 'look') {
      this.look = Math.min(1, this.look + dt / K.rise); if (this.alert) { this.mid = { x: this.alert.x, z: this.alert.z, a: 0.4 }; this.alert = null; this.dur = Math.max(this.dur, this.t + 1.2); }
      const p = this.path((this.t - K.rise) / this.dur), vis = live ? this.vis(g) : 0, chase = vis > 0 && (this.sus > 0.25 && this.can || this.nose(m) || g.runT > 0.2 && !m.cup && !quiet(m)); /* 它睁着眼你还在跑：光斑直接扑过来 */ /* 起疑了，眼睛就跟着老鼠走；老鼠就在鼻子底下、或者在光秃秃的空桌布上，目光马上转过去 */
      const tx = chase ? m.x : p[0], tz = chase ? m.z : p[1], dx = tx - this.gaze.x, dz = tz - this.gaze.z, d = Math.hypot(dx, dz), mv = Math.min(d, (chase ? d > SPOT_R * 0.7 ? SNAPV : 6.5 : 7.5) * dt); if (d > 1e-6) { this.gaze.x += dx / d * mv; this.gaze.z += dz / d * mv; }
      const r = (vis > 0 ? this.sees(m, vis) : 0) * (m.speed > 2.5 && !quiet(m) ? TUNE.run : m.speed > 0.25 ? 1 : TUNE.still); /* 会动的看得快：不动最难认，跑着一照就认出来 */ this.can = r > 0; this.sus = clamp(this.sus + (r > 0 ? r * dt / TUNE.spot : -dt * 1.1)); 
      if (this.sus >= 1) { this.go('aim'); this.sure = g.runT > TUNE.long; this.aimT = this.sure ? TUNE.fast : TUNE.aim; /* 一路跑过来的，猫早算准了你往哪跑：爪影落在你前面，要拐弯或急停 */ this.hit.x = m.x; this.hit.y = m.y; this.hit.z = m.z; ev('meow', 0.8, this.side * 6.5, 1.6, this.z); g.spotted++; }
      else if (this.t > K.rise + this.dur || this.t > K.rise + 0.9 && this.sus <= 0 && Math.abs(m.z - this.z) > K.far + 1.5) { this.go('down'); ev('cat_down', 0.5, this.side * 7, 0, this.z); }
    } else if (this.st === 'aim') { // 爪影落下来，跟一小会儿就定住
      this.look = 1; this.aimK = ease(this.t / this.aimT); if (this.t < TRACK) { const dx = m.x + m.vx * LEAD[(this.slaps || m.z < BARE || this.sure) && m.plat < 0 ? 1 : 0] - this.hit.x, dz = m.z + m.vz * LEAD[(this.slaps || m.z < BARE || this.sure) && m.plat < 0 ? 1 : 0] - this.hit.z, d = Math.hypot(dx, dz), mv = Math.min(d, 5 * dt); /* 爪影跟得上走，跟不上跑：第一下看见影子就跑，跑得掉；第二下它会估你往哪跑，要拐弯或急停 */ if (d > 1e-6) { this.hit.x += dx / d * mv; this.hit.z += dz / d * mv; } if (!m.air) this.hit.y = m.y; } this.gaze.x = L(this.gaze.x, this.hit.x, 12); this.gaze.z = L(this.gaze.z, this.hit.z, 12);
      if (this.t >= this.aimT) { this.go('slap'); this.slapT = 0; this.did = false; ev('whoosh', 0.8, this.hit.x, this.hit.y, this.hit.z); }
    } else if (this.st === 'slap') {
      this.aimK = this.t < FALL + 0.4 ? 1 : 1 - clamp((this.t - FALL - 0.4) / 0.2);
      if (!this.did && this.t >= FALL) { this.did = true; this.slaps++; ev('slap', 1, this.hit.x, this.hit.y, this.hit.z); g.slap(this, live && Math.hypot(m.x - this.hit.x, m.z - this.hit.z) < PAW && m.y < this.hit.y + 1.05); }
      if (this.t > FALL + 0.75) { if (this.slaps >= 2 || !live) this.go('down'); else { this.go('look'); this.t = K.rise + this.dur * 0.35; this.sus = 0.45; this.dur = K.look; this.mid = { x: this.hit.x, z: this.hit.z, a: 0.5 }; } this.aimK = 0; }
    } else if (this.st === 'down') {
      this.look = Math.max(0, this.look - dt / K.down); this.sus = Math.max(0, this.sus - dt); if (this.t > K.down) { this.go('walk'); if (this.alert) this.wait = 0; else { this.wait = this.R(...K.gap) * this.lazy; this.pair = this.rnd() < TUNE.pair; const back = this.rnd() < K.turn; if (back) { this.wait = 1.1 + this.rnd() * 0.8; this.tz = clamp(this.z - this.dir * 3, K.zMin, K.zMax); } /* 杀回马枪：刚下去没走两步又抬头 */ else this.pick(m.z); } }
    }
  }
  catch(m) { this.go('catch'); this.open = 0; const d = Math.sign(m.z - this.z); if (d) this.dir = d; this.hit.x = this.side * (TABLE.x + 0.95); this.hit.y = MOUTH; this.hit.z = m.z; }
  stop(ev) { this.go('stop'); this.long = (this.smell || STOP) + (this.first ? 0.7 : 0); this.smell = false; ev('ear', 0.6, this.side * 7, 0.6, this.z); }
  // 目光走的路：从一头扫到另一头，中间往桌子深处探一下再收回来
  path(u) { const K = this.K, M = this.mid || { x: this.side * 3, z: this.z, a: 1 }; u = clamp(u); const s = (ease(u) * 2 - 1) * this.sweep, x0 = this.side * (TABLE.x - 2.2), x1 = this.side * (TABLE.x - K.deep + 1.5), q = Math.sin(u * Math.PI * 2.5 + 0.4) * 0.5 + 0.5; return [M.a < 1 ? M.x + Math.sin(u * 9) * 1.3 * M.a : x0 + (x1 - x0) * q, M.z + s * (K.far - 1.6) * M.a]; }
  // 挡没挡住：猫眼到老鼠头、身子两条线，0 / 0.5 / 1。火锅上热气挡眼，看清要多花几倍时间
  vis(g) {
    const K = this.K, m = g.m; if (this.look < 0.85 || Math.abs(m.z - this.z) > K.far || TABLE.x - m.x * this.side > K.deep) return 0; if (m.cup && m.speed < 0.12 && !m.air) return 0; // 顶着茶杯不动，它就是一只茶杯
    const e = eyeOf(this.side, this.look, this.z, this.dir, this.eye), w = g.world; return ((w.see(e[0], e[1], e[2], m.x, m.y + 0.5, m.z) ? 0.5 : 0) + (w.see(e[0], e[1], e[2], m.x, m.y + 0.26, m.z) ? 0.5 : 0)) * (Math.hypot(m.x - POT.x, m.z - POT.z) < POT.R + POT.lip ? 0.2 : 1);
  }
  nose(m) { return TABLE.x - m.x * this.side < 2.2 && Math.abs(m.z - this.z) < 6 || m.z < BARE; }
  // 看见多少：光斑照到身上才算，照不到就是 0；光斑边上慢一半
  sees(m, vis) { const d = Math.hypot(m.x - this.gaze.x, m.z - this.gaze.z); return d > SPOT_R ? 0 : vis * (d < SPOT_R * 0.75 ? 1 : 0.5); }
}
