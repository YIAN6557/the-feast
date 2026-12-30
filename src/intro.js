// 开场镜头，一镜到底，主角是小老鼠：远远看见整座古堡，它蹲在桥头的石柱上 → 跳下来，镜头贴着桥面跟它飞过整条桥，停在大门前 → 它推门，推不动；「咚」一声，吓得一蹦，门自己开了 → 巷子里灯笼一盏盏点着，墙上升起大猫的影子，它躲到坛子后面 → 冲过月洞门 → 大厅，跳上桌布往上爬，镜头跟着它升过桌沿，满桌的菜，落在 CAM_TITLE。
// 用法：const intro = await makeIntro(scene, renderer, tier, { speed })；每帧 intro.update(t, camera)，t 从 0 到 intro.dur；放完 intro.dispose()。
//   推门以前先停在第 0 秒：每帧 intro.idle(t, camera)，t 是等了几秒。推了以后 update 从 0 开始，火、雾、老鼠接着动。
//   大厅还没搭好就推了门：演到 intro.hold（老鼠正在推门）停住等，这时候每帧先 intro.wait(过了几秒) 再 update(intro.hold)；好了接着往下演，「咚」。
//   speed 1 = 原速（游戏），t=dur 时镜头正好等于 layout.js 的 CAM_TITLE，曝光、近远裁面都还原。
// 时间表在三处：镜头 KEYS（这里）、老鼠 BEATS（intro_mouse.js）、门灯影子 SHOW（这里）。改一处要对一下另外两处。
import * as THREE from 'three';
import { titleCam } from './title_pose.js';
import { makeOutside } from './outside.js';
import { makeAlley, makeKit, LAN } from './alley.js';
import { makeIntroMouse, mover, plan, footfalls, THUD, CAT } from './intro_mouse.js';

