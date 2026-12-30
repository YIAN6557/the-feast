// 老鼠的画面：把 mouse.js 算出来的状态变成动作。只读状态，不改位置、不改判定。
// 底子是「发呆」那段动作，走、跑、跳、停、藏、输都在这里算出来：
//   脚：落地就钉在世界里那一点，腿用反算去够它，所以不滑、不陷；脚步相位跟着走过的路，和脚步声对得上
//   身子：前冲、后仰、内倾、蹲，都是弹簧，会过一点头再回来
//   耳朵、尾巴、毛：更软的弹簧，慢半拍跟着
//   蹲下躲（m.duck）：坐成一个圆球，两只小肉掌捂眼睛（姿势全在 HUG 和 hug/cover/earDown 里）；光斑靠近（m.lit）就抖，走开了偷看一眼；爬的时候一拱一拱。接着跑（m.back）：晃晃头站稳；m.ghost 大于 0 时一亮一暗
import * as THREE from 'three';
import { RUN, WALK, STRIDE } from './mouse.js';
import { SURF } from './world.js';
import { BALL, GOAL, POT } from './layout.js';
import { local, SNAP, LID } from './traps.js';
import { GULP } from './cats.js';
import { dressMouse } from './view_mouse_fur.js';
// 只把当前局的显示锚点交给绸带和桃子，游戏状态本身不挂显示对象。
const poses = new WeakMap();
export const mousePose = g => poses.get(g);
// trapIron 的转轴和横梁。横梁合在木板上，尾巴被压在它的下沿。
export const JAW = { axis: .158, drop: .018, reach: .585, shut: Math.PI + .046, pin: .115 };
const V3 = THREE.Vector3, QT = THREE.Quaternion, PI = Math.PI, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), bell = x => x <= 0 || x >= 1 ? 0 : Math.sin(x * PI);
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), q1 = new QT(), q2 = new QT(), q3 = new QT(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), m1 = new THREE.Matrix4(), e1 = new THREE.Euler(); let dtt = 1 / 60;
const LR = [['L', 1], ['R', -1]]; // 骨头名字里的 L 在 +x 那边；耳朵、胡须的 L 在 -x 那边
// 抱头坐成球（老鼠自己的坐标：+x 它的左边，+y 上，+z 前）。脊梁每一根：高、前后、往前弯多少、多大；手的数都在「头」里量
const HUG = { Pelvis: [.104, -.050, -.10, 1.05], Waist: [.135, -.050, .15, 1.08], Spine01: [.165, -.036, .55, 1.03], Spine02: [.160, -.004, .95, .95], Head: [.074, .055, .62, 1], peek: [.42, .12, .012, .012],
  cl: [.05, .150, .012, .6, 0, 0, .9], sh: [.100, .135, .030], el: [.205, .125, .060], el2: [.180, .065, .085], fat: [1.25, 1.2], hand: [.068, .098, .086], hand2: [.090, -.005, .105], fing: [-.5, .86, .05], fing2: [-.35, .5, .8], out: [.72, .1, .70], out2: [.2, 1, .2], paw: 1.2, eye: [.40, .006, .25], elbow: .35, ear: [.3, .3, 1.5, .2, 0, .8], tail: [.30, 1.95, .20, -.01, 1], foot: [.075, .085] };
const HIP = 0.13, REACH = 0.17; // 胯有多高（前倾后仰绕着它转）；一只脚踩住时身子能走多远

// 弹簧：k 越大越硬，c 越小晃得越久
class Sp { constructor(k, c) { this.k = k; this.c = c; this.x = this.v = 0; } to(t, dt) { this.v += ((t - this.x) * this.k - this.v * this.c) * dt; this.x += this.v * dt; return this.x; } zero() { this.x = this.v = 0; } }

const kr0 = g => g ? 1 : 0, near0 = (g, m) => { let b = null, d = 12; for (const c of g.cats) { const e = Math.abs(c.z - m.z); if (e < d) { d = e; b = c; } } return b; };

export class MouseView {
  constructor(scene, m) {
    this.contacts = []; this.mouth = new V3(); this.face = new V3(); this.crown = new V3();
    this.cupStill = false; this.tailOut = 0;
    this.o = new THREE.Group(); this.tilt = new THREE.Group(); this.back = new THREE.Group(); this.o.add(this.tilt); this.tilt.add(m); this.m = m; m.position.x -= 0.021; /* 模型身子偏了一点，挪回正中 */ this.o.rotation.order = 'YXZ';
    const W = dressMouse(m, m.userData.tier); this.thin = W.thin; this.mesh = W.body; this.fur = W.shell; this.U = W.U; this.uFloor = W.U.uFloor; this.uRim = W.U.uRim; { const t = this.mesh.material; t.emissive.set('#ffffff'); t.emissiveIntensity = 0.08; } /* 自带一点亮度，背光时不至于黑成一团 */ scene.add(this.o);
    this.b = {}; m.traverse(o => { if (o.isBone) this.b[o.name] = o; }); this.rest = {}; this.rp = {}; for (const k in this.b) { this.rest[k] = this.b[k].quaternion.clone(); this.rp[k] = this.b[k].position.clone(); }
    // 绑定姿势（两脚平踩、两手平举）里每根骨头在哪、朝哪：反算腿和手要用
    this.o.updateMatrixWorld(true); this.bp = {}; this.bq = {}; for (const k in this.b) { this.bp[k] = this.b[k].getWorldPosition(new V3()); this.bq[k] = this.b[k].getWorldQuaternion(new QT()); }
    this.s0 = this.b.Head.getWorldScale(new V3()).y; for (const [k] of LR) this.b[k + '_ElbowShareBone'].scale.setScalar(1e-4); /* 小肉掌平时藏起来 */ this.mx = new THREE.AnimationMixer(m.children[0]); this.act = {}; for (const c of m.userData.animations) { if (c.name === 'run' || c.name.startsWith('jump')) continue; this.dedrift(c); const a = this.mx.clipAction(c); a.play(); a.setEffectiveWeight(0); this.act[c.name] = a; }
    this.w = { idle: 1, look_around: 0, scared_01: 0 }; this.t = 0; this.foot = LR.map(() => ({ w: new V3(), r: new V3(), r0: new V3(), mode: 'new', u0: 0, t: 0, pit: 0, yaw: 0 }));
    this.sp = { pitch: new Sp(150, 13), roll: new Sp(150, 14), duckc: new Sp(330, 17), cow: new Sp(520, 33), hy: new Sp(90, 13), hp: new Sp(130, 14), hr: new Sp(110, 13), sy: new Sp(110, 15), sx: new Sp(110, 15), sz: new Sp(110, 15) };
    for (const k of ['kr', 'amp', 'air', 'sit', 'climb', 'carry', 'flail', 'flat', 'hold', 'duck', 'red', 'cupk', 'sink', 'alert', 'cringe', 'hide', 'flatEar', 'sniff', 'scratch', 'back2', 'tug', 'scr', 'crawl', 'shiver', 'dk0', 'lit0']) this[k] = 0; this.upT = 9; /* 站起来几秒了 */ this.pk = { t: 9, s: 1, wait: 1.2 }; /* 偷看一眼 */
    this.snap = {}; for (const k in this.b) this.snap[k] = this.rest[k].clone(); this.last = null; this.gp = 0; this.aF = 0; this.vF = 0; this.idle = { k: '', t: 0, wait: 0.8, n: 0, s: 1 }; this.wall = null; this.wallN = 0; this.aq = {}; this.hyaw = 0; this.hx = this.hz = 0; this.gl = { on: false, t: 9, a: 0 };
    const tail = [...Array(8)].map((_, i) => 'Tail' + i), tip = (a, b, k) => this.bp[b].clone().sub(this.bp[a]).multiplyScalar(k).add(this.bp[b]);
    this.chains = [this.chain('Pelvis', tail, tip('Tail6', 'Tail7', 0.8), i => mix(0.34, 0.05, Math.min(1, i / 5)), 0.80, 0.5, 0.35), this.chain('Head', ['L_Ear0', 'L_Ear1'], tip('L_Ear0', 'L_Ear1', 1.1), i => i < 2 ? 0.60 : 0.46, 0.66, 0.86, 0), this.chain('Head', ['R_Ear0', 'R_Ear1'], tip('R_Ear0', 'R_Ear1', 1.1), i => i < 2 ? 0.60 : 0.46, 0.66, 0.86, 0)];
  }
  // 玩到一半降到低档：在后台换成低档的形状（load = assets.js 的 loadMouse）。换不成就照旧用高档的，不影响玩
  async slim(load) { if (this.slimmed || this.m.userData.tier === 'low') return; this.slimmed = true; const wait = () => new Promise(r => setTimeout(r, 50)); try { const m = await load('low'); await wait(); await this.thin(m, wait); } catch (e) { console.warn('老鼠没换成低档：' + e.message); } }
  // 动作文件自己会往前走一点，减掉
  dedrift(c) { const t = c.tracks.find(t => t.name.startsWith('Hip.') && t.name.endsWith('position')); if (!t) return; const v = t.values, n = t.times.length, T = t.times[n - 1] || 1, h = this.rp.Hip; for (let a = 0; a < 3; a++) { const s = v[a], e = v[(n - 1) * 3 + a]; for (let i = 0; i < n; i++) v[i * 3 + a] += h.getComponent(a) - s - (e - s) * t.times[i] / T; } }

