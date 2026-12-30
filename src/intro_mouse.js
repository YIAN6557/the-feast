// 开场的主角：小老鼠。模型和动作就是游戏里那一只（view_mouse.js 的 MouseView），这里只管「第几秒在哪、做什么」。
//   const M = await makeIntroMouse(tier)  → { root, at(t), update(T, off, light), dur, dispose() }
//     at(t)   第 t 秒站在哪：{ x, y, z, yaw, k, … }，只跟 t 有关，所以镜头照着它拍不会抖；转屏、跳到哪一秒都一样
//     update  动作按 1/60 秒一步步算（和游戏一样），再把整只放到 at(t) 那里
// 外面的老鼠比游戏里大（k 倍）：古堡是给人住的，照实际大小在镜头里只剩一个点。进了大厅一边往前跑一边缩小，看着就是跑远了；翻上桌子时正好是游戏里那么大。
// 过桥是快放，机位和脚步同步提速。
// 不滑步：慢的时候用真的步子（脚钉在地上）；跑得比步子快就改成一跳一跳地窜，落地只点一下。
import * as THREE from 'three';
import { MouseView } from './view_mouse.js';
import { STRIDE, RUN, WALK } from './mouse.js';
import { loadMouse } from './assets.js';
import { U, FOG } from './alley.js';

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), bell = x => x <= 0 || x >= 1 ? 0 : Math.sin(x * Math.PI);
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), Y = new THREE.Vector3(0, 1, 0), DT = 1 / 60;
export const FLOOR = -7.5; // 地面多高
const SIZE = [[0, 6.3], [1.7, 6.3], [2.5, 5.3], [5.2, 5.3], [6.9, 4.7], [10.1, 4.7], [11.95, 1.6], [12.3, 1.5], [13.3, 1.05], [13.6, 1]]; // 第几秒放大几倍

