// 猫碰到桌上的蜡烛：毛快扫到火苗时，火苗往外倒、缩小；压上去就灭了，猫走开再慢慢亮起来。那支蜡烛照在四周的光跟着变暗、变回来。只管画面，不影响规则。
//   const fire = makeFire(scene)          大厅和桌子搭好以后调；没有火苗（单独测试猫）就返回 null
//   fire.step(cats, dt)                   每一步、两只猫都摆好姿势以后调。cats：[CatView, …]
// 火苗是 hall.js 画的（一张网格叫 flames），这里给每一朵加一个小属性 cat：往哪边倒（x、z，按火苗的高算）、掉了多少（0 好好的，1 灭了）。
// 光是 hall.js 开场时算进两张图里的（大厅的立体图、桌面的细图）。不改任何材质的着色器，只把这支蜡烛附近那一小块重写、传上去；猫走了写回原来的数，一个不差。
import * as THREE from 'three';
import { CANDLES, flames } from './layout.js';
import { hallUniforms } from './hall.js';
const { toHalfFloat: half, fromHalfFloat: un } = THREE.DataUtils, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, seg = (x, a, b) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
// 两张图的范围，和 hall.js 的 NEAR、TOP 一样；格数对不上就报错，不会悄悄写错地方
const NEAR = { o: [-8.5, -.5, -42], s: [17, 8.5, 84], n: [46, 17, 196] }, TOP = { o: [-7.2, .06, -40.2], s: [14.4, 0, 80.4], n: [150, 1, 836] }, REACH = 3.4;
// 每种烛台多亮、照多远：和 hall.js 的 candleLights 一样
const LIT = { stick: { I: 3.9, R: .82, cut: 6.2 }, tree: { I: 6.4, R: 1.15, cut: 9.5 } };

// 一张图里、一支蜡烛周围的那一小块
class Patch {
  constructor(G, tex, c) {
    const [nx, ny, nz] = G.n, flat = ny === 1, im = tex.image; if (im.width !== nx || im.height !== (flat ? nz : ny) || !flat && im.depth !== nz) throw new Error('view_cats_fire.js：hall.js 的光照图格数变了');
    const lo = [0, 1, 2].map(e => G.s[e] ? Math.max(0, Math.floor((c.p[e] - REACH - G.o[e]) / G.s[e] * G.n[e])) : 0), hi = [0, 1, 2].map(e => G.s[e] ? Math.min(G.n[e], Math.ceil((c.p[e] + REACH - G.o[e]) / G.s[e] * G.n[e])) : 1), m = this.m = hi.map((h, e) => h - lo[e]), n = m[0] * m[1] * m[2], S = im.data, { I, R, cut } = c.lit;
    this.lo = lo; this.tex = tex; this.flat = flat; this.b = new Float32Array(n * 3); this.k = new Float32Array(n); this.raw = new Uint16Array(n * 4); const D = this.d = new Uint16Array(n * 4);
    for (let k = 0, t = 0; k < m[2]; k++) for (let j = 0; j < m[1]; j++) for (let i = 0; i < m[0]; i++, t++) {
      const q = (((k + lo[2]) * ny + j + lo[1]) * nx + i + lo[0]) * 4; for (let e = 0; e < 4; e++) this.raw[t * 4 + e] = D[t * 4 + e] = S[q + e]; const X = this.b[t * 3] = un(S[q]), Y = this.b[t * 3 + 1] = un(S[q + 1]), Z = this.b[t * 3 + 2] = un(S[q + 2]), s = Math.hypot(X, Y, Z); if (s < 1e-4) continue;
      const dx = c.p[0] - G.o[0] - (i + lo[0] + .5) / nx * G.s[0], dy = c.p[1] - G.o[1] - (G.s[1] ? (j + lo[1] + .5) / ny * G.s[1] : 0), dz = c.p[2] - G.o[2] - (k + lo[2] + .5) / nz * G.s[2], d2 = dx * dx + dy * dy + dz * dz, f = Math.max(0, 1 - d2 / (cut * cut)), d = Math.sqrt(d2) || 1, a = (dx * X + dy * Y + dz * Z) / (d * s);
      this.k[t] = Math.min(1, I / (1 + d2 / (R * R)) * f * f / s) * clamp((a + .1) / .6) * (1 - seg(d, REACH * .7, REACH)); } // 这一格的光里，这支蜡烛占几成
  }
  // 重写这一块。L：附近几支蜡烛的 [这张图里的小块, 暗几成]，自己排第一
  put(r, L) {
    const { m, lo, b, k, d, raw } = this; if (L.every(q => !(q[1] > 0))) d.set(raw); else for (let c = 0, t = 0; c < m[2]; c++) for (let j = 0; j < m[1]; j++) for (let i = 0; i < m[0]; i++, t++) {
      let f = 1 - L[0][1] * k[t]; for (let e = 1; e < L.length; e++) { const o = L[e][0], x = i + lo[0] - o.lo[0], y = j + lo[1] - o.lo[1], z = c + lo[2] - o.lo[2]; if (x >= 0 && y >= 0 && z >= 0 && x < o.m[0] && y < o.m[1] && z < o.m[2]) f *= 1 - L[e][1] * o.k[(z * o.m[1] + y) * o.m[0] + x]; }
      const q = t * 4; if (f > .9995) { d[q] = raw[q]; d[q + 1] = raw[q + 1]; d[q + 2] = raw[q + 2]; } else { d[q] = half(b[t * 3] * f); d[q + 1] = half(b[t * 3 + 1] * f); d[q + 2] = half(b[t * 3 + 2] * f); } }
    // 自己传，不用 three 的 copyTextureToTexture：它每次先问显卡 5 句话，每一句都要等显卡把手上的活干完，忙的时候一等就是几十毫秒
    const gl = r.getContext(), x = r.properties.get(this.tex).__webglTexture, T = this.flat ? gl.TEXTURE_2D : gl.TEXTURE_3D; if (!x) return; r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(T, x); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (this.flat) gl.texSubImage2D(T, 0, lo[0], lo[2], m[0], m[2], gl.RGBA, gl.HALF_FLOAT, d); else gl.texSubImage3D(T, 0, ...lo, ...m, gl.RGBA, gl.HALF_FLOAT, d);
  }
}

