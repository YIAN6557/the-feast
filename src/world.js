// 地面：老鼠脚下是什么、有多高、能不能过去、猫看不看得见。纯数学，不碰 three.js，同一份输入算出来永远一样。
// 数据是 tools/bake.mjs 从正上方、正下方拍好存下来的高度图（data/world.bin）：每格有「下表面 bot、上表面 top」，中间是实心的。
// 西兰花单独一层（能从树冠底下走过去）；筷子桥是一根斜圆柱；红汤里的豆腐、藕片、香菇是会沉的平台。
import { TABLE, POT, BRIDGE, PLATS, RICE } from './layout.js';
export const SURF = { cloth: 0, china: 1, rice: 2, wood: 3, food: 4, copper: 5, stick: 9, plat: 10, broth: 11, stand: 12 };
export const CELL = 0.02, AREA = { x0: -7.2, x1: 7.2, z0: -40.2, z1: 40.2, nx: 720, nz: 4020 }; // 高度图
export const FA = { x0: -4.6, x1: 4.6, z0: -25.4, z1: -17.6, nx: 460, nz: 390 }; // 西兰花那一层
export const PLAT_H = 0.85, PLAT_N = 68, SINK = 3.1; // SINK：站在浮块上多久沉过顶
export const BODY = { h: 0.62, r: 0.15, step: 0.14, climb: 0.55 }; // climb：高出脚下这么多以内的，走上去就自动爬
const N12 = [...Array(12)].map((_, i) => [Math.cos(i / 12 * 2 * Math.PI), Math.sin(i / 12 * 2 * Math.PI)]);
const RING = [...Array(30)].map((_, i) => i < 24 ? [Math.cos(i / 12 * Math.PI), Math.sin(i / 12 * Math.PI), 1] : [Math.cos(i / 3 * Math.PI), Math.sin(i / 3 * Math.PI), 0.5]); // 身子一圈 24 个点、里面 6 个：太稀的话，细的东西会从两点中间插进来，把老鼠别住
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ———— 存和取：高度乘 1024 存成整数，每行记和左边差多少，再压缩 ————
export function pack(b) {
  const parts = [], u16 = (src, nx, empty) => { const n = src.length, lo = new Uint8Array(n), hi = new Uint8Array(n); let p = 0; for (let i = 0; i < n; i++) { if (i % nx === 0) p = 0; const v = src[i] === empty ? 0 : clamp(Math.round(src[i] * 1024) + 1024, 1, 65535), d = (v - p) & 65535; p = v; lo[i] = d & 255; hi[i] = d >> 8; } parts.push(lo, hi); };
  u16(b.top, AREA.nx, -1); u16(b.bot, AREA.nx, 99); parts.push(b.id); u16(b.ftop, FA.nx, -1); u16(b.fbot, FA.nx, 99); for (const p of b.plats) u16(p, PLAT_N, -1); parts.push(new Uint8Array(new Float32Array(b.dy).buffer));
  const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n + 4); new DataView(out.buffer).setUint32(0, b.key); let o = 4; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
export function unpack(buf) {
  let o = 4; const key = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0), N = AREA.nx * AREA.nz, F = FA.nx * FA.nz, P = PLAT_N * PLAT_N;
  const u16 = (n, nx, empty) => { const r = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { if (i % nx === 0) p = 0; p = (p + buf[o + i] + (buf[o + n + i] << 8)) & 65535; r[i] = p === 0 ? empty : (p - 1024) / 1024; } o += 2 * n; return r; };
  const top = u16(N, AREA.nx, -1), bot = u16(N, AREA.nx, 99), id = buf.slice(o, o + N); o += N; const ftop = u16(F, FA.nx, -1), fbot = u16(F, FA.nx, 99), plats = PLATS.map(() => u16(P, PLAT_N, -1)), dy = [...new Float32Array(buf.slice(o, o + 4 * PLATS.length).buffer)]; o += 4 * PLATS.length; if (o !== buf.length) throw new Error('高度图文件长度不对，重跑 tools/bake.mjs'); return { key, top, bot, id, ftop, fbot, plats, dy };
}
export async function inflate(ab) { return new Uint8Array(await new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); }

