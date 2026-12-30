// 返程两只猫怎么追、怎么跟丢、怎么闻着找。只有数学，画面在 view_cats.js。
// 追 chase：看见了才拍（拍的节奏在 cats.js 的 pursuit）。看得越久拍得越密，甩掉就清零。
// 找 search：LOSE 秒谁都没看见，就算跟丢。一只在最后看见的地方来回闻，一只到前面守着。只记得最后看见它在哪。
// 茶杯巷 final：没处躲，两只一直看得见。
// 看不看得见，用的就是去程那一套：vis、sees、near、rate（cats.js）。这里只管眼睛往哪看、人往哪走。
import { TABLE } from './layout.js';
import { rng } from './rng.js'; import { roofAt } from './escape_traps.js';
import { LEAN, TUNE, SPOT_R, SNAPV, WHIFF, quiet, slow, rate, sight, nearAt } from './cats.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const ease = t => (t = clamp(t), t * t * (3 - 2 * t));
export const LOSE = .7;             // 连着这么久谁都没看见，就算跟丢
export const LAST = 23.3;           // 过了这里就是茶杯巷，一路猛追
export const FOUND = .5;           // 重新看见它，到能出爪影，至少隔这么久（里头有 0.42 秒竖耳朵）
export const NEST = { r: 1.2, t: 5.2, again: 2.6 }; // 一处躲了 t 秒，猫一步步闻过来。被找到过的地方，again 秒就闻到了
export const SNIFFS = [0, .62, 1.18, 1.66];         // 闻过来的四声，越来越近
const NOTICE = .12;                 // 脸对脸：这么久就认出来，掉头盯住
const REACH = 1.75;                 // 闻过来以后，第一声到把头探出来隔多久
const DRIFT = 1.1;                  // 没有动静的时候，两只猫往家的方向找过去，走多快
const COOL = 1.6, LOUD = .4;                   // 火气：看见它就一秒一秒往上涨。跟丢了、它又悄悄的，才往下消，消得有多快。哒哒哒地跑，不消
const HIGH = .5;                   // 过锅的时候躲不了，火气涨得慢：带着多大火气上桥，全看上桥以前躲没躲
const KNOWN = .6;                   // 刚追过它，认得快（和去程闻着味找来那次一样）
const LINGER = 3.4;                 // 在最后看见的地方闻多久。闻不到就到附近换个地方探头
const LOOK = [2.3, 3.1];            // 换到一处，抬着头扫多久

// 火气 hot：盯着它追一秒涨一秒。到了 HEAVY，爪子张得大（WIDE 倍），桌子震得老鼠蹦起来，锅里也往它落脚的地方拍。
// 躲一躲、轻手轻脚地走，火气就消。一路硬跑不躲的，越跑越难
export const HEAVY = 1.32, EASE = 5; // 输过的局，门槛抬高：help 每 .06（输一次）多忍 .3 秒
export const WIDE = 1.75;
export const furious = g => g.haul.hunt.hot > HEAVY + EASE * g.help;
export const rattled = g => furious(g) && g.haul.hunt.mode !== 'final' && g.m.y < .3;
// 撞了头：DAZE 秒里眼冒金星，看不见。WAKE 秒以前一爪都不出，火气也还没上来
export const DAZE = 2.3, WAKE = 3;
export const dizzy = g => clamp((g.haul.start + DAZE - g.t) / .35);
export function startHunt(g) {
  const { m } = g;
  for (const c of g.cats) { c.gaze.x = c.side * 3; c.gaze.z = m.z + 4; }
  return {
    mode: 'chase', since: g.t, blind: 0, hot: 0, was: 0, seen: true, lost: 0, found: 0, life: g.backs,
    last: { x: m.x, y: m.y, z: m.z, vx: 0, vz: 0 }, nest: { x: m.x, z: m.z, t: 0 }, burnt: [], close: null, smelt: null, guess: m.z,
    rnd: rng(g.seed ^ 0x51de2b) // 只有返程用，去程一个数都不多抽
  };
}

