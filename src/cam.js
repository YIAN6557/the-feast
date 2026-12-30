import { strikeView } from './swat_cam.js';
import { spinCamera } from './spin_cats.js';
// 镜头：跟在老鼠后面，低、近。默认看得到前面 10 单位的路。桌上的东西永远是实心的，不会变透明：老鼠快要被挡住时，镜头提前抬高、绕开、靠近；钻到树冠底下就跟着压低。
// 麻球追来时绕到侧后方、压低：老鼠和后面的球同时在画面里，球越来越大。
import { G } from './mouse.js';
import { cupShot } from './cup_shot.js';
import { hideShot, hideLens } from './hide_cam.js';
import { LID } from './traps.js';
import { TOWER } from './escape_traps.js';
import { GOAL, GAP, RICE, CANDLES, FOREST, POT, flames } from './layout.js';
import { WIN } from './game.js';
import { GCUT, GULP } from './cats.js';
const TU = { hide: 4, look: 1, more: 2.2, spin: 3.4, acc: 2.4, turn: 4.5, urge: 1.5, cut: 0.4 }; // 老鼠看不见时：整个看不见的机位多扣几分；三步以后挡住扣几分；最好的机位还高过几分就去侧面、对面找；绕过去时转多快、多急；看的方向最多转多快（弧度/秒）；挡久了再快几成；挡过几秒直接切
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const FOV = 50, CAP = 1.0, PIT = 0.3, DIST = 2.75; // CAP：镜头自己最快每秒转多少（弧度）。玩的人自己甩的那部分不受限制
const TURN = [3, 2.4];
const narrowChase = aspect => clamp((0.9 - aspect) / 0.45);
const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
// 半屏归一化坐标。过了 k 就逐渐跟紧，再多偏 0.12 个半屏为限。
const edge = (u, k) => Math.abs(u) <= k ? u : Math.sign(u) * (k + 0.12 * Math.tanh((Math.abs(u) - k) / 0.12));
const FIRE = CANDLES.flatMap(flames), HOT = 1.0, ARMS = CANDLES.filter(c => c.kind === 'tree').flatMap(c => flames(c).slice(1).flatMap(([x, , z]) => [[x, c.y + 1.5, z, 0.2], [(x + c.x) / 2, c.y + 1.4, (z + c.z) / 2, 0.16]])), hot = (x, y, z, r = HOT) => ARMS.some(a => Math.abs(a[2] - z) < a[3] + 0.15 && Math.hypot(a[0] - x, a[1] - y, a[2] - z) < a[3] + 0.15) /* 高烛台的弯臂和烛盘 */ || FIRE.some(f => Math.abs(f[2] - z) < r && Math.hypot(f[0] - x, f[1] + 0.1 - y, f[2] - z) < r); // 火苗跟前是一团光，镜头凑近了整个画面都糊成橘色：离每朵火苗至少这么远
// ———— 空间里一点有没有东西：桌上的菜（高度图）加上会动的盖子、麻球、筷子。ahead：过几秒以后（盖子正在晃，过一会儿就扣下来；麻球在滚）————
// 返程的门廊多撑开一截。高角度时撑杆、桌面、盖子形成等边三角形。
// 碰杆的脚仍在判定点。杆从底下往后滑，盖子跟着落，镜头用同一副姿势避让。
const stands = new WeakMap();
export function returnLid(l) {
  let q = stands.get(l);
  if (q?.st === l.st && q.t === l.t) return q;
  if (!q) {
    q = { rod: [[l.x + l.side * (l.R - .06), 0, l.z], [0, 0, l.z], .05] };
    stands.set(l, q);
  }
  q.st = l.st; q.t = l.t;
  const f = l.st === 'shake' ? clamp(l.t / (LID.wait * 1.6)) : 0;
  const a = q.angle = l.st === 'up' ? Math.PI / 3 :
    l.st === 'shake' ? Math.PI / 3 - f * f * (.16 - .032 * Math.sin(l.t * 32)) :
    l.st === 'fall' ? .88 * (1 - clamp(l.t / LID.fall) ** 2) : 0;
  const [base, tip] = q.rod, len = q.length = 2 * l.R - .06;
  tip[0] = l.x + l.side * (len * Math.cos(a) - l.R);
  tip[1] = len * Math.sin(a);
  base[2] = l.z - Math.sqrt(Math.max(0, len * len - (tip[0] - base[0]) ** 2 - tip[1] ** 2));
  return q;
}
const lidA = (l, ahead) => l.st === 'up' ? LID.tilt : l.st === 'shake' ? l.t + ahead < LID.wait ? LID.tilt : 0 : l.st === 'fall' ? ahead > 0 ? 0 : l.a : 0;
export function inLid(l, x, y, z, r, ahead, rear = false) { // 斜撑着的盖子：换到盖子自己的坐标里，当成一个扁圆顶
  const dz = z - l.z; if (dz > l.R + r || dz < -l.R - r || y > 2 + r) return false;
  const a = !rear ? lidA(l, ahead) :
    ahead > 0 && (l.st === 'fall' || l.st === 'shake' && l.t + ahead >= LID.wait * 1.6) ? 0 : returnLid(l).angle;
  const u = (x - l.x) * l.side + l.R, c = Math.cos(a), s = Math.sin(a), X = u * c + y * s - l.R, Y = -u * s + y * c, q = Math.hypot(X, dz); return q < l.R + r && Y > -r && Y < 0.1 + 0.4 * Math.pow(Math.max(0, 1 - (q / (l.R + r)) ** 2), 0.4) * l.R + r;
}
// 往回跑：镜头不钻到斜撑着的盖子底下去，那里只拍得到一大块竹板
const underLid = (g, x, y, z, r) => { if (g.haul && y < 1.7) for (const l of MV || g.traps.lids) if (l.st !== 'down') { const X = x - l.x, Z = z - l.z, k = l.R + r + .12; if (X * X + Z * Z < k * k && y < .4 + (X * l.side + l.R) * .78) return true; } return false; };
export const lidAt = (g, x, y, z, r = 0) => g.traps.lids.some(l => inLid(l, x, y, z, r, 0, !!g.haul));
// 猫平时（没在拍）占的地方：头、两只搭在桌沿上的前爪、胸口，几根粗棍子，照画面里真的网格量的。坐标：离桌子中线多远、多高、顺着它走的方向往前多少。UP 抬起头来，LOW 在桌边走
const UP = { orange: [[[8, 2.4, 0.85], [7.75, 2, 0.3], 1.3], [[5.8, 0.3, 0.2], [6.9, 0.85, 0.4], 0.45], [[5.75, 0.3, 2.2], [6.95, 0.85, 2.3], 0.48], [[7.9, 0.4, 1.3], [8.4, -0.6, 1.9], 1.3]], black: [[[7.6, 1.35, 1.15], [7.5, 1.3, 1.25], 0.88], [[6.15, 0.25, 0.5], [7, 0.3, 0.4], 0.38], [[6.1, 0.25, 1.9], [7, 0.35, 1.9], 0.38], [[7.9, -0.1, 0.6], [9.4, -0.4, -0.2], 0.85]] }, LOW = [[[8.5, -0.15, 0.7], [8.5, -0.15, 0.7], 0.95], [[8.9, -1.2, -0.6], [9.2, -1.3, -4.6], 1.1]];
function bodyOf(c, room) { // room：问镜头放不放得下。站住了就当它马上要抬头，先让开
  if (c.st === 'catch') return []; const rest = c.st === 'walk' || c.st === 'down', k = rest || !room ? c.look : 1, o = 1.7 * (1 - k), L = k > 0.05 ? UP[c.id].map(([a, b, r]) => [[a[0] + o, a[1] - o, a[2]], [b[0] + o, b[1] - o, b[2]], r]) : []; return (k < 0.6 ? [...L, ...LOW] : L).map(([a, b, r]) => [[a[0] * c.side, a[1], c.z + c.dir * a[2]], [b[0] * c.side, b[1], c.z + c.dir * b[2]], r]);
}
// 扑、收、转身时，胸口和另一只搭在桌边的爪子都跟着动。用当步骨架补齐这几段。
// 拍下去的爪子由 armsNow 按伸长后的实际网格给出，原骨架那只已经缩到身子里。
function catPose(g, poses, arms) {
  const L = [];
  for (const { id, head, neck, left, right, tail } of poses || []) {
    const c = g.cats.find(c => c.id === id);
    // 猫走过去以后，尾巴还拖在后面，会从桌边外的镜头前扫过。
    if (tail && c && c.st !== 'catch') for (let i = 0; i < 3; i++) {
      const p = tail[i], q = tail[i + 1];
      if (Math.min(Math.abs(p[2] - g.m.z), Math.abs(q[2] - g.m.z)) < 4.5 && Math.max(p[1], q[1]) > -0.3) L.push([p, q, id === 'orange' ? 0.34 : 0.26]);
    }
    if (!c || c.st === 'catch' || Math.abs(head[2] - g.m.z) > 8 || Math.abs(head[0] - g.m.x) > 8) continue;
    const big = id === 'orange', k = big ? 1.32 : 1;
    const chest = [neck[0] + (neck[0] - head[0]) * 1.6, neck[1] - 0.76 * k, neck[2] + (neck[2] - head[2]) * 1.6];
    L.push([head, neck, 1.03 * k], [neck, chest, 0.99 * k]);
    // 追逐时用离镜头远的那只爪拍。收爪时模型原来的腕骨先落到桌下，
    // 这里若仍按它挡镜头，会误以为拍爪下方的空隙忽然封住了。
    const striking = g.haul && c.cause === 'chase' && arms.some(([, b], i) =>
      i % 8 === 7 && b[0] * c.side > 0) ? (c.side < 0 ? right : left) : null;
    for (const paw of [left, right]) {
      if (paw === striking || paw[1] < -0.45) continue;
      L.push([paw, neck, 0.54 * k]);
    }
  }
  return L;
}
// 蒸笼街的小灯笼没烘进高度图。按竹竿的弯头、灯钩和灯身留空，细杆两边给鼠脸各留一点宽度。
const LANTERN = [
  [[-2.665, 0.15, 19.685], [-2.65, 1.76, 19.70], 0.105],
  [[-2.65, 1.76, 19.70], [-2.50, 2.07, 19.76], 0.115],
  [[-2.50, 2.07, 19.76], [-2.25, 2.115, 19.83], 0.11],
  [[-2.26, 1.78, 19.83], [-2.26, 1.68, 19.83], 0.26]
];
const PROPS = new Map(), PROP = (l, rear) => { if (rear) return returnLid(l).rod; let k = PROPS.get(l.z); if (!k) { const x = l.x + l.side * (2 * l.R * Math.cos(LID.tilt) - l.R - 0.05); PROPS.set(l.z, k = [[x, 0, l.z], [x, 2 * l.R * Math.sin(LID.tilt), l.z], 0.05]); } return k; }; // 撑着蒸笼盖的红棍子：镜头贴近它时，一根就能挡住整只老鼠
let CB = null; const bodies = (g, room) => { if (!CB || CB.g !== g || CB.n !== g.n) CB = { g, n: g.n, a: g.cats.flatMap(c => bodyOf(c, true)), b: g.cats.flatMap(c => bodyOf(c, false)) }; return room ? CB.a : CB.b; }; // 一步只算一次
const near2 = (x, y, z, a, b) => { const X = b[0] - a[0], Y = b[1] - a[1], Z = b[2] - a[2], u = clamp(((x - a[0]) * X + (y - a[1]) * Y + (z - a[2]) * Z) / (X * X + Y * Y + Z * Z || 1)); return Math.hypot(a[0] + X * u - x, a[1] + Y * u - y, a[2] + Z * u - z); };
const inC = (C, x, y, z, k) => C.some(a => near2(x, y, z, a[0], a[1]) < a[2] + k); // 在不在这些棍子里
// 猫探过来拍到 H 的时候占多大地方：头和脖子、胳膊、爪子，几根粗棍子（照画面里真的位置量的）。镜头提前按这个让
const CAT3 = { orange: { back: 2.25, hy: 2.5, head: 1.55, arm: 0.6, paw: 1.05, up: [[3.6, 3], [4.4, 2.64, 0.65], [3.3, 2.87, 0.6], [2.05, 2.7, 0.2], [1.25, 2.65]] }, black: { back: 1.9, hy: 2.15, head: 1.15, arm: 0.46, paw: 0.8, up: [[2.5, 2.1], [2.6, 0.95, 0.4], [2, 1.85, 0.5], [1.4, 2.65, 0.4], [0.75, 2.65]] } };
export function strike(c, H, up = false) { // up：爪子还举着，没拍下来
  const k = CAT3[c.id], S = [c.side * 7.3, 1.5, c.z + c.dir], dx = S[0] - H.x, dz = S[2] - H.z, L = Math.hypot(dx, dz) || 1, u = dx / L, w = dz / L, at = (b, y, s = 0) => [H.x + u * b + w * s * c.side, H.y + y, H.z + w * b - u * s * c.side], u5 = k.up, [N, R, M, W, P] = up ? u5.map(v => at(...v)) : [at(k.back, k.hy), at(3.1, 2.05, 0.65), at(1.7, 1.75, 0.6), at(0.45, 0.85, 0.38), at(0, 0.4)];
  return [[N, [S[0], Math.max(S[1], H.y), S[2]], k.head], [R, M, k.arm + 0.1], [M, W, k.arm], [W, P, k.paw * 0.8]];
}
// 这些棍子占画面多大（0..1）：撒 8×5 条视线数有几条碰到。ta 是画面半高的正切，as 是宽比高
export function cover(C, p, l, ta, as, nx = 8, ny = 5) {
  let fx = l[0] - p[0], fy = l[1] - p[1], fz = l[2] - p[2]; const n = Math.hypot(fx, fy, fz) || 1; fx /= n; fy /= n; fz /= n; const h = Math.hypot(fx, fz) || 1, rx = -fz / h, rz = fx / h, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; let k = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = ((i + 0.5) * 2 / nx - 1) * ta * as, b = ((j + 0.5) * 2 / ny - 1) * ta, x = fx + rx * a + ux * b, y = fy + uy * b, z = fz + rz * a + uz * b, q = Math.sqrt(x * x + y * y + z * z); for (const c of C) if (ray(p, x / q, y / q, z / q, c[0], c[1]) < c[2]) { k++; break; } } return k / (nx * ny);
}
// 镜头跟前（1.3 以内）的菜占画面多大（0..1）：撒 6×4 条视线，每条走 4 步
export function clutter(w, p, l, ta, as, g = null) { // g：往回跑时，斜撑的盖子也算糊在跟前的东西
  let fx = l[0] - p[0], fy = l[1] - p[1], fz = l[2] - p[2]; const n = Math.hypot(fx, fy, fz) || 1; fx /= n; fy /= n; fz /= n; const h = Math.hypot(fx, fz) || 1, rx = -fz / h, rz = fx / h, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; let k = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 3 - 1) * ta * as, b = ((j + 0.5) / 2 - 1) * ta, x = fx + rx * a + ux * b, y = fy + uy * b, z = fz + rz * a + uz * b; for (const t of [0.35, 0.65, 0.95, 1.25]) { const Y = p[1] + y * t; if (Y < 0.02) break; if (w.solid(p[0] + x * t, Y, p[2] + z * t, 0) || g?.haul && Y < 1.9 && lidAt(g, p[0] + x * t, Y, p[2] + z * t)) { k++; break; } } } return k / 24;
}
// 一条视线（从 p 出发，最远看 far）离一根棍子多近
function ray(p, x, y, z, a, b, far = 30) { const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], wx = p[0] - a[0], wy = p[1] - a[1], wz = p[2] - a[2], B = x * ex + y * ey + z * ez, E = ex * ex + ey * ey + ez * ez || 1e-6, d = x * wx + y * wy + z * wz, e = ex * wx + ey * wy + ez * wz, D = E - B * B; let t = D > 1e-6 ? clamp((e - B * d) / D) : 0, s = clamp(t * B - d, 0, far); t = clamp((e + s * B) / E); s = clamp(t * B - d, 0, far); return Math.hypot(wx + x * s - ex * t, wy + y * s - ey * t, wz + z * s - ez * t); }
// 镜头到老鼠中间有没有它们（0..1：头和身子各算一半）
export function shut(C, p, m) { let k = 0; for (const h of [0.48, 0.16]) { const x = m[0] - p[0], y = m[1] + h - p[1], z = m[2] - p[2], L = Math.hypot(x, y, z) || 1; if (C.some(c => { const e = ray(p, x / L, y / L, z / L, c[0], c[1], L - 0.25); return e < c[2] * SHUT && e < near2(m[0], m[1] + h, m[2], c[0], c[1]) - 0.1; } /* 视线比老鼠自己更贴近它，才算它夹在中间；老鼠就在它底下、它在老鼠背后，都不算 */)) k += 0.5; } return k; }
const SHUT = 1.1;
export const block = (g, x, y, z, r = 0, ahead = 0) => g.world.solid(x, y, z, r) || moving(g, x, y, z, r, ahead);
let MV = null; // 这一步里老鼠附近的盖子（step 开头挑好），远的不用一个个查
function moving(g, x, y, z, r, ahead, cats = true) {
  for (const l of MV || g.traps.lids) if (inLid(l, x, y, z, r, ahead, !!g.haul)) return true; if (cats && inC(bodies(g, r > 0), x, y, z, r)) return true;
  const b = g.traps.ball; if (b.st !== 'stuck') { const t = b.st === 'roll' ? ahead * b.v : 0, dx = x - b.x - Math.sin(b.yaw) * t, dy = y - b.y, dz = z - b.z - Math.cos(b.yaw) * t; if (dx * dx + dy * dy + dz * dz < ((b.r || .8) + r) ** 2) return true; } return false;
}
// 这一点在菜的下面（1）、上面（2）、里面（3），还是这里没有菜（0）。碗壁很薄又是斜的：一步从碗外面底下跨到碗里面上头，就是穿过了碗壁
const lvl = (k, top, bot, y, m = 0) => k < 0 || top[k] < 0 ? 0 : y > top[k] + m ? 2 : y < bot[k] ? 1 : 3, cross = (a, b) => b === 3 || a + b === 3 && a > 0 && b > 0;
// 镜头身子有没有地方放：周围 r 以内都没有东西
const RIM = [...Array(10)].map((_, i) => [Math.cos(i * Math.PI / 5), Math.sin(i * Math.PI / 5)]);
export function tight(g, x, y, z, r, ahead = 0) {
  if (block(g, x, y, z, r, ahead)) return true; const w = g.world, A = lvl(w.cell(x, z), w.top, w.bot, y), B = lvl(w.fcell(x, z), w.ftop, w.fbot, y); for (const [a, b] of RIM) { const X = x + a * r, Z = z + b * r; if (block(g, X, y, Z, r * 0.4, ahead) || cross(A, lvl(w.cell(X, Z), w.top, w.bot, y)) || cross(B, lvl(w.fcell(X, Z), w.ftop, w.fbot, y))) return true; }
  if (underLid(g, x, y, z, r)) return true;
  for (const l of MV || g.traps.lids) if ((l.st === 'up' || l.st === 'shake') && (g.haul ? near2(x, y, z, ...returnLid(l).rod) < r + .06 : y < 1.4 && Math.hypot(x - l.x - l.side * 0.53 * l.R, z - l.z) < r + 0.06)) return true; // 撑盖子的筷子
  const s = g.world.stick(x, z); return !!s && Math.abs(s.w) < 0.3 + r && Math.abs(y - s.y) < 0.12 + r;
}
const inSolids = (w, x, y, z) => { for (const s of w.near(z)) if (y < s.y1 && y > s.y0 && Math.hypot(x - s.x, z - s.z) < s.r) return true; return false; };
// 从镜头看老鼠，露出多少（0..1）：身上高低三个点
const RIMY = 0.1; let rim = RIMY; // 视线离碗沿、盘沿这么近就当挡住：沿很薄，一步一步量会漏过去。只在没有猫瞄、拍的时候用：猫动手时先让开猫
const BODY3 = [[0.5, 0.36], [0.32, 0.36], [0.15, 0.28]];
export function seen(g, px, py, pz, x, y, z, ahead = 0) {
  const K = bodies(g, false).filter(c => near2(c[0][0], c[0][1], c[0][2], [px, py, pz], [x, y, z]) < c[2] + 3); for (const l of g.traps.lids) if ((l.st === 'up' || l.st === 'shake') && Math.abs(pz - l.z) < 4 && near2(...PROP(l, g.haul)[0], [px, py, pz], [x, y, z]) < 1.2) K.push(PROP(l, g.haul)); let v = 0; const sq = 1 - 0.5 * g.m.duck; for (const [h0, k] of BODY3) { const h = h0 * sq, dx = px - x, dy = py - y - h, dz = pz - z, L = Math.hypot(dx, dy, dz), n = Math.max(3, Math.ceil(L / 0.09)); let ok = !K.some(c => { const e = ray([px, py, pz], -dx / L, -dy / L, -dz / L, c[0], c[1], L); return e < c[2] && e < near2(x, y + h, z, c[0], c[1]) - 0.06; /* 视线比老鼠自己更贴近它，才算挡着：老鼠就贴在爪子边上的不算 */ }), A = 0, B = 0; const w = g.world; for (let i = Math.ceil(0.18 / L * n); ok && i < n; i++) { const t = i / n, X = x + dx * t, Y = y + h + dy * t, Z = z + dz * t, e = i > n * 0.25 ? rim : 0, a = lvl(w.cell(X, Z), w.top, w.bot, Y, e), b = lvl(w.fcell(X, Z), w.ftop, w.fbot, Y, e); if (cross(A, a) || cross(B, b) || w.solids.length && inSolids(w, X, Y, Z) || Y < 0.01 && w.onTable(X, Z) || moving(g, X, Y, Z, 0, ahead, false)) { ok = false; break; } A = a; B = b; } if (ok) v += k; } return v;
}
const WAYS = [...Array(26)].map((_, i) => { const k = i < 13 ? i : i + 1, v = [k % 3 - 1, Math.floor(k / 3) % 3 - 1, Math.floor(k / 9) - 1], l = Math.hypot(...v); return v.map(x => x / l); });
const PITS = [0, 0.12, 0.25, 0.4, 0.58, 0.8, 1.02, -0.12, -0.24, -0.36], TURNS = [0, 0.28, -0.28, 0.55, -0.55, 0.85, -0.85], PITS2 = [0, 0.12, 0.25, 0.4, 0.58, 0.78, 1.0, -0.1, -0.19, -0.28], TURNS2 = [0, 0.1, -0.1, 0.2, -0.2, 0.32, -0.32, 0.46, -0.46, 0.65, -0.65, 0.88, -0.88, 1.15, -1.15], LOOK = [[0.22, 0.9], [0.5, 0.7], [0.85, 0.45]]; // LOOK：往前猜几秒、多要紧