const TITLE = { pos: [0.6, 1.5, 40.6], look: [0, 0.8, 30], fov: 42 }; // layout.js 没有 CAM_TITLE 时用这个
const v3 = a => Array.isArray(a) ? a : [a.x, a.y, a.z];
export async function readTitle(over) { let c = over; if (!c) try { c = (await import('./layout.js')).CAM_TITLE; } catch (e) { console.info('intro：还没有 layout.js，用默认的 CAM_TITLE'); } c ||= TITLE; return { pos: v3(c.pos || c.position || c.p), look: v3(c.look || c.target || c.at || c.l), fov: c.fov ?? 42 }; }
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// ───────── 时间表（秒，按原速）
const DUR = 15.8;
export const SHOW = { hold: 4.50, thud: THUD, gate: [4.92, 2.0], lan: [5.32, .30], moon: [9.72, .78], hall: 10.7, peek: 14.05 }; // gate、moon：几秒开始、开多久；lan：第一排几秒点着、隔多久点下一排
export const OPEN = SHOW.moon[0];
// 镜头：几秒、在哪、看哪、竖着的视角；第 5 个是手机竖屏另用的 [在哪, 看哪, 视角]（没有就用前面的）
const KEYS = [
  [0.00, [-39, 11.5, 823], [4, 97, 200], 44, [[-29.5, 10.2, 813], [2, 78, 200], 62]],
  [0.70, [-39, 11.5, 823], [4, 97, 200], 44, [[-29.5, 10.2, 813], [2, 78, 200], 62]],
  [1.05, [-35, 12.4, 814], [34, 56, 200], 46, [[-27.2, 11.2, 806], [1, 52, 200], 63]],
  [1.32, [-23.6, 11.4, 789], [26, 14, 420], 50, [[-22.4, 11.2, 788], [-1, 20, 420], 65]], // 从老鼠蹲过的那根柱头上面越过栏杆（再往前是火盆和石狮子，不能从那边过）
  [1.46, [-15.6, 8.3, 762], [12, 8, 420], 52, [[-15.4, 8.3, 762], [4, 10, 420], 67]],
  [1.60, [-10.4, 5.0, 725], [3, 4, 420], 54, [[-10.4, 5.0, 725], [-1, 4, 420], 68]],
  [1.90, [-4.5, -1.2, 592], [-.6, 4, 260], 59, [[-4.5, -1.2, 592], [-.6, 4, 260], 71]],
  [2.20, [-1.2, -3.8, 432], [-.4, 8, 198], 62, [[-1.4, -3.8, 432], [-.6, 8, 198], 74]],
  [2.50, [.3, -4.8, 316], [-.3, 10, 198], 62, [[-.4, -4.8, 316], [-.6, 9, 198], 74]],
  [2.76, [.8, -5.0, 262], [-.3, 9, 198], 61, [[-.6, -5.0, 262], [-.8, 8, 198], 73]],
  [3.02, [1.1, -5.2, 243], [-.6, 6.5, 198], 60, [[-.6, -5.2, 243], [-.8, 6, 198], 72]],
  [3.60, [1.1, -5.3, 239.5], [-.6, 7, 198], 60, [[-.6, -5.3, 238], [-.8, 6.5, 198], 72]],
  // 推门时从右肩上方看过去。脚在铜槛内侧，视线必须越过铜槛走到鞋尖。
  [4.20, [3.6, -.32, 205.6], [-.40, -3.82, 196.5], 49, [[3.5, -.32, 205.6], [-.2, -3.7, 196.5], 66]],
  [4.57, [4.2, -.24, 204.9], [-.24, -4.15, 196.5], 47, [[3.8, -.24, 204.9], [-.10, -4., 196.5], 65]],
  [5.00, [3.7, -.36, 214.9], [-1.55, -3.1, 199.2], 54, [[3.0, -.36, 216.2], [-1.6, -2.95, 199.4], 68]],
  [5.35, [3.2, -.5, 215.8], [-1.15, -2.45, 198.5], 57, [[2.5, -.5, 216.6], [-1.4, -2.3, 198.5], 70]],
  [5.65, [1.65, -1.48, 209.8], [-1.0, -2.8, 174], 60],
  [5.95, [.6, -3.2, 194.2], [-2.8, -1.4, 140], 62],
  [6.25, [.8, -4.6, 180], [-3, -.6, 124], 62],
  [6.66, [-.8, -4.7, 167.5], [-2.8, 2.6, 112], 61, [[-1.6, -4.7, 171], [-2.6, 3, 104], 72]],
  [7.10, [-3.6, -4.8, 158.6], [-3.2, 7.4, 100], 58, [[-3.8, -4.8, 161.4], [-3.2, 8.4, 92], 70]],
  [7.70, [-5.2, -5.0, 150.8], [-7.6, 9.4, 96], 55, [[-5.2, -5.0, 152.8], [-10.2, 10.2, 96], 69]],
  [8.90, [-5.25, -5.0, 150.2], [-7.8, 9.6, 96], 54, [[-5.25, -5.0, 152.2], [-10.4, 10.4, 96], 68]],
  [9.30, [-3.6, -4.7, 147], [-5.0, 3.4, 98], 58, [[-4.2, -4.7, 149.5], [-6, 4.4, 92], 70]],
  [9.80, [.5, -4.0, 122.5], [-.6, 1, 86], 59],
  [10.10, [.4, -3.3, 110], [-.2, 1, 82], 60],
  [10.35, [.1, -2.9, 105], [0, 1.4, 78], 60],
  [10.85, [-.1, -2.8, 88], [-1, 4, 46], 61],
  [11.25, [-.5, -3.5, 75], [-5.4, 9, 26], 62],
  [11.62, [-1.0, -4.3, 62.5], [-4, 3, 28], 59],
  [12.05, [-1.8, -5.6, 49.6], [-2.5, -4.2, 38], 52],
  [12.42, [-1.9, -4.6, 46.8], [-2.55, -3.7, 40.4], 50],
  [12.85, [-2.1, -2.3, 45.9], [-2.6, -1.8, 40.2], 50],
  [13.22, [-2.5, .3, 45.2], [-2.7, -.1, 39.6], 50],
  [13.62, [-3.2, 1.9, 43.8], [-3.0, .4, 36], 49, [[-2.9, 1.9, 43.6], [-3.2, .4, 36], 68]],
  [14.25, [-4.3, 2.0, 41.9], [-2.9, .9, 28], 47, [[-2.9, 2.2, 41.6], [-3.7, .8, 35], 78]],
  [DUR, null, null, null],
];
const EXPO = [[0, 1.1], [3.5, 1.1], [4.2, 1.3], [5.3, 1.25], [6.2, 1.35], [9.5, 1.3], [10.8, 1.05], [11.5, 1], [DUR, 1]];

