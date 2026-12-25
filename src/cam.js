// 镜头：跟在老鼠后面，低、近。默认看得到前面 10 单位的路。桌上的东西永远是实心的，不会变透明：老鼠快要被挡住时，镜头提前抬高、绕开、靠近；钻到树冠底下就跟着压低。
// 麻球追来时绕到侧后方、压低：老鼠和后面的球同时在画面里，球越来越大。
import { G } from './mouse.js';
import { LID } from './traps.js';
import { GOAL, GAP, CANDLES, flames } from './layout.js';
import { WIN } from './game.js';
import { GCUT, GULP } from './cats.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const FOV = 50, CAP = 1.0, PIT = 0.3, DIST = 2.75; // CAP：镜头自己最快每秒转多少（弧度）。玩的人自己甩的那部分不受限制
const TURN = [3, 2.4];
const FIRE = CANDLES.flatMap(flames), HOT = 0.85, ARMS = CANDLES.filter(c => c.kind === 'tree').flatMap(c => flames(c).slice(1).flatMap(([x, , z]) => [[x, c.y + 1.5, z, 0.2], [(x + c.x) / 2, c.y + 1.4, (z + c.z) / 2, 0.16]])), hot = (x, y, z, r = HOT) => ARMS.some(a => Math.abs(a[2] - z) < a[3] + 0.15 && Math.hypot(a[0] - x, a[1] - y, a[2] - z) < a[3] + 0.15) /* 高烛台的弯臂和烛盘 */ || FIRE.some(f => Math.abs(f[2] - z) < r && Math.hypot(f[0] - x, f[1] + 0.1 - y, f[2] - z) < r); // 火苗跟前是一团光，镜头凑近了整个画面都糊成橘色：离每朵火苗至少这么远
// ———— 空间里一点有没有东西：桌上的菜（高度图）加上会动的盖子、麻球、筷子。ahead：过几秒以后（盖子正在晃，过一会儿就扣下来；麻球在滚）————
const lidA = (l, ahead) => l.st === 'up' ? LID.tilt : l.st === 'shake' ? l.t + ahead < LID.wait ? LID.tilt : 0 : l.st === 'fall' ? ahead > 0 ? 0 : l.a : 0;
function inLid(l, x, y, z, r, ahead) { // 斜撑着的盖子：换到盖子自己的坐标里，当成一个扁圆顶
  const dz = z - l.z; if (dz > l.R + r || dz < -l.R - r || y > 1.9 + r) return false; const a = lidA(l, ahead), u = (x - l.x) * l.side + l.R, c = Math.cos(a), s = Math.sin(a), X = u * c + y * s - l.R, Y = -u * s + y * c, q = Math.hypot(X, dz); return q < l.R + r && Y > -r && Y < 0.1 + 0.4 * Math.pow(Math.max(0, 1 - (q / (l.R + r)) ** 2), 0.4) * l.R + r;
}
// 猫：头很大，抬得越高越往桌子里伸；抬起来以后两只前爪搭在桌沿上。r > 0 是问镜头放不放得下：站住了就当它马上要抬头，先让开
const CATS = { orange: [0.95, 1.95], black: [0.65, 1.45] };
function inCat(c, x, y, z, r) {
  const q = x * c.side; if (q < 4.9 || y > 4.2 + r) return false; const dz = (z - c.z) * c.dir; if (dz < -0.9 - r || dz > 3.3 + r) return false; const k = c.st === 'walk' || c.st === 'down' ? c.look : c.st === 'catch' ? 0 : r > 0 ? 1 : c.look, [head, paw] = CATS[c.id];
  return q > 7.15 - head * k - r || k > 0.6 && y < 1.05 + r && q > 7.15 - paw * k - r && (Math.abs(dz - 0.15) < 0.6 + r || Math.abs(dz - 2.25) < 0.6 + r);
}
// 猫拍下来的时候：一条胳膊伸到老鼠头顶（肩膀在桌边，肘拱得高），头和脖子也跟着探进来，停在爪子后面一点。镜头不能待在里面。down：按已经拍下来的样子算（提前避让用）
const near2 = (x, y, z, a, b) => { const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], u = clamp(((x - a[0]) * X + (y - a[1]) * Y + (z - a[2]) * Z) / (X * X + Y * Y + Z * Z)); return Math.hypot(a[0] + X * u - x, a[1] + Y * u - y, a[2] + Z * u - z); };
const REACH = { orange: { arm: 0.85, paw: 1.35, bend: 3.4, head: 1.65, hy: 2.7 }, black: { arm: 0.65, paw: 1.0, bend: 2.7, head: 1.2, hy: 2.0 } };
export function arm(g, x, y, z, r, down = 0) {
  for (const c of g.cats) if (c.st === 'aim' && c.t > 0.05 || c.st === 'slap' && c.t < 0.85) {
    const H = c.hit, k = REACH[c.id], up = c.st === 'aim' && !down, S = [c.side * 7.1, 2.1, c.z + c.dir], P = [H.x, H.y + (up ? 2.3 : 0.6), H.z], E = [P[0] * 0.5 + S[0] * 0.5, H.y + k.bend, P[2] * 0.5 + S[2] * 0.5]; if (near2(x, y, z, S, E) < k.arm + r || near2(x, y, z, E, P) < k.arm + r || Math.hypot(x - P[0], y - P[1], z - P[2]) < k.paw + r) return true;
    const dx = H.x - S[0], dz = H.z - S[2], L = Math.hypot(dx, dz) || 1, q = Math.max(0, Math.min(L - 1.2, 7.4) * (up ? clamp(c.t / 0.5) * 0.75 : 1) - 0.6) / L; if (near2(x, y, z, S, [S[0] + dx * q, H.y + k.hy, S[2] + dz * q]) < k.head + r) return true;
  } return false;
}
export const block = (g, x, y, z, r = 0, ahead = 0) => g.world.solid(x, y, z, r) || moving(g, x, y, z, r, ahead);
function moving(g, x, y, z, r, ahead) {
  for (const l of g.traps.lids) if (inLid(l, x, y, z, r, ahead)) return true; for (const c of g.cats) if (inCat(c, x, y, z, r)) return true;
  const b = g.traps.ball; if (b.st !== 'stuck') { const t = b.st === 'roll' ? ahead * b.v : 0, dx = x - b.x - Math.sin(b.yaw) * t, dy = y - b.y, dz = z - b.z - Math.cos(b.yaw) * t; if (dx * dx + dy * dy + dz * dz < (0.8 + r) ** 2) return true; } return false;
}
// 这一点在菜的下面（1）、上面（2）、里面（3），还是这里没有菜（0）。碗壁很薄又是斜的：一步从碗外面底下跨到碗里面上头，就是穿过了碗壁
const lvl = (k, top, bot, y) => k < 0 || top[k] < 0 ? 0 : y > top[k] ? 2 : y < bot[k] ? 1 : 3, cross = (a, b) => b === 3 || a + b === 3 && a > 0 && b > 0;
// 镜头身子有没有地方放：周围 r 以内都没有东西
const RIM = [...Array(10)].map((_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5)]);
export function tight(g, x, y, z, r, ahead = 0) {
  if (block(g, x, y, z, r, ahead)) return true; const w = g.world, A = lvl(w.cell(x, z), w.top, w.bot, y), B = lvl(w.fcell(x, z), w.ftop, w.fbot, y); for (const [a, b] of RIM) { const X = x + a * r, Z = z + b * r; if (block(g, X, y, Z, r * 0.4, ahead) || cross(A, lvl(w.cell(X, Z), w.top, w.bot, y)) || cross(B, lvl(w.fcell(X, Z), w.ftop, w.fbot, y))) return true; }
  for (const l of g.traps.lids) if ((l.st === 'up' || l.st === 'shake') && y < 1.4 && Math.hypot(x - l.x - l.side * 0.53 * l.R, z - l.z) < r + 0.06) return true; // 撑盖子的筷子
  const s = g.world.stick(x, z); return !!s && Math.abs(s.w) < 0.3 + r && Math.abs(y - s.y) < 0.12 + r;
}
const inSolids = (w, x, y, z) => { for (const s of w.solids) if (y < s.y1 && y > s.y0 && Math.hypot(x - s.x, z - s.z) < s.r) return true; return false; };
// 从镜头看老鼠，露出多少（0..1）：身上高低三个点
const BODY3 = [[0.5, 0.36], [0.32, 0.36], [0.15, 0.28]];
export function seen(g, px, py, pz, x, y, z, ahead = 0) {
  let v = 0; for (const [h, k] of BODY3) { const dx = px - x, dy = py - y - h, dz = pz - z, L = Math.hypot(dx, dy, dz), n = Math.max(3, Math.ceil(L / 0.09)); let ok = true, A = 0, B = 0; const w = g.world; for (let i = Math.ceil(0.18 / L * n); i < n; i++) { const t = i / n, X = x + dx * t, Y = y + h + dy * t, Z = z + dz * t, a = lvl(w.cell(X, Z), w.top, w.bot, Y), b = lvl(w.fcell(X, Z), w.ftop, w.fbot, Y); if (cross(A, a) || cross(B, b) || w.solids.length && inSolids(w, X, Y, Z) || Y < 0.01 && w.onTable(X, Z) || moving(g, X, Y, Z, 0, ahead)) { ok = false; break; } A = a; B = b; } if (ok) v += k; } return v;
}
const WAYS = [...Array(26)].map((_, i) => { const k = i < 13 ? i : i + 1, v = [k % 3 - 1, Math.floor(k / 3) % 3 - 1, Math.floor(k / 9) - 1], l = Math.hypot(...v); return v.map(x => x / l); });
const PITS = [0, 0.12, 0.25, 0.4, 0.58, 0.8, 1.02, -0.12, -0.24, -0.36], TURNS = [0, 0.28, -0.28, 0.55, -0.55, 0.85, -0.85], LOOK = [[0.22, 0.9], [0.5, 0.7], [0.85, 0.45]]; // LOOK：往前猜几秒、多要紧