// 常规跟拍和绕行至少留 ROOM。钻到菜梗间或遇到猫扑过来时，clearView 可以临时靠近。
export const ROOM = 2.25, CLUT = 3, WORK = [110, 260, 440] /* 猫在拍、猫在看、平时 */, dense = m => true;

export { hot };
export class Cam {
  constructor(g, aspect = 16 / 9) { this.as = aspect; this.p = [0, 0, 0]; this.l = [0, 0, 0]; this.yaw = g.m.yaw; this.pit = PIT + (aspect < 1 ? 0.13 : 0); this.d = DIST; this.f = [g.m.x, g.m.y, g.m.z]; this.a = [0, 0]; this.fov = FOV; this.sh = 0; this.ns = 0; this.t = 0; this.sx = this.sy = 0; this.kv = this.ky = this.fp = 0; this.ne = g.events.length; this.want = [this.pit, DIST, 0]; this.sv = {}; this.pull = 0; this.off = 0; this.yr = 0; this.chase = 0; this.wide = 0; this.peek = 0; this.cake = 0; this.roof = 0.42; this.win = 0; this.side = 0; this.rush = 0; this.lost = 0; this.n = 0; this.list = []; this.arms = []; /* 画面里猫的胳膊和头现在真正的位置（main.js 每步给）：[起点, 终点, 粗细] */ }
  free(g, x, y, z, tx, ty, tz) { const w = g.world, n = 12, b = g.traps.ball; for (let i = 2; i <= n; i++) { const t = i / n, X = tx + (x - tx) * t, Y = ty + (y - ty) * t, Z = tz + (z - tz) * t; if (w.solid(X, Y, Z, 0.04 + 0.08 * t)) return t; if (b.st === 'roll' && Math.hypot(X - b.x, Y - b.y, Z - b.z) < 0.85) return t; } const s = w.stick(x, z); if (s && Math.abs(s.w) < 0.32 && Math.abs(y - s.y) < 0.2) return 0.95; return 2; }
  place(yaw, pit, d, t) { const c = Math.cos(pit); return [t[0] + Math.sin(yaw) * c * d, t[1] + Math.sin(pit) * d, t[2] + Math.cos(yaw) * c * d]; }
  spring(k, to, w, dt, vmax) { const v = this.sv[k] || 0, x = this[k]; let a = w * w * (to - x) - 2 * w * v, n = clamp(v + a * dt, -vmax, vmax); this.sv[k] = n; this[k] = x + n * dt; }
  glide(k, to, dt, lo, hi, rate = 2.6, acc = 3.2) { const v = this.sv[k] || 0, w = clamp((to - this[k]) * rate, lo, hi), n = v + clamp(w - v, -acc * dt, acc * dt); this.sv[k] = n; this[k] += n * dt; }