// 每步一次，在两只猫动之前。谁看见了、是不是跟丢了、老鼠在一处赖了多久
export function watch(g, dt) {
  const h = g.haul, m = g.m, H = h.hunt;
  if (H.life !== g.backs) {
    Object.assign(H, { life: g.backs, mode: m.z > LAST ? 'final' : 'search', since: g.t, blind: 0, hot: 0, was: Math.max(H.hot, H.was) * .75, seen: false, close: null, smelt: null, guess: m.z });
    Object.assign(H.last, { x: m.x, y: m.y, z: m.z, vx: 0, vz: 0 });
    Object.assign(H.nest, { x: m.x, z: m.z, t: 0 });
    for (const c of g.cats) c.scout = null;
  }
  for (const c of g.cats) c.eye = 0;
  if (m.mode !== 'play' || m.ghost > 0) return H;
  if (dizzy(g) > 0) { H.seen = false; H.blind = 0; Object.assign(H.last, { x: m.x, y: m.y, z: m.z, vx: m.vx, vz: m.vz }); return H; }
  if (H.mode !== 'final' && m.z > LAST || H.mode === 'final' && m.z < LAST - 1) turn(g, H, m.z > LAST ? 'final' : 'chase');
  for (const c of g.cats) if (!c.bait && c.away <= 0) c.eye = H.mode === 'final' ? 1 : c.vis(g);
  // 脸就在旁边、中间没东西：眼睛正看着哪、爪子正忙着什么都没用，一眨眼的工夫就转过头来
  for (const c of g.cats) { c.facing = c.face(g) ? (c.facing || 0) + dt : c.look < .34 && c.facing > 0 ? c.facing - dt * .2 : 0; if (c.facing >= NOTICE + (roofAt(g, m.x, m.z) ? .08 : 0)) { c.eye ||= 1; spot(g, c); } }
  const q = H.smelt; if (q && (g.t > q.t || Math.hypot(m.x - q.x, m.z - q.z) > NEST.r)) H.smelt = null; else if (q) q.c.eye ||= .5;
  const seen = H.seen = H.mode !== 'search' && g.cats.some(c => c.eye > 0);
  if (seen) { H.blind = 0; H.hot += dt * (H.mode === 'final' || !g.haul.struck ? 0 : m.y > .72 ? HIGH : 1); Object.assign(H.last, { x: m.x, y: m.y, z: m.z, vx: m.vx, vz: m.vz }); }
  else if (H.mode === 'chase' && (H.blind += dt) >= LOSE) lose(g, H);
  if (H.mode !== 'search') for (const c of g.cats) c.alert = null;
  const n = H.nest;
  if (Math.hypot(m.x - n.x, m.z - n.z) > NEST.r) {
    Object.assign(n, { x: m.x, z: m.z, t: known(H, m) ? NEST.t - NEST.again : 0 });
    for (const c of g.cats) if (c.scout) c.scout.whiff = 0;
  } else if (H.mode === 'search') n.t += dt;
  if (H.mode === 'search') { H.was = Math.max(0, H.was + (g.runT > .2 && !quiet(m) ? LOUD : -COOL) * dt); plan(g, H, dt); }
  return H;
}
function turn(g, H, mode) {
  if (mode === 'search') H.was = H.hot;
  Object.assign(H, { mode, since: g.t, blind: 0, hot: mode === 'search' ? 0 : H.was, close: null }); H.nest.t = 0;
  for (const c of g.cats) c.scout = null;
}
// 跟丢：还没锁死的那一爪收回来。已经锁死的不管，照旧拍在最后看见的地方
function lose(g, H) {
  const h = g.haul, { last, nest } = H, d = c => Math.abs(c.z - last.z) + (TABLE.x - last.x * c.side > c.K.deep ? 6 : 0) + (c.bait || c.away > 0 ? 9 : 0);
  turn(g, H, 'search'); H.lost++; H.guess = last.z + 1;
  h.ear = 0; h.second = null;
  nest.t = known(H, nest) ? NEST.t - NEST.again : 0;
  // 离得近的那只去闻，另一只到前面守着
  const [a, b] = g.cats, c = d(a) <= d(b) ? a : b, o = c === a ? b : a;
  aim(c, { kind: 'last', x: last.x, z: last.z, at: outlook(g, last.x, last.y, last.z, { cats: [c], span: 2.3, deep: 0 })?.z, dur: LINGER });
  aim(o, { kind: 'look', x: o.side * 3.4, z: clamp(last.z + 3.6, -30, LAST), dur: LOOK[1] });
  g.ev('lost', .9, c.side * 6.5, 1.6, c.z + 1.2);
}
const known = (H, n) => H.burnt.some(b => Math.hypot(b.x - n.x, b.z - n.z) < NEST.r);
const aim = (c, o) => { c.scout = { t: 0, up: 0, whiff: c.scout?.whiff || 0, w: c.scout?.w || 0, ...o }; };
// 又看见了：先竖耳，再有影子，再落爪，一格都不少
export function spot(g, c) {
  const h = g.haul, H = h.hunt, m = g.m;
  if (H.mode !== 'search') return;
  if (H.nest.t > 1) { H.burnt.push({ x: H.nest.x, z: H.nest.z }); if (H.burnt.length > 6) H.burnt.shift(); }
  turn(g, H, 'chase'); H.found++; H.seen = true;
  Object.assign(H.last, { x: m.x, y: m.y, z: m.z, vx: m.vx, vz: m.vz });
  h.side = c.side; h.ear = 0; h.second = null; h.next = g.t + FOUND;
  g.ev('warn', .8, c.side * 6.5, 1.6, c.z + 1.2);
}

