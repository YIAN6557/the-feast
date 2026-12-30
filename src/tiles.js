// 几张现算的贴图（任务单 31-D）：米饭、花生壳、旧木板、油纸、桌布的织纹、铜火锅的锤纹和回纹。只有数字，不碰 three、不碰网页，所以能放在另一条线程里算。
// 以前在主线程里算，精细档要停一秒多。现在 vessels.js 一载入就开这条线程（那时候模型还在下），等桌子要搭的时候早算好了。同一段代码、同一个种子，算出来和原来一个字节都不差；线程开不了就回主线程里算。
// 每样还 { w, h, map 颜色, nor 法线, orm 遮挡/粗糙/油光 }，都是 RGBA。
import { rng } from './rng.js';
const TAU = Math.PI * 2;
export const GRAIN = { L: 0.102, W: 0.0196, T: 1.15 };
// 盖住半径 r 的方框里取平均（四边接着算），做两遍就很软
const soften = (S, N, r) => { const B = new Float32Array(S), T = new Float32Array(N * N), w = 2 * r + 1; for (let n = 0; n < 2; n++) { for (let j = 0; j < N; j++) { let s = 0; const o = j * N; for (let i = -r; i <= r; i++) s += B[o + (i + N) % N]; for (let i = 0; i < N; i++) { T[o + i] = s / w; s += B[o + (i + r + 1) % N] - B[o + (i - r + N) % N]; } } for (let i = 0; i < N; i++) { let s = 0; for (let j = -r; j <= r; j++) s += T[((j + N) % N) * N + i]; for (let j = 0; j < N; j++) { B[j * N + i] = s / w; s += T[((j + r + 1) % N) * N + i] - T[((j - r + N) % N) * N + i]; } } } return B; };
// 一层层压着的米粒，从正上方看下去的一小块（边长 GRAIN.T）：先算谁高谁低，再从高低得出凹凸、缝里的暗、颜色。加载时现算，不用下载
export function riceData(N) {
  const { L, W, T } = GRAIN, k = N / T, rnd = rng(31), H = new Float32Array(N * N), C = new Float32Array(N * N), V = new Float32Array(N * N), n = 1750, col = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), orm = new Uint8Array(N * N * 4), byte = x => x < 0 ? 0 : x > 255 ? 255 : x;
  for (let q = 0; q < n; q++) { const a = rnd() * Math.PI, c = Math.cos(a), s = Math.sin(a), X = rnd() * N, Y = rnd() * N, l = L / 2 * (0.84 + rnd() * 0.32), w = W * (0.88 + rnd() * 0.26), z0 = 0.075 * q / n, tilt = (rnd() - 0.5) * 0.34, bend = (rnd() - 0.5) * 0.013, tone = 0.965 + rnd() * 0.06, R = Math.ceil(l * k) + 1, x0 = Math.floor(X), y0 = Math.floor(Y);
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const px = (u + x0 - X) / k, py = (v + y0 - Y) / k, t = (px * c + py * s) / l; if (t < -1 || t > 1) continue; const e = Math.pow(1 - Math.pow(Math.abs(t), 3.6), 0.52) * (1 - 0.1 * t), m = (py * c - px * s - bend * (1 - t * t)) / (w * e + 1e-6); if (m < -1 || m > 1) continue; const h = z0 + t * l * tilt + Math.sqrt(1 - m * m) * w * e * 0.9, o = ((y0 + v + N) % N) * N + (x0 + u + N) % N; if (h > H[o]) { H[o] = h; C[o] = tone; V[o] = Math.max(Math.abs(t) ** 3 * 0.9, m * m * m * m * 0.55); } } }
  const A = soften(H, N, Math.round(0.013 * k)), B = soften(H, N, Math.round(0.045 * k));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i, p = o * 4, dx = (H[j * N + (i + 1) % N] - H[j * N + (i + N - 1) % N]) * k / 2, dy = (H[((j + 1) % N) * N + i] - H[((j + N - 1) % N) * N + i]) * k / 2, f = Math.min(1, 1.9 / Math.max(1e-6, Math.hypot(dx, dy))), l = 1 / Math.hypot(dx * f, dy * f, 1); nor[p] = byte(127.5 - dx * f * l * 127); nor[p + 1] = byte(127.5 + dy * f * l * 127); nor[p + 2] = byte(127.5 + l * 127); nor[p + 3] = 255;
    const g = Math.max(0, (A[o] - H[o]) / 0.012) * 0.55 + Math.max(0, (B[o] - H[o]) / 0.026) * 0.6, ao = 1 / (1 + g * g * 1.7 + g * 0.35), d = 1 - ao, v = V[o], t = C[o] || 0.95; // d：缝里多深。米粒两头和边上透一点，中间最白
    col[p] = byte((250 - 12 * v) * t * (1 - 0.10 * d)); col[p + 1] = byte((251 - 17 * v) * t * (1 - 0.16 * d)); col[p + 2] = byte((250 - 27 * v) * t * (1 - 0.27 * d)); col[p + 3] = 255; orm[p] = byte(255 * (0.30 + 0.70 * ao)); orm[p + 1] = byte(255 * (0.36 + 0.36 * d)); orm[p + 2] = byte(255 * (1 - d) ** 2); orm[p + 3] = 255; }
  return { w: N, h: N, map: col, nor, orm };
}
// 从一张高低图得出法线（四边接着算，k：一格多陡），再配颜色和遮挡/粗糙。f(u, v) → [高低, r, g, b, 遮挡, 粗糙, 油光]，颜色 0–255
export function relief(w, h, f, kx, ky = kx) {
  const H = new Float32Array(w * h), c = new Uint8Array(w * h * 4), n = new Uint8Array(w * h * 4), o = new Uint8Array(w * h * 4), b = x => x < 0 ? 0 : x > 255 ? 255 : x; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = j * w + i, q = f((i + 0.5) / w, (j + 0.5) / h); H[p] = q[0]; c.set([b(q[1]), b(q[2]), b(q[3]), 255], p * 4); o.set([b(q[4] * 255), b(q[5] * 255), b((q[6] ?? 0) * 255), 255], p * 4); }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = j * w + i, dx = (H[j * w + (i + 1) % w] - H[j * w + (i + w - 1) % w]) * kx, dy = (H[((j + 1) % h) * w + i] - H[((j + h - 1) % h) * w + i]) * ky, l = 127 / Math.hypot(dx, dy, 1); n.set([127.5 - dx * l, 127.5 + dy * l, 127.5 + l, 255], p * 4); } return { w, h, map: c, nor: n, orm: o };
}
// 能接上的软噪点，几层叠起来，0–1。px、py 横竖几格一轮
const NOI = (() => { const r = rng(4711), a = new Float32Array(65536); for (let i = 0; i < 65536; i++) a[i] = r(); return a; })(); export const noi = (x, y, px, py) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), m = (a, n) => ((a % n) + n) % n, q = (a, b) => NOI[(m(b, py) & 255) * 256 + (m(a, px) & 255)], A = q(i, j), B = q(i + 1, j), C = q(i, j + 1), D = q(i + 1, j + 1); return A + (B - A) * u + (C - A) * v + (A - B - C + D) * u * v; };
export const fbm = (u, v, px, py = px, o = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += a * noi(u * px + i * 17.3, v * py + i * 9.1, px, py); t += a; a *= 0.5; px *= 2; py *= 2; } return s / t; };
export const step01 = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// 花生壳：竖着的棱、横着连起来的网、中间一个个小坑。u 绕一圈，v 从头到尾
const nutNet = (() => { const nx = 12, ny = 21, r = rng(77), C = []; for (let j = -1; j <= ny; j++) for (let i = 0; i < nx; i++) C.push([(i + (j & 1) * 0.5 + 0.5 + (r() - 0.5) * 0.7) / nx, (j + 0.5 + (r() - 0.5) * 0.85) / ny, r()]); return (u, v) => { let a = 9, b = 9, id = 0; for (const [x, y, k] of C) { let dx = Math.abs(u - x) % 1; dx = Math.min(dx, 1 - dx) * nx * 1.25; const dy = (v - y) * ny * 0.55; if (dy > 2 || dy < -2) continue; const d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = k; } else if (d < b) b = d; } return [Math.sqrt(b) - Math.sqrt(a), id]; }; })();
export function peanutData(low) { const w = low ? 256 : 512, h = low ? 256 : 512; return relief(w, h, (u, v) => { const uw = u + 0.05 * (fbm(u, v, 6, 7, 3) - 0.5), [e, id] = nutNet(uw - Math.floor(uw), v + 0.03 * (fbm(u, v + 0.4, 7, 6, 2) - 0.5)), tip = step01(0.0, 0.16, v) * step01(1.0, 0.86, v), rib = Math.pow(0.5 + 0.5 * Math.cos((uw * 12 + 0.5 * Math.sin(v * 9)) * TAU), 3), g = Math.max(step01(0.36, 0.0, e) * (0.45 + 0.75 * fbm(u, v, 8, 9, 2)), rib * 0.75) * tip, pit = step01(0.3, 1.0, e) * tip * (0.4 + 0.6 * id), fib = fbm(u, v, 96, 14, 2), sp = fbm(u, v, 9, 11, 3), dirt = step01(0.50, 0.72, fbm(u + 0.3, v, 6, 6, 4)), end = Math.min(1, Math.abs(v - 0.5) * 2) ** 8, H = g * 0.62 - pit * 0.4 + 0.24 * fib + 0.3 * sp, k = 0.86 + 0.13 * g - 0.09 * pit + 0.22 * (fib - 0.5) + 0.12 * (sp - 0.5) + 0.05 * (id - 0.5) - 0.16 * dirt - 0.16 * end; return [H, 236 * k, (196 - 14 * pit - 10 * dirt) * k, (134 - 26 * pit - 16 * dirt) * k, 0.5 + 0.5 * step01(1.0, 0.1, e), 0.72 + 0.16 * pit]; }, 2.2 * w / 512, 1.5 * h / 512); }
// 铜火锅外壁的花纹（stage.js 的 shell）：R、G 敲出来的坑（一张 12×12 个坑，法线的横竖两个分量），B 一个回纹的高低，A 一块块深浅。四边都接得上
export function shellData(low) { const N = low ? 256 : 512, K = 12, r = rng(311), P = [...Array(K * K)].map(() => [r(), r(), 0.75 + r() * 0.5, (r() - 0.5) * 0.35, (r() - 0.5) * 0.35]), d = new Uint8Array(N * N * 4);
  const Z = [[0, 7.5], [1, 7.5], [1, 0.6], [6.1, 0.6], [6.1, 5.4], [3, 5.4], [3, 2.9], [4.4, 2.9]], W = 7.6, seg = [...Z.slice(1).map((b, i) => [...Z[i], ...b]), [1, 7.5, 8.6, 7.5]], sd = (x, y) => { let m = 9; for (const [a, b, c, e] of seg) for (const s of [-W, 0, W]) { const px = x + s - a, py = y - b, ux = c - a, uy = e - b, t = Math.max(0, Math.min(1, (px * ux + py * uy) / (ux * ux + uy * uy))); m = Math.min(m, Math.hypot(px - ux * t, py - uy * t)); } return m; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i / N * K, y = j / N * K, X = Math.floor(x), Y = Math.floor(y); let a = 9, b = 9, A = null; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = P[((Y + q + K) % K) * K + (X + p + K) % K], dx = X + p + 0.5 + (c[0] - 0.5) * 0.72 - x, dy = Y + q + 0.5 + (c[1] - 0.5) * 0.72 - y, e = dx * dx + dy * dy; if (e < a) { b = a; a = e; A = [dx, dy, c]; } else if (e < b) b = e; }
    const [dx, dy, c] = A, g = Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 2.1), f = g * (2 - g), k = 0.58 * c[2] * f, o = (j * N + i) * 4; /* 坑是浅碟子：离中心越远越斜；坑和坑中间的棱磨圆 */ d[o] = 127.5 + 127 * Math.max(-1, Math.min(1, dx * k + c[3] * 0.3)); d[o + 1] = 127.5 + 127 * Math.max(-1, Math.min(1, dy * k + c[4] * 0.3));
    d[o + 2] = 255 * step01(0.72, 0.34, sd(i / N * W, 8.5 - j / N * 8.9)); d[o + 3] = 255 * Math.min(1, Math.max(0, fbm(i / N, j / N, 5, 5, 4) * 1.9 - 0.45)); }
  return { w: N, h: N, map: d }; }