// 三次曲线，不会冲过头：两个关键点一样，中间就真的不动
function pchip(T, V) {
  const n = T.length, h = [], d = [], m = new Array(n).fill(0); for (let i = 0; i < n - 1; i++) { h.push(T[i + 1] - T[i]); d.push((V[i + 1] - V[i]) / h[i]); }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return t => { if (t <= T[0]) return V[0]; if (t >= T[n - 1]) return V[n - 1]; let i = 0; while (t > T[i + 1]) i++; const u = (t - T[i]) / h[i], u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * V[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (3 * u2 - 2 * u3) * V[i + 1] + (u3 - u2) * h[i] * m[i + 1]; };
}
// 整条镜头先算成一张表（每秒 120 格）：抹匀一点，起步、刹车才有重量；老鼠快出画面时镜头跟着转过去一点
const HZ = 120, SM = .15;
export function makePath(title, aspect = 16 / 9) {
  const tall = aspect < .8, K = KEYS.map(([t, p, l, f, q]) => p ? tall && q ? [t, ...q] : [t, p, l, f] : [t, title.pos, title.look, title.fov]), T = K.map(k => k[0]), n = Math.round(DUR * HZ) + 1, R = Math.PI / 180;
  const ang = K.map(([, p, l]) => { const d = l.map((v, i) => v - p[i]); return [Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))]; });
  // 不是 16:9 的窗口：横着看到的不能窄太多，竖着的视角跟着放宽（最后落到标题画面自己的视角）
  const wide = (f, i) => i === K.length - 1 || aspect >= 16 / 9 ? f : tall ? KEYS[i][4] ? f : clamp(f + 13, 40, 76) : clamp(2 * Math.atan(Math.tan(f * R / 2) * Math.pow(16 / 9 / aspect, .6)) / R, f, 78);
  const C = [...[0, 1, 2].map(i => pchip(T, K.map(k => k[1][i]))), pchip(T, ang.map(a => a[0])), pchip(T, ang.map(a => a[1])), pchip(T, K.map((k, i) => wide(k[3], i))), pchip(EXPO.map(e => e[0]), EXPO.map(e => e[1]))];
  const blur = (A, s) => { const O = new Float64Array(n); for (let i = 0; i < n; i++) { const t = i / HZ, q = s * clamp(Math.min(t, DUR - t) / (2.5 * s)) * HZ; if (q < .3) { O[i] = A[i]; continue; } let a = 0, w = 0; const r = Math.ceil(q * 2.6); for (let j = -r; j <= r; j++) { const g = Math.exp(-.5 * (j / q) ** 2); a += g * A[clamp(i + j, 0, n - 1)]; w += g; } O[i] = a / w; } return O; };
  const B = C.map(f => { const A = new Float64Array(n); for (let i = 0; i < n; i++) A[i] = f(i / HZ); return blur(A, SM); });
  // 老鼠离边太近就转过去。过桥从 1.3 到 2.95 秒，鼠按机位走，不让机位跟着跳。
  { const at = mover(plan()), o = {}, mx = tall ? .62 : .80, lo = -.62, hi = .72; for (let it = 0; it < 3; it++) { const dy = new Float64Array(n), dp = new Float64Array(n); for (let i = 0; i < n; i++) { const t = i / HZ, w = ss(14.0, 13.6, t) * (1 - ss(1.12, 1.30, t) * (1 - ss(2.95, 3.25, t))); if (w <= 0) continue; at(t, o); const x = o.x - B[0][i], y = o.y + 1.2 - B[1][i], z = o.z - B[2][i], cy = Math.cos(B[3][i]), sy = Math.sin(B[3][i]), rx = x * cy - z * sy, fz = -(x * sy + z * cy), cp = Math.cos(B[4][i]), sp = Math.sin(B[4][i]), f = fz * cp + y * sp, u = -fz * sp + y * cp; if (f < 1) continue; const th = Math.tan(B[5][i] * R / 2), nx = rx / (f * th * aspect), ny = u / (f * th); const ex = nx - clamp(nx, -mx, mx), ey = ny - clamp(ny, lo, hi); dy[i] = -Math.atan(ex * th * aspect) * w; dp[i] = Math.atan(ey * th) * w; } const a = blur(dy, .22), b = blur(dp, .22); for (let i = 0; i < n; i++) { B[3][i] += a[i] * 1.15; B[4][i] += b[i] * 1.15; } } }
  return { dur: DUR, at: t => { const f = clamp(t, 0, DUR) * HZ, i = Math.min(n - 2, Math.floor(f)), u = f - i, g = k => B[k][i] + (B[k][i + 1] - B[k][i]) * u; return { pos: [g(0), g(1), g(2)], yaw: g(3), pitch: g(4), fov: g(5), expo: Math.max(1, g(6)) }; } };
}