  step(g, inYaw, inPit, dt) {
    MV = g.traps.lids.filter(l => Math.abs(l.z - g.m.z) < 8);
    try {
      if (g.haul && g.over?.kind === 'cat') {
        this.impact ??= strikeView(this, g, tight);
        if (this.impact) {
          this.subject = this.desk = this.hide = null;
          this.down = this.pan = this.retreat = this.sprint = 0;
          this.p = this.impact.p; this.l = this.impact.l;
          return;
        }
      } else this.impact = null;
      const pose = catPose(g, this.catBodies, this.arms);
      // 倒下的笼塔在最后着地前不占碰撞格，跟着同一个转轴先把机位让开。
      if(g.haul) {
        const { x, z, pivot, base }=TOWER, a=g.traps.returning?.tower?.a;
        if (a && Math.abs(g.m.z-z)<5) {
          const c=Math.cos(a),s=Math.sin(a);
          const axis=y=>[pivot+(x-pivot)*c-y*s,base+(x-pivot)*s+y*c,z];
          pose.push([axis(.07),axis(2.12),.92]);
        }
        const b=g.traps.ball;
        if (b.r && Math.abs(g.m.z-b.z)<4.1) {
          pose.push([[b.x,b.y-.02,b.z],[b.x,b.y+.02,b.z],b.r]);
        }
      }
      if (Math.abs(g.m.z - 19.7) < 4.8 && Math.abs(g.m.x + 2.55) < 4.8) pose.push(...LANTERN);
      const prev = this.p, look = this.l, m = g.m;
      const running = g.haul && !g.finish && !g.over && m.y >= -.04;
      this.sprint = running ? clamp((m.z - 21.6) / 3.2) : 0;
      this.lane = running ? clamp((Math.abs(m.x) - 3.95) / .8) : 0;
      // 追逐中搭爪已勾在桌沿，只按当步姿势让。没带模型的回放仍用默认姿势。
      CB = running && this.catBodies ? {g, n:g.n, a:pose, b:pose} :
        { g, n: g.n, a: g.cats.flatMap(c => bodyOf(c, true)).concat(pose), b: g.cats.flatMap(c => bodyOf(c, false)).concat(pose) };
      if (g.haul) {
        hideShot(this, g, dt);
        let strike = 0;
        if (!g.over) for (const c of g.cats) {
          const left = c.st === 'aim' ? c.aimT - c.t + .12 : c.st === 'slap' ? .12 - c.t : 1;
          strike = Math.max(strike, clamp((.47-left)/.39) * clamp((left+.24)/.24));
        }
        this.widen = Math.max(strike,(this.widen||0)-dt*3);
      }
      if (this.go(g, inYaw, inPit, dt)) return;
      this.tableShot(g,dt);
      if (!g.win && !g.over && g.m.y >= -0.04) this.clearView(g, prev, pose, dt);
      // 从桌沿拐进蒸笼街，普通跟拍有时会一下从看前路转到看鼠背。
      // 机身照常避障，只把上一步的视线方向多保留几帧。手拖镜头时立即交还。
      if (this.release > 0) {
        if (running && !this.hand) {
          const k = Math.exp(-dt * 10) * clamp(this.release / .10);
          for (let i = 0; i < 3; i++) this.l[i] += (this.p[i] + look[i] - prev[i] - this.l[i]) * k;
          this.release -= dt;
        } else this.release = 0;
      }
    } finally { MV = null; }
  }
  // 返程贴桌沿时，猫会越过鼠背再拍下。先在身后留一条窄走廊，必要时沿视线钻到肘下，
  // 不绕到正面。茶杯巷用同一机位，先看清两团影子，冲出夹缝再降到篮口。
  runView(g, prev, pitch, dt) {
    const m = g.m, foot = [m.x,m.y,m.z], side = Math.sign(m.x), tea = this.sprint;
    const strength = Math.max(this.lane, tea) * clamp((-Math.cos(this.yaw) - .72) / .18);
    if (!strength) return false;
    const lift = tea * clamp((33 - m.z) / 2.2);
    // 猫从身后伸爪越过锅耳时，胸口会追进机位。抬腕就开始往内侧低处靠，先钻过它的下巴。
    const sweep = this.lane && g.cats.find(c => c.side === side && c.swipe);
    const reach = sweep ? this.lane * clamp((sweep.hit.z - sweep.z - 4.5) / 2.6) *
      (sweep.st === 'aim' ? clamp(sweep.t / .53) : clamp((.78 - sweep.t) / .3)) : 0;
    // 茶杯巷末段猫从斜后方探一整条前腿。抡爪时先向另一肩靠，落下后再回正。
    let pass = 0;
    if (tea && m.z > 30) for (const c of g.cats) {
      if (c.st !== 'aim' && c.st !== 'slap') continue;
      const arc = c.st === 'aim' ? clamp(c.t / .55) : clamp((.56 - c.t) / .27);
      pass += c.side * arc * clamp((c.hit.z - c.z - 4) / 2.6) * clamp((m.z - 30) / 2);
    }
    const angle = clamp(.43 + pitch + .08 * narrowChase(this.as) + .11 * lift - .14 * (tea - lift) - .23 * reach - .12 * Math.abs(pass), .12, 1.14);
    const dist = 2.65 + .55 * lift + .19 * tea - .68 * reach - .35 * Math.abs(pass);
    const yaw = this.yaw + side * (.1 * this.lane + .19 * reach) + .42 * pass;
    const at = [this.f[0], this.f[1] + .38, this.f[2]];
    // armsNow 每条手臂含六节、肉垫和头部估计。肩颈已有实测位置，去掉末条和多余的机身余量。
    const arms = this.arms.filter((_, i) => i % 8 !== 7).map(([a,b,r]) => [a,b,r-.15]);
    const clear = p => !inC(arms,...p,.12) && shut(arms,p,foot) < .6 &&
      !hot(...p,.9) && seen(g,...p,...foot) > .62 && !tight(g,...p,.13);
    const gap = (p,q) => Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
    const mix = (p,q,t) => p.map((v,i) => v + (q[i]-v)*t);
    let best, score = Infinity;
    for (const dp of [0,.15,-.15,.3,-.3,.5,-.5]) for (const da of [0,-.18,.18,-.38,.38]) {
      const base = Math.abs(dp) + 1.2 * Math.abs(da);
      if (base >= score) continue;
      for (const d of [dist, 2.23, 1.76, 1.36]) {
        if (d > dist) continue;
        const cost = base + .32 * (dist-d);
        if (cost >= score) break;
        const p = this.place(yaw + da, clamp(angle+dp,.025,1.26), d, at);
        const s = cost + .18 * gap(prev,p);
        if (s < score && clear(p)) { best = p; score = s; }
      }
    }
    if (!best) return false;
    const slide = this.n ? mix(prev, best, 1 - Math.exp(-dt * (5 + 7 * strength))) : best;
    let p = slide;
    if (clear(p)) this.gapWait = 0;
    else {
      this.gapWait = (this.gapWait || 0) + dt;
      // 视线只擦过猫毛时可以再跟几帧。机身会碰上实物则沿移动方向找最近的空位。
      if (this.gapWait > .06 || inC(arms,...p,.03) || tight(g,...p,.07)) {
        for (let i = 1; i <= 6; i++) {
          p = mix(slide, best, i / 6);
          if (clear(p)) break;
        }
      }
    }
    this.p = p;
    // 双扑时取两个落点中间的缝，让窄屏也能看见两团影。只改画面，不改按键方向。
    const pair = tea && g.cats.every(c => c.st === 'aim' || c.st === 'slap' && c.t < .22);
    const mid = pair ? (g.cats[0].hit.x + g.cats[1].hit.x) * .5 : at[0];
    const shift = clamp(mid - at[0], -.95, .95) * (.28 + .62 * narrowChase(this.as));
    this.gapPan = (this.gapPan || 0) + (shift - (this.gapPan || 0)) * (1 - Math.exp(-dt * 9));
    const lead = .73 + .26 * tea;
    this.l = mix(this.l, [at[0] + this.gapPan - Math.sin(this.yaw)*lead, at[1]+.11, at[2] - Math.cos(this.yaw)*lead], .28 + .72 * strength);
    // 离开桌沿时普通跟拍从这里接，清掉进来之前未选完的机位。
    this.want = [this.pit = angle, this.d = dist, this.off = yaw - this.yaw];
    this.sv = {}; this.job = null; this.ej = null; this.n++;
    this.hid = this.lost = this.pull = this.pan = this.span = this.lastBack = this.endFov = 0;
    this.release = .16;
    this.yielding = true;
    return true;
  }
  // 机位插值后再量一次，防止安全的两个端点之间恰好穿过一只猫或一根菜梗。
  clearView(g, prev, pose, dt) {
    const m = g.m, foot = [m.x, m.y, m.z], h = 0.35 - 0.13 * m.duck, center = [m.x, m.y + h, m.z];
    const cats = this.arms.concat(pose), p = this.p;
    // 胳膊的包围半径为镜头额外留了 0.2；量视线时扣除余量，避免爪边刚擦过就突然切近。
    // 擦边扑空后爪子正往上弹。避免为这几步绕到另一肩又切回来，仍始终检查机身和猫的躯干。
    const occluders = g.t - g.close < 0.18 ? pose : this.arms.map(([a, b, r]) => [a, b, Math.max(0.1, r - 0.22)]).concat(pose);
    const nearCat = q => inC(cats, ...q, 0.24) || shut(occluders, q, foot) > 0.6;
    const open = q => !nearCat(q) && !hot(...q) && !tight(g, ...q, 0.13) && seen(g, ...q, ...foot) > 0.62;
    const dist = (q, v) => Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]);
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const woods = Math.hypot(m.x - FOREST.x, m.z - FOREST.z);
    const forest = m.y < 0.8 && woods < FOREST.R + 0.9;
    let next = null;
    // 冠下走廊比常用跟拍距离短。沿鼠背往后试，给两耳也留出看过去的缝。
    if (forest && (woods < 2.65 || seen(g, ...p, ...foot) < 0.7 || this.under)) {
      const last = this.under ? Math.atan2(prev[0] - m.x, prev[2] - m.z) : this.yaw;
      let score = Infinity;
      for (const a of [last, ...TURNS2.map(t => this.yaw + t), this.yaw + 1.56, this.yaw - 1.56]) {
        const ca = Math.cos(a), sa = Math.sin(a);
        const base = Math.abs(wrap(a - this.yaw)) + 0.75 * Math.abs(wrap(a - last));
        if (base >= score) continue;
        for (const d of [1.64, 1.42, 1.2, 0.96, 0.78]) {
          const cost = base + (1.64 - d) * 1.55;
          if (cost >= score) break;
          const q = [m.x + sa * d, m.y + h + 0.11 * d, m.z + ca * d];
          if (!open(q)) continue;
          let clear = true;
          for (let t = 0.15; t < d && clear; t += 0.08) {
            const x = m.x + sa * t, z = m.z + ca * t, y = m.y + h + 0.11 * t + 0.08;
            if (g.world.over(x + ca * 0.10, z - sa * 0.10) < y || g.world.over(x - ca * 0.10, z + sa * 0.10) < y) clear = false;
          }
          const s = cost + (clear ? 0 : 1.8);
          if (s < score) { score = s; next = q; }
          if (clear) break;
        }
      }
    }
    this.under = !!next && woods < FOREST.R + 0.46;
    if (next && !this.under && open(p)) next = null;
    // 已倒下的蒸笼要从底下看才能读出能钻。顺着桌面进、出，不能穿过竹壁。
    const tower=g.traps.returning?.tower, dz=m.z-TOWER.z;
    if(tower?.a>1.13 && m.y<.45 && Math.abs(m.x)<1.19 && dz>-2.26 && dz<2.75 && Math.cos(this.yaw)<-.7) {
      for (const d of [1.9,1.6,1.28,1.05,.85]) {
        const q=[m.x*.38+.22*Math.sin(this.yaw)*d,.27+.14*clamp(-dz),m.z-d];
        if (!open(q)) continue;
        next=q;
        center[1]=m.y+.27;
        break;
      }
    }
    // 过了倒塔才到第一只笼盖。先贴桌面滑出塔底，再从撑杆与盖沿之间看过去。
    const lid = g.traps.lids[1];
    if (!next && tower?.a > 1.13 && lid?.st === 'up' && m.y < .45 &&
        Math.abs(m.x) < .65 && dz > 2.3 && m.z < lid.z + 1.32 && Math.cos(this.yaw) < -.86 && !this.hand) {
      const z = Math.min(lid.z - 1.37, m.z - 1.9);
      const up = clamp((z - TOWER.z - 1.01) / .7);
      const q = [m.x * .35, .27 + .76 * up * up * (3 - 2 * up), z];
      if (open(q)) next = q;
    }
    if (!next && (nearCat(p) || g.haul && seen(g, ...p, ...foot) < .36)) {
      // 猫横过镜头时，先在当前一侧找空位。整侧都被占住，再绕到鼠的另一肩。
      let score = Infinity;
      const a = Math.atan2(p[0] - m.x, p[2] - m.z);
      for (const angle of [a, this.yaw, a - 0.55, a + 0.55, a - 1, a + 1, this.yaw - 1.5, this.yaw + 1.5, this.yaw + 2.3, this.yaw - 2.3, this.yaw + Math.PI]) {
        for (const pit of [this.pit, 0.32, 0.08, 0.72, 1.18]) for (const d of [this.d, 2.6, 1.8, 1.23]) {
          const q = this.place(angle, pit, d, center);
          const s = dist(q, prev) + 0.6 * dist(q, p) + 0.6 * Math.max(0, 2.6 - d);
          if (s < score && open(q)) { score = s; next = q; }
        }
      }
    }
    if (!next && !this.yielding) { this.coverTime = 0; return; }
    // 机身不能擦进实物。视线被爪边扫过时可再滑动几步；仍被挡住就切到已经量过的机位。
    const dest = next || p, gap = dist(prev, dest);
    const blend = mix(prev, dest, Math.min(1, dt * (next ? 13 : 8) + dt * 1.3 / (gap || 1)));
    const blocked = nearCat(blend) || seen(g, ...blend, ...foot) < 0.36;
    this.coverTime = blocked ? (this.coverTime || 0) + dt : 0;
    this.p = gap > 0.05 && this.coverTime < 0.095 && !inC(cats, ...blend, 0.19) && !tight(g, ...blend, 0.11) ? blend : dest;
    this.yielding = !!next || dist(this.p, p) > 0.035;
    if (this.yielding) this.l = mix(this.l, center, next ? 1 : clamp(dist(this.p, p)));
  }
  go(g, inYaw, inPit, dt) {
    this.subject = g.win || g.over ? null : g.m;
    const was = [[...this.p], [...this.l]]; const m = g.m, O = g.over, W = g.win, w = g.world, L = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r)); this.t += dt;
    while (this.ns < g.shakes.length) { const s = g.shakes[this.ns++], k = s.k * clamp(1.25 - Math.hypot(s.x - m.x, s.z - m.z) / 9, 0.12, 1); this.sh = Math.max(this.sh, k); this.kv -= 1.5 * k; this.fp -= 3 * k; } this.sh *= Math.exp(-dt * 6.5); const q = this.sh * this.sh * 0.085;
    // 手感：落地往下一沉、起跳往上一提、急停往前一冲、起跑视野一拉。都很小，一根弹簧，0.3 秒就停
    for (; this.ne < g.events.length; this.ne++) { const e = g.events[this.ne]; if (Math.abs(e.x - m.x) + Math.abs(e.z - m.z) > 0.6) continue; if (e.name === 'land' && e.vol > 0.3) this.kv -= 0.75 * e.vol; else if (e.name === 'jump') this.kv += 0.28; else if (e.name === 'skid') { this.kv -= 0.3 * e.vol; this.fp -= 2.2 * e.vol; } else if (e.name === 'runstart') this.fp += 2.2; else if (e.name === 'ledge') this.kv -= 0.4; }
    this.kv += (-this.ky * 260 - this.kv * 19) * dt; this.ky += this.kv * dt; this.fp *= Math.exp(-dt * 7); this.sx = Math.sin(this.t * 71) * q; this.sy = Math.sin(this.t * 89 + 1) * q + this.ky;
    const seat = O && O.kind !== 'fall' && this.at /* main.js 给：画面里的老鼠现在在哪（弹起来、压在盖子边上，和规则里的位置不一样） */, px = O && O.kind === 'ball' ? g.traps.ball.x : seat ? seat.x : O && O.kind === 'basket' ? O.lid.x : m.x, pz = O && O.kind === 'ball' ? g.traps.ball.z : seat ? seat.z : O && O.kind === 'basket' ? O.lid.z + 0.9 : m.z, near = clamp((m.vx * Math.sin(this.yaw) + m.vz * Math.cos(this.yaw)) / 2.5) * 14; this.f[0] = L(this.f[0], px, 14 + near); this.f[2] = L(this.f[2], pz, 14 + near); const my = O && O.kind === 'fall' ? Math.max(m.y, -1.2) : m.y; this.f[1] = L(this.f[1], my, m.air ? 5 : 8);
    const lag = m.slide || m.vy < -2 ? 0.1 : 0.24; if (my < this.f[1] - lag) this.f[1] += (my + lag - this.f[1]) * Math.min(1, dt * 14); const hi = 0.13 * (this.d - this.pull); if (my > this.f[1] + hi) this.f[1] += (my - hi - this.f[1]) * Math.min(1, dt * 14);
    const y0 = this.yaw; this.yaw = wrap(this.yaw + wrap(inYaw - this.yaw) * (1 - Math.exp(-dt * 7))); this.yr = L(this.yr, wrap(this.yaw - y0) / dt, 20);
    const ball = g.traps.ball, ch = !g.haul && (ball.st === 'loose' || ball.st === 'roll' || ball.st === 'stuck' && ball.t < 0.4) && !O ? 1 : 0; this.chase = L(this.chase, ch, ch ? 5 : 1.8); const aim = g.cats.some(c => c.st === 'aim' || c.st === 'slap') ? 1 : 0; this.wide = L(this.wide, aim, aim ? 5 : 2); const eye = O || W ? null : g.cats.find(c => (c.st === 'stop' && c.t > 0.15 || c.st === 'look') && Math.abs(c.z - m.z) < c.K.far + 2 && (c.z + c.dir * 1.2 - m.z) * Math.cos(this.yaw) < 1.5); this.peek = L(this.peek, eye ? 1 : 0, eye ? 2.6 : 1.6); if (eye) this.eye = eye; this.cake = L(this.cake, O && O.t > 0.26 ? { cat: 1, trap: 0.8, basket: 0.6, soup: 0.4 }[O.kind] || 0 : 0, 4.5); /* 先稳住看清楚那一下，再凑近看压成什么样 */
    let roof = 9; for (const [a, b] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]]) { const k = w.fcell(this.f[0] + a, this.f[2] + b); if (k >= 0 && w.ftop[k] >= 0) roof = Math.min(roof, w.fbot[k] - this.f[1]); } this.roof = L(this.roof, clamp(roof - 0.14, 0.24, 0.42), 6); const T = [this.f[0], this.f[1] + (this.roof - 0.12 * (this.low || 0)) * (1 - this.cake) + 0.15 * this.cake, this.f[2]];
    const gy = m.air || m.plat >= 0 ? null : w.ground(m.x - Math.sin(this.yaw) * 0.9, m.z - Math.cos(this.yaw) * 0.9, m.y + 0.1, 0.1).h; if (gy !== null) this.dr = clamp((m.y - Math.max(0, gy) - 0.22) / 0.5); else if (m.plat >= 0) this.dr = 0.35; this.crest = L(this.crest ?? 0, this.dr || 0, 2.6); const low = this.low = L(this.low || 0, m.duck > 0.5 ? 1 : 0, m.duck > 0.5 ? 3 : 2.4); /* 蹲下躲：镜头也低下来、凑近一点，看得清它缩成一团，也看得见前面；慢慢来，点一下就松开的不晃 */ // 前面是下坡、在红汤里跳：抬高一点，看得见落脚的地方
    // 竖屏跟拍。抬高先参与机位筛选，树下、饭山和麻球段保留原镜头。
    const portrait = this.as < 1 && !O && !W, radius = Math.hypot(m.x - POT.x, m.z - POT.z);
    const extraFov = Math.max(5 * this.lane, (10 + 3 * narrowChase(this.as)) * this.sprint);
    this.fov = L(this.fov, FOV + extraFov + (m.slide ? 6 : 0) + (m.speed > 2.6 ? 2 : 0) + 4 * this.chase + 4 * this.peek, 3);
    if (this.lane || this.sprint) {
      this.down = this.retreat = 0;
      rim = aim ? 0 : RIMY;
      if (this.runView(g, this.p, inPit, dt)) return true;
    }
    const table = portrait ? clamp((m.z + 16) / 3) + clamp((-m.z - 26) / 2) : 0;
    const pot = portrait ? clamp((7.5 - radius) / 2) : 0, back = portrait ? clamp((5.25 - radius) / 1.5) : 0;
    // 低机位横看桌尾时，烛芯恰好横在猫眼与杯之间，提前从烛芯上方看过去。
    this.cupRise = L(this.cupRise || 0, m.cup && !O && !W && eye && !portrait ? 0.23 : 0, 5);
    const ledge = !O && !W && !ch && !m.cup && g.cats.find(c =>
      (c.st === 'stop' || c.st === 'look' || c.st === 'aim') && c.side * m.x > 4.7 && Math.abs(c.z + c.dir * 1.2 - m.z) < 3.6);
    // 贴边时从猫前臂的内侧上方看过去。猫还没站直，先把机位让出来。
    this.ledgeRise = L(this.ledgeRise || 0, ledge ? 0.45 * clamp(ledge.side * m.x - 4.7) : 0, ledge ? 6 : 3);
    inPit += table * (0.13 + 0.11 * pot) + this.cupRise + this.ledgeRise;
    // 返程下坡时球在身后。保持前进方向，提前越过球顶看下一块落脚点。
    if (g.haul && !O) {
      const slope = clamp((m.z + 12.3) / 2.9) * clamp((-1.2 - m.z) / 2.5);
      const soup = clamp((6.6 - radius) / 2.2);
      // 进茶杯巷先越过小蒸笼看两道影子。合扑后降回原来的视线，找篮子。
      const tea = clamp((m.z - 21.8) / 2.5) * clamp((34 - m.z) / 2.8);
      inPit += Math.max(.43 * slope, (portrait ? .14 : .34) * soup, (portrait ? .32 : .53) * tea);
    }
    this.down = table * (0.03 + 0.06 * pot); this.retreat = 0;
    // 背高时从耳朵上方看落脚处。仍由下方的机位搜索避开猫、蒸笼和树冠。
    this.pack = L(this.pack || 0, !O && !W && !m.cup ? (m.load || 0) / 3 : 0, 7);
    const lift = this.pack * (1 - this.cake) * (1 - .55 * low);
    const base = PIT + .17 * lift + 0.28 * this.crest + inPit + 0.05 * Math.max(this.wide, this.peek) - 0.06 * low + 0.35 * this.cake, D0 = DIST + .16 * lift + 0.35 * this.crest + Math.max(0.85 * this.wide, 0.6 * this.peek * (1 - 0.6 * low)) - 0.5 * this.cake - 0.85 * low * (1 - this.wide);
    if (W) { this.win = L(this.win, W.t > 0.9 ? 1 : 0, 2.2); }
    // 麻球卡住了：从侧后方那个机位接着往老鼠背后转，慢慢转，不甩过去
    if (!ch && this.cq?.on) { this.cq.on = false; const v = [0, 1, 2].map(i => was[0][i] - T[i]), d = Math.hypot(...v); this.d = d; this.pit = Math.asin(v[1] / d); this.off = wrap(Math.atan2(v[0], v[2]) - this.yaw); this.sv = {}; this.pull = 0; this.want = [this.pit, d, this.off]; this.ej = [0, 0, 0]; this.re = 2; }
    // 老鼠过一会儿在哪（跳在半空的算到落地）
    const later = t => { let x = m.x, y = m.y, z = m.z, v = m.vy; const n = Math.max(1, Math.round(t / 0.05)); for (let i = 0; i < n; i++) { const X = x + m.vx * 0.05, Z = z + m.vz * 0.05; if (m.air) { v -= G * 0.05; y += v * 0.05; const h = w.ground(X, Z, y + 0.2, 0).h; if (h > -9 && y < h) y = h; } else { const h = w.ground(X, Z, y, 0.5); if (h.h < -9) break; if (w.solid(X, y + 0.3, Z)) break; if (h.h > y - 0.5) y = h.h; } x = X; z = Z; } return [x, y, z]; }, F = LOOK.map(([t]) => later(t));
    // 猫要拍、正在拍：按拍下来的样子（X）让。猫站在桌边、正在找：先按「万一现在就拍过来」（soon）往里侧让一点，真拍的时候就不用猛甩
    rim = RIMY; const hits = O || W ? [] : g.cats.filter(c => c.st === 'aim' || c.st === 'slap' && c.t < 0.85), X = hits.flatMap(c => strike(c, c.hit)), late = hits.some(c => c.st === 'slap' || c.t > c.aimT - 0.12), soon = X.length || O || W || m.ghost > 0 ? [] : g.cats.filter(c => (c.st === 'stop' && c.t > 0.15 || c.st === 'look') && !(c.away > 0) && Math.abs(c.z - m.z) < 7), V = X.length ? X : soon.flatMap(c => strike(c, m)), vk = X.length ? 1 : Math.max(0, ...soon.map(c => 0.3 + 0.5 * c.sus)), ta = this.ta || Math.tan(FOV * Math.PI / 360), as = this.as || 16 / 9, mp = [m.x, m.y, m.z]; if (hits.length) rim = 0;
    // 拍下来那一刻、再过一会儿，老鼠跑到哪了（镜头也跟着走）
    const lag0 = Math.max(0, ...hits.map(c => c.st === 'aim' ? c.aimT - c.t : 0)), XU = lag0 ? hits.flatMap(c => strike(c, c.hit, c.st === 'aim')) : [], acts = !V.length ? [] : !X.length ? [[soon.flatMap(c => strike(c, m, true)), mp, 1.2, 2], [V, later(0.4), 1.5, 2.5]] : lag0 ? [[XU, later(Math.min(0.25, lag0 * 0.5)), 1.6, 2.2], [X, later(lag0 + 0.12), 1.7, 3], [X, later(lag0 + 0.42), 1.1, 2]] : [[X, mp, 1.7, 3], [X, later(0.3), 1.3, 2.2]];
    const crowd = (p, l, lim = 9) => { let s = 0; for (const [C, n, a] of acts) { s += 1.6 * a * vk * shut(C, [p[0] + n[0] - this.f[0], p[1] + n[1] - this.f[1], p[2] + n[2] - this.f[2]], n); if (s >= lim) return s; } for (const [C, n, , b] of acts) { const e = [n[0] - this.f[0], n[1] - this.f[1], n[2] - this.f[2]]; left -= 1; s += b * vk * Math.max(0, cover(C, [p[0] + e[0], p[1] + e[1], p[2] + e[2]], [l[0] + e[0], l[1] + e[1], l[2] + e[2]], ta, as, 6, 4) - 0.3); if (s >= lim) return s; } return s; };
    // 被猫拍中以后：猫的头、胳膊真正在哪就按哪让（正压在老鼠身上的那只爪子不算，它自己会抬）
    const paw = O && !W && O.kind === 'cat' && O.t > 0.1 && this.arms.length ? this.arms.filter(a => near2(px, m.y + 0.1, pz, a[0], a[1]) > a[2] + 0.1) : null, at0 = [px, m.y, pz];
    // 夹住的是尾巴，鼠头还会往前挣出半个身位。把挣到最远的脸一起纳入避障，别只看尾根。
    const trap = O?.kind === 'trap' && O.trap;
    const tug = trap && [trap.x - Math.sin(trap.yaw) * 0.66, 0.12, trap.z - Math.cos(trap.yaw) * 0.66];
    // 挑机位：先按「好看」排队，再一个一个看老鼠露不露得出来——现在，和往后 0.2、0.5、0.85 秒。露不出来的要多扣分，所以会提前让开
    // 机位很多，一步看不完就下一步接着看（每步最多花 WORK 这么多力气，老鼠正被挡住就加倍），不卡画面；刚切镜头的那一步一次看完
    const fore = g.haul && g.backs && this.t < 1.3 && !O; /* 往回跑刚接着站起来：挑看得见前面路的机位 */ const fresh = this.n === 0 || this.want.old; let J = fresh ? null : this.job, left = fresh ? 1e9 : WORK[X.length ? 0 : V.length ? 1 : 2] * (this.lost > 0 ? 2 : 1) * (this.hurry ? .3 : 1); // hurry：这一帧里补跑的步，少找一点，不越补越慢
    if (J || this.n % 2 === 0 || fresh) {
      const far = this.far2 = dense(m); if (!J) { const L0 = this.list, W0 = this.want; let c = 0; for (const dp of far ? PITS2 : PITS) { const pit = clamp(base + dp, -0.06, 1.3); if (dp < -0.12 && this.roof > 0.36 && !far) continue; const nk = far ? X.length ? 4 : 3 : 5, stay = X.length || O && !W && O.kind === 'cat' ? 0.8 : 0; for (let k = 0; k < nk; k++) { const d = far ? [Math.max(D0, 2.8 - 0.75 * low), 2.55 - 0.6 * low, 2.38 - 0.55 * low, D0 + 0.55 + 0.5 * hits.length][k] : k === 0 ? D0 : k === 1 ? D0 * 0.8 : k === 2 ? 1.7 : k === 3 ? 1.3 : 1.0; for (const dy of far ? TURNS2 : TURNS) { const o = L0[c++] ||= [0, 0, 0, 0]; o[0] = pit; o[1] = d; o[2] = dy; o[3] = Math.abs(dp) * (dp < 0 ? this.roof < 0.36 || far ? 0.5 : 1.1 : 0.9) + Math.max(0, D0 - d) * 0.55 + Math.max(0, d - D0) * 0.12 + (k === 4 ? 0.3 : 0) + Math.abs(dy) * 1.0 + Math.abs(pit - W0[0]) * (0.35 + stay) + Math.abs(d - W0[1]) * 0.15 + Math.abs(dy - W0[2]) * (0.4 + stay) + Math.abs(pit - this.pit) * 0.25 + Math.abs(dy - this.off) * 0.35; } } }
      J = { Q: L0.slice(0, c).sort((a, b) => a[3] - b[3]), i: 0, bs: 1e9, best: null, more: false }; }
      const W0 = this.want, tryAll = () => { let { bs, best } = J; const Q = J.Q; for (; J.i < Q.length; J.i++) { const q = Q[J.i]; let s = q[3]; if (s >= bs) { J.i = Q.length; break; } if (left <= 0) break; left -= 1; const [pit, d, dy] = q, p = this.place(this.yaw + dy, pit, d, T); if (tight(g, p[0], p[1], p[2], 0.17) || hot(...p, 1.05)) continue; if (tight(g, p[0], p[1], p[2], 0.24)) s += 0.25; { const v = seen(g, p[0], p[1], p[2], m.x, m.y, m.z); s += 2.6 * (1 - v) + (v < 0.3 ? TU.hide : 0); } if (tug && s < bs) s += 4 * (1 - seen(g, ...p, ...tug)); if (paw && s < bs) { if (inC(paw, p[0], p[1], p[2], 0.25)) continue; s += 5 * shut(paw, p, at0); } if (s >= bs) continue; if (eye) { const a = Math.abs(wrap(Math.atan2(p[0] - eye.side * 6.4, p[2] - eye.z - eye.dir * 1.2) - this.yaw - dy)); s += 0.5 * clamp((a - 0.5) / 0.5); } /* 抬头的那只猫最好也在画面里 */ if (hot(...p, 1.6)) s += 0.45;
        if (O && !W && O.kind === 'cat' && s < bs) for (let i = 1; i < 5 && s < bs; i++) { const u = i / 5, h = this.place(this.yaw + dy * u + this.off * (1 - u), pit * u + this.pit * (1 - u), d * u + this.d * (1 - u), T); s += 1.1 * (1 - seen(g, h[0], h[1], h[2], m.x, m.y, m.z)); } // 挪过去的路上也别从东西后面穿
        else if (rim && s < bs && Math.abs(dy - this.off) + Math.abs(pit - this.pit) + 0.3 * Math.abs(d - this.d) > 0.25) { const h = this.place(this.yaw + (dy + this.off) / 2, (pit + this.pit) / 2, (d + this.d) / 2, T); s += 1.2 * (1 - seen(g, h[0], h[1], h[2], m.x, m.y, m.z)); }
        for (let i = 0; i < 3 && s < bs; i++) { const [t, k] = LOOK[i], f = F[i], n = this.place(this.yaw + clamp(this.yr, -2, 2) * t * 0.5 + dy, pit, d, [f[0], f[1] + T[1] - this.f[1], f[2]]); s += TU.look * k * (1 - seen(g, n[0], n[1], n[2], f[0], f[1], f[2], t)) + (block(g, n[0], n[1], n[2], 0.12, t) ? 0.35 * k : 0); }
        if (s < bs) { const f = 0.9 * d / DIST; s += CLUT * Math.max(0, clutter(w, p, [T[0] - Math.sin(this.yaw + dy) * f, T[1] + 0.2 * d / DIST, T[2] - Math.cos(this.yaw + dy) * f], ta, as, g) - 0.25); if (fore && s < bs) for (const u of [-.8, 0, .8]) if (!w.see(...p, m.x + u, m.y + .5, m.z + 3)) s += .5; } // 跟前的菜别糊掉半个画面
        if (X.length && s < bs) for (const c of hits) {
          // 提前从扑来的那侧退开，免得拍下时陷在前爪和胸口之间。
          const dx = c.side * 7.3 - c.hit.x, dz = c.z + c.dir - c.hit.z;
          s += 3.8 * clamp(((p[0] - m.x) * dx + (p[2] - m.z) * dz) / (Math.hypot(dx, dz) * d || 1) + 0.15);
        }
        if (V.length && s < bs) { const f = 0.9 * d / DIST; s += crowd(p, [T[0] - Math.sin(this.yaw + dy) * f, T[1] + 0.2 * d / DIST, T[2] - Math.cos(this.yaw + dy) * f], bs - s); } // 猫的头和爪子别占太多画面，更别夹在镜头和老鼠中间
        if (s < bs) { bs = s; best = q; }
      } J.bs = bs; J.best = best; return J.i >= Q.length; }; let done = tryAll();
      if (done && !J.more && J.bs > TU.more) { let i = 0; const X = this.far ||= []; for (const pit of [0.12, 0.3, 0.55, 0.9, 1.3]) for (const d of far ? [2.8, 2.4] : [D0 * 0.8, 1.7]) for (const dy of [1.3, -1.3, 1.6, -1.6, 1.95, -1.95, 2.4, -2.4, 2.9]) { const o = X[i++] ||= [0, 0, 0, 0]; o[0] = pit; o[1] = d; o[2] = dy; o[3] = 0.6 + Math.abs(dy) * 0.5 + Math.abs(dy - W0[2]) * 0.4 + Math.abs(dy - this.off) * 0.15 + Math.abs(pit - W0[0]) * 0.2; } J.more = true; J.i = 0; J.Q = X.sort((a, b) => a[3] - b[3]); done = tryAll(); } // 身后的机位全看不见（钻在大盘子的盘沿底下、脸朝外）：绕到侧面、外面去看
      this.job = done ? null : J; if (done) { this.score = J.bs; if (J.best) this.want = [J.best[0], J.best[1], J.best[2]]; }
    }
    if (this.n === 0 && !O && !W) { const p = this.place(this.yaw + this.off, this.pit, this.d, T); if (seen(g, p[0], p[1], p[2], m.x, m.y, m.z) < 0.5 || tight(g, p[0], p[1], p[2], 0.17)) [this.pit, this.d, this.off] = this.want; } // 刚切过来的第一格就挡着：直接用挑好的机位，不从看不见的地方慢慢挪
    this.n++; left = 1e9;
    const wp = this.want, now = was[0], hid = Math.max(1 - seen(g, now[0], now[1], now[2], m.x, m.y, m.z), paw ? shut(paw, now, at0) : 0), ph = this.place(this.yaw + this.off, this.pit, this.d, [F[0][0], F[0][1] + T[1] - this.f[1], F[0][2]]), hid2 = 1 - seen(g, ph[0], ph[1], ph[2], ...F[0], 0.22), worry = X.length && (inC(X, ...now, 0.4) || inC(this.arms, ...now, 0.4) || crowd(now, was[1]) > 1) ? 1 : Math.max(hid, hid2 * 0.8); this.hid = hid; this.rush = L(this.rush, worry, worry > this.rush ? 14 : 3);
    const urge = 1 + TU.urge * clamp((this.lost - 0.15) / 0.2); // 挡得越久，转得越快
    if (this.lost > TU.cut && !O && !W && !ch && this.t - (this.cutAt ?? -9) > 1) { const p = this.place(this.yaw + wp[2], wp[0], wp[1], T); if (seen(g, p[0], p[1], p[2], m.x, m.y, m.z) > 0.3 && !tight(g, p[0], p[1], p[2], 0.16)) { this.cutAt = this.t; this.cuts = (this.cuts || 0) + 1; [this.pit, this.d, this.off] = wp; this.sv = {}; this.pull = 0; this.ej = [0, 0, 0]; this.lost = 0; this.jump = true; } } // 老鼠还是整个看不见：直接切到看得见的机位，不再慢慢绕
    { const v = (0.9 + (aim ? 1.1 : 0.5) * this.rush + (this.far2 && this.lost > 0.06 ? 1.1 : 0)) * urge, a = (this.far2 && this.lost > 0.06 ? 2 : 1) * urge; this.glide('pit', wp[0], dt, -v, v, (2.6 + 2 * this.rush) * a, (3 + (X.length ? 8 : 4) * this.rush) * a); } this.spring('d', wp[1], 5 + 6 * this.rush, dt, 6); { const far = Math.abs(wp[2] - this.off) > 0.7, a = (this.lost > 0.03 ? far ? TU.spin : 2.2 : X.length ? 1 + 0.9 * this.rush : 1) * urge; this.glide('off', wp[2], dt, Math.min(0, -CAP * a - this.yr), Math.max(0, CAP * a - this.yr), (2.4 + 2 * this.rush) * a, (3 + (X.length ? 6 : 3) * this.rush) * a * (this.lost > 0.03 && far ? TU.acc : 1) * a); }
    // 顺着视线往前凑：镜头要进到东西里了，马上凑；老鼠整个看不见超过 0.12 秒（细蜡烛一晃而过不算），也凑到挡着的东西前面
    let pull = 0; const dir = this.yaw + this.off, at = k => this.place(dir, this.pit, this.d - k, T), lost = p => seen(g, p[0], p[1], p[2], m.x, m.y, m.z) < 0.3; this.lost = hid > (this.far2 ? 0.6 : 0.7) ? this.lost + dt : Math.max(0, this.lost - dt * 0.6); const gap = this.lost > 0.12, MIN = this.far2 ? ROOM - 0.55 * low : 0.8; while (pull < this.d - MIN && (p => tight(g, p[0], p[1], p[2], 0.16) || gap && lost(p))(at(pull))) pull += 0.06; if (pull >= this.d - MIN && gap) { pull = 0; while (pull < this.d - MIN && (p => tight(g, p[0], p[1], p[2], 0.16))(at(pull))) pull += 0.06; } this.pull = pull > this.pull ? Math.min(pull, this.pull + dt * 11) : this.pull + (pull - this.pull) * (1 - Math.exp(-dt * 2.2));
    this.p = at(this.pull); const kd = clamp((this.d - this.pull) / DIST, 0.3, 1.2), f = (0.9 - 0.75 * this.cake) * kd, up = 0.2 * kd * (1 - this.cake); this.l = [T[0] - Math.sin(dir) * f, T[1] + up, T[2] - Math.cos(dir) * f];
    if (this.re > 0.01) { if (this.re === 2) { this.re = 1; this.rl = was[1].map((x, i) => x - this.l[i]); } for (let i = 0; i < 3; i++) this.l[i] += this.rl[i] * this.re; this.re *= Math.exp(-dt * 3); }
    // 锅中后退至多 2.1，沿原视线逐段试，穿过烛台、猫臂或盖子就停。末端仍须露出老鼠。
    if (back > 0) {
      const p = this.p, d = p.map((x, i) => x - this.l[i]), l = Math.hypot(...d) || 1;
      const limit = Math.min(back * 2.1, (this.lastBack || 0) + 8 * dt);
      const test = t => p.map((x, i) => x + t * d[i] / l);
      let t = 0;
      while (t < limit) {
        const next = Math.min(limit, t + 0.25), a = test(next);
        if (tight(g, ...a, 0.19) || hot(...a) || inC(this.arms, ...a, 0.25)) break;
        t = next;
      }
      while (t > 0 && seen(g, ...test(t), m.x, m.y, m.z) < 0.6) t = Math.max(0, t - 0.25);
      this.p = test(t); this.retreat = t / 2.1; this.down += this.retreat * 0.11;
    }
    this.lastBack = this.retreat * 2.1;
    // 麻球在追：从左边侧后方看（右边是饭山）。每一步试一圈机位，挑老鼠和球都看得见、都在框里、又低的那个，慢慢移过去；离球始终留一段，不会切进球里
    if (ch && !W) {
      // 竖屏在米山顶就开始转向下坡。跟紧鼠身，右侧只带入来球，不必把整座山拍进去。
      const lead = narrowChase(as) * clamp((RICE.z + 1 - m.z) / 1.8), share = 0.42 - 0.25 * lead;
      const side = lead * clamp((m.z - GAP.z + 0.45) / 2); // 在碗前逐渐回到侧后方
      const close = 3.4 - 0.25 * side;
      const b = ball, R = 0.8, q = this.cq ||= { h: 0.15, a: -1.15, p: 0.25, d: 4, n: 0 }, near = (P, t) => { const vx = P[0] - t[0], vy = P[1] - t[1], vz = P[2] - t[2], u = clamp(((b.x - t[0]) * vx + (b.y - t[1]) * vy + (b.z - t[2]) * vz) / (vx * vx + vy * vy + vz * vz)); return Math.hypot(t[0] + vx * u - b.x, t[1] + vy * u - b.y, t[2] + vz * u - b.z); };
      {
        q.A = [T[0] + (b.x - T[0]) * share + (m.x - T[0]) * lead * 0.75, T[1] - 0.05 + (b.y - T[1]) * (0.42 - 0.12 * lead), T[2] + (b.z - T[2]) * share + (m.z - T[2]) * lead * 0.75];
        const want = b.st === 'roll' ? wrap(b.yaw + Math.PI) : 0.15; q.h += wrap(want - q.h) * (1 - Math.exp(-dt * 3)); let bs = 1e9, bw = null; const C = this.balls ||= [], lift = 0.2 + 0.12 * side + 0.7 * clamp((GAP.z + 3.2 - m.z) / 1.3) /* 快到两只大碗中间了：碗很高，先抬起来，从碗上面看 */; let c = 0;
        for (const f of [0.55, 0.75, 0.95, 1.15, 1.35, 1.6, 1.85, 0.3]) for (const p of [0.12, 0.2, 0.3, 0.42, 0.56, 0.72, 0.9, 1.08]) for (const d of [close, 4, 4.8]) { const o = C[c++] ||= [0, 0, 0, 0], a = q.h - f - 0.45 * side; o[0] = a; o[1] = p; o[2] = d; o[3] = 1.5 * (p > lift ? p - lift : lift > 0.25 ? 0.6 * (lift - p) : 0) + (0.25 + 0.65 * side) * Math.abs(d - (4 - 0.85 * side)) + (0.6 + 0.5 * side) * Math.abs(f - (0.95 + 0.9 * side)) + (q.n ? 0.7 * Math.abs(wrap(a - q.a)) + 0.6 * Math.abs(p - q.p) + 0.25 * Math.abs(d - q.d) : 0); }
        for (const [a, p, d, c0] of C.sort((a, b) => a[3] - b[3])) {
          let c = c0; if (c >= bs) break; const P = this.place(a, p, d, T), db = Math.hypot(P[0] - b.x, P[1] - b.y, P[2] - b.z); if (db < R + 1.5 || near(P, T) < R + 0.05 || tight(g, P[0], P[1], P[2], 0.14)) continue; c += 3 * (1 - seen(g, P[0], P[1], P[2], m.x, m.y, m.z)); if (c >= bs) continue;
          for (let i = 0; i < 3 && c < bs; i++) { const f = F[i], t = LOOK[i][0], Q = this.place(a, p, d, [f[0], f[1] + T[1] - this.f[1], f[2]]); c += [1.6, 1.2, 0.5][i] * (1 - seen(g, Q[0], Q[1], Q[2], f[0], f[1], f[2], t)); } if (c >= bs) continue; for (let i = 1; i < 9; i++) { const t = i / 10; if (t * db > R && w.solid(b.x + (P[0] - b.x) * t, b.y + (P[1] - b.y) * t, b.z + (P[2] - b.z) * t, 0.05)) c += 0.1; }
          const la = Math.atan2(q.A[0] - P[0], q.A[2] - P[2]), am = Math.abs(wrap(Math.atan2(T[0] - P[0], T[2] - P[2]) - la)), ab = Math.abs(wrap(Math.atan2(b.x - P[0], b.z - P[2]) - la)) + Math.asin(Math.min(0.95, R / db)); c += 5 * Math.max(0, am - 0.5) + 2 * Math.max(0, ab - 0.74); if (c < bs) { bs = c; bw = [a, p, d]; }
        }
        if (bw) { const r = q.n ? 1 - Math.exp(-dt * (this.lost > 0.03 ? 11 : 4)) : 1; q.n = 1; q.a += wrap(bw[0] - q.a) * r; q.p += (bw[1] - q.p) * r; q.d += (bw[2] - q.d) * r; }
      }
      if (q.n) { q.on = true; const k = clamp(this.chase * 1.08), e = k * k * (3 - 2 * k); let pl = 0; while (pl < q.d - 1 && (P => w.solid(P[0], P[1], P[2], 0.1))(this.place(q.a, q.p, q.d - pl, T))) pl += 0.05; const P = this.place(q.a, q.p, q.d - pl, T); for (let i = 0; i < 3; i++) { this.p[i] += (P[i] - this.p[i]) * e; this.l[i] += (q.A[i] - this.l[i]) * e; }
        const dx = this.p[0] - b.x, dy = this.p[1] - b.y, dz = this.p[2] - b.z, db = Math.hypot(dx, dy, dz), o = R + 1.1; if (db < o && b.st !== 'stuck') { const u = o / (db || 1); this.p = [b.x + dx * u, b.y + Math.max(dy, 0) * u, b.z + dz * u]; } }
    }
    // 被麻球粘住：沿球面绕到老鼠转回来的那面，始终离开球约三单位。下米山在可操作时走上面的跟拍。
    if (O?.kind === 'ball') {
      const b = [ball.x, ball.y, ball.z], d = was[0].map((v, i) => v - b[i]);
      if (!this.rollIn || !O.t) this.rollIn = { a: Math.atan2(d[0], d[2]), pit: Math.atan2(d[1], Math.hypot(d[0], d[2])), r: Math.hypot(...d), l: was[1] };
      const from = this.rollIn, t = clamp(O.t / 0.59), k = t * t * (3 - 2 * t);
      const yaw = from.a + wrap(0.24 - from.a) * k, pitch = from.pit + (0.37 - from.pit) * k;
      const r = from.r + (3.08 - from.r) * k;
      const follow = clamp(O.t / 0.15);
      // 竖屏刚粘上球，鼠脸其实还在下半球。顺着它实际露出的方向俯身看，转到正面后再拉开。
      const smooth = x => clamp(x) ** 2 * (3 - 2 * clamp(x));
      const close = seat ? narrowChase(as) * smooth(O.t / 0.07) * (1 - smooth((O.t - 0.15) / 0.18)) : 0;
      const dip = close * smooth((O.t - 0.03) / 0.068) * (1 - smooth((O.t - 0.12) / 0.12));
      const face = close ? Math.atan2(seat.x - ball.x, seat.z - ball.z) : yaw;
      const turn = yaw + clamp(wrap(face - yaw) * 0.53, -0.35, 0.33) * close;
      const d0 = r + (2.03 - r) * close;
      this.p = this.place(turn, pitch * (1 - dip), d0, b);
      this.p[1] += (0.26 - ball.y) * dip;
      this.l = from.l.map((v, i) => v + (b[i] - v) * follow);
      this.l[1] -= 0.22 * dip;
      this.fov = L(this.fov, 49 + 17 * close, 4 + 8 * close);
    }
    // 掉下桌子。两边：一踩空就切到桌子外面的低机位，猫正脸张着嘴等，老鼠从上面掉进去；两头没有猫，镜头探出去往下看
    if (O && O.kind === 'fall') { const c = O.cat && g.cats.find(c => c.id === O.cat);
      if (c) { if (O.t < GCUT) this.p = was[0]; /* 切镜头以前这几帧原地不动，不跟着往下钻进旁边的蒸笼 */ else { const H = c.hit, s = c.side, u = clamp((O.t - GCUT) / 1.5), y = 0.55 * Math.max(0, 1 - O.t / GULP); this.p = [H.x + s * (3.3 - 0.5 * u), H.y - 0.55, H.z + c.dir * (4.9 - 0.9 * u)]; this.l = [H.x + s * 0.25, H.y + 0.25 + y, H.z - c.dir * 0.4]; this.fov = 46; } }
      else { const k = clamp(O.t / 0.4), e = k * k * (3 - 2 * k), P = [m.x + 0.6, Math.max(m.y, -4.6) + 1.7, m.z + Math.sign(m.z) * 2.5], A = [m.x, Math.max(m.y, -4.6) + 0.2, m.z]; for (let i = 0; i < 3; i++) { this.p[i] += (P[i] - this.p[i]) * e; this.l[i] += (A[i] - this.l[i]) * e; } } }
    if (!O && !W && m.y < -0.04 && Math.abs(m.x) > 7) this.p = was[0]; // 刚踩空、还没判输：镜头停在原地，只低头看着它掉
    // 顶杯停步，顺着面前猫的目光带入它的脸。沿用原机位和避障，背后那只不追。
    const watching = m.cup && !O && !W && g.cats.find(c =>
      (c.st === 'stop' || c.st === 'look' || c.st === 'aim') && Math.abs(c.z - m.z) < c.K.far);
    // 桌边那只还没站起来，耳朵在桌沿外。老鼠停在近处才顺势看一眼，跟球中不扭头。
    const listening = ledge && !aim && ledge.look < 1 ? ledge : null;
    let turn = 0, span = 0;
    if (watching) {
      const p = this.p, c = watching, ez = c.z + c.dir * 1.2;
      const center = Math.atan2(p[0] - m.x, p[2] - m.z);
      const az = wrap(Math.atan2(p[0] - c.side * 6.7, p[2] - ez) - center);
      const pan = wrap(center - Math.atan2(p[0] - this.l[0], p[2] - this.l[2]));
      const ease = 1 - clamp((Math.abs(az) - 1.22) / 0.37);
      turn = clamp(pan + az * 0.49, -0.62, 0.62) * ease;
      span = Math.tan(Math.min(0.79, Math.abs(az) * 0.55 + 0.13)) * ease;
    }
    if (listening) {
      const p = this.p, c = listening, z = c.z + c.dir * 1.2;
      const center = Math.atan2(p[0] - m.x, p[2] - m.z);
      const az = wrap(Math.atan2(p[0] - c.side * (8.4 - 1.7 * c.look), p[2] - z) - center);
      const k = clamp((1.56 - Math.abs(az)) / 0.36) * clamp((2.5 - m.speed) / 1.5) * (1 - c.look);
      turn = clamp(az * 0.46, -0.47, 0.47) * k;
      span = Math.tan(Math.min(0.81, Math.abs(az) * 0.64 + 0.15)) * k;
    }
    // 抛物时只偏画面，绝不改移动用的 yaw。手拖过这一下，就不再抢回来。
    if (this.hand) this.lastHand = g.t;
    const since = g.t - g.snacks.lastThrow;
    if (since < 1.05 && !O && !W && !ch && !aim && !m.cup && (this.lastHand ?? -10) < g.snacks.lastThrow - .18) {
      const p = this.p, t = g.snacks.lastThrow;
      const dish = g.snacks.items.find(f => f.thrownAt === t);
      if (dish) {
        const cat = g.cats.find(c => c.bait === dish);
        const bearing = (x,z) => Math.atan2(p[0]-x,p[2]-z);
        const center = bearing(m.x,m.z), az = wrap(bearing(dish.aimX,dish.aimZ)-center);
        const toward = cat ? clamp(wrap(bearing(cat.side*6.65,dish.aimZ)-center)-az,-.86,.86) : 0;
        const weight = clamp((1.05-since)/.33) * clamp((1.5-Math.abs(az))/.55);
        turn = clamp(az*.60+toward*.35,-.36,.36) * weight;
        span = Math.tan(Math.min(.78,Math.abs(az+toward)*.6+.14))*weight;
      }
    }
    this.pan = L(this.pan || 0, turn, this.hand ? 14 : 6);
    this.span = L(this.span || 0, span, 6);
    // 从侧面看嘴和绸，沿塔抬头追桃。两额碰到时让开近景的烛台，落座后斜推至鼠脸。
    this.endFov = 0;
    if (W) {
      const E = (a, b) => { const u = clamp((W.t - a) / (b - a)); return u * u * (3 - 2 * u); };
      const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), z = W.z + 1.5;
      const tug = E(0, 0.30), up = E(0.405, WIN.tug + 0.36), wide = E(WIN.land, WIN.cats + 0.47);
      const push = E(WIN.run + 0.39, WIN.stop + 0.56), phone = as < 1;
      const sign = this.silkSide || 1;
      const side = [m.x + 2.25 * sign, 0.80, m.z - 0.38], p = [W.x + 2.62 * sign, 1.32, W.z + 5.43];
      // 真实桃心包括塔沿外弹和顶稳后的缩放，离线回放没带模型才用规则位置。
      const fruit = this.fruit || g.peach;
      const l = [GOAL.x + (fruit.x - GOAL.x) * 0.68, 0.49 + 0.73 * fruit.y, GOAL.z + (fruit.z - GOAL.z) * 0.68];
      const dolly = (start, bite, peach, clash, end) => mix(mix(mix(start, bite, tug), peach, up), mix(clash, end, push), wide);
      // 没带走的杯子可能留在最后推近的路上。从杯左上方看过去，保住笑脸。
      const cup = g.cup, front = cup && cup.z > GOAL.z + 6.8 && cup.z < GOAL.z + 11 && cup.x > -0.28 && cup.x < 1.7;
      const dx = front ? (phone ? 0.79 : 0.97) : (phone ? 1.07 : 1.58), dz = front ? (phone ? 3.38 : 4.34) : (phone ? 3.06 : 4.08);
      this.p = dolly(this.p, side, p, [0.18, 2.68, z + 9.4], [m.x + dx, 0.84, m.z + dz]);
      this.l = dolly(this.l, [m.x, 0.46, m.z - 0.09], l, [0, 2.95, z], [m.x, phone ? 1.36 : 1.8, m.z]);
      // 最后一段按水平张角保住两张脸。竖屏下方留成绩区，横屏右下留在黑猫脸以下。
      const frame = (min, width) => 360 / Math.PI * Math.atan(Math.max(Math.tan(min * Math.PI / 360), width / as));
      const close = frame(phone ? 82 : 61, phone ? (front ? 0.57 : 0.535) : 0.92), far = frame(53, phone ? 0.55 : 0.79);
      if (!this.startFov || !W.t) this.startFov = 360 / Math.PI * Math.atan(this.ta || Math.tan(this.fov * Math.PI / 360));
      this.endFov = dolly([this.startFov], [phone ? 68 : 48], [phone ? 82 : 66], [far], [close])[0];
      this.side = push;
      if(g.tray && g.escape) spinCamera(this,g);
    }
    // 最后一道：镜头身子还是碰到东西，就朝最近的空地方让开；挑让开以后还看得见老鼠的。看的方向跟着一起平移，所以画面不会猛转
    if (!W && !(O && O.kind === 'fall')) {
      const p = this.p, j = this.ej ||= [0, 0, 0], c = Math.cos(dir), s = Math.sin(dir), inArm = (x, y, z, k) => inC(this.arms, x, y, z, k) || late && inC(X, x, y, z, k), bad = (x, y, z, k) => tight(g, x, y, z, k) || hot(x, y, z) || inArm(x, y, z, k); let e = [0, 0, 0], on = false; const held = this.held = X.length && shut(this.arms, p, mp) > 0.6 ? (this.held || 0) + dt : Math.max(0, (this.held || 0) - dt * 3), pawed = held > 0.03, blind = pawed || this.lost > (this.far2 ? 0.08 : 0.15) && seen(g, p[0], p[1], p[2], m.x, m.y, m.z) < 0.3; // 凑近了还是整个看不见：也挪到最近的看得见的地方
      if (blind || bad(p[0], p[1], p[2], 0.17)) { let bs = 1e9; for (let r = 0.05; r < (this.far2 ? 2.2 : 1.4) && r < bs; r += r < 0.3 ? 0.05 : 0.1) for (const [a, b, f] of WAYS) { const x = (c * a + s * f) * r, y = b * r, z = (c * f - s * a) * r; let q = r + 0.25 * Math.hypot(x - j[0], y - j[1], z - j[2]); if (q >= bs || Math.hypot(p[0] + x - m.x, p[1] + y - m.y - 0.3, p[2] + z - m.z) < (this.far2 ? 2.2 - 0.55 * low : 0.75)) continue; q += (blind ? 1.5 : 0.6) * (1 - seen(g, p[0] + x, p[1] + y, p[2] + z, m.x, m.y, m.z)); if (pawed && q < bs) q += 2 * shut(this.arms, [p[0] + x, p[1] + y, p[2] + z], mp); if (V.length && q < bs) { const u = pawed ? 0.4 : 1.2; q += u * crowd([p[0] + x, p[1] + y, p[2] + z], this.l.map((v, i) => v + [x, y, z][i] * 0.7), (bs - q) / u); } if (q < bs && !bad(p[0] + x, p[1] + y, p[2] + z, 0.17)) { /* 「放不放得下」最费时间，留到最后才查 */ bs = q; e = [x, y, z]; on = true; } } }
      for (let i = 0; i < 3; i++) j[i] = L(j[i], e[i], on ? pawed ? 9 : 14 : 3.5); if (on && ((x, y, z) => tight(g, x, y, z, 0.155) || inArm(x, y, z, 0.2))(p[0] + j[0], p[1] + j[1], p[2] + j[2])) for (let i = 0; i < 3; i++) j[i] = e[i]; for (let i = 0; i < 3; i++) { p[i] += j[i]; this.l[i] += j[i] * 0.7; }
      if (this.chase < 0.05) { const l = this.l, X = l[0] - p[0], Z = l[2] - p[2], h = Math.hypot(X, Z), a = Math.atan2(X, Z), b = Math.atan2(l[1] - p[1], h), ex = px - p[0], ez = pz - p[2], ha = wrap(Math.atan2(ex, ez) - a), hb = Math.atan2(m.y + 0.3 - p[1], Math.hypot(ex, ez)) - b, k = 1 - 0.92 * Math.min(1, this.cake * 1.5), da = ha - clamp(ha, -0.26 * k, 0.26 * k), db = hb - clamp(hb, -0.28 * k, 0.28 * k); if (da || db) { const D = Math.hypot(h, l[1] - p[1]), c = Math.cos(b + db) * D; this.l = [p[0] + Math.sin(a + da) * c, p[1] + Math.sin(b + db) * D, p[2] + Math.cos(a + da) * c]; } } // 让开以后老鼠还得在画面中间一带
    }
    // 输的那一下：镜头定住 0.28 秒，只跟着震，看清楚是怎么中的；然后再慢慢凑近
    if (O && !W && O.kind !== 'fall' && O.kind !== 'soup' && O.kind !== 'ball') {
      const p = this.p, l = this.l, h = this.hd; if (O.t < (trap || O.kind === 'basket' ? 0.14 : 0.28) && !this.arms.some(a => near2(was[0][0], was[0][1], was[0][2], a[0], a[1]) < a[2] + 0.02)) { this.hd = [...p.map((v, i) => was[0][i] - v), ...l.map((v, i) => was[1][i] - v)]; this.p = was[0]; this.l = was[1]; }
      else if (h) for (let i = 0; i < 3; i++) { p[i] += (h[i] *= Math.exp(-dt * 7)); l[i] += (h[i + 3] *= Math.exp(-dt * 7)); }
    }
    // 画面自己最快转多少（弧度/秒，左右 TURN[0]、上下 TURN[1]）。让位让得再急，看的方向也只能慢慢跟上，不会猛甩。玩的人自己转的那部分不算
    if (!W && !O && this.n > 3) {
      const D = (P, l) => { const x = l[0] - P[0], y = l[1] - P[1], z = l[2] - P[2], h = Math.hypot(x, z); return [Math.atan2(x, z), Math.atan2(y, h), Math.hypot(h, y)]; }, A = D(...was), B = D(this.p, this.l), me = wrap(this.yaw - y0), dy = wrap(B[0] - A[0]) - me, dp = B[1] - A[1], ax = px - this.p[0], ay = m.y + 0.3 - this.p[1], az = pz - this.p[2], out = Math.max(Math.abs(wrap(Math.atan2(ax, az) - A[0] - me)) / Math.max(0.3, Math.atan(this.ta * this.as || 1) - 0.08), Math.abs(Math.atan2(ay, Math.hypot(ax, az)) - A[1]) / Math.max(0.25, Math.atan(this.ta || 0.5) - 0.08)), tq = this.jump ? 99 : Math.max(this.lost > 0.1 ? TU.turn / TURN[0] * urge : 1, 1 + 4 * clamp((out - 0.9) / 0.25)) /* 老鼠整个看不见、快出画面了：可以转快一点 */, Y = clamp(dy, -TURN[0] * tq * dt, TURN[0] * tq * dt), Q = clamp(dp, -TURN[1] * tq * dt, TURN[1] * tq * dt);
      this.jump = false; if (Y !== dy || Q !== dp) { const y = A[0] + me + Y, q = clamp(A[1] + Q, -1.5, 1.5), c = Math.cos(q) * B[2]; this.l = [this.p[0] + Math.sin(y) * c, this.p[1] + Math.sin(q) * B[2], this.p[2] + Math.cos(y) * c]; }
    }
  }
  // 盘沿上松手时打开构图。跟杯子平移，不跟着轴转。只在正面接手，手拖立即还给玩家。
  tableShot(g,dt) {
    const m=g.m, t=g.tray;
    if (!t || g.escape || g.win || g.over || m.z > -25 || m.y < -.1) { this.desk=null; return; }
    const q=this.desk ||= {k:0, show:0, x:m.x, z:m.z, side:0};
    const gap=Math.hypot(m.x,m.z+32.95), fade=clamp((6.1-gap)/2.45);
    const want=clamp((Math.cos(this.yaw)-.6)/.34) * (this.hand?0:1);
    const slew=(a,b,w)=>a+(b-a)*(1-Math.exp(-dt*w));
    q.k=slew(q.k,fade*want,this.hand?15:7);
    const open=clamp(t.ride/.52);
    // 绸带够得到时稍微推回去，使杯口和绸带的距离容易判断。
    const near=clamp((-35.05-m.z)/.68);
    // 轻点一帧也要收完，不能松开按键又回到半空。
    if ((g.pk || this.hand) && q.show>0) q.resume=.34;
    q.resume=Math.max(0,(q.resume||0)-dt);
    q.show=q.resume || g.pk || this.hand ? Math.max(0,q.show-dt*6) : slew(q.show,open*(1-.18*near),4.2);
    const shot=cupShot(g);
    if(shot && !shot.done) {
      if(this.hand || want<.92) q.manual=true;
      q.take=clamp((q.take??(q.manual?0:1))-(q.manual?dt*6:0));
      q.shot=shot;
    }
    // 猫把杯子推向左桌沿时，机位留在烛台和蒸笼之间。玩家拖镜头或自己走就放手。
    const push=t.push && !this.hand && !g.pk && !q.resume && want>.85;
    q.push=clamp((q.push||0)+dt*(push?1.9:-6));
    if(push) {
      q.px=slew(q.px??m.x,m.x,7);
      q.pz=slew(q.pz??m.z,m.z,7);
    }
    q.side=slew(q.side,clamp(m.x/1.45,-1,1),2.1);
    q.x=slew(q.x,m.x,8);q.z=slew(q.z,m.z,8);
  }
  apply(cam) {
    const still = this.shakeOff ?? reducedMotion?.matches;
    const sx = still ? 0 : this.sx, sy = still ? 0 : this.sy;
    cam.position.set(this.p[0] + sx, this.p[1] + sy, this.p[2]);
    cam.up.set(sx * 0.5, 1, 0);
    cam.lookAt(this.l[0], this.l[1] + sy * 0.5, this.l[2]);
    if (this.down) cam.rotateX(-this.down);
    const a = this.as = cam.aspect;
    // 很窄的屏幕横渡时朝锅的另一岸多看一点，避免一味加大广角把老鼠压得太小。
    const back = this.retreat || 0, narrow = back * Math.max(0, 0.447 / a - 1);
    // 同样宽度的短屏，锅中收一点纵向视角，留足鼠高。只在后退时向另一岸偏。
    const short = back * clamp((a - 0.47) / 0.09);
    if (narrow || short) cam.rotateY(-Math.sin(this.yaw + this.off) * (0.027 * clamp(narrow * 16) + 0.032 * short));
    if (short) cam.rotateX(-0.05 * short);
    const extra = 1 + narrow - 0.13 * short + 0.075 * narrowChase(a) * this.chase;
    const fit = a < 1 ? Math.min(1.45, 0.62 + 0.38 / a) * extra : 1;
    if (!this.endFov && Math.abs(this.pan) > 0.0001) cam.rotateOnWorldAxis(cam.up.normalize(), this.pan);
    const walk = (a < 1 ? 360 / Math.PI * Math.atan(Math.tan(this.fov * Math.PI / 360) * fit) : this.fov) + (still ? 0 : this.fp);
    let f = this.endFov || Math.max(walk, Math.min(108, 360 / Math.PI * Math.atan((this.span || 0) / a)));
    const q=this.desk;
    if(q && q.k>.001) {
      const k=q.k, s=q.show, phone=clamp((1.32-a)/.64);
      const mix=(x,y,b=s)=>x+(y-x)*b;
      const x=mix(q.x*.92,-phone*1.05*q.side), y=mix(3.55,5.4+phone*2.12);
      const z=mix(q.z+3.24,-25.25-phone*1.05);
      const lens=this.deskLens ||= cam.clone();
      lens.up.set(0,1,0);
      lens.position.set(x+sx,y+sy,z);
      lens.lookAt(mix(q.x*.94,(.07+.12*phone)*q.x+phone*q.side*3.8),
        mix(.42,.83),mix(q.z-.59,-33.42));
      cam.position.lerp(lens.position,k);cam.quaternion.slerp(lens.quaternion,k);
      f=mix(f,mix(52+phone*16,58+phone*26+clamp((1.79-a)*3.4)*4.5*(1-phone)),k);
    }
    if(q?.shot?.weight>0 && q.take>0) {
      const {x,z,weight}=q.shot, k=weight*q.take, phone=clamp((1.18-a)/.64);
      const lens=this.deskLens ||= cam.clone();
      lens.up.set(0,1,0);
      // 靠盘心搭车时烤鸭正好转到前景，越过盘沿一点看过去。
      const lift=.19*clamp((2.72-x)/.40);
      lens.position.set(x-1.84-.26*phone,.95+lift,z+1.79-.83*phone);
      lens.lookAt(x+.65,1.00,z-.13+phone*.21);
      cam.position.lerp(lens.position,k); cam.quaternion.slerp(lens.quaternion,k);
      f+=(45+phone*33-f)*k;
    }
    if(q?.push>0) {
      const k=q.push*q.push*(3-2*q.push), phone=clamp((1.4-a)/.85);
      const lens=this.deskLens ||= cam.clone();
      lens.up.set(0,1,0);
      lens.position.set(q.px*.52-1.44+sx,3.35+phone*.95+sy,q.pz+4.3+phone*1.25);
      // 最初隔得远，竖屏得把整条前腿都收进来。推近桌沿后再跟着收窄。
      const reach=phone*clamp((q.px+5.5)/1.65);
      // 橘猫撑桌时头会抬高。横屏给耳尖留一点空，杯子和落点仍留在底边内。
      lens.lookAt(q.px*.48-3.54-.06*reach,1.23+.25*(1-phone),q.pz-.73);
      cam.position.lerp(lens.position,k); cam.quaternion.slerp(lens.quaternion,k);
      f+=(59+phone*20+18*reach+5*clamp((.46-a)*14)-f)*k;
    }
    f = hideLens(this, cam, f, a);
    if (this.impact) f = this.impact.f;
    else if (this.widen) f += 8*this.widen*this.widen*(3-2*this.widen);
    this.ta = Math.tan(f * Math.PI / 360);
    if (cam.view?.enabled) cam.clearViewOffset();
    if (cam.fov !== f) { cam.fov = f; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    // 绕障、跟球、顶杯看猫都会偏离背后视角。按最后的镜头投影收住画边，不动避障选好的机位。
    const m = this.subject;
    if (!m || this.hide?.k > .02) return;
    const ray = this.ray ||= cam.position.clone();
    ray.set(m.x, m.y + 0.35, m.z).applyMatrix4(cam.matrixWorldInverse);
    const depth = Math.max(1e-6, -ray.z) * this.ta, x = ray.x / (depth * a), y = ray.y / depth;
    if (Math.abs(x) <= 0.44 && Math.abs(y) <= 0.52 && ray.z < 0) return;

    // 鼠心横向过了半屏的 44% 就逐渐跟紧，最远到 56%。沿最短弧转，避免正俯拍时方向翻转。
    const aim = this.aimRay ||= cam.position.clone(), turn = this.aimTurn ||= cam.quaternion.clone();
    aim.set(edge(x, 0.44) * this.ta * a, edge(y, 0.52) * this.ta, -1);
    cam.quaternion.multiply(turn.setFromUnitVectors(aim.normalize(), ray.normalize()));
    cam.updateMatrixWorld();
  }
}