// 旧木板（paint：红漆的鼠头和框，vessels.js 的 boardPaint 画好交过来）。[颜色, 高低, 粗糙]：木纹、节疤、磕出来的坑、划痕，铁件下面渗出来的锈水；红漆印的一只老鼠头，磨掉了一些
export function boardData(low, paint) {
  const W = low ? 256 : 512, H = low ? 448 : 896, k = W / 512, rnd = rng(23);
  const dent = [...Array(26)].map(() => [rnd(), rnd() * H / W, 0.008 + rnd() * 0.022, 0.3 + rnd() * 0.7]), cut = [...Array(13)].map(() => { const a = (rnd() - 0.5) * 1.2 + (rnd() < 0.4 ? 1.57 : 0), l = 0.05 + rnd() * 0.22; return [rnd(), rnd() * H / W, Math.sin(a), Math.cos(a), l]; }), R = H / W;
  return relief(W, H, (u, v) => { const z = v * R, wob = fbm(u, v, 3, 2, 3), kx = u - 0.72, kz = z - 1.18, kd = Math.hypot(kx, kz * 0.55), knot = Math.exp(-kd * kd * 260), ring = (u * 9 + wob * 3.4 + 1.3 * Math.exp(-kd * kd * 26)) * 1.7, g = Math.abs((ring % 1 + 1) % 1 - 0.35) / 0.65, late = step01(0.72, 0.98, g), fib = fbm(u, v, 128, 5, 3), blot = fbm(u, v, 4, 6, 4); let h = 0.5 - 0.5 * late * 0.5 - 0.35 * step01(0.52, 0.75, fib), dk = 0; for (const [a, b, r, d] of dent) { const q = Math.hypot(u - a, z - b) / r; if (q < 1.25) { h -= 1.6 * d * Math.max(0, 1 - q * q); dk += 0.12 * d * step01(1.25, 0.4, q); } } for (const [a, b, s, c, l] of cut) { const x = u - a, w = z - b, t = x * s + w * c, q = Math.abs(x * c - w * s); if (Math.abs(t) < l && q < 0.004) { h -= 0.9; dk += 0.12; } }
    const ed = Math.min(u, 1 - u, z, R - z), worn = step01(0.05, 0.0, ed + 0.03 * (blot - 0.5)), rust = step01(0.17, 0.0, Math.hypot(Math.max(0, Math.abs(u - 0.5) - 0.3), (z - R / 2) * 0.55) + 0.12 * (blot - 0.4)) * 0.75; let L = 0.86 - 0.20 * late - 0.16 * (fib - 0.45) - 0.24 * step01(0.52, 0.8, blot) - dk - 0.2 * worn; const C = [205 * L, 156 * L, 98 * L]; for (let q = 0; q < 3; q++) C[q] = C[q] * (1 - 0.65 * knot) + [82, 48, 26][q] * 0.65 * knot; for (let q = 0; q < 3; q++) C[q] += ([116, 62, 30][q] * L - C[q]) * rust;
    const p = paint[(Math.min(H - 1, v * H | 0) * W + Math.min(W - 1, u * W | 0)) * 4 + 3] / 255, wear = fbm(u, v, 14, 22, 4), on = p * (0.25 + 0.75 * step01(0.72, 0.60, wear + 0.24 * (fib - 0.5) + 0.25 * worn + 0.06 * late)) * (dk > 0.08 ? 0.25 : 1); const r = [176, 26, 18]; for (let q = 0; q < 3; q++) C[q] += (r[q] * (0.82 + 0.3 * L - 0.12) - C[q]) * on * 0.94; return [h + on * 0.12, C[0], C[1], C[2], 1 - 0.25 * late - 0.5 * dk, 0.82 - 0.24 * on + 0.1 * late]; }, 1.6 * k, 1.6 * k);
}
// 五枚缎，错两根换一次组织点。经丝浮得长，少数接头露纬，旧丝粗细不一，走向也有点弯。
export function weaveData(low) {
  const n = low ? 256 : 512, nx = low ? 55 : 85, ny = low ? 40 : 60, rnd = rng(9);
  const warp = Array.from({ length: nx }, () => (rnd() - .5) * .14);
  const weft = Array.from({ length: ny }, () => (rnd() - .5) * .09);
  return relief(n, n, (u, v) => {
    const dye = noi(u * 23, v * 9, 23, 9) - .5;
    const x = u * nx + .48 * dye + .34 * noi(u * 5, v * 13, 5, 13);
    const y = v * ny + .56 * noi(u * 11, v * 6, 11, 6);
    const i = Math.floor(x), j = Math.floor(y);
    const silk = noi(2 * x, v * 15, nx * 2, 15) - .5, lint = rnd() - .5;
    const pick = (y + i * 2) % 5;
    const cross = 1 - step01(.08, .94, Math.abs(pick - 2.5));
    const ridge = .5 - .5 * Math.cos(TAU * (x + silk * .19));
    const thread = .5 - .5 * Math.cos(TAU * y);
    const h = (.57 + .43 * ridge) * (1 - cross) + cross * (.54 + .43 * thread);
    const l = .884 + .14 * (h - .77) + .09 * dye + .11 * silk + .08 * lint
      + (1 - cross) * warp[i % nx] + cross * weft[j % ny];
    return [h + .17 * silk + .11 * lint, 255 * (l + .04 * dye), 255 * l, 255 * (l - .03 * dye), 1, 1];
  }, .53, .51);
}
// 油纸：薄、发白、微透，打着一排排小孔；折过的地方是细而直的硬折线
export const paperData = low => { const N = low ? 256 : 512, r = rng(17), C = [[0.7071, 0.7071, 0.7071, 9, 0, 1], [0.7071, -0.7071, 0, 9, 0, 1]]; for (let i = 0; i < 15; i++) { const a = r() * TAU, px = r(), py = r(); C.push([Math.cos(a), Math.sin(a), Math.cos(a) * px + Math.sin(a) * py, 0.10 + r() * 0.22, -Math.sin(a) * px + Math.cos(a) * py, (r() < 0.5 ? -1 : 1) * (0.35 + 0.5 * r())]); }
  for (const [x, y, a, len, k] of [[0.52, 0.17, 0.5, 0.15, 0.8], [0.46, 0.11, 2.3, 0.12, -0.7], [0.50, 0.23, 1.25, 0.10, 0.6], [0.57, 0.08, 1.9, 0.10, 0.7], [0.43, 0.20, 0.2, 0.09, -0.5]]) C.push([Math.cos(a), Math.sin(a), Math.cos(a) * x + Math.sin(a) * y, len, -Math.sin(a) * x + Math.cos(a) * y, k]); /* 搭在外面的那几块纸正好落在这一片，折得多一点 */
  return relief(N, N, (u, v) => { let h = 0, cr = 0; for (const [nx, ny, d, len, m, k] of C) { const q = Math.abs(u * nx + v * ny - d); if (q > 0.09) continue; const e = Math.max(0, 1 - Math.abs(-u * ny + v * nx - m) / len); if (!e) continue; const f = Math.min(1, e * 4); h += k * f * Math.exp(-q / 0.022); cr = Math.max(cr, Math.abs(k) * f * step01(0.0042, 0.0010, q)); } const n = noi(u * 90, v * 90, 90, 90), x = u * 17, y = v * 17, j = Math.round(y), i = Math.round(x - (j & 1) * 0.5) + (j & 1) * 0.5, k = step01(0.115, 0.075, Math.hypot(x - i, y - j)), L = 0.985 + 0.03 * (n - 0.5) - 0.16 * cr; return [h + 0.02 * n - k * 0.25, 250 * L * (1 - 0.60 * k), 249 * L * (1 - 0.70 * k), 243 * L * (1 - 0.80 * k), 1 - 0.45 * k, 0.62, 0]; }, low ? 2.4 : 4.8); };
