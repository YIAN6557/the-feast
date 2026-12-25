// 总控：每一步 1/60 秒，把老鼠、两只猫、陷阱、红汤、茶杯、桃子串起来。只吃「这一步按了什么、镜头朝哪」，吐出状态和事件。
// 一局 = 一条命。同一个种子 + 同一串输入 = 一模一样的结果。输了就新开一局。
import { World, SURF } from './world.js';
import { Mouse, KEY, hard } from './mouse.js';
import { Cat, eyeOf, quiet, GULP, CAMP } from './cats.js';
import { Traps } from './traps.js';
import { TABLE, START, GOAL, CUP, POT, SECTIONS, sectionAt } from './layout.js';
import { rng } from './rng.js';
export const DT = 1 / 60, LOSE_T = 1.6, WIN = { tug: 0.5, hop: 1.0, land: 1.85, cats: 2.08, bonk: 3.0, hit: 0.27, run: 3.28, stop: 5.08, end: 6.95, back: 2.35 }; // tug：往后退着拉绸带；hop：大桃子从塔尖滚下来，在塔身上弹一下；land：落到头上；back：退到离桃塔多远。bonk：两只猫从起跳到滑下去一共多久；hit：其中额头撞上的那一刻
export const RUNSND = { t: 0.6, loud: 0.3, calm: 0.5 }; // 连着跑 t 秒响一声，多响；calm：不跑了，攒着的退得多快（退得慢，一冲一停也占不到便宜）
export const KINDS = ['cat', 'trap', 'basket', 'soup', 'ball', 'fall'];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };

export class Game {
  constructor(bake, seed = 1) {
    this.seed = seed; this.world = new World(bake); this.n = 0; this.t = 0; this.events = []; this.sum = 2166136261; this.m = new Mouse(this.world, START.x, START.z, START.yaw); this.cats = [new Cat('orange', seed), new Cat('black', seed)]; this.traps = new Traps(this.world);
    this.over = null; this.win = null; this.spotted = 0; this.loud = 0; this.near = null; this.cup = { x: CUP.x, z: CUP.z, y: 0, yaw: 0 }; this.pk = 0; this.minZ = START.z; this.far = [START.x, 0, START.yaw]; this.shakes = []; this.brnd = rng(seed ^ 0xb0b); this.bub = 1; this.sunk = this.world.plats.map(() => 0); this.dash = 0; this.runT = 0; this.camp = { x: START.x, z: START.z, t: 0 }; this.sec = 0; this.log = { seed, v: 2, frames: [] };
    this.ev = (name, vol = 1, x, y, z) => { if (typeof x !== 'number') { if (name === 'clink') this.noise(this.m.x, this.m.z, 0.25 + 0.6 * vol); else if (name === 'step_china' && this.m.speed > 2.9) this.noise(this.m.x, this.m.z, 0.3); /* 在盘子上跑，哒哒哒也吵 */ x = this.m.x; y = this.m.y; z = this.m.z; } this.events.push({ t: +this.t.toFixed(4), name, x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), vol: +vol.toFixed(2) }); };
  }
  get done() { return !!(this.over && this.over.t >= LOSE_T || this.win && this.win.t >= WIN.end); }
  get section() { return this.sec; }
  get progress() { return clamp((START.z - this.minZ) / (START.z - GOAL.z - 1)); }
  // 响声：最近的、听得见的那只猫会过去看；很响的话两只都去
  noise(x, z, loud) { this.loud = Math.max(this.loud, clamp(loud)); if (this.over || this.win) return; const R = 3 + 15 * loud, near = this.cats.filter(c => Math.abs(c.z - z) < R).sort((a, b) => Math.hypot(a.side * 7.6 - x, a.z - z) - Math.hypot(b.side * 7.6 - x, b.z - z)); if (near[0]) near[0].hear(x, z, loud); if (loud > 0.85 && near[1]) near[1].hear(x, z, loud); }
  slap(cat, hit) { this.shakes.push(this.t); if (hit) this.lose('cat', { cat: cat.id, x: cat.hit.x, z: cat.hit.z }); else { this.noise(cat.hit.x, cat.hit.z, 0); const m = this.m; if (m.mode === 'play' && !m.air && Math.hypot(m.x - cat.hit.x, m.z - cat.hit.z) < 3) { m.vy = 1.7; m.air = true; m.airT = 0; m.fallY = m.y; } } }
  lose(kind, info = {}) { if (this.over || this.win) return; const m = this.m; this.over = { kind, t: 0, x: m.x, y: m.y, z: m.z, ...info }; m.die(kind); if (kind === 'fall') { m.vy = -3; const c = Math.abs(m.x) > TABLE.x - 0.2 && Math.abs(m.z) < TABLE.z - 1 ? this.cats.find(c => c.side === Math.sign(m.x)) : null; if (c) { c.catch(m); this.over.cat = c.id; } } /* 从两边掉下去：正好掉进那边那只猫的嘴里 */ this.ev(kind === 'cat' || kind === 'ball' ? 'squash' : kind === 'soup' ? 'splash' : 'lose', 1); if (kind !== 'soup') this.shakes.push(this.t); this.ev('lose', 1); }

  step(inp) { this.tick(inp); const m = this.m; for (const v of [m.x, m.y, m.z, m.yaw, this.cats[0].z, this.cats[1].z, this.traps.ball.z]) this.sum = Math.imul(this.sum ^ Math.round(v * 1e8), 16777619) >>> 0; }
  tick(inp) {
    const k = inp.k | 0, m = this.m, w = this.world, ev = this.ev; this.log.frames.push([k, inp.yaw, inp.pitch || 0]); this.n++; this.t = this.n * DT; this.loud = Math.max(0, this.loud - DT * 0.55);
    if ((this.bub -= DT) <= 0) { this.bub = 0.8 + this.brnd() * 1.4; const a = this.brnd() * 6.283, r = 1.4 + Math.sqrt(this.brnd()) * 3.6; ev('bubble', 0.35 + this.brnd() * 0.4, POT.x + Math.cos(a) * r, POT.broth, POT.z + Math.sin(a) * r); }
    w.plats.forEach((p, i) => { const s = p.dy < -p.depth * 0.85 ? 1 : p.dy > -p.depth * 0.3 ? 0 : this.sunk[i]; if (s !== this.sunk[i]) { this.sunk[i] = s; ev('bubble', s ? 0.9 : 0.6, p.x, POT.broth, p.z); } });
    if (this.over) { const O = this.over, t0 = O.t; O.t += DT; if (O.kind === 'fall' && O.cat) { const H = this.cats.find(c => c.id === O.cat).hit, u = clamp(O.t / GULP); m.x = O.x + (H.x - O.x) * u; m.z = O.z + (H.z - O.z) * u; m.y = O.y + (H.y - O.y) * u * (0.35 + 0.65 * u); if (t0 < GULP && O.t >= GULP) { O.eaten = true; ev('squash', 0.9, H.x, H.y, H.z); } } else if (O.kind === 'fall') { const by = Math.abs(m.x) < 9.5 ? TABLE.benchY : TABLE.floorY; m.vy -= 11 * DT; m.y += m.vy * DT; if (m.y <= by) { m.y = by; if (m.vy < -3) { m.squash(-7); ev('squash', 0.8); m.vy *= -0.3; } else m.vy = 0; } } }
    if (this.win) { this.finale(DT); w.tick(DT, -1); return; }
    m.step(k, inp.yaw, DT, ev); w.tick(DT, m.air || m.mode !== 'play' ? -1 : m.plat); this.traps.step(DT, this, ev);
    if (m.mode === 'play' && m.speed > 2.5) this.runT += DT; else if (!m.air) this.runT = 0; // 连着跑了多久
    { const c = this.camp; if (m.mode !== 'play' || m.cup || Math.hypot(m.x - START.x, m.z - START.z) < CAMP.r /* 起步那里不算，让人先看清楚按哪个键 */ || Math.hypot(m.x - c.x, m.z - c.z) > CAMP.r) { c.x = m.x; c.z = m.z; c.t = 0; } else c.t += DT; } // 在一处赖了多久，猫会找过来（cats.js 的 CAMP）
    // 跑有声音：连着跑，每 0.6 秒一声，七个半单位以内的猫会过来看。冲一小下没事；慢慢走没有声音
    if (m.mode === 'play' && !m.air && m.speed > 2.5 && !quiet(m)) { this.dash += DT; if (this.dash >= RUNSND.t) { this.dash -= RUNSND.t; this.noise(m.x, m.z, RUNSND.loud); } } else if (!m.air || m.mode !== 'play') this.dash = Math.max(0, this.dash - DT * RUNSND.calm);
    if (m.mode === 'play') {
      if (m.z < this.minZ) { this.minZ = m.z; this.far = [m.x, m.air ? Math.max(0, this.world.topAt(m.x, m.z)) : m.y, m.yaw]; } const s = sectionAt(m.z); if (s !== this.sec && s > this.sec) { this.sec = s; ev('section', 0.5); }
      if (!m.air && m.surf === SURF.broth) this.lose('soup'); else if (m.y < -0.9) this.lose('fall');
    }
    // E：茶杯、绸带
    const press = (k & KEY.grab) && !(this.pk & KEY.grab); this.pk = k; this.near = null;
    if (m.mode === 'play' && !m.air) {
      const c = this.cup, atGoal = Math.hypot(m.x - GOAL.x, m.z - GOAL.z) < GOAL.grab + (m.cup ? 0.25 : 0);
      if (atGoal) { this.near = 'ribbon'; if (press) { if (m.cup) { this.dropCup(ev); c.x = m.x + 1.35; c.z = m.z - 0.1; } { const a = clamp(Math.atan2(m.x - GOAL.x, m.z - GOAL.z), -0.35, 0.35); this.win = { t: 0, x0: m.x, z0: m.z, x: GOAL.x + Math.sin(a) * WIN.back, z: GOAL.z + Math.cos(a) * WIN.back, time: this.t }; } m.mode = 'script'; m.vx = m.vz = 0; this.peach = { x: GOAL.x, y: GOAL.h + GOAL.pile, z: GOAL.z, on: false, roll: 0 }; ev('ribbon', 1); return; } }
      else if (m.cup) { if (press) this.dropCup(ev); }
      else if (Math.hypot(m.x - c.x, m.z - c.z) < 0.95) { this.near = 'cup'; if (press) { m.cup = true; m.x = c.x; m.z = c.z; m.vx = m.vz = 0; ev('cup_on', 0.8); } }
      if (m.cup) { c.x = m.x; c.z = m.z; c.yaw = m.yaw; }
    }
    for (const c of this.cats) c.step(DT, this, ev);
  }
  dropCup(ev) { const m = this.m, c = this.cup; m.cup = false; c.x = m.x + Math.sin(m.yaw) * 0.75; c.z = m.z + Math.cos(m.yaw) * 0.75; ev('cup_off', 0.8); }

  // 赢了：拉绸带 → 桃子滚下来落在头上 → 两只猫从两边扑过来头撞头 → 老鼠顶着桃子从中间溜走
  finale(dt) {
    const W = this.win, m = this.m, ev = this.ev, P = this.peach, t0 = W.t; W.t += dt; const t = W.t, at = s => t0 < s && t >= s; m.sqv += (-m.sq * 190 - m.sqv * 15) * dt; m.sq = clamp(m.sq + m.sqv * dt, -0.45, 0.35);
    const sx = W.x, sz = W.z, face = Math.atan2(-(GOAL.x - sx), -(GOAL.z - sz)); W.sp = 0;
    if (t < WIN.land) { const d = Math.atan2(Math.sin(face - m.yaw), Math.cos(face - m.yaw)); m.yaw += d * Math.min(1, dt * 12); }
    if (t < WIN.tug + 0.1) { const u = ease(t / WIN.tug), x = W.x0 + (sx - W.x0) * u, z = W.z0 + (sz - W.z0) * u; m.phase -= Math.hypot(x - m.x, z - m.z) / 0.5; m.x = x; m.z = z; } // 咬着绸带往后退
    if (at(WIN.tug)) ev('peach_drop', 0.8, GOAL.x, GOAL.h + GOAL.pile, GOAL.z);
    if (t >= WIN.tug && t < WIN.land) { // 两段抛物线：塔尖 → 塔身上弹一下 → 老鼠头上
      const top = GOAL.h + GOAL.pile, mid = GOAL.h + 1.9, dx = (sx - GOAL.x) / WIN.back, dz = (sz - GOAL.z) / WIN.back, g = 19, one = t < WIN.hop, t1 = one ? t - WIN.tug : t - WIN.hop, T = one ? WIN.hop - WIN.tug : WIN.land - WIN.hop, a = one ? [0, top] : [1.0, mid], b = one ? [1.0, mid] : [WIN.back, 0.6], u = t1 / T, d = a[0] + (b[0] - a[0]) * (one ? u * u : u), v = (b[1] - a[1] + g * T * T / 2) / T;
      P.x = GOAL.x + dx * d; P.z = GOAL.z + dz * d; P.y = a[1] + v * t1 - g * t1 * t1 / 2; P.roll = clamp((t - WIN.tug) / (WIN.land - WIN.tug)) * 4 * Math.PI;
    }
    if (at(WIN.hop)) ev('land', 0.5, P.x, P.y, P.z);
    if (at(WIN.land)) { P.on = true; m.squash(-7); ev('land', 1); ev('grab', 1); }
    if (t >= WIN.land) { const u = clamp((t - WIN.land - 0.1) / 0.35); m.yaw = face + Math.PI * ease(u); }
    // 两只猫：先贴着桌边跑到跟前，再同时跳上来
    for (const c of this.cats) { const tz = sz + 1.5; if (c.st !== 'bonk') { c.look = Math.max(0, c.look - dt * 3); c.st = 'walk'; const v = clamp((tz - c.z) / Math.max(0.12, WIN.cats - t), -22, 22); c.v = v; c.z += v * dt; if (Math.abs(v) > 0.2) c.dir = Math.sign(v); if (t >= WIN.cats) { c.st = 'bonk'; c.t = 0; c.z = tz; c.v = 0; if (c.id === 'orange') ev('meow', 1, 0, 1, tz); } } else { c.t += dt; c.bonk = clamp(c.t / WIN.bonk); } }
    if (at(WIN.cats + WIN.bonk * WIN.hit)) { ev('bonk', 1, 0, 1.4, sz + 1.5); this.shakes.push(this.t); m.vy = 1.6; W.hop = 1; }
    if (W.hop) { m.vy -= 11 * dt; m.y = Math.max(0, m.y + m.vy * dt); if (m.y <= 0 && m.vy < 0) W.hop = 0; }
    if (t > WIN.run) { const v = 2.4 * ease((t - WIN.run) / 0.4) * (1 - ease((t - WIN.stop) / 0.45)); W.sp = v; m.vz = v; m.z += v * dt; m.x += (0 - m.x) * Math.min(1, dt * 1.5); m.phase += v * dt / 0.7; m.yaw = Math.PI; } else m.vz = 0;
    if (P.on) { P.x = m.x; P.z = m.z; P.y = m.y + 0.6; }
    if (at(WIN.land + 0.5)) ev('win', 1);
  }
  hash() { const m = this.m, f = v => v.toFixed(9); return [this.n, f(m.x), f(m.y), f(m.z), f(m.yaw), this.over ? this.over.kind : this.win ? 'win' : '-', this.events.length, this.sum].join('|'); }
}