// 两边的长凳上，从哪一处、探多深，看得见这一点。先挑离自己近的、不用探身的。
// span：前后走多远去找。deep：最多探多深。want：最想站在哪。头和那一点至少隔两只鼠身，不压到它头上
export function outlook(g, x, y, z, { cats = g.cats, span = 5, deep = LEAN.max, want, duck = 1, path } = {}) {
  const w = g.world, { load } = g.m; let best = null;
  for (const c of cats) {
    const far = TABLE.x - x * c.side - c.K.deep + .1; // 差多远才够得着
    if (c.bait || c.away > 0 || far > deep * LEAN.x) continue;
    const reach = Math.min(deep, (4.7 - x * c.side) / LEAN.x);
    for (let d = -span; d <= span; d += .45) {
      const q = { side: c.side, dir: 1, z: c.bench(z - 1.2 + d) };
      if (!c.clear(q.z, 1)) continue;
      const room = Math.min(reach, deep ? c.room(g, q.z) : 0);
      for (let lean = 0; lean <= Math.max(0, room) + .01; lean += .4) {
        if (far > lean * LEAN.x) continue;
        q.lean = lean;
        // path：它接着往前跑会经过的几处，挑一路上看得见最久的
        let v = sight(w, q, 1, x, y, z, duck, nearAt(q, x, z, load));
        if (path) { v *= .5; for (const p of path) v += sight(w, q, 1, p.x, y, p.z, duck, nearAt(q, p.x, p.z, load)); v *= 1.4; }
        if (!v) continue;
        const cost = Math.abs(q.z - c.z) * .5 + lean * .6 - v * 2 + (want === undefined ? 0 : Math.abs(q.z - want));
        if (!best || cost < best.cost) best = { c, z: q.z, lean, cost };
        if (!path) break;
      }
    }
  }
  return best;
}
// 一处躲久了，猫闻过来。记的是那一处，不是老鼠：它中途溜走，猫照样去翻那一处，扑个空
function plan(g, H, dt) {
  H.guess = clamp(H.guess + dt * DRIFT, g.m.z - 9, g.m.z + 5); // 落得太远就赶上来，不会整段见不着猫
  const { m } = g, n = H.nest, idle = c => !c.bait && !(c.away > 0), C = H.close, R = (a, b) => a + (b - a) * H.rnd();
  if (!C && n.t >= NEST.t) {
    const o = outlook(g, n.x, m.y, n.z), c = o?.c || g.cats.find(c => idle(c) && TABLE.x - n.x * c.side <= c.K.deep);
    if (c) { const at = o ? o.z : c.bench(n.z - 1.2); H.close = { c, x: n.x, z: n.z, at, lean: o ? o.lean : c.room(g, at), t: 0, k: 0 }; aim(c, { kind: 'close', x: n.x, z: n.z, dur: 99 }); }
  }
  if (C) {
    if (!idle(C.c)) { H.close = null; n.t = Math.min(n.t, NEST.t - 1.2); }
    else {
      C.t += dt;
      while (C.k < SNIFFS.length && C.t >= SNIFFS[C.k]) g.ev('sniff', .6 + .13 * C.k++, C.c.side * 6.2, 1.8, C.c.z + 1.2);
      // 头探到跟前了还看不见，可是味道就在这儿：伸爪子进去掏。跑开就没事
      if (C.t > REACH + 1 && Math.hypot(m.x - C.x, m.z - C.z) < NEST.r) { H.smelt = { c: C.c, x: C.x, z: C.z, t: g.t + 2.4 }; spot(g, C.c); return; }
      if (C.t > REACH + 2.4) { H.close = null; C.c.scout.dur = 0; n.t = Math.min(n.t, NEST.t - 1.8); } // 翻过了，没有
    }
  }
  // 跳上一块浮块，汤哗啦一响：两只都知道它在锅里
  if (m.plat >= 0 && m.plat !== H.plat && !m.air) for (const c of g.cats) if (idle(c) && H.close?.c !== c) c.alert ??= { x: m.x, z: m.z, why: 'splash' };
  H.plat = m.plat;
  for (const c of g.cats) {
    // 听见脚步、碰响碗碟：扭头看过去
    if (c.alert) {
      const { x, z, why } = c.alert, run = why === 'run'; H.guess = z;
      // 哒哒哒的脚步声两只都听得见，直接赶到前头，头从碗上面探过去看
      for (const q of run ? g.cats : [c]) if (idle(q) && H.close?.c !== q) {
        const o = run && outlook(g, x + m.vx * .45, m.y, z + m.vz * .45, { cats: [q], span: 3.6, deep: 1.6, duck: 0 });
        aim(q, { kind: 'heard', x, z, run, at: o?.z, lean: o?.lean, dur: run ? 1.5 : 2.2 });
      }
      c.alert = null;
    }
    // 没有动静：换个地方探头。只知道它要往家跑，从最后有动静的地方慢慢往前找。轻手轻脚就能走到它们前头去
    if (idle(c) && (!c.scout || c.scout.up > c.scout.dur)) aim(c, { kind: 'look', x: c.side * 3.4, z: clamp(H.guess + R(-2.6, 3.8), -31, LAST), dur: R(...LOOK) });
  }
}

