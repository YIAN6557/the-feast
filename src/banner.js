// 每一关的大字什么时候出来：总共 1.3 秒，只在安全的时候出。前面近处有陷阱、猫站住竖耳朵或抬头，就等一等；
// 等了 3.5 秒还不安全就不出了（左上角的小字一直有）；已经出来了又遇到危险，马上收。只有数学，main.js 拿去控制界面
// 下半截是 Coach：教人玩。什么时候说哪一句、世界里哪里亮一圈，也只有数学；画在 main.js，字在 ui.js 的 TIP
import { POT, RICE, BALL, BARE, TABLE, START, GOAL } from './layout.js';
import { eyeOf, sight } from './cats.js';
export const SHOW = 1.3, WAIT = 3.5, FADE = 0.16; // 秒
const NEAR = 14;
// 还有几秒碰到危险：按现在的速度往前跑
export function clear(g) {
  const m = g.m, v = Math.max(m.speed, 1.6), T = g.traps, b = T.ball; if (b.st === 'loose' || b.st === 'roll') return 0; const pot = Math.hypot(m.x - POT.x, m.z - POT.z) - POT.R; if (pot < 0.3) return 0; let d = m.z > POT.z ? pot - 0.3 : 99;
  const at = (x, z, r) => { if (z < m.z + 0.4) d = Math.min(d, Math.hypot(m.x - x, m.z - z) - r); }; for (const s of T.snaps) if (s.t < 0) at(s.x, s.z, 0.75); for (const l of T.lids) if (l.st !== 'down') at(l.x, l.z, 1); if (b.st === 'top') at(BALL.x, RICE.z + 0.35, 0.8); return Math.max(0, d) / v;
}
const close = (g, c) => Math.abs(c.z - g.m.z) < NEAR, up = c => c.st === 'stop' || c.st === 'look' || c.st === 'aim' || c.st === 'slap';
export class Banner {
  constructor() { this.sec = this.high = -1; this.t = -1; this.want = 0; }
  // 每步叫一次。sec 变了 = 左上角该换字；返回 'show' 出大字、'hide' 收
  step(g, dt) {
    const s = g.section;
    if (s !== this.sec) { this.high = Math.max(this.high, this.sec); this.sec = s; this.want = s > this.high && !g.over && g.m.ghost <= 0 ? WAIT : 0; if (this.t >= 0) { this.t = -1; return 'hide'; } }
    if (this.t >= 0) { this.t += dt; if (this.t >= SHOW) this.t = -1; else if (this.t < SHOW - FADE && (g.over || g.win || clear(g) < 0.12 || g.cats.some(c => up(c) && close(g, c)))) { this.t = -1; return 'hide'; } return null; }
    if (this.want > 0) { this.want -= dt; if (!g.over && !g.win && clear(g) >= 0.95 && !g.cats.some(c => close(g, c) && (up(c) || c.st === 'down' || c.alert || c.wait < 0.7))) { this.want = 0; this.t = 0; return 'show'; } } return null;
  }
}

