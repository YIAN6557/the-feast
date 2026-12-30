// 桌上代码做的那几样（汤面、汤匙、高脚盘、桌布、绣花）的形状和贴图。蒸笼、碗、盘、杯、茶壶、铜锅、烛台都换成模型了，在 assets.js 的 table 组。stage.js 用。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './rng.js';
import { stashBuds, MAKE, GRAIN, relief, noi, fbm, step01 } from './tiles.js'; import { tierOf } from './pre.js';
const TAU = Math.PI * 2;
import { brothMat, soupMat } from './soup.js'; import { hookMat, setLevels } from './lod.js';
const V2 = a => a.map(v => new THREE.Vector2(...v));
// 车一个面。剖面先走一条光滑的曲线，再挑点：弯的地方多、直的地方少，最多 max 个，差得比 tol 小就不再加。
// 锐边：soft（近的）在两旁各补一个点，边是圆润的；不 soft（中、远的）点的法线和这一段面差太多，就改用这一段面自己的，里外各算各的，这样点少了明暗也不歪。
// n0：按「剖面分 n0 段」的软硬来取法线；keep：一定要留的点（曲线上 0–1）
function turn(pts, seg, max, n0 = 40, keep = [], soft = false, tol = 0.0008) {
  const N = 240, P = new THREE.SplineCurve(V2(pts)).getPoints(N), h = Math.max(1, Math.round(N / n0)), R = Math.max(...P.map(p => Math.max(Math.abs(p.x), Math.abs(p.y)))), on = [...new Set([0, N, ...keep.map(t => Math.round(t * N))])].sort((a, b) => a - b), num = (a, b) => a - b;
  while (on.length < max) { let w = tol * R, at = -1; for (let k = 1; k < on.length; k++) { const a = P[on[k - 1]], b = P[on[k]], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1e-9; for (let i = on[k - 1] + 1; i < on[k]; i++) { const t = Math.min(1, Math.max(0, ((P[i].x - a.x) * dx + (P[i].y - a.y) * dy) / L)), e = Math.hypot(P[i].x - a.x - dx * t, P[i].y - a.y - dy * t); if (e > w) w = e, at = i; } } if (at < 0) break; on.push(at); on.sort(num); }
  let vol = 0; for (let i = 0; i < N; i++) vol += (P[i].x * P[i].x + P[i].x * P[i + 1].x + P[i + 1].x * P[i + 1].x) * (P[i + 1].y - P[i].y); const f = vol < 0 ? -1 : 1; // 剖面从上往下走的，里外要翻过来
  const nrm = (a, b, q) => { let x = P[b].y - P[a].y, y = P[a].x - P[b].x; if (Math.abs(P[q].x) < 1e-6) x = 0; const l = Math.hypot(x, y); return l > 1e-9 ? [x * f / l, y * f / l] : [0, 1]; }, sharp = i => { if (i <= 0 || i >= N) return false; const a = nrm(Math.max(0, i - h), i, i), b = nrm(i, Math.min(N, i + h), i); return a[0] * b[0] + a[1] * b[1] < 0.87; };
  if (soft) for (const i of [...on]) if (sharp(i)) for (const j of [i - h, i + h]) if (j > 0 && j < N && !on.some(k => Math.abs(k - j) < h * 0.4)) on.push(j); on.sort(num);
  // 一列点：[曲线上第几个, 法线 x, 法线 y]；两个点之间一段面
  const col = [], bands = [], add = (i, n) => { const e = col.at(-1); if (e && e[0] === i && Math.abs(e[1] - n[0]) + Math.abs(e[2] - n[1]) < 1e-6) return col.length - 1; col.push([i, ...n]); return col.length - 1; }, mean = i => nrm(Math.max(0, i - h), Math.min(N, i + h), i);
  for (let k = 1; k < on.length; k++) { const a = on[k - 1], b = on[k], flat = nrm(a, b, Math.abs(P[a].x) > Math.abs(P[b].x) ? a : b), side = i => { const n = mean(i); return !soft && n[0] * flat[0] + n[1] * flat[1] < 0.8 ? flat : n; }; bands.push([add(a, side(a)), add(b, side(b))]); }
  const m = col.length, pos = [], nor = [], uv = [], ix = [], ax = k => Math.abs(P[col[k][0]].x) < 1e-6;
  for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, S = Math.sin(a), K = Math.cos(a); for (const [j, x, y] of col) { const p = P[j]; pos.push(p.x * S, p.y, p.x * K); nor.push(x * S, y, x * K); uv.push(i / seg, j / N); } }
  for (let i = 0; i < seg; i++) for (const [j, j1] of bands) { const a = j + i * m, b = a + m, d = j1 + i * m, c = d + m; if (f > 0) { if (!ax(j)) ix.push(a, b, d); if (!ax(j1)) ix.push(c, d, b); } else { if (!ax(j)) ix.push(a, d, b); if (!ax(j1)) ix.push(c, b, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
}
// 近、中、远三套几何合成一份（size 是几何本身多大；seen 是占画面高多少以下换中、换远）
const levels = (L, size, seen) => setLevels(mergeGeometries(L), L.map(g => g.index.count), size, seen);
// 给 stage.js 用。大件（一圈 48 段以上、剖面 50 点以上：高脚盘）自带远近三套，**不要再拿去和别的几何拼**；小件只有一套，可以拼
export const lathe = (pts, seg = 48, n = 28) => { const one = turn(pts, seg, n + 1, n, [], true); if (seg < 48 || n < 50) return one; const size = 2 * Math.max(...pts.map(p => p[0])); return levels([one, turn(pts, Math.round(seg / 8) * 4, 14, n), turn(pts, Math.max(16, Math.round(seg / 16) * 4), 9, n)], size, [0.3, 0.1]); };
const canvas = (w, h, fn, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// 烟囱里的炭火：一块块灰黑的炭，缝里透红
function emberTex() { return canvas(256, 256, (x, N) => { const rnd = rng(19), g = x.createRadialGradient(N / 2, N / 2, 10, N / 2, N / 2, N / 2); g.addColorStop(0, '#ffb347'); g.addColorStop(0.6, '#ff6a1a'); g.addColorStop(1, '#a82406'); x.fillStyle = g; x.fillRect(0, 0, N, N); for (let i = 0; i < 70; i++) { const X = rnd() * N, Y = rnd() * N, s = 13 + rnd() * 17, k = 6 + Math.floor(rnd() * 3), t = rnd() * 6, w = 0.6 + rnd() * 0.4, b = x.createRadialGradient(-s * 0.2, -s * 0.3, 1, 0, 0, s); b.addColorStop(0, rnd() < 0.3 ? '#8d7a70' : '#4a3a34'); b.addColorStop(0.55, '#2a1712'); b.addColorStop(0.85, '#7a2008'); b.addColorStop(1, '#e0560f'); x.save(); x.translate(X, Y); x.rotate(t); x.scale(1, w); x.fillStyle = b; x.beginPath(); for (let j = 0; j < k; j++) { const e = (j + rnd() * 0.5) / k * 6.283, q = s * (0.7 + rnd() * 0.3); x.lineTo(Math.cos(e) * q, Math.sin(e) * q); } x.closePath(); x.fill(); x.restore(); } }); }
export function clothTextures(N = 512) {
  const P = 8, a = new Uint8ClampedArray(N * N * 4), b = new Uint8ClampedArray(N * N * 4), rnd = rng(9);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = Math.sin((i / P) * Math.PI), v = Math.sin((j / P) * Math.PI), over = ((Math.floor(i / P) + Math.floor(j / P)) & 1) === 0, t = over ? Math.abs(u) : Math.abs(v), n = (rnd() - 0.5) * 0.10, slub = 0.04 * Math.sin(i * 0.05 + Math.sin(j * 0.11) * 2), k = (j * N + i) * 4, l = 0.84 + 0.16 * t + n + slub; a.set([l * 255, l * 255, l * 255, 255], k); const e = (0.25 + 0.75 * t) * 255; b.set([e, e, e, 255], k); }
  return [a, b].map((d, i) => { const t = canvas(N, N, x => x.putImageData(new ImageData(d, N, N), 0, 0), !i); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t; });
}
// 近看的长浮丝。两张图共用纹理坐标，经纬和凹凸随布一起走。
export const weaveTex = low => { const t = tile('weave', !!low, low ? 256 : 512, low ? 256 : 512, d => ({ a: dataTex(d.map, d.w, d.h, true, 16), b: dataTex(d.nor, d.w, d.h, false, 16) })); return [t.a, t.b]; };
// 同色缎地的暗花。云头四瓣，卷心接两缕飘带，错排一半。只取灰度，明暗留给斜光。
function damask(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(n / 320, n / 320);
  const head = new Path2D(`M -19 -19 C -22 -44 19 -51 22 -19 C 44 -25 58 11 27 19
    C 19 32 6 32 0 27 C -8 34 -22 29 -25 19 C -52 11 -46 -24 -19 -19 Z`);
  const tails = new Path2D(`M 11 -15 C 23 -36 31 -36 45 -33 C 66 -31 63 -53 92 -43
    C 69 -42 79 -23 58 -22 C 37 -23 49 -9 27 -6 Z
    M -15 10 C -26 21 -34 22 -49 17 C -62 12 -66 32 -83 24
    C -65 24 -73 6 -50 5 C -30 6 -41 -10 -25 -10 Z`);
  const veins = new Path2D();
  for (const [x, y, r, a, side] of [[-16, 1, 17, -.8, 1], [16, 1, 17, 3.94, -1], [0, -18, 13, 2.6, 1]]) {
    veins.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    for (let i = 1; i <= 42; i++) {
      const h = a + i * .238 * side, d = r * (1 - i / 45);
      veins.lineTo(x + Math.cos(h) * d, y + Math.sin(h) * d);
    }
  }
  g.lineJoin = g.lineCap = 'round';
  for (let j = 0; j < 2; j++) for (let i = -1; i <= 2; i++) {
    // 半落错排，大小云头交替。相邻贴图交界处也取同一个姿态。
    const small = (i + j) & 1;
    g.save(); g.translate(35 + 160 * i + j * 73, 62 + j * 160 + small * 12);
    g.rotate(small ? -.09 : .06);
    if (small) g.scale(.84, .85);
    for (const p of [tails, head]) {
      g.lineWidth = 6; g.strokeStyle = '#737373'; g.stroke(p);
      g.lineWidth = 3; g.strokeStyle = '#141414'; g.stroke(p);
      g.fillStyle = '#686868'; g.fill(p);
      g.save(); g.lineCap = 'butt'; g.lineWidth = 1.7; g.strokeStyle = '#ffffff';
      g.setLineDash([4.5, .93, 4, .81, 3.6, 1.05, 4.1, .86, 4.2, 3.7]); g.stroke(p); g.restore();
    }
    g.lineWidth = 2.8; g.strokeStyle = '#9b9b9b'; g.stroke(veins);
    g.lineWidth = 1.3; g.lineCap = 'butt'; g.strokeStyle = '#ffffff'; g.setLineDash([4.2, 1, 4.4, .85, 4.1, 2.8]); g.stroke(veins);
    g.restore();
  }
  return g.getImageData(0, 0, n, n).data;
}
// 红绿 = 往 x、z 斜多少，蓝 = 深浅，透明通道存云纹。仍旧只采原来这一张图。
export function rollTex(low) {
  const { w: N, map: d } = later.take('roll', low) || MAKE.roll(low), cloud = damask(N);
  for (let k = 0; k < d.length; k += 4) d[k + 3] = cloud[k] * cloud[k + 3] / 255;
  return dataTex(d, N, N);
}
// 团寿纹：金线绣的，一针一针横着绣满。返回 [颜色（带透明）, 高低]
// 青花边。bowl 那张图本来就是一条绕碗六圈的边花（从上往下：碗口金线、碗边花、碗脚花），整张用代码重画：碗边缠枝莲，碗脚回纹，位置和原来一样，金线不动。
// 像手画的：先淡蓝铺底，再深蓝勾线，线有粗有细、有深有浅，有几点积墨，最后边上微微晕开
let BLUE = null;
export function blueTex(N, src) {
  if (BLUE?.N === N) return BLUE.t;
  const layers = blueLayers(N, src);
  for (;;) { const step = layers.next(); if (step.done) return step.value; }
}
// 描线、晕染、叠色用同一张画布。开场可以在两笔之间先画一帧。
export function* blueLayers(N, src) {
  if (BLUE?.N === N) return BLUE.t; const W = N, H = N, T = 408, K = 2 * T, sx = W / K, sy = H / 1024, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, layer = function* (f) { const c = mk(), x = c.getContext('2d', { willReadFrequently: true }); x.scale(sx, sy); for (const k of [-1, 0, 1]) { x.save(); x.translate(k * K, 0); f(x); x.restore(); yield; } return c; };
  // 一笔：沿着点走，粗细 w(t)，中间有一点轻重变化
  const stroke = (x, P, w, col, a = 1) => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); const l = L.at(-1), s0 = P[0][0] * 0.31 + P[0][1] * 0.17; x.fillStyle = col; for (let d = 0, i = 1; d <= l; d += 0.9) { while (i < P.length - 1 && L[i] < d) i++; const k = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), t = d / l, r = Math.max(0.35, w(t) * (1 + 0.16 * Math.sin(d * 0.09 + s0) + 0.08 * Math.sin(d * 0.31 + s0 * 2))); x.globalAlpha = a * (0.82 + 0.18 * Math.sin(d * 0.05 + s0 * 3)); x.beginPath(); x.arc(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k, r, 0, 7); x.fill(); } x.globalAlpha = 1; };
  const bez = (a, b, c, d, n = 16) => [...Array(n + 1)].map((_, i) => { const t = i / n, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]; }), taper = (a, b) => t => a * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) ** 0.8 + b;
  const mid = 461, A = 64, stem = t => [T * t - 17 * Math.sin(TAU * 2 * t), mid - A * Math.sin(TAU * t)], at = (o, a, p) => { const c = Math.cos(a), s = Math.sin(a); return [o[0] + p[0] * c - p[1] * s, o[1] + p[0] * s + p[1] * c]; }, MID = '#3c5a9e', DARK = '#152a66', INK = '#0c1740';
  // 一片花瓣：尖头，里面淡、边上深；o 是根，a 是朝哪，l 长，w 宽
  const petal = (x, o, a, l, w, pass) => { const q = p => at(o, a, p), L = bez(q([0, 0]), q([-w * 1.1, -l * 0.35]), q([-w * 0.9, -l * 0.78]), q([0, -l])), R = bez(q([0, 0]), q([w * 1.1, -l * 0.35]), q([w * 0.9, -l * 0.78]), q([0, -l])); if (!pass) { x.beginPath(); L.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); R.slice().reverse().forEach(p => x.lineTo(...p)); x.closePath(); const g = x.createLinearGradient(...q([0, 0]), ...q([0, -l])); g.addColorStop(0, 'rgba(38,66,140,.95)'); g.addColorStop(0.5, 'rgba(84,116,184,.8)'); g.addColorStop(1, 'rgba(150,176,216,.55)'); x.fillStyle = g; x.fill(); } else { stroke(x, L, taper(1.5, 1.2), DARK); stroke(x, R, taper(2.3, 1.2), DARK); stroke(x, [q([0, -l * 0.16]), q([0, -l * 0.62])], taper(1.1, 0.4), DARK, 0.8); } };
  const lotus = (x, o, up, pass) => { const r = up ? 0 : Math.PI, k = 1; for (const [a, l, w] of [[-1.72, 45, 10], [1.72, 45, 10], [-1.12, 49, 12], [1.12, 49, 12], [-0.56, 53, 13], [0.56, 53, 13], [0, 56, 14]]) petal(x, at(o, r, [a * 5, 0]), r + a, l * k, w * k, pass); if (pass) { for (const s of [-1, 1]) stroke(x, bez(at(o, r, [0, 5]), at(o, r, [s * 22, 14]), at(o, r, [s * 30, 28]), at(o, r, [s * 14, 26])), t => 3.4 * (1 - t) + 1, DARK); x.fillStyle = INK; x.beginPath(); x.ellipse(o[0], o[1] + (up ? 3 : -3), 11, 7, 0, 0, 7); x.fill(); } };
  // 叶子：像逗号的一撇，头圆尾尖
  const leaf = (x, o, a, l, b, pass) => { const P = bez(o, at(o, a, [l * 0.3, -b * 0.9]), at(o, a, [l * 0.75, -b]), at(o, a, [l, b * 0.25])); stroke(x, P, t => (pass ? 1 : 1.35) * (1.2 + 7.2 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.05)) ** 1.3 * (1 - t * 0.35)), pass ? DARK : MID, pass ? 0.92 : 0.6); }, curl = (x, o, a, r, dir) => { const P = []; for (let i = 0; i <= 26; i++) { const t = i / 26, q = r * (1 - t * 0.78), g = a + dir * t * 7.2; P.push([o[0] + Math.cos(a) * r + Math.cos(g + Math.PI) * q, o[1] + Math.sin(a) * r + Math.sin(g + Math.PI) * q]); } stroke(x, P, t => 2.6 * (1 - t) + 1.3, DARK, 0.95); };
  const scroll = pass => x => { for (let n = 0; n < 2; n++) { const X = n * T, s = t => { const p = stem(t); return [p[0] + X, p[1]]; }, dir = t => { const a = s(t - 0.01), b = s(t + 0.01); return Math.atan2(b[1] - a[1], b[0] - a[0]); }; if (pass) stroke(x, [...Array(60)].map((_, i) => s(i / 59)), t => 3.3 + 1.0 * Math.sin(t * 25 + n), DARK);
      for (const [t, sd, l, b] of [[0.03, 1, 40, 12], [0.10, -1, 36, 11], [0.40, -1, 38, 12], [0.47, 1, 40, 12], [0.54, 1, 38, 11], [0.60, 1, 36, 11], [0.90, 1, 38, 12], [0.97, -1, 40, 12]]) leaf(x, s(t), dir(t) + sd * 0.95, l + 3 * Math.sin(t * 40 + n * 2), sd > 0 ? -b : b, pass);
      for (const [t, up] of [[0.25, true], [0.75, false]]) { const c = s(t), o = [c[0], mid + (up ? 40 : -40)]; if (pass) { stroke(x, bez(s(t - 0.17), [c[0] - 74, mid + (up ? 34 : -34)], [c[0] - 40, o[1] + (up ? 40 : -40)], [o[0], o[1] + (up ? 6 : -6)]), t => 2.8 - 0.8 * t, DARK); curl(x, [c[0] + 66, mid + (up ? 24 : -24)], up ? 0.9 : -0.9, 15, up ? 1 : -1); } lotus(x, o, up, pass); } } };
  const lines = x => { for (const [y, w] of [[338, 4.6], [351, 1.9], [572, 1.9], [586, 5], [806, 3.6], [952, 4.2]]) stroke(x, [...Array(41)].map((_, i) => [i / 40 * K, y + 1.1 * Math.sin(i / 40 * TAU * 2 + y)]), t => w * (0.88 + 0.16 * Math.sin(t * TAU * 5 + y)), DARK, 0.95); for (let i = 0; i < 34; i++) { x.fillStyle = MID; x.beginPath(); x.arc((i + 0.5) / 34 * K, 607, 4.6 + 0.8 * Math.sin(i * 2.3), 0, 7); x.fill(); }
    const n = 12, c = K / n; for (let i = 0; i < n; i++) { const a = i * c, y0 = 832, y1 = 926, f = i & 1 ? -1 : 1, X = u => a + c * (f > 0 ? u : 1 - u), Y = v => y0 + (y1 - y0) * v; for (const q of [[[0.06, 1], [0.06, 0], [0.92, 0], [0.92, 0.80], [0.30, 0.80], [0.30, 0.32], [0.64, 0.32], [0.64, 0.54]]]) stroke(x, q.map(p => [X(p[0]), Y(p[1])]), t => 4.2 + 0.5 * Math.sin(t * 40 + i), DARK, 0.95); stroke(x, [[a, y1], [a + c, y1]], () => 3.8, DARK, 0.95); } };
  const wash = yield* layer(scroll(0));
  const ink = yield* layer(x => { lines(x); scroll(1)(x); const r2 = rng(5); for (let i = 0; i < 120; i++) { x.fillStyle = INK; x.globalAlpha = 0.35 + r2() * 0.4; const t = r2() * 2, p = stem(t % 1); x.beginPath(); x.arc(p[0] + Math.floor(t) * T + (r2() - 0.5) * 5, p[1] + (r2() - 0.5) * 5, 1 + r2() * 2.6, 0, 7); x.fill(); } x.globalAlpha = 1; });
  // 合起来：白釉、金线照原来那张，花先晕一层再清楚一层
  const o = mk(), y = o.getContext('2d'); y.fillStyle = '#d9d7cf'; y.fillRect(0, 0, W, H); if (src) y.drawImage(src, 0, 0.2 * src.height, src.width, 0.075 * src.height, 0, 0.2 * H, W, 0.075 * H); y.globalAlpha = 0.5; for (const k of [-1, 0, 1]) { y.filter = `blur(${7 * sy}px)`; y.drawImage(ink, k * W, 0); yield; y.filter = `blur(${2 * sy}px)`; y.drawImage(wash, k * W, 0); yield; } y.filter = 'none'; y.globalAlpha = 0.95; y.drawImage(wash, 0, 0); y.filter = `blur(${0.7 * sy}px)`; y.drawImage(ink, 0, 0);
  const t = new THREE.CanvasTexture(o); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.flipY = false; BLUE = { N, t }; return t;
}
export function shouTex(N = 2048) {
  const R = N / 2, W = 0.066, S = [], arc = (r, a0, a1, n = 60) => [...Array(n + 1)].map((_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.cos(a) * r, Math.sin(a) * r]; }), D = Math.PI / 180, both = p => { S.push([p, W]); S.push([p.map(([x, y]) => [-x, y]), W]); };
  // 外圈：两道线夹一圈回纹
  S.push([arc(0.965, 0, 2 * Math.PI, 360), 0.03], [arc(0.795, 0, 2 * Math.PI, 360), 0.022]); for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * Math.PI, d = 2 * Math.PI / 28, P = [[-0.42, 0.845], [-0.42, 0.925], [0.3, 0.925], [0.3, 0.862], [-0.12, 0.862], [-0.12, 0.893], [0.08, 0.893]]; const q = []; P.forEach(([u, r], k) => { if (k) { const [u0, r0] = P[k - 1]; for (let j = 1; j <= 6; j++) { const t = j / 6, A = a + (u0 + (u - u0) * t) * d, B = r0 + (r - r0) * t; q.push([Math.cos(A) * B, Math.sin(A) * B]); } } else q.push([Math.cos(a + u * d) * r, Math.sin(a + u * d) * r]); }); S.push([q, 0.017]); }
  // 里面的寿字：左右对称，横竖一样粗，四边贴着圆
  const c = 0.69; S.push([[[0, c], [0, 0.17]], W], [[[-0.3, 0.53], [0.3, 0.53]], W], [[[-0.3, 0.17], [0.3, 0.17]], W], [[[-c, 0], [c, 0]], W], [[[0, 0], [0, -c]], W], [[[-0.2, -0.18], [0.2, -0.18]], W], [[[-0.36, -0.53], [0.36, -0.53]], W]);
  both([[0, 0.35], ...arc(c, 30 * D, 14 * D, 12)]); both([[0.46, 0.17], [0.46, 0.35]]); both([[0.36, -0.18], ...arc(c, -14.6 * D, -31 * D, 12), [0.36, -0.355], [0.36, -0.18]]); both([[0.2, -0.18], [0.2, -0.355], [0, -0.355]]); both([[0.36, -0.53], ...arc(c, -50 * D, -66 * D, 10)]); both([[0.3, 0.53], ...arc(c, 50 * D, 66 * D, 10)]);
  const px = ([x, y]) => [R + x * R, R - y * R], rnd = rng(77), walk = (p, step, f) => { let left = 0; for (let i = 1; i < p.length; i++) { const [x0, y0] = px(p[i - 1]), [x1, y1] = px(p[i]), L = Math.hypot(x1 - x0, y1 - y0); if (L < 1e-6) continue; const ux = (x1 - x0) / L, uy = (y1 - y0) / L; for (let s = left; s < L; s += step) f(x0 + ux * s, y0 + uy * s, -uy, ux); left = 0; } }, poly = (x, p) => { x.beginPath(); p.map(px).forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); };
  const map = canvas(N, N, x => { x.clearRect(0, 0, N, N); x.lineCap = 'butt'; x.lineJoin = 'miter'; for (const [p, w] of S) { x.strokeStyle = 'rgba(92,58,10,1)'; x.lineWidth = w * R + 5; poly(x, p); } for (const [p, w] of S) { x.strokeStyle = '#d9a43c'; x.lineWidth = w * R; poly(x, p); } for (const [p, w] of S) walk(p, 1.5, (X, Y, nx, ny) => { const h = w * R / 2 + (rnd() - 0.5) * 2.4, j = (rnd() - 0.5) * 1.6; x.strokeStyle = `hsl(${40 + rnd() * 6},${66 + rnd() * 16}%,${48 + rnd() * 24}%)`; x.lineWidth = 1.7; x.beginPath(); x.moveTo(X + nx * h + ny * j, Y + ny * h - nx * j); x.lineTo(X - nx * h - ny * j, Y - ny * h + nx * j); x.stroke(); }); }, true);
  const bump = canvas(N / 2, N / 2, x => { x.fillStyle = '#000'; x.fillRect(0, 0, N, N); x.scale(0.5, 0.5); x.lineJoin = 'miter'; for (const [k, v] of [[1.1, 70], [0.9, 130], [0.66, 175], [0.4, 205]]) for (const [p, w] of S) { x.strokeStyle = `rgb(${v},${v},${v})`; x.lineWidth = w * R * k; poly(x, p); } for (const [p, w] of S) walk(p, 5, (X, Y, nx, ny) => { const h = w * R / 2; x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1.8; x.beginPath(); x.moveTo(X + nx * h, Y + ny * h); x.lineTo(X - nx * h, Y - ny * h); x.stroke(); }); }, false);
  map.anisotropy = bump.anisotropy = 16; return [map, bump];
}
// 桌边的金线绣：回纹加缠枝
export function borderTex() { const t = canvas(512, 256, (x, W, H) => { x.clearRect(0, 0, W, H); const gold = '#e6b850', dk = '#a87820'; const bar = (y, h) => { x.fillStyle = dk; x.fillRect(0, y + 2, W, h); x.fillStyle = gold; x.fillRect(0, y, W, h); }; bar(8, 7); bar(22, 3); bar(H - 16, 7); bar(H - 28, 3);
  for (let i = 0; i < 4; i++) { const X = i * 128 + 64, y = H / 2; x.save(); x.translate(X, y); for (const [c, o] of [[dk, 2.5], [gold, 0]]) { x.strokeStyle = c; x.lineWidth = 7; x.lineJoin = 'miter'; x.beginPath(); const s = 1; const P = [[-60, 58], [-60, -58], [52, -58], [52, 34], [-30, 34], [-30, -28], [22, -28], [22, 6], [-4, 6]]; P.forEach(([a, b], k) => k ? x.lineTo(a * s + o, b * s + o) : x.moveTo(a * s + o, b * s + o)); x.stroke(); } x.restore(); } }); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 16; return t; }

