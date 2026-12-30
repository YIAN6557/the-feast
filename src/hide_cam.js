// 躲着的时候，镜头凑到老鼠跟前、压低，仰头看猫从碗上面探过来。一动、一被看见就还给跟拍。
// 只管画面：不改玩家的方向，也不改跟拍自己的机位（cam.js 的 apply 把它叠上去）。
import { tight, seen, hot, clutter, lidAt } from './cam.js';
import { eyeOf, leaned } from './cats.js';
import { SHED, roofAt, misty } from './escape_traps.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const TURNS = [0, .25, -.25, .5, -.5, .8, -.8, 1.1, -1.1, 1.5, -1.5, 2, -2], FAR = [1.75, 2.15, 1.45, 2.6], UP = [.34, .55, .85, 1.2, 1.7, 2.3];
export const headOf = c => leaned(eyeOf(c.side, 1, c.z, 1, []), c); // 猫脸在哪

// 镜头在不在笼盖棚的盖子里
const lidded = (g, p) => p[1] > SHED.y0 - .14 && p[1] < SHED.y1 + .4 && roofAt(g, p[0], p[2], .14);
// 从这里挪到那里，一路上镜头不会钻进菜里、老鼠也一直看得见
const clear = (g, a, b) => { for (let i = 1; i < 8; i++) { const p = a.map((v, j) => v + (b[j] - v) * i / 8); if (lidded(g, p) || tight(g, ...p, .1) || seen(g, ...p, g.m.x, g.m.y, g.m.z) < .3) return false; } return true; };
// 好找的先排好：老鼠在下面，猫脸在上面，两样都要在画面里。越小越好
function rough(m, E, p, t, d, up) {
  const dn = Math.atan2(m.y + .15 - p[1], d), h = Math.hypot(E[0] - p[0], E[2] - p[2]), hi = Math.atan2(E[1] + .5 - p[1], h);
  const out = Math.sign(E[0]) * p[0]; // 贴着桌边的一条是猫走路、搭爪子的地方，站里头拍，不和它挤
  return 2 * clamp((out - 4.7) / 1.1) + .5 * Math.abs(t) + .5 * Math.abs(d - 1.9) + .55 * Math.abs(up - .5) + 3 * Math.max(0, hi - dn - .68) + 1.6 * Math.abs(wrap(Math.atan2(E[0] - p[0], E[2] - p[2]) - Math.atan2(m.x - p[0], m.z - p[2])));
}
// 看不看得见猫脸：桌上的菜，加上斜撑着的盖子、笼盖棚
export const sees = (g, p, e) => { if (!g.world.see(...p, ...e)) return false; for (let i = 1; i < 16; i++) { const q = p.map((v, j) => v + (e[j] - v) * i / 16); if (q[1] < 1.9 && (lidAt(g, ...q) || q[1] > SHED.y0 && q[1] < SHED.y1 && roofAt(g, q[0], q[2]))) return false; } return true; };
// 再细看这一处：放不放得下镜头，中间有没有东西挡。超过 lim 就不用再算了
function check(cam, g, p, E, s, lim) {
  const { m, world: w } = g;
  if (Math.abs(p[0]) > 6.9 || roofAt(g, p[0], p[2], .1) || hot(...p, .8) || tight(g, ...p, .16)) return 99;
  for (const l of g.traps.lids) if (l.st !== 'down') s += 3 * clamp((l.R + 1 - Math.hypot(p[0] - l.x, p[2] - l.z)) / .8); // 别凑到斜撑着的笼盖跟前、底下去拍
  if (s < lim) { const v = seen(g, ...p, m.x, m.y, m.z); s += v < .3 ? 50 : 5 * (1 - v); }
  if (s < lim) { const face = [.45, 0, -.35].filter(k => sees(g, p, [E[0], E[1] + k, E[2]])).length / 3; s += face ? 1.6 * (1 - face) : 2.8; } // 实在看不见猫脸，也要先看清老鼠自己
  if (s < lim) s += 4 * Math.max(0, clutter(w, p, [(m.x + E[0]) / 2, (m.y + E[1]) / 2, (m.z + E[2]) / 2], .45, cam.as) - .12); // 跟前别糊着一大片
  return s;
}
function* spots(m, E) {
  const to = Math.atan2(E[0] - m.x, E[2] - m.z);
  for (const up of UP) for (const d of FAR) for (const t of TURNS) { const a = to + Math.PI + t, p = [m.x + Math.sin(a) * d, m.y + up, m.z + Math.cos(a) * d]; yield { p, s: rough(m, E, p, t, d, up) }; }
}
// 一圈机位里挑一个。一步只细看几处，分好几步挑完，不卡画面
const PER = 6, GOOD = 6;
function pick(cam, g, q) {
  const { m } = g;
  if (!q.job) {
    // 看最近的那只。正在闻过来的那只优先，按它要探到的地方留好位置
    const C = g.haul.hunt.close, near = c => Math.abs(c.z - m.z) + (c === q.c ? -3 : 0) + (C?.c === c ? -5 : 0) + (c.look < .6 ? 3 : 0), c = g.cats.filter(c => !(c.away > 0) && !c.bait).sort((a, b) => near(a) - near(b))[0];
    if (!c || Math.abs(c.z - m.z) > 7.5) return null;
    const E = C?.c === c ? headOf({ side: c.side, z: C.at, lean: C.lean }) : headOf(c), old = q.sit && q.at, L = [...spots(m, E)];
    if (old) for (const o of L) o.s += .5 * Math.min(1.5, Math.hypot(...o.p.map((v, i) => v - old[i])));
    let cur = 99; if (old) { const d = Math.hypot(old[0] - m.x, old[2] - m.z), t = wrap(Math.atan2(old[0] - m.x, old[2] - m.z) - Math.atan2(E[0] - m.x, E[2] - m.z) - Math.PI); cur = check(cam, g, old, E, rough(m, E, old, t, d, old[1] - m.y), 99); }
    q.job = { c, E, L: L.sort((a, b) => a.s - b.s), i: 0, cur, best: null };
  }
  const J = q.job, lim = () => Math.min(q.max, J.best?.s ?? 99, J.cur - .7); // 现在的机位还行，就不为一点点好处挪
  for (let n = 0; n < PER; n++) {
    const o = J.L[J.i++];
    if (!o || o.s >= lim()) { q.job = null; return J; }
    const s = check(cam, g, o.p, J.E, o.s, lim()); if (s < lim()) J.best = { s, p: o.p };
  }
  return undefined; // 还没挑完
}