// ———— 最近的藏身处：从脚下一格一格往外找，走得到、这几只猫都看不见，最好不在镜头背后。返回 { x, z, d 要走多远, by 挡着的是什么（SURF） }，找不到是 null ————
const G = 0.2, HALF = 23;
// 这几只猫站在现在的地方抬头，看不看得见这一点。low：蹲着算（离得近，蹲着也照站着算）
export function watched(g, cats, low = false) { const w = g.world, eyes = cats.map(c => ({ e: [...eyeOf(c.side, 1, c.z, c.dir)], c })), f = (x, z) => cats.some(c => Math.abs(z - c.z) < c.K.far + 0.3 && TABLE.x - x * c.side < c.K.deep + 0.3 && sight(w, c, 1, x, 0, z, low ? 1 : 0) > 0); f.eyes = eyes; return f; }
// 这一点在画面里看不看得见。cam 是镜头（cam.js 的 Cam）；没有就当镜头在老鼠背后 2.4、高 1.4
export function inView(g, cam) {
  const m = g.m, w = g.world, s = Math.sin(m.yaw), c = Math.cos(m.yaw), p = cam ? cam.p : [m.x + s * 2.4, m.y + 1.4, m.z + c * 2.4], l = cam ? cam.l : [m.x - s, m.y + 0.6, m.z - c], ta = (cam && cam.ta) || 0.5, as = (cam && cam.as) || 1.78, d = [l[0] - p[0], l[1] - p[1], l[2] - p[2]], L = Math.hypot(...d), h = Math.hypot(d[0], d[2]) || 1e-6, f = d.map(v => v / L), r = [-d[2] / h, d[0] / h], u = [-f[1] * d[0] / h, h / L, -f[1] * d[2] / h];
  return (x, z) => { const X = x - p[0], Y = 0.25 - p[1], Z = z - p[2], k = X * f[0] + Y * f[1] + Z * f[2]; if (k < 0.6 || Math.abs(X * r[0] + Z * r[1]) > k * ta * as * 0.88 || Math.abs(X * u[0] + Y * u[1] + Z * u[2]) > k * ta * 0.8) return false; return w.see(p[0], p[1], p[2], x, 0.5, z) || w.see(p[0], p[1], p[2], x, 0.15, z); };
}
export function cover(g, cats, max = 4.4, ok = null) {
  const w = g.world, m = g.m, N = 2 * HALF + 1, dist = new Float32Array(N * N).fill(-1), q = [HALF * N + HALF], seen = watched(g, cats), eyes = seen.eyes; const back = m.speed > 1.5 ? 0 : 0.9; let best = null, bc = 99; dist[q[0]] = 0; if (m.y > 0.4) return null;
  const bad = (x, z) => Math.abs(x) > TABLE.x - 0.3 || Math.abs(z) > TABLE.z - 0.3 || w.blocked(x, z, 0) || g.traps.snaps.some(s => s.t < 0 && Math.abs(x - s.x) < 0.6 && Math.abs(z - s.z) < 0.9) || g.traps.lids.some(l => l.st !== 'down' && Math.hypot(x - l.x, z - l.z) < l.R + 0.1);
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % N, j = (k / N) | 0, x = m.x + (i - HALF) * G, z = m.z + (j - HALF) * G, d = dist[k], cost = d + 1.5 * Math.max(0, z - m.z - back); if (d > max || d > bc) break; if (cost >= bc) continue;
    if ((!ok || h === 0 || ok(x, z)) && !seen(x, z) && !seen(x + 0.14, z) && !seen(x - 0.14, z) && !seen(x, z + 0.14) && !seen(x, z - 0.14)) { // 挡在猫眼和这里中间的是什么
      const { e } = eyes[0], L = Math.hypot(e[0] - x, e[2] - z); let by = 0; for (let r = 0.2; r < L; r += 0.1) { const X = x + (e[0] - x) * r / L, Z = z + (e[2] - z) * r / L; if (w.topAt(X, Z) > 0.35) { by = w.idAt(X, Z); break; } } best = { x, z, d, by }; bc = cost; continue;
    }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b, n = v * N + u; if (u < 0 || v < 0 || u >= N || v >= N || dist[n] >= 0) continue; dist[n] = 99; if (bad(m.x + (u - HALF) * G, m.z + (v - HALF) * G)) continue; dist[n] = d + G; q.push(n); }
  } return best;
}

