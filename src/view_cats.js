import { spin, spinPose } from './view_cats_spin.js';
import { pushPaw, pushFace } from './view_cats_push.js';
// 两只猫的画面：走、站住听、搭桌沿抬头看、发现、拍、下去、头撞头。
// 模型是 Tripo 的猫，经过 tools/cats_fur.mjs：抹平硬毛撮、重画花纹、补骨头、记下每一点毛多长往哪倒；动作全部在这里用公式算，两只通用。
// 猫自己的坐标：脸朝 +X，Y 向上，+Z 是它的右边；1 = 猫的全高（带尾巴）。世界里的大小 = 它 × S。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HeroArm, heights, LMAX, furU, furLight, FUR_L, shellOf, pxOf, layersOf, FUR_V, FUR_F, FUR_END, TONE_S, TONE_B } from './view_cats_arm.js';
import { GAZE } from './shadows.js';
import { WIN } from './game.js';
import { LAYOUT } from './layout.js';
const highRims = LAYOUT.vessels.filter(v=>v.t==='steamer' && v.y+v.h>=1.7);
import { cupShot } from './cup_shot.js';
import { MENU } from './snacks.js';
import { alertOf, FALL, GCUT, GULP, TUNE, PAW, GRAZE, TO_MOUTH, LEAN } from './cats.js';
import { SNIFFS } from './escape_hunt.js';
import { makeFire, furPts } from './view_cats_fire.js';
import { mouthUniforms, MOUTH_VERT_HEAD, MOUTH_VERT, MOUTH_FRAG_HEAD, MOUTH_FRAG } from './view_cats_mouth.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, V = (x, y, z) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, seg = (t, a, b) => ease((t - a) / (b - a)), RAD = Math.PI / 180;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), EDGE = 7, BENCH = -4.6;
const v0 = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), q0 = new Q4(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();

// 两只猫各自的尺寸和脾气。骨头叫什么、怎么来的，见 tools/cats_def.mjs 的对照表；这里只认统一以后的名字，缺的（脊柱、尾巴、耳朵节数不同）自动跳过。
export const CAT = {
  orange: { S: 7.67, lane: 8.95, stride: 2.05, lift: 0.045, waddle: 5, theta: 47, bend: 4, eyeX: 6.95, pawX: 0.78, pawZ: 1.0, neck: 0, headYaw: 0, thin: 0.55, upT: 0.15, upThin: 0.75, pawC: 0.058,
    home: { FL: [0.165, -0.074], FR: [0.165, 0.132], HL: [-0.262, -0.135], HR: [-0.29, 0.128] },
    eyes: [{ c: [0.4255, 0.5418, 0.0925], n: [0.990, 0.03, 0.14] }, { c: [0.4164, 0.5433, -0.0434], n: [0.975, 0.0, -0.22] }], eyeR: 0.0405, eyeIn: 0.0225, pawY: 0.74, tailHz: 2.1, whisk: '#fff3e2', earC: '#ffe6c4', lazy: 0.62, squint: 0.66, ear: [[0.315, 0.585, 0.125], [0.305, 0.578, -0.085]],
    iris: ['#ffc21f', '#f08a10', '#3a1503', '#f6e2bd'], lid: ['#db8038', '#291509'],
    fur: ['#e88a38', '#99460f', '#f3b270', '#fff0da', '#f29a90'], stripe: 4.6, armL: 0.33, armR: [0.115, 0.080], hair: [0.030, 0.018, 0.014],
    pelt: { id: 'orange', hd: 26, tip: [1.12, 1.20, 1.32], shade: [0.42, 1.24, 0.34, 1.0], cap: [0.80, 0.62, 0.9] }, paw: 0.235, paw0: 0.150, tuck: 0.15,
    nose: 0.485, hitX: 3.7321, hitY: 0.7559, brow: [0.42426, 0.63395, 0.04272], sit: { lean: 1.0, dy: -0.27, foot: [0.10, 0.037, 0.17], paw: [0.20, 0.17, 0.10], mid: 0.0 } },
  black: { S: 5.72, lane: 8.45, stride: 3.1, lift: 0.07, waddle: 2, theta: 38, bend: -2, eyeX: 7.0, pawX: 0.72, pawZ: 0.62, neck: 0.15, headYaw: 41, thin: 1.12, upT: 0.7, upThin: 0.9, pawC: 0.052,
    home: { FL: [0.225, -0.036], FR: [0.225, 0.084], HL: [-0.326, -0.064], HR: [-0.326, 0.106] },
    eyes: [{ c: [0.4473, 0.7325, -0.0020], n: [0.899, 0.057, -0.434] }, { c: [0.3585, 0.7415, -0.1030], n: [0.577, 0.10, -0.805] }], eyeR: 0.0410, eyeIn: 0.0225, pawY: 0.62, tailHz: 3.3, whisk: '#f4f1ec', earC: '#9a8f88', lazy: 0.85, squint: 0.74, ear: [[0.430, 0.825, 0.085], [0.285, 0.825, -0.090]],
    iris: ['#c8f07a', '#3fae4c', '#062b14', '#e6f3d6'], lid: ['#362e2d', '#0e0a0a'],
    fur: ['#211a17', '#151110', '#2b2420', '#fbf1e4', '#ee8f92'], stripe: 3.1, armL: 0.36, armR: [0.082, 0.056], hair: [0.021, 0.015, 0.012],
    pelt: { id: 'black', hd: 16, len: 1.22, tip: [1.34, 1.17, 1.02], shade: [0.31, 1.58, 0.58, 1.9], cap: [1.5, 1.2, 1.2] }, paw: 0.255, paw0: 0.135, tuck: 0.175, bell: { c: [0.372, 0.548, -0.004], r: 0.036, on: 'nk1' },
    nose: 0.475, hitX: 2.9324, hitY: 0.6564, brow: [0.40865202, 0.80964995, -0.06828227], sit: { lean: 1.05, dy: -0.44, foot: [0.05, 0.04, 0.15], paw: [0.14, 0.13, 0.08], mid: 0.023 } },
};

// ---------- 骨架：自己算，不走 three 的层级 ----------
class Rig {
  constructor(bones) {
    this.b = bones; const n = bones.length; this.ix = {}; bones.forEach((b, i) => this.ix[b.name] = i); this.par = bones.map(b => bones.indexOf(b.parent)); const kids = bones.map(() => []); this.par.forEach((p, i) => { if (p >= 0) kids[p].push(i); }); this.kids = kids;
    this.has = n => this.ix[n] !== undefined; this.list = p => [1, 2, 3, 4, 5, 6, 7].map(i => p + i).filter(n => this.has(n)); this.order = []; const go = i => { this.order.push(i); kids[i].forEach(go); }; this.par.forEach((p, i) => { if (p < 0) go(i); }); this.sub = bones.map((_, i) => { const o = []; const f = k => { for (const c of kids[k]) { o.push(c); f(c); } }; f(i); return o; });
    const A = f => bones.map(f); this.rp = A(() => V()); this.rq = A(() => new Q4()); const s = V(); bones.forEach((b, i) => b.matrixWorld.decompose(this.rp[i], this.rq[i], s)); // 静止时的位置和朝向
    this.lp = A((_, i) => { const p = this.par[i]; return p < 0 ? this.rp[i].clone() : this.rp[i].clone().sub(this.rp[p]).applyQuaternion(q0.copy(this.rq[p]).invert()); }); this.lq = A((_, i) => { const p = this.par[i]; return p < 0 ? this.rq[i].clone() : this.rq[p].clone().invert().multiply(this.rq[i]); });
    this.p = A(() => V()); this.q = A(() => new Q4()); this.s = A(() => V(1, 1, 1)); this.m = A(() => null); this.reset();
  }
  i(n) { const k = this.ix[n]; if (k === undefined) throw new Error('猫少一根骨头 ' + n); return k; }
  reset() { for (let i = 0; i < this.b.length; i++) { this.p[i].copy(this.rp[i]); this.q[i].copy(this.rq[i]); this.s[i].set(1, 1, 1); this.m[i] = null; } }
  // 后代跟着动：保持每根和父亲的相对关系（转动以前先记下来的相对量，用现在的姿势算）
  rot(n, dq, pivot) { const i = typeof n === 'number' ? n : this.i(n), o = v5.copy(pivot || this.p[i]); if (pivot) this.p[i].sub(o).applyQuaternion(dq).add(o); this.q[i].premultiply(dq); for (const c of this.sub[i]) { this.p[c].sub(o).applyQuaternion(dq).add(o); this.q[c].premultiply(dq); } }
  turn(n, axis, a) { this.rot(n, q2.setFromAxisAngle(axis, a)); }
  move(n, d) { const i = this.i(n); this.p[i].add(d); for (const c of this.sub[i]) this.p[c].add(d); }
  point(n, end, to) { const i = this.i(n); v3.copy(this.p[this.i(end)]).sub(this.p[i]).normalize(); v4.copy(to).sub(this.p[i]).normalize(); this.rot(i, q2.setFromUnitVectors(v3, v4)); }
  // 两节骨头够到目标；pole 是中间关节朝哪边弯
  ik(a, b, e, to, pole) { const A = this.p[this.i(a)], B = this.p[this.i(b)], E = this.p[this.i(e)], l1 = A.distanceTo(B), l2 = B.distanceTo(E), d = v0.copy(to).sub(A), L = clamp(d.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995); d.normalize(); const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c), pp = v1.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), k = v2.copy(A).addScaledVector(d, c * l1).addScaledVector(pp, s * l1), T = V().copy(A).addScaledVector(d, L); this.point(a, b, k); this.point(b, e, T); }
  setQ(n, dq) { const i = this.i(n); q1.copy(dq).multiply(this.rq[i]); this.rot(i, q1.multiply(q0.copy(this.q[i]).invert())); } // 转成「静止朝向再转 dq」
  flush(world) { for (let i = 0; i < this.b.length; i++) { if (this.m[i]) m0.copy(this.m[i]); else m0.compose(this.p[i], this.q[i], this.s[i]); this.b[i].matrixWorld.multiplyMatrices(world, m0); } }
  mat(n, o) { const i = this.i(n); return this.m[i] ? o.copy(this.m[i]) : o.compose(this.p[i], this.q[i], this.s[i]); }
}

// ---------- 材质：身体被桌子挡住的地方压扁，不穿桌 ----------
const uTab = { value: new THREE.Vector4(EDGE + 0.06, 0.015, 1, 0) };
const NM = 'mat4 nM=mat4(0.); nM+=skinWeight.x*boneMatX; nM+=skinWeight.y*boneMatY; nM+=skinWeight.z*boneMatZ; nM+=skinWeight.w*boneMatW;';
// 身子：U 是毛的那一组数（view_cats_arm.js 的 furU）。shell：一层层的毛；不是 shell 就是底下那张皮（low 只有这张皮，毛是抹上去的）
function furMat(map, U, MO, shell) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, envMapIntensity: 0.9 }); if (shell) m.defines = { ...m.defines, SHELL: 1 };
  m.onBeforeCompile = s => { s.uniforms.uTab = uTab; Object.assign(s.uniforms, U, MO);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uTab; attribute vec4 _comb, _mk; varying vec4 vMk; varying float vTb;' + FUR_V + MOUTH_VERT_HEAD)
      .replace('#include <beginnormal_vertex>', `vec3 cm=_comb.xyz; vLn=_comb.w; vMk=_mk; vC=cm; vH=0.; vec3 offN=normal, offC=cm;
#ifdef SHELL
vH=furH(); cm+=.17*sin(position.yzx*97.+position.zxy*61.);
#endif
vec3 objectNormal=normal;`)
      .replace('#include <skinnormal_vertex>', `#ifdef USE_SKINNING\n{ ${NM} mat3 nK=mat3(bindMatrixInverse*nM*bindMatrix); objectNormal=normalize(transpose(inverse(nK))*normal)*(determinant(nK)<0.?-1.:1.); float sc=dot(skinWeight,vec4(length(boneMatX[0].xyz),length(boneMatY[0].xyz),length(boneMatZ[0].xyz),length(boneMatW[0].xyz)))/(1.1*length(bindMatrix[0].xyz)*length(modelMatrix[0].xyz)), cl=length(cm); offN=objectNormal; offC=nK*cm; offC-=offN*dot(offN,offC); offC*=cl/max(length(offC),1e-5); vT=normalMatrix*furTan(offN,offC,vH); offN*=sc; offC*=sc; }\n#endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed=position; vRoot=(bindMatrix*vec4(position,1.)).xyz*1.1;\n' + MOUTH_VERT)
      .replace('#include <project_vertex>', `
#ifdef SHELL
transformed+=furOff(offN,offC,vH)*vLn*${LMAX.toFixed(3)}*uLen; /* 骨头转完再把毛立起来：关节拧得厉害的地方，毛才不会缩进皮里 */
#endif
vec4 wP=modelMatrix*vec4(transformed,1.); { float dx=uTab.x-abs(wP.x), dy=uTab.y-wP.y; vTb=min(dx,dy);
#ifndef SHELL
if(dx>0.&&dy>0.){ if(dy<dx) wP.y=uTab.y; else wP.x=(wP.x<0.?-1.:1.)*uTab.x; }
#endif
} vec4 mvPosition=viewMatrix*wP; gl_Position=projectionMatrix*mvPosition;`)
      .replace('#include <worldpos_vertex>', '#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)||defined(USE_TRANSMISSION)||NUM_SPOT_LIGHT_COORDS>0\nvec4 worldPosition=wP;\n#endif');
    s.fragmentShader = furLight(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec4 vMk; varying float vTb;' + FUR_F + MOUTH_FRAG_HEAD)
      .replace('#include <map_fragment>', `{ vec4 tx=texture2D(map,vMapUv); pelt=tx.rgb; vec3 fc=pelt; float fk=smoothstep(.12,.6,tx.a), kk=smoothstep(.06,.40,vLn); gW=fk*smoothstep(.0,.10,vLn); gAo=mix(.30,1.,vMk.y);
#ifdef SHELL
if(vTb>0.||fk<.2||vLn<.03) discard; if(uMo.x>.01&&vMo.z>-.12){ float W=mW(), H=uMo.w*uMo.x, dU=lipU(vMo.x)-vMo.y, g=1.-length(vec2(vMo.x/W,dU/H)); if(min(dU,g*min(W,H))>-.004) discard; }
${TONE_S}
#else
gGl=.35*(1.-fk)*(1.-smoothstep(.0,.2,vMk.x))*smoothstep(.7,1.,vMk.w); float lw=max(uLow,1.-vMk.z); ${TONE_B}
#endif
diffuseColor.rgb*=fc; }`)
      .replace('#include <opaque_fragment>', `#if defined( HALL_SUN )
if(vMk.x>.05){ vec3 ep=(-vViewPosition-viewMatrix[3].xyz)*mat3(viewMatrix), en=normalize(normal*mat3(viewMatrix)); vec4 ev=hallVol(ep,-en); float ee=length(ev.xyz), eb=saturate(.18-dot(en,ev.xyz)/max(ee,1e-3))*min(ee,1.6)+.5*saturate(.1-dot(en,normalize(vec3(-.36,1.,-.34))))*hallPool(ep); outgoingLight+=mix(diffuseColor.rgb,vec3(.5,.2,.12),.35)*vec3(1.,.34,.18)*eb*vMk.x*uEar; } /* 耳朵薄，光从背面透过来 */
#endif
${FUR_END}
if(uWarm>0.){
  // 坐下后补一层从前方桌面反上来的暖光，给奶白处留出绒毛的深浅。亮面收住。
  float white=smoothstep(.13,.53,pelt.b), face=.54+.46*saturate(dot(normal,normalize(vViewPosition)));
  float gain=uWarm*face*(1.-smoothstep(.16,.91,outgoingLight.r));
  vec3 fur=mix(diffuseColor.rgb,pelt,.34);
  outgoingLight+=vec3(1.,.84,.69)*gain*(fur*(.24+.68*white)+.011);
}
#ifndef SHELL
${MOUTH_FRAG}
#endif
#include <opaque_fragment>`).replace('#include <common>', '#include <common>\nuniform float uEar, uWarm; vec3 pelt;'); };
  m.customProgramCacheKey = () => 'cats-pelt' + (shell ? '-s' : ''); return m;
}

// 一层层的毛只画看得见的：背对镜头的、在画面外的、塞在桌子里的面，每帧在这里挑掉（按最管它的那根骨头估一下就够准），少画四成多
function furCull(geo, sk, [a, n], out) {
  const ix = geo.index.array, P = geo.attributes.position, J = geo.attributes.skinIndex, K = geo.attributes.skinWeight, m = n / 3, T = new Float32Array(m * 6), B = new Uint8Array(m), I = new Uint16Array(n), nb = sk.bones.length, M = Array.from({ length: nb }, () => new THREE.Matrix4()), C = new Float32Array(nb * 3), use = new Set(), p = [V(), V(), V()], pv = new THREE.Matrix4(), w = new Float32Array(nb);
  for (let t = 0; t < m; t++) { w.fill(0); for (let k = 0; k < 3; k++) { const v = ix[a + t * 3 + k]; p[k].fromBufferAttribute(P, v); for (let e = 0; e < 4; e++) w[J.getComponent(v, e)] += K.getComponent(v, e); } let b = 0; for (let i = 1; i < nb; i++) if (w[i] > w[b]) b = i; B[t] = b; use.add(b); v0.subVectors(p[1], p[0]); v1.subVectors(p[2], p[0]); v0.cross(v1).normalize(); v2.copy(p[0]).add(p[1]).add(p[2]).multiplyScalar(1 / 3); T.set([v2.x, v2.y, v2.z, v0.x, v0.y, v0.z], t * 6); }
  const at = new THREE.BufferAttribute(I, 1).setUsage(THREE.DynamicDrawUsage); out.setIndex(at); const bs = [...use];
  return cam => { pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); for (const b of bs) { M[b].multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]); v0.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(m0.copy(M[b]).invert()); C[b * 3] = v0.x; C[b * 3 + 1] = v0.y; C[b * 3 + 2] = v0.z; } const V4 = pv.elements; let c = 0;
    for (let t = 0; t < m; t++) { const o = t * 6, b = B[t] * 3, x = T[o], y = T[o + 1], z = T[o + 2], dx = C[b] - x, dy = C[b + 1] - y, dz = C[b + 2] - z, d = dx * T[o + 3] + dy * T[o + 4] + dz * T[o + 5]; if (d < 0 && d * d > 0.10 * (dx * dx + dy * dy + dz * dz)) continue;
      const e = M[B[t]].elements, X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14]; if (Y < -0.35 && Math.abs(X) < EDGE - 0.35) continue; const W = V4[3] * X + V4[7] * Y + V4[11] * Z + V4[15] + 0.9; if (W < 0 || Math.abs(V4[0] * X + V4[4] * Y + V4[8] * Z + V4[12]) > W * 1.05 + 0.6 || Math.abs(V4[1] * X + V4[5] * Y + V4[9] * Z + V4[13]) > W * 1.05 + 0.6) continue;
      const i = a + t * 3; I[c++] = ix[i]; I[c++] = ix[i + 1]; I[c++] = ix[i + 2]; }
    at.clearUpdateRanges(); at.addUpdateRange(0, c); at.needsUpdate = true; return c; };
}