// 找的时候一只猫每步怎么走、眼睛往哪看
export function search(c, dt, g, ev) {
  const H = g.haul.hunt, m = g.m, live = m.mode === 'play' && !(m.ghost > 0), S = slow(g), C = H.close?.c === c ? H.close : null;
  const s = c.scout ??= { kind: 'look', x: c.side * 3.4, z: c.z + 2, dur: 2, t: 0, up: 0, whiff: 0 }, k = s.up; s.t += dt;
  let at = s.z - 1.2, x = s.x, z = s.z, lean = 0, eye = 7.5, speed = 8;
  if (s.kind === 'close' && C) {
    // 一步步凑过来：光斑每闻一声近一截，最后头探出来
    const r = 2.7 * (1 - ease(C.t / REACH)), a = C.t * 4.2; at = C.at; x += Math.cos(a) * r * .8; z += Math.sin(a) * r; lean = C.lean * ease((C.t - REACH + .35) / .5);
  } else if (s.kind === 'last') {
    const r = .7 + .4 * k; at = s.at ?? at + Math.sin(k * 1.9) * 1.1; x += Math.sin(k * 3.1) * r; z += Math.cos(k * 2.3) * r * 1.2; eye = 5.5; lean = .5 * ease((k - .8) / .5) * ease((LINGER - k) / .5);
  } else if (s.kind === 'heard') { at = s.at ?? at; speed = 11; const r = Math.min(1.8, k * 1.1); x += Math.sin(k * 4) * r; z += .9 + Math.cos(k * 3) * r; eye = k < .8 ? SNAPV : 6.5; lean = (s.lean ?? .8) * ease(k / .25) * ease((s.dur - k) / .4); if (s.run) { x += m.vx * .5; z += m.vz * .5; } }
  else { const u = clamp(k / s.dur), side = (s.side ??= H.rnd() < .5 ? 1 : -1); x = c.side * (4.5 - 3.4 * (.5 + .5 * Math.sin(u * 7.6 - 1.2))); z += side * (ease(u) * 2 - 1) * 3.4; }
  if (c.sus > .12 && c.can) at = c.z; // 眼睛刚照到什么：站住，盯着看
  // 走到那里。远的话先缩下去跑，到了再抬头；头要过挡路菜，也低一下
  const dz = c.bench(at) - c.z, v = clamp(dz * 4, -speed, speed) * S, far = s.kind === 'look' && Math.abs(dz) > 2 && k === 0;
  c.v += (v - c.v) * (1 - Math.exp(-dt * 7)); c.z += c.v * dt; c.dir = c.v < -1.5 ? -1 : 1;
  c.stepD += Math.abs(c.v) * dt; if (c.stepD > 1.15) { c.stepD = 0; ev('cat_step', .4, c.side * 7.8, -4.6, c.z); }
  const up = c.clear() && c.away <= 0 && !far; c.look += ((up ? 1 : 0) - c.look) * (1 - Math.exp(-dt * 8)); c.st = c.look > .34 ? 'look' : 'walk'; c.cause = C ? 'close' : 'lost';
  if (up && c.look > .8 || s.t > 3) s.up += dt;
  lean = Math.min(lean, up ? c.room(g, c.z) : 0); c.lean += (lean - c.lean) * (1 - Math.exp(-dt * 8));
  // 闻得到、可是挡严了：光斑凑到它脚边来回闻一会儿。看见一点影子：光斑跟着走
  const high = m.y > .72, near = live ? c.near(m) : 0, vis = live && up ? c.vis(g) : 0, whiff = !C && s.kind !== 'heard' && near > .5 && !vis && s.whiff < WHIFF && c.inRange(m);
  if (whiff) { if (!s.whiff) ev('sniff', .55, c.side * 6.2, 1.8, c.z + 1.2); s.whiff += dt; x = m.x + Math.sin(s.whiff * 11) * 1.4; z = m.z + Math.cos(s.whiff * 7) * 1.1; }
  c.sniffing = whiff || !!C;
  const lock = c.facing > 0 || vis > 0 && (near > .5 || c.sus > .25 && c.can || c.nose(m, g) || g.runT > .2 && !quiet(m) || high); // 和去程抬头那一眼一样：看得见，又近、又在跑，目光马上转过去。桥上、浮块上高高站着，也一眼就看见
  const gx = lock ? m.x : clamp(x, -6.8, 6.8), gz = lock ? m.z : clamp(z, -38, 38), dx = gx - c.gaze.x, dg = gz - c.gaze.z, d = Math.hypot(dx, dg), mv = Math.min(d, (lock ? SNAPV : whiff ? 6.5 : eye) * dt);
  if (d > 1e-6) { c.gaze.x += dx / d * mv; c.gaze.z += dg / d * mv; }
  // 高高站在桥上、浮块上，热气也挡不住，照到了马上认得出来
  const r = vis ? high ? c.sees(m, 1) * Math.max(1, rate(m, near)) : c.sees(m, vis) * rate(m, near) : 0; c.can = r > 0;
  c.sus = clamp(c.sus + (r > 0 ? r * dt / TUNE.spot / KNOWN * S : -dt * 1.1));
  if (c.sus >= 1) spot(g, c);
}