// ───────── 门、灯笼、猫影、月洞门：第 T 秒是什么样
const gateAt = T => { const u = clamp((T - SHOW.gate[0]) / SHOW.gate[1]), jolt = T > THUD ? Math.exp(-(T - THUD) * 7) * Math.abs(Math.sin((T - THUD) * 26)) * .028 : 0; return jolt + (u * u * (3 - 2 * u)) ** .92; }; // 「咚」：门板一震；然后重重地推开，越开越快，最后慢慢靠住
const flashAt = T => T < THUD ? .16 * ss(4.14, 4.3, T) * (.5 + .5 * Math.sin(T * 9 - 1)) : 1.7 * Math.exp(-(T - THUD) * 5.5) * (.75 + .25 * Math.cos((T - THUD) * 40)) + .8 * ss(4.92, 5.5, T) * (1 - ss(5.5, 6.8, T));
const lanAt = (T, k) => { const u = T - SHOW.lan[0] - k * SHOW.lan[1]; if (u <= 0) return 0; const spark = u < .16 ? (.35 + .65 * Math.abs(Math.sin(u * 60))) * (1 - u / .16) * .8 : 0; return spark + ss(.08, .85, u) * (1 + .22 * Math.exp(-(((u - .45) / .14) ** 2))); }; // 先噼啪冒两下火星，再慢慢旺起来
// 剪影 0–15 走一圈，16–31 站住慢慢转头。走 → 站住 → 转过头来盯一会儿 → 转回去 → 走掉
const catAt = (T, tall) => { // tall：手机竖屏画面窄，影子小一圈、靠左一点，整只猫都在画里
  if (T < CAT.on || T > CAT.off + .3) return null; const { stop, go } = CAT, CY = 16 / 1.05, a = ss(CAT.on, CAT.on + .95, T), lamp = [2, -7, 158], z = 141, mag = (lamp[2] - 89.5) / (lamp[2] - z), sz = tall ? .765 : 1, h = 8.4 * sz;
  const walk = T < stop ? T - stop + .12 * ss(stop - .3, stop, T) - .12 : T > go ? (T - go) * (1 + .6 * ss(go, go + .5, T)) : 0, wx = (tall ? .25 : 1.6) - (tall || walk >= 0 ? 27 : 21) * sz * walk, feet = mix(-24, 9, a) + .35 * Math.sin(T * 6) * (walk ? 1 : 0); // wx、feet：影子落在尽头墙上的哪儿（一步走多远和步子对得上，影子的脚不滑）
  let f0, f1, u; if (!walk) { const f = 15 * ss(stop + .06, stop + .44, T) * (1 - ss(go - .30, go - .02, T)); f0 = 16 + Math.floor(f); f1 = Math.min(31, f0 + 1); u = f % 1; } else { const f = walk * CY + 15, i = Math.floor(f); f0 = (i % 16 + 16) % 16; f1 = (f0 + 1) % 16; u = f - i; }
  return { x: lamp[0] + (wx - lamp[0]) / mag, y: lamp[1] + (feet - lamp[1]) / mag, z, h, lamp, k: .95 * ss(CAT.on, CAT.on + .5, T) * (1 - ss(CAT.off - .2, CAT.off + .25, T)), f0, f1, u, dir: -1 };
};
const orange = T => { if (T > DUR) return null; const u = clamp((T - 12.2) / 2.4), z = mix(21.5, 30.2, 1 - (1 - u) ** 1.6), v = u < 1 ? (30.2 - 21.5) * 1.6 * (1 - u) ** .6 / 2.4 : 0; return { z, v, walk: v > .35, look: mix(.62, .33, ss(13.4, 14.8, T)) }; }; // 橘猫：从桌边走过来，停在标题画面里它的位置