export class Cam {
  constructor(g) { this.p = [0, 0, 0]; this.l = [0, 0, 0]; this.yaw = g.m.yaw; this.pit = PIT; this.d = DIST; this.f = [g.m.x, g.m.y, g.m.z]; this.a = [0, 0]; this.fov = FOV; this.sh = 0; this.ns = 0; this.t = 0; this.sx = this.sy = 0; this.want = [PIT, DIST, 0]; this.sv = {}; this.pull = 0; this.off = 0; this.yr = 0; this.chase = 0; this.wide = 0; this.cake = 0; this.roof = 0.42; this.win = 0; this.side = 0; this.rush = 0; this.lost = 0; this.n = 0; this.list = []; this.arms = []; /* 画面里猫的胳膊和头现在真正的位置（main.js 每步给）：[起点, 终点, 粗细] */ }
  free(g, x, y, z, tx, ty, tz) { const w = g.world, n = 12, b = g.traps.ball; for (let i = 2; i <= n; i++) { const t = i / n, X = tx + (x - tx) * t, Y = ty + (y - ty) * t, Z = tz + (z - tz) * t; if (w.solid(X, Y, Z, 0.04 + 0.08 * t)) return t; if (b.st === 'roll' && Math.hypot(X - b.x, Y - b.y, Z - b.z) < 0.85) return t; } const s = w.stick(x, z); if (s && Math.abs(s.w) < 0.32 && Math.abs(y - s.y) < 0.2) return 0.95; return 2; }
  place(yaw, pit, d, t) { const c = Math.cos(pit); return [t[0] + Math.sin(yaw) * c * d, t[1] + Math.sin(pit) * d, t[2] + Math.cos(yaw) * c * d]; }
  spring(k, to, w, dt, vmax) { const v = this.sv[k] || 0, x = this[k]; let a = w * w * (to - x) - 2 * w * v, n = clamp(v + a * dt, -vmax, vmax); this.sv[k] = n; this[k] = x + n * dt; }
  glide(k, to, dt, lo, hi, rate = 2.6, acc = 3.2) { const v = this.sv[k] || 0, w = clamp((to - this[k]) * rate, lo, hi), n = v + clamp(w - v, -acc * dt, acc * dt); this.sv[k] = n; this[k] += n * dt; }