// 把老鼠身子放不进去的缝填平（烘高度图时用，改 b）：半径 R 的圆盘「先胖后瘦」，圆盘落不下去的地方抬到落得下的高度。
// 再从桌布上往外「灌」：看有没有四面都比 climb 高、走进去就出不来的坑，有就报数（摆菜时要避开）。底下能走人的（悬空 0.5 以上）不动
export function fillGaps(b, R = 0.2) {
  const { nx, nz } = AREA, N = nx * nz, { top, bot, id } = b, q = Math.round(R / CELL), H = new Float32Array(N), hang = new Uint8Array(N), rows = []; for (let k = 0; k < N; k++) { if (top[k] >= 0 && (id[k] === SURF.copper || id[k] === SURF.broth) && bot[k] < 0.9) bot[k] = 0; /* 铜锅往外撇的锅壁底下太低，会卡脑袋：当实心 */ hang[k] = top[k] >= 0 && bot[k] >= 0.5 ? 1 : 0; H[k] = hang[k] ? 0 : Math.max(0, top[k]); }
  for (let v = -q; v <= q; v++) rows.push([v, Math.floor(Math.sqrt(q * q - v * v))]);
  // 圆盘里的最大（最小）值：一行一行滑过去取，再上下合起来
  const slide = (A, max) => { const out = new Float32Array(N).fill(max ? -1 : 99), byW = new Map(); for (const [, w] of rows) if (!byW.has(w)) { const B = new Float32Array(N), Q = new Int32Array(nx); for (let j = 0; j < nz; j++) { let h = 0, t = 0; const o = j * nx; for (let i = 0; i < nx + w; i++) { if (i < nx) { while (t > h && (max ? A[o + Q[t - 1]] <= A[o + i] : A[o + Q[t - 1]] >= A[o + i])) t--; Q[t++] = i; } const c = i - w; if (c >= 0) { while (Q[h] < c - w) h++; B[o + c] = A[o + Q[h]]; } } } byW.set(w, B); }
    for (const [v, w] of rows) { const B = byW.get(w); for (let j = Math.max(0, -v); j < Math.min(nz, nz - v); j++) { const o = j * nx, p = (j + v) * nx; for (let i = 0; i < nx; i++) { const x = B[p + i]; if (max ? x > out[o + i] : x < out[o + i]) out[o + i] = x; } } } return out; };
  const D = slide(H, true), C = slide(D, false), near = (k, h) => { for (let d = 1; d <= q + 1; d++) for (const o of [d, -d, d * nx, -d * nx, d + d * nx, d - d * nx, -d + d * nx, -d - d * nx]) if (k + o >= 0 && k + o < N && !hang[k + o] && H[k + o] >= h - 0.06) return id[k + o]; return id[k]; }; let filled = 0; const set = [], set2 = [], D0 = top.slice();
  for (let k = 0; k < N; k++) if (!hang[k] && C[k] > H[k] + 0.04 && C[k] < 90) set.push([k, C[k], near(k, C[k])]); for (const [k, h, i] of set) { top[k] = h; bot[k] = Math.min(bot[k], 0); H[k] = h; id[k] = i; filled++; }
  // 高烛台：几根蜡烛中间站得上去、走不下来，整顶盖平成一片，上去了往哪走都下得来
  { const K = 28; for (let k = 0; k < N; k++) if (hang[k] && id[k] === SURF.copper) { const i = k % nx, j = (k - i) / nx; let h = top[k]; for (let d = 1; d <= K; d++) for (const [a, c] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [d, -d], [-d, d], [-d, -d]]) { const x = i + a, y = j + c; if (x < 0 || y < 0 || x >= nx || y >= nz) continue; const p = y * nx + x; if (id[p] === SURF.copper && hang[p] || top[p] > 1.2 && d < 20) h = Math.max(h, D0[p]); } set2.push([k, h]); } for (const [k, h] of set2) top[k] = h; }
  // 坑：老鼠站在 p 时脚下的高度 = 身子那一圈里最高的。从桌边往里走，只许往上爬 climb，走不到的就是出不来的
  const T = slide(H, true), seen = new Uint8Array(N), lim = BODY.climb - 0.05, pits = [], buck = Array.from({ length: 900 }, () => []), at = h => Math.min(899, Math.max(0, Math.floor(h * 100)));
  const push = (k, h) => { seen[k] = 1; T[k] = h; buck[at(h)].push(k); }; for (let j = 0; j < nz; j++) for (const i of [12, nx - 13]) push(j * nx + i, T[j * nx + i]);
  // 倒着走：从 p 能不能到旁边已经出得去的 q，要看 q 比 p 高多少
  for (let lv = 0; lv < 900; lv++) for (let n = 0; n < buck[lv].length; n++) { const k = buck[lv][n], i = k % nx, j = (k - i) / nx; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = i + di, c = j + dj; if (a < 12 || a > nx - 13 || c < 0 || c >= nz) continue; const p = c * nx + a; if (seen[p]) continue; if (T[k] - T[p] <= lim) push(p, T[p]); else { pits.push(p); push(p, T[k] - lim); } if (at(T[p]) < lv) { buck[at(T[p])].pop(); buck[lv].push(p); } } }
  return { filled, pits: pits.length, at: pits.slice(0, 5).map(p => [AREA.x0 + (p % nx + 0.5) * CELL, AREA.z0 + (Math.floor(p / nx) + 0.5) * CELL].map(v => +v.toFixed(2))) };
}