export function hideShot(cam, g, dt) {
  const { m } = g, H = g.haul?.hunt, q = cam.hide ||= { k: 0, wait: 0, still: 0, at: null, p: null, l: null, fov: 50 };
  const under = H && m.duck > .6 && roofAt(g, m.x, m.z), safe = (H?.mode === 'search' || under) && !g.over && !g.win && !g.finish && m.mode === 'play' && !(m.ghost > 0) && !m.air && m.duck > .6 && m.speed < .5 && !cam.hand && !misty(g, m); // 躲在汽里就站远了拍：一大团白汽罩着它，比凑近看猫脸清楚
  q.still = safe ? q.still + dt : 0; if (!safe) q.sit = q.job = null;
  q.held = (q.held ?? 9) + dt;
  q.max = under ? 14 : GOOD; // 笼盖底下跟拍钻不进来，差一点的机位也比糊着一张盖子好
  if (q.still > .22 && (q.job || (q.wait -= dt) <= 0)) {
    const J = pick(cam, g, q);
    if (J !== undefined) {
      q.wait = .3;
      if (J?.best) {
        // 挪得过去就慢慢挪，中间隔着东西就直接切过去。切一次至少停两秒半，除非老鼠看不见了
        const cut = !clear(g, q.p || cam.p, J.best.p);
        if (!cut || q.held > 2.5 || J.cur > 40) { if (cut) { q.p = [...J.best.p]; q.l = null; q.k = 1; q.held = 0; } q.at = J.best.p; q.c = J.c; q.sit = true; }
      } else if (!J || J.cur > q.max) q.sit = null;
      else q.c = J.c;
    }
  }
  const on = safe && q.sit && q.still > .22;
  if (!on && q.k > 0 && q.p && (q.cut ??= clear(g, q.p, cam.p) ? 0 : 1)) q.k = 0;
  if (on) q.cut = null;
  q.k = clamp(q.k + dt * (on ? 2.4 : H?.mode === 'search' ? -2.6 : -5));
  if (!on && q.k <= 0) { q.p = q.l = null; q.at = null; return; }
  if (!on) return;
  const E = headOf(q.c), M = [m.x, m.y + .22, m.z], a = 1 - Math.exp(-dt * 2.4), P = q.p ||= [...q.at];
  for (let i = 0; i < 3; i++) P[i] += (q.at[i] - P[i]) * a;
  // 看两样中间：按张角取中，不按距离取中
  const dir = T => { const x = T[0] - P[0], y = T[1] - P[1], z = T[2] - P[2], h = Math.hypot(x, z); return [Math.atan2(x, z), Math.atan2(y, h)]; }, A = dir(M), B = dir([E[0], E[1] + .35, E[2]]), k = clamp(1.35 - Math.abs(wrap(B[0] - A[0]))) * .5;
  const yaw = A[0] + wrap(B[0] - A[0]) * k, pit = A[1] + Math.min((B[1] - A[1]) * .5, q.fov * Math.PI / 360 * .7) /* 老鼠不许掉到画面底下去 */, c = Math.cos(pit), L = [P[0] + Math.sin(yaw) * c * 3, P[1] + Math.sin(pit) * 3, P[2] + Math.cos(yaw) * c * 3];
  q.l ||= [...L]; for (let i = 0; i < 3; i++) q.l[i] += (L[i] - q.l[i]) * (1 - Math.exp(-dt * 4));
  q.fov += (clamp((B[1] - A[1]) * 180 / Math.PI + 19, 42, 66) - q.fov) * a;
}
// 叠到最后的镜头上
export function hideLens(cam, view, f, aspect) {
  const q = cam.hide; if (!(q?.k > 0) || !q.p) return f;
  const k = q.k * q.k * (3 - 2 * q.k), lens = cam.hideLens ||= view.clone();
  lens.up.set(0, 1, 0); lens.position.set(...q.p); lens.lookAt(...q.l);
  view.position.lerp(lens.position, k); view.quaternion.slerp(lens.quaternion, k);
  return f + (q.fov + 14 * clamp((1.2 - aspect) / .7) - f) * k;
}