// ———— 米饭 ————
// 数据图：f 填好 RGBA，四边能接上；srgb 是颜色图
export const dataTex = (d, w, h, srgb = false, aniso = 8) => { const t = new THREE.DataTexture(d, w, h); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
// 米饭、花生、木板、织纹、油纸、锤纹这几张要现算：另开一条线程先算着（tiles.js）。要用的时候多半已经算好；还没好就先给一张素的，算好了自己填上；线程开不了，就在这里算
const later = (() => { const got = {}, wait = {}, used = new Set(), low = tierOf() === 'low'; let on = false; if (typeof Worker === 'undefined' || typeof document === 'undefined') return { take: () => null, ask: () => false, wait };
  const stop = why => { if (!on) return; on = false; if (Object.keys(wait).length) console.warn('贴图在主线程里算', why); for (const k in wait) { wait[k](MAKE[k](low, k === 'board' ? boardPaint(low) : null)); delete wait[k]; } };
  try { const w = new Worker(globalThis.feastLoad?.tiles || new URL('./tiles.js', import.meta.url), { type: 'module' }); on = true; w.onerror = e => stop(e.message || '线程没开成'); w.onmessage = ({ data: { k, d } }) => { performance.mark('贴图 ' + k + (wait[k] ? ' 晚到' : ' 早到')); if (k === 'bud') stashBuds(d); else if (wait[k]) { wait[k](d); delete wait[k]; } else got[k] = d; }; setTimeout(() => { const paint = boardPaint(low); w.postMessage({ low, paint }, [paint.buffer]); }); setTimeout(() => stop('太久没算完'), 12000); } catch (e) { stop(e.message); }
  return { take: (k, l) => { if (l !== low) return null; const d = got[k]; delete got[k]; if (d) used.add(k); return d; }, ask: (k, l) => on && l === low && !used.has(k) && !!used.add(k), wait }; /* ask：等得到吗（每样只算一份，第二次要就在这里算） */
})();
const FLAT = { map: [225, 215, 200, 255], nor: [128, 128, 255, 255], orm: [255, 160, 0, 255] };
function tile(k, low, w, h, make) { // make({ map, nor, orm })：拿数字做贴图
  let d = later.take(k, low); if (d) return make(d); if (!later.ask(k, low)) return make(MAKE[k](low, k === 'board' ? boardPaint(low) : null));
  d = { w, h }; for (const q in FLAT) { const a = d[q] = new Uint8Array(w * h * 4); for (let i = 0; i < a.length; i++) a[i] = FLAT[q][i & 3]; } const T = make(d), all = Object.values(T); later.wait[k] = e => { for (const t of all) for (const q in FLAT) if (t.image.data === d[q]) { t.image.data = e[q]; t.needsUpdate = true; break; } }; return T;
}
const three = (d, aniso) => ({ map: dataTex(d.map, d.w, d.h, true, aniso), normalMap: dataTex(d.nor, d.w, d.h, false, aniso), roughnessMap: dataTex(d.orm, d.w, d.h, false, aniso) });
// 一层层压着的米粒，从正上方看下去的一小块（边长 GRAIN.T）：先算谁高谁低，再从高低得出凹凸、缝里的暗、颜色。加载时现算，不用下载
export { GRAIN, fbm };
export const riceTile = N => tile('rice', N === 512, N, N, d => three(d));
// 一粒饭：两头尖一点、中间鼓、微微弯。长边沿 Y，+Z 是朝天的一面，朝下的一面暗。近、中、远三套
export function grainGeo(low) {
  const { L, W } = GRAIN, one = (nr, ns) => { const P = [], N = [], U = [], I = [], V = (x, y, z, n, u, v) => { P.push(x, y, z); N.push(...n); U.push(u, v); }, r = t => W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 3.6)), 0.52) * (1 - 0.1 * t), arch = t => 0.008 * (1 - t * t);
    for (let j = 0; j <= nr; j++) { const t = -Math.cos(j / nr * Math.PI) * (nr > 2 ? 1 : 1), q = r(t), e = 0.02, sl = j === 0 ? 9 : j === nr ? -9 : (r(Math.min(1, t + e)) - r(Math.max(-1, t - e))) / (2 * e * L / 2); for (let i = 0; i <= ns; i++) { const a = i / ns * TAU, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(1, sl); { const k = s / l + 0.55, m = Math.hypot(c / l, sl / l, k); V(q * c, t * L / 2, q * s * 0.86 + arch(t), [c / l / m, -sl / l / m, k / m], i / ns, j / nr); } /* 法线往天上偏一点：光在米粒里散开，底下不死黑，一团饭才是软的 */ } }
    for (let j = 0; j < nr; j++) for (let i = 0; i < ns; i++) { const a = j * (ns + 1) + i, b = a + ns + 1; if (j) I.push(a, b, a + 1); if (j < nr - 1) I.push(a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; };
  return low ? levels([one(4, 5), one(3, 4), one(2, 4)], L, [0.05, 0.022]) : levels([one(6, 7), one(4, 5), one(2, 4)], L, [0.062, 0.028]);
}
export function grainTile() { const w = 32, h = 16, c = new Uint8Array(w * h * 4), n = new Uint8Array(w * h * 4), o = new Uint8Array(w * h * 4); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = (j * w + i) * 4, up = Math.sin((i + 0.5) / w * TAU), t = Math.abs((j + 0.5) / h * 2 - 1) ** 3, d = Math.max(0, -up * 0.9 + 0.12), a = 1 - 0.6 * Math.min(1, d) * (1 - t); c.set([250 - 12 * t, (251 - 17 * t) * (1 - 0.1 * d), (250 - 27 * t) * (1 - 0.2 * d), 255], p); n.set([128, 128, 255, 255], p); o.set([255 * a, 255 * 0.36, 255 * (up > -0.2 ? 1 : 0.3), 255], p); } return { map: dataTex(c, w, h, true, 1), normalMap: dataTex(n, w, h, false, 1), roughnessMap: dataTex(o, w, h, false, 1) }; }

