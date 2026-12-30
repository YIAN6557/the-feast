// 自动玩。按的是和人一样的键。kind：
//   clean  熟手：认得路、会躲猫、会冲盖子
//   dumb   笨一点：反应慢 0.35 秒、走不直、不知道猫什么时候抬头、有的陷阱没看见、跳得不准（量难度用）
//   greedy 和 dumb 同样的反应、路线和失误，顺路偷，背着绕去篮子，猫盯上就扔
//   newbie 新手：反应 0.6 秒，七成时间在跑，不认路、只往前（只看得见 6 个单位以内的路），看到提示才会躲（以后四次里躲三次），
//          没吃过亏的陷阱四成看得出来，死在哪种上，以后那种八成半看得出来；跳得不准。和真人一样只有八个方向键，手指每秒换 12 次；一半人不会转镜头，一半人会慢慢转。要给它 mem（记得上几局学会了什么）和 coach（banner.js 的 Coach，画面上的提示）
//   crawl  认得路，但是全程蹲着爬，从不停下（量「一直蹲」是不是太占便宜用）
// 蹲：熟手都会；笨的四成会，常常蹲得晚、起来得早；新手看到「按住 C 躲」以后六成学会。离猫近蹲着没用：会蹲的都懂，去找真能挡住的，没有就往远处走；新手被闻到一次，或者看到「离猫远一点」以后才懂
//   die:cat / die:trap / die:basket / die:soup / die:ball / die:fall   专门去演那一种输法，三条命都这么用；没得演了（麻球只有一个）就走下桌子
import { KEY, G } from './mouse.js';
import { sight, nearAt, KIND, STOP, TRACK } from './cats.js';
import { PLATS, POT, STEP, RICE, BRIDGE, CUP, GOAL, SNAPS, LIDS, FOREST, LANE, BARE } from './layout.js';
import { BRIDGE_LINE } from './world.js';
import { TRAY } from './turntable.js';
import { local, SNAP } from './traps.js';
import { rng } from './rng.js';
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }, r4 = v => Math.round(v * 1e4) / 1e4, clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ———— 认路：把桌面分成 0.1 的小格，走得过去的连起来（每份高度图只算一次）————
const C = 0.1, NX = 140, NZ = 800, X0 = -7, Z0 = -40; let NAV = null;
export function nav(w) {
  if (NAV && NAV.top === w.top) return NAV; const ok = new Uint8Array(NX * NZ), cl = new Float32Array(NX * NZ).fill(9), q = []; const sv = w.solids; w.solids = [];
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C, k = j * NX + i; if (Math.abs(x) < 6.85 && Math.abs(z) < 39.8 && !w.blocked(x, z, 0) && w.smoothTop(x, z) < 0.24) ok[k] = 1; else { cl[k] = 0; q.push(k); } }
  w.solids = sv; for (let h = 0; h < q.length; h++) { const k = q[h], i = k % NX, j = (k / NX) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue; const n = v * NX + u, d = cl[k] + C; if (d < cl[n] - 1e-6 && d < 0.7) { cl[n] = d; q.push(n); } } }
  return NAV = { top: w.top, ok, cl };
}
const cellOf = (x, z) => [clamp(Math.floor((x - X0) / C), 0, NX - 1), clamp(Math.floor((z - Z0) / C), 0, NZ - 1)], at = k => [X0 + (k % NX + 0.5) * C, Z0 + (((k / NX) | 0) + 0.5) * C];
// A*。cost(x,z) 是这一格额外的代价（Infinity = 不走）
export function route(N, x0, z0, x1, z1, cost) {
  let [i0, j0] = cellOf(x0, z0), [i1, j1] = cellOf(x1, z1), s = j0 * NX + i0, e = j1 * NX + i1; const near = k => { if (N.ok[k]) return k; const i = k % NX, j = (k / NX) | 0; for (let r = 1; r < 12; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < NX && v < NZ && N.ok[v * NX + u]) return v * NX + u; } return k; }; s = near(s); e = near(e);
  const g = new Float32Array(NX * NZ).fill(Infinity), from = new Int32Array(NX * NZ).fill(-1), done = new Uint8Array(NX * NZ), H = [], F = []; const push = (k, f) => { let i = H.length; H.push(k); F.push(f); while (i > 0) { const p = (i - 1) >> 1; if (F[p] <= F[i]) break; [H[p], H[i]] = [H[i], H[p]]; [F[p], F[i]] = [F[i], F[p]]; i = p; } }, pop = () => { const t = H[0], l = H.pop(), f = F.pop(); if (H.length) { H[0] = l; F[0] = f; let i = 0; for (; ;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && F[c + 1] < F[c]) c++; if (F[i] <= F[c]) break; [H[c], H[i]] = [H[i], H[c]]; [F[c], F[i]] = [F[i], F[c]]; i = c; } } return t; };
  const ei = e % NX, ej = (e / NX) | 0, h = k => Math.hypot(k % NX - ei, ((k / NX) | 0) - ej) * C; g[s] = 0; push(s, h(s)); while (H.length) { const k = pop(); if (done[k]) continue; done[k] = 1; if (k === e) break; const i = k % NX, j = (k / NX) | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= NX || v >= NZ) continue; const n = v * NX + u; if (!N.ok[n] || done[n]) continue; const c = cost ? cost(X0 + (u + 0.5) * C, Z0 + (v + 0.5) * C) : 0; if (c === Infinity) continue; const d = g[k] + Math.hypot(a, b) * C * (1 + c + (N.cl[n] < 0.22 ? 1.6 : N.cl[n] < 0.35 ? 0.4 : 0)); if (d < g[n]) { g[n] = d; from[n] = k; push(n, d + h(n)); } } }
  if (from[e] < 0 && s !== e) return null; const P = []; for (let k = e; k >= 0; k = from[k]) P.push(at(k)); P.reverse();
  // 拉直：能直接走到的就不拐
  const free = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 0.08); for (let i = 1; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, [u, v] = cellOf(x, z), k = v * NX + u; if (!N.ok[k] || N.cl[k] < 0.15 || cost && cost(x, z) > 0.6) return false; } return true; }, out = [P[0]]; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 45); while (j > i + 1 && !free(P[i], P[j])) j--; out.push(P[j]); i = j; } return out;
}

