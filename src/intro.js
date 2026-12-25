// 开场镜头，一镜到底：天快黑，山崖上的古堡，大门正在开、门缝漏出金光 → 沿桥飞低，抬头看大门 → 巷子，火把和灯笼一盏盏亮，墙上走过大猫的影子 → 月洞门拉开 → 大厅先看见黑的高处和月光 → 落到烛火长桌 → CAM_TITLE。
// 用法：const intro = await makeIntro(scene, renderer, tier, { speed })；每帧 intro.update(t, camera)，t 从 0 到 intro.dur；放完 intro.dispose()。
//   推门以前先停在门口：每帧 intro.idle(t, camera)，t 是等了几秒。推了以后 update 从 0 开始，火、雾、光接着走，门和镜头从停着慢慢动起来。不调 idle 就和以前一样。
//   speed 1 = 12 秒（游戏），1.5 = 8 秒（视频）。t=dur 时镜头正好等于 layout.js 的 CAM_TITLE，曝光、近远裁面都还原。
import * as THREE from 'three';
import { makeCastle, OPEN, LAN } from './castle.js';

const TITLE = { pos: [0.6, 1.5, 40.6], look: [0, 0.8, 30], fov: 42 }; // layout.js 没有 CAM_TITLE 时用这个
const v3 = a => Array.isArray(a) ? a : [a.x, a.y, a.z];
export async function readTitle(over) { let c = over; if (!c) try { c = (await import('./layout.js')).CAM_TITLE; } catch (e) { console.info('intro：还没有 layout.js，用默认的 CAM_TITLE'); } c ||= TITLE; return { pos: v3(c.pos || c.position || c.p), look: v3(c.look || c.target || c.at || c.l), fov: c.fov ?? 42 }; }

// 时间、位置、看哪、视角（按 12 秒算）
const KEYS = [
  [0.0, [-150, 44, 905], [6, 121, 60], 38.5],
  [1.4, [-116, 35, 775], [4, 112, 80], 40],
  [2.2, [-44, 21, 590], [1, 74, 130], 43],
  [2.9, [-3, 8, 400], [0, 44, 170], 50],
  [3.8, [0, -3.0, 226], [0, 19, 150], 58],
  [4.9, [-2.2, -4.7, 172], [0.8, 10, 92], 60],
  [6.3, [1.8, -4.6, 128], [0, 11, 88], 60],
  [7.3, [0.3, -3.5, 98], [0, 5, 55], 58],
  [8.3, [-0.4, -3.8, 79], [-11, 21, 20], 61],
  [9.5, [0.6, -1.0, 63], [-0.5, 3.4, 10], 52],
  [10.7, [-2.2, 4.4, 52], [-1.6, 1.6, 12], 45],
  [12.0, null, null, null],
];
const EXPO = [[0, 1.1], [3.3, 1.1], [4.8, 1.35], [6.6, 1.3], [7.5, 1], [8.6, 1], [12, 1]];

// 三次样条：两头速度为 0，中间速度和加速度都连续，所以不会突然一冲
export function spline(T, Y) {
  const n = T.length, a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n); b[0] = 2; c[0] = 1; d[0] = 6 / (T[1] - T[0]) * ((Y[1] - Y[0]) / (T[1] - T[0])); a[n - 1] = 1; b[n - 1] = 2; { const h = T[n - 1] - T[n - 2]; d[n - 1] = 6 / h * (-(Y[n - 1] - Y[n - 2]) / h); }
  for (let i = 1; i < n - 1; i++) { const h = T[i] - T[i - 1], k = T[i + 1] - T[i]; a[i] = h / (h + k); b[i] = 2; c[i] = k / (h + k); d[i] = 6 * ((Y[i + 1] - Y[i]) / k - (Y[i] - Y[i - 1]) / h) / (h + k); }
  const M = new Float64Array(n); for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; } M[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) M[i] = (d[i] - c[i] * M[i + 1]) / b[i];
  return t => { if (t <= T[0]) return Y[0]; if (t >= T[n - 1]) return Y[n - 1]; let i = 1; while (t > T[i]) i++; const h = T[i] - T[i - 1], A = (T[i] - t) / h, B = 1 - A; return A * Y[i - 1] + B * Y[i] + ((A * A * A - A) * M[i - 1] + (B * B * B - B) * M[i]) * h * h / 6; };
}
export function makePath(title) {
  const K = KEYS.map(([t, p, l, f]) => p ? [t, p, l, f] : [t, title.pos, title.look, title.fov]), T = K.map(k => k[0]), ang = K.map(([, p, l]) => { const d = l.map((v, i) => v - p[i]); return [Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))]; });
  const S = [0, 1, 2].map(i => spline(T, K.map(k => k[1][i]))), yaw = spline(T, ang.map(a => a[0])), pit = spline(T, ang.map(a => a[1])), fov = spline(T, K.map(k => k[3])), ex = spline(EXPO.map(e => e[0]), EXPO.map(e => e[1]));
  return { dur: T[T.length - 1], at: t => ({ pos: S.map(s => s(t)), yaw: yaw(t), pitch: pit(t), fov: fov(t), expo: Math.max(1, ex(t)) }) };
}