// ———— 花生、老鼠夹 ————
// 从一张高低图得出法线（四边接着算，k：一格多陡），再配颜色和遮挡/粗糙。f(u, v) → [高低, r, g, b, 遮挡, 粗糙, 油光]，颜色 0–255
export function reliefTex(w, h, f, kx, ky = kx, aniso = 8) { return three(relief(w, h, f, kx, ky), aniso); }
// 花生壳：竖着的棱、横着连起来的网、中间一个个小坑。u 绕一圈，v 从头到尾
const NUT = { r: t => { const s = Math.sin(Math.PI * Math.min(1, Math.max(0, t))), e = Math.pow(s, 0.5); return e * (0.118 + 0.012 * Math.cos((t - 0.24) * 9) - 0.036 * Math.exp(-(((t - 0.53) / 0.13) ** 2))); }, L: 0.5 };
export const peanutTex = low => tile('peanut', !!low, low ? 256 : 512, low ? 256 : 512, d => three(d));
export function peanutGeo(low) { const one = (nv, nu, deep) => { const P = [], U = [], I = []; for (let j = 0; j <= nv; j++) { const t = j / nv, v = 0.5 - 0.5 * Math.cos(t * Math.PI); for (let i = 0; i <= nu; i++) { const u = i / nu, a = u * TAU, r = NUT.r(v) + (deep ? 0.004 * Math.pow(0.5 + 0.5 * Math.cos((u * 12 + 0.5 * Math.sin(v * 9)) * TAU), 2) * Math.sin(Math.PI * v) : 0), bend = 0.03 * Math.sin(Math.PI * v); P.push(Math.cos(a) * r + bend, (v - 0.5) * NUT.L + (v < 0.03 ? -0.012 : 0), Math.sin(a) * r * 0.94); U.push(u, v); } } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; if (j) I.push(a, b, a + 1); if (j < nv - 1) I.push(a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); { const N = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } for (let i = 0; i <= nu; i++) { N.setXYZ(i, 0, -1, 0); N.setXYZ(nv * (nu + 1) + i, 0, 1, 0); } } return g; }; return low ? levels([one(16, 14), one(10, 9), one(7, 6)], NUT.L, [0.2, 0.09]) : levels([one(40, 44, true), one(18, 16), one(9, 8)], NUT.L, [0.16, 0.06]); }
// 铜火锅外壁的花纹（stage.js 的 shell）：R、G 敲出来的坑（一张 12×12 个坑，法线的横竖两个分量），B 一个回纹的高低，A 一块块深浅。四边都接得上
let SHT = null; export const shellTex = low => SHT ??= tile('shell', !!low, low ? 256 : 512, low ? 256 : 512, d => ({ t: dataTex(d.map, d.w, d.h, false, low ? 4 : 8) })).t;
// 旧夹板的红漆只留双框和反白鼠头。木板会倒过来、也会被铁丝挡住，不印小字。
export function boardPaint(low) {
  const W = low ? 256 : 512, H = low ? 448 : 896, k = W / 512, pt = document.createElement('canvas'); pt.width = W; pt.height = H; const y = pt.getContext('2d', { willReadFrequently: true }); y.scale(k, k);
  const dot = (x, z, r) => { y.beginPath(); y.arc(x, z, r, 0, TAU); y.fill(); };
  y.strokeStyle = y.fillStyle = '#fff'; y.lineWidth = 15; y.strokeRect(24, 24, 464, 848); y.lineWidth = 4; y.strokeRect(44, 44, 424, 808);
  dot(256, 222, 142); y.globalCompositeOperation = 'destination-out'; y.lineWidth = 6; y.beginPath(); y.arc(256, 222, 126, 0, TAU); y.stroke();
  for (const x of [195, 317]) dot(x, 181, 44);
  y.beginPath(); y.moveTo(256, 318); y.bezierCurveTo(106, 243, 199, 162, 256, 173); y.bezierCurveTo(313, 162, 406, 243, 256, 318); y.fill();
  y.globalCompositeOperation = 'source-over'; for (const x of [220, 292]) dot(x, 231, 12); dot(256, 296, 13);
  return y.getImageData(0, 0, W, H).data;
}
export const boardTex = low => tile('board', !!low, low ? 256 : 512, low ? 448 : 896, d => three(d));
// 旧铁：磨亮的灰铁，一块一块的锈。锈的地方不反光。横的 1 = 0.25 大
export function ironTex() { return reliefTex(128, 128, (u, v) => { const n = fbm(u, v, 4, 4, 4), f = fbm(u, v, 24, 24, 2), r = step01(0.50, 0.62, n + 0.16 * (f - 0.5)), g = 0.92 + 0.16 * (f - 0.5); return [r * (0.4 + f), 196 * g + (122 * (0.6 + 0.7 * f) - 196 * g) * r, 192 * g + (58 * (0.6 + 0.7 * f) - 192 * g) * r, 186 * g + (24 * (0.6 + 0.6 * f) - 186 * g) * r, 1, 0.30 + 0.55 * r + 0.1 * f, 0.95 - 0.8 * r]; }, 0.8, 0.8, 4); }
// 一根弯的铁丝：点列（折角处自动弯圆），粗细 r。长短按点来，贴图按长度铺
export function wire(P, r, seg, rad, bend = 0) { const Q = []; if (bend) P.forEach((p, i) => { if (!i || i === P.length - 1) { Q.push(p); return; } const a = P[i - 1], b = P[i + 1], f = (q, l = Math.hypot(...q.map((v, k) => v - p[k]))) => q.map((v, k) => p[k] + (v - p[k]) / l * Math.min(bend, l * 0.45)); const A = f(a), B = f(b), m = p.map((v, k) => (A[k] + B[k]) / 4 + v / 2); Q.push(A, m, B); }); else Q.push(...P); const c = new THREE.CatmullRomCurve3(Q.map(p => new THREE.Vector3(...p)), false, 'centripetal'), g = new THREE.TubeGeometry(c, seg, r, rad), L = c.getLength(), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 0.5, u.getX(i) * L * 4); return g; }
// 夹子上不动的铁件（一份）、弓（绕弹簧轴转）、压弓的细杆、踏板。w、l 木板半宽半长；弓的轴在 z = 0、高 0.14
export function trapIron(low, w, l) {
  const S = low ? 6 : 9, coil = s => { const n = low ? 5 : 6, P = []; for (let i = 0; i <= n * 10; i++) { const t = i / (n * 10), a = t * n * TAU; P.push([s * (0.115 + 0.15 * t), 0.158 + Math.cos(a) * 0.052, Math.sin(a) * 0.052]); } P.unshift([s * 0.115, 0.115, -0.2], [s * 0.115, 0.112, -0.06]); return wire(P, 0.0135, low ? 44 : 110, low ? 4 : 6); }, staple = (x, z, h = 0.2, d = 0.03) => wire([[x - d, 0.09, z], [x - d, h, z], [x + d, h, z], [x + d, 0.09, z]], 0.013, low ? 8 : 14, low ? 4 : 6, 0.03), nail = (x, z) => new THREE.SphereGeometry(0.024, low ? 6 : 10, low ? 3 : 5, 0, TAU, 0, Math.PI / 2).scale(1, 0.6, 1).translate(x, 0.1, z), plate = new THREE.BoxGeometry(0.6, 0.012, 0.13).translate(0, 0.106, 0);
  const fix = mergeGeometries([coil(1), coil(-1), wire([[-0.33, 0.158, 0], [0.33, 0.158, 0]], 0.015, 1, S), staple(-0.3, 0, 0.19), staple(0.3, 0, 0.19), staple(0, 0, 0.2), staple(0, -l + 0.07, 0.17, 0.035), nail(-0.26, 0.045), nail(0.26, 0.045), nail(-0.26, -0.045), nail(0.26, -0.045), plate].map(g => g.index ? g : g));
  const bw = 0.355, bl = 0.585, bow = wire([[-0.05, 0.018, 0.0], [-bw, 0.018, 0.0], [-bw, 0, -bl], [bw, 0, -bl], [bw, 0.018, 0.0], [0.05, 0.018, 0.0]], 0.0235, low ? 26 : 64, low ? 5 : 9, 0.075);
  const bar = wire([[-0.03, 0, 0], [0.03, 0, 0], [0.022, 0.05, 0.1], [0, 0.075, 0.45], [0, 0.03, 0.86]], 0.0115, low ? 10 : 22, low ? 4 : 6, 0.03); // 轴在 (0, 0.15, -l + 0.07)，压在弓上面，另一头勾着踏板
  const pw = 0.2, ped = new THREE.BoxGeometry(pw * 2, 0.012, 0.34, low ? 4 : 10, 1, low ? 4 : 8); { const p = ped.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / pw, z = p.getZ(i) / 0.17; p.setY(i, p.getY(i) + 0.028 * Math.max(0, Math.abs(x) - 0.72) / 0.28 + 0.03 * Math.max(0, z - 0.6) / 0.4 + (z < -0.8 ? 0.05 : 0)); if (z < -0.6) p.setX(i, p.getX(i) * 0.45); } const u = ped.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * 2.2, p.getZ(i) * 2.2); ped.computeVertexNormals(); }
  return { fix, bow, bar, ped };
}
// 木板：四边磨圆、缺了几个小口。上面一张图，侧面也从图上接下去
export function boardGeo(low, w, l) { const n = low ? 6 : 22, m = low ? 10 : 38, P = [], U = [], I = [], rnd = rng(12), ring = (d, y, inn) => { const L = []; for (let i = 0; i < n; i++) L.push([-w + 2 * w * i / n, -l]); for (let i = 0; i < m; i++) L.push([w, -l + 2 * l * i / m]); for (let i = 0; i < n; i++) L.push([w - 2 * w * i / n, l]); for (let i = 0; i < m; i++) L.push([-w, l - 2 * l * i / m]); return L.map(([x, z]) => { const q = 0.6 + 0.8 * Math.abs(Math.sin(x * 31 + z * 17) * Math.cos(x * 13 - z * 23)); const k = d * q; return [Math.max(-w + k, Math.min(w - k, x)), y, Math.max(-l + k, Math.min(l - k, z)), inn]; }); }, R = [ring(0.004, 0, 0.004), ring(0, 0.012, 0.01), ring(0, 0.082, 0.05), ring(0.006, 0.096, 0.02), ring(0.018, 0.1, 0)], N = 2 * n + 2 * m; for (const r of R) for (const [x, y, z, e] of r) { P.push(x, y, z); const out = Math.max(0, 0.1 - y) * 1.0; U.push(Math.max(0.004, Math.min(0.996, (x + w) / (2 * w) - Math.sign(x) * (Math.abs(x) > w - 0.02 ? out : 0))), Math.max(0.003, Math.min(0.997, (z + l) / (2 * l) - Math.sign(z) * (Math.abs(z) > l - 0.02 ? out * 0.6 : 0)))); void e; }
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < N; i++) { const a = k * N + i, b = k * N + (i + 1) % N, c = a + N, d = b + N; I.push(a, c, b, b, c, d); } const c0 = P.length / 3, o = (R.length - 1) * N; P.push(0, 0.1, 0); U.push(0.5, 0.5); for (let i = 0; i < N; i++) I.push(o + i, c0, o + (i + 1) % N); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); void rnd; return g; }