// ———— 教人玩：每样只教一次。mem 存在浏览器里：{ ok: { hide: 1, … } 学会了没有, n: { … } 说过几次, dead: { … } 教完以后又死在同一种上几次 } ————
export const LESSON = { cat: 'hide' }, AGAIN = 3, FAINT = 0.3; // 死在哪种上，再教哪一句（陷阱、汤、桌边不教，自己试出来）；教过以后又死几次才再教。FAINT：离猫多近（c.near）以内蹲着还管用，再近就不说「按住 C 躲」了
export class Coach {
  constructor(mem = {}) { this.duck = false; /* 底下那条「按住 C 躲」要不要亮着 */ this.mem = mem; mem.ok ||= {}; mem.n ||= {}; mem.dead ||= {}; this.cur = null; this.t = 0; this.rest = 0; this.hidden = [0, 0]; this.movedCup = false; }
  // 输了：死在同一种上满 3 次，再教一次。空桌布上被抓的，教茶杯
  lost(kind, why) { const k = why === 'bare' || why === 'cup' ? 'cup' : LESSON[kind], M = this.mem; this.cur = null; if (!k) return; M.dead[k] = (M.dead[k] || 0) + 1; if (M.ok[k] && M.dead[k] >= AGAIN) { delete M.ok[k]; if (k === 'cup') delete M.ok.freeze; M.dead[k] = 0; M.n[k] = 0; } }
  open(k, o) { this.cur = { k, ok: false, ...o }; this.t = 0; this.mem.n[k] = (this.mem.n[k] || 0) + 1; return 'show'; }
  // 只挑画面里看得见的；一个都没有，就不指地方：离猫远说「按住 C 躲」（low），近了蹲着没用，说「离猫远一点」（k 是 away）
  spot(g, cats) { const s = cover(g, cats, 4.4, inView(g, this.cam)); return s ? { ...s, k: 'hide', low: false } : { ...this.none(g, cats), x: undefined, z: undefined, d: 0, by: 0 }; }
  none(g, cats, was) { const far = cats.every(q => q.near(g.m) < (was === 'away' ? FAINT - 0.1 : FAINT)); return { k: far ? 'hide' : 'away', low: far }; }
  learn(k) { this.mem.ok[k] = 1; this.mem.dead[k] = 0; }
  shut() { this.cur = null; this.rest = 0.6; return 'hide'; }
  // 同一只猫的光斑连续扫到 0.55 秒，且两条视线确实被挡。先躲好也算，离开光斑、无敌或顶杯都不算。
  hiddenLongEnough(g, dt) {
    const m = g.m, active = m.duck > 0.5 || Math.hypot(m.x - START.x, m.z - START.z) > 0.15;
    const eligible = active && !m.air && !m.ledge && !m.cup && m.ghost <= 0 &&
      !g.cats.some(q => q.st === 'aim' || q.st === 'slap' || q.st === 'look' && (q.can || q.warned));
    let ok = false;
    for (let i = 0; i < g.cats.length; i++) {
      const q = g.cats[i];
      this.hidden[i] = eligible && q.scanning(m) && q.vis(g) === 0 ? this.hidden[i] + dt : 0;
      if (this.hidden[i] >= 0.55) ok = true;
    }
    return ok;
  }
  // 每步在 g.step 之后叫一次。近处动作、教练、底下的躲键三选一。
  step(g, dt) {
    const m = g.m, M = this.mem;
    if (m.duckT > 0.25) M.ok.duck = 1;
    const result = this.teach(g, dt);
    this.duck = !this.cur && !g.near && !M.ok.duck && !M.ok.hide && m.mode === 'play' && !m.cup &&
      g.cats.some(q => q.lesson && (q.st === 'stop' || q.st === 'look')) && g.cats.every(q => q.st === 'walk' || q.st === 'down' || q.near(m) < FAINT);
    return result;
  }
  teach(g, dt) {
    const m = g.m, M = this.mem, c = this.cur;
    this.t += dt; this.rest = Math.max(0, this.rest - dt);
    // 盘停在布旁边，两只猫都没看：每次都说「趁现在」。猫快回头了就收，走到一半也收。
    const t = g.tray, now = !g.over && !g.win && m.cup && m.mode === 'play' && t?.exit && t.stay > .5 && t.lamp?.k === 'off' && !g.cats.some(q => q.st === 'aim' || q.st === 'slap');
    if (now || c?.k === 'pull') {
      if (!now) return this.shut();
      if (c?.k === 'pull') return null;
      this.cur = { k: 'pull', ok: false, x: GOAL.x, z: GOAL.z + GOAL.dish }; this.t = 0; return 'show';
    }
    if (g.over || g.win || m.mode !== 'play' || g.near) {
      this.hidden.fill(0); this.movedCup = false;
      return c ? this.shut() : null;
    }
    if (m.cup) {
      this.hidden.fill(0);
      if (!M.ok.cup) this.learn('cup');
      const locked = g.cats.some(q => q.st === 'aim' || q.st === 'slap');
      if (m.speed >= 0.12) this.movedCup = true;
      if (this.movedCup && !m.air && m.speed < 0.12 && !locked && g.cats.some(q => q.scanning(m))) this.learn('freeze');
      if (locked || M.ok.freeze) return c ? this.shut() : null;
      if (c?.k !== 'freeze') return this.open('freeze', {});
      return null;
    }
    this.movedCup = false;
    // 在菜林尽头先看见杯子，给跑来的玩家一整秒认清。沾上盘边就收起。
    if (g.tray && !g.escape && !M.ok.cup && m.z<g.cup.z+5 && m.z>g.cup.z-1 && !g.cats.some(q=>q.st==='aim')) {
      if(c?.k!=='cup')return this.open('cup',{o:g.cup,x:g.cup.x,z:g.cup.z});
      return null;
    }
    if (c?.k === 'freeze') return this.shut();
    if (!M.ok.hide && this.hiddenLongEnough(g, dt)) {
      if (c?.k !== 'hide' && c?.k !== 'away') this.open('hide', { cats: g.cats });
      Object.assign(this.cur, { k: 'hide', x: m.x, z: m.z, ok: true, low: false });
      this.t = 0; this.learn('hide'); return 'ok';
    }
    const inPot = Math.hypot(m.x - POT.x, m.z - POT.z) < POT.R + POT.lip + 0.2, up = g.cats.filter(q => (q.st === 'stop' || q.st === 'look' && q.t < q.K.rise + (q.dur || 0) * 0.6) && Math.abs(q.z - m.z) < q.K.far + 1), mine = up.filter(q => TABLE.x - m.x * q.side < q.K.deep + 0.6); // mine：灯照得到你这边的猫。对面那只照不过来，不教
    if (c) {
      if (c.k === 'hide' || c.k === 'away') {
        const L = c.cats, busy = L.some(q => q.st === 'stop' || q.st === 'look' || q.st === 'aim' || q.st === 'slap'); if (c.ok) return this.t > 1.1 ? this.shut() : null;
        if (!busy) return this.shut(); if (c.x === undefined) Object.assign(c, this.none(g, L, c.k)); /* 没地方指：看离猫多远，换着说 */ if ((c.chk = (c.chk || 0) + dt) > 0.3) { c.chk = 0; if (m.duck > 0.8 && !watched(g, L, true)(m.x, m.z)) { c.k = 'hide'; c.x = m.x; c.z = m.z; c.no = 0; c.low = false; return null; } /* 蹲着已经藏住了：就说「躲在这儿」，不再叫它去别处 */ if (c.x === undefined) { const s = this.t > 0.9 ? cover(g, L, 4.4, inView(g, this.cam)) : null; if (s) Object.assign(c, s, { k: 'hide', low: false, no: 0 }); return null; } const far = Math.hypot(m.x - c.x, m.z - c.z); c.no = watched(g, L)(c.x, c.z) ? (c.no || 0) + 1 : 0; c.out = far > 0.8 && !inView(g, this.cam)(c.x, c.z) ? (c.out || 0) + 1 : 0; if (c.no > 1 || c.out > 1 || far > 3) { const s = this.spot(g, L); if (c.no > 1 || c.out > 1 || s.x !== undefined && s.d < far - 1) { Object.assign(c, s); c.no = c.out = 0; } } } /* 猫转过身来了、你跑远了：换一处。真的近了一截才换，不来回跳 */ return null;
      }
      if (this.t > 6 || m.z < c.o.z - 1 || m.z > c.o.z + 3.4) return this.shut(); // 茶杯
      if (mine.length && !M.ok.hide && m.y < 0.4 && m.z > BARE) this.shut(); else return null; // 猫来了最要紧，先让开
    }
    if (mine.length && !M.ok.hide && m.y < 0.4 && m.z > BARE && !m.cup && !inPot) return this.open('hide', { ...this.spot(g, mine), cats: mine });
    if (this.rest > 0 || up.length) return c ? 'hide' : null;
    if (!M.ok.cup && !m.cup && m.z < g.cup.z + 3.4 && m.z > g.cup.z - 1) return this.open('cup', { o: g.cup, x: g.cup.x, z: g.cup.z });
    return c ? 'hide' : null;
  }
}
