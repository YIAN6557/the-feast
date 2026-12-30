// 空气和溅起来的东西：菜上的热气、火把和蜡烛飘的火星、月光里的灰；脚下的尘、汤里的油波和水花、猫爪拍下来那一圈风。
//   await wire(S, { still })      main.js 里只接这一句：装上后期（post.js）、猫的眼光（shadows.js）和这里的东西
//   S.fx.emit(名字, [x, y, z], { vol, dir:[x,z], k })   放一下。名字可以是 game.js 的事件名（下面 KINDS 里有的都行），也可以直接叫 'dust' 'ring' 'gust' 'ripple' 'splash' 'spark' 'crumb'
//   game.js 发出的事件会自己听，不用谁来叫；新加的事件只要在 KINDS 里写一行
// 一共三批画：热气一批、灰和火星一批（位置全在显卡里算），放一下就没的一批（环形的格子，满了盖掉最早的；没东西就不画）。
// 贴着镜头的、挡在镜头和老鼠中间的，自动变淡，不会一整片糊住画面。
import * as THREE from 'three';
import { makePost } from './post.js';
import { onLevel } from './perf.js';
import { GAZE } from './shadows.js';
import { GLSL_SUN, hallUniforms, fbm } from './hall.js';
import { LAYOUT, POT, RICE, TABLE } from './layout.js';
import { SURF, AREA } from './world.js';
import { VENTS, vent } from './escape_traps.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, TAU = Math.PI * 2;
const rng = s => () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// 一张能四边接上的云纹：r 大块、g 细丝
const wisp = () => { const N = 128, d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i / N, y = j / N, a = fbm(x, y, 4, 4), b = 1 - Math.abs(fbm(x + 0.37, y + 0.11, 5, 4) * 2 - 1); d.set([clamp((a - 0.25) * 2) * 255, clamp((b - 0.45) * 1.9) * 255, 0, 255], (j * N + i) * 4); } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
const COMMON = `${GLSL_SUN}
uniform float T; uniform vec3 uM; varying vec2 vQ; varying vec4 vC; varying vec4 vS; varying vec3 vP;
// 这一点有多亮、是什么颜色的光（画面上的颜色）：烛光是金的，暗处偏蓝，月光里发冷
vec3 airLit( vec3 p ) { vec4 h = hallVol( p, vec3( 0., 1., 0. ) ); float e = length( h.xyz ), q = hallPool( p ), m = hallMoon( p ) * h.w; return vec3( .13, .16, .23 ) + vec3( 1., .74, .46 ) * min( .72, .55 * e + .34 * q ) + vec3( .30, .42, .66 ) * m * .5; }
// 贴着镜头、挡在镜头和老鼠中间的，变淡。r：这一团多大
float shy( vec3 p, float r ) { vec3 c = cameraPosition, a = p - c, b = uM - c; float d = length( a ), u = clamp( dot( a, b ) / dot( b, b ), 0., 1. ), g = length( a - b * u ); return smoothstep( .9 + r * .6, 2.6 + r, d ) * mix( 1., smoothstep( .15 + r * .25, .8 + r * .6, g ), step( .001, u ) * smoothstep( .93, .72, u ) * .85 ); }`;