// ———— 红绸带 ————
// 织锦的一格（横着是整条带子的宽，竖着能接）：两道织金的边，中间暗纹的四瓣花，金线勾边。蓝 = 金线（当金属）
export function silkTex(low) { const n = low ? 128 : 256, ros = (x, y) => { const r = Math.hypot(x, y), a = Math.atan2(y, x), p = 0.15 * (0.60 + 0.40 * Math.abs(Math.cos(2 * a)) ** 0.7); return [r - p, r]; }; return reliefTex(n, n, (u, v) => { const x = u - 0.5, y = v - 0.5, e = Math.abs(x), yy = y - Math.round(y - 0.5) - 0.5, [d1, r1] = ros(x, y), [d2, r2] = ros(e - 0.30, yy), d = Math.min(d1, d2), r = Math.min(r1, r2), in0 = e < 0.35 ? 1 : 0, bead = step01(0.026, 0.018, Math.hypot(e - 0.394, (((v * 12) % 1) - 0.5) / 12)), band = Math.max(step01(0.425, 0.432, e) * step01(0.482, 0.474, e), step01(0.356, 0.361, e) * step01(0.373, 0.368, e), bead), line = in0 * Math.max(step01(0.012, 0.006, Math.abs(d)), step01(0.034, 0.028, r) ), fill = in0 * step01(0.0, -0.008, d), g = Math.max(band, line), th = Math.sin(v * n * Math.PI * 0.5) * 0.5 + 0.5, k = 0.98 + 0.02 * th + 0.12 * fill; return [g * 0.8 + fill * 0.25 + 0.03 * th, (214 * k) * (1 - g) + 232 * g, (20 + 16 * fill) * (1 - g) + 172 * g, (18 + 10 * fill) * (1 - g) + 74 * g, 1, 0.40 - 0.13 * fill - 0.06 * g, g * 0.4]; }, 1.1, 1.1, 16); }
// 一条软带子：P 是一串节点 [x, y, z]（从上到下），算出一张带纵褶的面。每帧改位置，不重建
export class Silk {
  constructor(low, len, W) { this.nu = low ? 10 : 18; this.nv = low ? 40 : 84; this.len = len; this.W = W; const { nu, nv } = this, g = this.g = new THREE.BufferGeometry(), I = [], U = [], n = (nu + 1) * (nv + 1); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, c = Math.abs(s - 0.5) * 2, v = j / nv * (1 - 0.055 * (1 - c)); U.push(s, v * len / W); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); const full = I.length, a3 = low ? 1 : 3; if (!low) for (let j = 0; j < nv; j += 4) for (let i = 0; i < nu; i += a3) { const a = j * (nu + 1) + i, b = a + 4 * (nu + 1); I.push(a, b, a + a3, a + a3, b, b + a3); } g.setIndex(I); this.far = f => { if (!low) g.setDrawRange(f ? full : 0, f ? I.length - full : full); }; this.far(false); this.tip = [[0, 0, 0], [0, 0, 0]]; } // far：隔着大半张桌子就只画十二分之一的面
  // wide(u)：这里收到多窄（0–1）；deep(u)：褶多深；turn(u)：拧多少；ph：褶在慢慢挪
  set(P, wide, deep, turn, ph) {
    const { nu, nv, W } = this, q = this.g.attributes.position, col = this.g.attributes.color, m = P.length - 1, at = (u, o) => { const f = Math.min(m - 1e-4, Math.max(0, u * m)), i = Math.floor(f), t = f - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(m, i + 2)]; for (let k = 0; k < 3; k++) o[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); return o; }, A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], N = [0, 0, 0], X = [0, 0, 0];
    const fr = u => { at(u, C); at(u - 0.012, A); at(u + 0.012, B); let x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const h = 1 - Math.abs(y), ny = h, nz = 1 - h; X[0] = -(y * nz - z * ny); X[1] = -(-x * nz); X[2] = -(x * ny); l = Math.hypot(...X) || 1; for (let k = 0; k < 3; k++) X[k] /= l; N[0] = X[1] * z - X[2] * y; N[1] = X[2] * x - X[0] * z; N[2] = X[0] * y - X[1] * x; const a = turn(u), c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const p = X[k], r = N[k]; X[k] = p * c + r * s; N[k] = r * c - p * s; } };
    // 每一行只算一次方向；绸尾被衔住时收拢纵褶和燕尾缺口，中心贴合嘴边的节点
    for (let j = 0; j <= nv; j++) { const v = j / nv, u0 = v; fr(u0); const w = W * wide(u0), d = deep(u0) * step01(.02, .55, w / W), back = .055 * v * this.len * step01(.24, .85, w / W); const T = [N[1] * X[2] - N[2] * X[1], N[2] * X[0] - N[0] * X[2], N[0] * X[1] - N[1] * X[0]]; for (let i = 0; i <= nu; i++) { const s = i / nu - 0.5, c = 1 - Math.abs(s) * 2, f = Math.cos((s * 2.1 + 0.16 * Math.sin(v * 5 + ph)) * 6.283) * 0.62 + Math.cos((s * 3.9 - v * 1.1 + 0.3 + ph * 0.05) * 6.283) * 0.38, o = d * f, k = j * (nu + 1) + i, x = s * w + d * 0.22 * Math.sin((s * 4.2 + v) * 6.283), b = -back * c, sh = Math.max(0.3, 1 + (f * 0.62 - 0.12) * Math.min(1, d / 0.05) - 0.10 * (1 - c)); col.setXYZ(k, sh, sh * (0.72 + 0.28 * sh), sh * (0.72 + 0.28 * sh)); q.setXYZ(k, C[0] + X[0] * x + N[0] * o + T[0] * b, C[1] + X[1] * x + N[1] * o + T[1] * b, C[2] + X[2] * x + N[2] * o + T[2] * b); } }
    for (const e of [0, 1]) { const k = nv * (nu + 1) + e * nu; this.tip[e] = [q.getX(k), q.getY(k), q.getZ(k)]; } q.needsUpdate = col.needsUpdate = true; this.g.computeVertexNormals();
  }
}
// 小金穗子：一颗珠子、一圈箍、一把丝
export function tasselGeo(low) { const L = [new THREE.SphereGeometry(0.026, 8, 6), new THREE.CylinderGeometry(0.017, 0.021, 0.022, 8, 1).translate(0, -0.032, 0)], n = low ? 9 : 22, r = rng(9); for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * 0.2, k = 0.5 + 0.5 * r(), l = 0.15 + 0.02 * r(), g = new THREE.CylinderGeometry(0.004, 0.0034, l, 3, 1, true); g.translate(0, -l / 2, 0); g.rotateZ(0.13 * k); g.rotateY(a); g.translate(Math.cos(a) * 0.011 * k, -0.042, -Math.sin(a) * 0.011 * k); L.push(g); } return mergeGeometries(L); }