// ---------- 胡子、眉毛：一根根从粗到尖的细毛，轻轻颤。永远侧着面朝镜头；细过一个像素就变淡，不闪 ----------
function whiskers(list, D, tier, MO) {
  const n = list.length, K = tier === 'low' ? 7 : 14, g = new THREE.InstancedBufferGeometry(), p = [], ix = [], a = new Float32Array(n * 3), b = new Float32Array(n * 4), c = new Float32Array(n * 2); for (let i = 0; i <= K; i++) p.push(i / K, -1, 0, i / K, 1, 0); for (let i = 0; i < K; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  list.forEach((h, i) => { a.set(h.slice(0, 3), i * 3); b.set([...h.slice(3, 6), h[6]], i * 4); c.set([h[7], (i * 0.618) % 1], i * 2); }); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('wR', new THREE.InstancedBufferAttribute(a, 3)); g.setAttribute('wD', new THREE.InstancedBufferAttribute(b, 4)); g.setAttribute('wK', new THREE.InstancedBufferAttribute(c, 2)); g.setIndex(ix); g.instanceCount = n;
  const U = { uTime: { value: 0 }, uTw: { value: 0 }, uPx: { value: 0.001 }, uC0: { value: new THREE.Color(D.whisk) }, uC1: { value: new THREE.Color(D.earC) }, uMo: MO.U.uMo, uCh: MO.U.uCh, uFm: { value: MO.F }, uFi: { value: MO.Fi } }, m = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, side: THREE.DoubleSide, depthWrite: false }); m.defines = { NO_GAZE: 1 };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 wR; attribute vec4 wD; attribute vec2 wK; uniform float uTime, uTw, uPx; varying float vA, vTt; uniform vec3 uC0, uC1; varying vec3 vCo; uniform vec4 uMo; uniform vec3 uCh; uniform mat4 uFm, uFi;
vec3 puff(){ if(wK.x>.5||abs(uMo.y)<.001) return vec3(0.); vec3 p=(uFi*vec4(wR,1.)).xyz, r=vec3(0.); for(int i=0;i<2;i++){ vec3 c=uCh*vec3(i==0?1.:-1.,1.,1.), d=p-c; r+=normalize(p-c*vec3(.35,1.,1.)+vec3(0.,0.,.075))*exp(-dot(d,d)/(.062*.062))*uMo.y*.056; } return mat3(uFm)*r; } // 腮帮子鼓起来时胡子根跟着走，和 view_cats_mouth.js 里鼓腮的算法一样
vec3 wAt(float t){ float L=wD.w, q=wK.y*6.2832, k=wK.x>.5?.35:1.; vec3 p=wR+puff()+wD.xyz*L*t; p.y-=L*t*t*(wK.x>1.5?.10:wK.x>.5?.30:.26+.10*wK.y); vec3 s=normalize(cross(wD.xyz,vec3(0.,1.,0.))+1e-4); p+=L*t*t*k*(vec3(0.,1.,0.)*(.018*sin(uTime*(2.1+wK.y)+q)+uTw*.045*sin(uTime*41.+q))+s*(.016*sin(uTime*(1.6+wK.y*.7)+q*2.)+uTw*.03*sin(uTime*37.+q))); return p; }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', 'vec3 transformed=wAt(position.x);')
      .replace('#include <project_vertex>', `vec4 mvPosition=modelViewMatrix*vec4(transformed,1.); { float t=position.x; vec3 q=(modelViewMatrix*vec4(wAt(t+.03),1.)).xyz, sd=normalize(cross(q-mvPosition.xyz,mvPosition.xyz)); float sc=length(modelViewMatrix[0].xyz), w=sc*(wK.x>1.5?.0009:.00115)*(1.-.92*t), mn=-mvPosition.z*uPx*.62; vA=clamp(w/mn,0.,1.); vTt=t; vCo=wK.x>1.5?uC1:uC0; mvPosition.xyz+=sd*position.y*max(w,mn); vNormal=normalize(normalize(-mvPosition.xyz)+.7*(viewMatrix*vec4(0.,1.,0.,0.)).xyz); } gl_Position=projectionMatrix*vec4(mvPosition.xy,mvPosition.z,1.); { vec4 c2=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+.16+(wK.x>.5?0.:.45*position.x),1.); gl_Position.z=c2.z/c2.w*gl_Position.w; } /* 稍微往前让一点（胡子越到尖让得越多），不被脸上、胸口的毛切成一截一截 */`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA, vTt; varying vec3 vCo;').replace('#include <color_fragment>', 'diffuseColor.rgb*=vCo; diffuseColor.a=vA*smoothstep(0.,.03,vTt+.012); diffuseColor.rgb*=mix(.7,1.,smoothstep(0.,.25,vTt));').replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,vec3(dot(outgoingLight,vec3(.36,.46,.18))),.4)*1.25;\n#include <opaque_fragment>').replace('#include <normal_fragment_begin>', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); }; m.customProgramCacheKey = () => 'cats-whisker';
  const o = new THREE.Mesh(g, m), sz = new THREE.Vector2(); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 1; o.name = 'whiskers'; o.onBeforeRender = (r, _, cam) => { r.getDrawingBufferSize(sz); U.uPx.value = 2 / (cam.projectionMatrix.elements[5] * sz.y); }; o.U = U; return o;
}

// ---------- 眼睛：盖在画的眼睛上面的真眼珠，瞳孔、眼神、眼皮都能动 ----------
// 眼睛自己的坐标：+Z 朝外，+Y 朝上，半径 1
// 眼珠、眼皮、铃铛等小件共用一套程序。uEyeR 大于零是眼皮半径，负数是眼珠，零是普通小件。
// 眼皮仍用短毛的光照和反光，其余两种仍是标准材质。用同一对插值量传眼球方向或毛根、毛梢。
function catDetail(m, F, part, U) {
  m.customProgramCacheKey = () => 'cats-detail';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, F, U, { uEyeR: { value: part } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uEyeR; uniform mat3 uRot;' + FUR_V)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (uEyeR>0.) {
          vRoot=position*uEyeR;
          vC=normalize(vec3(position.x*.72,1.,position.z*.16));
          vC=normalize(vC-position*dot(vC,position)/dot(position,position)+1e-4)*.78;
          vH=uv.y; vLn=.46; vT=normalMatrix*vC;
        } else {
          vRoot=normalize(position); vT=uRot*vRoot;
          vH=0.; vLn=0.; vC=vec3(0.);
        }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uEyeR; uniform vec3 uPu; uniform float uTime, uGlow; uniform vec3 uI0,uI1,uI2,uW; float eh(float x){ return fract(sin(x*127.1)*43758.5); } float en(float x){ float i=floor(x); return mix(eh(i),eh(i+1.),smoothstep(0.,1.,x-i)); }
` + FUR_F)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
${FUR_L}
#undef RE_Direct
#define RE_Direct(L,P,N,E,Nc,M,R) if (uEyeR>0.) RE_Direct_Fur(L,P,N,E,Nc,M,R); else RE_Direct_Physical(L,P,N,E,Nc,M,R)
#define RE_IndirectSpecular if (uEyeR<=0.) RE_IndirectSpecular_Physical
`)
      .replace('#include <color_fragment>', `vec3 vE=vRoot, vS=vT;
        if (uEyeR<0.) { vec3 e=normalize(vE); vec2 q=e.xy; float r=e.z>0.?length(q):1.5, a=atan(q.y,q.x), f=en(a*16.+40.)*.55+en(a*43.+9.)*.45, aw=fwidth(r)*1.2+.004;
        vec3 c=mix(uI0,uI1,smoothstep(.25,.74,r)); c*=.82+.34*f; c+=uI0*.35*smoothstep(.1,-.6,q.y)*smoothstep(.74,.45,r); c=mix(c,uI2,smoothstep(.69,.80,r)); c=mix(c,uW,smoothstep(.83-aw,.86+aw,r));
        float h=uPu.y, w=uPu.x, ty=clamp(1.-(q.y*q.y)/(h*h),0.,1.), hw=w*pow(ty,mix(.95,.5,smoothstep(.2,.9,w/h))), pa=fwidth(q.x)+.006, pu=smoothstep(hw+pa,hw-pa,abs(q.x))*step(abs(q.y),h)*step(0.,e.z); c=mix(c,vec3(.012,.008,.008),pu);
        if(uPu.z>.001){ float sp=sin(a+r*15.-uTime*4.1), k=smoothstep(-.25,.25,sp); vec3 sc=mix(vec3(.05,.03,.03),mix(uW,uI0,.35),k); c=mix(c,e.z>0.?sc:uW,uPu.z); }
        diffuseColor.rgb=c*mix(.55,1.,smoothstep(.95,.15,vS.y)); }
        else if (uEyeR>0.) { vec3 fc=vec3(1.); float fk=1., kk=.82, lw=1.; ${TONE_B}
        vec3 root=vRoot/uEyeR;
        float comb=texture(uHair,vec3(root.x*(1.-.36*vH)*1.8,vH*.71,root.z*.28)).g-.5;
        float base=smoothstep(.0,.23,vH+.048*comb);
        diffuseColor.rgb*=fc*mix(.36,1.16,base)*(1.+.44*comb);
      }
        else {
          #include <color_fragment>
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uEyeR>0.) { gT=normalize(vT); normal=normalize(normal+gT*(.10+.30*gH)*gW+gJ*cross(gT,normal)*gW); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (uEyeR>0.) {
          #if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
          reflectedLight.indirectDiffuse+=iblIrradiance*RECIPROCAL_PI*material.diffuseColor;
          #endif
          reflectedLight.indirectDiffuse*=gAo*(1.+.70*gW);
        }`)
      .replace('#include <opaque_fragment>', `if (uEyeR<0.) { vec3 dc=max(diffuseColor.rgb,vec3(.004)), lt=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse; float li=clamp(dot(lt,vec3(.4))/dot(dc,vec3(.4)),.30,1.15); float er=length(vE.xy), inIris=step(0.,vE.z)*smoothstep(.86,.70,er); outgoingLight=dc*li+mix(uI0,uI1,.35)*uGlow*inIris*smoothstep(.02,.16,dot(dc,vec3(.33)))*(.75+.55*smoothstep(.75,.2,er)); /* 夜里自己发亮，瞳孔还是黑的 */ vec2 g=vS.xy; if(vS.z>0.) outgoingLight+=vec3(1.,.98,.94)*(1.5*smoothstep(.19,.15,length((g-vec2(-.30,.36))*vec2(1.,.92)))+.6*smoothstep(.085,.06,length(g-vec2(.30,-.30)))); }
        else if (uEyeR>0.) { ${FUR_END} outgoingLight+=.08*diffuseColor.rgb; }
        #include <opaque_fragment>`);
  };
  return m;
}
function eyeMat(iris, U, F) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0, envMapIntensity: 0.25 });
  return catDetail(m, F, -1, { ...U, uI0: { value: new THREE.Color(iris[0]) }, uI1: { value: new THREE.Color(iris[1]) }, uI2: { value: new THREE.Color(iris[2]) }, uW: { value: new THREE.Color(iris[3]) } });
}
function lidMat(D, F) {
  return catDetail(new THREE.MeshStandardMaterial({ color: D.lid[0], roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.9 }), F, D.eyeR);
}

// 沿眼球表面弯起弧线，眼皮和睑缘等弧。下半球倒过来装，局部弯曲的符号也反过来。
function bow(g, side) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 1.07, a = (0.15 - 0.63 * x*x) * side;
    const cs = Math.cos(a), sn = Math.sin(a);
    for (const v of [p,n]) {
      const y = v.getY(i), z = v.getZ(i);
      v.setY(i, y*cs + z*sn); v.setZ(i, z*cs - y*sn);
    }
  }
  return g;
}
class Eye {
  constructor(D, e, tier, U, F) {
    this.o = new THREE.Group(); this.o.matrixAutoUpdate = false; const n = V(...e.n).normalize(), up = V(0, 1, 0).addScaledVector(n, -n.y).normalize(), rt = V().crossVectors(up, n); this.rest = new THREE.Matrix4().makeBasis(rt, up, n).setPosition(V(...e.c).addScaledVector(n, -D.eyeIn)); this.sgn = e === D.eyes[0] ? 1 : -1;
    const hi = tier !== 'low', a = hi ? 28 : 16, R = D.eyeR, ball = this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, a, a * 0.7 | 0), eyeMat(D.iris, this.U = { ...U, uRot: { value: new THREE.Matrix3() } }, F)); ball.scale.setScalar(R); ball.receiveShadow = true;
    this.R = R;
    const lid = lidMat(D, F), rim = new THREE.MeshStandardMaterial({ color: D.lid[1], roughness: 0.88 });
    const mk = s => {
      const g = new THREE.Group(), w = new THREE.Group();
      const sh = new THREE.SphereGeometry(1.07, a, a / 4 | 0, 0, Math.PI * 2, 0, Math.PI / 2);
      const tr = new THREE.TorusGeometry(1.07, 0.044, hi ? 6 : 4, a).rotateX(Math.PI / 2);
      g.add(new THREE.Mesh(bow(sh, s), lid), new THREE.Mesh(bow(tr, s), rim));
      if (s < 0) g.rotation.z = Math.PI;
      w.add(g); w.scale.setScalar(R * (s < 0 ? 0.995 : 1)); return w;
    };
    this.upL = mk(1); this.loL = mk(-1); this.upL.rotation.order = this.loL.rotation.order = 'ZXY'; this.o.add(ball, this.upL, this.loL);
  }
  // hm：头的蒙皮矩阵；dir：看的方向（猫自己的坐标）；x：表情
  set(hm, dir, x) {
    const shut = 1 - seg(x.open, 0.04, 0.24);
    // 合眼时短毛向眼眶铺开，略盖住原模型上的黑眼圈。
    this.o.matrix.multiplyMatrices(hm, this.rest);
    if (x.big !== 1 || shut > 0) {
      this.o.matrix.multiply(m0.makeScale(x.big * (1 + 0.10*shut), x.big * (1 + 0.15*shut), x.big)
        .setPosition(0, this.R * 0.055*shut, 0));
    }
    const d = v0.copy(dir).transformDirection(m0.copy(hm).multiply(this.rest).invert()), yw = clamp(Math.atan2(d.x, Math.max(0.15, d.z)), -0.5, 0.5), pt = clamp(Math.asin(clamp(d.y, -1, 1)), -0.42, 0.34); this.ball.rotation.set(-pt, yw, 0, 'YXZ'); this.ball.updateMatrix(); this.U.uRot.value.setFromMatrix4(m0.makeRotationFromEuler(this.ball.rotation));
    this.upL.rotation.set(lerp(lerp(0.06, -1.18, x.open), 0.012, shut), 0, x.tilt * this.sgn);
    this.loL.rotation.set(lerp(lerp(-0.06, 1.15, x.low), -0.012, shut), 0, x.tilt * this.sgn * lerp(0.3, 1, shut));
  }
}