// 碰到桌面、蒸笼、碗的地方慢慢化掉，没有一刀切的边。用的就是碰撞的高度图
const SOFT = `varying vec3 vP; uniform highp sampler2D uH; float soft( float w ) { vec2 q = ( vP.xz - vec2( ${AREA.x0.toFixed(3)}, ${AREA.z0.toFixed(3)} ) ) / vec2( ${((AREA.nx >> 1) * 0.04).toFixed(3)}, ${((AREA.nz >> 1) * 0.04).toFixed(3)} ); return smoothstep( 0., w, vP.y - ( abs( vP.x ) < 7.1 ? texture2D( uH, q ).r : -2. ) ); }`;
// ———— 一直飘着的：热气（0）、火星（1）、灰（2） ————
function airMat(tex, hi, dots) {
  return new THREE.ShaderMaterial({ defines: dots ? { DOTS: 1 } : {}, uniforms: { T: { value: 0 }, uM: { value: new THREE.Vector3() }, W: { value: tex }, uPx: { value: 540 }, ...hallUniforms }, transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${COMMON}
uniform float uPx; attribute vec4 aP, aQ, aR; // aP：从哪冒、哪一种；aQ：升多高、散多开、一团多大、多浓；aR：错开多少、种子、多快、歪多少
void main(){ vQ = position.xy; float s = aR.y * 6.2832, k = fract( aR.x + T * aR.z ), n = floor( aR.x + T * aR.z ); vec3 p = aP.xyz; vec3 toC = cameraPosition - p; vS = vec4( aP.w, k, aR.y, 0. ); vC = vec4( 0. );
  if ( aP.w < .5 ) { float e = pow( k, .85 ); s += n * 2.4; p += vec3( cos( s ), 0., sin( s ) ) * aQ.y * ( .35 + .4 * k ); p.y += aQ.x * e; p.x += aR.w * aQ.x * e * e + sin( k * 5. + s + T * .3 ) * .10 * aQ.x * k; p.z += cos( k * 4.3 + s * 2. + T * .23 ) * .08 * aQ.x * k;
    float r = aQ.z * ( .5 + 1.05 * sqrt( k ) ); vec3 x = normalize( cross( vec3( 0., 1., 0. ), toC ) ), y = normalize( mix( vec3( 0., 1., 0. ), cross( normalize( toC ), x ), .45 ) ); float a = aQ.w * smoothstep( 0., .22, k ) * pow( 1. - k, 1.2 ) * shy( p, r ) * mix( 1.5, .20, smoothstep( 5., 32., length( toC ) ) );
    // 只给蒸笼街的水汽一点冷白，沿桌两头淡出。透明度仍由距离和鼠背遮挡控制。
    float steam = smoothstep( 6., 10., aP.z ) * ( 1. - smoothstep( 21., 27., aP.z ) );
    vec3 lit = airLit( p );
    vC = vec4( mix( lit, vec3( .87, .94, 1. ) * ( .49 + .57 * lit.g ), steam * .9 ), a ); vS.w = fract( s * 1.7 ); p += ( x * position.x + y * position.y * 1.45 ) * r * step( .004, a ); vP = p; }
  else if ( aP.w < 1.5 ) { float q = k / .34; float a = step( q, 1. ) * step( .35, fract( sin( n * 12.9 + s ) * 437.5 ) ); q = min( q, 1. ); s += n * 1.9; p += vec3( sin( s + q * 7. ) * .10 * q + cos( s ) * aQ.y * q, aQ.x * ( q * 1.2 - .35 * q * q ), cos( s * 1.3 + q * 6. ) * .10 * q + sin( s ) * aQ.y * q ); vec4 m = viewMatrix * vec4( p, 1. ); float r = max( aQ.z * ( 1. - .6 * q ), -m.z * .0011 ); vC = vec4( mix( vec3( 1.9, 1.15, .45 ), vec3( 1.2, .32, .06 ), q ) * ( .7 + .3 * sin( T * 23. + s ) ), a * ( 1. - q * q ) ); gl_Position = projectionMatrix * m; gl_PointSize = 2. * r * a * uPx * projectionMatrix[ 1 ][ 1 ] / max( .1, -m.z ); if ( a <= 0. ) gl_Position = vec4( 2., 2., 2., 1. ); return; }
  else { vec3 B = vec3( 26., 11., 26. ), f = -vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ), o = cameraPosition + f * 11.; p = aP.xyz * B + vec3( sin( T * .13 + s ), T * ( aR.y > .5 ? -.11 : .07 ), cos( T * .10 + s * 2. ) ); p = o + mod( p - o + B * .5, B ) - B * .5; vec4 m = viewMatrix * vec4( p, 1. ); float d = -m.z, tw = .55 + .45 * sin( T * ( .6 + aR.y ) + s * 3. ); float mo = hallMoon( p, .4 ), a = ( mo * 1.1 + hallPool( p ) * .42 ) * smoothstep( 1.2, 3., d ) * smoothstep( 24., 14., d ) * tw; float r = aQ.z * ( .6 + .8 * aR.y ) * max( 1., d * .09 ); vC = vec4( mix( vec3( 1., .74, .42 ), vec3( .62, .80, 1. ), clamp( mo * 2., 0., 1. ) ) * a * aQ.w, step( .003, a ) ); gl_Position = projectionMatrix * m; gl_PointSize = 2. * r * uPx * projectionMatrix[ 1 ][ 1 ] / max( .1, d ); if ( a < .003 ) gl_Position = vec4( 2., 2., 2., 1. ); return; }
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); }`,
    fragmentShader: `uniform sampler2D W; uniform float T; varying vec2 vQ; varying vec4 vC, vS; ${SOFT}
void main(){
#ifdef DOTS
  float r = length( gl_PointCoord * 2. - 1. );
#else
  float r = length( vQ );
#endif
  if ( r > 1. || vC.a <= .0005 ) discard;
  if ( vS.x > .5 ) { float a = vS.x < 1.5 ? smoothstep( 1., .0, r ) : smoothstep( 1., .15, r ); gl_FragColor = vec4( vC.rgb * vC.a * a, 0. ); return; }
  // 云纹自己往上走、被扯开，越老缺口越大：看着是一缕一缕散掉的，不是一张贴图在转
  float k = vS.y; vec2 q = vQ * vec2( .17, .15 ) + vec2( vS.z * 7.3 + vS.w, vS.z * 3.1 - T * .035 ); vec2 b = texture2D( W, q * .9 + vec2( T * .011, -T * .02 ) ).rg - .5; q += b * .17; ${hi ? 'float n = texture2D( W, q * 1.6 ).r * .62 + texture2D( W, q * vec2( 3.4, 2.3 ) + vec2( 0., -T * .05 ) ).g * .48;' : 'float n = texture2D( W, q * 1.9 ).r * .55 + .5 * texture2D( W, q * vec2( 3.1, 2.1 ) ).g;'}
  float e = 1. - r * r; e *= e; float a = smoothstep( .20 + .36 * k, 1.12, n * ( .55 + .75 * e ) ) * e * 1.7 * vC.a; a = min( a, .8 ) * soft( .30 ); gl_FragColor = vec4( vC.rgb * a, a * .55 ); }` });
}
// ———— 放一下就没的：0 尘 1 水珠 2 贴着面的一圈（油波、风圈） 3 火星 4 碎屑 ————
function bitMat(tex) {
  return new THREE.ShaderMaterial({ uniforms: { T: { value: 0 }, uM: { value: new THREE.Vector3() }, W: { value: tex }, ...hallUniforms }, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${COMMON}
attribute vec4 bP, bV, bC, bS; // bP：在哪、什么时候；bV：往哪飞、活多久；bC：颜色、多浓；bS：开始多大、最后多大、往下掉多快（负的往上飘）、哪一种
void main(){ vQ = position.xy; float t = T - bP.w, k = t / max( bV.w, .001 ); vS = vec4( bS.w, clamp( k, 0., 1. ), fract( bP.w * 7.31 + bP.x * 3.7 + bV.x ), 0. ); vC = vec4( 0. ); if ( t < 0. || k >= 1. ) { gl_Position = vec4( 2., 2., 2., 1. ); return; }
  bool ring = bS.w > 1.5 && bS.w < 2.5; float dr = bS.w < .5 ? 3.4 : bS.w > 2.5 && bS.w < 3.5 ? 1.2 : .25, g = ( 1. - exp( -dr * t ) ) / dr; vec3 p = bP.xyz + bV.xyz * g; p.y -= .5 * bS.z * t * t; if ( bS.w > 3.5 ) p.y = max( p.y, bP.y + .012 );
  float r = mix( bS.x, bS.y, ring ? 1. - pow( 1. - k, 2.2 ) : bS.w < .5 ? sqrt( k ) : k ); vec3 L = airLit( p + vec3( 0., .1, 0. ) ); vC = vec4( bC.rgb, bC.a );
  if ( bS.w > 2.5 && bS.w < 3.5 ) vC.rgb = bC.rgb; else vC.rgb *= .25 + 1.25 * L;
  if ( ring ) { vC.a *= 1. - k * k; gl_Position = projectionMatrix * viewMatrix * vec4( p + vec3( position.x, 0., position.y ) * r, 1. ); return; }
  vec4 m = viewMatrix * vec4( p, 1. ); vP = p; if ( bS.w < .5 ) { vC.a *= smoothstep( 0., .1, k ) * pow( 1. - k, 1.4 ) * shy( p, r * .5 ); m.xy += position.xy * r; vP += ( vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] ) * position.x + vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ) * position.y ) * r; } else { vec3 v = mat3( viewMatrix ) * ( bV.xyz * exp( -dr * t ) - vec3( 0., bS.z * t, 0. ) ); vec2 d = v.xy; float s = length( d ); d = s > .01 ? d / s : vec2( 0., 1. ); float st = bS.w < 3.5 ? 1. + min( 2.2, s * .35 ) : 1.; vC.a *= 1. - smoothstep( .75, 1., k ); m.xy += ( d * position.y * st + vec2( d.y, -d.x ) * position.x ) * max( r, -m.z * .0012 ); }
  gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform sampler2D W; uniform float T; varying vec2 vQ; varying vec4 vC, vS; ${SOFT}
void main(){ float r = length( vQ ); if ( r > 1. || vC.a <= .001 ) discard; float k = vS.y;
  if ( vS.x < .5 ) { float n = texture2D( W, vQ * .17 + vS.z * 5.3 ).r * .7 + texture2D( W, vQ * .37 + vS.z * 9.1 + k * .05 ).g * .5; float e = 1. - r * r, a = smoothstep( .22 + .45 * k, 1.05, e * ( .15 + 1.25 * n ) ) * vC.a * soft( .16 ); gl_FragColor = vec4( vC.rgb * a, a ); }
  else if ( vS.x < 1.5 ) { float a = smoothstep( 1., .7, r ), h = smoothstep( .45, .1, length( vQ - vec2( -.25, .35 ) ) ); gl_FragColor = vec4( ( vC.rgb * ( .75 + .5 * ( 1. - r ) ) + h * .55 ) * a * vC.a, a * vC.a ); }
  else if ( vS.x < 2.5 ) { float w = mix( .20, .05, sqrt( k ) ), d = r - 1. + w * 1.6, a = smoothstep( w, 0., abs( d ) ) + .12 * smoothstep( .55, 0., -d ) * step( d, 0. ) * r, n = texture2D( W, vec2( atan( vQ.y, vQ.x ) * .159 + vS.z, r * .12 + vS.z ) ).r; a *= smoothstep( .12, .75, n ) * 1.15 * vC.a; float s = smoothstep( w * 1.6, 0., abs( d + w * 1.5 ) ) * vC.a * .35; gl_FragColor = vec4( vC.rgb * a, a * .5 + s ); }
  else if ( vS.x < 3.5 ) { gl_FragColor = vec4( vC.rgb * smoothstep( 1., 0., r ) * vC.a, 0. ); }
  else { float a = smoothstep( 1., .8, r ) * vC.a; gl_FragColor = vec4( vC.rgb * ( 1.1 - .5 * r ) * a, a ); } }` });
}