// ———— 蒸笼街 ————
// 垫纸是一张裁成方的油纸，四角剪掉，平铺在竹篾上；有的角留着，顺着笼壁折上来搭到外面。尺寸都拿蒸笼半径当 1。纸硬，折处是折线，不跟着笼子弯
const SIDE = 0.78, CUT = 0.862, HALF = (SIDE * Math.SQRT2 - CUT); // 方纸半边长；剪掉角以后那条边离中心多远、半条有多长
const grid = (nj, ni, f, tip = false) => { const P = [], U = [], I = []; for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) { const q = f(j, tip && j === nj ? ni / 2 : i); P.push(q[0], q[1], q[2]); U.push(q[3], q[4]); if (tip && j === nj) break; } for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const a = j * (ni + 1) + i, b = a + ni + 1; if (tip && j === nj - 1) I.push(a, b - i, a + 1); else I.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };
// 一个纸角：PR 从里到外 [离中心, 高低]；tip 尖角每长 1 收窄多少；half 最宽半边；skew 尖头歪多少；lift 一边翘多少
function corner(PR, tip, half, skew, lift, ni) { const S = [0]; for (let j = 1; j < PR.length; j++) S.push(S[j - 1] + Math.hypot(PR[j][0] - PR[j - 1][0], PR[j][1] - PR[j - 1][1])); const L = S[S.length - 1]; return grid(PR.length - 1, ni, (j, i) => { const s = i / ni * 2 - 1, w = Math.min(half, (L - S[j]) * tip), out = Math.max(0, S[j] - L * 0.62) / (L * 0.38), x = s * w + skew * out * out, r = PR[j][0], in_ = r < 0.98, a = x / r, up = lift * out * (0.5 + 0.5 * s); return [in_ ? Math.sin(a) * r : x, PR[j][1] + up * 0.5, (in_ ? Math.cos(a) * r : r) + up, 0.5 + x * 0.5, 0.5 + (CUT + S[j]) * 0.5]; }); }
const OVER = [[0.862, -0.243], [0.908, -0.222], [0.920, -0.024], [0.927, 0.004], [0.940, 0.013], [0.994, 0.014], [1.013, 0.007], [1.021, -0.012]]; // 笼子内壁 0.922–0.936、外壁 0.998、竹箍 1.016
export const paperFlap = (low, k) => corner(k ? [...OVER, [1.040, -0.070], [1.066, -0.140]] : [...OVER, [1.034, -0.090], [1.046, -0.172], [1.066, -0.224]], k ? 1.10 : 0.86, HALF, k ? -0.045 : 0.03, k ? 0.045 : 0.02, low ? 2 : 4);
export const seamFlap = (low, k) => corner(k ? [[0.94, 0.003], [1.0, 0.004], [1.04, 0], [1.085, -0.022], [1.105, -0.055]] : [[0.94, 0.003], [1.0, 0.004], [1.03, -0.003], [1.052, -0.040], [1.062, -0.095]], k ? 1.2 : 0.9, 0.3, k ? 0.03 : -0.02, 0.012, low ? 2 : 3);
export function linerGeo(low) { const A = [], n = low ? [2, 1] : [5, 3], V = []; for (let q = 0; q < 4; q++) { const c = q * Math.PI / 2, t = Math.atan2(HALF, CUT); V.push(c - t, c + t); } for (let q = 0; q < 8; q++) { const a = V[q], b = V[(q + 1) % 8] + (q === 7 ? TAU : 0), m = q % 2 ? n[0] : n[1]; for (let i = 0; i < m; i++) A.push([a, b, i / m]); }
  const B = A.map(([a, b, t]) => { const D = CUT / Math.cos(Math.atan2(HALF, CUT)); return [(Math.sin(a) * (1 - t) + Math.sin(b) * t) * D, (Math.cos(a) * (1 - t) + Math.cos(b) * t) * D]; }), R = low ? [0, 0.7, 1] : [0, 0.5, 0.82, 1]; return grid(R.length - 1, B.length, (j, i) => { const [x, z] = B[i % B.length], k = R[j], r = Math.hypot(x, z), w = Math.max(0, Math.sin(Math.atan2(x, z) * 3 + 1.3)); return [x * k, 0.004 + (j === R.length - 1 ? 0.016 * w + (r > 0.85 ? 0.004 : 0) : 0.002 * k), z * k, 0.5 + x * k * 0.5, 0.5 + z * k * 0.5]; }); }