  // ———— 骨头 ————（算姿势的时候 o 和 tilt 都是不动的，所以「世界」就是老鼠自己的坐标：+z 朝前，+y 朝上，+x 是它的左边）
  bend(name, axis, a) { const b = this.b[name]; if (!b || !a) return; b.parent.getWorldQuaternion(q1); q3.setFromAxisAngle(axis, a); b.quaternion.premultiply(q1.clone().invert().multiply(q3).multiply(q1)); b.updateMatrixWorld(true); }
  // 两节的反算：a 根部、b 中间、c 末端；够不着就把骨头拉长一点（最多 max 倍；loose 大于 1：多拉长一点，肘弯出来）。返回末端那根的父骨头朝向
  // 把一根骨头直接放到（老鼠自己坐标里的）某处、某个朝向、某个大小；e 是占几成
  place(k, p, q, s, e) { s *= this.s0; const b = this.b[k], P = b.parent; P.matrixWorld.decompose(v5, q3, v4); const ps = v4.x; if (e < 1) { p.lerp(b.getWorldPosition(v5), 1 - e); b.getWorldQuaternion(q2); q2.slerp(q, e); s = mix(ps, s, e); } else q2.copy(q); b.position.copy(p).applyMatrix4(m1.copy(P.matrixWorld).invert()); b.quaternion.copy(q3.invert().multiply(q2)); b.scale.setScalar(s / ps); b.updateMatrixWorld(true); }
  // 胳膊：从 p 伸到 to，顺着胳膊拉长、不变细。拉长以后孩子会歪，所以下面几根都直接写矩阵
  put(k, p, q, s, e, c, to) { const b = this.b[k]; b.userData.q = q.clone(); const B = m1.copy(b.parent.matrixWorld).invert().clone(), M = new THREE.Matrix4(); let sx = s; if (c) { const L0 = this.bp[c].distanceTo(this.bp[k]), ax = this.bp[c].clone().sub(this.bp[k]).normalize().applyQuaternion(this.bq[k].clone().invert()), L = mix(L0, to.distanceTo(p), 1); sx = L / L0; const d = sx - s; M.set(s + d * ax.x * ax.x, d * ax.x * ax.y, d * ax.x * ax.z, 0, d * ax.y * ax.x, s + d * ax.y * ax.y, d * ax.y * ax.z, 0, d * ax.z * ax.x, d * ax.z * ax.y, s + d * ax.z * ax.z, 0, 0, 0, 0, 1); } else M.makeScale(s, s, s);
    b.matrixAutoUpdate = false; b.matrix.multiplyMatrices(B, new THREE.Matrix4().compose(p, q, new V3(this.s0, this.s0, this.s0)).multiply(M)); b.updateMatrixWorld(true); }
  // ———— 抱头坐成一个圆球 ————  屁股坐地，背拱起来，下巴收进胸口，头也挨着桌布
  hug(e, pk, pkS, shv) {
    for (const k of ['Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'NeckTwist02', 'Head']) { this.b[k].position.copy(this.rp[k]); this.b[k].scale.setScalar(1); } this.b.Hip.updateMatrixWorld(true); if (e <= 0.001) return;
    e = Math.min(1, e); const T = this.t, br = 0.004 * Math.sin(T * 3.1) * (1 - shv), ts = Math.sin(T * 71) * shv, H = HUG;
    for (const k of ['Pelvis', 'Waist', 'Spine01', 'Spine02']) { const [y, z, a, s] = H[k]; this.place(k, new V3(0, y + br * (k === 'Pelvis' ? 0 : 1) + 0.002 * ts, z), new QT().setFromAxisAngle(X, a).multiply(this.bq[k]), s + br, e); }
    { const [y, z, a, s] = H.Head, u = new QT().setFromEuler(new THREE.Euler(a - 0.30 * pk, pk * pkS * H.peek[0], -pk * pkS * H.peek[1] + 0.03 * ts, 'YXZ')); this.hq = u.clone(); this.place('NeckTwist01', new V3(0, y + 0.035, z - 0.03), u.clone().multiply(this.bq.NeckTwist01), 1, e); this.place('Head', new V3(pk * pkS * H.peek[2], y + 0.6 * br + pk * H.peek[3], z), u.multiply(this.bq.Head), s, e); }
  }
  // 两只手捂住眼睛：肩膀 → 肘（往外撑）→ 手腕（贴着脸），手换成并拢的小肉掌。偷看：放下一只，那只眼睛睁大
  cover(e, pk, pkS, up, shv) {
    const b = this.b, H = HUG, ARM = ['_Upperarm', '_Forearm', '_Hand', '_ElbowShareBone']; for (const [k] of LR) { for (const n of ARM) b[k + n].matrixAutoUpdate = true; for (const n of ['_Clavicle', '_Forearm', '_Hand']) { b[k + n].position.copy(this.rp[k + n]); b[k + n].scale.setScalar(1); } b[k + '_ElbowShareBone'].scale.setScalar(1e-4); b[k + '_Eye'].scale.setScalar(1); b[k + '_Eye'].position.copy(this.rp[k + '_Eye']); b[k + '_Eye'].quaternion.copy(this.rest[k + '_Eye']); b[k + '_Clavicle'].updateMatrixWorld(true); } if (e <= 0.001) return;
    e = Math.min(1, e); const T = this.t, hq = b.Head.getWorldQuaternion(new QT()).multiply(q1.copy(this.bq.Head).invert()), hp = b.Head.getWorldPosition(new V3()), dir = (k, a, c, d) => new QT().setFromUnitVectors(this.bp[k + c].clone().sub(this.bp[k + a]).normalize(), d.clone().normalize()).multiply(this.bq[k + a]);
    for (const [k, n] of LR) {
      const dn = clamp(pk * (n === pkS ? 1 : 0) + up), j = 0.004 * Math.sin(T * 83 + n) * shv, m3 = (a, c, y = 0) => new V3(n * mix(a[0], c[0], dn), mix(a[1], c[1], dn) + y, mix(a[2], c[2], dn)), now = [0, 1, 2].map(i => [b[k + ARM[i]].getWorldPosition(new V3()), b[k + ARM[i]].getWorldQuaternion(new QT())]);
      const sh = new V3(n * H.sh[0], H.sh[1], H.sh[2]), el = m3(H.el, H.el2, j), h = m3(H.hand, H.hand2, j).applyQuaternion(hq).add(hp), f = m3(H.fing, H.fing2).applyQuaternion(hq).normalize(), o = m3(H.out, H.out2).applyQuaternion(hq); o.addScaledVector(f, -o.dot(f)).normalize(); const w = h.clone().addScaledVector(f, -0.026 * H.paw).addScaledVector(o, -0.004);
      this.place(k + '_Clavicle', new V3(n * H.cl[0], H.cl[1], H.cl[2]), new QT().setFromEuler(e1.set(H.cl[3], n * H.cl[4], n * H.cl[5])).multiply(this.bq[k + '_Clavicle']), H.cl[6], e);
      for (const [i, p] of [[0, sh], [1, el], [2, w]]) now[i][0].lerp(p, e); const [A, B, C] = now, fw = dir(k, '_Forearm', '_Hand', C[0].clone().sub(B[0]));
      this.put(k + '_Upperarm', A[0], A[1].slerp(dir(k, '_Upperarm', '_Forearm', B[0].clone().sub(A[0])), e), mix(1, H.fat[0], e), e, k + '_Forearm', B[0]); this.put(k + '_Forearm', B[0], B[1].slerp(fw, e), mix(1, H.fat[1], e), e, k + '_Hand', C[0]); this.put(k + '_Hand', C[0], C[1].slerp(fw.multiply(this.bq[k + '_Forearm'].clone().invert()).multiply(this.bq[k + '_Hand']), e), mix(1, 0.12, e), e);
      this.put(k + '_ElbowShareBone', h.lerp(C[0], 1 - e), new QT().setFromRotationMatrix(m1.makeBasis(new V3().crossVectors(f, o), f, o)), Math.max(1e-4, H.paw * ss(0.15, 0.7, e)), 1);
    }
    { const E1 = b[(pkS > 0 ? 'L' : 'R') + '_Eye']; const n = pkS; E1.quaternion.copy(this.rest[E1.name]); E1.scale.setScalar(1 + H.eye[0] * pk); E1.position.copy(this.rp[E1.name]); if (pk > 0) { const o = new V3(n * 0.62, 0.05, 0.78).normalize().applyQuaternion(hq); E1.updateMatrixWorld(true); E1.position.copy(E1.parent.worldToLocal(E1.getWorldPosition(new V3()).addScaledVector(o, H.eye[1] * pk))); this.bend(E1.name, o, n * H.eye[2] * pk); } E1.updateMatrixWorld(true); } // 睁大，内侧眉头抬起来
  }
  // 耳朵贴着脑袋往下耷拉，两边一样；偷看的那边抬起来一点
  earDown(e, pk, pkS, shv) {
    e = Math.min(1, e); const b = this.b, hq = b.Head.getWorldQuaternion(new QT()).multiply(q1.copy(this.bq.Head).invert()), E = HUG.ear; for (const [k, n] of [['L_Ear', -1], ['R_Ear', 1]]) { const up = pk * (n === pkS ? 0.45 : 0.2), j = 0.12 * Math.sin(this.t * 81 + n) * shv, q = hq.clone(); for (const i of [0, 1]) { const o = i * 3, B = b[k + i]; q.multiply(new QT().setFromEuler(e1.set(-(E[o] + j), n * E[o + 1], -n * (E[o + 2] - up * E[o + 2] + j)))); B.parent.getWorldQuaternion(q1).invert(); B.quaternion.slerp(q1.multiply(q2.copy(q).multiply(this.bq[k + i])), e); B.updateMatrixWorld(true); } }
  }
  // 胳膊一格最多转多少：平常的姿势和捂脸差得接近半圈，中间会忽然换一边转，手就跳了
  slow(k, dt) { for (const p of ['_Upperarm', '_Forearm']) { const o = this.b[k + p], q = this.aq[k + p]; if (q) { const a = q.angleTo(o.quaternion), m = 21 * dt; if (a > m) o.quaternion.copy(q.slerp(o.quaternion, m / a)); q.copy(o.quaternion); } } this.b[k + '_Upperarm'].updateMatrixWorld(true); }
  reach(a, b, c, end, pole, max, w = 1, loose = 1) {
    const A = this.b[a], B = this.b[b], C = this.b[c], h = A.getWorldPosition(v1), d = v2.copy(end).sub(h); let l1 = this.bp[a].distanceTo(this.bp[b]), l2 = this.bp[b].distanceTo(this.bp[c]), L = Math.max(1e-3, d.length()); const st = clamp(L / ((l1 + l2) * 0.985) * loose, 1, max); l1 *= st; l2 *= st; L = clamp(L, Math.abs(l1 - l2) * 1.05, (l1 + l2) * 0.999); d.normalize(); const ca = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), P = v3.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), k = v4.copy(d).multiplyScalar(l1 * ca).addScaledVector(P, l1 * Math.sqrt(1 - ca * ca));
    const qa = q1.setFromUnitVectors(v5.copy(this.bp[b]).sub(this.bp[a]).normalize(), v3.copy(k).normalize()).multiply(this.bq[a]), e = v5.copy(d).multiplyScalar(L).sub(k).normalize(), qb = q2.setFromUnitVectors(v3.copy(this.bp[c]).sub(this.bp[b]).normalize(), e).multiply(this.bq[b]);
    A.parent.getWorldQuaternion(q3).invert(); q3.multiply(qa); w < 1 ? A.quaternion.slerp(q3, w) : A.quaternion.copy(q3); q3.copy(qa).invert().multiply(qb); w < 1 ? B.quaternion.slerp(q3, w) : B.quaternion.copy(q3); B.position.copy(this.rp[b]).multiplyScalar(mix(1, st, w)); C.position.copy(this.rp[c]).multiplyScalar(mix(1, st, w)); A.updateMatrixWorld(true); return qb;
  }
  // 腿：脚趾根放到 toe，脚面朝向 rot，脚跟抬起 pit（正的是踮脚）
  leg(S, side, toe, rot, pit) {
    const F = S + '_Foot', T = S + '_ToeBase', C = S + '_Calf', H = S + '_Thigh', Rf = new QT().setFromAxisAngle(X, pit).premultiply(rot), ank = v5.copy(this.bp[T]).sub(this.bp[F]).applyQuaternion(Rf).negate().add(toe).clone(); this.reach(H, C, F, ank, new V3(side * 0.4, 0.1, 1), 1.55);
    // 大腿骨带着整块屁股：转多了皮会裂开。只转 45%，剩下的让小腿去够（小腿可以拉长一点）
    const h = this.b[H], c = this.b[C], f = this.b[F]; h.parent.getWorldQuaternion(q1); q2.copy(q1).multiply(this.rest[H]); q3.copy(q1).multiply(h.quaternion); q2.slerp(q3, 0.45); h.quaternion.copy(q1.invert().multiply(q2)); c.position.copy(this.rp[C]); h.updateMatrixWorld(true); const kn = c.getWorldPosition(v1), d = v2.copy(ank).sub(kn), l = Math.max(0.012, d.length()), qb = new QT().setFromUnitVectors(v3.copy(this.bp[F]).sub(this.bp[C]).normalize(), d.normalize()).multiply(this.bq[C]); h.getWorldQuaternion(q1); c.quaternion.copy(q1.invert().multiply(qb)); f.position.copy(this.rp[F]).multiplyScalar(l / this.bp[F].distanceTo(this.bp[C])); c.updateMatrixWorld(true);
    this.b[F].quaternion.copy(qb.invert().multiply(q3.copy(Rf).multiply(this.bq[F]))); q3.setFromAxisAngle(X, pit > 0 ? -pit * 0.75 : 0); this.b[T].quaternion.copy(q1.copy(Rf).multiply(this.bq[F]).invert().multiply(q2.copy(Rf).multiply(q3).multiply(this.bq[T]))); this.b[F].updateMatrixWorld(true);
  }