export class Bot {
  constructor(g, { kind = 'clean', turn, mem = {}, coach = null } = {}) {
    if (kind === 'greedy') this.loot = { tried: new Set(), cooldown: 0 };
    this.g = g; this.kind = kind; const NB = this.nb = kind === 'newbie', D = this.dumb = NB || kind === 'dumb' || !!this.loot; this.mem = mem; this.coach = coach; this.lag = NB ? 36 : D ? 21 : 0; this.knows = k => !!mem.ok?.[k]; this.nd = 0; this.R = rng(g.seed ^ 0xd00d); this.die = kind.startsWith('die:') ? kind.slice(4) : null; this.yaw = g.m.yaw; this.vy = 0; this.pitch = 0; this.maxTurn = turn || (D ? 2.4 : 1.7); this.N = nav(g.world); this.path = null; this.pi = 0; this.t = 0; this.hist = []; this.hide = null; this.wait = 0; this.drift = 0; this.dv = 0; this.held = false; this.press = 0; this.q = []; this.n = 0; this.stuck = 0; this.lx = g.m.x; this.lz = g.m.z;
    this.bk = 0; this.seenSnap = SNAPS.map(() => !D || this.R() < 0.72); this.lidMode = LIDS.map(() => D ? (this.R() < 0.45 ? 'run' : this.R() < 0.55 ? 'around' : 'walk') : 'run'); this.side = this.R() < 0.5 ? 0 : 1; this.lane = D && this.R() < 0.4 ? 0.25 : 3; this.brave = D ? 0.5 : 0; this.miss = 0.9; this.useCup = !D || this.R() < 0.6; this.shy = !D || this.R() < 0.7; /* 七成的新手看见猫在旁边就不跑了 */ this.potSkip = D && this.R() < 0.3; this.ducky = !D || !NB && rng(g.seed ^ 0xdc)() < 0.4; this.D = rng(g.seed ^ 0xd1c); this.low = kind === 'crawl'; if (this.low) { this.potSkip = true; this.useCup = false; }
    if (NB) { const K = this.knows, r = () => this.R(), soup = mem.soup || 0, B = mem.burnt ||= {}; this.seenSnap = SNAPS.map(() => r() < (B.trap ? 0.85 : 0.4)); this.lidMode = LIDS.map(() => this.lidWay(r())); this.lane = r() < 0.5 ? 0.25 : 1.5; this.miss = 1; this.useCup = r() < (K('cup') ? 0.75 : 0.35); this.potSkip = r() < Math.min(0.75, 0.4 + 0.15 * soup); this.go = { on: true, t: 1 + r() * 2 }; this.been = []; }
    this.plan();
    if (g.log.turn && !this.die) this.resync();
  }
  // 盖子怎么过：吃过一次亏的，多半冲过去
  lidWay(q) { return this.mem.burnt.basket ? q < 0.7 ? 'run' : q < 0.9 ? 'around' : 'walk' : q < 0.3 ? 'run' : q < 0.6 ? 'around' : 'walk'; }
  // 新手掉了一条命：死在哪种陷阱上，以后就懂躲那种（这一局剩下的也算）；蹲着被闻到过，就懂离猫近蹲着没用
  burn({ kind, why }) { const B = this.mem.burnt; if (why === 'smell') this.mem.smell = 1; if (B[kind] || kind !== 'trap' && kind !== 'basket') return; B[kind] = 1; if (kind === 'trap') this.seenSnap = this.seenSnap.map(s => s || this.D() < 0.75); else this.lidMode = this.lidMode.map(() => this.lidWay(this.D())); this.repath = true; }
  // 一整局的步骤
  plan() {
    const r = this.side, hops = r ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11], P = i => ({ jump: [PLATS[i].x, PLATS[i].z], y: POT.broth + PLATS[i].up, run: 1, plat: 1 }), B = BRIDGE;
    const pot = [{ nav: [0, 9.35] }, { calm: 6 }, { jump: [STEP[0].x, STEP[0].z + 0.1], y: STEP[0].h }, { jump: [0, POT.z + POT.R + 0.24], y: POT.H }, ...hops.map(P), { jump: [B.a[0] + 0.12, B.a[2] - 0.35], y: 1.2 }, { go: [B.b[0] - 0.12, B.b[2] + 0.4], r: 0.3, stick: 1 }];
    const rice = [{ go: [2.0, -8.3], r: 0.35 }, { go: [2.15, -9.75], r: 0.3, run: 1 }, { go: [2.05, -11.6], r: 0.4, run: 1 }, { go: [2.0, -13.0], r: 0.4, run: 1 }, { go: [1.5, -14.1], r: 0.5, run: 1 }, { go: [0.7, -15.3], r: 0.45, run: 1 }, { go: [0, -16.3], r: 0.3, run: 1 }, { go: [0, -18.6], r: 0.4, run: 1 }];
    const lane = [{ nav: [(r ? 1 : -1) * 6.2, 8.6] }, { calm: 6 }, { nav: [(r ? 1 : -1) * 6.35, -4.9], run: 1 }, { nav: [0, -18.6], run: 1 }], last = [{ nav: [CUP.x, CUP.z + 0.62] }, ...(this.useCup ? [{ go: [CUP.x, CUP.z + 0.3], r: 0.55 }, { grab: 'cup' }, { cup: [GOAL.x, GOAL.z + 1.15] }] : [{ calm: 6 }, { nav: [GOAL.x, GOAL.z + 1.1], run: 1 }]), { grab: 'win' }];
    this.q = [...(this.potSkip ? lane : [...pot, ...rice]), ...last]; const d = this.die; if (this.nb) { const no = L => L.filter(s => !s.calm); this.q = [{ fwd: 9.6 }, ...no(this.potSkip ? lane.slice(0, 3) : [...pot, ...rice]), { fwd: CUP.z + 1.2 }, ...no(last)]; }
    if (d === 'trap') this.q = [{ nav: [SNAPS[0].x, SNAPS[0].z + 1.3] }, { go: [SNAPS[0].x, SNAPS[0].z + 0.2], r: 0.1 }, { hold: 9 }]; if (d === 'basket') this.q = [{ nav: [0, LIDS[0].z + 1.4] }, { go: [0, LIDS[0].z + 0.1], r: 0.15 }, { hold: 9 }];
    if (d === 'soup') this.q = [...pot.slice(0, 5), { hold: 9 }]; if (d === 'ball') this.q = [...pot, ...rice.slice(0, 3), { go: [1.35, -14.25], r: 0.25 }, { hold: 9 }]; if (d === 'fall') this.q = [{ nav: [-6.4, 28.5] }, { go: [-7.6, 27.4], r: 0.05, run: 1 }]; if (d === 'cat') this.q = [{ nav: [-5.9, 28.4] }, { hold: 40 }]; this.i = 0;
  }
  // 掉了一条命、放回来了：从放回来的地方接着走
  resync() {
    this.aboard = this.stillTray = this.cupRead = this.ribbonRead = 0;
    if (this.nb && this.g.deaths.at(-1)?.why === 'bare') this.saidCup = false;
    if (this.loot) this.loot.chase = null;
    const g = this.g, m = g.m, T = g.traps, D = this.die, n = g.deaths.length, on = (o, r) => Math.hypot(m.x - o.x, m.z - o.z) < r; this.path = this.hide = this.err = this.from = this.dodge = this.turn2 = this.aimAt = null; this.repath = true; this.held = this.froze = false; this.tid = ''; this.skip = this.wait = this.t = this.stuck = this.press = this.pause = 0; this.been = [];
    if (D) { const s = D === 'trap' && T.snaps.find((s, i) => i < 3 && s.t < 0), l = D === 'basket' && T.lids.find(l => l.st !== 'down'); this.i = 0; if (s) this.q = [{ nav: [s.x, s.z + 1.3] }, { go: [s.x, s.z + 0.2], r: 0.1 }, { hold: 9 }]; else if (l) this.q = [{ nav: [l.x, l.z + 1.4] }, { go: [l.x, l.z + 0.1], r: 0.15 }, { hold: 9 }]; else if (D === 'soup' && m.plat >= 0) this.q = [{ hold: 9, moveOnce: true }]; else if (D !== 'cat' && D !== 'soup') { const e = m.x < 0 ? -1 : 1; this.q = [{ nav: [e * 6.3, m.z] }, { go: [e * 7.6, m.z], r: 0.05, run: 1 }]; } void n; return; }
    const find = f => this.q.findIndex(f), z = m.z; let i = -1; if (m.plat >= 0) { const p = PLATS[m.plat]; i = find(s => s.plat && s.jump[0] === p.x && s.jump[1] === p.z); if (i >= 0) i++; } else if (on(STEP[0], STEP[0].r) && m.y > 0.3) i = find(s => s.jump && s.jump[1] === POT.z + POT.R + 0.24); else if (on(RICE, RICE.R) && m.y > 0.5) i = find(s => s.go && !s.stick && s.go[1] < z - 0.4 && s.go[1] > -19);
    if (i < 0 && !this.potSkip && z < POT.z + POT.R && z > -18) { this.potSkip = true; this.plan(); } // 掉在锅后面的桌布上：改走旁边
    if (i < 0 && z < CUP.z + 2) i = find(s => s.nav && s.nav[0] === CUP.x); if (i < 0) i = find(s => (s.nav && s.nav[1] < z - 0.3 || s.fwd !== undefined && s.fwd < z - 0.3)); if (i >= 0) this.i = i;
  }
  // 看到的猫：笨机器人看到的是 0.35 秒以前的样子
  cats() { return this.hist.length > this.lag ? this.hist[0] : this.hist[this.hist.length - 1]; }
  threat() { const m = this.g.m; return this.cats().filter(c => (c.st === 'stop' || c.st === 'look' || c.st === 'aim' || c.st === 'slap') && Math.abs(c.z - m.z) < KIND[c.id].far + 1.5); }
  get wise() { return !this.nb || !!this.mem.smell; } // 懂不懂「离猫近，蹲着没用」
  hiddenAt(x, z, y, list, low) { for (const c of list) { const K = KIND[c.id]; if (Math.abs(z - c.z) > K.far + 0.2 || 7 - x * c.side > K.deep + 0.2) continue; if (sight(this.g.world, c, 1, x, y, z, low ? 1 : 0, this.wise ? undefined : 0)) return false; } return true; } // 还不懂的，以为蹲着到哪都管用
  // 找最近的藏身处：从脚下一圈圈往外找，走得到、猫看不见。会蹲的：蹲下才藏得住的矮东西也算
  // far：不找挡的，找离猫够远、蹲着管用的地方
  findHide(list, far) {
    const here = (x, z) => far ? list.every(c => nearAt(c, x, z) < 0.2) : this.hiddenAt(x, z, 0, list) || this.ducky && this.hiddenAt(x, z, 0, list, 1);
    const m = this.g.m, N = this.N, [i0, j0] = cellOf(m.x, m.z), s = j0 * NX + i0, d = new Map([[s, 0]]), q = [s]; let n = 0; for (let h = 0; h < q.length && n < 9000; h++, n++) { const k = q[h], D = d.get(k), [x, z] = at(k); if (N.ok[k] && N.cl[k] > 0.1 && this.cost(x, z) < (this.dumb ? 50 : 1) && here(x, z) && (this.dumb || here(x + 0.1, z) && here(x - 0.1, z))) { const L = this.dumb ? 0.12 : 0; return [x + (this.R() - 0.5) * L, z + (this.R() - 0.5) * L, D]; } if (D > 4.2) break; const i = k % NX, j = (k / NX) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, e = v * NX + u; if (u < 0 || v < 0 || u >= NX || v >= NZ || !N.ok[e] || d.has(e) || this.cost(at(e)[0], at(e)[1]) > 50) continue; d.set(e, D + C); q.push(e); } } return null;
  }
  cost(x, z) {
    let c = Math.abs(x) > LANE ? this.lane : 0; SNAPS.forEach((s, i) => { if (!this.seenSnap[i] || this.g.traps.snaps[i].t >= 0) return; const [px, pz] = local(s, x, z); if (Math.abs(px) < SNAP.w + 0.17 && Math.abs(pz) < SNAP.l + 0.16) c = 99; });
    LIDS.forEach((l, i) => { const st = this.g.traps.lids[i].st, d = Math.hypot(x - l.x, z - l.z); if (d < l.R + 0.2) { if (st !== 'up' || this.lidMode[i] === 'around') c = 99; else if ((x - l.x) * l.side < 0.12 || (x - l.x) * l.side > 0.62) c = Math.max(c, 30); else c = Math.max(c, 1); } }); { const b = this.g.traps.ball; if (b.st === 'stuck' && Math.hypot(x - b.x, z - b.z) < 0.94) c = 99; } /* 麻球卡住了，那条缝就过不去了 */ if (Math.hypot(x - FOREST.x, z - FOREST.z) < FOREST.R) c += 0.5; return c;
  }
  turnTo(want, dt = 1 / 60) { const v = want === null ? 0 : clamp(wrap(want - this.yaw) * 3.2, -this.maxTurn, this.maxTurn); this.vy += clamp(v - this.vy, -7 * dt, 7 * dt); this.yaw = wrap(this.yaw + this.vy * dt); }
  dirKey(o) { const s = Math.round(o / (Math.PI / 4)); return [1, 1 | 4, 4, 4 | 2, 2, 2 | 8, 8, 8 | 1][(s + 8) % 8]; }
  toward(x, z, run) { const m = this.g.m, a = Math.atan2(-(x - m.x), -(z - m.z)); return this.dirKey(wrap(a - this.yaw)) | (run ? KEY.run : 0); }
  // 沿着路线走一步
  follow(x, z, run, slack = 0.22) {
    const m = this.g.m, key = `${x.toFixed(1)},${z.toFixed(1)}`; if (!this.path || this.pkey !== key || this.repath) { this.path = route(this.N, m.x, m.z, x, z, (a, b) => { const c = this.cost(a, b); return c > 50 ? Infinity : c; }) || route(this.N, m.x, m.z, x, z, null); this.pkey = key; this.pi = 1; this.repath = false; if (!this.path) { this.repath = this.n % 40 === 0; return { k: this.toward(x, z, 0) | (this.n % 90 < 4 ? KEY.jump : 0), done: false }; } }
    const P = this.path; while (this.pi < P.length - 1 && Math.hypot(P[this.pi][0] - m.x, P[this.pi][1] - m.z) < slack) this.pi++; const q = P[Math.min(this.pi, P.length - 1)], d = Math.hypot(q[0] - m.x, q[1] - m.z), last = this.pi >= P.length - 1; if (last && d < 0.2) return { k: 0, done: true };
    let ax = q[0] - m.x, az = q[1] - m.z; if (this.dumb) { const n = Math.hypot(ax, az) || 1, o = this.drift * Math.min(1, d); ax += -az / n * o; az += ax / n * o; } // 走不直
    let left = 1.6, X = m.x, Z = m.z; for (let i = this.pi; i < P.length && left > 0; i++) { const e = Math.hypot(P[i][0] - X, P[i][1] - Z); if (e >= left) { X += (P[i][0] - X) * left / e; Z += (P[i][1] - Z) * left / e; left = 0; } else { left -= e; X = P[i][0]; Z = P[i][1]; } } this.turnTo(Math.hypot(X - m.x, Z - m.z) < 0.3 ? null : Math.atan2(-(X - m.x), -(Z - m.z))); this.turned = true; return { k: this.toward(m.x + ax, m.z + az, run), done: false };
  }
  // 蹲：笨的反应慢，蹲晚一点，偶尔提前站起来
  crouch(on) { if (!on) { this.dk = null; return 0; } const n = this.n; if (!this.dk) this.dk = this.dumb ? [n + this.D() * 42, this.D() < 0.35 ? n + 60 + this.D() * 90 : 1e9] : [n, 1e9]; return n >= this.dk[0] && n < this.dk[1] ? KEY.duck : 0; }
  step() {
    const g = this.g, m = g.m; this.n++; this.t += 1 / 60; this.hist.push(g.cats.map(c => ({ id: c.id, side: c.side, z: c.z, dir: c.dir, st: c.st, t: c.t, look: c.look, hx: c.hit.x, hz: c.hit.z, n: c.slaps, sus: c.sus, eye: c.lamp ? c.lamp.k !== 'idle' : null }))); while (this.hist.length > this.lag + 1) this.hist.shift(); if (this.nb) { if (g.deaths.length > this.nd) this.burn(g.deaths[this.nd++]); this.learn(); } if (g.backs !== this.bk) { this.bk = g.backs; this.resync(); }
    this.dv += ((this.R() - 0.5) * 9 - this.drift * 2.2 - this.dv * 1.6) / 60; this.drift = clamp(this.drift + this.dv / 60 * 3, -0.42, 0.42); this.turned = false; this.wantLow = false; let k = this.think(); if (this.loot) k = this.interact(k); if (!this.wantLow) this.crouch(false); if (this.low && !this.g.near) k = (k & ~KEY.run) | KEY.duck; if (!this.turned) this.turnTo(null); return this.nb ? this.fingers(k) : { k, yaw: r4(this.yaw), pitch: 0 };
  }
  // 路过也能边走边拿。看猫仍有 0.35 秒反应时间，不读未来的落爪位置。
  interact(k) {
    const g = this.g, m = g.m, L = this.loot;
    if ((k & KEY.grab) || (g.pk & KEY.grab) || !g.action) return k;
    if (g.action === 'steal' || g.action === 'bank') return k | KEY.grab;
    if (g.action !== 'throw' || this.n < L.cooldown || m.ghost > 0) return k;
    const alarm = this.threat().some(c => (c.st === 'stop' || c.st === 'look')
      && (c.sus > 0 || Math.hypot(c.side * 6 - m.x, c.z - m.z) < 4));
    if (alarm) { L.cooldown = this.n + 180; return k | KEY.grab; }
    return k;
  }
  // 只在桌面绕路。跳锅、走筷子、躲猫时照原计划，不为一碟菜掉头重走一关。
  detour() {
    const { m, snacks: S } = this.g, L = this.loot;
    if (m.air || m.cup || m.y > 0.35) return;
    const dist = p => Math.hypot(p.x - m.x, p.z - m.z);
    const available = p => p.st === 'table' || p.st === 'loose';
    let p = L.chase;
    if (p && (L.bank ? !m.load : m.load === 3 || !available(p))) p = L.chase = null;
    if (!p) {
      // 篮子在桌沿外，走到内侧伸手够得到的位置。
      p = m.load && S.banks.find(b => !L.tried.has(b) && m.z - b.z < 2.2 && m.z - b.z > -1.1);
      L.bank = !!p;
      if (!p && m.load < 3) {
        for (const it of S.items) {
          if (!available(it) || L.tried.has(it) || it.z > m.z + 0.6 || it.y > 0.35 || dist(it) > 4) continue;
          if (!p || dist(it) < dist(p)) p = it;
        }
      }
      if (!p) return;
      L.chase = p; L.tried.add(p); L.until = this.n + 60 * (3 + dist(p));
    }
    const walk = this.follow(clamp(p.x, -6.35, 6.35), p.z, L.bank || dist(p) > 2);
    if (walk.done || this.n > L.until) { L.chase = null; return 0; }
    return walk.k;
  }
  // 新手的手：想走的方向换成最近的那个方向键；镜头要么不动，要么慢慢转过去
  fingers(k) {
    if (this.eye === undefined) { this.eye = this.g.m.yaw; this.pan = this.D() < 0.5 ? 0 : 0.025; this.hand = 0; }
    const n = this.n; if ((k & KEY.jump) && n % 5 !== 1) this.hand |= KEY.jump; else if (n % 5 === 1 || (k & KEY.jump)) { const f = (k & 1 ? 1 : 0) - (k & 2 ? 1 : 0), s = (k & 8 ? 1 : 0) - (k & 4 ? 1 : 0); this.hand = k & ~15; if (f || s) this.hand |= this.dirKey(wrap(Math.atan2(-s, f) + this.yaw - this.eye)); }
    this.eye = wrap(this.eye + clamp(wrap(this.yaw - this.eye), -this.pan, this.pan)); return { k: this.hand, yaw: r4(this.eye), pitch: 0 };
  }
  // 新手看画面上的提示：出来 0.6 秒以后才读懂
  learn() {
    const G = this.go; if ((G.t -= 1 / 60) <= 0) { G.on = !G.on; G.t = G.on ? 1.6 + this.R() * 2.6 : 0.7 + this.R() * 1.1; } // 七成时间在跑
    if (this.coach?.duck || this.knows('duck')) { this.duckT = (this.duckT || 0) + 1 / 60; if (this.duckT > 0.6 && this.saidDuck === undefined) { this.saidDuck = this.D() < 0.6; this.ducky = this.saidDuck; if (this.ducky) { this.tid = ''; this.hide = null; } } } const c = this.coach?.cur; if (!c) { this.readT = 0; return; } this.readT = this.reads === c.k ? (this.readT || 0) + 1 / 60 : 0; this.reads = c.k; if (this.readT < 0.6) return;
    if (c.k === 'freeze' && this.g.tray) this.mem.ride = true;
    if ((c.k === 'hide' || c.k === 'away') && !c.ok) { this.told = true; this.skip = 0; } if (c.k === 'away' && !this.mem.smell) { this.mem.smell = 1; this.tid = ''; this.hide = null; } if (c.k === 'cup' && !this.useCup && !this.saidCup) { this.saidCup = true; if (this.R() < 0.6) { this.useCup = true; const i = this.i; this.plan(); this.i = Math.min(i, this.q.findIndex(s => s.fwd === CUP.z + 1.2)); } }
  }
  // 不认路：只看得见身边 6 个单位，挑走得到的、最靠前的地方；前面是死路就换个没去过的地方试
  ahead() {
    const m = this.g.m, N = this.N, [i0, j0] = cellOf(m.x, m.z), s = j0 * NX + i0, seen = new Set([s]), q = [s]; let best = null, bs = 1e9; for (let h = 0; h < q.length; h++) { const k = q[h], [x, z] = at(k); if (Math.hypot(x - m.x, z - m.z) > 6) continue; if (N.cl[k] > 0.18) { const old = this.been.reduce((a, b) => a + Math.max(0, 1.6 - Math.hypot(b[0] - x, b[1] - z)), 0), v = (z - m.z) + 0.25 * Math.abs(x - m.x) + 2.2 * old + (Math.abs(x) > LANE ? this.lane : 0); if (v < bs) { bs = v; best = [x, z]; } } const i = k % NX, j = (k / NX) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, e = v * NX + u; if (u < 0 || v < 0 || u >= NX || v >= NZ || !N.ok[e] || seen.has(e) || this.cost(at(e)[0], at(e)[1]) > 50) continue; seen.add(e); q.push(e); } }
    return best;
  }
  next() { this.i++; this.t = 0; this.held = false; this.wait = 0; this.from = null; return 0; }
  // 两版同样读「顶上茶杯」。没听教练的不会因按钮再抽一次，没见过教练的沿用六成采纳率。
  // 看见按钮先松手，读满 0.6 秒才按。仍经 fingers 每五帧采样，错过了要重新读。
  readCup() {
    const g = this.g;
    if (g.near !== 'cup') { this.cupRead = 0; return; }
    if (!this.useCup && this.saidCup) return;
    this.cupRead = (this.cupRead || 0) + 1;
    if (this.cupRead < this.lag) return 0;
    if (!this.useCup) {
      this.saidCup = true;
      if (this.R() >= .6) return;
      this.useCup = true;
      this.plan();
    }
    this.i = this.q.findIndex(s => s.grab === 'cup');
    this.press = 0;
    return g.pk & KEY.grab ? 0 : KEY.grab;
  }
  // 认出金边才松方向键。看盘沿是否停下、红绸离自己有多远，不预知哪一停能拉。
  // 认字新手看完提示才知道可以搭车。怕猫的宁可再等一程，心急的在猫低头时就走。
  rideCup() {
    const { m, tray } = this.g;
    if (!m.cup || !tray?.on) { this.aboard = this.stillTray = 0; return false; }
    if (this.nb && !this.mem.ride) return false;
    const lag = this.lag || 8;
    // 提前瞄好盘沿内一小步，照旧用八个方向键。猫在上盘时抬头也会停。
    if (!this.aboard && Math.hypot(m.x - TRAY.x, m.z - TRAY.z) > TRAY.r - .2 && m.speed > .12) return false;
    this.aboard = (this.aboard || 0) + 1;
    this.stillTray = tray.moving ? 0 : (this.stillTray || 0) + 1;
    const close = Math.hypot(m.x - GOAL.x, m.z - GOAL.z) < 3;
    // 上次没赶上就改为停稳便往前挪，避免一直坐在内圈。
    return this.stillTray < lag || (!close && this.shy && this.aboard < 18 * 60);
  }
  think() {
    const g = this.g, m = g.m, s = this.q[this.i]; if (!s || m.mode !== 'play') return 0; if (!this.from) this.from = [m.x, m.z];
    // 以和人一样能看到的「拉绸」为准。两种桌面都先松手，认出按钮再按，错过只能等下一次。
    if (g.near === 'ribbon' && !this.die) {
      this.ribbonRead = (this.ribbonRead || 0) + 1;
      return this.ribbonRead >= (this.nb ? 36 : this.dumb ? 21 : 8) && !(g.pk & KEY.grab) ? KEY.grab : 0;
    }
    this.ribbonRead = 0;
    if (this.nb) {
      const cup = this.readCup();
      if (cup !== undefined) return cup;
    }
    // 从锅上、饭山上掉回桌面了：回头重来，或者改走旁边
    if (!m.air && m.y < 0.35 && this.i >= 3 && (s.jump || s.go && (s.stick || m.z > -8 && s.go[1] < -7 && s.go[1] > -12.5))) { this.i = 0; this.t = 0; this.err = null; this.held = false; this.from = null; this.back = (this.back || 0) + 1; if (this.back > 2 && !this.die) { this.potSkip = true; this.plan(); } return 0; }
    // 卡住了：重新找路，跳一下
    if (this.n % 60 === 0) { const mv = Math.hypot(m.x - this.lx, m.z - this.lz); this.stuck = mv < 0.12 && (s.nav || s.go || s.fwd) && !this.hide && !this.froze ? this.stuck + 1 : 0; this.lx = m.x; this.lz = m.z; if (this.stuck) this.repath = true; }
    if (this.stuck >= 2 && this.n % 60 < 20 && s.nav) return this.toward(s.nav[0], s.nav[1], 1) | (this.n % 60 < 4 ? KEY.jump : 0);
    const T = this.threat(), onFloor = m.y < 0.35 && !m.air, ground = s.nav || s.calm || s.fwd || (s.go && !s.stick && s.r !== undefined && onFloor && !(m.z < -9 && m.z > -18.4)) || s.hold;
    // 盖子已经在晃了：什么都别管，冲过去
    { const li = g.traps.lids.findIndex((l, i) => (l.st === 'shake' || l.st === 'fall') && Math.hypot(m.x - l.x, m.z - l.z) < l.R + 0.5); if (li >= 0 && (s.nav || s.fwd) && (!this.dumb || g.traps.lids[li].t > 0.3)) return this.toward(m.x * 0.5 + LIDS[li].x * 0.5, LIDS[li].z - 1.8, 1); }
    // 爪影落下来了：跑出去
    const aim = this.cats().find(c => c.st === 'aim' && Math.hypot(c.hx - m.x, c.hz - m.z) < 1.1); if (aim && !m.cup && m.y < 0.35 && !m.air && this.die !== 'cat') { const late = aim.n > 0 && aim.t > TRACK && !this.turn2; if (late) { this.turn2 = [this.dodge ? this.dodge[0] - m.x : m.vx, this.dodge ? this.dodge[1] - m.z : m.vz]; this.dodge = null; } if (!this.dodge) { let bz = 1e9; const T2 = this.turn2; for (let a = 0; a < 24; a++) { const h = a / 24 * 2 * Math.PI, cx = Math.cos(h), cz = Math.sin(h); let L = 0; for (let q = 0.15; q <= 2.6; q += 0.15) { const x = m.x + cx * q, z = m.z + cz * q, [i, j] = cellOf(x, z); if (Math.abs(x) > 6.6 || Math.abs(z) > 39.5 || !this.N.ok[j * NX + i] || this.N.cl[j * NX + i] < 0.1 && q > 0.3 || this.cost(x, z) > 50) break; L = q; } const v = (T2 ? 2.5 * (cx * T2[0] + cz * T2[1]) / (Math.hypot(T2[0], T2[1]) || 1) : 0) - 1.2 * Math.min(L, T2 ? 1.2 : 2.6) + 0.25 * Math.abs(wrap(Math.atan2(-cx, -cz) - Math.atan2(-m.vx, -m.vz))) * Math.min(1, m.speed) + (this.dumb ? this.R() * 1.2 : 0) - (this.hiddenAt(m.x + cx * L, m.z + cz * L, 0, [aim]) ? 0.4 : 0); if (v < bz) { bz = v; this.dodge = [m.x + cx * 3, m.z + cz * 3]; } } this.dodge ||= [m.x + (m.x - aim.hx), m.z + (m.z - aim.hz)]; this.repath = true; } return this.toward(this.dodge[0], this.dodge[1], 1); } this.dodge = null; this.turn2 = null;
    if (T.length && onFloor && ground && !m.cup && !this.low && this.die !== 'cat' && (!this.nb || this.told || this.knows('hide'))) { // 猫站住了或者在看：躲
      const id = T.map(c => c.id + (c.st === 'stop' ? 0 : 1)).join(), safe = this.hiddenAt(m.x, m.z, m.y, T), dip = !safe && this.ducky && this.hiddenAt(m.x, m.z, m.y, T, 1); if (this.tid !== id) { this.tid = id; this.hide = null; if (this.dumb && !this.skip) this.skip = this.R() < (this.nb ? this.told && this.coach?.cur?.k === 'hide' ? 0 : 0.25 : 0.28) ? 1 : 0; }
      if (!this.skip) { if (safe) { this.hide = [m.x, m.z, 0]; if (this.dumb && m.speed > 0.2) return 0; this.look(T[0]); return 0; } if (dip) { this.hide = [m.x, m.z, 0]; this.wantLow = true; return this.crouch(true); } if (!this.hide || Math.hypot(this.hide[0] - m.x, this.hide[1] - m.z) < 0.06) { const c = this.nb && this.coach?.cur, near = this.ducky && this.wise && T.some(c => nearAt(c, m.x, m.z) > 0.5); this.away = false; this.hide = c && c.k === 'hide' ? c.low ? null : [c.x, c.z, Math.hypot(c.x - m.x, c.z - m.z)] : this.findHide(T); if (c?.low) this.ducky = true; /* 提示只说「按住 C 躲」：照着蹲下 */ if (!this.hide && (near || c?.k === 'away')) { this.hide = this.findHide(T, true); this.away = !!this.hide; } /* 没有能挡的，猫又近：蹲着没用，往远处走 */ } if (this.hide) { const slow = T.every(c => c.st === 'stop' && this.hide[2] < 1.6 * (STOP - c.t)); const hd = Math.hypot(this.hide[0] - m.x, this.hide[1] - m.z); if (hd < 0.24) return m.speed > 1.2 ? 0 : this.toward(this.hide[0], this.hide[1], 0); /* 差几厘米也算没躲好 */ return this.follow(this.hide[0], this.hide[1], !slow && !this.away, 0.14).k; } if (this.ducky && m.z > BARE && T.some(c => c.st === 'look')) { this.wantLow = true; return this.crouch(true); } /* 附近没有能躲的：原地蹲着，慢一点被认出来 */ }
    } else { if (!T.length) { this.skip = 0; this.tid = ''; if (this.hide) { this.hide = null; this.repath = true; } } }

    if (s.fwd !== undefined) { // 新手：只往前
      if (m.z < s.fwd) return this.next(); const A = this.aimAt, d = A ? Math.hypot(A[0] - m.x, A[1] - m.z) : 0; if (!A || d < 0.5 || (this.aimT += 1 / 60) > 3.5) { if (A && m.z > this.z0 - 0.8) this.been.push([m.x, m.z], A); else if (A) this.been = this.been.slice(-2); if (this.been.length > 24) this.been = this.been.slice(-12); this.aimAt = this.ahead(); this.aimT = 0; this.z0 = m.z; this.repath = true; if (!this.aimAt) { this.been = []; return this.toward(m.x + this.R() - 0.5, m.z - 1, 0); } }
      const li = LIDS.findIndex((l, i) => g.traps.lids[i].st !== 'down' && Math.abs(m.z - l.z) < 2 && Math.abs(m.x - l.x) < 0.8 && m.z > l.z - 1.2); return this.follow(this.aimAt[0], this.aimAt[1], this.go.on || li >= 0 && this.lidMode[li] === 'run').k;
    }
    if (this.loot && s.nav) { const k = this.detour(); if (k !== undefined) return k; }
    if (s.nav) { const lid = LIDS.find((l, i) => g.traps.lids[i].st !== 'down' && Math.abs(m.z - l.z) < 2.0 && Math.abs(m.x - l.x) < 0.8 && m.z > l.z - 1.2), li = LIDS.indexOf(lid), rush = lid && this.lidMode[li] === 'run', near = this.cats().some(c => Math.abs(c.z - m.z) < (this.dumb ? 6 : 8.5)), busy = this.nb ? this.go.on : this.dumb ? Math.sin(this.n * 0.004 + g.seed) > 0.35 && !(near && this.shy) : (this.puff = g.dash < 0.05 || this.puff && g.dash < 0.42, !near || this.puff) && g.cats.every(c => c.st === 'walk' && (c.wait > 1.1 || Math.abs(c.z - m.z) > 11)) && this.N.cl[cellOf(m.x, m.z)[1] * NX + cellOf(m.x, m.z)[0]] > 0.2, f = this.follow(s.nav[0], s.nav[1], (rush || s.run || busy) && !(Math.hypot(m.x - FOREST.x, m.z - FOREST.z) < FOREST.R + 0.4 && !this.dumb)); return f.done ? this.next() : f.k; }
    if (s.calm) { const c = this.cats(); if (this.dumb ? this.t > 0.3 + this.R() * 0.2 : this.t > 12 || c.every((q, i) => { const o = g.cats[i]; return Math.abs(o.z - m.z) > 13 || (o.st === 'walk' ? o.wait > 1.3 : o.st === 'down'); })) return this.next(); return 0; }
    // 专门录入汤死法时，复活后先点一步，浮块才重新开始沉。
    if (s.hold) { if (s.moveOnce) { s.moveOnce = false; return KEY.fwd; } return 0; }
    if (s.go && !s.stick && s.go[1] < -16 && g.traps.ball.st === 'stuck' && m.z > g.traps.ball.z - 0.9 && !this.die) { s.nav = [0, -18.6]; s.go = null; this.repath = true; return 0; } // 缝被麻球堵上了：绕过去
    if (this.nb && s.go && s.stick && !m.air && m.y > 0.5 && m.y < 1.3) { const P = this.q[this.i - 1]; if (P && P.jump && Math.hypot(P.jump[0] - m.x, P.jump[1] - m.z) > 0.75) { this.i--; this.t = 0; this.err = null; return 0; } } // 还没跳过去：再跳一次
    if (s.go) { const d = Math.hypot(s.go[0] - m.x, s.go[1] - m.z), f = this.from, past = (m.x - s.go[0]) * (s.go[0] - f[0]) + (m.z - s.go[1]) * (s.go[1] - f[1]) > 0; this.turnTo(d > 0.4 ? Math.atan2(-(s.go[0] - m.x), -(s.go[1] - m.z)) : null); this.turned = true; if (d < (s.r || 0.25) || past && d < 1) return this.next(); let X = s.go[0], Z = s.go[1]; if (s.stick) { const L = BRIDGE_LINE, l = Math.hypot(L.dx, L.dz), q = g.world.stick(m.x, m.z), t = (q ? q.t : 0) + 0.55; X = L.x + L.dx * t; Z = L.z + L.dz * t; if (this.dumb) X += this.drift * 0.35; void l; } return this.toward(X, Z, s.run); }
    if (s.jump) { // 先把镜头对准，再起跳；在空中算好还剩多少时间，快了就收、慢了就加
      const e = this.err ||= this.dumb && s.plat ? [(this.R() - 0.5) * this.miss, (this.R() - 0.5) * this.miss] : [0, 0], tx = s.jump[0] + e[0], tz = s.jump[1] + e[1], aim = Math.atan2(-(tx - m.x), -(tz - m.z)), off = wrap(aim - this.yaw), res = off - Math.round(off / (Math.PI / 4)) * (Math.PI / 4), dist = Math.hypot(tx - m.x, tz - m.z); { const o = this.maxTurn; this.maxTurn = this.dumb ? 2.4 : 2.8; this.turnTo(this.yaw + res); this.maxTurn = o; } this.turned = true;
      if (!this.held) { if (!this.pause) this.pause = this.dumb ? this.R() * 0.75 : 0.05; const hot = this.cats().some(c => c.st === 'aim' && Math.hypot(c.hx - m.x, c.hz - m.z) < 1.3); if ((Math.abs(res) < (this.dumb ? 0.16 : 0.09) || hot && Math.abs(res) < 0.32) && (m.speed < 0.6 || hot) && (this.t > this.pause || hot) && !m.air) { this.held = true; this.t = 0; this.pause = 0; return KEY.jump | this.dirKey(off) | (s.run ? KEY.run : 0); } return 0; }
      if (m.air || this.t < 0.06) { const q = m.vy * m.vy + 2 * G * (m.y - s.y), T = q > 0 ? (m.vy + Math.sqrt(q)) / G : 0.05, need = dist / Math.max(0.05, T), v = m.vx * -Math.sin(aim) + m.vz * -Math.cos(aim); let k = this.t < 0.1 ? KEY.jump : 0; if (v < need * 0.98) k |= this.dirKey(off) | KEY.run; else if (v > need * 1.1) k |= this.dirKey(wrap(off + Math.PI)) | KEY.run; return k; } this.err = null; return this.next(); }
    // 顶杯只能留下一碟。舍不得撒掉多的，改走桌布上的路线。
    if (this.loot && s.grab === 'cup' && m.load > 1 && !m.cup) {
      this.q.splice(this.i, 2, { calm: 6 }, { nav: [GOAL.x, GOAL.z + 1.1], run: 1 });
      this.t = 0; this.repath = true; return 0;
    }
    if (s.grab === 'win' && Math.hypot(m.x - GOAL.x, m.z - GOAL.z) > 1.55) return this.follow(GOAL.x, GOAL.z + 1.1, 1).k; if (s.grab === 'cup' && !m.cup && Math.hypot(m.x - CUP.x, m.z - CUP.z) > 0.9) return this.follow(CUP.x, CUP.z + 0.62, 0).k;
    if (s.grab) { this.press++; if (this.press > 4 && this.press % 30 < 4) return KEY.grab; if (this.press % 30 === 10 && (s.grab === 'cup' ? m.cup : g.win)) { this.press = 0; return this.next(); } if (this.press > 90) { this.press = 0; return s.grab === 'cup' ? this.next() : 0; } return 0; }
    if (s.cup) {
      // 顶杯坐盘以后看得见的只有这几样：哪只猫的耳朵动了、头转过来了、光斑在不在杯子上。
      const c = this.cats().some(c => c.eye !== null ? c.eye : Math.abs(c.z - m.z) < KIND[c.id].far + 1.5 && (c.st === 'look' || c.st === 'stop' && c.t > (this.dumb ? 0 : 0.35)));
      this.froze = this.rideCup() || c;
      const d = Math.hypot(s.cup[0] - m.x, s.cup[1] - m.z);
      this.turnTo(Math.atan2(-(s.cup[0] - m.x), -(s.cup[1] - m.z))); this.turned = true;
      if (d < 0.35) return this.next();
      return this.froze ? 0 : this.toward(s.cup[0], s.cup[1], 0);
    }
    return this.next();
  }
  look(c) { void c; }
}

// 仅供首局对照。第 30–33 步的 E 窗口可能刚好落在两次采样之间。
// 只补第 34 步的输出，不改 hand、任务、随机数和默认机器人。
export function sampleGrab(bot, input, previousPress) {
  return bot.nb && previousPress === 33 && bot.press === 34 && bot.n % 5 === 1 && !(input.k & KEY.grab)
    ? { ...input, k: input.k | KEY.grab } : input;
}