// 猫身上挑几百个点，跟着骨头走，用来量火苗离毛还有多远
export function furPts(geo, sk, bind, [a, n], want = 640) {
  const ix = geo.index.array, P = geo.attributes.position, N = geo.attributes.normal, J = geo.attributes.skinIndex, K = geo.attributes.skinWeight, v = new THREE.Vector3(), all = [...new Set(ix.subarray(a, a + n))], st = Math.max(1, all.length / want), L = []; for (let i = 0; i < all.length; i += st) { const q = all[i | 0]; let b = 0; for (let e = 1; e < 4; e++) if (K.getComponent(q, e) > K.getComponent(q, b)) b = e; b = J.getComponent(q, b); v.fromBufferAttribute(P, q).applyMatrix4(bind).applyMatrix4(sk.boneInverses[b]); const p = v.toArray(); v.fromBufferAttribute(N, q).transformDirection(bind).transformDirection(sk.boneInverses[b]); L.push([b, p, v.toArray()]); }
  const m = L.length, B = Uint8Array.from(L, q => q[0]), T = Float32Array.from(L.flatMap(q => [...q[1], ...q[2]])), W = new Float32Array(m * 6);
  const place = () => { for (let i = 0; i < m; i++) { const o = i * 6, e = sk.bones[B[i]].matrixWorld.elements; for (const k of [0, 3]) { const x = T[o + k], y = T[o + k + 1], z = T[o + k + 2], w = k ? 0 : 1; W[o + k] = e[0] * x + e[4] * y + e[8] * z + e[12] * w; W[o + k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] * w; W[o + k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] * w; } } };
  // 离 (x,y,z) 最近的皮：返回隔多远（在身子里面是负的），out = 从皮指向外面的水平方向
  const near = (x, y, z, out) => { let bd = 1e9, b = 0; for (let i = 0; i < m; i++) { const o = i * 6, dx = x - W[o], dy = y - W[o + 1], dz = z - W[o + 2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; b = o; } } const nx = W[b + 3], ny = W[b + 4], nz = W[b + 5], l = Math.hypot(nx, ny, nz) || 1, s = ((x - W[b]) * nx + (y - W[b + 1]) * ny + (z - W[b + 2]) * nz) / l, d = Math.sqrt(bd); out[0] = nx / l; out[1] = nz / l; return d < .7 ? s : d; };
  return { place, near };
}

