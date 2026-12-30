// 老鼠整个被挡住的时候，画一圈暖金色的细边，让人知道它在哪。没被挡住就什么都不画，也不花时间
// makeSee(r, mv) → { pre(maybe), post(cam, on), k }
//   pre：画主画面以前叫。maybe = 镜头觉得老鼠可能看不见了（cam.js 的 hid）；这时才问显卡「老鼠这一帧露出来一个点没有」
//   post：画完主画面（连后期）以后叫。on = 这一刻准不准画（开场、赢了、输了、顶着茶杯都不画）；一个点都没露，才慢慢亮起来（0.12 秒），露出来就收掉
// 画在最上面一层，自己清深度：先画身子（淡淡一层），再画几圈往外撑开的壳，身子里面的壳被挡掉，只剩一圈边
import * as THREE from 'three';
const FADE = 0.12, GOLD = new THREE.Color(1, 0.80, 0.40), DARK = new THREE.Color(0.16, 0.06, 0.02), VS = `#include <common>
#include <skinning_pars_vertex>
uniform vec2 uR; uniform float uPx;
void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vec2 d = ( projectionMatrix * vec4( transformedNormal, 0. ) ).xy; gl_Position.xy += d / max( length( d * vec2( uR.y / uR.x, 1. ) ), 1e-4 ) * vec2( uR.y / uR.x, 1. ) * uR.y * uPx * gl_Position.w;  gl_Position.z = 0.; }`;
export function makeSee(r, mv) {
  const gl = r.getContext(), sc = new THREE.Scene(), uR = { value: new THREE.Vector2() }, mk = (px, z, a, c = GOLD) => { const m = new THREE.ShaderMaterial({ name: 'see', vertexShader: VS, fragmentShader: 'uniform vec3 uC; uniform float uA, uZ; void main() { gl_FragColor = vec4( uC, uA ); gl_FragDepth = uZ; }' /* 深度写死：一层里叠着的面只画一次 */, uniforms: { uR, uPx: { value: px }, uZ: { value: z }, uC: { value: c }, uA: { value: 0 } }, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth, toneMapped: false, fog: false }); m.userData = { a, px }; return m; };
  const src = mv.mesh, L = [mk(0, 0.1, 0.14), mk(3, 0.3, 1), mk(4, 0.5, 0.4), mk(5.4, 0.7, 0.3, DARK)].map((m, i) => { const o = new THREE.SkinnedMesh(src.geometry, m); o.bind(src.skeleton, src.bindMatrix); o.frustumCulled = false; o.renderOrder = i; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; sc.add(o); return o; }); sc.matrixWorldAutoUpdate = false;
  const S = { k: 0, hid: false, on: true, ready: false, n: 0 }; let q = null, wait = false, arm = false, open = false, last = 0, seen = 0; const sz = new THREE.Vector2();
  r.compileAsync(sc, new THREE.PerspectiveCamera()).then(() => { S.ready = true; }, () => { S.ready = true; }); // 先编好，第一次亮的时候不卡
  // 问显卡：老鼠的身子有没有一个点通过深度比较。它要排在别的实心东西后面画，才问得准
  const hook = o => { if (o.userData.see) return; o.userData.see = true; const b = o.onBeforeRender, a = o.onAfterRender; o.onBeforeRender = function (...v) { b?.apply(this, v); if (arm && !open) { gl.beginQuery(gl.ANY_SAMPLES_PASSED, q); open = true; } }; o.onAfterRender = function (...v) { if (open) { gl.endQuery(gl.ANY_SAMPLES_PASSED); open = false; arm = false; wait = true; } a?.apply(this, v); }; };
  S.pre = maybe => {
    if (wait && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { seen = gl.getQueryParameter(q, gl.QUERY_RESULT); wait = false; S.hid = !seen; S.n++; }
    if (!maybe) { S.hid = false; arm = false; mv.mesh.renderOrder = 0; return; } if (!wait) { q ||= gl.createQuery(); hook(mv.mesh); mv.mesh.renderOrder = 9; arm = true; }
  };
  S.post = (cam, on) => {
    arm = false; const n = performance.now(), dt = Math.min(0.1, (n - last) / 1000); last = n; const to = S.on && S.ready && on && S.hid ? 1 : 0; if (!to && !S.k) return; S.k = THREE.MathUtils.clamp(S.k + (to ? dt : -dt) / FADE, 0, 1); if (!S.k) return;
    const m = mv.mesh; r.getDrawingBufferSize(sz); uR.value.set(2 / sz.x, 2 / sz.y); const px = Math.max(1, sz.y / 1080); for (const o of L) { if (o.geometry !== m.geometry) o.geometry = m.geometry; if (o.skeleton !== m.skeleton) o.bind(m.skeleton, m.bindMatrix); o.matrixWorld.copy(m.matrixWorld); o.bindMatrixInverse.copy(m.matrixWorld).invert(); const u = o.material.uniforms; u.uPx.value = o.material.userData.px * px; u.uA.value = o.material.userData.a * S.k; }
    const ac = r.autoClear, ar = r.info.autoReset, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.info.autoReset = false; r.shadowMap.autoUpdate = false; r.clearDepth(); r.render(sc, cam); r.autoClear = ac; r.info.autoReset = ar; r.shadowMap.autoUpdate = sh;
  };
  // 加载时真画一遍（全透明，看不见）：光编译还不够，显卡第一次画还要再停一下
  S.warm = cam => { const k = S.k, h = S.hid, on = S.on, rd = S.ready; for (const o of L) o.material.userData.a0 = o.material.userData.a, o.material.userData.a = 0; S.on = S.ready = S.hid = true; S.post(cam, true); S.k = 1; S.post(cam, true); for (const o of L) o.material.userData.a = o.material.userData.a0; S.k = k; S.hid = h; S.on = on; S.ready = rd; };
  return S;
}