  step(g, inYaw, inPit, dt) {
    const was = [[...this.p], [...this.l]]; const m = g.m, O = g.over, W = g.win, w = g.world, L = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r)); this.t += dt;
    while (this.ns < g.shakes.length) { this.sh = 1; this.ns++; } this.sh *= Math.exp(-dt * 6.5); const q = this.sh * this.sh * 0.085; this.sx = Math.sin(this.t * 71) * q; this.sy = Math.sin(this.t * 89 + 1) * q;
    const px = O && O.kind === 'ball' ? g.traps.ball.x : O && O.kind === 'basket' ? O.lid.x : m.x, pz = O && O.kind === 'ball' ? g.traps.ball.z : O && O.kind === 'basket' ? O.lid.z + 0.9 : m.z, near = clamp((m.vx * Math.sin(this.yaw) + m.vz * Math.cos(this.yaw)) / 2.5) * 14; this.f[0] = L(this.f[0], px, 14 + near); this.f[2] = L(this.f[2], pz, 14 + near); const my = O && O.kind === 'fall' ? Math.max(m.y, -1.2) : m.y; this.f[1] = L(this.f[1], my, m.air ? 5 : 8);
    const lag = m.slide || m.vy < -2 ? 0.1 : 0.24; if (my < this.f[1] - lag) this.f[1] += (my + lag - this.f[1]) * Math.min(1, dt * 14); const hi = 0.13 * (this.d - this.pull); if (my > this.f[1] + hi) this.f[1] += (my - hi - this.f[1]) * Math.min(1, dt * 14);
    const y0 = this.yaw; this.yaw = wrap(this.yaw + wrap(inYaw - this.yaw) * (1 - Math.exp(-dt * 7))); this.yr = L(this.yr, wrap(this.yaw - y0) / dt, 20);
    const ball = g.traps.ball, ch = (ball.st === 'loose' || ball.st === 'roll' || ball.st === 'stuck' && ball.t < 0.4) && !O ? 1 : 0; this.chase = L(this.chase, ch, ch ? 5 : 1.8); const aim = g.cats.some(c => c.st === 'aim' || c.st === 'slap') ? 1 : 0; this.wide = L(this.wide, aim, aim ? 5 : 2); this.cake = L(this.cake, O ? { cat: 1, trap: 1, basket: 0.5 }[O.kind] || 0 : 0, 3.2);
    let roof = 9; for (const [a, b] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]]) { const k = w.fcell(this.f[0] + a, this.f[2] + b); if (k >= 0 && w.ftop[k] >= 0) roof = Math.min(roof, w.fbot[k] - this.f[1]); } this.roof = L(this.roof, clamp(roof - 0.14, 0.24, 0.42), 6); const T = [this.f[0], this.f[1] + this.roof * (1 - this.cake) + 0.15 * this.cake, this.f[2]];
    const gy = m.air || m.plat >= 0 ? null : w.ground(m.x - Math.sin(this.yaw) * 0.9, m.z - Math.cos(this.yaw) * 0.9, m.y + 0.1, 0.1).h; if (gy !== null) this.dr = clamp((m.y - Math.max(0, gy) - 0.22) / 0.5); else if (m.plat >= 0) this.dr = 0.35; this.crest = L(this.crest ?? 0, this.dr || 0, 2.6); // 前面是下坡、在红汤里跳：抬高一点，看得见落脚的地方
    const base = PIT + 0.28 * this.crest + inPit + 0.14 * this.wide + 0.35 * this.cake, D0 = DIST + 0.35 * this.crest + 0.5 * this.wide - 0.5 * this.cake;
    if (W) { this.win = L(this.win, W.t > 0.9 ? 1 : 0, 2.2); }
    // 麻球卡住了：从侧后方那个机位接着往老鼠背后转，慢慢转，不甩过去
    if (!ch && this.cq?.on) { this.cq.on = false; const v = [0, 1, 2].map(i => was[0][i] - T[i]), d = Math.hypot(...v); this.d = d; this.pit = Math.asin(v[1] / d); this.off = wrap(Math.atan2(v[0], v[2]) - this.yaw); this.sv = {}; this.pull = 0; this.want = [this.pit, d, this.off]; this.ej = [0, 0, 0]; this.re = 2; }
    // 老鼠过一会儿在哪（跳在半空的算到落地）
    const F = LOOK.map(([t]) => { let x = m.x, y = m.y, z = m.z, v = m.vy; const n = Math.max(1, Math.round(t / 0.05)); for (let i = 0; i < n; i++) { const X = x + m.vx * 0.05, Z = z + m.vz * 0.05; if (m.air) { v -= G * 0.05; y += v * 0.05; const h = w.ground(X, Z, y + 0.2, 0).h; if (h > -9 && y < h) y = h; } else { const h = w.ground(X, Z, y, 0.5); if (h.h < -9) break; if (w.solid(X, y + 0.3, Z)) break; if (h.h > y - 0.5) y = h.h; } x = X; z = Z; } return [x, y, z]; });
    // 挑机位：先按「好看」排队，再一个一个看老鼠露不露得出来——现在，和往后 0.2、0.5、0.85 秒。露不出来的要多扣分，所以会提前让开
    if (this.n++ % 2 === 0 || this.want.old) {
      const L0 = this.list, W0 = this.want; let c = 0; for (const dp of PITS) { const pit = clamp(base + dp, -0.06, 1.3); if (dp < -0.12 && this.roof > 0.36) continue; for (let k = 0; k < 5; k++) { const d = k === 0 ? D0 : k === 1 ? D0 * 0.8 : k === 2 ? 1.7 : k === 3 ? 1.3 : 1.0; for (const dy of TURNS) { const o = L0[c++] ||= [0, 0, 0, 0]; o[0] = pit; o[1] = d; o[2] = dy; o[3] = Math.abs(dp) * (dp < 0 ? this.roof < 0.36 ? 0.5 : 1.1 : 0.9) + Math.max(0, D0 - d) * 0.55 + (k === 4 ? 0.3 : 0) + Math.abs(dy) * 1.0 + Math.abs(pit - W0[0]) * 0.35 + Math.abs(d - W0[1]) * 0.15 + Math.abs(dy - W0[2]) * 0.4 + Math.abs(pit - this.pit) * 0.25 + Math.abs(dy - this.off) * 0.35; } } }
      const Q = L0.slice(0, c).sort((a, b) => a[3] - b[3]); let best = null, bs = 1e9; const tryAll = Q => { for (const q of Q) {
        let s = q[3]; if (s >= bs) break; const [pit, d, dy] = q, p = this.place(this.yaw + dy, pit, d, T); if (tight(g, p[0], p[1], p[2], 0.17) || hot(...p, 0.9)) continue; if (tight(g, p[0], p[1], p[2], 0.24)) s += 0.25; s += 2.6 * (1 - seen(g, p[0], p[1], p[2], m.x, m.y, m.z)); if (s >= bs) continue; if (hot(...p, 1.15)) s += 0.3; if (aim) { if (arm(g, p[0], p[1], p[2], 0.5) || arm(g, p[0], p[1], p[2], 0.5, 1)) s += 1.5; for (const t of [0.12, 0.25, 0.4, 0.6]) if (arm(g, m.x + (p[0] - m.x) * t, m.y + 0.3 + (p[1] - m.y - 0.3) * t, m.z + (p[2] - m.z) * t, 0, 1)) { s += 0.9; break; } } // 也别让拍下来的胳膊夹在镜头和老鼠中间
        for (let i = 0; i < 3 && s < bs; i++) { const [t, k] = LOOK[i], f = F[i], n = this.place(this.yaw + clamp(this.yr, -2, 2) * t * 0.5 + dy, pit, d, [f[0], f[1] + T[1] - this.f[1], f[2]]); s += k * (1 - seen(g, n[0], n[1], n[2], f[0], f[1], f[2], t)) + (block(g, n[0], n[1], n[2], 0.12, t) ? 0.35 * k : 0); }
        if (s < bs) { bs = s; best = q; }
      } }; tryAll(Q);
      if (bs > 2 && (this.lost > 0.2 || Math.abs(W0[2]) > 1)) { let i = 0; const X = this.far ||= []; for (const pit of [0.25, 0.5, 0.9]) for (const d of [D0 * 0.8, 1.7]) for (const dy of [1.2, -1.2, 1.7, -1.7, 2.3, -2.3]) { const o = X[i++] ||= [0, 0, 0, 0]; o[0] = pit; o[1] = d; o[2] = dy; o[3] = 0.6 + Math.abs(dy) * 0.5 + Math.abs(dy - W0[2]) * 0.4 + Math.abs(dy - this.off) * 0.15 + Math.abs(pit - W0[0]) * 0.2; } tryAll(X.sort((a, b) => a[3] - b[3])); } // 身后的机位全看不见（钻在大盘子的盘沿底下、脸朝外）：绕到侧面、外面去看
      this.score = bs; if (best) this.want = [best[0], best[1], best[2]];
    }
    const wp = this.want, now = was[0], hid = 1 - seen(g, now[0], now[1], now[2], m.x, m.y, m.z), ph = this.place(this.yaw + this.off, this.pit, this.d, [F[0][0], F[0][1] + T[1] - this.f[1], F[0][2]]), hid2 = 1 - seen(g, ph[0], ph[1], ph[2], ...F[0], 0.22), worry = aim && (arm(g, ...now, 0.4) || arm(g, ...now, 0.4, 1)) ? 1 : Math.max(hid, hid2 * 0.8); this.rush = L(this.rush, worry, worry > this.rush ? 14 : 3);
    { const v = 0.9 + 0.5 * this.rush; this.glide('pit', wp[0], dt, -v, v, 2.6 + 2 * this.rush, 3 + 4 * this.rush); } this.spring('d', wp[1], 5 + 6 * this.rush, dt, 6); this.glide('off', wp[2], dt, Math.min(0, -CAP - this.yr), Math.max(0, CAP - this.yr), 2.4 + 2 * this.rush, 3 + 3 * this.rush);
    // 顺着视线往前凑：镜头要进到东西里了，马上凑；老鼠整个看不见超过 0.12 秒（细蜡烛一晃而过不算），也凑到挡着的东西前面
    let pull = 0; const dir = this.yaw + this.off, at = k => this.place(dir, this.pit, this.d - k, T), lost = p => seen(g, p[0], p[1], p[2], m.x, m.y, m.z) < 0.3; this.lost = hid > 0.7 ? this.lost + dt : Math.max(0, this.lost - dt * 0.6); const gap = this.lost > 0.12; while (pull < this.d - 0.8 && (p => tight(g, p[0], p[1], p[2], 0.16) || gap && lost(p))(at(pull))) pull += 0.06; if (pull >= this.d - 0.8 && gap) { pull = 0; while (pull < this.d - 0.8 && (p => tight(g, p[0], p[1], p[2], 0.16))(at(pull))) pull += 0.06; } this.pull = pull > this.pull ? Math.min(pull, this.pull + dt * 11) : this.pull + (pull - this.pull) * (1 - Math.exp(-dt * 2.2));
    this.p = at(this.pull); const kd = clamp((this.d - this.pull) / DIST, 0.3, 1.2), f = (0.9 - 0.75 * this.cake) * kd, up = 0.2 * kd * (1 - this.cake); this.l = [T[0] - Math.sin(dir) * f, T[1] + up, T[2] - Math.cos(dir) * f]; this.fov = L(this.fov, FOV + (m.slide ? 6 : 0) + (m.speed > 2.6 ? 2 : 0) + 4 * this.chase, 3);
    if (this.re > 0.01) { if (this.re === 2) { this.re = 1; this.rl = was[1].map((x, i) => x - this.l[i]); } for (let i = 0; i < 3; i++) this.l[i] += this.rl[i] * this.re; this.re *= Math.exp(-dt * 3); }
    // 麻球在追：从左边侧后方看（右边是饭山）。每一步试一圈机位，挑老鼠和球都看得见、都在框里、又低的那个，慢慢移过去；离球始终留一段，不会切进球里
    if (ch && !W) {
      const b = ball, R = 0.8, q = this.cq ||= { h: 0.15, a: -1.15, p: 0.25, d: 4, n: 0 }, near = (P, t) => { const vx = P[0] - t[0], vy = P[1] - t[1], vz = P[2] - t[2], u = clamp(((b.x - t[0]) * vx + (b.y - t[1]) * vy + (b.z - t[2]) * vz) / (vx * vx + vy * vy + vz * vz)); return Math.hypot(t[0] + vx * u - b.x, t[1] + vy * u - b.y, t[2] + vz * u - b.z); };
      {
        const want = b.st === 'roll' ? wrap(b.yaw + Math.PI) : 0.15; q.h += wrap(want - q.h) * (1 - Math.exp(-dt * 3)); let bs = 1e9, bw = null; const C = this.balls ||= [], lift = 0.2 + 0.7 * clamp((GAP.z + 3.2 - m.z) / 1.3) /* 快到两只大碗中间了：碗很高，先抬起来，从碗上面看 */; let c = 0;
        for (const f of [0.55, 0.75, 0.95, 1.15, 1.35, 1.6, 1.85, 0.3]) for (const p of [0.12, 0.2, 0.3, 0.42, 0.56, 0.72, 0.9, 1.08]) for (const d of [3.4, 4, 4.8]) { const o = C[c++] ||= [0, 0, 0, 0], a = q.h - f; o[0] = a; o[1] = p; o[2] = d; o[3] = 1.5 * (p > lift ? p - lift : lift > 0.25 ? 0.6 * (lift - p) : 0) + 0.25 * Math.abs(d - 4) + 0.6 * Math.abs(f - 0.95) + (q.n ? 0.7 * Math.abs(wrap(a - q.a)) + 0.6 * Math.abs(p - q.p) + 0.25 * Math.abs(d - q.d) : 0); }
        for (const [a, p, d, c0] of C.sort((a, b) => a[3] - b[3])) {
          let c = c0; if (c >= bs) break; const P = this.place(a, p, d, T), db = Math.hypot(P[0] - b.x, P[1] - b.y, P[2] - b.z); if (db < R + 1.5 || near(P, T) < R + 0.05 || tight(g, P[0], P[1], P[2], 0.14)) continue; c += 3 * (1 - seen(g, P[0], P[1], P[2], m.x, m.y, m.z)); if (c >= bs) continue;
          for (let i = 0; i < 3 && c < bs; i++) { const f = F[i], t = LOOK[i][0], Q = this.place(a, p, d, [f[0], f[1] + T[1] - this.f[1], f[2]]); c += [1.6, 1.2, 0.5][i] * (1 - seen(g, Q[0], Q[1], Q[2], f[0], f[1], f[2], t)); } if (c >= bs) continue; for (let i = 1; i < 9; i++) { const t = i / 10; if (t * db > R && w.solid(b.x + (P[0] - b.x) * t, b.y + (P[1] - b.y) * t, b.z + (P[2] - b.z) * t, 0.05)) c += 0.1; }
          const la = Math.atan2(T[0] + (b.x - T[0]) * 0.42 - P[0], T[2] + (b.z - T[2]) * 0.42 - P[2]), am = Math.abs(wrap(Math.atan2(T[0] - P[0], T[2] - P[2]) - la)), ab = Math.abs(wrap(Math.atan2(b.x - P[0], b.z - P[2]) - la)) + Math.asin(Math.min(0.95, R / db)); c += 5 * Math.max(0, am - 0.5) + 2 * Math.max(0, ab - 0.74); if (c < bs) { bs = c; bw = [a, p, d]; }
        }
        if (bw) { const r = q.n ? 1 - Math.exp(-dt * 4) : 1; q.n = 1; q.a += wrap(bw[0] - q.a) * r; q.p += (bw[1] - q.p) * r; q.d += (bw[2] - q.d) * r; } q.A = [T[0] + (b.x - T[0]) * 0.42, T[1] - 0.05 + (b.y - T[1]) * 0.42, T[2] + (b.z - T[2]) * 0.42];
      }
      if (q.n) { q.on = true; const k = clamp(this.chase * 1.08), e = k * k * (3 - 2 * k); let pl = 0; while (pl < q.d - 1 && (P => w.solid(P[0], P[1], P[2], 0.1))(this.place(q.a, q.p, q.d - pl, T))) pl += 0.05; const P = this.place(q.a, q.p, q.d - pl, T); for (let i = 0; i < 3; i++) { this.p[i] += (P[i] - this.p[i]) * e; this.l[i] += (q.A[i] - this.l[i]) * e; }
        const dx = this.p[0] - b.x, dy = this.p[1] - b.y, dz = this.p[2] - b.z, db = Math.hypot(dx, dy, dz), o = R + 1.1; if (db < o && b.st !== 'stuck') { const u = o / (db || 1); this.p = [b.x + dx * u, b.y + Math.max(dy, 0) * u, b.z + dz * u]; } }
    }
    // 掉下桌子。两边：一踩空就切到桌子外面的低机位，猫正脸张着嘴等，老鼠从上面掉进去；两头没有猫，镜头探出去往下看
    if (O && O.kind === 'fall') { const c = O.cat && g.cats.find(c => c.id === O.cat);
      if (c) { if (O.t < GCUT) this.p = was[0]; /* 切镜头以前这几帧原地不动，不跟着往下钻进旁边的蒸笼 */ else { const H = c.hit, s = c.side, u = clamp((O.t - GCUT) / 1.5), y = 0.55 * Math.max(0, 1 - O.t / GULP); this.p = [H.x + s * (3.3 - 0.5 * u), H.y - 0.55, H.z + c.dir * (4.9 - 0.9 * u)]; this.l = [H.x + s * 0.25, H.y + 0.25 + y, H.z - c.dir * 0.4]; this.fov = 46; } }
      else { const k = clamp(O.t / 0.4), e = k * k * (3 - 2 * k), P = [m.x + 0.6, Math.max(m.y, -4.6) + 1.7, m.z + Math.sign(m.z) * 2.5], A = [m.x, Math.max(m.y, -4.6) + 0.2, m.z]; for (let i = 0; i < 3; i++) { this.p[i] += (P[i] - this.p[i]) * e; this.l[i] += (A[i] - this.l[i]) * e; } } }
    if (!O && !W && m.y < -0.04 && Math.abs(m.x) > 7) this.p = was[0]; // 刚踩空、还没判输：镜头停在原地，只低头看着它掉
    // 赢了：先仰头看塔尖，大桃子滚下来镜头跟着落；再退到远处，两只猫从两边扑进来，整只都在画面里；最后低下来看老鼠溜走
    if (W) {
      const E = (a, b) => { const u = clamp((W.t - a) / (b - a)); return u * u * (3 - 2 * u); }, zc = W.z + 1.5, k1 = E(0.05, 0.6), k2 = E(WIN.land - 0.1, WIN.cats + 0.45), k3 = E(WIN.run + 0.35, WIN.stop + 0.4), P = g.peach, y = P ? P.y : 0;
      const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), p1 = [W.x * 0.5 + 0.35, 1.0, W.z + 6.1], l1 = [GOAL.x + (W.x - GOAL.x) * 0.5, 1.5 + 0.42 * y, GOAL.z + (W.z - GOAL.z) * 0.5], p2 = mix([0.5, 2.9, zc + 10], [m.x + 0.3, 0.8, m.z + 4.4], k3), l2 = mix([0, 2.7, zc], [m.x, 1.75, m.z], k3); // 最后推到老鼠跟前，头顶大桃子，背后整座桃塔
      this.side = k3; // 成绩卡片在右边（竖屏在下边）：画面整个往另一边挪，三样都露全
      this.p = mix(mix(this.p, p1, k1), p2, k2); this.l = mix(mix(this.l, l1, k1), l2, k2); this.fov += (56 - this.fov) * k1; this.fov += (50 - this.fov) * k2;
    }
    // 最后一道：镜头身子还是碰到东西，就朝最近的空地方让开；挑让开以后还看得见老鼠的。看的方向跟着一起平移，所以画面不会猛转
    if (!W && !(O && O.kind === 'fall')) {
      const p = this.p, j = this.ej ||= [0, 0, 0], c = Math.cos(dir), s = Math.sin(dir), inArm = (x, y, z, k) => arm(g, x, y, z, k) || this.arms.some(a => near2(x, y, z, a[0], a[1]) < a[2] + k), bad = (x, y, z, k) => tight(g, x, y, z, k) || hot(x, y, z) || inArm(x, y, z, k); let e = [0, 0, 0], on = false; const blind = this.lost > 0.15 && seen(g, p[0], p[1], p[2], m.x, m.y, m.z) < 0.3; // 凑近了还是整个看不见：也挪到最近的看得见的地方
      if (blind || bad(p[0], p[1], p[2], 0.17)) { let bs = 1e9; for (let r = 0.05; r < 1.4 && r < bs; r += r < 0.3 ? 0.05 : 0.1) for (const [a, b, f] of WAYS) { const x = (c * a + s * f) * r, y = b * r, z = (c * f - s * a) * r; let q = r + 0.25 * Math.hypot(x - j[0], y - j[1], z - j[2]); if (q >= bs || Math.hypot(p[0] + x - m.x, p[1] + y - m.y - 0.3, p[2] + z - m.z) < 0.75 || bad(p[0] + x, p[1] + y, p[2] + z, 0.17)) continue; q += (blind ? 1.5 : 0.6) * (1 - seen(g, p[0] + x, p[1] + y, p[2] + z, m.x, m.y, m.z)); if (q < bs) { bs = q; e = [x, y, z]; on = true; } } }
      for (let i = 0; i < 3; i++) j[i] = L(j[i], e[i], on ? 14 : 3.5); if (on && ((x, y, z) => tight(g, x, y, z, 0.155) || inArm(x, y, z, 0.2))(p[0] + j[0], p[1] + j[1], p[2] + j[2])) for (let i = 0; i < 3; i++) j[i] = e[i]; for (let i = 0; i < 3; i++) { p[i] += j[i]; this.l[i] += j[i] * 0.7; }
      if (this.chase < 0.05) { const l = this.l, X = l[0] - p[0], Z = l[2] - p[2], h = Math.hypot(X, Z), a = Math.atan2(X, Z), b = Math.atan2(l[1] - p[1], h), ex = m.x - p[0], ez = m.z - p[2], ha = wrap(Math.atan2(ex, ez) - a), hb = Math.atan2(m.y + 0.3 - p[1], Math.hypot(ex, ez)) - b, da = ha - clamp(ha, -0.26, 0.26), db = hb - clamp(hb, -0.28, 0.28); if (da || db) { const D = Math.hypot(h, l[1] - p[1]), c = Math.cos(b + db) * D; this.l = [p[0] + Math.sin(a + da) * c, p[1] + Math.sin(b + db) * D, p[2] + Math.cos(a + da) * c]; } } // 让开以后老鼠还得在画面中间一带
    }
    // 画面自己最快转多少（弧度/秒，左右 TURN[0]、上下 TURN[1]）。让位让得再急，看的方向也只能慢慢跟上，不会猛甩。玩的人自己转的那部分不算
    if (!W && !O && this.n > 3) {
      const D = (P, l) => { const x = l[0] - P[0], y = l[1] - P[1], z = l[2] - P[2], h = Math.hypot(x, z); return [Math.atan2(x, z), Math.atan2(y, h), Math.hypot(h, y)]; }, A = D(...was), B = D(this.p, this.l), me = wrap(this.yaw - y0), dy = wrap(B[0] - A[0]) - me, dp = B[1] - A[1], Y = clamp(dy, -TURN[0] * dt, TURN[0] * dt), Q = clamp(dp, -TURN[1] * dt, TURN[1] * dt);
      if (Y !== dy || Q !== dp) { const y = A[0] + me + Y, q = clamp(A[1] + Q, -1.5, 1.5), c = Math.cos(q) * B[2]; this.l = [this.p[0] + Math.sin(y) * c, this.p[1] + Math.sin(q) * B[2], this.p[2] + Math.cos(y) * c]; }
    }
  }
  apply(cam) { cam.position.set(this.p[0] + this.sx, this.p[1] + this.sy, this.p[2]); cam.up.set(this.sx * 0.5, 1, 0); cam.lookAt(this.l[0], this.l[1] + this.sy * 0.5, this.l[2]); const f = cam.aspect < 1 ? 2 * Math.atan(Math.tan(this.fov * Math.PI / 360) * Math.min(1.45, 0.62 + 0.38 / cam.aspect) * (1 + 0.3 * this.side)) * 180 / Math.PI : this.fov; if (cam.fov !== f) { cam.fov = f; cam.updateProjectionMatrix(); } if (this.side > 0) { const a = cam.aspect, H = 1000, w = Math.round(H * a), tall = a < 1; cam.setViewOffset(w, H, tall ? 0 : w * 0.215 * this.side, tall ? H * 0.238 * this.side : 0, w, H); } else if (cam.view?.enabled) cam.clearViewOffset(); cam.updateMatrixWorld(); }
}