  // ———— 软的东西：尾巴、耳朵 ————  一串点，各自想回到原来的样子，慢半拍；carry 是跟着身子平移多少（剩下的是风）
  chain(base, names, tip, stiff, damp, carry, grav) { const inv = m1.compose(this.bp[base], this.bq[base], new V3(1, 1, 1)).invert().clone(), pts = [...names.map(n => this.bp[n].clone()), tip.clone()]; return { base, names, stiff, damp, carry, grav, off: pts.map(p => p.clone().applyMatrix4(inv)), len: pts.slice(1).map((p, i) => p.distanceTo(pts[i])), P: pts.map(() => new V3()), O: pts.map(() => new V3()), q: new QT(), on: false }; }
  soft(c, g, dx, dy, dz, lead) {
    const B = this.b[c.base], n = c.P.length, floor = c.grav ? (g.over ? g.m.y : this.o.position.y) + 0.011 : -99; B.matrixWorld.decompose(v1, q1, v2); m1.compose(v1, q1, v2.set(1, 1, 1)); const T = i => v3.copy(c.off[i]).applyQuaternion(c.q).multiplyScalar(this.sc || 1).applyMatrix4(m1);
    // 根那一点在骨头里的位置不变，转的是后面的
    const root = this.b[c.names[0]].getWorldPosition(v4).clone(), r0 = c.off[0]; const tgt = i => v3.copy(c.off[i]).sub(r0).applyQuaternion(c.q).applyQuaternion(q1).add(root); void T;
    if (!c.on) { for (let i = 0; i < n; i++) { c.P[i].copy(tgt(i)); c.O[i].copy(c.P[i]); } c.on = true; }
    for (let i = 0; i < n; i++) { const p = c.P[i], o = c.O[i]; if (i === 0) { o.copy(p); p.copy(root); continue; } p.x += dx * c.carry; p.y += dy * c.carry; p.z += dz * c.carry; o.x += dx * c.carry; o.y += dy * c.carry; o.z += dz * c.carry; const vx = (p.x - o.x) * c.damp, vy = (p.y - o.y) * c.damp, vz = (p.z - o.z) * c.damp; o.copy(p); p.x += vx; p.y += vy - c.grav * 11 * dtt * dtt; p.z += vz; const t = tgt(i); if (lead) lead(t, i); p.lerp(t, c.stiff(i)); }
    for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) { const p = c.P[i], a = c.P[i - 1]; v5.copy(p).sub(a); v5.divideScalar(v5.length() || 1); if (c.grav && i > 1) { v3.copy(a).sub(c.P[i - 2]).normalize(); const w = v5.angleTo(v3); if (w > 0.46) v5.lerp(v3, 1 - 0.46 / w).normalize(); /* 尾巴一节最多弯这么多，不折硬角 */ } p.copy(a).addScaledVector(v5, c.len[i - 1] * (this.sc || 1)); if (p.y < floor && a.y >= floor - 0.05) p.y = floor; }
    for (let i = 0; i < n - 1; i++) { const b = this.b[c.names[i]], ch = i < n - 2 ? this.rp[c.names[i + 1]] : null, d = v3.copy(c.P[i + 1]).applyMatrix4(m1.copy(b.parent.matrixWorld).invert()).sub(b.position).normalize(), r = this.rest[c.names[i]]; if (ch) v5.copy(ch).normalize(); else v5.copy(this.tipDir(c)); d.applyQuaternion(q2.copy(r).invert()); b.quaternion.copy(r).multiply(q3.setFromUnitVectors(v5, d)); b.updateMatrixWorld(true); }
  }
  // 倒数第二点是横梁下的尾骨。最后一小截留在横梁外面，尾尖还在抖。
  taut(c, s, k) {
    const a = s.yaw || 0, x = Math.cos(a), z = Math.sin(a), P = c.P, j = P.length - 2;
    this.b.Tail0.getWorldPosition(P[0]);
    const pin = P[j].set(s.x + z * JAW.reach, JAW.pin, s.z + x * JAW.reach);
    const slack = Math.max(0, .52 - P[0].distanceTo(pin));
    for (let i = 1; i < j; i++) {
      const u = i / j, p = P[i].lerpVectors(P[0], pin, u);
      p.x += x * slack * .33 * bell(u); p.z -= z * slack * .33 * bell(u);
      p.y = Math.max(.153, p.y + (.012 * Math.sin(this.t * 60) * k - .12 * slack) * bell(u));
    }
    const flick = .023 * Math.sin(this.t * 29);
    P[j + 1].set(pin.x + z * .069 + x * flick, .119, pin.z + x * .069 - z * flick);
    this.fitTail(c);
  }
  tipDir(c) { if (!c.tl) { const n = c.names.length, l = c.names[n - 1], q = this.bq[c.base]; c.tl = c.off[n].clone().sub(c.off[n - 1]).applyQuaternion(q).applyQuaternion(this.bq[l].clone().invert()).normalize(); } return c.tl; }

  // 尾根仍接在骨盆。先伏低再探出杯沿，停下时沿原路向内卷，杯落桌前先收好。
  cupTail(c, g, yaw, out) {
    const b = this.b, X = Math.cos(yaw), Z = Math.sin(yaw), P = c.P;
    b.Tail0.getWorldPosition(P[0]); c.O[0].copy(P[0]);
    for (let i = 1; i < P.length; i++) {
      const u = i / 8, t = u * (2.1 - u * 1.1);
      const x = -.20 * Math.sin(u * 2.3) + (.09 * Math.sin(this.t * 12 - u * 3) + .10) * u * out;
      const z = -.16 * Math.sin(u * 2.9) * (1 - out) - .61 * u * out;
      const p = P[i].copy(P[0]);
      p.x += x * X + z * Z; p.z += z * X - x * Z;
      p.y = mix(p.y, g.m.y + .022, Math.min(1, t * 1.22)) + out * .045 * ss(.72, 1, u);
    }
    this.fitTail(c);
  }

  // 盖子往下压，尾巴先贴桌钻出边沿，挣扎时末段才向上卷。
  rimTail(c, brace, t) {
    const { a, k } = brace, x = Math.cos(a), z = Math.sin(a), P = c.P;
    this.b.Tail0.getWorldPosition(P[0]);
    for (let i = 1; i < P.length; i++) {
      const u = i / (P.length - 1), curl = ss(.24, 1, u) * ss(.015, .18, t);
      const r = .47 * u - .054 * curl, sway = .13 * Math.sin(PI * u * .8) + .17 * curl * Math.sin(14 * t - 1.8 * u);
      const y = mix(P[0].y, .027, ss(0, .84, u)) + curl * (.14 + .10 * Math.sin(21 * t - u * 4));
      P[i].lerp(v3.set(P[0].x + z * r + x * sway, y, P[0].z + x * r - z * sway), k);
    }
    this.fitTail(c);
  }

  fitTail(c) {
    const b = this.b;
    for (let i = 1; i < c.P.length; i++) {
      const p = c.P[i]; c.O[i].copy(p);
      const bone = b[c.names[i - 1]], next = c.names[i], rest = this.rest[bone.name];
      const d = bone.parent.worldToLocal(v3.copy(p)).sub(bone.position).applyQuaternion(q2.copy(rest).invert());
      const aim = next ? this.rp[next] : this.tipDir(c);
      if (next) b[next].position.copy(aim).multiplyScalar(d.length() / aim.length());
      bone.quaternion.copy(rest).multiply(q1.setFromUnitVectors(v5.copy(aim).normalize(), d.normalize()));
      bone.updateMatrixWorld(true);
    }
    c.on = this.stretched = true;
  }

  step(g, dt) {
    const m = g.m, E = g.win, O = g.over, dead = O ? O.kind : '', w = this.w, b = this.b, S = this.sp, world = g.world, rate = r => 1 - Math.exp(-dt * r), L = (k, v, r) => { this[k] += (v - this[k]) * rate(r); }; this.t += dt; dtt = dt; const T = this.t;
    this.contacts.length = 0; this.resplash = null;
    if (!this.last || this.last.g !== g) { poses.set(g, this); this.tailOut = 0; }
    this.cupStill = !!m.cup && !m.air && m.speed < .12;
    this.tailOut = m.cup ? clamp(this.tailOut + dt * (this.cupStill ? -17 : 8)) : 0;
    if (this.smile) { b.Head.scale.setScalar(1); for (const [k] of LR) {
      const eye = b[k + '_Eye']; eye.scale.setScalar(1); eye.position.copy(this.rp[eye.name]);
    } }
    const smile = this.smile = E ? ss(5.38, 5.97, E.t) : 0;
    this.U.uGlow.value = smile;
    // 按桃塔灯区渐入渐出。镜头拉近、转到另一边和拉远时，毛色都跟着鼠的位置走。
    this.U.uChestnut.value = 1 - ss(2.9, 5.8, Math.hypot(m.x - GOAL.x, m.z - GOAL.z));
    // ———— 这一格走了多远、转了多少、加速多少 ————
    let l = this.last; if (!l || Math.hypot(m.x - l.x, m.z - l.z) > 0.5 && !O || l.g !== g) { l = this.last = { x: m.x, y: m.y, z: m.z, yaw: m.yaw, phase: m.phase, air: false, vy: 0, g }; this.gp = m.phase; this.vF = this.aF = 0; for (const k in S) S[k].zero(); for (const f of this.foot) f.mode = 'new'; for (const c of this.chains) c.on = false; this.hide = this.hyaw = 0; }
    const dx = m.x - l.x, dy = m.y - l.y, dz = m.z - l.z, sinY = Math.sin(m.yaw), cosY = Math.cos(m.yaw), fx = -sinY, fz = -cosY, lx = -cosY, lz = sinY /* 它的左边 */, dph = Math.abs(m.phase - l.phase) < 1 ? Math.abs(m.phase - l.phase) : 0, om = wrap(m.yaw - l.yaw) / dt, vf = (dx * fx + dz * fz) / dt, vl = (dx * lx + dz * lz) / dt, v = Math.hypot(vf, vl), af = clamp((vf - this.vF) / dt, -24, 24); this.vF = vf; this.aF += (af - this.aF) * rate(14); this.gp += dph;
    if (this.wasO && !O) { this.flat = this.sit = this.flail = this.scr = 0; this.upT = 9; } this.wasO = !!O; const play = m.mode === 'play', land = l.air && !m.air && !O, hop = land ? clamp(-l.vy, 0, 8) : 0; l.x = m.x; l.y = m.y; l.z = m.z; l.yaw = m.yaw; l.phase = m.phase; l.air = m.air || E && E.hop; l.vy = m.vy;
    // ———— 现在是什么状态 ————
    const ledge = play && m.ledge, climbing = play && !m.air && (ledge || m.up > 0.02), inAir = (m.air && (m.vy > 1 || m.airT > 0.07) || E && E.hop) && !O, sliding = play && m.slide, gait = dph > 1e-5 && !m.air && !sliding && !O && !ledge, flying = dead === 'fall', squashed = dead === 'cat' || dead === 'ball', ot = O ? O.t * (O.spare && dead !== 'fall' ? 1.5 : 1) : 0 /* 还有命的时候只躺 1 秒多：演快一点，演得完 */, D = O ? this.act2(g, O, ot) : null; // D：输了以后这一刻该是什么样
    L('kr', gait ? 1 : 0, gait ? 18 : 12); L('amp', gait ? clamp((v - WALK) / (RUN - WALK)) : 0, 10); L('air', inAir ? 1 : 0, inAir ? 26 : 30); L('sit', D ? D.sit || 0 : sliding && !m.air ? 1 : 0, 14); L('climb', climbing ? 1 : 0, 22); L('hold', m.wob > 0.15 ? 1 : 0, 8); L('carry', E && g.peach && g.peach.on ? 1 : 0, 18); L('tug', E && E.t < 0.55 ? 1 : 0, 16); L('red', dead === 'soup' ? 1 : 0, 5); L('cupk', m.cup ? 1 : 0, 12); L('sink', !m.air && m.surf === SURF.rice ? 0.05 : 0, 10); L('flail', D ? D.fl || 0 : sliding && m.air ? 1 : 0, 18); L('scr', D && D.run || 0, 24); L('flat', squashed ? 1 - 0.30 * bell((ot - 0.85) / 0.28) - 0.18 * bell((ot - 1.22) / 0.24) : 0, squashed ? 60 : 26); /* 压扁以后想鼓起来，鼓两下又瘪了 */
    // 碰到麻球时先收肩，贴住以后略鼓回一点，才看得清五官。
    if (dead === 'ball') this.flat = .83 * ss(-.02, .11, O.t) - .14 * bell((O.t - .39) / .24);
    const kr = this.kr, run = this.amp, F = this.flat, still = play && !O && !E && m.still > 0;
    // ———— 蹲下躲 ————  cw：缩了多少；cs：缩着不动；cc：缩着爬；pk：偷看多少；hu：站起来时先抬头
    const dk = play && !O && !E ? m.duck || 0 : 0, lit = play ? m.lit || 0 : 0; if (dk < this.dk0 - 1e-6 && this.upT > 1 && this.dk0 > 0.6) this.upT = 0; else if (dk > this.dk0) this.upT = 9; this.dk0 = dk; this.upT += dt; const uT = this.upT, cw = clamp(S.cow.to(m.air || O || E ? 0 : uT < 1 ? 1 - ss(0.05, 0.20, uT) : dk, dt), 0, 1.06); L('crawl', gait ? 1 : 0, gait ? 14 : 9); const cc = cw * this.crawl, cs = cw - cc, hu = uT < 0.7 ? bell((uT + 0.05) / 0.62) : 0, hl = uT < 0.75 ? Math.sin(uT / 0.7 * 2 * PI) * ss(0, 0.06, uT) * (1 - ss(0.6, 0.75, uT)) * (1 - 0.6 * kr0(gait)) : 0;
    L('shiver', lit > 0.02 ? 0.35 + 0.65 * lit : 0, lit > 0.02 ? 16 : 7); const shv = this.shiver * cw, PK = this.pk; if (cs < 0.7) { if (cs < 0.05) PK.t = 9; else if (PK.t < 0.86) PK.t = 0.86; PK.wait = 1.1; } else if (lit > 0.05) { if (PK.t < 0.86) PK.t = 0.86; PK.wait = 0.42; /* 光一走开，等一小会儿就偷看 */ } else if (PK.t > 1 && (PK.wait -= dt) < 0) { const c = near0(g, m); PK.t = 0; PK.wait = 2.6; PK.s = c ? Math.sign(wrap(Math.atan2(c.side * 7.4 - m.x, c.z - m.z) - (m.yaw + PI))) || 1 : -PK.s; } PK.t += dt; const pk = cs * ss(0, 0.16, PK.t) * (1 - ss(0.86, 1, PK.t)), pkS = PK.s, cyc = 2 * PI * 2 * this.gp, hump = 0.5 - 0.5 * Math.cos(cyc);
    // ———— 刚接着跑：晃晃头、站稳 ————
    const bk = play && !O ? m.back || 0 : 0, bt = (1 - bk) * 0.9, bw = bk > 0 ? ss(0, 0.08, bt) * Math.pow(bk, 0.7) * (1 - 0.45 * kr0(gait)) : 0, daze = bk > 0 ? Math.pow(bk, 3) : 0;
    // ———— 猫看过来：耳朵竖起来，朝那边瞟一眼，身子一缩 ————
    let cat = null, cd = 11; if (!E && !O) for (const c of g.cats) { const d = Math.abs(c.z - m.z); if ((c.st === 'look' || c.st === 'aim' || c.st === 'stop') && d < cd) { cat = c; cd = d; } } const seen = !O && !E && g.cats.some(c => c.st === 'aim' || c.can && c.sus > 0.05), near = g.cats.some(c => Math.abs(c.z - m.z) < 14), G = this.gl; if (cat && !G.on) G.t = 0; G.on = !!cat; G.t += dt; if (cat) G.a = wrap(Math.atan2(cat.side * 7.4 - m.x, cat.z - m.z) - (m.yaw + PI));
    L('alert', cat && cw < 0.3 ? 1 : 0, cat ? 20 : 5); L('cringe', cw > 0.3 ? 0 : seen ? 1 : cat && m.speed < 2.4 ? 0.55 : 0, 12); L('flatEar', cw > 0.3 ? 0 : seen && m.speed > 1 || cat && cat.st === 'aim' ? 1 : 0, 12);
    const glance = !cat || cw > 0.3 ? 0 : still ? ss(0, 0.12, G.t) * (0.55 + 0.45 * ss(-0.2, 0.3, Math.sin(G.t * 2.3 + 0.9))) : bell((G.t % 1.6) / 0.6) * (1 - 0.35 * run);
    // ———— 站久了：嗅一嗅、挠耳朵、回头看 ————
    const I = this.idle; if (!still || cat || seen || this.duck > 0.3 || cw > 0.05 || bk > 0 || uT < 1.2 || m.cup) { I.k = ''; I.wait = 0.7; } else if (!I.k) { if ((I.wait -= dt) < 0) { I.k = ['sniff', 'back', 'scratch', 'look', 'sniff', 'scratch', 'back'][I.n++ % 7]; I.t = 0; I.s = I.n % 3 ? 1 : -1; } } else if ((I.t += dt) > { sniff: 1.9, back: 1.9, scratch: 1.7, look: 3.4 }[I.k]) { I.k = ''; I.wait = 0.45 + (I.n * 0.37) % 0.8; }
    const it = I.t; L('sniff', I.k === 'sniff' ? 1 : 0, 11); L('scratch', I.k === 'scratch' && it < 1.45 ? 1 : 0, 12); L('back2', I.k === 'back' && it < 1.45 ? 1 : 0, 9);
    // ———— 贴着碗站住：转过来背靠上去，探头往外看 ————
    if (!still || m.still < 0.3 || m.cup || !near || dk > 0) this.wall = null; else if (!this.wall && --this.wallN < 0) { this.wallN = 10; this.wall = this.findWall(world, m); } const H = this.wall; L('hide', H ? 1 : 0, H ? 9 : 20); if (H) { this.hyaw = H.yaw; this.hx = H.x; this.hz = H.z; this.hs = H.s; } const hd = ss(0, 1, this.hide), peek = hd * (0.35 + 0.65 * ss(-0.35, 0.35, Math.sin(T * 1.7)));
    // ———— 身子的弹簧 ————
    if (land) { S.duckc.v += hop * 0.42; S.pitch.v += 1.2 * hop / 4; } if (gait && this.wasStill && !cw) S.duckc.v -= 0.12; this.wasStill = !gait;
    const s = m.s || [0, 0], onG = !m.air && play ? 1 : 0, slF = clamp(s[0] * fx + s[1] * fz, -1.5, 1.5), slL = clamp(s[0] * lx + s[1] * lz, -1.5, 1.5), rise = clamp(m.vy / 4.2, -1.3, 1), A = this.air;
    const pitch = S.pitch.to(D ? D.pitch || 0 : this.sit > 0.5 ? -Math.atan(slF) * 0.95 - 0.3 : onG * Math.atan(-slF) * 0.3 + kr * mix(0.12, 0.52, run) * (E ? 0.5 : play && !m.wish ? 0 : 1) + clamp(this.aF * 0.027, -0.5, 0.30) * (1 - A) + A * (rise > 0 ? 0.62 * rise : 0.30 * rise) * (0.25 + 0.75 * clamp(v / RUN)) - this.tug * 0.5 - this.carry * 0.02 + cc * (0.86 - 0.26 * hump) + daze * 0.12, dt), roll = S.roll.to(onG * -Math.atan(slL) * 0.4 + clamp(v * om * 0.022, -0.46, 0.46) + (m.wob > 0.05 ? Math.sin(m.wobT * 7 + 0.5) * m.wob * 0.42 : 0) + bw * 0.11 * Math.sin(bt * 11) + cc * 0.05 * Math.sin(cyc / 2), dt), crouch = clamp(S.duckc.to(0, dt), -0.02, 0.07);
    // 头顶是花球：弯腰、屈腿，低着头钻过去。往前多看一点，还没碰到就先低
    if (!E && play) { let low = 99; const far = 0.16 + m.speed * 0.1; for (const f of [-0.1, 0.06, far]) for (const e of [-0.19, 0, 0.19]) { const h = world.over(m.x + fx * f - fz * e, m.z + fz * f + fx * e); if (h > m.y + 0.2) low = Math.min(low, h); } L('duck', Math.min(1.3 - 0.35 * run, Math.sqrt(Math.max(0, m.y + 0.65 - low) / 0.14)), low < 9 ? 16 : 7); if (cw > 0.02) this.duck *= 1 - Math.min(1, cw); } else L('duck', 0, 9); if (this.cupk > 0.01) this.duck = Math.max(this.duck, 0.55 * this.cupk);
    const duty = clamp(REACH / (STRIDE.walk + (STRIDE.run - STRIDE.walk) * clamp((v - 1.5) / 1.8)), 0.15, 0.4), st = 2 * PI * (2 * this.gp - duty), up = 0.5 - 0.5 * Math.cos(st), leg = 2 * PI * this.gp, drop = clamp(kr * mix(0.012, 0.022, run) + crouch + this.duck * 0.035 + this.cringe * 0.018 * (1 - run) + hd * 0.012 + this.climb * 0.02 + cc * (0.078 - 0.030 * hump) + daze * 0.03, -0.02, mix(0.062, 0.095, cw)) * (1 - A) * (1 - this.sit), bob = kr * mix(0.016, 0.038, run) * up;
    const F1 = 1 - F, bounce = kr * mix(0.02, 0.045, run) * (up - 0.5) * 2 * 0.6 + A * 0.17 * clamp(Math.abs(m.vy) / 4 - 0.12) - this.cringe * 0.05 * (1 - run) - cc * (0.14 - 0.08 * hump), sq = m.sq * 0.8 + bounce, sy = (1 + sq * F1) * (1 - 0.86 * F), sxz = (1 - sq * 0.5 * F1) * (1 + 0.45 * F);
    // ———— 整个身子摆在哪 ————
    const o = this.o, tl = this.tilt, yaw = m.yaw + PI + this.hyaw * hd, px = m.x + this.hx * hd, pz = m.z + this.hz * hd, sitD = this.sit * 0.085; e1.set(clamp(pitch, -0.75, 0.75) - hd * 0.10, 0, -roll + this.hs * peek * -0.10 || 0); q1.setFromEuler(e1); v1.set(0, HIP, 0).applyQuaternion(q1); const tpos = new V3(-v1.x, HIP - v1.y - drop + bob - this.sink - sitD, -v1.z), trot = e1.clone(), rest = squashed || O ? 0 : 1;
    const FM = m1.compose(v1.set(px, m.y, pz), q2.setFromAxisAngle(Y, yaw), v2.set(sxz, sy, sxz)).multiply(new THREE.Matrix4().compose(tpos, q1, v3.set(1, 1, 1))).clone(), FI = FM.clone().invert(), Rt = q1.clone().invert();
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1); tl.position.set(0, 0, 0); tl.rotation.set(0, 0, 0);
    // ———— 底子 ————
    const want = { idle: 1, look_around: 0, scared_01: 0 }; if (I.k === 'look') { want.idle = 0; want.look_around = 1; } if (E && !E.sp && E.t > 5.2) { want.idle = 0; want.scared_01 = 0; want.idle = 1; } let sum = 0; for (const k in w) { w[k] += (want[k] - w[k]) * rate(8); sum += w[k]; } for (const k in w) { const a = this.act[k]; if (!a) continue; a.setEffectiveWeight(w[k] / sum); a.time = (a.time + dt * (k === 'idle' ? 1 : 1.6)) % a.getClip().duration; } for (const k in b) b[k].quaternion.copy(this.snap[k]); /* 混合器只写有变化的骨头：先还原，不然下面加的弯会一帧帧累上去 */ this.mx.update(0); for (const k in b) this.snap[k].copy(b[k].quaternion); for (const c of this.chains) for (const n of c.names) b[n].quaternion.copy(this.rest[n]); b.L_Whisker?.quaternion.copy(this.rest.L_Whisker); b.R_Whisker?.quaternion.copy(this.rest.R_Whisker); o.updateMatrixWorld(true);
    // 仍能走出盖沿时不挪脚。剩下的时间即使全速也来不及了，才沿来路退身护头。
    const brace = this.brace = this.underLid(g, dt);
    { const k = brace ? 1 - .68 * brace.k : 1; if (b.Spine02.scale.x !== k) b.Spine02.scale.setScalar(k); }
    // ———— 脊梁和头 ————
    const d = this.duck, gath = kr * mix(0.05, 0.17, run) * Math.cos(st + 0.5), tw = kr * mix(0.10, 0.2, run) * Math.cos(leg - 0.3), lookY = S.hy.to(clamp(om * 0.055, -0.55, 0.55) * (1 - 0.3 * A) + glance * clamp(G.a, -1.25, 1.25) * 0.9 + this.sniff * 0.35 * Math.sin(it * 2.6) + this.back2 * I.s * 1.05 + peek * (this.hs || 0) * 0.75, dt), nod = S.hp.to(-pitch * 0.86 - gath * 0.8 - this.sniff * 0.42 - A * 0.12 * rise + this.cringe * 0.05 + crouch * 2.2 - this.carry * 0.1 - hd * 0.05, dt), hr = S.hr.to(-roll * 0.6 + this.scratch * I.s * -0.5 + peek * (this.hs || 0) * -0.34, dt);
    this.bend('Pelvis', Y, -tw * 1.0 * (1 - this.sit)); this.bend('Waist', X, gath * 0.8 + 0.5 * d + this.cringe * 0.14 + A * (-0.12 * Math.max(0, rise) + 0.22 * bell((rise + 0.5)) - 0.05) + crouch * 5); this.bend('Waist', Y, tw * 0.5 + this.back2 * I.s * 0.12); this.bend('Spine01', X, gath * 0.8 + 0.42 * d + this.cringe * 0.1 + crouch * 4); this.bend('Spine01', Y, tw * 0.6 + lookY * 0.16 + this.back2 * I.s * 0.2); this.bend('Spine02', X, 0.36 * d + this.cringe * 0.06); this.bend('Spine02', Y, tw * 0.5 + lookY * 0.12 + this.back2 * I.s * 0.16); this.bend('Spine02', Z, -this.scratch * I.s * 0.12);
    for (const k of ['NeckTwist01', 'Head']) b[k].position.copy(this.rp[k]).multiplyScalar(1 - 0.25 * Math.max(cc, this.cupk)); // 缩脖子
    if (cc > 0.001) { this.bend('Waist', X, cc * (0.05 + 0.36 * hump)); this.bend('Spine01', X, cc * (0.12 + 0.30 * hump)); this.bend('Spine02', X, cc * 0.14); this.bend('NeckTwist01', X, -cc * 0.25); this.bend('Head', X, -cc * (0.34 + 0.22 * hump)); this.bend('Waist', Y, cc * 0.16 * Math.sin(cyc / 2)); }
    if (cs > 0.001 || this.hugged) this.hug(cs, pk, pkS, shv);
    if (hu > 0.001 || hl) { this.bend('Head', Y, hl * 0.95); this.bend('Head', X, -hu * 0.16); this.bend('NeckTwist01', Y, hl * 0.25); }
    if (bk > 0) { this.bend('Waist', X, daze * 0.45); this.bend('Spine01', X, daze * 0.35); this.bend('Head', X, daze * 0.25); this.bend('Head', Y, bw * 0.62 * Math.sin(bt * 2 * PI * 4.2)); this.bend('Head', Z, bw * 0.24 * Math.sin(bt * 2 * PI * 4.2 + 1.2)); this.bend('Spine02', Y, bw * 0.16 * Math.sin(bt * 2 * PI * 4.2 - 0.6)); }
    this.bend('NeckTwist01', X, -0.2 * d + nod * 0.35 + this.cringe * 0.1); this.bend('NeckTwist01', Y, lookY * 0.3); this.bend('Head', X, nod * 0.75 - (0.55 + 0.15 * kr) * d + this.sniff * 0.05 * Math.sin(T * 41) * ss(-0.2, 0.3, Math.sin(it * 7))); this.bend('Head', Y, lookY * 0.6); this.bend('Head', Z, hr + (D && D.dizzy || 0) * 0.42 * Math.sin(T * 8.5)); if (D && D.dizzy) this.bend('Head', X, D.dizzy * 0.36 * Math.cos(T * 8.5));
    // 咬住时朝右侧看。放开绸带后抬头追桃，最后转向斜前方，抬眼，嘴角随后打开。
    if (E) {
      const turn = ss(.01, .14, E.t) * (1 - ss(.43, .63, E.t));
      const follow = ss(.46, .78, E.t) * (1 - ss(1.56, 1.85, E.t));
      const look = ss(5.28, 5.85, E.t), target = new QT().setFromEuler(e1.set(
        -.16 * turn - .92 * follow - .135 * look, -.89 * turn + .36 * look,
        .14 * turn - .105 * look, 'YXZ')).multiply(this.bq.Head);
      b.Head.parent.getWorldQuaternion(q1).invert();
      b.Head.quaternion.slerp(q1.multiply(Rt).multiply(target), clamp(turn + follow + look));
      b.Head.scale.setScalar(1 + .12 * smile);
      if (smile > 0) for (const [k, n] of LR) {
        const eye = b[k + '_Eye'];
        eye.scale.setScalar(1 + .31 * smile);
        eye.position.copy(this.rp[eye.name]).add(v4.set(n * .006, .003, .019).applyQuaternion(q1.copy(this.bq.Head).invert()).multiplyScalar(smile / this.s0));
      }
      b.Head.updateMatrixWorld(true);
    }
    // ———— 手 ————
    const swing = kr * mix(0.6, 1.25, run), scr = this.scr, whirl = T * 25; for (const [k, n] of LR) {
      const up = k + '_Upperarm', fo = k + '_Forearm', ph = n * Math.cos(leg - 0.15), fl = this.flail, B = Math.sin(T * 31 + n * 1.3), jz = A * (rise > 0 ? 0.35 * rise : 1.45 * Math.min(1, -rise * 2)); // 往下掉的时候两手张开
      this.bend(up, Z, n * (kr * 0.10 + jz + 1.5 * this.sit + (1.25 + 0.5 * Math.sin(g.t * 13 + n)) * this.hold * (0.4 + m.wob) + 0.75 * bw + (1.7 + 0.8 * B) * fl)); if (scr > 0.01) this.bend(up, X, scr * (-0.9 + 1.0 * Math.cos(whirl + (n > 0 ? PI : 0)))); if (D && D.arm) this.bend(up, Z, n * D.arm[n > 0 ? 0 : 1]); this.bend(up, X, swing * ph * (1 - this.carry) - A * 2.5 * ss(0, 0.7, rise) + kr * 0.15 * (1 - this.carry) - this.cringe * (1 - kr) * 0.35 - this.climb * (1.9 + 0.5 * n * Math.sin(T * 26)) - this.tug * 1.0 - this.sniff * 0.25 + hd * 0.25); this.bend(up, Z, hd * n * 0.3); this.bend(fo, X, -kr * (0.35 + 0.55 * run + 0.35 * ph) * (1 - this.carry) + A * 0.5 * ss(0, 0.7, rise) - this.cringe * (1 - kr) * 0.7 - this.sniff * 0.5);
      if (this.carry > 0.01) { for (const q of ['_Clavicle', '_Upperarm', '_Forearm']) b[k + q].quaternion.slerp(this.rest[k + q], this.carry); b[k + '_Clavicle'].updateMatrixWorld(true); this.bend(up, Z, n * 1.12 * this.carry); this.bend(fo, Z, n * 0.25 * this.carry); }
    }
    if (cw <= 0.01) for (const [k] of LR) for (const p of ['_Upperarm', '_Forearm']) (this.aq[k + p] ??= new QT()).copy(b[k + p].quaternion);
    // 蹲着：两只手捂住眼睛，胳膊肘架在外面，从背后也看得到；偷看时放下一只。爬的时候两手轮流往前扒
    for (const [k] of LR) b[k + '_Upperarm'].position.copy(this.rp[k + '_Upperarm']);
    if (cc > 0.01 && this.scratch <= 0.01) for (const [k, n] of LR) {
      const h = new V3(n * (0.105 + 0.02 * hump), 0.012 + 0.030 * Math.max(0, Math.sin(cyc / 2 + (n > 0 ? 0 : PI))), 0.205 + 0.055 * Math.cos(cyc / 2 + (n > 0 ? 0 : PI))), sh = b[k + '_Upperarm'].getWorldPosition(v1); v2.set(0, HIP, 0); h.sub(tpos).applyQuaternion(Rt);
      const u = b[k + '_Upperarm'], want = v3.copy(h).sub(sh), far = want.length(), pull = clamp(far - 0.13, 0, 0.045) * Math.min(1, cc); if (pull > 0) { want.multiplyScalar(pull / far); u.parent.getWorldQuaternion(q1).invert(); u.position.add(want.applyQuaternion(q1)); u.updateMatrixWorld(true); } /* 耸肩 */
      this.reach(k + '_Upperarm', k + '_Forearm', k + '_Hand', h, new V3(n, -0.2, -0.6), 2.4, Math.min(1, cc), 1); this.slow(k, dt);
    }
    if (cs > 0.001 || this.hugged) this.cover(cs, pk, pkS, cw * hu, shv); this.hugged = cs > 0.001;
    // 挠耳朵：手抬到耳朵根，飞快地挠
    if (this.scratch > 0.01) { const n = I.s, k = n > 0 ? 'L' : 'R', a = T * 2 * PI * 8.5, h = b.Head.localToWorld(b[n > 0 ? 'R_Ear0' : 'L_Ear0'].position.clone()); h.x += n * (0.012 + 0.010 * Math.cos(a)); h.y += -0.045 + 0.018 * Math.sin(a); h.z += 0.035; this.reach(k + '_Upperarm', k + '_Forearm', k + '_Hand', h, v5.set(n, -0.5, 0.6).clone(), 1.5, this.scratch); } else if (cw <= 0.01) for (const [k] of LR) for (const n of ['_Forearm', '_Hand']) b[k + n].position.copy(this.rp[k + n]);
    // 桃落下前先伸手。手腕和桃底都跟着头，落地那一顿不会在手心留缝。
    if (E && E.t > 1.57) {
      const h = b.Head.getWorldPosition(new V3()), lift = ss(1.57, 1.84, E.t);
      for (const [k, n] of LR) {
        const end = new V3(h.x + n * .187, h.y + .125 + .024 * smile, h.z + .018);
        this.reach(k + '_Upperarm', k + '_Forearm', k + '_Hand', end, new V3(n, -.35, -.35), 2.7, lift, 1.06);
      }
    }
    // 肘上的过渡骨头：朝着上臂和前臂的正中间；蹲着时圆一点
    for (const [k] of LR) { const U = b[k + '_Upperarm'], T2 = b[k + '_UpperarmTwist02'], f = b[k + '_Forearm'], a = cs > 0.001 && U.userData.q ? U.userData.q.clone() : U.getWorldQuaternion(new QT()), c = cs > 0.001 && f.userData.q ? f.userData.q.clone() : f.getWorldQuaternion(new QT()); a.multiply(q1.copy(this.bq[k + '_Upperarm']).invert()); c.multiply(q1.copy(this.bq[k + '_Forearm']).invert()); this.put(k + '_UpperarmTwist02', f.getWorldPosition(new V3()), a.slerp(c, 0.5).multiply(this.bq[k + '_UpperarmTwist02']), 1 + HUG.elbow * Math.min(1, cs), 1); }
    // 压扁：四仰八叉
    if (F > 0.02) for (const [k, n] of LR) { for (const q of ['_Clavicle', '_Upperarm', '_Forearm']) b[k + q].quaternion.slerp(this.rest[k + q], F); b[k + '_Clavicle'].updateMatrixWorld(true); this.bend(k + '_Upperarm', Z, n * 0.25 * F); }
    // ———— 脚 ————
    b.Pelvis.updateMatrixWorld(true); const free = m.air || O || sliding || ledge || E && E.hop, gy = (x, z) => { const h = world.ground(x, z, m.y + 0.05, 0.1).h; return Math.abs(h - m.y) < 0.13 ? h : m.y; }, cy = Math.cos(yaw), sy2 = Math.sin(yaw), rel = (p, out) => { const X0 = p.x - px, Z0 = p.z - pz; return out.set(X0 * cy - Z0 * sy2, p.y - m.y, X0 * sy2 + Z0 * cy); }, wld = (r, out) => out.set(px + r.x * cy + r.z * sy2, m.y + r.y, pz - r.x * sy2 + r.z * cy), mv = Math.max(v, 0.3), dirX = vl / mv * (v > 0.3 ? 1 : 0), dirZ = v > 0.3 ? vf / mv : 1;
    LR.forEach(([k, n], i) => {
      const f = this.foot[i], q = this.foot[1 - i], hw = mix(0.098, 0.06, kr), hm = v5.set(n * mix(hw, HUG.foot[0], cs), 0.012, mix(0.085 - 0.01 * kr, HUG.foot[1], cs)).clone(); if (f.mode === 'new') { wld(hm, f.w); f.w.y = gy(f.w.x, f.w.z) + 0.012; f.yaw = yaw + n * 0.2; f.mode = 'plant'; f.pit = 0; }
      if (free) {
        // 空中、坐着滑、掉下去：腿跟着身子。往上窜时往后拖，到顶收起来，往下时伸出去找地
        const T0 = v5; let pit; if (sliding && !m.air) { T0.set(n * 0.085, 0.10 + 0.012 * Math.sin(T * 17 + n), 0.20); pit = -0.95; } else if (D && D.foot) { pit = D.foot(n, T0); } else if (this.flail > 0.4) { const c = T * (dead === 'fall' ? 24 : 27) + n * 1.57; T0.set(n * 0.085, 0.035 + 0.045 * Math.cos(c), 0.05 + 0.095 * Math.sin(c)); pit = 0.3 + 0.5 * Math.cos(c); } else if (ledge) { const c = T * 24 + n * 1.57; T0.set(n * 0.07, 0.03 + 0.03 * Math.cos(c), 0.05 + 0.05 * Math.sin(c)); pit = 0.7; } else { const a = clamp(rise), z = clamp(-rise), t = 1 - Math.max(a, z); T0.set(n * (0.075 + 0.02 * z), 0.012 - 0.030 * a - 0.022 * z + 0.055 * t, 0.055 - (0.165 + n * 0.025) * a + (0.07 + n * 0.022) * z + 0.015 * t); pit = 1.15 * a + 0.55 * t - 0.25 * z; }
        if (f.mode !== 'free') { f.r.copy(f.w).applyMatrix4(FI); f.mode = 'free'; } f.r.lerp(T0, rate(28)); f.pit += (pit - f.pit) * rate(24); f.w.copy(f.r).applyMatrix4(FM); f.yaw = yaw + n * 0.2; this.leg(k, n, f.r, q2.identity().clone(), f.pit); return;
      }
      const before = f.mode;
      if (f.mode === 'free') { f.w.y = gy(f.w.x, f.w.z) + 0.012; f.mode = 'plant'; f.t = 0; }
      const fr = ((this.gp + (n > 0 ? 0 : 0.5)) % 1 + 1) % 1;
      if (gait) {
        if (fr < duty) { if (f.mode !== 'plant') { f.mode = 'plant'; f.w.y = gy(f.w.x, f.w.z) + 0.012; } f.pit += (ss(0.45, 1, fr / duty) * mix(0.55, 0.9, run) - f.pit) * rate(40); }
        else { const u = (fr - duty) / (1 - duty); if (f.mode !== 'swing') { f.mode = 'swing'; f.u0 = Math.min(u, 0.55); rel(f.w, f.r0); } const u1 = clamp((u - f.u0) / (1 - f.u0)), h = duty * (STRIDE.walk + (STRIDE.run - STRIDE.walk) * clamp((v - 1.5) / 1.8)) / 2, e = u1 * u1 * (3 - 2 * u1); const r = v4.set(mix(f.r0.x, n * hw + dirX * h, e), 0, mix(f.r0.z, 0.06 + dirZ * h, e) - run * 0.045 * bell(u1 * 1.5)); wld(r, f.w); const g1 = gy(f.w.x, f.w.z); f.w.y = Math.max(g1, m.y - 0.05) + 0.012 + mix(0.035, 0.085, run) * Math.sin(PI * Math.pow(u1, 0.75)); f.pit += (mix(1.25, 0.9, 1 - run) * (1 - ss(0.25, 0.85, u1)) - 0.28 * ss(0.6, 1, u1) - f.pit) * rate(45); f.yaw = yaw + n * 0.12; }
      } else {
        const away = rel(f.w, v4).distanceTo(hm), ty = wrap(yaw + n * 0.2 - f.yaw); if (f.mode === 'swing' || f.mode === 'plant' && q.mode !== 'settle' && (Math.hypot(v4.x - hm.x, v4.z - hm.z) > 0.045 || Math.abs(ty) > 0.45)) { f.mode = 'settle'; f.t = 0; f.r0.copy(f.w); f.y0 = f.yaw; void away; }
        if (f.mode === 'settle') { f.t = Math.min(1, f.t + dt / 0.13); const e = ss(0, 1, f.t); wld(hm, v4); f.w.set(mix(f.r0.x, v4.x, e), 0, mix(f.r0.z, v4.z, e)); f.w.y = mix(f.r0.y, gy(f.w.x, f.w.z) + 0.012, e) + 0.03 * bell(f.t); f.yaw += ty * rate(20); if (f.t >= 1) f.mode = 'plant'; } f.pit += ((f.mode === 'settle' ? 0.35 * bell(f.t) : 0) - f.pit) * rate(22);
        if (f.mode === 'plant') f.w.y += (gy(f.w.x, f.w.z) + 0.012 - f.w.y) * rate(40);
      }
      if (f.mode === 'plant' && rel(f.w, v4).length() > 0.26) { f.mode = 'new'; } // 被挤开、被抬上去：重新站好
      if (f.mode === 'plant' && before !== 'plant' && (before !== 'settle' || !E)) {
        this.contacts.push({ step: g.n, side: k, x: f.w.x, y: f.w.y - .012, z: f.w.z, yaw: f.yaw });
      }
      const t = v4.copy(f.w); if (this.sink) t.y -= this.sink * 0.6; t.applyMatrix4(FI); this.leg(k, n, t.clone(), q2.copy(Rt).multiply(q3.setFromAxisAngle(Y, wrap(f.yaw - yaw))).clone(), f.pit);
    });
    if (F > 0.02) for (const [k, n] of LR) { for (const q of ['_Thigh', '_Calf', '_Foot', '_ToeBase']) b[k + q].quaternion.slerp(this.rest[k + q], F); this.bend(k + '_Thigh', Z, n * 0.55 * F); }
    // 胡须：嗅的时候、怕的时候抖
    { const a = (0.05 + 0.16 * this.sniff + 0.10 * this.alert) * Math.sin(T * 47) + kr * 0.06 * Math.sin(st); this.bend('L_Whisker', Y, a); this.bend('R_Whisker', Y, -a); this.bend('L_Whisker', Z, a * 0.5); this.bend('R_Whisker', Z, -a * 0.5); }
    // ———— 放到世界里 ————
    o.rotation.set(0, yaw, 0); o.position.set(px, m.y, pz); if (this.cringe > 0.3 && seen) o.position.x += 0.004 * Math.sin(T * 71) * this.cringe; if (shv > 0.01) { const g1 = shv * (0.75 + 0.25 * Math.sin(T * 9)); o.position.x += 0.0090 * Math.sin(T * 79) * g1; o.position.z += 0.0050 * Math.sin(T * 67 + 1) * g1; o.rotation.y += 0.045 * Math.sin(T * 73) * g1; /* 从背后也看得出在抖 */ } o.scale.set(sxz, sy, sxz); tl.rotation.copy(trot); tl.position.copy(tpos); void rest;
    if (F > 0.01) { tl.rotation.x = tl.rotation.x * F1 - PI / 2 * F; tl.position.y = tl.position.y * F1 + 0.15 * F; tl.position.z += 0.3 * F; }
    if (flying) { const c = 0.3, a = D.spin; tl.rotation.x = -a; tl.position.y = c - c * Math.cos(a) - (D.low || 0); tl.position.z = c * Math.sin(a); }
    // 木板比桌面高，规则里这一步仍按桌面走。落在踏板上时脚底和尾巴一起抬。
    if (play && m.y < .24) for (const s of g.traps.snaps) {
      if (Math.abs(m.z - s.z) > 1.1 || Math.abs(m.x - s.x) > .75) continue;
      const [x, z] = local(s, m.x, m.z), k = ss(-.12, .09, Math.min(SNAP.w - Math.abs(x), SNAP.l - Math.abs(z)));
      o.position.y = Math.max(o.position.y, (.116 + .083 * (1 - ss(.04, .28, Math.abs(z)))) * k);
    }
    if (brace) {
      const { l, a, k } = brace, r = l.R + .19 + (D?.z || 0);
      o.position.lerp(v1.set(l.x + Math.sin(a) * r, .132, l.z + Math.cos(a) * r), k);
      o.rotation.y += wrap(a + PI + (D?.x || 0) - o.rotation.y) * k;
      tl.position.multiplyScalar(1 - k); tl.rotation.x = mix(tl.rotation.x, 1.47, k);
      tl.rotation.y = (D?.x || 0) * 1.2 * k;
    }
    this.pose(g, O, D);
    this.uFloor.value = m.air || sliding || dead || E || F > 0.02 || Math.hypot(...s) > 0.15 ? -99 : m.y + 0.004; o.updateMatrixWorld(true);
    // ———— 耳朵、尾巴、毛 ————
    this.U.uEar.value = Math.min(1, cw * 3); const [tail, eL, eR] = this.chains, ex = O ? 0 : dx, ey = O ? 0 : dy, ez = O ? 0 : dz; dtt = dt; if (O) { const p = o.position; if (this.lp) { v1.copy(p).sub(this.lp); if (v1.length() > 0.4) for (const c of this.chains) c.on = false; } this.lp = p.clone(); } else this.lp = null;
    // 尾巴：平时慢慢扫，跑起来左右摆，跳的时候翘起来当平衡，怕的时候夹起来
    { const a = 0.30 * Math.sin(T * 1.35) * (1 - kr) + kr * mix(0.35, 0.5, run) * Math.sin(leg + 0.6) - clamp(om * 0.10, -0.8, 0.8) + 0.5 * this.scratch * Math.sin(T * 9), u = 0.12 * kr + 0.55 * run + A * (rise > 0 ? -0.25 : 0.95) + this.hold * 0.6 - this.cringe * 0.35 + this.flail * 0.7 + this.sit * 0.5; tail.q.setFromEuler(e1.set(u, a, 0)); if (this.stretched) { for (const n of tail.names) b[n].position.copy(this.rp[n]); this.stretched = false; } if (m.cup && !O) this.cupTail(tail, g, yaw, this.tailOut);
      else if (dead === 'trap') this.taut(tail, O.trap, D.run || 0); else this.soft(tail, g, ex, ey, ez, (t, i) => { const q = i / 8; t.y += 0.012 * Math.sin(T * 2.1 - i * 0.7) * q; if (cs > 0.01 && i > 0) { const a = PI + HUG.tail[0] + HUG.tail[1] * q, R = HUG.tail[2]; wld(v2.set(Math.sin(a) * R * HUG.tail[4], 0.018 + 0.05 * (1 - q) ** 3 + 0.006 * Math.sin(T * 5 - i) * (1 - shv), Math.cos(a) * R + HUG.tail[3]), v5); t.lerp(v5, Math.min(1, cs)); } }); }
    if (brace) this.rimTail(tail, brace, ot);
    // 铁弓扫起时先惊得收直尾巴。只有实际夹中才把尾骨压在横梁下。
    if (play && m.y < .24) for (const s of g.traps.snaps) {
      if (!(s.arm > 0 && s.arm < .12)) continue;
      const [x, z] = local(s, m.x, m.z);
      if (Math.abs(x) > .31 || z < -.37 || z > .45) continue;
      const u = ss(.12, .01, s.arm), a = s.yaw || 0, P = tail.P;
      for (let i = 1; i < P.length; i++) {
        const v = i / (P.length - 2), dz = JAW.reach * v;
        v3.set(s.x + Math.sin(a) * dz, .146, s.z + Math.cos(a) * dz);
        v3.lerp(P[0], Math.max(0, 1 - v)); P[i].lerp(v3, u);
      }
      this.fitTail(tail);
    }
    // 耳朵：竖起来 = 往前往上；跑起来往后甩；怕的时候贴下去
    { const bk = 0.62 * run * kr + 0.85 * this.flatEar + 0.35 * A * Math.max(0, rise) - 0.30 * this.alert * (1 - this.flatEar) + this.carry * 0.2 + this.duck * 0.5 + cs * 0.6 + cc * 0.5 - hu * 0.3 + 0.07 * Math.sin(T * 81) * shv, ey2 = cs * 0.3 + cc * 0.5, dn = 0.18 * this.flatEar + 0.9 * cs + 0.22 * this.duck - 0.16 * this.alert * (1 - this.flatEar) - A * 0.3 * Math.max(0, -rise), tk = this.scratch * 0.35 * Math.sin(T * 2 * PI * 8.5), fk = bell((T % 3.7) / 0.14) * 0.3 * (1 - kr); for (const [c, n] of [[eL, -1], [eR, 1]]) { c.q.setFromEuler(e1.set(-bk, n * (bk * 0.55 + ey2), -n * (dn + (I.s === n ? tk : 0) + (n > 0 ? fk : fk * 0.4)))); if (dead === 'ball' && O.t < .46) c.on = false; this.soft(c, g, ex, ey, ez); if (cc > 0.01) this.bend(c.names[0], v3.copy(X).applyQuaternion(b.Head.getWorldQuaternion(q2).multiply(q3.copy(this.bq.Head).invert())).clone(), -cc * 0.35); } if (cs > 0.001) this.earDown(cs, pk, pkS, shv); }
    // 顶杯时耳尖贴头收好，免得杯子转到近景时从瓷壁穿出来。
    if (this.cupk > .01) this.earDown(this.cupk, 0, 0, 0);
    // 毛：往前跑往后倒，急停往前甩，落地往下一顿。uSway 是模型文件自己的坐标：+x 朝前，+y 朝上，+z 是右边
    { const u = this.U.uSway.value, dead1 = O ? 0 : 1; u.set(S.sx.to((-clamp(vf * 0.10, -0.4, 0.4) - this.aF * 0.012) * dead1, dt), S.sy.to(clamp(-(dy / dt) * 0.10, -0.5, 0.5) * dead1 - kr * 0.10 * Math.sin(st), dt), -S.sz.to((-clamp(vl * 0.1 + v * om * 0.02, -0.5, 0.5)) * dead1, dt)); }
    o.updateMatrixWorld(true);
    const head = b.Head, basis = q1.copy(this.bq.Head).invert();
    this.face.setFromMatrixPosition(b.L_Eye.matrixWorld).lerp(v1.setFromMatrixPosition(b.R_Eye.matrixWorld), .5);
    // 模型局部的唇线中心转入头骨空间，带上接桃那一刻的压缩和转头。
    this.mouth.set(-.004, .405, .180).sub(this.bp.Head).applyQuaternion(basis).divideScalar(this.s0).applyMatrix4(head.matrixWorld);
    this.crown.setFromMatrixPosition(head.matrixWorld);
    this.crown.y += (.172 + smile * .018) * sy;
  }

  // 身边有没有比自己高的东西可以靠：找最近的一面，算出背对着它要转多少、挪多少
  findWall(w, m) {
    let best = null; for (let i = 0; i < 16; i++) { const a = i * PI / 8, x = Math.sin(a), z = Math.cos(a); for (let r = 0.04; r <= 0.30; r += 0.04) if (w.blocked(m.x + x * r, m.z + z * r, m.y, false)) { if ((w.hit.top - m.y > 0.42 || w.hit.top > 90) && (!best || r < best.r)) best = { r, x, z, nx: w.hit.nx || -x, nz: w.hit.nz || -z }; break; } } if (!best) return null;
    let nx = -best.x, nz = -best.z; { let sx = 0, sz = 0; for (let i = 0; i < 16; i++) { const a = i * PI / 8, x = Math.sin(a), z = Math.cos(a); if (w.blocked(m.x + x * (best.r + 0.05), m.z + z * (best.r + 0.05), m.y, false)) { sx -= x; sz -= z; } } const l = Math.hypot(sx, sz); if (l > 0.5) { nx = sx / l; nz = sz / l; } } // 朝外的方向
    // 转过来背对着它；转到底要 180 度的话太像「不听使唤」，最多转 115 度，侧着靠
    let yaw = wrap(Math.atan2(nx, nz) - (m.yaw + PI)); yaw = clamp(yaw, -2.0, 2.0); const g = Math.max(0, best.r - 0.06); return { x: -nx * g, z: -nz * g, yaw, s: yaw > 0 ? 1 : -1 };
  }

  // 输了以后的每一刻：t 秒时该怎么动。一段一段来，先吓一跳，再挣扎，最后没招了
  act2(g, O, t) {
    const T = this.t, kick = (sp, a, z0 = 0.05) => (n, v) => { const c = T * sp + n * 1.57; v.set(n * 0.085, 0.03 + a * 0.5 * Math.cos(c), z0 + a * Math.sin(c)); return 0.3 + 0.5 * Math.cos(c); };
    if (O.kind === 'trap') { // 尾巴被夹住：蹦起来 → 往前猛跑，尾巴像皮筋一样把它扯回来 → 一屁股坐下
      if (t < 0.30) { const u = t / 0.30; return { fl: 1, pitch: -0.15, z: -0.08 - 0.10 * u, x: 0, y: 0.46 * 4 * u * (1 - u), arm: [0.4, 0.4], foot: kick(30, 0.08) }; }
      if (t < 1.18) { const q = (t - 0.30) / 0.29, k = Math.floor(q), f = q - k, pull = f < 0.72 ? ss(0, 0.72, f) : 1 - ss(0.72, 1, f) * 1.15; return { run: 1, pitch: 0.62 + 0.22 * pull, z: -0.10 - 0.24 * pull, x: 0.05 * Math.sin(T * 23), y: 0.02 * Math.abs(Math.sin(T * 25)), foot: kick(25, 0.10, 0.03) }; }
      const u = clamp((t - 1.18) / 0.12), w = Math.exp(-(t - 1.18) * 6); return { sit: 1, pitch: -0.32 + 0.35 * w * Math.sin((t - 1.18) * 30), z: mix(-0.30, -0.06, u), x: 0, y: 0.10 * bell(u), foot: (n, v) => { v.set(n * 0.09, 0.09, 0.19); return -0.9; } };
    }
    if (O.kind === 'basket') { // 头和上半身扣在里面，屁股和两条腿在外面扑腾，最后蹬不动了
      const a = t < 0.14 ? 0 : 1 - 0.85 * ss(1.15, 1.35, t), tw = t > 1.35 ? 0.4 * bell((t - 1.42) / 0.1) : 0; return { pitch: 0, z: -0.035 * a * Math.abs(Math.sin(T * 11)), x: 0.20 * a * Math.sin(T * 13), foot: (n, v) => { const c = T * 26 + n * 1.57; v.set(n * (0.095 + 0.02 * a * Math.cos(c)), 0.0 + 0.035 * a * Math.cos(c), 0.075 - (0.02 + 0.10 * a + 0.05 * tw) * (0.5 + 0.5 * Math.sin(c))); return 0.9; } };
    }
    if (O.kind === 'soup') { // 烫得一窜老高 → 掉回来只剩头和两只手在上面乱挥 → 沉到只露出眼睛和耳朵，左右看看 → 没了
      if (t < .55) {
        const u = clamp(t / .50), h = 2.98 * u * (1 - u) - .24 * ss(.50, .55, t);
        return { run: 1, pitch: -.05, y: h, x: 2.2 * u, foot: kick(30, .11, .03) };
      }
      const s = ss(0.95, 1.15, t), e = ss(1.42, 1.62, t); return { fl: 1 - s, pitch: -0.12, y: -0.27 + 0.05 * Math.sin(t * 13) * (1 - s) - 0.19 * s - 0.2 * e, x: 2.2 + 0.35 * Math.sin(t * 12) * (1 - s) + 0.9 * s * Math.sin((t - 1) * 9), foot: kick(20, 0.08) };
    }
    if (O.kind === 'fall') { // 打着滚掉下去，一屁股坐在地上，脑袋晕得打圈。掉进猫嘴里的不落地
      const y = g.m.y, on = !O.cat && t > 0.25 && O.ly !== undefined && y >= O.ly - 1e-4; O.ly = y; if (on && O.tl === undefined) { O.tl = t; O.a0 = t * 9; O.a1 = Math.round(O.a0 / (2 * PI)) * 2 * PI; }
      if (O.tl === undefined) return { fl: 1, spin: t * 9 }; const u = t - O.tl, k = 1 - Math.exp(-u * 18), w = Math.exp(-u * 1.2); return { sit: 1, spin: mix(O.a0, O.a1, k) + 0.12 * Math.exp(-u * 6) * Math.sin(u * 26), low: 0.085 * k, arm: [0.5, 0.5], dizzy: k * w, foot: (n, v) => { v.set(n * 0.10, 0.09, 0.19); return -0.9; } };
    }
    return {};
  }

  underLid(g, dt) {
    const m = g.m, O = g.over, caught = O?.kind === 'basket';
    if (!caught && (O || m.mode !== 'play' || m.air || m.ghost > 0 || m.y > .1)) return null;
    for (const l of g.traps.lids) {
      if (caught ? O.lid !== l : l.st !== 'fall') continue;
      const x = m.x - l.x, z = m.z - l.z, d = Math.hypot(x, z);
      if (!caught && d + RUN * (LID.fall - l.t + dt) > l.R - .04) continue;
      const prior = this.brace?.l === l ? this.brace : null;
      const a = prior ? prior.a : m.yaw + wrap(Math.atan2(x, z) - m.yaw) * ss(.08, .72, d);
      const t = (prior?.t || 0) + dt;
      return { l, a, t, k: ss(0, .14, t) };
    }
    return null;
  }

  // 六种输法：压成饼、尾巴被夹住翘起来、盖子底下露出尾巴、烫得通红冒烟、粘在麻球上转走、掉下桌子
  pose(g, O, D) {
    const m = g.m, o = this.o, M = this.mesh.material; M.emissive.setRGB(1, 1 - 0.75 * this.red, 1 - 0.85 * this.red); M.emissiveIntensity = 0.08 * (1 - 0.5 * this.flat) + 0.55 * this.red; this.U.uHot.value.setRGB(1, 1 - 0.55 * this.red, 1 - 0.65 * this.red).multiplyScalar(1 - 0.28 * this.flat); /* 躺平了正对着顶灯，照得比站着亮：压回平时的颜色 */ { const gh = O ? 0 : m.ghost || 0; if (gh > 0) { const k = (0.5 - 0.5 * Math.cos(this.t * 2 * PI * 5)) * Math.min(1, gh / 0.3); M.emissiveIntensity += 0.34 * k; this.U.uHot.value.multiplyScalar(1 + 0.9 * k); } } this.o.visible = true; this.uRim.value = 1 - 0.92 * this.flat; /* 压扁以后整片毛都斜对着镜头，轮廓光会铺满全身，毛和衣服发白：收掉 */ this.nibble(g, O); if (!O) return; const t = O.t * (O.spare && O.kind !== 'fall' ? 1.5 : 1);
    if (O.kind === 'trap') {
      const s = O.trap, a = s.yaw || 0, c = Math.cos(a), n = Math.sin(a), u = ss(-.01, .12, t);
      o.position.x = mix(O.x, s.x + n * D.z + c * D.x, u);
      o.position.z = mix(O.z, s.z + c * D.z - n * D.x, u);
      o.position.y = mix(Math.max(.154, O.y), .143, u) + D.y;
      o.rotation.y += wrap(a + PI + D.x * 1.5 - o.rotation.y) * u;
    } else if (O.kind === 'soup') {
      if (!O.t || !this.soupAt) {
        // 尽量顺着离开浮块的方向。隔壁还有藕片、锅沿或烟囱就往空汤面偏一点。
        const plats = g.world.plats, p = plats.find(p => Math.hypot(p.x - O.x, p.z - O.z) < .95);
        const a = p ? Math.atan2(O.x - p.x, O.z - p.z) : m.yaw + PI;
        this.soupAt = new V3(O.x, POT.broth, O.z);
        for (let i = 0; i < 24; i++) {
          const angle = a + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * PI / 12;
          const x = (p || O).x + Math.sin(angle) * (p ? 1.1 : .4), z = (p || O).z + Math.cos(angle) * (p ? 1.1 : .4);
          const r = Math.hypot(x - POT.x, z - POT.z);
          if (r < POT.chim.r0 + .14 || r > POT.R - .2 || plats.some(q => Math.hypot(x - q.x, z - q.z) < q.s * .5 + .12)) continue;
          this.soupAt.set(x, POT.broth, z); break;
        }
      }
      o.position.lerp(this.soupAt, clamp(t / .50)); o.position.y += D.y; o.rotation.y += D.x;
      if (Math.abs(t - .50) < .0001) this.resplash = this.soupAt.toArray();
    } else if (O.kind === 'ball') this.stickToBall(g, O);
    else if (O.kind === 'cat') { o.position.y = Math.max(O.y, m.y) + 0.01; const f = Math.max(0, t - 0.55); if (f > 0) this.tilt.rotation.z += Math.sin(t * 21) * 0.05; }
  }
  // 从实际受击的一面顺球腹卷到侧面，再停在朝镜头的一面。滚动角来自这一步的球。
  stickToBall(g, O) {
    const b = g.traps.ball, t = O.t, o = this.o;
    if (!t || !this.ballAt) {
      const x = O.x - b.x, z = O.z - b.z;
      this.ballAt = { yaw: Math.atan2(x, z), pitch: Math.atan2(O.y + .32 - b.y, Math.hypot(x, z)) };
    }
    const start = this.ballAt, roll = b.roll - (O.a0 ?? b.roll);
    const k = ss(0, .10, t), u = ss(0, .49, t + roll * .065);
    // 正迎上球时从来向左侧露出，避免被球挡到另一侧。
    const from = start.yaw > 2.86 ? start.yaw - 2 * PI : start.yaw;
    const yaw = mix(from, .34, u);
    const pitch = mix(start.pitch, .45, ss(0, .36, t)) - .17 * Math.sin(Math.PI * u);
    const r = BALL.r * Math.cos(pitch);
    const y = Math.max(.075, b.y + BALL.r * Math.sin(pitch));
    o.position.lerp(v1.set(b.x + Math.sin(yaw) * r, y, b.z + Math.cos(yaw) * r), k);
    o.quaternion.slerp(q2.setFromEuler(e1.set(PI / 2 - pitch, yaw, 0, 'YXZ')), k);
  }

  // 掉进猫嘴里：人不见了，嘴边露出一条尾巴晃几下，最后「吸溜」进去
  nibble(g, O) {
    const c = O && O.kind === 'fall' && O.cat && g.cats.find(c => c.id === O.cat); if (!c || !O.eaten) { if (this.wisp) this.wisp.visible = false; if (c) this.o.scale.multiplyScalar(1 - 0.35 * clamp(O.t / GULP)); return; }
    this.o.visible = false; if (!this.wisp) { const n = 14, geo = new THREE.CylinderGeometry(0.035, 0.012, 1, 8, n, false).translate(0, -0.5, 0); this.wisp = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#d98f86', roughness: 0.6, emissive: '#7a3a34', emissiveIntensity: 0.25 })); this.wisp.castShadow = true; this.wisp.frustumCulled = false; this.wisp0 = geo.attributes.position.array.slice(); this.o.parent.add(this.wisp); }
    const w = this.wisp, p = w.geometry.attributes.position, A = this.wisp0, t = O.t < GULP || !O.spare ? O.t : GULP + (O.t - GULP) * 1.8 /* 还有命：吸溜得快一点 */, L = 0.95 * (1 - clamp((t - 1.15) / 0.3) ** 2), k = 0.35 + 0.65 * Math.exp(-(t - GULP) * 1.2); w.visible = L > 0.02; w.position.set(c.hit.x, c.hit.y + .046, c.hit.z);
    for (let i = 0; i < p.count; i++) {
      const u = -A[i * 3 + 1], b = u * u, tip = ss(0, .22, u) * .17;
      p.setXYZ(i, A[i * 3] + (c.side * (.35 * u + .12 * b + tip * .35) + Math.sin(t * 15 - u * 4) * .2 * u * k) * L,
        -(.75 * b + .12 * u) * L, A[i * 3 + 2] + (c.dir * tip + Math.sin(t * 19 - u * 5) * .26 * u * k) * L);
    }
    p.needsUpdate = true; w.geometry.computeVertexNormals();
  }
  feet() { return [this.b.L_ToeBase.getWorldPosition(new THREE.Vector3()), this.b.R_ToeBase.getWorldPosition(new THREE.Vector3())]; }
}