// 眼睛的光晕：加亮叠上去的软圆点，永远朝着镜头；脸转过去就没有
let haloTex = null; function haloMat(c) { if (!haloTex) { const n = 64, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const r = Math.hypot((i % n + 0.5) / n - 0.5, ((i / n | 0) + 0.5) / n - 0.5) * 2, v = Math.pow(Math.max(0, 1 - r), 2.6) * 255; d.set([v, v, v, 255], i * 4); } haloTex = new THREE.DataTexture(d, n, n); haloTex.magFilter = haloTex.minFilter = THREE.LinearFilter; haloTex.needsUpdate = true; } return new THREE.SpriteMaterial({ map: haloTex, color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 }); }

// ---------- 一只猫 ----------
const HIT = WIN.hit, LAND = 0.58;
// 擦边扑空后立即弹起。否则小鼠绕回来时会钻进仍按住桌面的爪子。
// 只记这次收爪的节奏，猫的判定、冷却与下一次瞄准不变。
const brushed = new WeakSet();
function holdTime(c, over) {
  if (c.swipe) return c.swipe.duration + .025;
  if (over?.kind === 'cat' && over.cat === c.id) return 0.22;
  if (!brushed.has(c)) return 0.40;
  // 沿桌边斜着伸长胳膊时，回程要越过镜头。保留落桌那一下压扁，再少停一帧。
  const reach = seg(c.side * c.hit.x, EDGE - 2, EDGE - 1) * seg(Math.abs(c.hit.z - c.z), 4, 5);
  return lerp(.033, .014, reach);
}
const craneY = l => LEAN.y * Math.min(1, l) + LEAN.z * Math.max(0, l - 1); // 探身时眼睛抬高多少，和 cats.js 的 leaned 同一个式子
// 返程找老鼠时的样子。crane：探过去多少（和规则的 c.lean 同一个数）；sniff：抽一下鼻子；seek：在找；mad：看见了在追
function hunting(c, game, t) {
  const H = game?.haul?.hunt; if (!H || game.finish || game.over || c.bait || c.away > 0) return null;
  const seek = H.mode === 'search' ? 1 : 0, C = H.close?.c === c ? H.close : null, bump = (x, w) => x < 0 || x > w ? 0 : Math.sin(Math.PI * x / w);
  // 闻过来的四声，一声抽一下；探到跟前以后接着快快地闻
  let sniff = C ? Math.max(...SNIFFS.map(s => bump(C.t - s, .34)), C.t > 2 ? bump((C.t * 3.1) % 1, .7) : 0) : c.sniffing || seek && c.scout?.kind === 'last' ? bump((t * 2.4) % 1.9, .8) : 0;
  return { crane: c.lean || 0, sniff, seek, near: C ? seg(C.t, .4, 1.7) : 0, mad: !seek && c.cause === 'chase' && H.seen ? 1 : 0 };
}
const game_woozy = c => c.woozy > 0 ? c.woozy : 0;
const aimPhase = c => clamp(c.t / (c.aimT || TUNE.aim));
// 两边一起动时，远处巡视的猫不能抢走桌边那只的提示。已经照到、锁定、落爪仍优先。
function alert(game) {
  const a = alertOf(game);
  if (a.level > 0 && a.level <= 0.4) {
    const nose = game.cats.find(c => (c.st === 'stop' || c.st === 'look') && c.cause === 'nose' && c.side * game.m.x > 4.7 && Math.abs(c.z - game.m.z) < 3.6);
    if (nose) return { level: nose.st === 'stop' ? 0.2 : 0.4, cat: nose };
  }
  return a;
}
// 爪影和伸爪共用实际瞄准进度，瞄住才有影。拍中后提早松手露出压扁的老鼠，影子也跟着收。
function pawPower(c, over) {
  if (c.st === 'aim') return Math.sqrt(c.aimK ?? ease(aimPhase(c)));
  if (c.st !== 'slap') return 0;
  const lift = FALL + holdTime(c, over);
  return 1 - seg((c.slapT >= 0 ? c.slapT : c.t) + (c.swipe && over ? over.t : 0), lift, lift + 0.17);
}
const spring = (o, k, to, dt, w = 260, d = 17) => { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { o['v' + k] = (o['v' + k] || 0) + ((to - o[k]) * w - (o['v' + k] || 0) * d) * h; o[k] += o['v' + k] * h; } };
const heading = (al, side) => Math.atan2(-Math.sin(al), -side * Math.cos(al)); // al：0 正对桌子，±90° 沿着桌边
// 和规则共用按住点心的时刻。到位之前，沿长凳追，眼睛先跟着点心飞。
const biteTime = c => c.biteAt ? c.t - c.biteAt : -1;
// 按住为零，送嘴和最后咽下的时刻由规则决定。用菜名选动作，换碟、翻倍都不变。
const pulse = (t, a, b, c, d) => seg(t, a, b) * (1 - seg(t, c, d));
// 轮到它看杯子的这一眼：看歪，眯眼凑近，临走又猛地往另一边歪。两只爪始终搭在桌沿。
function puzzled(c) {
  const w = c.cupWatch, t = .84 + (w?.t ?? 9) * 1.28, up = seg(c.look, 0.55, 0.93);
  const cock = seg(t, 0.88, 1.26) * up, lean = pulse(t, 1.57, 1.99, 2.28, 2.56) * up;
  const snap = seg(t, 2.30, 2.55) * up, blink = pulse(t, 2.22, 2.29, 2.32, 2.40);
  const flick = pulse(t, 0.79, 0.88, 0.94, 1.11) + pulse(t, 2.38, 2.46, 2.58, 2.78);
  return {
    y: w?.y ?? .60, cock, lean, snap, blink, flick,
    roll: c.side * (0.44 * cock - 0.22 * lean - 0.98 * snap + 0.13 * seg(t, 3.18, 3.75)),
    focus: up * (0.26 + 0.18 * cock + 0.24 * snap)
  };
}
function feeding(c, t) {
  const key = MENU[c.bait.kind]?.key;
  const round = key === 'sesameball' || key === 'hawthorn' || key === 'xiaolongbao';
  const chewy = key === 'zongzi' || key === 'lotus' || key === 'springroll' || key === 'charsiubao';
  const rich = key === 'eggtart' || key === 'shumai' || key === 'hargow';
  const left = TO_MOUTH + c.meal - t;
  // 蛋挞一类先扫嘴角，再反方向舔到鼻尖。连吃最短的那档也能分清两次。
  const finish = rich ? lerp(0.43, 0.61, seg(c.meal, 1.45, 1.8)) : 0.37;
  const first = rich && left > finish * 0.49;
  const stroke = first ? (finish - left) / (finish * 0.37) : 1 - left / (rich ? finish * 0.49 : finish);
  const lick = pulse(stroke, 0, 0.45, 0.56, 0.97) * (first ? 0.76 : 1);
  const sweep = (first ? -1 : 1) * lerp(-1.14, 1.04, seg(stroke, 0.03, 0.92));
  // 每一口都从合嘴到合嘴。耐嚼的先憋一下，吃得越久嚼的次数越多，头只在咽下去时动。
  const span = TO_MOUTH + c.meal - finish - 0.80;
  const n = Math.max(1, Math.round(span / (chewy ? 0.36 : 0.29)));
  const u = clamp((t - 0.80) / span), phase = (u - (chewy ? 0.058 : 0.027) * Math.sin(u * 2 * Math.PI)) * n;
  const jaw = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI);
  const full = seg(t, 0.71, 0.83) * seg(left, finish - 0.07, finish + 0.10);
  const cheeks = full * (chewy ? 1.07 - 0.30 * jaw : rich ? 0.51 - 0.15 * jaw : 0.74 - 0.22 * jaw);
  const gulp = pulse(left, finish - 0.16, finish - 0.03, finish + 0.01, finish + 0.16);
  const brace = pulse(t, -0.56, -0.33, -0.24, -0.06);
  const slip = round ? pulse(t, 0.01, 0.13, 0.15, 0.30) : 0;
  const sour = key === 'hawthorn' ? pulse(t, 0.76, 0.90, 1.06, 1.30) : 0;
  return { left, finish, first, brace, slip, sour, jaw, cheeks, full, gulp, lick, sweep, effort: chewy ? full : 0 };
}
// 没轮到看杯子的那只：舔舔爪子，或者打个哈欠。眼睛闭着、眯着，光也收了。
function idling(o) {
  const { k, t, d } = o, w = seg(t, 0, .42) * (1 - seg(t, d - .38, d));
  if (k === 'yawn') return { w, yawn: seg(t, .16, .62) * (1 - seg(t, d - .62, d - .16)), paw: 0, lick: 0, sweep: 0 };
  const q = (t - .40) / .43, n = Math.floor(q), f = q - n, on = q > 0 && t < d - .42; // 一下一下地舔，一下 0.43 秒
  return { w, yawn: 0, paw: w, lick: on ? pulse(f, 0, .4, .52, .96) : 0, sweep: on ? lerp(-.7, .8, seg(f, .05, .9)) : 0, nod: on ? Math.sin(f * Math.PI) : 0 };
}
function groom(P, yaw, side, lip, out, D, rest) {
  const ha = yaw + P.yaw, hd = D.pawC * D.S, w = rest.paw;
  const o = P.p.clone().add(v0.set(Math.cos(ha) * hd, -D.pawY, -Math.sin(ha) * hd));
  // 举到嘴边，贴着舌尖。嘴在哪照上一格的头算，头一点一点，爪子跟得上。
  const [near, low, pit] = side < 0 ? [.60, .46, .95] : [.50, .38, 1.16], sg = side > 0 ? 1 : -1;
  o.lerp(v1.copy(lip).addScaledVector(out, near).add(v2.set(0, .05 * rest.nod - low, 0)), w);
  o.y += .5 * Math.sin(Math.PI * w);
  P.hero = { o, b: lerp(D.paw0, D.paw * .66, w), yaw: P.yaw, pit: (pit + .10 * rest.nod) * w, roll: sg * .42 * w, sq: 0, sp: .14 * w, pole: V(-.35, lerp(1, -1, seg(w, .1, .5)), sg * .55) };
  P.p.copy(o);
}
function scoop(c, P, yaw, ez, D, t, act) {
  const side = c.side, at = c.bait, ha = yaw + P.yaw, hd = D.pawC * D.S;
  const home = P.p.clone().add(v0.set(Math.cos(ha) * hd, -D.pawY, -Math.sin(ha) * hd));
  // 从远侧绕到点心上方，肉垫压一下，勾回来。手腕、食物和嘴分开走，免得爪尖扎进脸。
  const reach = seg(t, -0.60, -0.12), down = seg(t, -0.16, 0), pull = seg(t, 0.08, 0.46), back = seg(t, 0.64, 1.07);
  const o = home.clone().lerp(V(at.x, at.y + 0.2, at.z - 0.37), reach);
  o.y += (1.62 + 0.48 * Math.sin(Math.PI * reach)) * reach * (1 - down);
  o.lerp(V(side * 5.37, side < 0 ? 1.35 : 0.91, ez - 0.66), pull);
  o.y += 0.88 * Math.sin(Math.PI * pull);
  o.lerp(home, back);
  o.y += 0.22 * Math.sin(Math.PI * back);
  const roll = side * pull * (1 - back), angle = Math.atan2(ez - at.z, at.x - side * (EDGE + 1));
  P.hero = { o, b: lerp(D.paw0, D.paw * 0.71, reach * (1 - back)),
    yaw: P.yaw + Math.atan2(Math.sin(angle - ha), Math.cos(angle - ha)) * reach * (1 - pull),
    pit: 0.68 * reach * (1 - down) - 0.44 * pull * (1 - back), roll: 0.72 * roll + side * 0.17 * act.slip,
    sq: 0.30 * Math.exp(-((t - 0.04) ** 2) / 0.004), sp: 0.16 * down * (1 - pull) + 0.16 * act.slip };
  P.p.copy(o);
}