// 每一声在第几秒（按原速）。p：从哪儿发出来；vol：多响。老鼠的脚步照它真的落地的时刻排（footfalls）
// 掌心第一次够到布，随后左右交替，别把每把拉布都放成一次落地。
// 石板脚步到月门前退半步，给门轴的低音留出位置。
function steps() {
  let pull = 0;
  return footfalls().map(([t, name, cue]) => {
    if (name === 'pull') cue.vol *= cue.vol > 1 ? .76 : (++pull % 2 ? .8 : .62);
    if (name === 'paw') cue.vol *= t > OPEN - .33 && t < SHOW.hall ? .62 : .87;
    return [t, name, cue];
  });
}
const sounds = () => [
  [.10, 'eave', { vol: 1 }], [.62, 'leap'], [1.30, 'rush'], [2.35, 'eave', { vol: .6 }], ...[[1.6, 1.5], [1.8, 2.2], [2.0, 3.0], [2.2, 3.4], [2.75, 2.7], [3.0, 2.2], [4.2, 1.8], [4.5, 1.4], [4.95, 1.1], [6.0, 1]].map(([t, vol]) => [t, 'wind', { vol }]), // 停在门前那一秒没有别的声音，风起来垫着
  [3.14, 'skid', { p: [-2.6, -7, 219], vol: .71 }], [4.17, 'push', { vol: .8 }], [4.37, 'push', { vol: 1 }], [4.56, 'push', { vol: .9 }],
  [SHOW.thud, 'thud'], [SHOW.thud + .09, 'yelp'], [SHOW.gate[0], 'gate_open'], ...Array.from({ length: LAN.n }, (_, k) => [SHOW.lan[0] + SHOW.lan[1] * k, 'torch', { p: [LAN.x, LAN.y, LAN.z - k * LAN.L] }]), [6.42, 'skid', { p: [-6.48, -7, 147], vol: .44 }],
  ...[6.82, 7.2, 7.58, 8.82, 9.08].map(t => [t, 'cat_step']), [CAT.stop - .1, 'cat_low'], ...[7.30, 7.86, 8.28, 8.62, 8.92, 9.20].map((t, i) => [t, 'heart', { vol: .55 + .09 * i }]),
  [OPEN, 'moon_open'], [SHOW.hall, 'hall_enter'], [12.15, 'leap'], [13.62, 'dish', { p: [-4.2, .2, 36.6], vol: .5 }], [13.93, 'dish', { p: [-4.6, .2, 36], vol: .32 }], [12.7, 'rest'], [SHOW.peek, 'mouse_peek'], ...steps(),
].sort((a, b) => a[0] - b[0]);