// 油花图（能平铺）：R 离油花边多远（0.5 是边，里面大），G、B 往里走的方向，A 每朵自己的一个数。
// 挨着的两朵谁也不叠谁：中间压出一条平的界线，和真的油花挤在一起一样
export const D0 = 0.16, TILE = 5.4;
function oilData(low) {
  const N = low ? 512 : 1024, cl = (x, a, b) => x < a ? a : x > b ? b : x;
  const rnd = rng(41), L = [], S = N / TILE, G = 12, bins = Array.from({ length: G * G }, () => []), dst = (a, b) => { let x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); return Math.hypot(Math.min(x, TILE - x), Math.min(y, TILE - y)); };
  const near = q => { const o = [], a = Math.floor(q[0] / TILE * G), b = Math.floor(q[1] / TILE * G); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) o.push(...bins[(b + j + G) % G * G + (a + i + G) % G]); return o; };
  // 大的先放，允许挤进去一点；小的填缝；很小的成串撒在大的边上
  for (const [n, r0, r1, pw, gap] of [[15, 0.34, 0.6, 1, 0.84], [60, 0.13, 0.3, 1.5, 0.87], [270, 0.05, 0.12, 1.4, 0.93], [620, 0.014, 0.045, 1.6, 1.05]]) for (let i = 0, t = 0; i < n && t < n * 14; t++) { const q = [rnd() * TILE, rnd() * TILE, r0 + (r1 - r0) * rnd() ** pw, rnd() * TAU, rnd(), rnd() * TAU]; if (near(q).some(o => dst(o, q) < (o[2] + q[2]) * gap)) continue; L.push(q); bins[Math.floor(q[1] / TILE * G) * G + Math.floor(q[0] / TILE * G)].push(q); i++; }
  const A = new Float32Array(N * N).fill(-9), B = new Float32Array(N * N).fill(-9), I = new Uint8Array(N * N);
  for (const [x, y, r, p, id, p2] of L) { const reach = r + Math.min(D0, r * 1.6 + 0.02), n = Math.ceil(reach * S), cx = x * S, cy = y * S, w = 0.055 + 0.05 * id; for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) { const px = Math.floor(cx) + u, py = Math.floor(cy) + v, dx = (px + 0.5 - cx) / S, dy = (py + 0.5 - cy) / S, d = Math.hypot(dx, dy); if (d > reach) continue; const a = r > 0.045 ? Math.atan2(dy, dx) : 0, s = r * (1 + (r > 0.045 ? w * Math.sin(2 * a + p) + 0.4 * w * Math.sin(3 * a + p2) : 0)) - d, k = ((py % N + N) % N) * N + (px % N + N) % N; if (s > A[k]) { B[k] = A[k]; A[k] = s; I[k] = 40 + id * 215; } else if (s > B[k]) B[k] = s; } }
  const H = A; for (let k = 0; k < H.length; k++) { const s = A[k], q = B[k] > -8 ? (s - B[k]) * 0.5 - 0.007 : 9, e = Math.max(0, 0.035 - Math.abs(s - q)) / 0.035; H[k] = cl(Math.min(s, q) - e * e * 0.035 * 0.25, -D0, D0); }
  const Z = H.slice(), T = new Float32Array(N * N); for (let r = 0; r < 2; r++) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) T[y * N + x] = (Z[y * N + (x + N - 1) % N] + 2 * Z[y * N + x] + Z[y * N + (x + 1) % N]) / 4; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) Z[y * N + x] = (T[(y + N - 1) % N * N + x] + 2 * T[y * N + x] + T[(y + 1) % N * N + x]) / 4; } // 柔一遍再求方向，边上才不会出锯齿一样的小虚线
  const O = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x, gx = Z[y * N + (x + 1) % N] - Z[y * N + (x + N - 1) % N], gy = Z[(y + 1) % N * N + x] - Z[(y + N - 1) % N * N + x], l = Math.max(Math.hypot(gx, gy), 1e-5), m = Math.min(1, l * S * 0.8); O[k * 4] = Math.round(((H[k] * 0.5 + Z[k] * 0.5) / D0 * 0.5 + 0.5) * 255); O[k * 4 + 1] = Math.round(127.5 + gx / l * m * 127); O[k * 4 + 2] = Math.round(127.5 + gy / l * m * 127); O[k * 4 + 3] = I[k]; }
  return { w: N, h: N, map: O };
}
// 布的起伏和深浅先算好。云纹仍用原来的画布画。
function rollData(low) {
  const N = low ? 320 : 512, H = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = fbm(i / N, j / N, 4, 4, 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, x = H[j * N + (i + 1) % N] - H[j * N + (i + N - 1) % N], y = H[((j + 1) % N) * N + i] - H[((j + N - 1) % N) * N + i];
    d[k] = Math.max(0, Math.min(255, 128 + x * 6.8 * N));
    d[k + 1] = Math.max(0, Math.min(255, 128 + y * 6.8 * N));
    d[k + 2] = 255 * fbm(i / N + .3, j / N, 6, 6, 4);
  }
  return { w: N, h: N, map: d };
}
// 菜蕾的绒面。与模型下载并行准备，同步回退也算同一组随机数。
function budData() {
  const N = 512, C = 24, R = 28;
  let s = 7; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, H = new Float32Array(N * N), L = new Float32Array(N * N).fill(0.3), cx = N / C, cy = N / R;
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const x = (i + (j & 1) * 0.5 + 0.25 + (rnd() - 0.5) * 0.75) * cx, y = (j + 0.5 + (rnd() - 0.5) * 0.75) * cy, w = cx * (0.5 + rnd() * 0.24), h = 0.7 + rnd() * 0.5, tone = 0.88 + rnd() * 0.24, a0 = rnd() * 6.28, r = Math.ceil(w); for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const d = Math.hypot(u, v) / w; if (d >= 1) continue; const k = ((Math.round(y) + v + N) % N) * N + (Math.round(x) + u + N) % N, z = h * w * (Math.pow(1 - d * d, 0.6)); if (z > H[k]) { H[k] = z; const e = Math.min(1, Math.max(0, (d - 0.3) / 0.7)), q = e * e * (3 - 2 * e), g = 0.5 + 0.5 * Math.abs(Math.sin(Math.atan2(v, u) * 2 + a0)); L[k] = tone * (1.12 + (0.3 - 1.12) * q) * (1 - 0.16 * (1 - g) * Math.min(1, d * 3) * (1 - q)) * (d < 0.2 ? 1.12 : 1); } } }
  // 花蕾攒成一簇一簇的：离最近的簇心越远越低、越暗
  const Q = 6, cs = []; for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) cs.push([(i + (j & 1) * 0.5 + rnd() * 0.7) * N / Q, (j + rnd() * 0.7) * N / Q, 0.85 + rnd() * 0.35]); const cr = N / Q * 0.72; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let z = 0; for (const c of cs) { let u = Math.abs(x - c[0]) % N, v = Math.abs(y - c[1]) % N; u = Math.min(u, N - u); v = Math.min(v, N - v); const d = (u * u + v * v) / (cr * cr * c[2] * c[2]); if (d < 1) z = Math.max(z, Math.sqrt(1 - d) * c[2]); } H[y * N + x] += z * cr * 0.62; L[y * N + x] *= 0.62 + 0.5 * Math.min(1, z * 1.15); }
  let m = 0; for (const v of L) m += v; m /= N * N; const D = new Uint8Array(N * N * 4), b = x => Math.max(0, Math.min(255, Math.round(x))); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x, dx = (H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N]) * 0.5, dy = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * 0.5, l = Math.hypot(dx, dy, 1), c = Math.min(1, 0.93 / Math.max(1e-6, Math.hypot(dx, dy) / l)); D[k * 4] = b(127.5 - dx / l * c * 127); D[k * 4 + 1] = b(127.5 - dy / l * c * 127); D[k * 4 + 2] = b(L[k] / m * 127.5); D[k * 4 + 3] = b(H[k] / cx * 255); }
  return { map: D };
}
let buds;
export function stashBuds(d) { buds = d; }
export function takeBuds() { const d = buds || budData(); buds = null; return d.map; }
export const MAKE = { bud: budData, oil: oilData, rice: low => riceData(low ? 512 : 1024), roll: rollData, weave: weaveData, shell: shellData, paper: paperData, peanut: peanutData, board: boardData }; // 先要用的先算
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) onmessage = ({ data: { low, paint } }) => { for (const k in MAKE) { const d = MAKE[k](low, paint); postMessage({ k, d }, [d.map, d.nor, d.orm].filter(Boolean).map(a => a.buffer)); } close(); };