const DUST = [0.80, 0.78, 0.70], CLOTH = [0.74, 0.77, 0.68], OIL = [0.92, 0.50, 0.21], SOUP = [0.78, 0.13, 0.04], STEAM = [.80, .80, .79], CLOUD = [.84, .83, .80], RICEC = [0.98, 0.95, 0.88];
export class Fx {
  constructor(scene, S, { hi = true, N = hi ? 384 : 160 } = {}) {
    this.S = S; this.hi = hi; this.t = 0; this.rnd = rng(7); const H = { value: S.lights.gaze.H }; this.n = N; this.i = 0; this.at = 0; const tex = this.tex = wisp(), P3 = new THREE.Float32BufferAttribute([0, 2, 0, -1.7321, -1, 0, 1.7321, -1, 0], 3), quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', P3); return g; }; // 每一粒只用一个三角形，正好包住半径 1 的圆，圆外面不画
    { const all = this.sources(scene), fill = (g, L, A3) => { const A = [[], [], []]; for (const e of L) e.forEach((v, k) => A[k].push(...v)); ['aP', 'aQ', 'aR'].forEach((k, i) => g.setAttribute(k, new A3(new Float32Array(A[i]), 4))); return L.length; };
      const g = quad(), st = all.filter(e => e[0][3] < 0.5), dt = all.filter(e => e[0][3] > 0.5); g.instanceCount = fill(g, st, THREE.InstancedBufferAttribute); this.air = new THREE.Mesh(g, airMat(tex, hi)); this.air.material.uniforms.uH = H; this.air.name = 'fx_air';
      const d = new THREE.BufferGeometry(); fill(d, dt, THREE.BufferAttribute); d.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dt.length * 3), 3)); this.dots = new THREE.Points(d, airMat(tex, hi, true)); this.dots.material.uniforms.uH = H; this.dots.name = 'fx_dots'; this.count = [st.length, dt.length]; } // 热气一粒一个三角形；灰和火星是点，不算面
    { const g = quad(); this.B = ['bP', 'bV', 'bC', 'bS'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); for (let i = 0; i < N; i++) this.B[0].array[i * 4 + 3] = -99; g.instanceCount = N; this.bits = new THREE.Mesh(g, bitMat(tex)); this.bits.material.uniforms.uH = H; this.bits.name = 'fx_bits'; }
    for (const o of [this.air, this.dots, this.bits]) { o.frustumCulled = false; o.castShadow = o.receiveShadow = false; o.renderOrder = o === this.bits ? 8 : 7; scene.add(o); }
  }
  // 哪里冒热气。浓淡、大小按东西来：火锅最大，小茶杯一缕
  sources(scene) {
    const L = [], R = rng(28), hi = this.hi, k = hi ? 1 : 0.45, add = (n, x, y, z, w, { h = 1.2, s = 0.5, a = 0.3, v = 0.2, spread = 0, lean = 0.12 } = {}) => { n = Math.max(1, Math.round(n * k)); for (let i = 0; i < n; i++) { const b = R() * TAU, q = Math.sqrt(R()) * spread; L.push([[x + Math.cos(b) * q, y, z + Math.sin(b) * q, 0], [h * (0.75 + 0.5 * R()), w, s * (0.75 + 0.5 * R()), a * (0.75 + 0.5 * R())], [i / n + R() * 0.4 / n, R(), v * (0.8 + 0.4 * R()), lean * (R() * 2 - 0.6)]]); } };
    add(14, POT.x, POT.chim.h - 0.05, POT.z, 0.22, { h: 3.2, s: 0.62, a: 0.42, v: 0.26 }); for (let i = 0; i < 6; i++) { const b = i / 6 * TAU + 0.4; add(6, POT.x + Math.cos(b) * 3.2, POT.broth + 0.15, POT.z + Math.sin(b) * 3.2, 0.5, { h: 2.1, s: 1.0, a: 0.21, v: 0.17, spread: 1.4 }); }
    for (let i = 0; i < 5; i++) { const b = i / 5 * TAU; add(4, RICE.x + Math.cos(b) * 1.5, RICE.base + 1.35, RICE.z + Math.sin(b) * 1.5, 0.4, { h: 1.7, s: 0.8, a: 0.26, v: 0.16, spread: 0.8 }); } add(4, RICE.x, RICE.base + 2.1, RICE.z, 0.3, { h: 1.7, s: 0.75, a: 0.26, v: 0.17, spread: 0.6 });
    const V = LAYOUT.vessels, st = new Map(); for (const v of V) if (v.t === 'steamer') { const key = Math.round(v.x * 2) + ',' + Math.round(v.z * 2), o = [...st.values()].find(o => Math.hypot(o.x - v.x, o.z - v.z) < 0.5); if (!o) st.set(key, { x: v.x, z: v.z, y: v.y + v.h, r: v.r }); else if (v.y + v.h > o.y) Object.assign(o, { y: v.y + v.h, r: v.r }); }
    for (const c of LAYOUT.circles || []) void c; for (const o of st.values()) add(3, o.x, o.y - 0.05, o.z, o.r * 0.4, { h: 1.4, s: 0.55, a: 0.32, v: 0.2, spread: o.r * 0.6 });
    for (const v of V) { if (v.t === 'bowl' && v.soup) add(4, v.x, v.y + v.h * 0.75, v.z, v.r * 0.35, { h: 1.3, s: 0.5, a: 0.30, v: 0.2, spread: v.r * 0.4 }); else if (v.t === 'cup' && v.soup === 'tea' && v.y < 0.1) add(2, v.x, v.y + v.h * 0.7, v.z, 0.06, { h: 0.95, s: 0.20, a: 0.34, v: 0.27, spread: 0.08 }); else if (v.t === 'ricebowl') add(3, v.x, v.y + v.h + 0.25, v.z, 0.25, { h: 1.1, s: 0.4, a: 0.26, v: 0.2, spread: 0.3 }); else if (v.t === 'teapot') add(3, v.x + Math.sin(v.yaw) * 0, v.y + v.h * 0.98, v.z, 0.05, { h: 1.0, s: 0.24, a: 0.32, v: 0.26, spread: 0.05 }); }
    // 热菜：一盘一缕，不用每一样都冒
    const hot = LAYOUT.foods.filter(f => ['dongpo', 'shumai', 'xiaolongbao', 'charsiubao', 'hargow', 'dumpling', 'duck', 'fish', 'lobster', 'pumpkin'].includes(f.k)), used = []; for (const f of hot) { if (used.some(u => Math.hypot(u.x - f.x, u.z - f.z) < 0.9)) continue; used.push(f); add(['duck', 'fish', 'lobster', 'pumpkin'].includes(f.k) ? 4 : 2, f.x, f.y + f.s * 0.35, f.z, 0.2, { h: 1.15, s: 0.42, a: 0.27, v: 0.2, spread: 0.25 }); }
    
    // 火星：火把、火盆每处几点，桌上的蜡烛偶尔一点
    const fl = scene.getObjectByName('flames')?.geometry.attributes.a; if (fl) for (let i = 0; i < fl.count; i++) { const w = fl.getW(i); if (w < 0.02) continue; const table = Math.abs(fl.getX(i)) < 7.2 && Math.abs(fl.getZ(i)) < 40.2 && w < 0.5; if (table ? !hi || R() < 0.45 : false) continue; for (let j = 0, n = table ? 1 : hi ? 3 : 1; j < n; j++) L.push([[fl.getX(i), fl.getY(i) + w * 0.3, fl.getZ(i), 1], [table ? 0.7 : 2.4 + 2 * R(), table ? 0.12 : 0.5, table ? 0.011 : 0.05, 0], [R(), R(), table ? 0.10 + 0.05 * R() : 0.12 + 0.08 * R(), 0]]); }
    for (let i = 0; i < (hi ? 420 : 120); i++) L.push([[R(), R(), R(), 2], [0, 0, 0.010, 0.62], [R(), R(), 1, 0]]);
    return L;
  }
  // 放一粒。p 在哪，v 往哪飞，life 活几秒，c 颜色，a 多浓，s0→s1 多大，g 往下掉多快，kind 哪一种
  put(p, v, life, c, a, s0, s1, g, kind) { const i = this.i, B = this.B; this.i = (i + 1) % this.n; this.end = Math.max(this.end || 0, this.t + (p[3] || 0) + life); B[0].array.set([p[0], p[1], p[2], this.t + (p[3] || 0)], i * 4); B[1].array.set([v[0], v[1], v[2], life], i * 4); B[2].array.set([c[0], c[1], c[2], a], i * 4); B[3].array.set([s0, s1, g, kind], i * 4); for (const b of B) b.addUpdateRange(i * 4, 4), b.needsUpdate = true; }
  R(a, b) { return a + (b - a) * this.rnd(); }
  dust(p, n, { sp = 0.6, up = 0.35, dir = null, size = 0.16, a = 0.34, c = DUST, life = 0.6, r = 0.05 } = {}) { n = Math.max(1, Math.round(n * (this.hi ? 1 : 0.55))); for (let i = 0; i < n; i++) { const b = this.rnd() * TAU, q = this.R(0.4, 1); this.put([p[0] + Math.cos(b) * r, p[1] + 0.03, p[2] + Math.sin(b) * r], [(dir ? dir[0] * sp : 0) + Math.cos(b) * sp * q * (dir ? 0.45 : 1), up * this.R(0.4, 1.2), (dir ? dir[1] * sp : 0) + Math.sin(b) * sp * q * (dir ? 0.45 : 1)], life * this.R(0.7, 1.25), c, a * this.R(0.6, 1), size * 0.45, size * this.R(1.1, 1.8), -0.15, 0); } }
  radial(p, n, { sp = 3, up = 0.5, size = 0.3, a = 0.4, c = DUST, life = 0.55, r = 0.3 } = {}) { n = Math.round(n * (this.hi ? 1 : 0.6)); const b0 = this.rnd() * TAU; for (let i = 0; i < n; i++) { const b = b0 + (i + this.rnd() * 0.6) / n * TAU, q = this.R(0.75, 1.15); this.put([p[0] + Math.cos(b) * r, p[1] + 0.05, p[2] + Math.sin(b) * r], [Math.cos(b) * sp * q, up * this.R(0.5, 1.3), Math.sin(b) * sp * q], life * this.R(0.75, 1.2), c, a * this.R(0.6, 1), size * 0.5, size * this.R(1.2, 1.9), -0.1, 0); } }
  ring(p, { r0 = 0.1, r1 = 1, life = 0.6, c = DUST, a = 0.4, wait = 0 } = {}) { this.put([p[0], p[1] + 0.035, p[2], wait], [0, 0, 0], life, c, a, r0, r1, 0, 2); }
  drops(p, n, { sp = 2, up = 3, c = SOUP, size = 0.035, r = 0.1, life = 0.8, kind = 1, a = 0.95, g = 11 } = {}) { n = Math.round(n * (this.hi ? 1 : 0.6)); for (let i = 0; i < n; i++) { const b = this.rnd() * TAU, q = this.R(0.25, 1); this.put([p[0] + Math.cos(b) * r, p[1] + 0.03, p[2] + Math.sin(b) * r], [Math.cos(b) * sp * q, up * this.R(0.45, 1.1), Math.sin(b) * sp * q], life * this.R(0.6, 1.1), c, a, size * this.R(0.6, 1.5), size * 0.6, g, kind); } }
  emit(name, p, o = {}) { const f = KINDS[name]; if (f) f(this, p, { vol: 1, ...o }, this.S.g); return !!f; }
  reset() {
    this.g = null; this.i = this.end = this.sl = 0; this.bits.visible = false;
    const born = this.B[0];
    for (let i = 3; i < born.array.length; i += 4) born.array[i] = -99;
    born.clearUpdateRanges(); born.addUpdateRange(0, born.array.length); born.needsUpdate = true;
  }
  // 返程的火锅：汤眼先咕嘟冒泡，再涌上来一团大白汽，能把老鼠整个罩住。规则在 escape_traps.js 的 VENTS
  brew(t, m, dt) {
    if (Math.abs(m.z - POT.z) > 15) return;
    const hi = this.hi, N = (rate, q = rate * dt * (hi ? 1 : .5)) => Math.floor(q) + (this.rnd() < q % 1 ? 1 : 0);
    for (const v of VENTS) {
      const { soup, thick, up } = vent(v, t); if (!soup && !thick) continue;
      const at = k => { const b = this.rnd() * TAU, r = Math.sqrt(this.rnd()) * v.r * k; return [v.x + Math.cos(b) * r, POT.broth + .04, v.z + Math.sin(b) * r]; };
      if (soup > 0 && up < .3) for (let i = N(6 + 26 * soup); i--;) { const p = at(.9); this.ring(p, { r0: .05, r1: .22 + .4 * soup, life: .5, c: OIL, a: .7 }); this.drops(p, 2, { sp: .5, up: 1.2 + 1.6 * soup, size: .026, life: .4 }); }
      // 起头的几缕先冒出来；真正涌上来的是一大团，边上翻着滚
      if (up < 0) { for (let i = N(9 * soup); i--;) this.put(at(.7), [0, 2.2, 0], 1.1, STEAM, .4 * soup, .2, .6, -.6, 0); continue; }
      if (thick > .3) for (let i = N(up < .4 ? 110 : 44); i--;) { const p = at(1.2), q = this.R(.75, 1.15), h = this.rnd(); p[1] += .1 + .5 * h; this.put(p, [(p[0] - v.x) * .35, .8 + 6.2 * h * h + (up < .4 ? 2.4 : 0), (p[2] - v.z) * .35], 1.9 * q, STEAM, .56 * Math.min(1, .4 + thick), .8 * q, 1.75 * q, -.42, 0); }
      // 外圈一团一团往上翻的，看得出是一柱汽，不是一片雾
      if (thick > .3) for (let i = N(up < .4 ? 56 : 24); i--;) { const b = this.rnd() * TAU, r = v.r * this.R(.72, 1.22), q = this.R(.8, 1.2), h = this.rnd(); this.put([v.x + Math.cos(b) * r, POT.broth + .15 + .3 * h, v.z + Math.sin(b) * r], [Math.cos(b) * .5, 2.2 + 4.6 * h + (up < .4 ? 2.2 : 0), Math.sin(b) * .5], 1.45 * q, CLOUD, .74 * Math.min(1, .4 + thick), .36 * q, 1.02 * q, -.6, 0); }
      // 老鼠在汽里：脚边也绕着几缕，看得出它正躲在里头
      if (thick > .3 && Math.hypot(m.x - v.x, m.z - v.z) < v.r) for (let i = N(16); i--;) { const b = this.rnd() * TAU, r = this.R(.3, .85), q = this.R(.8, 1.2); this.put([m.x + Math.cos(b) * r, m.y + .06, m.z + Math.sin(b) * r], [Math.sin(b) * .5, this.R(.5, 1.5), -Math.cos(b) * .5], 1.1 * q, CLOUD, .7, .2 * q, .55 * q, -.4, 0); }
    }
  }
  // 猫脸就在锅边、中间隔着汽：这一道汽帘要看得见，不然像猫睁着眼看不见它
  curtain(g, dt) {
    const m = g.m; if (g.over || !(g.traps.returning?.steam?.t > 0)) return;
    for (const c of g.cats) {
      if (c.look < .4 || Math.abs(c.z - m.z) > 5 || !c.fogged(g)) continue;
      const x = c.side * (7.6 - .9 * c.look), z = c.z + c.dir * 1.2, dx = x - m.x, dz = z - m.z, L = Math.hypot(dx, dz) || 1;
      let q = 46 * dt * (this.hi ? 1 : .5); q = Math.floor(q) + (this.rnd() < q % 1 ? 1 : 0);
      while (q--) {
        const k = this.R(.75, Math.max(1, Math.min(L - 1, 3))), w = this.R(-.95, .95), h = this.rnd(), s = this.R(.8, 1.2);
        this.put([m.x + (dx * k - dz * w) / L, Math.max(POT.broth, m.y) + .1 + .9 * h, m.z + (dz * k + dx * w) / L], [0, this.R(.7, 2), 0], 1.25 * s, CLOUD, .8, .32 * s, .85 * s, -.5, 0);
      }
    }
  }
  step(g, dt) {
    this.t += dt; const m = g.m, M = this.air.material.uniforms.uM.value; M.set(m.x, m.y + 0.35, m.z); this.bits.material.uniforms.uM.value.copy(M); for (const o of [this.air, this.dots, this.bits]) o.material.uniforms.T.value = this.t; this.dots.material.uniforms.uPx.value = this.S.r.domElement.height * 0.5;
    // 一次显示可能补走好几步。上传后由渲染器清脏区。离线重放久没显示，一次传整批。
    if (this.B[0].updateRanges.length >= this.n) for (const b of this.B) {
      b.clearUpdateRanges(); b.addUpdateRange(0, b.array.length);
    }
    if (this.g !== g) { this.g = g; this.at = 0; this.on = g.world.plats.map(() => false); this.rip = 0; }
    for (; this.at < g.events.length; this.at++) { const e = g.events[this.at]; this.emit(e.name, [e.x, e.y, e.z], { vol: e.vol }); }
    // 反弹后第二次入汤的位置由鼠的动作给出，声音也读同一次接触。
    if (this.S.mv.resplash) this.emit('resplash', this.S.mv.resplash);
    // 踩上浮块：一圈油波；站在上面，每隔一会儿再荡一圈
    g.world.plats.forEach((q, i) => { if (q.on !== this.on[i]) { this.on[i] = q.on; this.emit('ripple', [q.x, POT.broth, q.z], { vol: q.on ? 1 : 0.6, k: q.s }); } else if (q.on && (this.rip -= dt) <= 0) { this.rip = 0.42; this.emit('ripple', [q.x, POT.broth, q.z], { vol: 0.45, k: q.s }); } });
    if (g.traps.returning?.steam) this.brew(g.traps.returning.steam.t, m, dt); this.curtain(g, dt);
    if (m.slide && m.mode === 'play' && !m.air && (this.sl = (this.sl || 0) - dt) <= 0) { this.sl = 0.05; const v = m.speed || 1; this.drops([m.x + m.vx / v * 0.1, m.y, m.z + m.vz / v * 0.1], 2, { c: RICEC, sp: 0.8, up: 1.4, size: 0.03, life: 0.45, kind: 4, a: 1 }); }
    this.bits.visible = this.t < this.end;
  }
}
const back = g => { const m = g.m, v = m.speed || 1; return [-m.vx / v, -m.vz / v]; }, on = g => g.m.surf === SURF.rice ? RICEC : g.m.surf === SURF.cloth ? CLOTH : DUST;
const step = (f, p, o, g) => { const s = g.m.speed; if (s < 2.3 || g.m.surf === SURF.plat) return; const b = back(g); f.dust([p[0] + b[0] * 0.18, p[1], p[2] + b[1] * 0.18], 3, { sp: 0.7, up: 0.45, dir: b, size: 0.20, a: 0.50, c: on(g), life: 0.6 }); };
export const KINDS = {
  // 直接叫的
  dust: (f, p, o) => f.dust(p, 6 * (o.k || 1), { dir: o.dir, c: o.c }), ring: (f, p, o) => f.ring(p, o), spark: (f, p, o) => f.drops(p, 10 * (o.k || 1), { c: [2.2, 1.3, 0.5], kind: 3, size: 0.03, sp: 2.2, up: 2.4, life: 0.45, g: 7 }), crumb: (f, p, o) => f.drops(p, 8 * (o.k || 1), { c: o.c || [0.85, 0.62, 0.34], kind: 4, size: 0.03, sp: 1.5, up: 2 }),
  ripple: (f, p, { vol, k = 1.2 }) => { const r = (k || 1.2) * 0.55; f.ring(p, { r0: r * 0.85, r1: r + 0.55 + 0.5 * vol, life: 0.75 + 0.3 * vol, c: OIL, a: 0.62 * vol + 0.08 }); if (vol > 0.8) { f.ring(p, { r0: r * 0.7, r1: r + 0.65, life: 0.8, c: OIL, a: 0.3, wait: 0.13 }); f.drops([p[0], p[1], p[2]], 5, { sp: 0.9, up: 1.1, size: 0.022, r, life: 0.4 }); } },
  gust: (f, p, { vol }) => { f.ring(p, { r0: 0.35, r1: 3.1 * vol, life: 0.42, c: [0.95, 0.95, 0.86], a: 0.42 }); f.radial(p, 26, { sp: 5.6 * vol, up: 1.0, size: 0.44, a: 0.62, c: CLOTH, r: 0.55, life: 0.6 }); f.drops(p, 10, { c: [0.86, 0.70, 0.44], kind: 4, size: 0.026, sp: 3.4, up: 3, r: 0.6, life: 0.6 }); },
  // game.js 的事件
  step_cloth: step, step_china: step, step_rice: (f, p, o, g) => { step(f, p, o, g); if (g.m.speed > 2.3) f.drops(p, 2, { c: RICEC, kind: 4, size: 0.026, sp: 0.8, up: 1.3, life: 0.4 }); }, step_wood: step, step_food: step,
  skid: (f, p, { vol }, g) => { const b = back(g); f.dust([p[0] - b[0] * 0.22, p[1], p[2] - b[1] * 0.22], 12, { sp: 1.7 * vol, up: 0.7, dir: [-b[0], -b[1]], size: 0.32, a: 0.66, r: 0.1, c: on(g), life: 0.7 }); }, runstart: (f, p, o, g) => { const b = back(g); f.dust([p[0] + b[0] * 0.15, p[1], p[2] + b[1] * 0.15], 8, { sp: 1.4, up: 0.55, dir: b, size: 0.27, a: 0.58, c: on(g), life: 0.6 }); },
  jump: (f, p, o, g) => { if (g.m.plat < 0) f.dust(p, 4, { sp: 0.7, up: 0.2, size: 0.15, a: 0.28, c: on(g), life: 0.45 }); }, land: (f, p, { vol }, g) => { const mine = Math.hypot(p[0] - g.m.x, p[2] - g.m.z) < 0.4; if (mine && g.m.surf === SURF.plat) return; const rice = Math.hypot(p[0] - RICE.x, p[2] - RICE.z) < RICE.mr; f.radial(p, 5 + 9 * vol, { sp: 1.1 + 1.5 * vol, up: 0.25, size: 0.18 + 0.16 * vol, a: 0.34 + 0.24 * vol, c: rice ? RICEC : CLOTH, r: mine ? 0.12 : 0.5, life: 0.5 }); if (rice) f.drops(p, 6 + 8 * vol, { c: RICEC, kind: 4, size: 0.03, sp: 1.5, up: 1.9, life: 0.55 }); },
  climb: (f, p, o, g) => f.dust(p, 2, { sp: 0.3, size: 0.12, a: 0.2, c: on(g) }), ledge: (f, p) => { f.drops([p[0], POT.broth, p[2]], 9, { sp: 1.2, up: 2.2 }); f.ring([p[0], POT.broth, p[2]], { r0: 0.1, r1: 0.9, life: 0.8, c: OIL, a: 0.6 }); }, slide: (f, p) => f.drops(p, 10, { c: RICEC, kind: 4, size: 0.03, sp: 1.4, up: 1.8 }),
  bubble: (f, p, { vol }) => { if (Math.hypot(p[0] - POT.x, p[2] - POT.z) > POT.R) return; f.ring([p[0], POT.broth, p[2]], { r0: 0.05, r1: 0.3 + 0.35 * vol, life: 0.7, c: OIL, a: 0.45 }); f.drops([p[0], POT.broth, p[2]], 2 + 3 * vol, { sp: 0.45, up: 1.7, size: 0.022, life: 0.4 }); },
  resplash: (f, p) => {
    const q = [p[0], POT.broth, p[2]];
    f.ring(q, { r0: .18, r1: 1.18, life: .56, c: OIL, a: .74 });
    // 第二下水从两肩往外扇开，让出鼠脸。低档两边各六滴，沿用同一批粒子。
    const yaw = f.S.mv.o.rotation.y;
    for (let i = 0; i < (f.hi ? 22 : 12); i++) {
      const a = yaw + (i % 2 ? 1 : -1) * f.R(1.04, 2.21);
      const x = Math.sin(a), z = Math.cos(a), v = f.R(.85, 2.18);
      f.put([q[0] + x * .21, q[1] + .035, q[2] + z * .21], [x * v, f.R(1.75, 3.8), z * v],
        .54, i % 3 ? OIL : SOUP, .9, f.R(.023, .041), .017, 12, 1);
    }
  },
  splash: (f, p) => { const q = [p[0], POT.broth, p[2]]; f.drops(q, 26, { sp: 1.95, up: 3.95, size: 0.049, r: 0.14, g: 17, life: 0.43 }); f.drops(q, 12, { sp: 0.86, up: 4.9, size: 0.04, r: 0.12, g: 19, life: 0.49, c: OIL }); for (let i = 0; i < 2; i++) f.ring(q, { r0: .12, r1: 1.3 + i * .24, life: .6 + i * .15, c: OIL, a: .54 - i * .22, wait: i * .1 }); f.dust([q[0], q[1] + 0.1, q[2]], 7, { sp: 0.5, up: 1.5, size: .33, a: .32, c: [1, 0.93, 0.86], life: .57, r: 0.2 }); },
  slap: (f, p, { vol }) => KINDS.gust(f, p, { vol }), trap_snap: (f, p) => { f.drops([p[0], p[1] + 0.05, p[2]], 12, { c: [2.4, 1.5, 0.6], kind: 3, size: 0.028, sp: 2.6, up: 2.6, life: 0.4, g: 8 }); f.radial(p, 10, { sp: 2.2, size: 0.22, a: 0.34, r: 0.35 }); f.ring(p, { r0: 0.3, r1: 1.5, life: 0.35, a: 0.35 }); },
  close: (f, p, { vol }) => { f.ring(p, { r0: 0.2, r1: 1.0 + 0.6 * vol, life: 0.35, c: [0.95, 0.95, 0.88], a: 0.45 }); f.radial(p, 8, { sp: 1.6, size: 0.16, a: 0.3, r: 0.2, life: 0.45 }); }, trap_click: (f, p) => { f.drops([p[0], p[1] + 0.04, p[2]], 4, { c: [2.2, 1.4, 0.6], kind: 3, size: 0.018, sp: 1.1, up: 1.2, life: 0.25, g: 7 }); f.dust(p, 3, { size: 0.12, a: 0.25 }); },
  basket_prop: (f, p) => f.dust(p, 4, { size: 0.16 }), basket_fall: (f, p) => { f.radial([p[0], 0, p[2]], 24, { sp: 3.4, size: 0.4, a: 0.46, r: 0.95, life: 0.7 }); f.ring([p[0], 0, p[2]], { r0: 0.95, r1: 2.6, life: 0.4, a: 0.42 }); }, ball_loose: (f, p) => f.drops([p[0] - .08, p[1] - .72, p[2] - .12], 14, { c: RICEC, kind: 4, size: 0.032, sp: 1.6, up: 1.6, r: 0.3 }), ball_roll: (f, p) => { const rice = Math.hypot(p[0] - RICE.x, p[2] - RICE.z) < RICE.mr; if (rice) f.drops([p[0], p[1] - 0.72, p[2]], 7, { c: RICEC, kind: 4, size: 0.03, sp: 1.5, up: 1.7, r: 0.2 }); else f.dust([p[0], p[1] - 0.78, p[2] + 0.3], 6, { sp: 0.9, up: 0.5, size: 0.28, a: 0.34, c: CLOTH, r: 0.25 }); }, ball_stuck: (f, p) => { f.radial([p[0], 0, p[2]], 18, { sp: 2.6, size: 0.4, a: 0.42, r: 0.5 }); f.drops([p[0], p[1], p[2] - 0.5], 10, { c: [0.92, 0.72, 0.42], kind: 4, size: 0.03, sp: 2, up: 2 }); },
  squash: (f, p, o, g) => { if (g.over?.kind !== 'soup') f.radial(p, 12, { sp: 2, size: 0.26, a: 0.4, c: CLOTH, r: 0.2 }); }, cup_off: (f, p) => f.radial(p, 8, { sp: 1.2, size: 0.2, a: 0.3, r: 0.4 }), cup_on: (f, p) => f.radial(p, 6, { sp: 0.9, size: 0.16, a: 0.24, r: 0.4 }), bonk: (f, p) => f.radial([p[0], 0, p[2]], 20, { sp: 3.6, size: 0.45, a: 0.4, r: 0.6 }),
};