// 铜槛后是门内的石板。旧机位在槛下，打包时把 z < 196 的面裁掉了。
// 沿用脚边石板的贴图和材质，铺到门板背后，等巷子搭好也不露蓝底。
function sillFloor(C) {
  const floor = C.out.getObjectByName('floor'), q = floor.material.uniforms.uQ.value;
  const g = new THREE.BufferGeometry(), pos = [], uv = [];
  const id = C.info.frames.findIndex(f => f[0] === 1 && f[5] === -1);
  // 外景「地近」按 x、z 俯拍，2048 图内边距 6。向桥上借 18 单位外的同材质，避开烘出的门框黑边。
  const [left, , , back] = C.info.open, tex = v => (6 + v * 25.48) * 65535 / 2048 - 32768;
  for (const z of [189, 198.6]) for (const x of [-15.4, 15.4]) {
    pos.push((x - q.x) / q.w, (-7.485 - q.y) / q.w, (z - q.z) / q.w, 4 * id);
    uv.push(tex(x - left), tex(z + 18 + back));
  }
  g.setAttribute('pos', new THREE.Float32BufferAttribute(pos, 4));
  g.setAttribute('st', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex([0, 2, 1, 1, 2, 3]);
  const o = new THREE.Mesh(g, floor.material);
  o.frustumCulled = false; C.out.add(o);
  return g;
}

// solo：大门先开（pre.js）——scene 里只有古堡，热身不等显卡、不占着主线程；大厅好了再 join(大厅的场景, 镜头) 搬过去。step(0–1)：热身到哪了
const nap = () => new Promise(f => setTimeout(f, 0));
const WARM = [4.86, 10.55, 11.5]; // 门缝将开、圆门打开和进厅，先各画一次。
export async function makeIntro(scene, renderer, tier = 'high', { speed = 1, cam = null, solo = false, load, step = () => { } } = {}) {
  const say = k => { if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('feast:intro', { detail: k })); }; say('prep'); const mk = k => performance.mark('开场 ' + k); // 告诉界面：加载页先别收
  const title = await readTitle(cam); let aspect = cam?.aspect || (typeof innerWidth === 'undefined' ? 16 / 9 : innerWidth / innerHeight), path = makePath(title, aspect);
  // 先让桥头的小鼠与古堡一起出画，巷子和近景在第一眼之后各自准备。
  let giveWay = nap;
  const [C,M] = await Promise.all([makeOutside(scene, renderer, tier, { back:false, load, step:()=>giveWay() }), makeIntroMouse(tier)]);
  const dur = path.dur / speed, e = new THREE.Euler(0, 0, 0, 'YXZ'), lan = new Array(LAN.n).fill(0);
  const sill = sillFloor(C);
  let AL, kit, warm = false, passed = false;
  C.alley = new THREE.Group();
  scene.add(C.alley, M.root);
  const build = async () => {
    kit = await makeKit(tier);
    AL = await makeAlley(kit, { seam: !C.seam });
    C.alley.add(AL.alley);
  };
  if (!solo) await Promise.all([C.loadNear(), build()]);
  let keep = null, went = false, late = false, lt = 0, ht = -1, done = false, hid = null, frames = 0, off = 0; const base = renderer.toneMappingExposure;
  const look = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(...title.pos), B = new THREE.Vector3(...title.look);
  const parts = () => { const L = [], go = o => { let q = false; o.traverse(c => { if (c.isLight) q = true; }); if (!q) L.push(o); else for (const c of o.children) go(c); }; for (const o of scene.children) if (![C.out, C.alley, C.sky, M.root].includes(o) && !o.isCamera) go(o); return L; }; // 灯不能藏：灯的数目一变，所有材质要重编
  let inn = null, nIn = 0; const all = () => { if (inn) for (; nIn < inn.length; nIn++) inn[nIn][0].layers.mask = inn[nIn][1]; inn = null; };
  // on：藏起来；k：0–1，已经放出来几成（按单个物体放，先全用 layers 挡住再一批批放开）
  const hide = (on, k = 0) => { if (on) { hid ||= parts().filter(o => o.visible && !o.isLight); if (k <= 0) { all(); for (const o of hid) o.visible = false; return; } if (!inn) { inn = []; nIn = 0; for (const o of hid) { o.visible = true; o.traverse(c => { if (c.material) { inn.push([c, c.layers.mask]); c.layers.mask = 0; } }); } } for (; nIn < inn.length * k; nIn++) inn[nIn][0].layers.mask = inn[nIn][1]; } else if (hid) { all(); for (const o of hid) o.visible = true; hid = null; } };
  const api = {
    dur, title, castle: C, mouse: M, hold: SHOW.hold / speed, still: 8.22 / speed,
    // 给声音和老鼠用：第几秒发生什么（已经按 speed 算好）
    cues: sounds().map(([t, name, o]) => ({ ...o, t: t / speed, name })),
    // 橘猫在第 t 秒走到哪（main.js 用），走到标题画面里它的位置正好停下
    cat: t => orange(t * speed),
    update(t, camera) {
      if (done) return;
      // 从门口到片尾都可能转屏。换样条的落点，沿用当前时间与曝光。
      if (aspect && aspect !== camera.aspect) {
        aspect = camera.aspect; const pose = titleCam(aspect);
        Object.assign(title, { pos: pose.p, look: pose.l, fov: pose.fov });
        A.fromArray(pose.p); B.fromArray(pose.l); path = makePath(title, aspect);
      }
      if (t > 0 && t < dur && !went && frames > 8) { went = true; say('go'); } if (went && !late && t * speed > 1.5) { late = true; say('late'); } if (!keep) keep = { near: camera.near, far: camera.far, camera }; const T = Math.min(path.dur, Math.max(0, t * speed)), end = t >= dur;
      if (end) { camera.position.copy(A); look.lookAt(A, B, up); camera.quaternion.setFromRotationMatrix(look); camera.fov = title.fov; renderer.toneMappingExposure = base; } else { const k = path.at(T); const w = 1 - ss(0, 1.1, T), j = T > THUD ? .0045 * Math.exp(-(T - THUD) * 8) * Math.sin((T - THUD) * 75) : 0; /* 等人推门时镜头轻轻飘；「咚」那一下地一震 */ camera.position.set(k.pos[0] + w * .45 * Math.sin(off * .42), k.pos[1] + w * .16 * Math.sin(off * .31), k.pos[2]); e.set(k.pitch + j, k.yaw, 0); camera.quaternion.setFromEuler(e); camera.fov = k.fov; renderer.toneMappingExposure = base * k.expo; }
      const outside = camera.position.z > 182; camera.near = outside ? .6 : keep.near; camera.far = outside ? 6000 : keep.far; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); for (let k = 0; k < LAN.n; k++) lan[k] = lanAt(T, k); { const c = catAt(T, camera.aspect < 1), dim = c ? c.k : 0, fl = flashAt(T); // 预热会临时借用大厅机位，只有真进厅才释放天空和远山。
        if (!passed) {
          if (!warm && camera.position.z < 84) { passed = true; C.dispose(); }
          else if (warm && camera.position.z < 84) C.out.visible = C.sky.visible = false;
          else {
            C.out.visible = C.sky.visible = true;
            C.update(T, camera, off, gateAt(T), fl);
          }
        }
        // 材质在独立图层分批画过。门没开之前，别又把巷子和外景一起画。
        C.alley.visible = T >= SHOW.gate[0] - .12;
        AL?.update(T, camera, off, { lan: dim ? lan.map(v => v * (1 - .22 * dim)) : lan, gate: gateAt(T), moon: ss(SHOW.moon[0], SHOW.moon[0] + SHOW.moon[1], T), flash: fl, cat: c, lan0: SHOW.lan, thud: SHOW.thud }); M.update(T, off, dim * ss(7.4, 8.0, T), fl * .6); } { const h = scene.userData.hallClock, d = t - lt; lt = t; if (h) { if (h.t === ht && d > 0 && d < .2) h.add(d); ht = h.t; } } // 主程序自己没推大厅的钟，才由这里推
      hide((++frames > 3 || (warm && T < SHOW.moon[0])) && T < OPEN - .1, Math.min(1, Math.max(0, (T - OPEN + 1) / .8))); // 前几帧全画一遍，让大厅和菜先编译好、贴图先上传；之后在外面时不画看不见的大厅；圆门打开以前那 0.8 秒里一批批放出来（门还关着，看不见），不挤在一帧
    },
    join(s, camera) { // 前三次两边都画（圆门刚开、进了大厅抬头那两处），画在小角上，免得第一次一起出现时卡一下
      s.add(C.out, C.alley, C.sky, M.root); M.attach(s); scene = s; hid = inn = keep = null; warm = M.frozen = true; const c = camera.clone(), vp = new THREE.Vector4(), w = went, lw = late; went = late = true; /* 热身时不告诉界面 */ frames = 0; renderer.getViewport(vp); renderer.setViewport(0, 0, 32, 18); for (const t of WARM) {
        api.update(t / speed, c);
        if (t < SHOW.moon[0]) C.out.visible = C.sky.visible = false;
        renderer.render(scene, c);
      } renderer.setViewport(vp); api.update(0, c); warm = M.frozen = false; keep = null; went = w; late = lw; frames = 9; lt = 0; ht = -1;
    },
    // 停在第 0 秒的机位等人推门：火把、雾、门缝里的光在动。t：等了几秒，只能往前走
    // 停在 hold 那一刻等大厅：火、雾、老鼠照常动，时间表不走
    wait(d) { off += Math.max(0, d) * speed; },
    idle(t, camera) { if (went) return; off = Math.max(off, t * speed, 1e-4); api.update(0, camera); },
    dispose() { if (done) return; done = true; mk('放完'); if (keep) { keep.camera.near = keep.near; keep.camera.far = keep.far; keep.camera.updateProjectionMatrix(); } hide(false); renderer.toneMappingExposure = base; sill.dispose(); M.dispose(); AL?.dispose(); kit?.dispose(); C.alley.removeFromParent(); if (!passed) C.dispose(); mk('拆完'); },
  };
  // 先热身，全在加载页后面做完：贴图一张张传、材质一小批一小批先画（切成小块，进度条才不会停住），再按真的大小画第一帧，连着几帧都顺了才放行
  { let flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); /* 等显卡 */ const c = new THREE.PerspectiveCamera(40, 16 / 9, .6, 6000), gl = renderer.getContext(), px = new Uint8Array(4), vp = new THREE.Vector4(), G = [C.out, C.alley, C.sky, M.root];
    const tick = () => new Promise(f => { let d = 0; const g = () => { if (!d) { d = 1; f(performance.now()); } }; requestAnimationFrame(g); setTimeout(g, 80); }), small = () => { renderer.getViewport(vp); /* 每次现记：加载时窗口可能变大小 */ renderer.setViewport(0, 0, 32, 18); renderer.render(scene, c); renderer.setViewport(vp); flush(); };
    const Q = [], mkf = () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return f; }, ready = f => { if (f && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED) return false; gl.deleteSync(f); return true; }; if (solo) flush = () => { }; // solo：一口气全送进显卡排队编。主线程正忙着搭大厅，常常半秒多顾不上这边；以前只排 3 样，显卡就空等着
    api.update(0, c); hide(true); mk('搭好'); await tick(); step(.3); await renderer.compileAsync(scene, c); mk('编译好'); step(.45);
    const tx = new Set(), ms = []; for (const g of G) g.traverse(o => { if (!o.material) return; ms.push(o); for (const m of [o.material].flat()) for (const v of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u.value), ...Object.values(C.U || {}).map(u => u.value)]) if (v?.isTexture && !v.isRenderTargetTexture && !v.isDepthTexture && v.image) tx.add(v); });
    let t0 = performance.now(); for (const v of tx) { renderer.initTexture(v); if (performance.now() - t0 > 6) { flush(); await tick(); t0 = performance.now(); } } mk('贴图传好');
    const nm = ms.length;
    const vis = G.map(g => g.visible), mask = ms.map(o => o.layers.mask), cull = ms.map(o => o.frustumCulled); for (const g of G) g.visible = true; for (const o of ms) { o.layers.mask = 0; o.frustumCulled = false; }
    for (let i = 0, n = 2, tb = performance.now(); i < nm;) { const a = i; t0 = performance.now(); for (; i < Math.min(nm, a + n); i++) ms[i].layers.mask = mask[i]; small(); for (let k = a; k < i; k++) ms[k].layers.mask = 0; const d = performance.now() - t0; n = d > 24 ? Math.max(1, n >> 1) : d < 10 ? Math.min(12, n + 1) : n; if (solo) { n = 1; Q.push(mkf()); if (performance.now() - tb > 14) { await new Promise(k => setTimeout(k)); tb = performance.now(); } while (i >= nm && Q.length) { while (Q.length && ready(Q[0])) Q.shift(); step(.45 + .5 * (1 - Q.length / nm)); if (Q.length) await new Promise(k => setTimeout(k, 4)); } } else await tick(); }
    ms.forEach((o, i) => { if (i < nm) o.layers.mask = mask[i]; o.frustumCulled = cull[i]; }); G.forEach((g, i) => g.visible = vis[i]); mk('材质画过'); hide(false);
    api.more = async (rest, pausePrime) => {
      if (!solo) return;
      giveWay = rest;
      const near = C.loadNear();
      near.catch(() => {}); // 和巷子并行，下面统一报错
      await build();
      // 只在巷子的贴图已经解码、即将上传的短时间里让预编译让路。
      const resume = await pausePrime();
      await rest();
      const batch = [], textures = new Set();
      C.alley.traverse(o => {
        if (!o.material) return;
        batch.push([o, o.layers.mask, o.frustumCulled]);
        o.layers.mask = 0;
        for (const m of [o.material].flat()) for (const t of [...Object.values(m), ...Object.values(m.uniforms || {}).map(u => u.value)])
          if (t?.isTexture && t.image && !t.isRenderTargetTexture && !tx.has(t)) textures.add(t);
      });
      for (const t of textures) {
        renderer.initTexture(t);
        await rest();
      }
      // 大张墙贴图上传时会等同一画布上的编译。传完再编，不把两份等待叠到一帧里。
      await rest();
      await renderer.compileAsync(C.alley, c, scene);
      const d = c.clone(); d.layers.set(31); scene.traverse(o => { if (o.isLight) o.layers.enable(31); });
      const seen = new Set();
      for (const [o, mask, culled] of batch) {
        const key = [o.isInstancedMesh, o.isSkinnedMesh, !!o.instanceColor, ...[o.material].flat().map(m => m.uuid)].join('/');
        if (seen.has(key)) { o.layers.mask = mask; continue; }
        seen.add(key);
        await rest();
        C.alley.visible = true;
        o.layers.set(31); o.frustumCulled = false;
        renderer.getViewport(vp); renderer.setViewport(0, 0, 32, 18);
        renderer.render(scene, d);
        C.alley.visible = false;
        renderer.setViewport(vp); o.layers.mask = mask; o.frustumCulled = culled;
      }
      resume?.();
      await near;
    };
    for (const t of solo ? [0] : [...WARM, 0]) { api.update(t / speed, c); small(); await tick(); } mk('三处画过');
    const sz = renderer.getSize(new THREE.Vector2()); c.aspect = sz.x / sz.y; frames = 9; if (solo) { api.update(0, c); renderer.render(scene, c); } else for (let i = 0, ok = 0, p = await tick(); i < 60 && ok < 4; i++) { api.update(0, c); renderer.render(scene, c); if (!i) flush(); const n = await tick(); ok = n - p < 26 ? ok + 1 : 0; p = n; if (performance.now() - t0 > 4000) break; } mk('顺了');
    keep = null; frames = 9; hide(false); renderer.toneMappingExposure = base; }
  say('ready');
  return api;
}