// 从口腔深处伸出来，到下唇再沿嘴角往上弯。每圈是扁椭圆，舌尖窄一些。
const ROWS = 12, RING = 12;
function tongue() {
  const g = new THREE.BufferGeometry(), ix = [];
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < RING; j++) {
    const a = i*RING+j, b = i*RING+(j+1)%RING;
    ix.push(a,a+RING,b, b,a+RING,b+RING);
  }
  g.setIndex(ix);
  for (const k of ['position','normal']) g.setAttribute(k,
    new THREE.BufferAttribute(new Float32Array(3*(ROWS+1)*RING), 3).setUsage(THREE.DynamicDrawUsage));
  g.boundingSphere = new THREE.Sphere(V(), 0.085);
  const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color: 0xffa6b6, emissive: 0x984c60, emissiveIntensity: 0.35, roughness: 1, envMapIntensity: 0.13
  }));
  o.name = 'cat_tongue'; o.matrixAutoUpdate = o.visible = false;
  return o;
}
function curl(g, side, { lick, first, sweep }) {
  const p = g.attributes.position, reach = 0.11 + 0.89 * Math.sqrt(lick), corner = first ? side : -side;
  for (let i = 0; i <= ROWS; i++) {
    const u = i / ROWS, v = u * reach;
    const x = corner * (0.009 + 0.021 * v) - side * 0.013 * v * sweep;
    const y = -0.013 + 0.046 * seg(v, 0.24, 1.05);
    const z = -0.026 + 0.052 * (1 - (1-v)**3) - 0.008 * v**4;
    const k = clamp((v-0.24)/0.81), dy = 0.046 * 6 * k*(1-k) / 0.81, dz = 0.156 * (1-v)**2 - 0.032 * v**3;
    const tip = Math.sqrt(1 - clamp((u-0.60)/0.40)**2), width = (0.011 + 0.003*v) * tip;
    for (let j = 0; j < RING; j++) {
      const a = 2*Math.PI*j/RING, q = Math.cos(a);
      const h = (0.0038*Math.sin(a) - 0.0017*Math.exp(-q*q*20)) * tip / Math.hypot(dy,dz);
      p.setXYZ(i*RING+j, x + width*q, y - dz*h, z + dy*h);
    }
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

class CatView {
  constructor(id, gltf, tier) {
    const D = this.D = CAT[id]; this.id = id; this.tier = tier; this.g = new THREE.Group(); this.g.name = 'cat_' + id; { let on = true; Object.defineProperty(this.g, 'visible', { configurable: true, enumerable: true, get: () => on && !globalThis.READY, set: v => { on = v; } }); } /* 加载完了、第一次 update 以前不显示：还没摆姿势，项圈、铃铛、胡子会浮在原点（火锅上面）。加载时照旧露着（有加载页盖着），让显卡先预热：一直藏着的话，开玩头几秒会顿一下 */ let mesh, collar, info; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; else if (o.isMesh) collar = o; if (o.userData.lod) info = o.userData; }); if (!mesh || !info) throw new Error('猫的模型是旧的：先跑 tools/cats_fur.mjs');
    const sk = mesh.skeleton, low = tier === 'low'; this.rig = new Rig(sk.bones); this.mesh = mesh; this.lod = info.lod; mesh.removeFromParent(); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    this.MO = mouthUniforms(id); { const h = this.rig.i('head'), K = new THREE.Matrix4().compose(this.rig.rp[h], this.rig.rq[h], V(1, 1, 1)).multiply(sk.boneInverses[h]).multiply(mesh.bindMatrix), U = this.MO.U; U.uMk.value.multiplyMatrices(this.MO.Fi, K); U.uMi.value.setFromMatrix4(m0.copy(U.uMk.value).invert()); U.uHd.value = h; }
    const F = this.F = { ...furU(D.pelt, low), uEar: { value: 0.9 }, uWarm: { value: 0 } }, map = mesh.material.map, geo = mesh.geometry; map.anisotropy = 4; mesh.material = furMat(map, F, this.MO.U, false); mesh.material.shadowSide = THREE.DoubleSide; /* 只画背面的话，爪子贴着桌面的地方会漏一道光 */ { const dm = mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal*.012;'); }; } /* 投影子时身体收瘦一点，不然光擦着皮过去的地方自己挡自己，出一块硬边的黑斑 */
    this.pts = furPts(geo, sk, mesh.bindMatrix, this.lod.skin);
    this.g.add(mesh); mesh.onBeforeShadow = (_r, _o, _c, _sc, g) => g.setDrawRange(...this.lod.shade);
    mesh.onBeforeRender = (_r, _s, cm, g) => { const U = this.MO.U; if (U.uMo.value.x > 0) U.uMc.value.setFromMatrixPosition(cm.matrixWorld).applyMatrix4(m1.copy(this.g.matrixWorld).invert()).applyMatrix4(m1.copy(this.hm).invert()).applyMatrix4(this.MO.Fi); /* 嘴里是照镜头位置算的，画之前现取，切镜头也不会错一帧 */ g.setDrawRange(...(this.lod.skin)); }; // 骨头不进场景，世界矩阵由 Rig 直接写
    if (!low) { // 一层层的毛：和皮用同一批点、同一副骨头
      const sm = furMat(map, F, this.MO.U, true), sg = shellOf(geo, sm), cull = furCull(geo, sk, this.lod.fur, sg), sh = this.fur = new THREE.SkinnedMesh(sg, sm); sh.bind(sk, mesh.bindMatrix); sh.bindMode = mesh.bindMode; sh.frustumCulled = false; sh.receiveShadow = true; sh.renderOrder = -1; sh.name = 'cat_fur'; this.g.add(sh);
      sh.onBeforeRender = (r, _s, cm, g) => {
        const p = pxOf(r, cm, this.g, D.S), layers = cm.userData.furLayers ?? layersOf(p);
        g.setDrawRange(0, cull(cm));
        // 撞头后随暖光逐步少画两层。已降到五层以下时保持原数。
        g.instanceCount = F.uN.value = Math.min(layers, Math.max(5, layers - Math.round(2 * F.uWarm.value)));
      };
      geo.userData.lite = () => { this.slim(); return geo; }; }
    if (collar) { const o = this.collar = new THREE.Mesh(collar.geometry, new THREE.MeshStandardMaterial({ color: '#a3141a', roughness: 0.55 })); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; this.g.add(o); const n = this.rig.i('nk1'); this.collarI = new THREE.Matrix4().compose(this.rig.rp[n], this.rig.rq[n], V(1, 1, 1)).invert(); }
    this.whisk = whiskers(info.hairs, D, tier, this.MO); this.g.add(this.whisk);
    this.g.scale.setScalar(D.S); this.g.rotation.order = 'YZX'; this.dist = 0; this.pz = null; this.t = 0; this.walk = 0; this.rim = 0; this.sd = null; this.sl = 9; this.k = { yaw: 0, pit: 0, roll: 0, body: 0 };
    this.U = { uPu: { value: V(0.1, 0.6, 0) }, uTime: { value: 0 }, uGlow: { value: 0.5 } }; this.eyes = D.eyes.map(e => new Eye(D, e, tier, this.U, F)); for (const e of this.eyes) this.g.add(e.o); const R = this.rig, h = R.i('head'); this.headI = new THREE.Matrix4().compose(R.rp[h], R.rq[h], V(1, 1, 1)).invert(); this.hm = new THREE.Matrix4();
    this.halo = this.eyes.map(() => { const o = new THREE.Sprite(haloMat(D.iris[0])); o.renderOrder = 6; this.g.add(o); return o; }); this.glow = 0.5;
    if (D.bell) this.makeBell(tier); this.arm3 = new HeroArm(D, F, tier); this.tongue = tongue(); this.g.add(this.arm3.o, this.tongue);
    this.x = { pu: 0.15, big: 1, open: 0.8, low: 1, tilt: 0, earR: 0, earL: 0, flat: 0, perk: 0, puff: 0, swirl: 0 }; this.look = V(1, 0, 0); this.sm = V(1, 0, 0); this.lastSt = ''; this.stT = 0;
    // 量一次「抬到头、看正前方」时眼睛在哪，以后按它放位置
    const K = { walk: 0, ph: 0, yaw: 0, pit: 0, roll: 0, paws: null }; this.pose({ ...K, u: 1 }); this.eyeUp = this.eyeMid(V()); this.pose({ ...K, u: 0 }); this.eyeDn = this.eyeMid(V());
  }
  // 玩到一半降到低档：毛一层都不画了，皮上改成抹出来的毛。着色器不用重编，只改一个数
  slim() { this.F.uLow.value = 1; if (this.fur) { this.fur.visible = false; this.fur = null; } this.arm3.slim(); }
  makeBell(tier) { const b = this.D.bell, g = this.bell = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#f0b429', metalness: 0.9, roughness: 0.25 }), dk = new THREE.MeshStandardMaterial({ color: '#3a2305', roughness: 0.8 }), n = tier === 'low' ? 12 : 24, add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; }; add(new THREE.SphereGeometry(1, n, n * 0.7 | 0), gold, 0, -1, 0); add(new THREE.TorusGeometry(1.0, 0.09, 6, n), gold, 0, -1, 0).rotation.x = Math.PI / 2; add(new THREE.TorusGeometry(0.3, 0.1, 6, 12), gold, 0, 0.12, 0); add(new THREE.BoxGeometry(0.3, 0.16, 1.5), dk, 0.42, -1.72, 0).rotation.z = 0.5; g.matrixAutoUpdate = false; this.g.add(g); this.bellI = new THREE.Matrix4().compose(this.rig.rp[this.rig.i(b.on)], this.rig.rq[this.rig.i(b.on)], V(1, 1, 1)).invert(); }
  eyeMid(o) { const e = this.D.eyes, R = this.rig, h = R.i('head'); o.set(0, 0, 0); for (const k of e) o.add(v0.fromArray(k.c).sub(R.rp[h]).applyQuaternion(q0.copy(R.rq[h]).invert()).applyQuaternion(R.q[h]).add(R.p[h])); return o.multiplyScalar(1 / e.length); }
  // 摆姿势（猫自己的坐标）。k：walk 走路的程度，ph 步子走到第几圈，u 抬起来的程度，yaw/pit/roll 头朝哪，paws / feet 前爪、后脚的目标 [左, 右]（没有就踩地）
  pose(k) {
    const R = this.rig, D = this.D, X0 = this.x, u = k.u, w = k.walk, TAU = Math.PI * 2, ph = k.ph; R.reset();
    // 身子：走时一颠一扭；抬起来时以胯为轴往上翻
    const hip = R.rp[R.i('sp1')].clone(), breath = Math.sin(this.t * 1.7) * 0.5, bob = w * (Math.sin(ph * TAU * 2) * 0.006 - 0.004), roll = w * D.waddle * RAD * Math.sin(ph * TAU) + (k.lurch || 0), sway = w * 0.05 * Math.sin(ph * TAU + 0.6) + (k.wig || 0), th = D.theta * RAD * u + (k.lean || 0), dip = Math.sin(Math.PI * clamp(u * 1.6)) * (u < 0.625 ? 1 : 0);
    R.rot('root', new Q4().setFromAxisAngle(Z, th).multiply(new Q4().setFromAxisAngle(X, roll)).multiply(new Q4().setFromAxisAngle(Y, sway)), hip); R.move('root', V(0.02 * u, bob + 0.03 * u - 0.05 * dip + (k.dy || 0), w * 0.006 * Math.sin(ph * TAU)));
    for (const n of ['sp2', 'sp3', 'sp4']) if (R.has(n)) { R.turn(n, Z, (D.bend + breath * 0.5) * RAD * u + (k.arch || 0)); R.turn(n, Y, -sway * 0.7); }
    // 后腿
    const foot = (n, off) => { const s = ((ph + off) % 1 + 1) % 1, B = 0.64, half = D.stride / D.S * B / 2 * (k.long || 1); let x, y = 0; if (s < B) x = lerp(half, -half, s / B); else { const f = (s - B) / (1 - B); x = lerp(-half, half, ease(f)); y = Math.sin(f * Math.PI) * D.lift; } const h = D.home[n]; return { x: h[0] + x * w, y: y * w, z: h[1], up: y * w / D.lift }; };
    for (const [s, off] of [['L', 0], ['R', 0.5]]) { const f = foot('H' + s, off), a = R.rp[R.i('hock' + s)], to = V(f.x + 0.03 * u, a.y + f.y + 0.012 * f.up, f.z), F = k.feet && k.feet[s === 'R' ? 1 : 0]; if (F) to.lerp(F.p, F.k); R.ik('hip' + s, 'knee' + s, 'hock' + s, to, V(1, 0.25, 0)); R.setQ('hock' + s, new Q4().setFromAxisAngle(Z, lerp(-0.5 * f.up - 0.12 * u, F ? F.pit : 0, F ? F.k : 0))); }
    // 前腿
    ['L', 'R'].forEach((s, i) => { const f = foot('F' + s, i ? 0.75 : 0.25), a = R.rp[R.i('paw' + s)], to = V(f.x, a.y + f.y, f.z), P = k.paws && k.paws[i]; if (P) to.copy(P.p); const lift = P ? P.k : 0, sg = i ? 1 : -1;
      if (lift > 0) R.turn('sc' + s, Z, 0.5 * lift - (P.hero?.lower || 0));
      if (P && P.hero) { this.hero(s, P); return; }
      R.ik('up' + s, 'arm' + s + '0', 'paw' + s, to, lift > 0 ? V(-1 + 0.6 * lift, -0.5 * lift, sg * 0.75 * lift) : V(-1, 0, 0)); R.setQ('paw' + s, new Q4().setFromAxisAngle(Y, P ? P.yaw : 0).multiply(q1.setFromAxisAngle(Z, P ? P.pit : -0.75 * f.up)).multiply(q0.setFromAxisAngle(X, P && P.roll || 0)).clone()); });
    // 头：先定头要朝哪，脖子分担一部分
    const hd = R.i('head'), goal = new Q4().setFromAxisAngle(Y, k.yaw).multiply(q0.setFromAxisAngle(Z, k.pit)).multiply(q1.setFromAxisAngle(X, k.roll)).multiply(q2.setFromAxisAngle(Y, -D.headYaw * RAD)).multiply(R.rq[hd]), part = (n, f) => { const d = goal.clone().multiply(q0.copy(R.q[hd]).invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); R.rot(n, new Q4().slerp(d, f)); };
    const nk = (k.neck || 0) + D.neck * u; if (nk) R.turn('nk1', Z, nk); if (R.has('nk2')) { part('nk1', 0.22); part('nk2', 0.4); } else part('nk1', 0.4); R.rot('head', goal.clone().multiply(q0.copy(R.q[hd]).invert()));
    // 耳朵：绕自己的根转；flat 往后压平，perk 竖高
    const hq = R.q[hd].clone().multiply(q0.copy(R.rq[hd]).invert()).multiply(q1.setFromAxisAngle(Y, D.headYaw * RAD)), ax = (x, y, z) => V(x, y, z).applyQuaternion(hq);
    for (const [s, sg, a] of [['R', 1, X0.earR], ['L', -1, X0.earL]]) { const pv = V(...D.ear[sg > 0 ? 0 : 1]).sub(R.rp[hd]).applyQuaternion(q0.copy(R.rq[hd]).invert()).applyQuaternion(R.q[hd]).add(R.p[hd]), e = new Q4().setFromAxisAngle(ax(0, 1, 0), a).premultiply(q0.setFromAxisAngle(ax(0, 0, 1), 0.95 * X0.flat)).premultiply(q1.setFromAxisAngle(ax(1, 0, 0), sg * 0.75 * X0.flat)); R.rot('ear' + s + '1', e, pv); const sc = 1 + 0.10 * X0.perk; for (const n of R.list('ear' + s)) R.s[R.i(n)].setScalar(sc); }
    // 尾巴：抬起来时根部往回掰，尾巴还是朝天；puff 炸毛变粗
    const tl = this.t, amp = k.tail ?? 1; for (let i = 0; i < 7; i++) { const n = 'tail' + i; if (!R.has(n)) break; if (i < 2) R.turn(n, Z, -th * 0.42); R.turn(n, X, Math.sin(tl * D.tailHz - i * 0.75) * 0.11 * (0.35 + i * 0.18) * amp); if (i > 2) R.turn(n, X, X0.perk * Math.sin(tl * 17) * 0.05 * (i - 2)); R.turn(n, Z, X0.puff * 0.10 * (i < 3 ? 1 : -1)); const pf = 1 + X0.puff * (0.75 + 0.2 * Math.sin(i * 1.3)); R.s[R.i(n)].set(pf, 1, pf); }
    R.mat('head', this.hm).multiply(this.headI); this.whisk.matrix.copy(this.hm); if (this.collar) R.mat('nk1', this.collar.matrix).multiply(this.collarI);
    if (this.bell) { const b = D.bell, sw = Math.sin(tl * 7) * 0.12 * (0.3 + w); R.mat(b.on, this.bell.matrix).multiply(this.bellI).multiply(m0.makeTranslation(...b.c)); v1.setFromMatrixPosition(this.bell.matrix); this.bell.matrix.compose(v1, q0.setFromAxisAngle(X, sw), v0.setScalar(b.r)); } // 铃铛总是往下垂
  }
  // 拍人的前腿：模型自己的小臂和爪子收起来，换上 view_cats_arm.js 那一条；上臂朝它伸出去的方向转，肩膀接得上
  hero(s, P) {
    const R = this.rig, h = P.hero, up = R.i('up' + s), sg = s === 'R' ? 1 : -1, A = R.p[up].clone(), q = new Q4().setFromAxisAngle(Y, h.yaw).multiply(q0.setFromAxisAngle(Z, h.pit)).multiply(q1.setFromAxisAngle(X, h.roll || 0)), t = this.arm3.set(A, h.o, q, h.b, h.pole || V(-0.35, 1, 0.55 * sg), h);
    v3.copy(R.p[R.i('arm' + s + '0')]).sub(A).normalize(); R.rot(up, q2.setFromUnitVectors(v3, v4.copy(t).normalize()).slerp(q3.identity(), 0.62)); R.s[up].set(0.62, 0.62, 0.62); /* 原来那条上臂只跟着转一点，不把胸口的皮拽起来 */ const z = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(v3.copy(R.p[R.i('arm' + s + '0')]).sub(A).multiplyScalar(0.62).add(A)); /* 收在那截短胳膊的头上 */ for (const i of R.sub[up]) R.m[i] = z;
  }
  // 画点心的一方按实际高度取世界中心。先随肉垫，叼着抬头，再咽下。
  foodPose(item, height) {
    if (this.food !== item) return null;
    const t = this.foodT, h = 0.5 * height;
    if (t < 0) return null;
    // 第一口只咬进去一点，余下留在嘴角。咽下去才藏进嘴里，舌头随后出来。
    const { left, finish, jaw } = this.act;
    const swallow = 1 - seg(left, finish, finish + 0.15);
    const s = (1 - 0.13 * seg(t, 0.64, 0.78)) * (1 - swallow);
    if (!s) return { x: 0, y: 0, z: 0, s };
    const p = this.pawW?.clone() ?? V();
    const lift = seg(t, 0.08, 0.25);
    // 圆的从趾缝滑到肉垫边缘，再被卷回来。按下和入嘴两端仍精确重合。
    p.x -= this.act.slip * 0.15 * this.foodSide;
    p.z += 0.37 - 0.07 * lift + this.act.slip * 0.045;
    p.y += lerp(h - 0.20, 0.06 - h * 0.65, lift);
    // 嘴张开时下唇往下走，叼住的位置也要随它移动。
    const hold = seg(t, 0.62, 0.80);
    const mouth = V(-this.foodSide * 0.014 * hold, -this.MO.U.uMo.value.x * this.MO.D.H * 0.47,
      0.022 - hold * (0.008 - 0.004 * jaw) - 0.045 * swallow)
      .applyMatrix4(this.MO.F).applyMatrix4(this.hm).applyMatrix4(this.g.matrix);
    p.lerp(mouth, seg(t, 0.26, 0.45));
    return { x: p.x, y: p.y, z: p.z, s };
  }
  eatFace(t, side) {
    const { jaw, full, lick, cheeks, slip, brace, sour, gulp } = this.act;
    const mouth = this.MO.U.uMo.value;
    mouth.x = 0.84 * pulse(t, 0.23, 0.45, 0.60, 0.76) + (0.18 + 0.20 * jaw) * full + 0.23 * lick;
    mouth.y = cheeks - 0.16 * brace - 0.10 * gulp;
    if (lick > 0.003) {
      this.tongue.visible = true;
      curl(this.tongue.geometry, side, this.act);
      this.tongue.matrix.multiplyMatrices(this.hm, this.MO.F);
    }
    this.whisk.U.uTw.value = 0.65 * full + 0.5 * lick + slip + 0.82 * sour;
  }
  update(c, dt, cam, over) {
    this.tongue.visible = false;
    this.food = c.st === 'bait' ? c.bait : null;
    const bite = this.foodT = this.food ? biteTime(c) : -1;
    const act = this.act = this.food ? feeding(c, bite) : null;
    this.rest = c.lamp?.act && c.st === 'look' ? idling(c.lamp.act) : null;
    this.foodSide = c.side;
    const hold = holdTime(c, over);
    const D = this.D, k = this.k, x = this.x, side = c.side, st = c.st; this.t += dt; this.U.uTime.value = this.whisk.U.uTime.value = this.t; this.whisk.U.uTw.value = st === 'aim' ? 1 : 0; const mv = this.pz === null ? 0 : Math.abs(c.z - this.pz), run = Math.max(1, Math.abs(c.v || 0) / 5); if (mv < 1.5) this.dist += mv / (D.stride * Math.min(run, 2.2)); this.pz = c.z; const a = r => dt ? 1 - Math.exp(-dt * r) : 1; if (st !== this.lastSt) { this.lastSt = st; this.stT = 0; if (st === 'slap') this.sl = 0; } else { this.stT += dt; this.sl += dt; }
    this.sd = this.sd === null ? c.dir : this.sd + clamp(c.dir - this.sd, -dt * 4.2, dt * 4.2); this.up ||= !!Object.defineProperty(this.g, 'visible', { value: true, writable: true, configurable: true, enumerable: true }); this.g.visible = true; this.g.scale.setScalar(D.S);
    this.MO.U.uMo.value.x = this.MO.U.uMo.value.y = 0; if (c.st === 'catch') return this.catchIt(c, cam, over); if (st === 'bonk' || c.bonk > 0) {
      if (!c.bonk) this.launch = this.g.position.clone();
      return this.bonk(c, cam);
    }
    this.launch = null;
    const u = clamp(c.look || 0), wk = st === 'walk' || this.food ? clamp(Math.abs(c.v) / 0.5) : 0; this.walk += (wk - this.walk) * a(8);
    const ez = c.z + this.sd * 1.2, hot = st === 'aim' || st === 'slap', hit = c.swipe || c.hit || { x: 0, y: 0, z: ez };
    // s < 0 举起来，0 是拍到的那一刻。快慢随关卡、长跑和连败帮助变化。
    const phase = st === 'aim' ? aimPhase(c) : 0;
    let s = null; if (st === 'aim') s = c.t - (c.aimT || TUNE.aim) - FALL; else if (st === 'slap') s = (c.slapT >= 0 ? c.slapT : c.t) - FALL; else if (this.sl < 1.5) s = this.sl - FALL; if (st === 'slap') this.sl = s + FALL; if (st === 'aim') this.sl = 9;
    if (this.food) { this.sl = 9; s = null; }
    if (st === 'aim' || st === 'slap' || s === null) this.swiping = !!c.swipe;
    if (c.swipe) this.sweepYaw = Math.atan2(c.swipe.fromZ-c.swipe.toZ,c.swipe.to-c.swipe.from);
    if (c.swipe && over && st === 'slap') { s += over.t; this.sl = s + FALL; }
    const grab = bite >= -0.60 && bite < 1.07;
    const focus = this.food || (this.puzzled?.inspect ? this.puzzled.cup : c.gaze);
    // 身子的朝向：走时沿着长凳；抬头时转过来对着桌子，略偏前进方向
    const gx = hot ? hit.x : (focus?.x ?? 0), gz = hot ? hit.z : (focus?.z ?? ez), al = lerp(this.sd * Math.PI / 2, this.sd * 12 * RAD, seg(u, 0, 0.7)), tb0 = heading(this.sd * 12 * RAD, side);
    const gy = Math.atan2(-(gz - ez), gx - side * D.eyeX), rel = Math.atan2(Math.sin(gy - tb0), Math.cos(gy - tb0)), gw = seg(u, 0.35, 0.9);
    k.body += (clamp(rel * (hot ? 0.5 : 0.28), hot ? -0.75 : -0.4, hot ? 0.75 : 0.4) * gw - k.body) * a(hot ? 9 : 6); const yaw = heading(al, side) + k.body;
    const puzzled = this.puzzled;
    const inspect = puzzled?.inspect || 0, sniff = puzzled?.sniff || 0;
    // 够杯子靠探身，蹬住后脚，胸口越过桌沿，肩胛顺着前爪落下。
    const press = puzzled?.press || 0, shift = puzzled?.shift || 0, pull = c.cupPush?.reach || 0;
    // 顺着杯肩探身。后脚留在长凳，掌心循桌面往前挪，头先偏着看再低下来闻。
    const brace = lerp(u, 1, seg(inspect, 0, .38)); // 打断后先把胸口退到桌沿，再跟着巡逻姿势往下落。
    const hu = this.hunt, crane = hot ? 0 : hu?.crane || 0, whiff = hu?.sniff || 0;
    this.crane = lerp(this.crane || 0, crane, a(hot ? 7 : 16)); this.whiff = lerp(this.whiff || 0, whiff, a(22));
    const forward = inspect * clamp(D.eyeX - gx - 1.41, 0, 3.1) + .12 * sniff + LEAN.x * this.crane + .16 * this.whiff;
    const across = inspect * ((gz - ez) * .93 - .025);
    // 拍的时候整个身子往前扑一点
    const reach = grab ? 0.62 * seg(bite, -0.56, -0.05) * (1 - seg(bite, 0.10, 0.60)) : s === null ? 0 : st === 'aim' ? seg(phase, 0.15, 0.96) * 0.80 : s < 0 ? 0.80 + 0.20 * seg(s, -FALL, 0) : 1 - seg(s, hold + 0.05, hold + 0.5), hx = hit.x - side * D.eyeX, hz = hit.z - ez, hl = Math.hypot(hx, hz) || 1, // 顺桌沿斜拍时留出身下的通路，手臂往前伸，胸口不跟着压到路上。
      along = seg(side * hit.x, 3.6, 5.0) * seg(Math.abs(hz), 2.1, 3.8),
      lun = clamp(hl - D.armL * D.S * 1.05 - 1.18 * along, 0, 6.0) * reach, lx = hx / hl * lun - forward + shift, lz = hz / hl * lun + across + .16 * shift, ll = lun / 3.7;
    const cs = Math.cos(yaw), sn = Math.sin(yaw), put = (e, px, pz, o) => o.set(px - D.S * (e.x * cs + e.z * sn), BENCH, pz - D.S * (-e.x * sn + e.z * cs)), A = put(this.eyeDn, side * D.lane, ez, V()), B = put(this.eyeUp, side * D.eyeX + lx, ez + lz, V()); this.g.position.lerpVectors(A, B, seg(u, 0.05, 0.85)); this.g.position.y += Math.min(ll, 1) * 2.1 + 0.35 * Math.max(0, ll - 1); this.g.rotation.set(0, yaw, 0); this.g.updateMatrix(); m1.copy(this.g.matrix).invert(); const G = this.g.matrix, inv = m1.clone();
    // 用离镜头远的那只爪拍，别挡住脸。返程镜头在 -z 那头，抓点心仍用送嘴的那一只。
    if ((s !== null || grab) && this.arm === undefined) this.arm = (c.cause==='chase' ? -side : side) > 0 ? 1 : 0;
    if (s === null && !grab) this.arm = undefined;
    // 两只前爪：从长凳抬起来，绕到桌沿上面，再按下去
    this.fall = (this.fall || 0) + ((st === 'down' ? 1 : 0) - (this.fall || 0)) * a(16); const fl = this.fall; /* 下去时爪子先松开，不然上臂会被桌边压平 */
    const pawAt = i => { const kk = seg(brace, lerp(i ? 0.22 : 0.36, i ? 0.46 : 0.54, fl), lerp(i ? 0.72 : 0.86, i ? 0.92 : 0.98, fl)); if (kk <= 0) return null; const rt = i ? 1 : -1, zz = ez + rt * -side * D.pawZ, h = D.home[i ? 'FR' : 'FL'], from = V(h[0], this.rig.rp[this.rig.i('paw' + (i ? 'R' : 'L'))].y, h[1]).applyMatrix4(G), to = V(side * (EDGE - D.pawX + this.rim) + lx * 0.75, D.pawY, zz + lz * 0.6), mid = V(side * (EDGE + 0.6), 2.0, zz);
      if (inspect) {
        to.z += (i ? -.28 : .43) * inspect + across * .4;
        to.x -= (i ? .06 : .33) * inspect;
        to.y += .10 * Math.sin(Math.PI * inspect);
      }
      return { p: from.multiplyScalar((1 - kk) ** 2).addScaledVector(mid, 2 * kk * (1 - kk)).addScaledVector(to, kk * kk), k: kk, pit: -0.9 * Math.sin(kk * Math.PI), yaw: clamp(-k.body, -0.5, 0.5) + rt * -0.12, roll: 0 }; };
    const paws = u > 0.02 ? [pawAt(0), pawAt(1)] : null; let shake = 0;
    // 追到鼠身旁时只用趾尖勾桌沿。否则另一只搭桌爪会把整条锅边小路挡住。
    if (paws && this.brace) for (const p of paws) {
      if (p) p.p.x = lerp(p.p.x, side * (EDGE + .44), this.brace * p.k * p.k);
    }
    if (paws && c.cupPush) pushPaw(c,paws,yaw,ez,D);
    const rest = this.rest;
    if (rest?.paw > .002 && paws?.[side > 0 ? 1 : 0]) {
      const M = m0.copy(this.g.matrix).multiply(this.hm).multiply(this.MO.F);
      groom(paws[side > 0 ? 1 : 0], yaw, side, V(0, -.01, .02).applyMatrix4(M), V(0, 0, 1).transformDirection(M), D, rest);
    }
    if (grab && paws?.[this.arm]) scoop(c, paws[this.arm], yaw, ez, D, bite, act);
    if (s !== null && paws && paws[this.arm]) {
      // o：爪子底的中心（世界）。home 按在桌沿上的老地方，over 举高，down 拍在老鼠身上，side2 抬起来甩
      const P = paws[this.arm], ha = P.yaw + yaw, hd = D.pawC * D.S, home = P.p.clone().add(v0.set(Math.cos(ha) * hd, -D.pawY, -Math.sin(ha) * hd)), aimY = Math.atan2(-(hit.z - ez), hit.x - side * (EDGE + 1)), top = (hit.y || 0) + 0.01, over = V(lerp(side * EDGE, hit.x, 0.86), top + 2.3, lerp(ez, hit.z, 0.86)), down = V(hit.x, top, hit.z), side2 = V(side * (EDGE - 2.9), 2.2, ez + (this.arm ? 1 : -1) * -side * 1.5);
      // 贴桌边扑空时把爪子往桌沿收，别横扫回鼠和镜头之间。
      if (brushed.has(c)) side2.x = side * Math.max(EDGE - 2.9, side * hit.x + .65);
      // 横扫后往桌外上方收爪，给沿着这条路起跳的鼠留出落脚处。
      if (this.swiping) side2.x = side * (EDGE + .24);
      // 爪子朝镜头偏一点：从老鼠那边看，看得见脚趾和肉垫
      let tw = 0; if (cam) { const cy = Math.atan2(-(cam.position.z - hit.z), cam.position.x - hit.x); tw = clamp(Math.atan2(Math.sin(cy - aimY), Math.cos(cy - aimY)) * 0.45, -0.75, 0.75); const ax = hit.x - cam.position.x, az = hit.z - cam.position.z, al = Math.hypot(ax, az) || 1, k = clamp(1.6 - al * 0.09, 0, 1.1); over.x += ax / al * k; over.z += az / al * k; /* 举着的时候停在老鼠后上方，玩家抬眼就看见肉垫 */
        if (cam.isPerspectiveCamera) { const upv = V(0, 1, 0).applyQuaternion(cam.quaternion), fw = V(0, 0, -1).applyQuaternion(cam.quaternion), R0 = D.paw * D.S * 0.80, c0 = over.clone().sub(cam.position).addScaledVector(Y, D.paw * D.S * 0.42), dp = c0.dot(fw), ty0 = Math.tan(cam.fov * RAD / 2); if (dp > 1) { const ov = c0.dot(upv) + R0 - ty0 * dp * 0.97; if (ov > 0) over.y = Math.max(top + 1.25, over.y - ov / Math.max(0.5, upv.y)); } /* 整只爪子要在画面里：顶出画面多少就放低多少 */ } }
      const H = { o: null, b: 0, yaw: 0, pit: 0, roll: 0, claw: 0, sq: 0, sp: 0 }, B0 = D.paw0, B1 = D.paw * (this.swiping ? 1 : (c.paw || PAW) / PAW) /* 火气大，爪子张得大 */; let ww = aimY + tw;
      if (this.swiping) {
        // 手腕提前向内翻，落地后指尖顺着横扫方向擦过桌布。
        const turn = Math.atan2(Math.sin(this.sweepYaw-aimY), Math.cos(this.sweepYaw-aimY));
        const angle = aimY + .88 * turn - ha;
        ww = ha + Math.atan2(Math.sin(angle),Math.cos(angle));
        tw = ww - aimY;
      }
      if (st === 'aim') { const h = phase, e = ease(h * 1.2), wob = Math.sin(this.t * 34) * 0.05 * seg(h, 0.6, 0.8); H.o = home.clone().lerp(over, e); H.o.y += Math.sin(e * Math.PI) * 1.2 + 0.35 * seg(h, 0.7, 1); H.b = lerp(B0, B1, seg(h, 0.02, 0.6)) + B1 * 0.04 * seg(h, 0.74, 1); H.pit = lerp(P.pit, 0.95, seg(h, 0, 0.5)) + wob; ww = lerp(ha, aimY + tw, seg(h, 0.05, 0.6)); H.claw = seg(h, 0.55, 0.9); H.sp = 0.22 * seg(h, 0.4, 0.8); }
      else if (s < 0) { const f = 1 + s / FALL, e = f * f; H.o = over.clone().lerp(down, e); H.o.y += 0.35 * (1 - e); H.b = B1 * 1.04; H.pit = lerp(0.95, 0, f * f * f); H.claw = 1; H.sp = 0.22; }
      else if (s < hold) { H.o = down.clone(); H.b = B1 * 1.04; H.sq = Math.exp(-s * 13) * 0.36 * Math.cos(s * 38) + 0.05; H.sp = 0.16 + 0.22 * Math.exp(-s * 9); H.claw = 1; }
      else { const h = s - hold, e = ease(h / 0.3), dn = st === 'down' ? seg(c.t, 0, 0.28) : 0, bk = Math.max(seg(h, 0.72, 0.94), dn); shake = seg(h, 0.2, 0.3) * (1 - seg(h, 0.68, 0.8)) * (1 - dn); const w = Math.sin(h * 52) * shake; H.o = down.clone().lerp(side2, e); H.o.y += Math.sin(e * Math.PI) * 1.3; H.o.lerp(home, bk); H.o.x += w * 0.20; H.o.z += w * 0.16; H.o.y += Math.abs(w) * 0.18; H.b = lerp(B1, B0, bk); ww = lerp(aimY + tw, ha, bk); H.pit = lerp(0, 0.75, e) * (1 - bk) + w * 0.5; H.roll = w * 0.8; H.claw = 1 - seg(h, 0.1, 0.3); H.sp = 0.16 * (1 - e) + 0.25 * Math.abs(w); }
      if (this.swiping) {
        // 横扫不举成大掌。贴地时掌背高约 .58，与跳过爪子的判定相同。
        const flat = seg(s,-FALL,0) * (1-seg(s,hold,hold+.14));
        const low = st === 'aim' ? seg(phase,0,.46) : 1-seg(s,hold+.08,hold+.7);
        H.b = lerp(H.b,1.16/D.S,low);
        H.sq = lerp(H.sq,.31,flat);
        H.sp = lerp(H.sp,.13,flat);
        H.fat = lerp(1,.90,flat);
      }
      H.yaw = Math.atan2(Math.sin(ww - yaw), Math.cos(ww - yaw)); if (!(s >= hold && (s > hold + 0.96 || st === 'down' && c.t > 0.28))) { P.hero = H; P.p.copy(H.o); }
    }
    this.pawW = paws && paws[this.arm] ? paws[this.arm].p.clone() : null; if (paws) for (const P of paws) if (P) { P.p.applyMatrix4(inv); if (P.hero) P.hero.o.applyMatrix4(inv); } this.arm3.o.visible = false; const plant = ll > 0.01 || inspect > 0 || press > 0 || this.crane > .02 ? ['L', 'R'].map((n, i) => { const h = D.home['H' + n], a = this.rig.rp[this.rig.i('hock' + n)]; return { p: V(a.x, a.y, a.z).multiplyScalar(D.S).applyAxisAngle(Y, yaw).add(V(this.g.position.x - lx, BENCH, this.g.position.z - lz)).applyMatrix4(inv), k: 1, pit: -0.5 * Math.min(ll, 1.3), h, i }; }) : null; // 扑出去时后脚还蹬着凳子
    // 头：眼睛先到，头跟上
    const dx = gx - side * D.eyeX - lx, dz = gz - ez - lz, py = Math.atan2(-1.8, Math.hypot(dx, dz)); let ty = clamp(Math.atan2(Math.sin(gy - yaw), Math.cos(gy - yaw)), -1.15, 1.15) * gw, tp = clamp(py * 0.6, -0.45, 0.2) * gw, tr = 0;
    // 贴边闻到先抽两下鼻子；响声引来就歪头听。两种都等近耳转过来再转脸。
    const nose = c.cause === 'nose' || c.cause === 'camp';
    const listen = c.cause && !nose && c.cause !== 'patrol' && c.cause !== 'bare';
    const T = c.t ?? this.stT;
    if (st === 'stop') {
      const attend = seg(T, 0.14, 0.32);
      ty = -side * this.sd * (nose ? 0.55 : 0.34) * attend;
      tr = side * (listen ? 0.40 : 0.08) * attend;
      tp = (nose ? 0.17 : 0.09) * attend;
      if (nose) {
        const sniff = seg(T, 0.16, 0.25) * (1 - seg(T, 0.59, 0.73)) * (0.5 + 0.5 * Math.cos((T - 0.29) * 25));
        tp += 0.24 * sniff;
        this.whisk.U.uTw.value = 1.55 * sniff;
        this.MO.U.uMo.value.y = -0.18 * sniff;
      }
    }
    if (st === 'aim') tp += 0.16 * Math.exp(-c.t * 7); if (shake > 0) { ty += (this.arm ? -0.25 : 0.25) * shake; tr = 0.18 * shake; }
    if (puzzled) {
      tr = puzzled.roll;
      tp = Math.atan2(puzzled.y - 2.1, Math.hypot(dx, dz)) * 0.72 * gw
        + 0.08 * puzzled.cock - 0.20 * puzzled.lean + 0.06 * puzzled.flick;
      if (press) {
        tp += .085 * pull;
        const face = Math.atan2(-dz, dx) - yaw;
        ty = lerp(ty, clamp(Math.atan2(Math.sin(face), Math.cos(face)), -1.15, 1.15), clamp(press));
      }
      if (inspect) {
        const level = Math.PI - yaw;
        ty = lerp(ty, Math.atan2(Math.sin(level), Math.cos(level)) + .13, inspect);
      }
      tr = lerp(tr, .09, inspect);
      tp = lerp(tp, -.18, inspect) - .1 * sniff;
      this.whisk.U.uTw.value = 1.7 * sniff;
      this.MO.U.uMo.value.y = -.30 * sniff;
    } else if (this.doubt) { tr += side * 0.43 * this.doubt; tp += 0.14 * this.doubt; }
    const lamp = hot || this.food || c.cupPush ? null : c.lamp;
    if (lamp && lamp.k !== 'on') {
      const y = lamp.k === 'turn' ? .6 : lamp.at?.y ?? .3;
      tp = Math.atan2(y - 2.1, Math.hypot(dx, dz)) * .72 * gw;
      if (lamp.k === 'ear') tr = side * .12 * seg(lamp.t, .05, .25);
      if (rest) {
        ty = lerp(ty, side * (rest.yawn ? .12 : .30) - k.body, rest.w); // 朝着桌面，两颊都露出来
        tp = lerp(tp, rest.paw ? .02 - .16 * rest.nod : .10 + .44 * rest.yawn, rest.w);
        tr = lerp(tr, side * (rest.paw ? .20 : -.10 * rest.yawn), rest.w);
      }
    }
    if (hu && !hot && !this.food) {
      // 找：头跟着光斑低下去，歪着脑袋；凑到跟前，鼻尖对着那一处一抽一抽
      const h = 1.8 + craneY(this.crane), down = Math.atan2(-h, Math.hypot(dx, dz));
      tp = lerp(tp, clamp(down * .82, -1.02, .1) * gw, Math.max(seg(this.crane, .1, .8), hu.near)) - .13 * this.whiff;
      tr += hu.seek * gw * side * (.20 * Math.sin(this.t * 1.35 + side) + .16 * hu.near);
      this.whisk.U.uTw.value = Math.max(this.whisk.U.uTw.value, 1.7 * this.whiff, .8 * hu.near);
      this.MO.U.uMo.value.y = -.30 * this.whiff;
    }
    if (this.food) {
      const rise = seg(bite, 0.16, 0.64);
      ty = lerp(ty, side * 0.32 - k.body, rise);
      tp = lerp(clamp(Math.atan2(this.food.y - 1.9, Math.hypot(dx, dz)) * 0.68, -0.53, 0.28) * gw, 0.07, rise);
      tp += 0.085 * act.brace - 0.075 * pulse(bite, -0.11, 0.01, 0.05, 0.17)
          + 0.13 * pulse(bite, 0.61, 0.78, 0.82, 1.00) + 0.16 * act.gulp;
      tr = side * (0.16 * Math.exp(-((c.t - 0.25) ** 2) / 0.048) - 0.10 * rise
          - 0.12 * act.effort + 0.26 * act.sour + 0.09 * act.slip);
    }
    // 返程刚撞了头：脑袋画着圈晃，眼睛转成螺旋（星星在下面一起画）
    const woozy = this.woozy = game_woozy(c); if (woozy > 0) { const q = this.t * 5.2 + side; tr = woozy * (.34 * Math.sin(q) + side * .10); tp = lerp(tp, .10 + .20 * Math.cos(q), woozy); ty += .16 * woozy * Math.sin(q * .5); }
    // 返程真拍中才抬下巴歪头看掌下。留一只眼给落点，镜头在左边和右边都能见到表情。
    if (this.returnHit && cam && over?.cat === c.id) {
      const lift = seg(over.t, .02, .21);
      const turn = Math.atan2(hit.z - cam.position.z, cam.position.x - hit.x) - yaw;
      ty = lerp(ty, clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -1.02, 1.02), lift * .48);
      tp = lerp(tp, .10, lift);
      tr += side * .13 * lift;
    }
    k.yaw += (ty - k.yaw) * a(this.food ? 21 : hot ? 16 : 8); k.pit += (tp - k.pit) * a(this.food ? 18 : st === 'stop' && nose ? 24 : hot ? 16 : 9); k.roll += (tr - k.roll) * a(9);
    this.face(c, dt, s, hold, nose, listen);
    const wig = st === 'aim' ? Math.sin(c.t * 46) * 0.035 * seg(phase, 0.2, 0.42) * (1 - seg(phase, 0.82, 1)) : 0;
    this.peek = lerp(this.peek || 0, (puzzled?.lean || 0) * (1 - inspect), a(13));
    // 长臂落在蒸笼之间，脑袋从高笼沿上方探过去。前爪的世界落点仍由反向运动学锁住。
    let lift = 0;
    if (this.runningBack && hot && reach > 0) {
      const h = v0.copy(this.rig.p[this.rig.i('head')]).applyMatrix4(this.g.matrix);
      for (const rim of highRims) {
        const d = Math.hypot(h.x-rim.x, h.z-rim.z);
        lift = Math.max(lift,(1-seg(d, rim.r+.5, rim.r+1.65)) * Math.min(2.12,rim.y+rim.h-.48));
      }
    }
    this.aboveRim = this.runningBack ? lerp(this.aboveRim||0, lift, a(21)) : 0;
    this.pose({ walk: this.walk, ph: this.dist, long: Math.min(1 + (run - 1) * 0.45, 1.5), u: brace, dy: (this.aboveRim + .60 * inspect - .085 * sniff + 1.18 * press + .19 * pull + craneY(this.crane) - .12 * this.whiff) / D.S, lurch: .22 * press, lean: -0.30 * Math.min(ll, 1) - 0.62 * Math.max(0, ll - 1) - 0.10 * this.peek - .26 * inspect - .36 * press - .16 * Math.min(1, this.crane), yaw: k.yaw, pit: k.pit, roll: k.roll, paws, feet: plant, wig, tail: st === 'stop' ? 0.25 : hot ? 0.3 : 1, neck: st === 'aim' ? 0.12 * Math.exp(-c.t * 7) : .58 * pull }); this.rig.flush(G);
    if (act) this.eatFace(bite, side);
    else if (rest) {
      this.MO.U.uMo.value.x = .96 * rest.yawn + .20 * rest.lick; this.MO.U.uMo.value.y = -.12 * rest.yawn;
      const lick = Math.max(rest.lick, .34 * rest.yawn);
      if (lick > .003) { this.tongue.visible = true; curl(this.tongue.geometry, side, { lick, first: false, sweep: rest.sweep }); this.tongue.matrix.multiplyMatrices(this.hm, this.MO.F); }
      this.whisk.U.uTw.value = .5 * rest.lick + .3 * rest.yawn;
    }
    // 眼珠
    const gt = this.food ? V(gx, this.food.y + 0.14, gz).lerp(V(side * 3, 1.6, ez + 1), seg(bite, 0.18, 0.54)) : u > 0.3 ? V(gx, puzzled?.y ?? (lamp ? lamp.k === 'turn' ? .6 : lamp.at?.y : 0) ?? 0.3, gz) : st === 'stop' && T > 0.10 ? V(c.alert?.x ?? side * 2, 0.5, c.alert?.z ?? ez + this.sd * 2) : V(side * D.lane, BENCH + 3.4, ez + this.sd * 9); if (shake > 0.2 && this.pawW) gt.copy(this.pawW); this.look.copy(gt).applyMatrix4(inv).sub(this.eyeMid(V())).normalize(); this.sm.lerp(this.look, a(hot ? 40 : 16)).normalize(); this.setEyes();
  }
  // 眼睛多亮：平时幽幽的，看见老鼠更亮；离得越远光晕越大，远处先看见四个亮点
  lights(dt, cam, c) {
    this.F.uWarm.value = seg(((c.bonk || 0) - HIT) * WIN.bonk, 0.08, LAND);
    const st = c.st, hot = st === 'aim' || st === 'slap', want = c.bonk > 0 ? 0.35 : hot ? 1.35 : st === 'look' ? 0.60 + 0.55 * clamp(c.sus || 0) : st === 'stop' ? 0.7 : st === 'catch' ? 0.8 : 0.55; this.glow += (want - this.glow) * (dt ? 1 - Math.exp(-dt * (hot ? 18 : 5)) : 1); this.U.uGlow.value = this.glow; if (!cam) return;
    this.eyes.forEach((e, i) => { const h = this.halo[i], m = m0.multiplyMatrices(this.g.matrix, e.o.matrix), p = v0.setFromMatrixPosition(m), n = v1.setFromMatrixColumn(m, 2).normalize(), d = v2.copy(cam.position).sub(p), l = d.length(), f = clamp((n.dot(d) / l - 0.05) / 0.5), open = clamp(this.x.open * 1.4 - 0.1); h.position.setFromMatrixPosition(e.o.matrix).addScaledVector(v3.copy(d).divideScalar(l).applyQuaternion(q0.copy(this.g.quaternion).invert()), this.D.eyeR * 1.3); const far = clamp((l - 6) / 26), sz = this.D.eyeR * lerp(3.4, 5.6, far) * (0.8 + 0.2 * this.glow); h.scale.setScalar(sz); h.material.opacity = f * open * (1 - this.x.swirl) * Math.min(1, this.glow * lerp(0.10, 1.45, far * far)); h.visible = h.material.opacity > 0.01; }); }
  setEyes() { const x = this.x, p = clamp(x.pu, 0, 1.2); this.U.uPu.value.set(lerp(0.085, 0.64, p), 0.66, x.swirl); for (const e of this.eyes) e.set(this.hm, this.sm, x); }
  // 表情：眼皮、瞳孔、耳朵、尾巴炸毛
  face(c, dt, s, hold, nose, listen) {
    const x = this.x, D = this.D, st = c.st, T = (c.t ?? this.stT) + dt, a = r => dt ? 1 - Math.exp(-dt * r) : 1; let open = D.lazy, low = 0.92, tilt = 0, pu = 0.18, big = 1, flat = 0, perk = 0, puff = 0, eR = 0, eL = 0; const inn = -c.side * c.dir; // 桌子在它左边（+1）还是右边（-1）
    if (st === 'walk') { eR = 0.10 * Math.sin(this.t * 1.3); eL = 0.10 * Math.sin(this.t * 1.7 + 1); }
    else if (st === 'stop') {
      const lead = seg(T, 0, 0.09), follow = seg(T, 0.10, 0.22);
      const near = inn * (listen ? 1.45 : 1.18) * lead, far = inn * (listen ? -0.32 : nose ? 1.04 : 0.62) * follow;
      eR = inn < 0 ? near : far;
      eL = inn < 0 ? far : near;
      perk = lead;
      open = lerp(D.lazy, nose ? 0.55 : 1, follow);
      pu = lerp(0.18, 0.45, follow);
    }
    else if (st === 'look') { open = D.squint; low = 0.80; tilt = 0.16; pu = 0.10 + 0.5 * clamp(c.sus || 0); eR = -0.25; eL = 0.25; }
    else if (st === 'down') { open = 0.5; pu = 0.12; eR = 0.35; eL = -0.35; }
    if (st === 'look' && c.lamp && c.lamp.k !== 'on') {
      // 没轮到它看：眼皮松着，耳朵闲闲地转。轮到了，近耳先立起来，远耳跟上，再睁圆眼。
      const { k, t } = c.lamp, r = this.rest;
      open = .72; low = .92; tilt = .04; pu = .24; eR = .34 * Math.sin(this.t * 1.1); eL = .34 * Math.sin(this.t * .9 + 1.7);
      if (k !== 'idle') {
        const lead = k === 'turn' ? 1 : seg(t, 0, .09), follow = k === 'turn' ? 1 : seg(t, .10, .24);
        const near = inn * 1.45 * lead, far = inn * .62 * follow;
        eR = inn < 0 ? near : far; eL = inn < 0 ? far : near; perk = lead; big = 1 + .06 * follow;
        open = lerp(.72, 1.04, follow); low = 1; pu = lerp(.24, .52, follow); tilt = 0;
      }
      if (r) {
        const shut = r.yawn ? seg(r.yawn, .1, .7) : .62 * r.w;
        open = lerp(open, .05, shut); low = lerp(low, .30, shut); tilt = .14 * r.w; flat = .42 * r.yawn; eR += .5 * r.yawn; eL -= .5 * r.yawn;
      }
    }
    if (st === 'aim') { open = 1.16; low = 1.12; pu = 1; big = 1.24; flat = 1; puff = 1; tilt = -0.06; }
    if (s !== null && s > -FALL) { open = 1.0; low = 0.9; tilt = 0.2; pu = 0.9; big = 1.12; flat = 0.8; puff = 0.6; if (s > hold + 0.05) { const m = seg(s, hold + 0.05, hold + 0.3); open = lerp(1, 0.55, m); pu = lerp(0.9, 0.25, m); big = 1; flat = lerp(0.8, 0.35, m); puff = 0.3; tilt = lerp(0.2, -0.22, m); } }
    if (this.puzzled) {
      const { cock, lean, snap, flick } = this.puzzled;
      open = 0.84 + 0.21 * cock - 0.60 * lean + 0.11 * snap;
      low = 0.92 - 0.21 * lean + 0.15 * snap;
      pu = 0.28 + 0.27 * cock - 0.39 * lean + 0.38 * snap;
      big = 1 + 0.09 * cock - 0.07 * lean + 0.10 * snap;
      tilt = 0.22 * lean - 0.11 * snap; perk = cock - lean;
      if (this.puzzled.inspect) {
        const { inspect, sniff } = this.puzzled;
        open = lerp(open, 1.08, inspect) - .36 * sniff;
        low = lerp(low, 1.02, inspect);
        pu = lerp(pu, .68, inspect) - .19 * sniff;
        big = lerp(big, 1.08, inspect);
        tilt = lerp(tilt, 0, inspect);
        eL -= .54 * sniff;
      }
      eR += c.side * (0.57 * cock - 0.92 * snap + 0.64 * flick);
      eL += c.side * (0.23 * cock - 0.68 * snap - 0.48 * flick);
    } else if (this.doubt) {
      const d = this.doubt;
      open = lerp(open, 1.07, d); pu = lerp(pu, 0.7, d); big += 0.14 * d;
      eR += 0.8 * d; eL += 0.64 * d; perk = d;
    }
    if (this.hunt && st === 'look' && !this.food) {
      const { seek, near, mad } = this.hunt, w = this.whiff || 0;
      this.seek = lerp(this.seek ?? 0, seek, a(9)); this.mad = lerp(this.mad ?? 0, mad, a(12));
      // 找：耳朵竖着，一只一只转；眼睛睁圆，抽鼻子就眯一下。追：耳朵压平，瞳孔放大
      const q = this.seek, z = this.mad;
      open = lerp(lerp(open, 1.0, q), 1.08, z) - .34 * w; low = lerp(lerp(low, 1, q), 1.02, z); tilt = lerp(lerp(tilt, -.05, q), .3, z);
      pu = lerp(lerp(pu, .44 + .2 * near, q), .82, z); big = 1 + .06 * q + .1 * z; perk = q; flat = .62 * z; puff = .5 * z;
      eR = lerp(eR, .5 * Math.sin(this.t * 2.3), q); eL = lerp(eL, .5 * Math.sin(this.t * 1.7 + 1.4), q);
    }
    if (this.food) {
      const { brace, slip, sour, gulp, full, effort, left } = this.act;
      const relax = seg(this.foodT, 0.43, 0.73);
      const shut = relax * seg(left, 0.0, 0.11);
      // 先眯眼估着落点，麻球一滑就瞪圆。咬不动时耳朵往后撇，咽完才松开。
      open = lerp(1.04, 0.64, relax) - 0.45 * brace + 0.14 * slip - 0.63 * shut + 0.36 * effort;
      low = 1 - 0.83 * shut + 0.44 * effort;
      pu = lerp(0.92, 0.34, relax) - 0.24 * brace + 0.22 * slip;
      big = 1.11 - 0.11 * relax + 0.11 * slip;
      perk = 1 - relax + 0.28 * gulp;
      flat = 0.28 * brace + 0.45 * effort + 0.73 * sour;
      tilt = 0.19 * effort - 0.15 * full;
      eR = -0.40 + 0.31 * relax + 0.61 * slip + 0.33 * sour;
      eL = 0.40 - 0.31 * relax - 0.28 * slip + 0.54 * sour;
    }
    // 眨眼
    this.bl = (this.bl ?? 2) - dt; if (this.bl < 0) this.bl = 1.9 + 1.7 * (Math.sin(this.t * 91.7) * 0.5 + 0.5); const b = this.puzzled ? this.puzzled.blink : st === 'aim' || st === 'slap' || this.food || this.doubt > 0.1 ? 0 : clamp(1 - Math.abs(this.bl - 0.09) / 0.09);
    x.open += (open * (1 - b) - x.open) * a(st === 'aim' ? 45 : b > 0 ? 60 : 16); x.low += (low * (1 - 0.35 * b) - x.low) * a(20); x.tilt += (tilt - x.tilt) * a(12); spring(x, 'pu', pu, dt, st === 'aim' ? 520 : 200, 22); spring(x, 'big', big, dt, 700, 20); x.flat += (flat - x.flat) * a(st === 'aim' ? 26 : 9); x.perk += (perk - x.perk) * a(18); spring(x, 'puff', puff, dt, 300, 15); x.earR += (eR - x.earR) * a(20); x.earL += (eL - x.earL) * a(20); x.swirl = game_woozy(c); if (x.swirl) { x.big = 1.12; x.flat = Math.max(x.flat, .4 * x.swirl); }
  }
  // 老鼠掉下桌子：趴低前身、仰着头张大嘴等 → 0.42 秒掉进来，啪地合上，腮帮子鼓一下 → 眯眼咽下去，眨眨眼，看向镜头
  catchIt(c, cam, over) {
    // 掉出桌边当步先进入 catch，猫的 t 已走了一步。跟老鼠共用 over.t，收口和露尾巴同一拍。
    const caught = over?.kind === 'fall' && over.cat === c.id;
    const t = caught ? over.t : c.t;
    if (t < GCUT) return; // 镜头还没切过来，先别动
    const D = this.D, S = D.S, x = this.x, side = c.side, dir = c.dir || 1, H = c.hit, U = this.MO.U;
    const T = t - GULP, ate = caught ? over.eaten : T >= 0, op = ate ? 1 - clamp(T / 0.09) : ease(t / 0.22); this.arm3.o.visible = false; this.walk = 0; this.sl = 9;
    const chew = ate ? seg(T, 0.12, 0.2) * (1 - seg(T, 0.5, 0.62)) : 0, puff = ate ? seg(T, 0.02, 0.10) * (1 - seg(T, 0.52, 0.66)) * (1 + 0.16 * Math.sin(T * 30)) : -0.25 * op, gulp = seg(T, 0.52, 0.60) * (1 - seg(T, 0.62, 0.76)), end = seg(T, 0.62, 0.9);
    U.uMo.value.x = op; U.uMo.value.y = puff;
    // 身子顺着长凳，略朝桌子斜；脸偏向镜头
    const al = 0.17, yaw = Math.atan2(-dir * Math.cos(al), -side * Math.sin(al)); const at0 = V(H.x + side * 3.0, H.y - 0.55, H.z + dir * 4.5), cw = cam && cam.position.distanceTo(at0) < 2 ? cam.position.clone() : at0; /* 刚切镜头那一帧拿到的还是旧镜头，就先朝着新机位该在的地方 */ let rel = Math.atan2(-(cw.z - H.z), cw.x - H.x) - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); const cp = Math.atan2(cw.y - H.y - 0.6, Math.hypot(cw.x - H.x, cw.z - H.z)); rel = clamp(rel, -1.1, 1.1);
    const hy = rel * lerp(0.62, 0.92, end), snap = ate ? Math.exp(-T * 11) * Math.sin(T * 24) : 0, pit = lerp(lerp(0.40 + 0.03 * Math.sin(t * 30), 0.10, seg(T, 0, 0.12)), cp * 0.8, end) - 0.30 * snap + 0.13 * gulp + 0.04 * chew * Math.sin(T * 30), roll = Math.sign(rel || 1) * 0.17 * end;
    Object.assign(this.k, { yaw: hy, pit, roll, body: 0 }); this.g.rotation.set(0, yaw, 0); this.g.scale.setScalar(S); this.g.position.set(0, BENCH, 0); this.g.updateMatrix(); const want = H.y - 0.07 * snap - BENCH, mo = V(); this.cl ??= -0.2;
    const wig = ate ? 0 : Math.sin(t * 40) * 0.05; for (let n = 0; n < 4; n++) { this.pose({ walk: 0, ph: 0, u: 0, yaw: hy, pit, roll, paws: null, feet: null, lean: this.cl, dy: -0.03, wig, tail: 1.3, lurch: 0 }); mo.set(0, -0.5 * op * U.uMo.value.w - 0.012 * (1 - op), 0).applyMatrix4(this.MO.F).applyMatrix4(this.hm); const e = want / S - mo.y; if (Math.abs(e) < 0.0015) break; this.cl = clamp(this.cl + e / 0.62, -0.85, 0.35); } // 前身趴多低，算到嘴正好在老鼠掉下来的地方
    mo.applyMatrix4(this.g.matrix); this.g.position.x += H.x - mo.x; this.g.position.z += H.z - mo.z; this.g.updateMatrix(); this.rig.flush(this.g.matrix); const inv = this.g.matrix.clone().invert();
    // 表情
    const shut = ate ? seg(T, 0, 0.05) * (1 - seg(T, 0.36, 0.46)) : 0, bk = f => clamp(1 - Math.abs(T - f) / 0.07), b = Math.max(bk(0.74), bk(0.94)); x.open = ate ? lerp(lerp(1.05, lerp(1.0, 0.74, end), seg(T, 0.36, 0.5)), 0, Math.max(shut, b)) : 1.15; x.low = ate ? lerp(0.95, 0.0, shut) : 1.08; x.tilt = ate ? -0.22 * shut - 0.10 * end : 0; x.pu = ate ? lerp(0.85, 0.62, end) : 1; x.big = ate ? lerp(1.2, 1.06, seg(T, 0, 0.3)) : 1.2; x.flat = ate ? 0.25 * shut : 0; x.perk = ate ? 0 : 1; x.puff = ate ? 0 : 0.35; x.earR = x.earL = 0; x.earR = 0.5 * chew * Math.sin(T * 30); x.earL = -x.earR; x.swirl = 0;
    const at = ate ? cw.clone() : V(H.x, H.y + 1.6 + 5 * Math.max(0, 1 - t / GULP), H.z); this.look.copy(at).applyMatrix4(inv).sub(this.eyeMid(V())).normalize(); this.sm.copy(this.look); this.setEyes();
  }
  // 结尾：从长凳跃上桌 → 额头撞额头 → 弹回去一屁股坐下，转圈眼 → 轮流歪头
  bonk(c, cam) {
    this.arm3.o.visible = false; this.walk = 0;
    const D = this.D, x = this.x, side = c.side, S = D.S, b = c.bonk;
    const q = (b - HIT) * WIN.bonk, air = seg(b, 0.04, 0.12), hitP = clamp((b - 0.07) / (HIT - 0.07));
    const back = clamp((q - 0.09) / (LAND - 0.09)), sit = ease(back), fly = air * (1 - sit);
    const squash = seg(q, 0, 0.034) * (1 - seg(q, 0.044, 0.09));
    const down = Math.max(0, q - LAND), bump = Math.sin(down * 28) * Math.exp(-down * 12);
    this.g.scale.set(S * (1 - 0.24 * squash + 0.13 * bump), S * (1 + 0.13 * squash - 0.17 * bump), S * (1 + 0.13 * squash + 0.10 * bump));
    const face = heading(0, side), h0 = heading(this.sd * Math.PI / 2, side);
    const yaw = face + Math.atan2(Math.sin(h0 - face), Math.cos(h0 - face)) * (1 - seg(b, 0, 0.09)) + side * sit * (side > 0 ? 1.03 : 0.89);
    this.g.rotation.set(0, yaw, 0);
    // 先后歪头，眼睛睁开后留住螺旋。后脚和臀部不跟着头摇。
    const daze = down - (side < 0 ? 0 : 0.31), tilt = seg(daze, 0, 0.48);
    const wob = Math.sin(daze * 7.6) * Math.exp(-Math.max(0, daze) * 1.1) * tilt;
    const ta = this.t * 2.3 + side, blink = seg(q, -0.055, 0) * (1 - seg(q, 0.18, 0.34));
    Object.assign(x, { open: 1.08 * (1 - blink), low: 1.05 - 0.86 * blink, tilt: 0.27 * blink,
      pu: 0.95, big: 1.17 - 0.17 * blink, swirl: seg(q, 0.18, 0.33), flat: 0.89 - 0.57 * sit,
      puff: 0.8 - 0.57 * sit, perk: 0, earR: 0.26 * wob, earL: -0.3 * wob });
    const F = i => {
      const a = this.rig.rp[this.rig.i('hock' + (i ? 'R' : 'L'))], f = D.sit.foot;
      const p = V(a.x - 0.09, a.y + 0.08, a.z).lerp(V(f[0], f[1], f[2] * (i ? 1 : -1) + D.sit.mid), sit);
      return { p, k: Math.max(air, sit), pit: lerp(-0.9, side > 0 ? 1.12 : 0.96, sit) };
    };
    const P = i => {
      const a = this.rig.rp[this.rig.i('paw' + (i ? 'R' : 'L'))], f = D.sit.paw;
      const p = a.clone().lerp(V(D.nose - D.tuck, a.y + (side > 0 ? 0.265 : 0.15), a.z * 1.05), air);
      p.lerp(V(f[0], f[1] + 0.007 * Math.sin(ta + i), f[2] * (i ? 1 : -1) + D.sit.mid), sit);
      return { p, k: Math.max(0.6 * air, sit), pit: lerp(0.5 * air, -0.5, sit), yaw: 0, roll: 0 };
    };
    const lean = lerp(0.75, -0.12, seg(hitP, 0.1, 0.95)) * fly + D.sit.lean * sit;
    const hp = lerp(-0.63 * seg(hitP, 0.42, 0.92), -0.22, sit) + 0.08 * wob;
    const hr = side * (0.36 * tilt + 0.17 * wob + 0.045 * Math.sin(ta) * sit);
    Object.assign(this.k, { yaw: 0, pit: 0, roll: 0, body: 0 });
    const pose = { walk: 0, ph: 0, u: 0, lean, dy: D.sit.dy * sit, arch: lerp(0.06 * fly, -0.1, sit),
      yaw: (side > 0 ? 0.08 : 0.04) * sit, pit: hp, roll: hr, paws: [P(0), P(1)], feet: [F(0), F(1)], tail: 1 - 0.8 * sit };
    spinPose(this,c,pose); this.pose(pose);
    // 额头的蒙皮点变到世界空间再做支点。两头同高、同深，挤扁时身后缩短，额头仍相接。
    const root = this.g.position, at = V(0, 4.53, c.z);
    if (!back) {
      const from = this.launch || V(side * D.lane, BENCH, c.z), e = hitP * (0.65 + 0.35 * hitP);
      root.set(lerp(from.x, side * D.hitX, e), lerp(from.y, D.hitY, Math.sin(hitP * Math.PI / 2)) +
        1.1 * Math.sin(hitP * Math.PI) - 0.5 * Math.sin(seg(b, 0, 0.07) * Math.PI), lerp(from.z, c.z, e));
      const pivot = V(...D.brow).applyMatrix4(this.hm).multiply(this.g.scale).applyQuaternion(this.g.quaternion);
      at.x = side * (1 - hitP) * 6.2;
      root.lerp(at.sub(pivot), seg(hitP, 0.65, 0.99));
    } else {
      // 两猫落向塔前空位，窄屏的黑猫多往中间收。落地以后收尽横向速度。
      const narrow = clamp((1.64 - (cam?.aspect || 16 / 9)) / 1.08);
      const seatX = side < 0 ? -4.16 + 0.34 * narrow : 3.28 - 1.68 * narrow;
      const seatZ = c.z - 0.18 - 0.18 * narrow, z = c.z + (side < 0 ? -0.3293 : 0.1966);
      root.set(lerp(side * D.hitX, seatX, sit), lerp(D.hitY, 0, back * back) + 1.13 * Math.sin(back * Math.PI), lerp(z, seatZ, sit));
    }
    spin(this,c,cam);
    this.g.updateMatrix(); this.rig.flush(this.g.matrix); this.sm.set(1, 0, 0); this.setEyes();
  }
}