export function makeFire(scene) {
  const o = scene.getObjectByName('flames'), m = o?.material; if (!m || !hallUniforms.hallNear.value) return null; const A = o.geometry.attributes.a, F = [], C = CANDLES.map(c => { const f = flames(c), q = { p: [c.x, f.reduce((s, e) => s + e[1], 0) / f.length + .1, c.z], lit: LIT[c.kind], n: f.length, dim: 0, was: 0, box: null, by: [] }; for (const [x, y, z] of f) { let i = 0; while (i < A.count && Math.abs(A.getX(i) - x) + Math.abs(A.getZ(i) - z) + Math.abs(A.getY(i) - y - .07) > 1e-3) i++; if (i === A.count) throw new Error('view_cats_fire.js：hall.js 的火苗位置变了'); F.push({ i, c: q, x, y: y + .07, z, lx: 0, lz: 0, k: 0, off: 0 }); } return q; });
  for (const c of C) c.by = C.filter(q => q !== c && Math.abs(q.p[0] - c.p[0]) < REACH * 2 + .8 && Math.abs(q.p[2] - c.p[2]) < REACH * 2 + .8);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(A.count * 3), 3).setUsage(THREE.DynamicDrawUsage); o.geometry.setAttribute('cat', at);
  // 蜡烛晃时用原坐标给火舌定相位，避免逐帧换随机种子。
  const seed = new THREE.InstancedBufferAttribute(new Float32Array(A.count * 2), 2);
  for (let i = 0; i < A.count; i++) seed.setXY(i, A.getX(i), A.getZ(i));
  o.geometry.setAttribute('wickXZ', seed);
  const put = (s, a, b) => { if (!m[s].includes(a)) throw new Error('view_cats_fire.js：火苗的着色器里没有 ' + a); m[s] = m[s].replace(a, b); };
  put('vertexShader', 'dot( a.xz,', 'dot( wickXZ,');
  put('vertexShader', 'varying vec2 vP;', 'attribute vec2 wickXZ; attribute vec3 cat; varying vec3 vCt; varying vec2 vP;');
  put('vertexShader', 'gl_Position = projectionMatrix * m;', '{ vec3 cu = normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ), cx = normalize( cross( normalize( m.xyz ), cu ) ); vCt = vec3( dot( ( viewMatrix * vec4( cat.x, 0., cat.y, 0. ) ).xyz, cx ), 1. - .86 * cat.z, 1. - smoothstep( .72, 1., cat.z ) ); vG *= ( 1. - cat.z ) * ( 1. - cat.z ); } gl_Position = projectionMatrix * m;');
  put('fragmentShader', 'varying vec2 vP;', 'varying vec3 vCt; varying vec2 vP;');
  put('fragmentShader', 'vec2 p = vP;', 'vec2 p = vP; if ( vS >= 0. ) { float cy = ( p.y / vF + .5 ) / ( vCt.y * inversesqrt( 1. + vCt.x * vCt.x * .6 ) ); p = vec2( ( p.x - vCt.x * vCt.y * cy * ( .35 + .65 * cy ) * .8 ) / mix( .5, 1., vCt.y ), ( cy - .5 ) * vF ); }'); // 烛芯那头不动，越往上越歪
  put('fragmentShader', 'vec3 col = mix(', 'f *= vCt.z; c *= vCt.z; vec3 col = mix('); m.needsUpdate = true;
  // 光照图：画每一帧以前，把变了的那几块传上去
  const old = scene.onBeforeRender, dirty = new Set(); scene.onBeforeRender = function (r, s, cam, rt) { old.call(this, r, s, cam, rt); if (!dirty.size) return; for (const c of dirty) { const L = [c, ...c.by.filter(q => q.dim > 0 && q.box)]; for (const k of [0, 1]) c.box[k].put(r, L.map(q => [q.box[k], q.dim])); c.was = c.dim; } dirty.clear(); };
  const nm = [0, 0], v = new THREE.Vector3(); let t = 0;
  for (const f of F) f.base = new THREE.Vector3().fromBufferAttribute(A, f.i);
  // R 在每个逻辑步先摆好烛座。由同一变换带动每根芯，七枝灯也不会错位。
  function wicks(reset) {
    let change = false;
    for (const f of F) {
      const q = f.stand;
      if (!q && !f.moved) continue;
      const e = q?.o.matrix.elements;
      const on = !reset && q && (e[1] || e[4] || e[6] || e[9] || e[13] !== q.y);
      if (!on && !f.moved) continue;
      v.copy(f.base);
      if (on) v.sub(q.origin).applyMatrix4(q.o.matrix);
      A.setXYZ(f.i, v.x, v.y, v.z);
      f.x = v.x; f.y = v.y; f.z = v.z;
      // 火苗逆着灯身的倾斜方向倒，叠在猫毛扫过的反应上。
      f.dx = on ? clamp(-12 * e[4], -0.85, 0.85) : 0;
      f.dz = on ? clamp(-12 * e[6], -0.85, 0.85) : 0;
      at.setXYZ(f.i, f.lx + f.dx, f.lz + f.dz, f.k);
      f.moved = !!on; change = true;
    }
    if (change) A.needsUpdate = at.needsUpdate = true;
  }
  function reset() {
    wicks(true);
    for (const f of F) { f.k = f.off = f.lx = f.lz = 0; at.setXYZ(f.i, 0, 0, 0); }
    for (const c of C) if (c.box) { c.dim = 0; dirty.add(c); }
    at.needsUpdate = true;
  }
  function bind(candles) {
    reset();
    for (const f of F) {
      const s = candles.find(c => Math.hypot(c.x - f.c.p[0], c.z - f.c.p[2]) < 0.01);
      f.stand = s && { o: s.o, y: s.y, origin: new THREE.Vector3(s.x, s.y, s.z) };
    }
  }
  return { F, C, reset, bind, step(cats, dt) {
    wicks(false);
    t += dt; for (const f of F) { f.d = 9; }
    for (const q of cats) { if (!q.g.visible) continue; const g = q.g.position, S = q.D.S, L = F.filter(f => Math.abs(f.z - g.z) < S * 1.15 && Math.abs(f.x - g.x) < S * 1.1); if (!L.length) continue; q.pts.place(); const arm = q.arm3.o.visible ? q.arm3 : null;
      for (const f of L) { let d = q.pts.near(f.x, f.y, f.z, nm); if (d < f.d) { f.d = d; f.nx = nm[0]; f.nz = nm[1]; }
        if (arm) for (let i = 2, n = arm.C.length; i <= n; i++) { let r; if (i < n) { v.copy(arm.C[i].p); r = arm.C[i].r; } else { v.set(0, .3, 0).applyMatrix4(arm.paw.matrix); r = arm.paw.matrix.getMaxScaleOnAxis() * .5; } v.applyMatrix4(q.g.matrix); const x = f.x - v.x, y = f.y - v.y, z = f.z - v.z, l = Math.hypot(x, z) || 1; d = Math.hypot(l, y) - r * S; if (d < f.d) { f.d = d; f.nx = x / l; f.nz = z / l; } } } }
    let ch = false; for (const f of F) { const lean = f.d < 1.1 ? 1 - seg(f.d, .30, 1.0) : 0, want = f.d < .6 ? 1 - seg(f.d, .16, .52) : 0; if (!lean && !want && f.k === 0 && f.lx === 0 && f.lz === 0) continue; ch = true;
      f.off = want > .9 ? .22 : Math.max(0, f.off - dt); /* 灭了以后，猫离开 0.2 秒再亮 */ const a = r => dt ? 1 - Math.exp(-dt * r) : 0, w = f.off > 0 ? Math.max(want, f.k) : want, fl = lean * (.16 * Math.sin(t * 27 + f.i) + .10 * Math.sin(t * 41 + f.i * 3)); f.k += (w - f.k) * a(w > f.k ? 24 : 4.5); f.lx += (lean * 1.25 * (f.nx || 0) + fl * (f.nz || 0) - f.lx) * a(16); f.lz += (lean * 1.25 * (f.nz || 0) - fl * (f.nx || 0) - f.lz) * a(16);
      if (!want && f.k < .004) f.k = 0; if (!lean && Math.abs(f.lx) + Math.abs(f.lz) < .004) f.lx = f.lz = 0; at.setXYZ(f.i, f.lx + (f.dx || 0), f.lz + (f.dz || 0), f.k); }
    if (!ch) return; at.needsUpdate = true; for (const c of C) c.sum = 0; for (const f of F) f.c.sum += f.k * f.k * (3 - 2 * f.k); for (const c of C) { const d = .96 * c.sum / c.n; if (d !== c.was && (Math.abs(d - c.was) > .01 || d === 0)) { c.dim = d; c.box ||= [new Patch(NEAR, hallUniforms.hallNear.value, c), new Patch(TOP, hallUniforms.hallTop.value, c)]; dirty.add(c); } }
  } };
}