// 筷子桥的中线
const BR = (() => { const { a, b, r0, r1, L } = BRIDGE, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...d); return { x: a[0], y: a[1], z: a[2], dx: d[0] / n, dy: d[1] / n, dz: d[2] / n, t0: -0.35, t1: n + 0.3, r0, r1 }; })();
export const BRIDGE_LINE = BR;

const NONE = [];
export class World {
  constructor(b) {
    this.top = b.top; this.bot = b.bot; this.id = b.id; this.ftop = b.ftop; this.fbot = b.fbot; this.sticks = BR;
    this.plats = PLATS.map((p, i) => { const t = b.plats[i]; return { ...p, y0: b.dy[i], h: PLAT_H, n: PLAT_N, top: t, dy: 0, vy: 0, load: 0, on: false, depth: p.up }; });
    this.hit = { nx: 0, nz: 0, id: 0, n: 0, top: 0 }; this.g = { h: 0, id: 0, plat: -1 }; this.solids = []; // solids：会动的圆柱（扣下来的盖子、卡住的麻球），{x,z,r,y0,y1}
  }
  cell(x, z) { const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL); return i < 0 || j < 0 || i >= AREA.nx || j >= AREA.nz ? -1 : j * AREA.nx + i; }
  fcell(x, z) { const i = Math.floor((x - FA.x0) / CELL), j = Math.floor((z - FA.z0) / CELL); return i < 0 || j < 0 || i >= FA.nx || j >= FA.nz ? -1 : j * FA.nx + i; }
  onTable(x, z) { return Math.abs(x) <= TABLE.x && Math.abs(z) <= TABLE.z; }
  over(x, z) { const k = this.fcell(x, z); return k < 0 ? 99 : this.fbot[k]; }
  topAt(x, z) { if (this.tray && z < -29.5) { const h = this.tray.height(x,z); if (h) return h; } const k = this.cell(x, z); return k < 0 || this.top[k] < 0 ? 0 : this.top[k]; }
  idAt(x, z) { const k = this.cell(x, z); return k < 0 ? 0 : this.id[k]; }
  smoothTop(x, z) { const u = (x - AREA.x0) / CELL - 0.5, v = (z - AREA.z0) / CELL - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= AREA.nx - 1 || j >= AREA.nz - 1) return 0; const k = j * AREA.nx + i, t = this.top, a = Math.max(0, t[k]), b = Math.max(0, t[k + 1]), c = Math.max(0, t[k + AREA.nx]), e = Math.max(0, t[k + AREA.nx + 1]); if (Math.max(a, b, c, e) - Math.min(a, b, c, e) > 0.1) return Math.max(0, t[Math.round(v) * AREA.nx + Math.round(u)]); const p = u - i, q = v - j; return (a * (1 - p) + b * p) * (1 - q) + (c * (1 - p) + e * p) * q; }
  stick(x, z) { const s = this.sticks, rx = x - s.x, rz = z - s.z, l2 = s.dx * s.dx + s.dz * s.dz, t = (rx * s.dx + rz * s.dz) / l2, w = (rx * -s.dz + rz * s.dx) / Math.sqrt(l2); if (t < s.t0 || t > s.t1) return null; const r = s.r0 + (s.r1 - s.r0) * (t - s.t0) / (s.t1 - s.t0); return { t, w, r, y: s.y + s.dy * t + r / Math.sqrt(1 - s.dy * s.dy) }; }
  platTop(p, x, z) { const i = Math.floor((x - p.x + p.h) / (2 * p.h) * p.n), j = Math.floor((z - p.z + p.h) / (2 * p.h) * p.n); if (i < 0 || j < 0 || i >= p.n || j >= p.n) return -1; const v = p.top[j * p.n + i]; return v < 0 ? -1 : v + p.dy + (p.swell || 0); }
  // 脚下最高的、不超过 y+up 的面。桌子外面没有地面
  ground(x, z, y, up = BODY.step) {
    const g = this.g, k = this.cell(x, z); g.h = this.onTable(x, z) ? 0 : -99; g.id = 0; g.plat = -1; const lim = y + up;
    if (k >= 0 && this.top[k] >= 0) { const h = this.smoothTop(x, z); if (h <= lim) { g.h = h; g.id = this.id[k]; } }
    for (const q of this.solids) if (q.floor && q.y1 > g.h && q.y1 <= lim && Math.hypot(x - q.x, z - q.z) < q.r + .045) {
      g.h = q.y1; g.id = SURF.wood;
    }
    if (this.tray && z < -29.5) {
      const h = this.tray.height(x,z);
      if (h && h > g.h) {
        g.h = h <= lim ? h : this.tray.deck;
        g.id = SURF.wood;
      }
    }
    const s = this.stick(x, z); if (s && Math.abs(s.w) < 0.27 && s.y <= lim + 0.1 && s.y > g.h) { g.h = s.y; g.id = SURF.stick; }
    if (g.id === SURF.broth || y > 0.8 && Math.hypot(x - POT.x, z - POT.z) < POT.R) for (let i = 0; i < this.plats.length; i++) { const p = this.plats[i]; if (Math.abs(x - p.x) > p.h || Math.abs(z - p.z) > p.h) continue; let h = this.platTop(p, x, z); if (h < 0) for (const [a, b] of N12) h = Math.max(h, this.platTop(p, x + a * 0.1, z + b * 0.1)); if (h > 0 && h <= lim && h >= g.h - 0.02) { g.h = h; g.id = SURF.plat; g.plat = i; } }
    return g;
  }
  slope(x, z, y, out) { const d = 0.09; if (this.g.id === SURF.stick) { const s = this.sticks, l = Math.hypot(s.dx, s.dz); out[0] = s.dx / l * s.dy / l; out[1] = s.dz / l * s.dy / l; return out; } const h = (a, b) => { const v = this.smoothTop(a, b); return Math.abs(v - y) > 0.3 ? y : v; }; out[0] = (h(x + d, z) - h(x - d, z)) / (2 * d); out[1] = (h(x, z + d) - h(x, z - d)) / (2 * d); return out; }
  // 身体这一圈有没有撞到东西。撞到就在 hit 里给出往外推的方向、撞的是什么、最高的地方多高
  blocked(x, z, y, air = false) {
    const hit = this.hit; hit.nx = hit.nz = 0; hit.n = 0; hit.id = 0; hit.top = 0; const step = air ? 0.2 : BODY.step;
    const test = (px, pz, r) => { const k = this.cell(px, pz); if (k >= 0 && this.top[k] >= 0) { const id = this.id[k], t = this.top[k], soft = id === SURF.rice ? 2 : id === SURF.china ? 0.5 : 0.3; if (t > y + step + soft * r && this.bot[k] < y + 0.5) { hit.id = id; if (t > hit.top) hit.top = t; return true; } }
      const f = this.fcell(px, pz); if (f >= 0 && this.ftop[f] >= 0 && this.ftop[f] > y + step + 0.03 && this.fbot[f] < y + 0.36) { hit.id = SURF.food; hit.top = 99; return true; } return false; };
    if (test(x, z, 0)) hit.n++;
    for (const [a, b, q] of RING) if (test(x + a * BODY.r * q, z + b * BODY.r * q, BODY.r * q)) { hit.nx -= a * q; hit.nz -= b * q; hit.n++; }
    for (const s of this.solids) { const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz); if (d < s.r + BODY.r && y < s.y1 - (s.floor ? step : .1) && (s.arch ? !s.arch.low || y > .1 : y + .5 > s.y0)) { hit.nx += dx / (d || 1) * 12; hit.nz += dz / (d || 1) * 12; hit.n += 12; hit.id = SURF.wood; hit.top = 99; } }
    if (this.tray && z < -29.5) this.tray.contact(x,z,y,BODY.r,step,hit);
    const l = Math.hypot(hit.nx, hit.nz); if (l > 1e-6) { hit.nx /= l; hit.nz /= l; } return hit.n > 0;
  }
  ceiling(x, z, y) {
    for (const s of this.solids) if ((s.arch || s.roof) && Math.hypot(x - s.x, z - s.z) < s.r + BODY.r && y < s.y0) return true;
    const k = this.cell(x, z); if (k >= 0 && this.top[k] >= 0 && this.bot[k] > y + 0.4 && this.bot[k] < y + BODY.h) return true; const f = this.fcell(x, z); return f >= 0 && this.ftop[f] >= 0 && this.fbot[f] > y + 0.3 && this.fbot[f] < y + 0.52; }
  // 空间里一点是不是在东西里面（镜头和猫的视线用）
  solid(x, y, z, m = 0) {
    if (this.tray && z < -29.5 && this.tray.solid(x,y,z,m)) return true;
    if (y < 0.02 + m && this.onTable(x, z)) return true; const k = this.cell(x, z); if (k >= 0 && this.top[k] >= 0 && y < this.top[k] + m && y > this.bot[k] - m) return true;
    const f = this.fcell(x, z); if (f >= 0 && this.ftop[f] >= 0 && y < this.ftop[f] + m && y > this.fbot[f] - m) return true;
    if (!this.solids.length) return false;
    for (const s of m > .6 ? this.solids : this.near(z)) if (y < s.y1 + m && y > s.y0 - m && Math.hypot(x - s.x, z - s.z) < s.r + m) return true; return false;
  }
  // 会动的圆柱按 z 一格一格分开放：视线一小步一小步地走，不用每步都把全桌的查一遍
  near(z) {
    const L = this.solids;
    if (this.rowOf !== L || this.rowN !== L.length) {
      this.rowOf = L; this.rowN = L.length; this.rows = [];
      for (const s of L) for (let i = Math.floor(s.z - s.r - .6); i <= Math.floor(s.z + s.r + .6); i++) (this.rows[i + 64] ||= []).push(s);
    }
    return this.rows[Math.floor(z) + 64] || NONE;
  }
  // 两点之间有没有东西挡着。贴着老鼠的一小段不算
  see(ax, ay, az, bx, by, bz, skip = 0.2) { const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz), n = Math.ceil(L / 0.08); for (let i = 1; i < n; i++) { const t = i / n; if ((1 - t) * L < skip) break; if (this.solid(ax + dx * t, ay + dy * t, az + dz * t)) return false; } return true; }
  // 平台：踩着就沉，SINK 秒左右没过顶；离开就浮回来
  tick(dt, onPlat) { for (let i = 0; i < this.plats.length; i++) { const p = this.plats[i]; p.on = i === onPlat; if (p.on) { p.load += dt; const want = -0.03 - (p.depth - 0.01) * p.load / SINK; p.dy += (want - p.dy) * Math.min(1, dt * 9); p.vy = 0; } else { p.load = Math.max(0, p.load - dt * 1.2); p.vy += (-p.dy * 26 - p.vy * 5.5) * dt; p.dy += p.vy * dt; if (Math.abs(p.dy) < 1e-4 && Math.abs(p.vy) < 1e-3) p.dy = p.vy = 0; } } }
}