// ---------- 猫的眼光、爪子影子、撞头的星星 ----------
// 目光：照在桌布、盘子、米饭上的亮光写在灯光代码里（shadows.js 的 GAZE），这里只把「眼睛在哪、看哪、多亮、什么颜色」交过去，再画一道很淡的光柱
const CALM = [1.25, 0.80, 0.30], KEEN = [1.35, 0.68, 0.20], LOCK = [1.38, 1.04, 0.44];
function setGaze(i, c, on, dt, doubt, cup) {
  const U = GAZE.U, k = i * 12, hot = c.st === 'aim' || c.st === 'slap', s = Math.max(clamp(c.sus || 0), doubt * 0.91), mem = GAZE['m' + i] ||= { s: 0, h: 0 }; mem.s += (Math.max(s, hot ? 1 : 0) - mem.s) * (1 - Math.exp(-dt * 10)); mem.h += ((hot ? 1 : 0) - mem.h) * (1 - Math.exp(-dt * 9)); if (!(on > 0.01)) { U[k + 3] = 0; if (!s) mem.s = mem.h = 0; return mem; }
  const lk = c.look || 0; U[k] = c.side * (7.6 - 0.9 * lk - LEAN.x * (c.lean || 0)); U[k + 1] = -0.5 + 2.6 * lk + craneY(c.lean || 0); U[k + 2] = c.z + c.dir * 1.2; U[k + 3] = on * (2.7 + 1.3 * mem.s + 0.7 * mem.h); // 位置和 cats.js 的 eyeOf 是同一个式子
  // 判定中心不动。锁住时迅速聚光，前 0.15 秒只闪一次。光柱也用金色，朱红细边由着色器贴在受光面上。
  const charge = hot ? (c.st === 'aim' ? aimPhase(c) : 1) : 0;
  const flash = c.st === 'aim' ? 1 - seg(Math.abs(c.t - .05), 0, .10) : 0;
  const lock = hot ? 1 : 0, watchingCup = cup && !hot, focus = watchingCup ? Math.max(doubt * .74, mem.h) : mem.h;
  U[k + 3] *= 1 + (watchingCup ? .58 : .24) * focus + .95 * flash;
  const target = c.bait || c.gaze;
  U[k + 4] = target.x; U[k + 5] = target.z;
  U[k + 6] = GAZE.R * (1 - (watchingCup ? .44 : .32) * focus - .20 * charge);
  if (c.bait) U[k + 6] *= 0.50;
  U[k + 7] = lock;
  // 返程的边线由 chaseShadow 画。关闭光斑本身的红圈，避免一爪出现两个同心圆。
  if (hot && c.cause==='chase') { U[k + 6]=1.16*(c.swipe ? 1 : (c.paw || PAW)/PAW); U[k + 7]=0; }
  for (let q = 0; q < 3; q++) U[k + 8 + q] = lerp(lerp(CALM[q], KEEN[q], mem.s), LOCK[q], Math.max(mem.h, lock));
  U[k + 11] = lerp(lerp(2.0, 1.25, mem.s), .78, mem.h);
  return mem;
}
function beamMesh() { // 光柱：眼睛那头窄、桌面那头宽，正对着看才看得见一点，边上化掉
  const N = 24, M = 4, p = [], ix = []; for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) p.push(i / N * Math.PI * 2, j / M, 0); for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; ix.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, /* 滤色：亮的地方不会叠成一片白 */ uniforms: { E: { value: V() }, G: { value: V() }, C: { value: new THREE.Color() }, K: { value: 0 }, R: { value: GAZE.R }, T: { value: 0 } },
    vertexShader: `uniform vec3 E, G; uniform float R; varying float vT, vD; varying vec3 vN, vV, vP; vec3 at( float a, float t ) { vec3 x = normalize( G - E ), s = normalize( cross( x, vec3( 0., 1., 0. ) ) ), u = cross( s, x ); vec3 r0 = ( s * cos( a ) + u * sin( a ) * .5 ) * .42, r1 = ( s * cos( a ) + normalize( vec3( x.x, 0., x.z ) ) * -sin( a ) ) * R * .94; return mix( E + r0, G + r1, t ); }
void main(){ vec3 p = at( position.x, position.y ), a = at( position.x + .02, position.y ) - at( position.x - .02, position.y ), b = at( position.x, position.y + .02 ) - at( position.x, position.y - .02 ); vN = normalize( mat3( viewMatrix ) * cross( a, b ) ); vec4 m = viewMatrix * vec4( p, 1. ); vV = normalize( -m.xyz ); vD = -m.z; vT = position.y; vP = p; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform vec3 C; uniform float K, T; varying float vT, vD; varying vec3 vN, vV, vP; float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); } float n( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f *= f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1 ) ), f.x ), f.y ); }
void main(){ float f = pow( abs( dot( normalize( vN ), normalize( vV ) ) ), 2.8 ), a = f * smoothstep( .12, .66, vT ) * smoothstep( 7., 4.6, abs( vP.x ) ) /* 猫胸口前面化掉，不然像给猫围了块发亮的布 */ * mix( 1., .35, vT ) * smoothstep( 1., .8, vT ) * smoothstep( .8, 3.6, vD ) * ( .72 + .56 * n( vP.xz * 1.3 + vec2( T * .25, vP.y * 1.7 - T * .12 ) ) ); gl_FragColor = vec4( C * a * K, 1. ); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.visible = false; o.name = 'gaze_beam'; return o;
}
function pawShadow() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { K: { value: 0 }, F: { value: 0.3 } }, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 q; uniform float K,F; float c(vec2 p,float r){ return length(p)-r; } float sm(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); } void main(){ float d=c(q*vec2(.92,1.),.50); d=sm(d,c(q-vec2(-.42,.36),.20),.08); d=sm(d,c(q-vec2(-.15,.52),.22),.08); d=sm(d,c(q-vec2(.15,.52),.22),.08); d=sm(d,c(q-vec2(.42,.36),.20),.08); gl_FragColor=vec4(.02,.03,.05,K*smoothstep(F,-F,d)); }' });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), m); o.renderOrder = 3; o.visible = false; o.name = 'paw_shadow'; return o;
}

// 主灯只投一只爪。双扑时为另一只补影，两边都沿判定边界勾线。
// 影子按高度图贴地，坡面跟着米粒起伏，现成的实物继续正常遮挡。
function chaseShadow(side) {
  const geo=new THREE.PlaneGeometry(1.84,1.84,12,12).rotateX(-Math.PI/2);
  const u={strength:{value:0},phase:{value:0},side:{value:side},radius:{value:PAW},
    span:{value:0}};
  const mat=new THREE.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,fog:false,
    vertexShader:`varying vec2 v; varying float deskX; uniform float span;
      void main(){ v=position.xz*vec2(1.+span/1.84,1.);
        deskX=(modelMatrix*vec4(position,1.)).x;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 v; varying float deskX;
      uniform float strength,phase,side,radius,span;
      void main(){
        float along=.5*span-side*v.x;
        vec2 p=vec2(v.y,along-min(.34,.45*span));
        float pad=length(p*vec2(.88,1.)-vec2(0.,-.16))-.31;
        p.x=abs(p.x);
        pad=min(pad,length(p-vec2(.425,.185))-.135);
        pad=min(pad,length(p-vec2(.164,.391))-.146);
        float shadow=1.-smoothstep(-.03,.03,pad);
        float r=length(vec2(max(0.,abs(v.x)-.5*span),v.y)),d=abs(r-radius),w=max(.008,fwidth(r));
        float line=1.-smoothstep(.014,.026+w,d);
        float halo=1.-smoothstep(.022,.096+w,d);
        vec3 rim=mix(vec3(2.,.49,.065),vec3(2.7,.125,.016),phase);
        if(span>0.){
          float band=1.-smoothstep(radius-.08,radius,r);
          float wave=abs(along+abs(v.y)*.68-mix(.24,span+.42,phase));
          float dart=(1.-smoothstep(.028,.065,wave))*(1.-smoothstep(.25,.42,abs(v.y)));
          shadow=max(shadow,.39*band);
          line=max(line,dart*band*.9);
        }
        vec3 col=mix(vec3(.009,.004,.014),rim,line);
        gl_FragColor=vec4(col,step(abs(deskX),7.)*strength*max(shadow*.94,line*.95+.05*halo));
      }`
  });
  const o=new THREE.Mesh(geo,mat), p=geo.attributes.position;
  o.name='chase_paw'; o.renderOrder=3; o.visible=false;
  o.mark=(c,g)=>{
    const k=pawPower(c,g?.over);
    o.visible=!!(g?.haul || c.swipe) && !g.finish && k>.01;
    if(!o.visible)return;
    // 整段扫痕先贴地亮起。落爪后，尾缘随肉垫往里收，扫过的地方马上重新变安全。
    const s=c.swipe, y=(s || c.hit).y;
    const x=s ? (s.x+s.to)*.5 : c.hit.x, z=s ? (s.z+s.toZ)*.5 : c.hit.z;
    u.span.value=s ? Math.hypot(s.x-s.to,s.z-s.toZ) : 0;
    o.rotation.y=s ? Math.atan2(side*(s.toZ-s.fromZ),side*(s.from-s.to)) : 0;
    const cs=Math.cos(o.rotation.y), sn=Math.sin(o.rotation.y);
    const big=s ? 1 : (c.paw || PAW)/PAW;
    o.scale.x=(1+u.span.value/1.84)*big; o.scale.z=big;
    o.position.set(x,y+.033,z);
    u.strength.value=k;
    u.phase.value=c.st==='aim' ? aimPhase(c) : 1;
    for(let i=0;i<p.count;i++){
      const dx=p.getX(i)*o.scale.x, dz=p.getZ(i)*big;
      const dy=g.world.ground(x+dx*cs+dz*sn,z+dz*cs-dx*sn,6,0).h-y;
      // 扫痕只贴桌面和浅碟，避免一角爬上高碗的外壁。
      p.setY(i,Math.abs(dy)<(s ? .2 : .52) ? dy : 0);
    }
    p.needsUpdate=true;
  };
  return o;
}
function starGeo() { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + i * Math.PI / 5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2 }); g.translate(0, 0, -0.08); return g; }

// 烛光从四周过来，平行光的长影落在身后。按臀和后脚骨点另压一层短影，两个档位合画一次。
function seatShade(n) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { weight: { value: 0 } },
    vertexShader: `varying vec2 p; varying float x;
      void main(){ p=position.xz; vec4 a=instanceMatrix*vec4(position,1.); x=a.x;
        gl_Position=projectionMatrix*modelViewMatrix*a; }`,
    fragmentShader: `varying vec2 p; varying float x; uniform float weight;
      void main(){ float a=1.-smoothstep(.10,1.,dot(p,p));
        gl_FragColor=vec4(.022,.008,.003,weight*a*a*step(abs(x),7.)); }`
  });
  const o = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), material, n * 4);
  o.name = 'cat_seat_shade'; o.frustumCulled = false; o.visible = false;
  o.setSeat = (i, v, t) => {
    const put = (j, p, r, w) => {
      p.y = 0.018+(v.seatH||0);
      o.setMatrixAt(i * 4 + j, m0.compose(p, v.g.quaternion, v1.set(r, 1, w)));
    };
    const foot = (name, j) => {
      const p = v.rig.p[v.rig.i('foot' + name)], h = v.rig.p[v.rig.i('hock' + name)];
      put(j, v0.copy(p).lerp(h, 0.3).applyMatrix4(v.g.matrix), 1.08, 0.71);
    };
    const s = v.D.S / 7;
    put(0, v0.copy(v.g.position), 2.2 * s, 2.35 * s);
    put(1, v0.copy(v.rig.p[v.rig.i('sp1')]).applyMatrix4(v.g.matrix), 1.88 * s, 1.95 * s);
    foot('L', 2); foot('R', 3);
    o.material.uniforms.weight.value = 0.76 * seg(t, LAND - 0.16, LAND)*(v.seatK??1);
    o.visible = true; o.instanceMatrix.needsUpdate = true;
  };
  return o;
}

import { early, fetchBytes } from './pre.js';
export async function makeCatsView(scene, tier = 'high', opt = {}) {
  const L = new GLTFLoader(), base = opt.base || new URL('../assets/cats/', import.meta.url).href, ids = opt.ids || ['orange', 'black'], view = {}, eyes = {}, spots = {}, shades = {};
  await Promise.all(ids.map(async id => {
    const url = `${base}${id}_${tier === 'low' ? 'low' : 'high'}.glb`;
    const b = await early(url) || await fetchBytes(url);
    view[id] = new CatView(id, await L.parseAsync(b, base), tier);
  }));
  for (const id of ids) { scene.add(view[id].g); view[id].g.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) {
      m.defines = { ...m.defines, NO_GAZE: 1 };
      if (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile) catDetail(m, view[id].F, 0);
    } }); /* 猫自己的眼光不照猫自己：不然爪子拍下来会照成一片白 */ eyes[id] = V(); scene.add(spots[id] = beamMesh()); if (opt.pawShadow) scene.add(shades[id] = pawShadow()); }
  const fire = makeFire(scene), VL = ids.map(id => view[id]);
  const marks = opt.escape && ids.map(id => {
    const mark=chaseShadow(id==='orange' ? -1 : 1); scene.add(mark); return mark;
  });
  const NS = 5, stars = new THREE.InstancedMesh(starGeo(), new THREE.MeshStandardMaterial({ color: '#ffd23c', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.1 }), NS * ids.length); stars.frustumCulled = false; stars.visible = false; stars.name = 'bonk_stars'; scene.add(stars);
  const landings = [], seat = seatShade(ids.length); scene.add(seat);
  return { cats: view, stars, spots, shades, fire, landings, pawPower, alert,
    foodPose(item, height = 0.27) { return view[item.cat]?.foodPose(item, height) ?? null; },
    // 接着跑：趁黑场，伸出去的胳膊一下收完，不留半截糊在新镜头前面
    settle(cats, camera, game) { for (const c of cats) if (view[c.id]) view[c.id].sl = 9; this.update(cats, 0, camera, game); },
    update(cats, dt, camera, game = globalThis.S?.g, desk = null) {
      // 近镜先收掉两束光和桌上的光斑，退到跟拍再亮。玩家转镜取消时跟着机位恢复。
      const close = Math.max(desk?.push || 0, (desk?.shot?.weight || 0) * (desk?.take || 0));
      const gaze = 1 - seg(close, 0, .38);
      landings.length = 0; seat.visible = false;
      heights(opt.bake || globalThis.S?.bake);
      if (marks) cats.forEach((c,i)=>marks[i].mark(c,game));
      let any = false; cats.forEach((c, ci) => { const v = view[c.id], sp = spots[c.id], sh = shades[c.id]; if (!v) return;
        const lk = c.look || 0; eyes[c.id].set(c.side * (7.6 - 0.9 * lk), -0.5 + 2.6 * lk, c.z + c.dir * 1.2);
        // 疑心只会上升几步，让歪头和耳动多停半拍。瞄准马上换成伏耳、举爪。
        const cup = !!game?.m?.cup && !game.win;
        v.wait = cup && c.st === 'look' && (!c.lamp || c.lamp.k === 'on') ? (c.sus > 0 ? 0.45 : Math.max(0, (v.wait || 0) - dt)) : 0;
        v.puzzled = c.cupPush ? pushFace(c.cupPush) : cup && c.cupWatch?.still ? puzzled(c) : null;
        v.doubt = v.puzzled?.focus ?? seg(v.wait, 0, 0.23); v.hunt = hunting(c, game, v.t);
        const shot = c.side > 0 && cupShot(game);
        if (shot?.inspect > 0 && (c.st === 'look' || c.st === 'down')) {
          // 突然按键会清掉 cupWatch，收身的几帧仍看着原来那一点。
          v.puzzled ??= puzzled(c);
          v.puzzled.cup = shot;
          v.puzzled.inspect = shot.inspect;
          v.puzzled.sniff = shot.sniff;
          v.puzzled.blink *= 1 - shot.inspect;
        }
        // 小鼠贴边时搭桌的两只前爪只勾住桌沿，给它留路。长爪仍落在判定点。
        const m = game?.m;
        if (c.st === 'aim') brushed.delete(c);
        if (m && !game.over && c.st === 'slap' && c.did && c.slapT < FALL + 0.04 &&
            Math.hypot(m.x - c.hit.x, m.z - c.hit.z) < (c.paw || PAW) + GRAZE) brushed.add(c);
        const near = m ? seg(c.side * m.x, 4.7, 5.7) * (1 - seg(Math.abs(m.z - eyes[c.id].z), 2, 3.4)) : 0;
        v.rim = lerp(v.rim || 0, near * 0.42, dt ? 1 - Math.exp(-dt * 10) : 1);
        const brace = game?.haul ? seg(c.side*m.x,3.5,4.8) * (1-seg(Math.abs(m.z-eyes[c.id].z),4.1,6.6)) : 0;
        v.brace = lerp(v.brace || 0, brace, dt ? 1 - Math.exp(-dt * 14) : 1);
        v.spinT=game?.tray && game.win && game.escape ? game.win.t : null;
        v.runningBack = !!game?.haul;
        v.returnHit = v.runningBack && game.over?.kind === 'cat';
        v.update(c, dt, camera, game?.over); v.arm3.tuck(v.g.matrix); v.lights(dt, camera, c);
        // 没轮到的那只，光只剩淡淡一片，落在它看的东西上；闭上眼就没有。轮到了才亮起来，跟着转到杯子上。
        const dim = !c.lamp || c.cupPush ? 1 : c.lamp.act ? 0 : c.lamp.k === 'on' || c.lamp.k === 'turn' ? 1 : .30;
        v.dim = lerp(v.dim ?? dim, dim, dt ? 1 - Math.exp(-dt * (dim < (v.dim ?? 1) ? 15 : 11)) : 1);
        const on = c.bonk > 0 || c.woozy > 0 || !c.gaze ? 0 : gaze * v.dim * seg(lk, 0.6, 1) * (c.bait ? 1 - seg(biteTime(c), -0.05, 0.25) : 1), mem = setGaze(ci, c, on, dt, v.doubt, cup); sp.visible = on > 0.01; if (sp.visible) { const u = sp.material.uniforms, U = GAZE.U, k = ci * 12; u.R.value = U[k + 6]; v.eyeMid(u.E.value).applyMatrix4(v.g.matrix); u.G.value.set(U[k + 4], (c.bait?.y ?? 0) + 0.02, U[k + 5]); u.C.value.setRGB(U[k + 8], U[k + 9], U[k + 10]); u.T.value += dt; const q = camera?.position; let near = 1; if (q) { const A = u.E.value, B = u.G.value, t = clamp((q.x - A.x) * (B.x - A.x) + (q.y - A.y) * (B.y - A.y) + (q.z - A.z) * (B.z - A.z), 0, 1e9) / A.distanceToSquared(B), d = v0.copy(A).lerp(B, clamp(t)).distanceTo(q); near = lerp(0.35, 1, seg(d, 1.6, 3.6)); } u.K.value = on * near * (1.15 - 0.1 * mem.s - 0.77 * mem.h); }
        if (sh) { const h = pawPower(c, game?.over), k = 0.7 * h, f = lerp(0.42, 0.10, h), g = lerp(1.5, 0.95, h); sh.visible = k > 0.01; if (sh.visible) { sh.position.set(c.hit.x, (c.hit.y || 0) + 0.025, c.hit.z); sh.rotation.y = Math.atan2(c.hit.x - c.side * 8, c.hit.z - (c.z + c.dir * 1.2)); sh.scale.set(g, 1, g); sh.material.uniforms.K.value = k; sh.material.uniforms.F.value = f; } }
        const q = (c.bonk - HIT) * WIN.bonk;
        if (q > LAND - 0.16) seat.setSeat(ci, v, q);
        if (q >= LAND && !v.seated) landings.push({ id: c.id, x: v.g.position.x, z: v.g.position.z });
        v.seated = q >= LAND;
        if (q > 0.035) {
          any = true;
          const pop = seg(q, 0.035, 0.12), out = seg(q, 0.04, 0.33), turn = seg(q, 0.22, 0.65);
          const head = v.eyeMid(V()).applyMatrix4(v.g.matrix);
          for (let i = 0; i < NS; i++) {
            const a = v.t * 1.2 * c.side + i * 2 * Math.PI / NS, an = (i + 0.5) * Math.PI / NS - Math.PI / 2;
            const ring = V(head.x + c.side * 0.26 + Math.cos(a) * 1.13, head.y + 1.27 + (v.starRise||0) + Math.sin(a * 2 + i) * 0.10, head.z + Math.sin(a) * 0.96);
            const p = V(c.side * (0.18 + Math.cos(an) * 2.9 * out), 4.62 + Math.sin(an) * 2.1 * out, c.z + (i % 2 ? 1 : -1) * 1.1 * out).lerp(ring, turn);
            q0.setFromAxisAngle(Y, 0.6 * Math.sin(a)).multiply(q1.setFromAxisAngle(Z, v.t * 1.5 + i * 2));
            stars.setMatrixAt(ci * NS + i, m0.compose(p, q0, v0.setScalar(pop * (v.starK??1) * (0.19 + 0.17 * (1 - turn)))));
          }
        }
        else if (c.woozy > 0 && lk > .3) {
          any = true; const head = v.eyeMid(V()).applyMatrix4(v.g.matrix);
          for (let i = 0; i < NS; i++) {
            const a = v.t * 3.1 * c.side + i * 2 * Math.PI / NS;
            stars.setMatrixAt(ci * NS + i, m0.compose(v0.set(head.x + c.side * .26 + Math.cos(a) * 1.13, head.y + 1.27 + Math.sin(a * 2 + i) * .10, head.z + Math.sin(a) * .96), q0.setFromAxisAngle(Z, v.t * 1.5 + i * 2), V(1, 1, 1).multiplyScalar(.19 * Math.min(1, c.woozy * 1.4))));
          }
        }
        else for (let i = 0; i < NS; i++) stars.setMatrixAt(ci * NS + i, m0.makeScale(0, 0, 0)); });
      stars.visible = any; stars.instanceMatrix.needsUpdate = true; fire?.step(VL, dt);
    },
    eye(id) { return eyes[id]; } }; // 固定的公式，不从骨头上读，重放才对得上
}