export async function makeIntro(scene, renderer, tier = 'high', { speed = 1, cam = null } = {}) {
  const say = k => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('feast:intro', { detail: k })); }; say('prep'); const mk = k => performance.mark('开场 ' + k); // 告诉界面：加载页先别收
  const title = await readTitle(cam), path = makePath(title), C = await makeCastle(scene, renderer, tier), dur = path.dur / speed, e = new THREE.Euler(0, 0, 0, 'YXZ'); let keep = null, went = false, lt = 0, ht = -1, done = false, hid = null, frames = 0, off = 0; const base = renderer.toneMappingExposure;
  const look = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(...title.pos), B = new THREE.Vector3(...title.look);
  const parts = () => { const L = [], go = o => { let q = false; o.traverse(c => { if (c.isLight) q = true; }); if (!q) L.push(o); else for (const c of o.children) go(c); }; for (const o of scene.children) if (o !== C.out && o !== C.alley && o !== C.sky && !o.isCamera) go(o); return L; }; // 灯不能藏：灯的数目一变，所有材质要重编
  let inn = null, nIn = 0; const all = () => { if (inn) for (; nIn < inn.length; nIn++) inn[nIn][0].layers.mask = inn[nIn][1]; inn = null; };
  // on：藏起来；k：0–1，已经放出来几成（按单个物体放，先全用 layers 挡住再一批批放开）
  const hide = (on, k = 0) => { if (on) { hid ||= parts().filter(o => o.visible && !o.isLight); if (k <= 0) { all(); for (const o of hid) o.visible = false; return; } if (!inn) { inn = []; nIn = 0; for (const o of hid) { o.visible = true; o.traverse(c => { if (c.material) { inn.push([c, c.layers.mask]); c.layers.mask = 0; } }); } } for (; nIn < inn.length * k; nIn++) inn[nIn][0].layers.mask = inn[nIn][1]; } else if (hid) { all(); for (const o of hid) o.visible = true; hid = null; } };
  const api = {
    dur, title, castle: C,
    // 给声音和老鼠用：第几秒发生什么（已经按 speed 算好）
    cues: [[0, 'gate_open'], ...Array.from({ length: LAN.n }, (_, k) => [LAN.t0 + LAN.dt * k, 'torch']), [4.7, 'cat_step'], [5.3, 'cat_step'], [5.9, 'cat_step'], [6.5, 'cat_step'], [OPEN, 'moon_open'], [7.8, 'hall_enter'], [10.6, 'mouse_peek']].map(([t, name]) => ({ t: t / speed, name })),
    update(t, camera) {
      if (done) return; if (t > 0 && !went && frames > 8) { went = true; say('go'); } if (!keep) keep = { near: camera.near, far: camera.far, camera }; const T = Math.min(path.dur, Math.max(0, t * speed)), end = t >= dur;
      if (end) { camera.position.copy(A); look.lookAt(A, B, up); camera.quaternion.setFromRotationMatrix(look); camera.fov = title.fov; renderer.toneMappingExposure = base; } else { const k = path.at(T); camera.position.set(...k.pos); e.set(k.pitch, k.yaw, 0); camera.quaternion.setFromEuler(e); camera.fov = k.fov; renderer.toneMappingExposure = base * k.expo; }
      const outside = camera.position.z > 182; camera.near = outside ? .6 : keep.near; camera.far = outside ? 6000 : keep.far; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); C.update(T, camera, off); { const h = scene.userData.hallClock, d = t - lt; lt = t; if (h) { if (h.t === ht && d > 0 && d < .2) h.add(d); ht = h.t; } } // 主程序自己没推大厅的钟，才由这里推
      hide(++frames > 3 && T < OPEN - .1, Math.min(1, Math.max(0, (T - OPEN + 1) / .8))); // 前几帧全画一遍，让大厅和菜先编译好、贴图先上传；之后在外面时不画看不见的大厅；圆门打开以前那 0.8 秒里一批批放出来（门还关着，看不见），不挤在一帧
    },
    // 停在第 0 秒的机位等人推门：火把、雾、门缝里的光在动。t：等了几秒，只能往前走
    idle(t, camera) { if (went) return; off = Math.max(off, t * speed, 1e-4); api.update(0, camera); },
    dispose() { if (done) return; done = true; mk('放完'); if (keep) { keep.camera.near = keep.near; keep.camera.far = keep.far; keep.camera.updateProjectionMatrix(); } hide(false); renderer.toneMappingExposure = base; C.dispose(); mk('拆完'); },
  };
  // 先热身，全在加载页后面做完：贴图一张张传、材质一小批一小批先画（切成小块，进度条才不会停住），再按真的大小画第一帧，连着几帧都顺了才放行
  { const c = new THREE.PerspectiveCamera(40, 16 / 9, .6, 6000), gl = renderer.getContext(), px = new Uint8Array(4), vp = new THREE.Vector4(), G = [C.out, C.alley, C.sky];
    const tick = () => new Promise(f => { let d = 0; const g = () => { if (!d) { d = 1; f(performance.now()); } }; requestAnimationFrame(g); setTimeout(g, 80); }), flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), small = () => { renderer.getViewport(vp); /* 每次现记：加载时窗口可能变大小 */ renderer.setViewport(0, 0, 32, 18); renderer.render(scene, c); renderer.setViewport(vp); flush(); };
    api.update(0, c); hide(true); mk('搭好'); await tick(); await renderer.compileAsync(scene, c); mk('编译好');
    const tx = new Set(), ms = []; for (const g of G) g.traverse(o => { if (!o.material) return; ms.push(o); for (const m of [o.material].flat()) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u.value), ...Object.values(C.U).map(u => u.value)]) if (v?.isTexture && !v.isRenderTargetTexture && !v.isDepthTexture && v.image) tx.add(v); });
    let t0 = performance.now(); for (const v of tx) { renderer.initTexture(v); if (performance.now() - t0 > 6) { flush(); await tick(); t0 = performance.now(); } } mk('贴图传好');
    const vis = G.map(g => g.visible), mask = ms.map(o => o.layers.mask), cull = ms.map(o => o.frustumCulled); for (const g of G) g.visible = true; for (const o of ms) { o.layers.mask = 0; o.frustumCulled = false; }
    for (let i = 0, n = 2; i < ms.length;) { const a = i; t0 = performance.now(); for (; i < Math.min(ms.length, a + n); i++) ms[i].layers.mask = mask[i]; small(); for (let k = a; k < i; k++) ms[k].layers.mask = 0; const d = performance.now() - t0; n = d > 24 ? Math.max(1, n >> 1) : d < 10 ? Math.min(12, n + 1) : n; await tick(); }
    ms.forEach((o, i) => { o.layers.mask = mask[i]; o.frustumCulled = cull[i]; }); G.forEach((g, i) => g.visible = vis[i]); mk('材质画过'); hide(false);
    for (const t of [.56, .7, 0]) { api.update(t * dur, c); small(); await tick(); } mk('三处画过');
    const sz = renderer.getSize(new THREE.Vector2()); c.aspect = sz.x / sz.y; frames = 9; for (let i = 0, ok = 0, p = await tick(); i < 60 && ok < 4; i++) { api.update(0, c); renderer.render(scene, c); if (!i) flush(); const n = await tick(); ok = n - p < 26 ? ok + 1 : 0; p = n; if (performance.now() - t0 > 4000) break; } mk('顺了');
    keep = null; frames = 9; hide(false); renderer.toneMappingExposure = base; }
  say('ready');
  return api;
}