// ───────── 走位。一段接一段，前一段的终点就是后一段的起点
//   sit   坐着          stand 站着           leap 一跳（h：最高处比两头连线高多少）
//   dash  窜：沿着几个点一跳一跳地跑，acc、brk 是起步、刹车各占几成        trot 小步跑（脚钉地；keep：不转身，侧着挪、往后退）
//   push  两只手顶着门，脚下打滑       climb 顺着桌布往上爬
export const POST = [-21, 6.12, 780]; // 蹲在哪根柱子上：左边栏杆的石柱顶，桥的外头那一端
export const DOOR = 196.73; // 推门的时候站在哪
// 桥头先让它跑在镜头前。跟桥面一起加速和刹车，最后一步收进停门的位置。
// [秒, 桥面 z]。两点之间用两端的速度接起来，缩短与镜头的距离时也不会突然一顿。
const flight = [
  [1.32, 740], [1.41, 729], [1.52, 704.6], [1.65, 667], [1.90, 551], [2.11, 430],
  [2.30, 346], [2.5, 286], [2.69, 256], [2.87, 236], [3.04, 223], [3.24, 217.6], [3.42, 216],
];
function bridgeRun(u) {
  const [t0, z0] = flight[0], [t1, z1] = flight[flight.length - 1], t = mix(t0, t1, u);
  let i = 1;
  while (i < flight.length - 1 && t > flight[i][0]) i++;
  const [a, z] = flight[i - 1], [b, y] = flight[i];
  const velocity = k => k === 0 ? -74 : k === flight.length - 1 ? 0 :
    (flight[k + 1][1] - flight[k - 1][1]) / (flight[k + 1][0] - flight[k - 1][0]);
  const w = (t - a) / (b - a), d = mix(z, y, w * w * (3 - 2 * w)) +
    w * (1 - w) * (b - a) * ((1 - w) * velocity(i - 1) - w * velocity(i));
  return (z0 - d) / (z0 - z1);
}
export const BEATS = [
  ['sit', 0, .62, { p: POST, yaw: -.04 }],
  ['leap', .62, 1.32, { to: [-9.8, FLOOR, 740], h: 4.2 }],
  ['dash', 1.32, 3.42, { by: [[-9.6, 724], [-8.8, 697], [-6.0, 580], [-3.4, 475], [-.65, 392], [-2.9, 319], [-4.1, 259], [-2.4, 216]], flow: bridgeRun, step: .157, cap: 1.02 }],
  ['stand', 3.42, 3.78, { yaw: 0 }],
  ['dash', 3.78, 4.14, { by: [[-1.2, 206], [0, DOOR]], sill: 1, acc: .25, brk: .3, step: .18 }],
  ['push', 4.14, 4.77, { yaw: 0 }],
  ['leap', 4.77, 5.01, { to: [-2.5, FLOOR, 204.4], h: 2.35, yaw: -.48 }], // 「咚」：吓得往后一蹦
  ['stand', 5.01, 5.34, { yaw: -.68 }],
  ['dash', 5.34, 5.92, { by: [[-.3, 197], [0, 190], [-2.6, 176], [-5.4, 163]], sill: 0, acc: .22, brk: .05, step: .2 }],
  ['dash', 5.92, 6.66, { by: [[-5.6, 157], [-6.25, 150], [-6.5, 146.5]], acc: 0, brk: .5, step: .2 }],
  ['stand', 6.66, 7.16, { yaw: 0 }],
  ['dash', 7.16, 7.62, { by: [[-7.0, 140.4], [-7.5, 136.4], [-9.4, 133.2]], acc: .2, brk: .3, step: .2 }], // 钻进两只坛子中间的凹口
  ['stand', 7.62, 7.98, { yaw: -1.85 }],
  ['trot', 7.98, 8.12, { by: [[-9.85, 132.95]], acc: .3, brk: .4, keep: 1 }], // 猫影转头：往后一缩
  ['stand', 8.12, 8.92, { yaw: -1.85 }],
  ['trot', 8.92, 9.10, { by: [[-8.7, 133.5]], acc: .3, brk: .4, keep: 1 }], // 猫影走了：探出来看一眼
  ['stand', 9.10, 9.24, { yaw: -1.3 }],
  ['dash', 9.24, 9.98, { by: [[-6.6, 131], [-3.6, 119], [-1.4, 106], [-.5, 95.5]], acc: .2, brk: .2, step: .22 }],
  ['stand', 9.98, 10.16, { yaw: 0 }],
  ['dash', 10.16, 12.03, { by: [[-.2, 84], [.6, 70], [.2, 56], [-1.9, 47], [-2.6, 42.2]], acc: .10, brk: .25, step: .24 }],
  ['stand', 12.03, 12.15, { yaw: 0 }],
  ['leap', 12.15, 12.40, { to: [-2.6, -4.55, 40.36], h: 3.35, yaw: 0 }], // 跳上桌布的穗子
  ['climb', 12.40, 13.22, { to: [-2.6, -.5, 40.24] }],
  ['leap', 13.22, 13.46, { to: [-2.7, 0, 39.2], h: .8, yaw: 0, top: 0 }], // 翻过桌沿
  ['dash', 13.46, 14.0, { by: [[-3.1, 37.6], [-3.7, 35.9], [-4.5, 36.0]], acc: .15, brk: .2, step: .18 }], // 钻到茶碗后面；接下来从碗旁冒出来的是游戏里那只（main.js 的 title）
];
const curve = P => { const c = new THREE.CatmullRomCurve3(P.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'); c.arcLengthDivisions = 240; return c; };
// 起步、刹车都是匀加速的路程曲线：u、返回值都是 0–1
const ramp = (a, b) => { const v = 1 / (1 - a / 2 - b / 2); return u => u < a ? v * u * u / (2 * a) : u > 1 - b ? 1 - v * (1 - u) ** 2 / (2 * b) : v * (u - a / 2); };
export function plan(beats = BEATS) {
  const S = []; let p = null, yaw = 0;
  for (const [type, t0, t1, o] of beats) {
    const s = { type, t0, t1, ...o }; if (o.p) p = o.p; s.a = p; s.yaw0 = yaw; if (type === 'climb') { s.b = o.to; s.yaw = yaw; p = s.b; } else
    if (type === 'leap') { s.b = o.to; s.yaw = o.yaw ?? Math.atan2(-(s.b[0] - p[0]), -(s.b[2] - p[2])); yaw = s.yaw; p = s.b; }
    else if (type === 'dash' || type === 'trot') {
      s.c = curve([[p[0], p[2]], ...o.by]); s.len = s.c.getLength(); s.f = o.flow || ramp(o.acc ?? .3, o.brk ?? .3); const n = s.n = type === 'dash' ? Math.max(1, Math.round((t1 - t0) / o.step)) : 0; s.hop = []; for (let i = 0; i < n; i++) s.hop.push((s.f((i + 1) / n) - s.f(i / n)) * s.len);
      const e = o.by[o.by.length - 1], d = s.c.getTangentAt(1); if (!o.keep) yaw = Math.atan2(-d.x, -d.z); p = [e[0], p[1], e[1]];
    } else { if (o.yaw !== undefined) yaw = o.yaw; s.yaw = yaw; }
    s.yaw1 = yaw; S.push(s);
  }
  return S;
}
const size = t => { let i = 1; while (i < SIZE.length - 1 && t > SIZE[i][0]) i++; const a = SIZE[i - 1], b = SIZE[i]; return mix(a[1], b[1], ss(a[0], b[0], t)); };
// 外景石槛横在 z 198.2–202，石顶 -6.65，铜条顶 -6.52。进退都用一次完整的跳跃跨过。
const onSill = z => z >= 198.2 && z <= 202;
const wetStone = z => -.09 * ss(202, 202.45, z) * (1 - ss(205, 206, z));
const PULLS = 5, haul = u => { const n = u * PULLS, i = Math.floor(n); return (i + ss(.12, .8, n - i)) / PULLS; }; // 爬：一把一把往上拽
export function mover(S) {
  const q = new THREE.Vector3(), d = new THREE.Vector3();
  return (t, o = {}) => {
    let s = S[0]; for (const b of S) if (t >= b.t0) s = b; const T = s.t1 - s.t0, u = clamp((t - s.t0) / T); o.s = s; o.u = u; o.air = false; o.vy = 0; o.airT = 0; o.sit = s.type === 'sit'; o.gait = 0; o.y = s.a[1];
    if (s.type === 'sit' || s.type === 'stand' || s.type === 'push') { o.x = s.a[0]; o.z = s.a[2]; o.yaw = s.yaw0 + wrap(s.yaw - s.yaw0) * ss(0, .22, t - s.t0); }
    else if (s.type === 'climb') { const w = haul(u); o.x = mix(s.a[0], s.b[0], w); o.y = mix(s.a[1], s.b[1], w); o.z = mix(s.a[2], s.b[2], w); o.yaw = s.yaw0; }
    else if (s.type === 'leap') { const y0 = s.a[1], y1 = s.b[1], h = s.h, top = y0 + h, r = Math.sqrt(h) / (Math.sqrt(h) + Math.sqrt(top - y1)); /* 上去和下来是同一条抛物线，顶点在 r */ o.x = mix(s.a[0], s.b[0], u); o.z = mix(s.a[2], s.b[2], u); const g = h / (r * r); o.y = top - g * (u - r) ** 2; o.vy = -2 * g * (u - r) / T; o.air = u < 1; o.airT = t - s.t0; o.yaw = s.yaw0 + wrap(s.yaw - s.yaw0) * ss(0, .5, u); }
    else {
      const w = s.f(u); s.c.getPointAt(clamp(w), q); s.c.getTangentAt(clamp(w), d); o.x = q.x; o.z = q.z; o.yaw = s.keep ? s.yaw0 : s.yaw0 + wrap(Math.atan2(-d.x, -d.z) - s.yaw0) * ss(0, .12, t - s.t0);
      if (s.n) { const c = Math.min(s.n - 1, Math.floor(u * s.n)), v = u * s.n - c, L = s.hop[c], T1 = T / s.n, k = .16, a = (v - k) / (1 - k); if (L > 3 && a > 0) { const h = c === s.sill ? 2.25 : Math.min(s.cap ?? 1.7, .35 + .075 * L), D = T1 * (1 - k); o.y += 4 * h * a * (1 - a); o.vy = 4 * h * (1 - 2 * a) / D; o.air = a < 1; o.airT = a * D; } }
    }
    o.y += wetStone(o.z);
    o.k = size(t); return o;
  };
}

// 每一步什么时候落地、落在哪，给声音用：[第几秒, 'paw' 石板上 | 'tap' 桌上 | 'pull' 抓桌布, { p, vol }]
export function footfalls() {
  const S = plan(), at = mover(S), L = [], o = {}, put = (t, n, vol) => { at(t, o); L.push([t, n, { p: [o.x, o.y, o.z], vol }]); };
  for (const s of S) { const T = s.t1 - s.t0, k = s.a[1] > -1 ? 'tap' : 'paw'; if (s.n) for (let i = 0; i < s.n; i++) { const a = s.t0 + T * i / s.n; put(a + .16 * T / s.n, k, .5); put(a + T / s.n - .004, k, 1); } else if (s.type === 'trot') for (let t = s.t0 + .02; t < s.t1; t += .07) put(t, k, .3); else if (s.type === 'climb') for (let i = 0; i < PULLS; i++) put(s.t0 + T * (i + .16) / PULLS, 'pull', 1); else if (s.type === 'leap') put(s.t1 - .004, s.b[1] > -1 ? 'tap' : s.b[1] > -7 ? 'pull' : 'paw', 1.3); }
  return L;
}

// 自己的光：开场的场景里没有真的灯（大厅的灯照不到外面），所以主光、背光、环境光都从这里给，随走到哪慢慢换
const LIGHT = `
uniform vec3 uMA, uMK, uMB, uMKd, uMBd; uniform float uMR;
${FOG}
vec3 mouseLit( vec3 alb, vec3 n, vec3 v, vec3 wp ) { vec3 w = inverseTransformDirection( n, viewMatrix ); float f = pow( 1. - saturate( dot( n, v ) ), 2.4 ), b = saturate( dot( w, uMBd ) * .8 + .2 );
  return extFog( alb * ( uMA * ( .7 + .3 * w.y ) + uMK * saturate( dot( w, uMKd ) * .75 + .25 ) + uMB * b ) + ( uMB * b + uMK * .3 * saturate( dot( w, uMKd ) + .4 ) ) * f * uMR * ( alb * .8 + .05 ), wp ); }`;
// [第几秒, 环境光, 主光颜色, 主光从哪来, 背光颜色, 背光从哪来, 轮廓光]
const LAMP = [
  [0, [.27, .32, .47], [1.5, .72, .28], [-.80, .25, -.30], [1.0, 1.32, 2.1], [-.70, .60, -.70], 3.0], // 桥头：月亮在城堡左边，从左后方勾一圈冷边；旁边那盆火给左边身子一点暖
  [1.7, [.22, .26, .42], [1.2, .60, .26], [-.6, .3, -.4], [.85, 1.1, 1.9], [-.70, .65, -.55], 2.4],
  [2.6, [.10, .15, .28], [1.5, .62, .20], [0, .6, -1], [.42, .62, 1.25], [-.7, .75, .35], 1.5],
  [4.2, [.13, .126, .15], [2.1, 1.14, .46], [-.45, .55, -1], [.67, .66, .89], [.7, .85, .45], 1.6],
  [5.3, [.14, .145, .19], [2.6, 1.32, .53], [.4, .35, -1], [.46, .58, .93], [.45, .75, .8], 1.1],
  [5.75, [.085, .105, .16], [1.7, 1.0, .48], [0, .45, -1], [.17, .245, .46], [-.25, .55, 1], .55], // 进门：背后跟进来一条月光
  [6.25, [.085, .09, .115], [1.4, .84, .44], [.1, .6, -1], [.14, .18, .32], [-.45, .7, .8], .5], // 巷子里：轮廓光压低，别像抠图贴上去的
  [6.7, [.12, .10, .10], [1.3, .78, .45], [.2, .7, -1], [.17, .16, .18], [-.6, .8, .6], .6],
  [7.15, [.15, .12, .11], [1.4, .84, .46], [.5, .7, -.6], [.26, .19, .14], [-.2, .8, .1], .8],
  [7.6, [.30, .23, .20], [1.9, 1.10, .56], [1, .5, .15], [1.3, .72, .32], [.6, .6, -1], 2.6], // 躲在坛子中间：过道里的灯照着脸，尽头那面墙的光勾出耳朵和后背
  [9.2, [.30, .23, .20], [1.9, 1.10, .56], [1, .5, .15], [1.3, .72, .32], [.6, .6, -1], 2.6],
  [10.0, [.22, .16, .12], [3.0, 1.8, .95], [0, .25, -1], [.75, .42, .20], [-.8, .9, .1], 1.4],
  [10.8, [.26, .21, .18], [1.6, 1.0, .58], [0, .5, -1], [.35, .45, .75], [-.6, 1, .3], 1.2],
  [12.0, [.30, .24, .20], [1.5, .95, .58], [-.2, .9, .6], [1.5, .82, .36], [-.35, 1, -.55], 1.8],
  [12.35, [.30, .24, .20], [1.6, 1.0, .60], [-.2, .9, .6], [3.4, 1.85, .80], [-.25, 1, -.75], 3.4], // 爬桌布：桌上的烛火从上面、背后勾一道暖边
  [13.2, [.32, .25, .20], [2.0, 1.25, .70], [.1, .9, -.4], [3.2, 1.75, .76], [-.25, 1, -.75], 3.0],
  [13.7, [.32, .25, .20], [2.0, 1.25, .70], [.1, .9, -.4], [.45, .55, .9], [-.8, 1, .1], 1.4],
];

export async function makeIntroMouse(tier = 'high') {
  const root = new THREE.Group(); root.name = 'intro_mouse'; const rig = new THREE.Group(); root.add(rig); const S = plan(), W = mover(S), at = t => W(t, {});
  const view = new MouseView(rig, await loadMouse(tier)); view.idle.wait = 1e9; // 自己不乱加小动作，都由这里排
  const L = { uMA: { value: new THREE.Color() }, uMK: { value: new THREE.Color() }, uMB: { value: new THREE.Color() }, uMKd: { value: new THREE.Vector3(0, 1, 0) }, uMBd: { value: new THREE.Vector3(0, 1, 0) }, uMR: { value: 1 } };
  for (const o of [view.mesh, view.fur]) {
    o.castShadow = o.receiveShadow = false; const M = o.material, f = M.onBeforeCompile, key = M.customProgramCacheKey(); M.fog = false; M.defines = { ...M.defines, NO_HALL_SUN: '' }; M.customProgramCacheKey = () => key + '-intro';
    M.onBeforeCompile = (s, r) => { f(s, r); Object.assign(s.uniforms, L); s.fragmentShader = s.fragmentShader.replace('#include <lights_pars_begin>', '#include <lights_pars_begin>' + LIGHT).replace('#include <opaque_fragment>', 'outgoingLight = mouseLit( diffuseColor.rgb, normal, normalize( vViewPosition ), ( - vViewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ) );\n#include <opaque_fragment>'); };
  }
  // 毛画几层照它在画面里有多大：这里放大过，要乘上
  { const f = view.fur, N = tier === 'low' ? 5 : 14, U1 = view.U, sz = new THREE.Vector2(), a = new THREE.Vector3(), b = new THREE.Vector3(); f.onBeforeRender = (r, _, c) => { if (!c.isPerspectiveCamera) return; r.getDrawingBufferSize(sz); const px = .62 * rig.scale.y * sz.y / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(.3, a.setFromMatrixPosition(view.m.matrixWorld).distanceTo(b.setFromMatrixPosition(c.matrixWorld)))); U1.uFar.value = 1 - clamp((px - 190) / 260); f.geometry.instanceCount = U1.uN.value = Math.round(Math.min(N, Math.max(Math.min(5, N), px / (tier === 'low' ? 24 : 15)))); }; }
  // 脚下一块软影子
  const sh = (() => { const n = 64, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = (i % n + .5) / n * 2 - 1, y = (Math.floor(i / n) + .5) / n * 2 - 1, r = Math.hypot(x, y); d[i * 4 + 3] = 255 * Math.pow(clamp(1 - r), 1.5); } const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, color: '#000', transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.renderOrder = 3; m.name = 'intro_mouse_shadow'; root.add(m); return m; })();
  // 爬桌布：影子和抓出来的布褶直接画在布上（照着桌布那一片的网格再铺一层，褶子怎么鼓它就怎么鼓）
  const mU = { uAt: { value: new THREE.Vector4(0, 0, 1, 0) }, uH: { value: new THREE.Vector2(.55, .55) } }; let mark = null;
  const attach = scene => { if (mark) return; const P = [], IX = [], v = new THREE.Vector3(); scene.traverse(o => { if (!o.isMesh || o.name !== 'skirt' && o.name !== 'fringe') return; const g = o.geometry, p = g.attributes.position, ix = g.index, mp = new Map(); for (let i = 0; i + 2 < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (!t.every(k => p.getZ(k) > 39.2 && p.getX(k) > -4.4 && p.getX(k) < -.9)) continue; for (const k of t) { if (!mp.has(k)) { mp.set(k, P.length / 3); v.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld); P.push(v.x, v.y, v.z); } IX.push(mp.get(k)); } } }); if (!IX.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(IX); mark = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: mU, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8, vertexShader: 'varying vec2 vQ; uniform vec4 uAt; void main() { vQ = ( position.xy - uAt.xy ) / uAt.z; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: `varying vec2 vQ; uniform vec4 uAt; uniform vec2 uH;
float hold( vec2 d, float s ) { float r = length( d ), a = atan( d.x, d.y ), up = .25 + .75 * smoothstep( -.5, .7, d.y / max( r, .001 ) ); // 布的高低：抓住的地方陷一个窝，从那里往上绷出几道褶
  return .030 * cos( a * 5. + s + r * 4. ) * up * smoothstep( .02, .16, r ) * exp( -r * 3.0 ) - .034 * exp( -r * r / .006 ); }
float high( vec2 q ) { return hold( q - vec2( -.175, uH.x ), -1.3 ) + hold( q - vec2( .175, uH.y ), 1.3 ); }
void main() { vec2 q = vQ - vec2( .02, .19 ); float b = dot( q / vec2( .235, .33 ), q / vec2( .235, .33 ) ), d = .78 * exp( -b * 1.25 ) + .30 * exp( -dot( q - vec2( .03, -.16 ), q - vec2( .03, -.16 ) ) / .12 );
  for ( int i = 0; i < 2; i ++ ) { float s = i == 0 ? -1. : 1.; vec2 f = ( vQ - vec2( s * .10, .015 ) ) / vec2( .075, .045 ); d += .55 * exp( -dot( f, f ) ); vec2 g = vQ - vec2( s * .175, i == 0 ? uH.x : uH.y ); d += .5 * exp( -dot( g, g ) / .004 ); }
  const vec2 L = vec2( -.0045, .0065 ); float k = clamp( ( high( vQ + L ) - high( vQ - L ) ) * -90., -1., 1. ), m = ( 1. - .84 * ( 1. - exp( -d * 1.25 ) ) ) * ( k > 0. ? 1. + k : 1. + .7 * k ); // 烛火从左上来：褶子朝上的一边亮、背着的一边暗
  gl_FragColor = vec4( vec3( .5 * mix( 1., m, uAt.w ) ), 1. ); }` })); mark.frustumCulled = false; mark.renderOrder = 3; mark.name = 'intro_mouse_cloth'; root.add(mark); };
  // 尾巴：蹲在柱子上时从边上垂下去，不躺在半空
  { const soft = view.soft; view.soft = (c, g, x, y0, z, lead) => { const y = view.o.position.y; if (c.grav && G.hang) { view.o.position.y -= G.hang; const f = lead; lead = (t, i) => { f?.(t, i); t.y -= .028 * i * i; }; } soft.call(view, c, g, x, y0, z, lead); view.o.position.y = y; }; }

  const m = { mode: 'play', x: 0, y: 0, z: 0, yaw: 0, phase: 0, speed: 0, still: 0, air: false, vy: 0, airT: 0, s: [0, 0], sq: 0, wob: 0, duck: 0, lit: 0, slide: false, ledge: false, up: 0, cup: null, back: 0, ghost: 0, wish: true, vx: 0, vz: 0 };
  const G = { m, cats: [], win: null, over: null, traps: { snaps: [], lids: [], ball: null }, world: { ground: () => ({ h: m.y }), blocked: () => false, over: () => 99, see: () => true, hit: {}, plats: [], cands: [] }, t: 0, n: 0, hang: 0 };
  const now = {}, prev = {}, here = new THREE.Vector3(), ax = new THREE.Vector3(), lc = [new THREE.Color(), new THREE.Color()]; let sim = null, simT = 0;
  const bend = (n, a, v) => view.bend(n, ax.copy(a).applyQuaternion(view.o.quaternion), v);

  // 一步 1/60 秒。T：开场第几秒；s：从打开页面算起几秒（等人推门的时候 T 不动，s 一直走）
  function step(T, s) {
    W(T, now); if (!prev.s) Object.assign(prev, now);
    const k = now.k, w = now.s, u = T - w.t0;
    // 过桥的距离按快放走。骨架在自己的坐标里按奔跑的步幅解，防止每帧跳过半个单位把耳朵、尾巴和脚都重置。
    const x = (now.x - prev.x) / k, z = (now.z - prev.z) / k, h = Math.hypot(x, z);
    const rate = T >= 3.78 && T < 5.94 ? 6.8 : w.flow ? 8 : Infinity;
    const pace = h > rate * DT ? rate * DT / h : 1;
    const dx = x * pace, dy = (now.y - prev.y) / k, dz = z * pace, d = h * pace, v = d / DT;
    m.x += dx; m.y += dy; m.z += dz; m.yaw = now.yaw; m.air = now.air; m.vy = now.vy / k; m.airT = now.airT; m.speed = v; m.vx = dx / DT; m.vz = dz / DT; m.wish = v > .3; m.slide = now.sit; m.ledge = w.type === 'climb'; m.still = v < .05 && w.type !== 'push' ? m.still + DT : 0; G.hang = now.sit ? 1.1 : 0; G.t += DT; G.n++;
    if (w.type === 'trot' || w.type === 'dash' && !now.air) m.phase += d / mix(STRIDE.walk, STRIDE.run, clamp((v - WALK) / (RUN - WALK)));
    // 弯腰碰到门，前爪和两只脚交给下面的支点，不能把高速冲刺的落地冲量再叠到推门姿势上。
    if (T > 3.90 && T < 5.95) m.vy = Math.max(-1.35, m.vy);
    // 刚看见猫影：耳朵竖起来，身子一缩
    G.cats = T > 6.72 && T < 7.2 ? [{ side: (m.x + 3.5) / 7.4, z: m.z - 9, st: 'look', can: false, sus: 0 }] : [];
    const E = view.sp; if (G.n > 2 && now.s !== prev.s) { if (now.s.type === 'dash') E.duckc.v -= .35; }
    if (T >= THUD && T - DT < THUD) { E.duckc.v += 1.02; E.pitch.v -= 2.2; } // 「咚」的一声：吓得往下一缩、往后一仰
    view.step(G, DT); Object.assign(prev, now); pose(T, s, w, u);
  }
  // 手脚反算：view 里的 reach、leg 只认「老鼠自己的坐标」（没转、没挪），所以先把身子摆回原点，算完再放回去
  const V = () => new THREE.Vector3(), QN = () => new THREE.Quaternion(), LR = [['L', 1], ['R', -1]];
  const local = f => { const o = view.o, t = view.tilt, K = [o, t].map(g => [g.position.clone(), g.quaternion.clone(), g.scale.clone()]), I = t.matrixWorld.clone().invert(), R = t.getWorldQuaternion(QN()).invert(); for (const g of [o, t]) { g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(1); } o.updateMatrixWorld(true); f(I, R); [o, t].forEach((g, i) => { g.position.copy(K[i][0]); g.quaternion.copy(K[i][1]); g.scale.copy(K[i][2]); }); o.updateMatrixWorld(true); };
  const spot = (x, y, z) => V().set(m.x + (x - now.x) / now.k, m.y + (y - now.y) / now.k, m.z + (z - now.z) / now.k); // 世界里的一点，换算到它自己那么大的地方
  const near = (side, up, fwd) => { const c = Math.cos(m.yaw), q = Math.sin(m.yaw); return V().set(m.x - side * c - fwd * q, m.y + up, m.z + side * q - fwd * c); }; // 它身边的一点：左、上、前
  // 手伸到哪儿：to(L 还是 R, 左 1 右 -1) → 点；w 几成；pole 胳膊肘朝哪（左右、上、前）
  const hands = (to, w, pole = [1, -.5, .3], max = 1.5) => local(I => { const b = view.b; for (const [k, n] of LR) { view.reach(k + '_Upperarm', k + '_Forearm', k + '_Hand', to(k, n).applyMatrix4(I), V().set(n * pole[0], pole[1], pole[2]), max, w); const q = p => b[k + p].getWorldQuaternion(QN()).multiply(view.bq[k + p].clone().invert()); view.put(k + '_UpperarmTwist02', b[k + '_Forearm'].getWorldPosition(V()), q('_Upperarm').slerp(q('_Forearm'), .5).multiply(view.bq[k + '_UpperarmTwist02']), 1, 1); } });
  // 身子随便挪、随便歪，脚留在原处
  const planted = f => { const b = view.b, F = LR.map(([k, n]) => [k, n, b[k + '_ToeBase'].getWorldPosition(V()), b[k + '_Foot'].getWorldQuaternion(QN()).multiply(view.bq[k + '_Foot'].clone().invert())]); f(); view.o.updateMatrixWorld(true); local((I, R) => { for (const [k, n, p, q] of F) view.leg(k, n, p.applyMatrix4(I), q.premultiply(R), 0); }); };
  const lean = (a, h, dy = 0) => { const t = view.tilt; t.rotation.x += a; t.position.y += h * (1 - Math.cos(a)) + dy; t.position.z -= h * Math.sin(a); view.o.updateMatrixWorld(true); }; // 整个身子绕离脚 h 高的地方往前倒
  // 左右脚分别钉在世界坐标里。身子转过去，脚尖也跟着转。
  const brace = (weight, foot, pit = 0) => {
    const straight = view.o.quaternion.clone();
    const feet = LR.map(([k, n]) => [k, n, view.b[k + '_ToeBase'].getWorldPosition(V()).lerp(foot(n), weight)]);
    local((I,R) => { for (const [k, n, p] of feet) view.leg(k, n, p.applyMatrix4(I), straight.clone().premultiply(R), pit); });
  };
  // 在算好的动作上再加：抬头看城堡、回头看我们、看门、看猫影
  function pose(T, s, w, u) {
    // 落到湿石上，先站稳，再探身看门缝。两脚前后错开，尾巴避开脚尖。
    if (T > 4.95 && T < 5.41) {
      const h = ss(4.95, 5.055, T) * (1 - ss(5.335, 5.41, T));
      view.tilt.position.y += h * .046; view.tilt.updateMatrixWorld(true);
      brace(h, n => near(n * .101, .016, n > 0 ? -.064 : .132));
      bend('Tail0', Y, -.43 * h);
      hands((k, n) => near(n * .142, .200 + .045 * h, .16), .75 * h, [1, -.65, -.25]);
    }
    if (T > THUD + .02 && T < THUD + .11) {
      const a = T - THUD;
      brace(ss(.02, .048, a) * (1 - ss(.055, .11, a)), n => near(n * .103, .018, 0));
    }
    if (T >= 4.00 && T < 5) {
      const r = ss(4.00, 4.14, T) * (1 - ss(4.76, 5, T));
      bend('Tail0', X, .68 * r); bend('Tail0', Y, .92 * r);
    }
    if (w.type === 'sit') {
      const back = ss(.02, .20, T) * (1 - ss(.405, .61, T)), idle = 1 - ss(0, .15, T), lk = idle * (.22 * Math.sin(s * .55) + .10 * Math.sin(s * 1.31 + 1)), up = .30 + .10 * Math.sin(s * .41 + 2), crouch = ss(.425, .56, T) * (1 - ss(.56, .62, T));
      bend('Waist', Y, back * .28); bend('Spine01', Y, back * .34); bend('Spine02', X, -.10 * up); bend('NeckTwist01', Y, back * .42 + lk * .3); bend('Head', Y, back * .85 + lk); bend('Head', X, -up * (1 - back) + .16 * back + .1 * crouch);
      // 先把头转回来，蹲一下，脚尖压住柱头再起跳。
      if (crouch > .001) planted(() => lean(.22 * crouch, .05, -.048 * crouch));
      hands((k, n) => near(n * .075, .150 - .045 * crouch + .01 * Math.sin(s * 1.7), .150), 1 - ss(.56, .62, T), [1, -.2, -.5]); { const f = Math.max(0, Math.sin(s * 2.1)) ** 14 * idle, g = Math.max(0, Math.sin(s * 1.63 + 2)) ** 18 * idle; bend('L_Ear0', X, -.55 * f * Math.sin(s * 38)); bend('R_Ear0', X, -.55 * g * Math.sin(s * 34)); }
    } else if (w.type === 'dash') { // 跑快了身子往前扑
      const v = Math.min(1, m.speed / 11), a = .42 * v * ss(0, .12, u) * ss(0, .1, w.t1 - T); if (a > .001) { lean(a, .13); bend('NeckTwist01', X, -.3 * a); bend('Head', X, -.45 * a); }
      // 跨过铜槛后这一落伸腿，前扑的倾身不能把脚趾压进地面。
      if (w.sill === 0) {
        const dt = (w.t1 - w.t0) / w.n, j = Math.round(u / dt), a = u - j * dt;
        const land = ss(-.042, 0, a) * (1 - ss(.027, .087, a));
        if (land > 0 && j > 0 && j < w.n) brace(land, n => near(n * .094, .018, .048));
      }
    } else if (w.type === 'push') {
      // 三次蹬地，轮到的后脚先踩实，再往后滑，肩膀往前送。等大厅时停在同一拍。
      const e = ss(0, .040, u) * (1 - ss(THUD, THUD + .05, T));
      const beats = [4.17, 4.37, 4.56], pulse = t => ss(-.04, .04, T - t) * (1 - ss(.05, .15, T - t));
      const h = pulse(beats[0]) + pulse(beats[1]) + pulse(beats[2]);
      const tilt = view.tilt;
      tilt.rotation.x = mix(tilt.rotation.x, .15 + .047 * h, e);
      tilt.position.y = mix(tilt.position.y, .045 - .015 * h, e);
      tilt.position.z = mix(tilt.position.z, -.020, e);
      tilt.updateMatrixWorld(true);
      brace(e, n => {
        const when = n < 0 ? (T < 4.36 ? beats[0] : beats[2]) : beats[1], j = T - when;
        const slip = ss(0, .10, j) * (1 - ss(.10, .23, j));
        return near(n * .109, .018 + .049 * bell((j - .09) / .145), .024 - .120 * slip);
      }, .24 * e * h);
      bend('Spine01', X, e * .025 * h); bend('NeckTwist01', X, -.16 * e); bend('Head', X, e * (-.18 + .12 * h));
      bend('Head', Z, e * .13 * (h - 2 * pulse(beats[1])));
      hands((k, n) => spot(-n * .85, FLOOR + 2.08, (n > 0 ? 195.61 : 195.72) + .08 * (1 - ss(.029, .045, u))), e, [1, -.35, -.2]);
    } else if (w.type === 'climb' || w.type === 'leap' && w.t0 > 12 || w.type === 'stand' && T > 12) { // 往上看；两只手轮流往上抓
      const c = w.type === 'climb' ? ss(0, .08, T - w.t0) * (1 - ss(-.05, 0, T - w.t1)) : w.type === 'leap' ? w.top === undefined ? ss(.3, .8, u / (w.t1 - w.t0)) : 0 : 0; bend('Head', X, -.34); bend('NeckTwist01', X, -.16);
      const a = n => w.type === 'climb' ? .5 + .5 * Math.cos(u / (w.t1 - w.t0) * PULLS * Math.PI + (n > 0 ? Math.PI : 0)) : 1; if (w.type === 'climb') { bend('Waist', Y, .16 * (a(1) - a(-1))); bend('Spine02', Z, .10 * (a(1) - a(-1))); } if (c > 0) hands((k, n) => near(n * .175, .47 + .17 * a(n), .16), c, [1, -.3, -.2], 2);
    } else if (w.type === 'stand' && T < 6) { // 门前：从门槛一路看到门顶；「咚」以后盯着门缝
      const a = ss(3.40, 3.62, T) * (1 - ss(3.70, 3.80, T)), b = ss(5.12, 5.30, T); bend('Spine02', X, -.22 * a); bend('NeckTwist01', X, -.25 * a); bend('Head', X, -.50 * a + .1 * b); bend('Waist', X, .35 * b); bend('Head', Y, .22 * Math.sin((T - 3.4) * 5) * a);
    } else if (T > 6.66 && T < 7.2) { const a = ss(6.76, 6.92, T); bend('Head', X, -.42 * a); bend('NeckTwist01', X, -.18 * a); bend('Waist', X, -.12 * a); // 抬头看见猫影
    } else if (T > 7.6 && T < 9.3) hideOut(T, s);
  }
  // 躲在坛子中间：蹲低，背贴着坛子，两只手攥在下巴底下，发抖。先扭头偷看墙上的影子；影子转过头来，它一下缩回去、低下头；影子走了再探头
  function hideOut(T, s) {
    const e = ss(7.62, 7.78, T) * (1 - ss(9.10, 9.24, T)), f = CAT.fear(T), pk = 1 - f, j = e * (.35 + .65 * f) * Math.sin(s * 81), j2 = e * (.35 + .65 * f) * Math.sin(s * 67 + 1);
    planted(() => { lean(-e * (.10 - .16 * f), .05, -e * (.085 + .035 * f)); view.tilt.position.x += j * .005; });
    bend('Waist', X, e * (.22 + .16 * f)); bend('Spine01', X, e * (.10 + .14 * f)); bend('Spine02', Y, e * .26 * pk); bend('NeckTwist01', Y, e * .34 * pk); bend('Head', Y, e * (.95 * pk - .25 * f)); bend('Head', X, e * (-.20 * pk + .10 * f)); bend('Head', Z, e * .035 * j); bend('Waist', Z, .02 * j2);
    for (const k of ['L', 'R']) bend(k + '_Ear0', X, e * (-.75 * f + .05 * j2)); // 耳朵往后贴
    hands((k, n) => near(n * (.045 + .004 * j), .215 - .03 * f + .004 * j2, .155), e, [1, -.7, .1]);
  }
  const col = (c, a, b, u) => c.setRGB(mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u));
  function lamp(T, dim, gold) {
    let i = 1; while (i < LAMP.length - 1 && T > LAMP[i][0]) i++; const a = LAMP[i - 1], b = LAMP[i], u = ss(a[0], b[0], T); col(L.uMA.value, a[1], b[1], u).multiplyScalar(1 - .35 * dim); col(L.uMK.value, a[2], b[2], u).multiplyScalar((1 + gold) * (1 - .6 * dim)); col(L.uMB.value, a[4], b[4], u).multiplyScalar(1 - .5 * dim); L.uMR.value = mix(a[6], b[6], u);
    L.uMKd.value.set(...a[3]).lerp(ax.set(...b[3]), u).normalize(); L.uMBd.value.set(...a[5]).lerp(ax.set(...b[5]), u).normalize(); void lc;
  }
  const END = S[S.length - 1].t1;
  return { root, view, at, frozen: false, dur: END, plan: S, L,
    // T：开场第几秒；off：推门以前等了几秒；dim：猫影压过来多暗；gold：门缝的金光一亮
    update(T, off = 0, dim = 0, gold = 0) {
      if (this.frozen) { root.visible = true; return; } const s = T + off; root.visible = T < END; if (!root.visible) return;
      rig.position.set(0, 0, 0); rig.scale.setScalar(1); rig.updateMatrixWorld(true);
      if (sim === null || s < sim - DT || s - sim > .4) { prev.s = null; view.last = null; for (let i = 24; i-- > 0;) step(T, s - i * DT); sim = s; simT = T; } // 第一次，或者跳到别的地方：先原地站稳
      else { let n = Math.floor((s - sim) / DT + 1e-6); const n0 = n; for (; n > 0; n--) { sim += DT; const u = 1 - (n - 1) / n0; step(mix(simT, T, u), sim); } if (n0) simT = T; }
      const h = W(T, {}); rig.scale.setScalar(h.k); here.set(h.x, h.y, h.z); rig.position.copy(here).sub(ax.set(m.x, m.y, m.z).multiplyScalar(h.k)); rig.updateMatrixWorld(true);
      if (view.uFloor.value > -50) view.uFloor.value = h.y + .004 * h.k; const base = onSill(h.z) ? -6.51 : h.sit ? h.y : (h.s.type === 'leap' ? h.s.top ?? FLOOR : h.s.a[1]) + wetStone(h.z), up = (h.y - base) / h.k, w = h.k * (.62 + .25 * up); const hang = h.s.type === 'climb'; sh.rotation.x = hang ? Math.PI / 2 : 0; /* 爬桌布时影子落在布上 */ if (hang) sh.position.set(h.x + .06 * h.k, h.y + .24 * h.k, 40.09); else sh.position.set(h.x, base + .03, h.z); sh.scale.set(hang ? .62 * h.k : w, 1, hang ? .85 * h.k : w); sh.material.opacity = (hang ? ss(0, .1, T - h.s.t0) * (1 - ss(-.1, 0, T - h.s.t1)) : h.s.type === 'leap' ? (h.s.b[1] > FLOOR && h.s.top === undefined ? 1 - ss(0, .4, h.u) : ss(.55, .95, h.u)) : h.sit ? .5 : 1) * .72 / (1 + 1.6 * (hang ? 0 : up)); sh.updateMatrixWorld(true); lamp(T, dim, gold);
      if (mark) { const on = T > 12.3 && T < 13.5; mark.visible = on; if (on) { if (hang) sh.material.opacity = 0; const u = clamp((T - 12.40) / .82), a = n => .47 + .17 * (.5 + .5 * Math.cos(u * PULLS * Math.PI + (n > 0 ? Math.PI : 0))); mU.uAt.value.set(h.x, h.y, h.k, ss(12.32, 12.42, T) * (1 - ss(13.20, 13.30, T))); mU.uH.value.set(a(1), a(-1)); } }
    },
    attach,
    dispose() { root.removeFromParent(); root.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const x of [o.material].flat()) { for (const v of Object.values(x)) if (v?.isTexture) v.dispose(); x.dispose(); } }); } };
}
export const THUD = 4.72;
export const CAT = { on: 6.55, stop: 7.70, go: 8.68, duck: 7.52, up: 8.94, off: 9.35, fear: T => ss(7.55, 7.8, T) * (1 - ss(8.55, 8.80, T)) }; // 猫影：几秒开始冒头、站住、再走，老鼠几秒躲好、几秒再探头；fear 是缩得多紧
void U; void bell;