export async function wire(S, { still = false } = {}) {
  const { r, scene, cam, lights, tier, tv } = S, hi = tier !== 'low', post = S.post = makePost(r, { scene, tier, still }); lights.see(S.bake, () => S.g?.world, hi ? 224 : 112); const fx = S.fx = new Fx(scene, S, { hi }); onLevel(l => { post.tier = l.tier; post.set(l.fx || {}, l.now); });
  for (const s of tv.puffs) s.p.removeFromParent(); tv.puffs.length = 0; // 老的热气贴图不用了
  const { pose, warm, step, reset } = S; S.pose = () => { pose(); const m = S.g.m; if (m.mode === 'dead') GAZE.P[3] = 0; post.near(Math.hypot(cam.position.x - m.x, cam.position.y - m.y - 0.35, cam.position.z - m.z)); };
  S.step = i => { step(i); fx.step(S.g, 1 / 60); }; S.reset = (...args) => { const g = reset(...args); fx.reset(); return g; };
  S.warm = async on => { post.quick = true; try { await post.ready; await warm(on); } finally { post.quick = false; } S.draw(); // 眼光的小图、光柱、一下就没的那批，头一次用到才备料会卡一帧：这里先各画一次
    const U = GAZE.U, b = []; U[3] = U[15] = 0.01; scene.traverse(o => { if (o.name === 'gaze_beam') { b.push(o); o.visible = true; } }); lights.gaze.draw(r, []); fx.bits.visible = true; r.render(scene, cam); U[3] = U[15] = 0; for (const o of b) o.visible = false; fx.B[0].array.fill(0); for (let i = 0; i < fx.n; i++) fx.B[0].array[i * 4 + 3] = -99; for (const a of fx.B) { a.clearUpdateRanges(); a.needsUpdate = true; }
    { const gl = r.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t = performance.now(); gl.flush(); while (f && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t < 5000) await new Promise(k => setTimeout(k, 8)); gl.deleteSync(f); } }; // 等显卡把预热的活干完，不然进了游戏头一秒会等它
}