// 油纸：薄、发白、微透，打着一排排小孔；折过的地方是细而直的硬折线
export const paperTex = low => tile('paper', !!low, low ? 256 : 512, low ? 256 : 512, d => three(d));
// 一整片白菜叶：叶根在笼子里，顺着笼壁上来，翻过笼沿垂在外面。沿着走多远 t、横着 s；边只往外卷，不往竹子里钻
const LEAF = new THREE.SplineCurve([[0.790, -0.222], [0.880, -0.196], [0.908, -0.110], [0.918, -0.026], [0.940, 0.018], [0.985, 0.024], [1.018, 0.008], [1.036, -0.036], [1.047, -0.105], [1.058, -0.200], [1.071, -0.300], [1.088, -0.400]].map(p => new THREE.Vector2(...p))), LK = [[0.80, 0.27, 0.05, 1.0], [0.92, 0.34, -0.10, 0.7], [0.70, 0.21, 0.13, 1.1], [0.86, 0.25, -0.17, 1.1]]; // [垂到哪里, 半宽, 歪多少, 边卷多少]
export const leafFlap = (low, k) => {
  const [end, wide, skew, curl] = LK[k], nj = low ? 11 : 30, ni = low ? 6 : 14;
  const over = [0, 0.17, 0.31, 0.37, 0.43, 0.49, 0.57]; // 低档的折点集中在笼沿
  const row = j => !low ? 1 - (1 - j / nj) ** 1.45 : j < 7 ? over[j] / end : 1 - (1 - 0.57 / end) * (1 - (j - 6) / (nj - 6)) ** 1.6;
  const r = rng(71 + k), q = [r() * 6, r() * 6, r() * 6]; LEAF.arcLengthDivisions = 60;
  return grid(nj, ni, (j, i) => {
    const t = row(j), s = i / ni * 2 - 1, e = Math.abs(s), p = LEAF.getPointAt(t * end), T = LEAF.getTangentAt(t * end);
    const sh = t < .56 ? .30 + .70 * step01(0, .56, t) : Math.sqrt(Math.max(0, 1 - ((t - .56) / (1 - .56)) ** 2));
    const w = wide * sh * (1 + .07 * Math.sin(t * 13 + q[0] + (s > 0 ? 2 : 0)) * step01(.2, .5, t)), x = s * w + skew * t * t;
    // 横卷和脉梗随叶宽收细，叶尖各列落到同一点。整片上翘的弧度另算。
    const edge = (.012 + .050 * step01(.4, 1, t)) * e ** 3 + .020 * step01(.35, .8, t) * e * e * (1 + Math.sin(t * 24 + (s > 0 ? q[1] : q[2])));
    const rib = .010 * (1 - step01(0, .22, e)) * (1 - .7 * t);
    const d = (curl * edge + rib) * sh + .064 * curl * step01(.72, 1, t) ** 2;
    const R = p.x - T.y * d + s * w * .32 * step01(.64, 1, t), a = x / Math.max(.86, R); return [Math.sin(a) * R, p.y + T.x * d, Math.cos(a) * R, s * .5 + .5, t];
  }, true);
};
// 蒸软的白菜叶：u 横着，v 从叶根到叶尖。白的大梗、分出去的细脉，越到边上越绿
export const leafTex = low => reliefTex(low ? 64 : 128, low ? 128 : 256, (u, v) => { const x = Math.abs(u - 0.5) * 2, rib = step01(0.26 * (1 - v) + 0.05, 0.10 * (1 - v) + 0.01, x), q = v * 8 - x * 3.4 + (u > 0.5 ? 0.45 : 0), vein = step01(0.16, 0.03, Math.abs(q - Math.round(q)) * (0.5 + x)) * (1 - 0.6 * x), f = fbm(u, v, 12, 18, 3), n = fbm(u, v, 40, 60, 2), g = Math.min(1, Math.max(0, 0.30 * v + 0.72 * x * (0.4 + 0.6 * v) + 0.5 * (f - 0.5))), w = Math.max(rib, vein * 0.6), C = [206 - 122 * g, 212 - 76 * g, 138 - 100 * g].map((c, k) => (c * (0.94 + 0.12 * n)) * (1 - w) + [240, 240, 214][k] * w); return [w * 1.1 + f * 0.7 + n * 0.25, ...C, 1 - 0.3 * (1 - f) * (1 - w), 0.34 + 0.1 * n, 0]; }, 1.7);
// 红纸签和幡：竖着两个字「御膳」
export const yuTex = (w, h, banner) => canvas(w, h, x => { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, banner ? '#c01c18' : '#d8261c'); g.addColorStop(1, banner ? '#a01212' : '#bb1a14'); x.fillStyle = g; x.fillRect(0, 0, w, h); const r = rng(5); for (let i = 0; i < 260; i++) { x.fillStyle = r() < 0.5 ? 'rgba(255,190,120,.05)' : 'rgba(60,0,0,.07)'; x.fillRect(r() * w, r() * h, w * (0.02 + r() * 0.1), 1 + r() * 2); } x.strokeStyle = '#e8b64e'; x.lineWidth = w * 0.03; x.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14); x.lineWidth = w * 0.01; x.strokeRect(w * 0.12, w * 0.12, w * 0.76, h - w * 0.24); x.fillStyle = banner ? '#f3c764' : '#1c0a06'; x.font = `700 ${w * 0.62}px "Kaiti SC", "STKaiti", "KaiTi", "Songti SC", serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; const hh = banner ? h * 0.80 : h; x.fillText('御', w / 2, hh * 0.31); x.fillText('膳', w / 2, hh * 0.70); });
export { levels };
export const lite = (g, f) => { g.userData.lite = f; return g; }; // 玩到一半降档时换成哪个形状（stage.js 的 S.slim 用）
export const near = (f, ...a) => low => low ? f(true, ...a) : lite(levels([f(false, ...a), f(true, ...a)], 2, [0.24]), () => f(true, ...a)); // 近看细的，离远了换成省面的那份（同一个形状）
export function tagGeo(low) { const W = 0.21, H = 0.42, nx = 3, ny = low ? 4 : 10, g = new THREE.PlaneGeometry(W, H, nx, ny), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), v = 0.5 - y / H; p.setZ(i, 1.017 * Math.sqrt(1 - x * x) - 1 + 0.055 * Math.max(0, v - 0.55) ** 1.6 * (1 + 2.2 * x / W) * 3 + 0.003 * Math.sin(v * 14)); } g.computeVertexNormals(); return g; } // 贴在半径 1 的笼壁上，下边一角翘起来
// 街口的三样路标：灯笼、「御膳」幡、纸风车。o 是整个，o.userData.move(t) 每帧动一下
export function lanternSign(low) { const G = new THREE.Group(), bam = new THREE.MeshStandardMaterial({ color: '#a9813c', roughness: 0.6 }), gold = new THREE.MeshStandardMaterial({ color: '#d59a3c', roughness: 0.35, metalness: 0.5 }), N = low ? 14 : 30, prof = []; for (let i = 0; i <= N; i++) { const t = i / N; prof.push(new THREE.Vector2(0.10 + 0.17 * Math.sin(Math.PI * t) ** 0.62 + 0.006 * Math.abs(Math.sin(t * Math.PI * 9)), (t - 0.5) * 0.44)); } const skin = canvas(256, 256, x => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#8c0f08'); g.addColorStop(0.3, '#e8361a'); g.addColorStop(0.55, '#ff7a2c'); g.addColorStop(0.78, '#e02f16'); g.addColorStop(1, '#7c0c06'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.fillStyle = 'rgba(70,0,0,.35)'; for (let i = 0; i < 9; i++) x.fillRect(0, 256 * i / 9 + 12, 256, 3); x.fillStyle = '#ffd98a'; x.font = '700 92px "Kaiti SC","STKaiti","Songti SC",serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const u of [64, 192]) { x.save(); x.translate(u, 130); x.scale(0.62, 1); x.fillText('食', 0, 0); x.restore(); } });
  const sw = new THREE.Group(), body = new THREE.Mesh(new THREE.LatheGeometry(prof, low ? 16 : 36), new THREE.MeshStandardMaterial({ map: skin, emissive: '#ffffff', emissiveMap: skin, emissiveIntensity: 1.15, roughness: 0.7 })); body.rotation.y = -Math.PI / 2 + 0.25; sw.add(body); const caps = mergeGeometries([0.235, -0.235].map(y => new THREE.CylinderGeometry(0.115, 0.115, 0.04, low ? 12 : 24).translate(0, y, 0)).concat([new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4).translate(0, 0.35, 0)])); sw.add(new THREE.Mesh(caps, gold)); const ts = new THREE.Mesh(tasselGeo(low).scale(1.5, 1.5, 1.5).translate(0, -0.28, 0), new THREE.MeshStandardMaterial({ color: '#d8341c', roughness: 0.6, emissive: '#5a0c04' })); sw.add(ts); sw.children.forEach(m => m.position.y = -0.45);
  const pole = new THREE.Mesh(wire([[0, -1.1, 0], [0, 0.2, 0], [0.02, 0.75, 0.02], [0.18, 1.12, 0.10], [0.46, 1.18, 0.22]], 0.019, low ? 16 : 36, low ? 5 : 8), bam); sw.position.set(0.45, 1.18, 0.215); G.add(pole, sw); G.userData.move = t => { sw.rotation.set(0.05 * Math.sin(t * 1.1), 0.2 * Math.sin(t * 0.4), 0.07 * Math.sin(t * 0.9 + 1)); }; return G; }
export function bannerSign(low) { const G = new THREE.Group(), bam = new THREE.MeshStandardMaterial({ color: '#a9813c', roughness: 0.6 }), W = 0.56, H = 1.5, tx = yuTex(256, 684, true), g = new THREE.PlaneGeometry(W, H, low ? 6 : 14, low ? 12 : 34), p = g.attributes.position, b0 = []; for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i) / H, x = p.getX(i); p.setY(i, -v * H * (1 + 0) + (v > 0.86 ? (v - 0.86) / 0.14 * 0.17 * (1 - Math.abs(x) / W * 2) : 0)); b0.push([x, p.getY(i), v]); } const cloth = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: 0.75, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.16 })); cloth.position.set(0.30, 1.92, 0.03); const rods = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.02, 0.026, 3.3, low ? 6 : 10).translate(0, 0.45, 0), new THREE.CylinderGeometry(0.014, 0.014, 0.72, 6).rotateZ(Math.PI / 2).translate(0.28, 1.93, 0.03), new THREE.SphereGeometry(0.04, 10, 8).translate(0, 2.12, 0)]), bam); G.add(rods, cloth); G.userData.cloth = cloth; G.userData.move = t => { for (let i = 0; i < p.count; i++) { const [x, y, v] = b0[i]; p.setXYZ(i, x * (1 - 0.03 * v), y, 0.045 * v * Math.sin(x * 9 + t * 1.3 - v * 3) + 0.10 * v * v * Math.sin(t * 0.9 - v * 2) + 0.012 * Math.cos(x * 34)); } p.needsUpdate = true; g.computeVertexNormals(); }; G.userData.move(0); return G; }
export function windmillSign(low) { const G = new THREE.Group(), C = ['#e0185e', '#ffc400', '#00a07c', '#1568d8', '#ff5a10', '#8a35c8'], n = 6, P = [], K = [], I = [], c = new THREE.Color(), m = low ? 4 : 9, R = 0.40; for (let b = 0; b < n; b++) { c.set(C[b]); const a0 = b / n * TAU, o = P.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const u = i / m, v = j / m, r = R * (0.06 + 0.94 * u) * (1 - 0.14 * v * u), a = a0 + v * 1.02 * (0.25 + 0.75 * u), z = 0.15 * Math.sin(v * Math.PI * 0.75) * u ** 0.8 * (1 - 0.35 * u) + 0.02; P.push(Math.cos(a) * r, Math.sin(a) * r, z); const l = 0.8 + 0.9 * v; K.push(c.r * l, c.g * l, c.b * l); } for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = o + j * (m + 1) + i, y = x + m + 1; I.push(x, x + 1, y, x + 1, y + 1, y); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); const pm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }), sp = new THREE.Mesh(g, pm), pin = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8).translate(0, 0, 0.05), new THREE.MeshStandardMaterial({ color: '#e2ad48', roughness: 0.3, metalness: 0.5 })), st = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.84, 6).translate(0, -0.41, -0.02), new THREE.MeshStandardMaterial({ color: '#b98d45', roughness: 0.6 })); sp.add(pin); G.add(sp, st); G.userData.move = t => { sp.rotation.z = -(t * 1.5 + 0.9 * Math.sin(t * 0.5)); }; return G; }

// ———— 材质 ————
export function makeMats(tier) {
  const hi = tier !== 'low', phy = o => hi ? new THREE.MeshPhysicalMaterial(o) : (({ specularIntensity, clearcoat, clearcoatRoughness, sheen, sheenColor, sheenRoughness, ...p }) => new THREE.MeshStandardMaterial(p))(o);
  const M = {
    por: phy({ color: '#f5f1e9', roughness: 0.24, clearcoat: 0.8, clearcoatRoughness: 0.1, side: THREE.DoubleSide }),
    gold: phy({ color: '#e0ab45', roughness: 0.3, metalness: 0.9 }), lacq: phy({ color: '#a81b14', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1 }),
    broth: brothMat(tier, later.take('oil', !hi)), iron: new THREE.MeshStandardMaterial({ color: '#b9bcc0', roughness: 0.32, metalness: 0.85 }), ember: new THREE.MeshBasicMaterial({ map: emberTex() }),
  };
  M.soup = Object.fromEntries(['red', 'clear', 'veg', 'tea', 'soy', 'chili', 'mustard'].map(k => [k, soupMat(k, tier)])); for (const m of [...Object.values(M), ...Object.values(M.soup)]) if (m.isMaterial) hookMat(m, tier === 'low' ? [64, 24, 11] : [90, 34, 15]); return M; // 画每件以前挑远近
}

// 汤匙没有模型，还是代码捏的。近、中、远三套
export function spoonGeo(tier) {
  const low = tier === 'low', S = low ? [14, 10, 8] : [24, 14, 10]; return levels([0, 1, 2].map(q => { const b = turn([[0, 0.06], [0.36, 0.09], [0.5, 0.3], [0.47, 0.3], [0.33, 0.14], [0, 0.105]], S[q], [13, 9, 6][q], 14, [], !q).scale(1, 1, 1.35), h = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.22, 0.55], [0, 0.42, 1.0], [0, 0.52, 1.7], [0, 0.46, 2.4]].map(p => new THREE.Vector3(...p))), [14, 7, 4][q], 0.1, [8, 6, 4][q]).scale(1.7, 1, 1); return mergeGeometries([b, h]).translate(0, 0, -0.5).scale(0.62, 0.62, 0.62); }), 2, low ? [0.22, 0.1] : [0.2, 0.085]);
}
export { canvas };
