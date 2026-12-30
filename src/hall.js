// 宴会大厅（夜里的石头古堡）：石墙、高窄窗、盘龙石柱、黑木梁、铁烛圈、火把、旧红旗、长桌的桌腿和垂边、长凳、月光、灰尘。单位 1 = 10 厘米，桌面 y=0，地面 y=-7.5。
// 用法：const hall = await makeHall(scene, renderer, tier)  → { update(dt), sun, group, cloth, env, rim(o), dispose }
// 光一共四种，全场只有一盏真灯：
//   1 铁烛圈往下的暖光 = sun（真灯，有影子），亮处一团一团，出了桌子就暗
//   2 桌上的蜡烛、火把、灯笼：加载时算进两块立体光照图（近的管桌面，远的管整个大厅），带遮挡；着色器只读一次
//   3 月光：用公式算这一点往月亮方向能不能穿过左墙高处的窄窗
//   4 很弱的冷色底光，暗处偏蓝，不死黑
// 注意：这个文件一 import 就会改 three 的灯光代码（所有材质都吃到上面这些光），要在第一次渲染以前 import。
import { thinSurface } from './uber.js';
import * as THREE from 'three'; import { early, fetchBytes } from './pre.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as LY from './layout.js';
import { wallTex, detTex, paveTex, PATCH as PATCH0, stones as stones0, chamfer, cutter, sparse, rod, ringGeo, bracketGeo, cloth as weaveCloth, hallMat } from './hall_kit.js';
// 石头贴图里第 7、8 块的左边画着一道白棱，侧着被火一照就是一条亮线：大厅里取这两块时往右让开一点
const PATCH = PATCH0.map((q, i) => i === 6 ? [.417, q[1], .103, q[3]] : i === 7 ? [.285, q[1], .095, q[3]] : q);
const stones = (o, put) => { const g = stones0({ ...o, hall: true }, put), t = g.attributes.uv; for (let i = 0; i < t.count; i++) { const u = t.getX(i), v = 1 - t.getY(i); for (const k of [6, 7]) { const [x, y, w, h] = PATCH0[k], n = PATCH[k]; if (Math.abs(u - x) < w + 1e-3 && Math.abs(v - y) < h + 1e-3) { t.setX(i, n[0] + (u - x) / w * n[2]); break; } } } return g; };

const PLAQUE = '御膳'; // 大厅匾上的字
const STONE_K = .90, FLOOR_K = .92; // 石墙、石板地的深浅：大厅的总亮度靠这两个数守住
export const HALL = { X: 45, Z0: -87.3, Z1: 85.3, Y0: -7.5, Y1: 50, P: 24.6, C: -0.8, COLX: 26, MOON: { y: 7, r: 14 }, GATE: { y: 1, r: 10 }, LAMP: [LY.GOAL.x, 14.6, LY.GOAL.z], WIN: { w: 1.25, y0: 21, y1: 34 }, RING: { y: 12.4, r: 5, z: [24.1, -0.5, -25.1] } };
export const SUN = new THREE.Vector3(-.36, 1, -.34).normalize(); // 从桌子指向铁烛圈的光：几乎在头顶，略偏左后，影子朝镜头这边落
export const MOON = new THREE.Vector3(-1, .62, -.28).normalize(); // 从桌子指向月亮
const F = v => (+v).toFixed(5), { X: hX, Z0: hZ0, Z1: hZ1, P: hP, C: hC, WIN, RING } = HALL;
// 两块光照图的范围：最小角、尺寸
const NEAR = { o: [-8.5, -.5, -42], s: [17, 8.5, 84], n: [46, 17, 196] }, FAR = { o: [-46, -9, -89], s: [92, 60, 176], n: [40, 25, 74] }, TOP = { o: [-7.2, 0, -40.2], s: [14.4, 0, 80.4], n: [150, 836] };
const V3 = a => `vec3( ${a.map(F).join(', ')} )`;

export const GLSL_SUN = `
#ifndef HALL_SUN
#define HALL_SUN
uniform highp sampler3D hallNear, hallFar; uniform highp sampler2D hallTop; uniform vec4 hallU; float hallDyn = 1., hallCl = 0.;
// 桌上五段光色在关口渐变。只调原有入射光，蜡芯近处仍留暖色。
vec3 hallTone = vec3( 1. ); float hallRice = 0., hallJade = 0.;
vec3 hallTable( vec3 p, vec3 dye ) {
  float t = ( 1. - smoothstep( 6.5, 7., abs( p.x ) ) ) * smoothstep( -.25, .0, p.y ) * ( 1. - smoothstep( 3.3, 5.7, p.y ) );
  if ( t == 0. ) return vec3( 1. );
  float rice = smoothstep( 3., 7., -p.z ), forest = smoothstep( 16., 20., -p.z );
  // 蒸笼街的冷白留给侧光，贴布处保留青绿。
  vec3 steam = mix( vec3( .70, 1.22, 1.48 ), vec3( .76, 1.32, 3.36 ), smoothstep( .04, .48, p.y ) );
  float entry = smoothstep( -27., -21., -p.z ), pot = smoothstep( -11., -5., -p.z );
  hallJade = entry - pot;
  vec3 c = mix( vec3( .83, 1.13, 1.78 ), steam, entry );
  c = mix( c, vec3( 1.11, .89, .71 ), pot );
  // 米山的冷白反光只给米粒。麻球和鼠毛保留烛色，鼠身仍有原来的冷色轮廓。
  #ifdef HALL_RICE
  if ( HALL_RICE ) {
    hallRice = t * ( rice - forest );
    c = mix( c, vec3( .68, 1.39, 4.43 ), rice );
  } else
  #endif
  c = mix( c, vec3( 1. ), rice );
  c = mix( c, vec3( .69, 1.17, 1.69 ), forest );
  c = mix( c, mix( vec3( .64, 1.04, 1.58 ), vec3( 1.03, .94, 2.35 ), smoothstep( .04, .29, p.y ) ), smoothstep( 25., 31., -p.z ) );
  // 米山后半段到桃塔，沿用蒸笼街贴布处的烛色。只挑青色经纬，跳过团寿和回纹的金线。
  if ( p.z < -7. && p.y < .04 && dye.g > dye.r ) {
    hallJade = smoothstep( 7., 13., -p.z ) * smoothstep( 0., .06, dye.g - dye.r ) * ( 1. - smoothstep( .0, .04, p.y ) );
    c = mix( c, steam, hallJade );
  }
  // 茶杯巷贴布处也用蒸笼街的烛色，出门第一眼就是青布，不发褐。
  if ( p.z > 21. && p.y < .04 && dye.g > dye.r ) {
    float jade = smoothstep( 0., .06, dye.g - dye.r ) * ( 1. - smoothstep( .0, .04, p.y ) );
    hallJade = max( hallJade, jade );
    c = mix( c, steam, jade );
  }
  return mix( vec3( 1. ), c, t * ( 1. - smoothstep( 39., 40.5, abs( p.z ) ) ) ); }
float hallFlick( float z ) { float t = hallU.x; return 1. + .055 * sin( t * 8.1 + z * .31 ) * sin( t * 5.3 + z * .17 + 1. ) + .03 * sin( t * 17. + z * .9 ); }
float hallPool( vec3 p ) { // 铁烛圈照下来的一团团亮
  float a = .5 + .5 * cos( ( p.z - ${F(RING.z[0])} ) * ${F(2 * Math.PI / hP)} ), k = mix( .045, 1., pow( max( a, 0. ), 1.6 ) );
  k *= smoothstep( 46., 37., abs( p.z ) ) * ( 1. - smoothstep( 4.5, 17., abs( p.x ) ) ) * ( 1. - smoothstep( 8.5, 12., p.y ) ) * mix( .3, 1., smoothstep( -7.5, 0., p.y ) );
  float q = length( p.xz - vec2( ${F(LY.GOAL.x)}, ${F(LY.GOAL.z)} ) ); return k + .2 * ( 1. - smoothstep( 1.4, 5.2, q ) ) * ( 1. - smoothstep( 11., 13., p.y ) ); }
float hallMoon( vec3 p, float soft ) { // 月光：能穿过窄窗就亮；soft：边再放宽多少
  if ( p.x < ${F(-hX + .05)} || p.z > ${F(hZ1)} || p.z < ${F(hZ0)} ) return 0.;
  float t = ( p.x + ${F(hX)} ) / ${F(-MOON.x)}, y = p.y + t * ${F(MOON.y)}, z = p.z + t * ${F(MOON.z)}, w = .16 + .008 * t + soft;
  float a = abs( mod( z - ${F(hC - hP / 2)}, ${F(hP)} ) - ${F(hP / 2)} ), k = 1. - smoothstep( ${F(WIN.w)} - w, ${F(WIN.w)} + w, a );
  k *= smoothstep( ${F(WIN.y0)} - w, ${F(WIN.y0)} + w, y ) * ( 1. - smoothstep( ${F(WIN.y1)} - w * 2., ${F(WIN.y1)} + w, y ) ) * step( -38., z ) * step( z, 61. );
  return k * ( 1. - .45 * ( 1. - smoothstep( .03, .1 + w, a ) ) ); }
float hallMoon( vec3 p ) { return hallMoon( p, 0. ); }
vec4 hallVol( vec3 p, vec3 n ) { // xyz = 主方向 × 亮度，w = 月光有没有被挡
  float k = smoothstep( 8.4, 7.3, abs( p.x ) ) * smoothstep( 41.9, 40.4, abs( p.z ) ) * smoothstep( -.7, -.1, p.y ) * smoothstep( 7.9, 6.9, p.y ); vec4 a = vec4( 0. ), b = vec4( 0. );
  if ( k > 0. ) { vec3 q = p + n * .28 + vec3( .07 * sin( hallU.x * 6.1 + p.z * .8 ), 0., .07 * sin( hallU.x * 7.3 + p.x * 1.1 + 2. ) ); a = textureLod( hallNear, ( q - ${V3(NEAR.o)} ) / ${V3(NEAR.s)}, 0. ); }
  if ( k < 1. ) b = textureLod( hallFar, ( p + n * 1.2 - ${V3(FAR.o)} ) / ${V3(FAR.s)}, 0. );
  a = mix( b, a, k ); k = smoothstep( .5, .1, p.y ) * step( -.2, p.y ) * smoothstep( .3, .85, n.y ) * smoothstep( 7.15, 6.9, abs( p.x ) ) * smoothstep( 40.15, 39.9, abs( p.z ) );
  hallCl = k * smoothstep( .09, .03, p.y );
  if ( k > 0. ) a = mix( a, textureLod( hallTop, ( p.xz + .035 * vec2( sin( hallU.x * 6.1 + p.z * .8 ), sin( hallU.x * 7.3 + p.x * 1.1 + 2. ) ) - vec2( -7.2, -40.2 ) ) / vec2( 14.4, 80.4 ), 0. ), k );
  return a; }
#endif`;
export const hallUniforms = { hallNear: { value: null }, hallFar: { value: null }, hallTop: { value: null }, hallU: { value: new Float32Array(4) } }; // 按引用共享：贴图去掉 isTexture 标记、数字用 Float32Array，three 复制材质参数时就不会另存一份
const vol = n => { const t = new THREE.Data3DTexture(new Uint16Array(n[0] * n[1] * n[2] * 4), ...n); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 8; t.generateMipmaps = false; t.isTexture = false; t.needsUpdate = true; return t; };
let patched = false;
export function patchSun() {
  if (patched) return; patched = true; const C = THREE.ShaderChunk, key = 'getDirectionalLightInfo( directionalLight, directLight );', s = C.lights_fragment_begin, tail = '#if defined( RE_IndirectDiffuse )\n\tvec3 iblIrradiance', amb = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  if (!s.includes(key) || !s.includes(tail) || !s.includes(amb)) throw new Error('hall.js：three 的灯光代码变了，大厅的光插不进去');
  hallUniforms.hallNear.value = vol(NEAR.n); hallUniforms.hallFar.value = vol(FAR.n); { const t = new THREE.DataTexture(new Uint16Array(TOP.n[0] * TOP.n[1] * 4), ...TOP.n, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.isTexture = false; hallUniforms.hallTop.value = t; } for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) for (const q in hallUniforms) THREE.ShaderLib[k].uniforms[q] = { value: hallUniforms[q].value };
  { const q = 'iblIrradiance += getIBLIrradiance( geometryNormal );'; if (!C.lights_fragment_maps.includes(q)) throw new Error('hall.js：three 的环境光代码变了'); C.lights_fragment_maps = C.lights_fragment_maps.replace(q, '#ifdef NO_HALL_SUN\n\t\t' + q + '\n\t\t#else\n\t\tiblIrradiance += getIBLIrradiance( geometryNormal ) * hallU.w;\n\t\t#endif'); } // 环境贴图主要留给高光，漫反射只要一点点，不然烛影全被冲掉
  C.lights_pars_begin += `\n#ifndef NO_HALL_SUN\n${GLSL_SUN}\n#endif\n`;
  const dynS = /directLight\.color \*= (receiveShadow \? getShadow\( directionalShadowMap\[ 1 \][^;]*);/; // 会动的东西（老鼠、爪子）的影子也压住一半烛光
  C.lights_fragment_begin = s.replace(dynS, '#ifndef NO_HALL_SUN\n\t\thallDyn = $1; directLight.color *= hallDyn;\n\t\t#else\n\t\tdirectLight.color *= $1;\n\t\t#endif').replace(key, key + `
\t\t#if UNROLLED_LOOP_INDEX == 0 && ! defined( NO_HALL_SUN )
\t\t{ vec3 hq = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ); hallTone = hallTable( hq, diffuseColor.rgb ); directLight.color *= hallTone * hallPool( hq ) * hallFlick( hq.z ) * ( 1. - .42 * smoothstep( .09, .03, hq.y ) * step( -.2, hq.y ) * step( abs( hq.x ), 7.05 ) ); }
\t\t#endif`).replace(amb, amb + '\n\tirradiance += hallAmb;').replace(tail, `vec3 hallAmb = vec3( 0. );
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && ! defined( NO_HALL_SUN )
{
\tvec3 hp = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ), hn = normalize( geometryNormal * mat3( viewMatrix ) ); vec4 hv = hallVol( hp, hn ); float he = length( hv.xyz ), hsk = smoothstep( 8.3, 7.7, abs( hp.x ) ) * smoothstep( 41.2, 40.7, abs( hp.z ) ) * smoothstep( -7.35, -7., hp.y ) * smoothstep( .1, -.35, hp.y ), hm = hallMoon( hp, 1.1 * hsk ) * hv.w, hk = .3 + .7 * hallDyn;
\t#ifdef HAS_PAWS
\thk *= 1. - .7 * pawS;
\t#endif
\tfloat ht = smoothstep( 8.6, 7., abs( hp.x ) ) * smoothstep( 42., 40., abs( hp.z ) ) * step( -.4, hp.y ), ho = ht * ( 1. - hallCl ); he *= mix( .62, 1., smoothstep( -7.45, -7.2, hp.y ) ); he *= mix( 1., mix( .16, 2.3, smoothstep( .16, .85, he ) ) / ( 1. + .55 * he ), hallCl );
	// 米山背向烛圈的一面留月色，受光的米粒仍是米白。
	float night = hallRice * ( 1. - smoothstep( .45, .97, dot( hn, ${V3(SUN.toArray())} ) ) );
	if ( he > .002 ) { vec3 hc = mix( vec3( 1., .50, .18 ), vec3( 1., .73, .36 ), smoothstep( 0., 1.6, he ) ) * mix( hallTone, vec3( 1. ), smoothstep( .52, 1.45, he ) * ( 1. - .52 * night ) ) * he * hallFlick( hp.z * 3. + hp.x ) * hk; directLight.direction = normalize( ( viewMatrix * vec4( hv.xyz, 0. ) ).xyz ); directLight.color = hc * .95; directLight.visible = true; RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); hallAmb += hc * mix( .27, .12, hallCl ); if ( hallCl > 0. ) {
    // 青布最亮的反光透金绿，两侧烛光照不到的桌边也留青绿。
    float hs = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) );
    reflectedLight.directSpecular += hc * mix( vec3( 1., .74, .36 ), vec3( .54, 1., .40 ), hallJade ) * ( .24 * pow( hs, 10. ) + .055 * pow( hs, 2.5 ) ) * hallCl; } }
\tif ( hm > .004 ) { directLight.direction = normalize( ( viewMatrix * vec4( ${V3(MOON.toArray())}, 0. ) ).xyz ); directLight.color = mix( vec3( .30, .50, 1. ), vec3( .46, .56, .62 ), hsk ) * hm * hallU.y * mix( 1., .22, max( hsk, smoothstep( 8., 6.8, abs( hp.x ) ) * step( -.6, hp.y ) ) ) * mix( 1., .25, ho ); directLight.visible = true; RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); }
\thallAmb += mix( vec3( .09, .10, .14 ), vec3( .13, .22, .44 ), hn.y * .5 + .5 ) * hallU.z * mix( 1., .10 + .22 * hv.w, ht ) * mix( 1., .4, ho ) + mix( vec3( 1., .70, .42 ), vec3( .18, 1.56, 5.25 ), night ) * .17 * ho;
  hallAmb *= mix( vec3( 1. ), vec3( 1., 1.22, .55 ), hallCl * hallJade );
	{ vec2 tq = hp.xz - vec2( ${F(LY.GOAL.x)}, ${F(LY.GOAL.z)} ); float tr = length( tq ); float tw = smoothstep( .5, 3.5, hp.y ) * smoothstep( 11., 10.2, hp.y ) * smoothstep( 3.4, 2.2, tr ); if ( tw > .001 ) { // 桃塔：一束斜光；塔身上朝外的面亮、夹在两只桃子中间的面暗，才看得出一颗颗
		float pk = step( tr, 1.75 ) * step( hp.y, ${F(LY.GOAL.h + LY.GOAL.pile + .02)} ) * step( ${F(LY.GOAL.h + .03)}, hp.y ), of = dot( hn.xz, tq / max( tr, .01 ) ), tk = mix( 1., mix( .10, 1., smoothstep( .22, .88, of ) ) * mix( .45, 1., smoothstep( -.45, .25, hn.y ) ), pk ); reflectedLight.directDiffuse *= mix( 1., .55 * tk, tw ); hallAmb *= mix( 1., .6 * tk, tw );
		directLight.direction = normalize( ( viewMatrix * vec4( normalize( vec3( -.62, .60, .66 ) ), 0. ) ).xyz ); directLight.color = vec3( 1., .80, .60 ) * 2.1 * tk * tw * hallFlick( 3. ); directLight.visible = true; RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); } }
\t#ifdef HALL_RIM
\t#ifdef HALL_RIM_SOFT
\tvec3 vn = normalize( mix( normalize( vNormal ), geometryNormal, .25 ) ); // low 档的毛面粗，直接用会碎成白点
\t#else
\tvec3 vn = geometryNormal;
\t#endif
\t{ float hf = 1. - saturate( dot( vn, geometryViewDir ) ); reflectedLight.directSpecular += vec3( .42, .66, 1. ) * pow( hf, 2.6 ) * ( .35 + .65 * smoothstep( -.3, .7, vn.y - .35 * vn.x ) ) * HALL_RIM; }
\t#endif
}
#endif
` + tail);
}
patchSun();

// ───────── 小工具：噪点、贴图、盒子。castle.js 也用
const PN = 256, RND = new Float32Array(PN * PN); { let s = 20261224; for (let i = 0; i < RND.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; RND[i] = s / 4294967296; } }
export function vnoise(x, y, px = 256, py = px) { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), m = (a, n) => ((a % n) + n) % n, g = (i, j) => RND[(m(j, py) % PN) * PN + (m(i, px) % PN)]; const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
export function fbm(x, y, p = 8, o = 4) { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * p, y * p, p); t += a; a *= .5; p *= 2; } return s / t; }
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 加载时算得久的活：连着算满 24 毫秒就让一次，让浏览器画一帧，加载条才不会停住。用法：await breathe()。不用 setTimeout：页面在后台时它会被拖成一秒一次
let lastRest = 0; export const breathe = () => performance.now() - lastRest < (globalThis.__GATE ? 9 : 24) /* 大门开着时切得更碎，门口的画面才不卡 */ ? undefined : new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); lastRest = performance.now(); ok(); }; c.port2.postMessage(0); });
// f(u,v) → [r,g,b(0..1，sRGB), 高, 粗糙]；返回颜色、法线、粗糙三张，四边能接上。texSet 一口气算完；texSetA 算一会儿让一次，两个算出来一模一样
export const texSet = (...a) => { const g = texRows(...a); for (;;) { const q = g.next(); if (q.done) return q.value; } };
export const texSetA = async (...a) => { const g = texRows(...a); for (;;) { const q = g.next(); if (q.done) return q.value; const w = breathe(); if (w) await w; } };
function* texRows(N, f, { bump = 2, rough = true, aniso = 8 } = {}) {
  const c = new Uint8Array(N * N * 4), n = new Uint8Array(N * N * 4), r = rough ? new Uint8Array(N * N * 4) : null, h = new Float32Array(N * N);
  for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) { const o = f(i / N, j / N), k = j * N + i; for (let q = 0; q < 3; q++) c[k * 4 + q] = Math.max(0, Math.min(255, o[q] * 255)); c[k * 4 + 3] = 255; h[k] = o[3]; if (r) { const v = Math.max(0, Math.min(255, o[4] * 255)); r[k * 4] = 255; r[k * 4 + 1] = v; r[k * 4 + 2] = 0; r[k * 4 + 3] = 255; } }
  const B = bump * N / 256; for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) { const k = j * N + i, dx = (h[j * N + (i + 1) % N] - h[j * N + (i + N - 1) % N]) * B, dy = (h[((j + 1) % N) * N + i] - h[((j + N - 1) % N) * N + i]) * B, l = 1 / Math.hypot(dx, dy, 1); n[k * 4] = (-dx * l * .5 + .5) * 255; n[k * 4 + 1] = (-dy * l * .5 + .5) * 255; n[k * 4 + 2] = (l * .5 + .5) * 255; n[k * 4 + 3] = 255; }
  const mk = (d, srgb) => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return { map: mk(c, true), normalMap: mk(n), ...(r ? { roughnessMap: mk(r) } : {}) };
}
export function canvasTex(W, H, draw, { repeat, srgb = true, aniso = 8 } = {}) { const c = document.createElement('canvas'); c.width = W; c.height = H; draw(c.getContext('2d'), W, H); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); } return t; }
// 盒子：贴图坐标按真实尺寸铺，s = 每单位贴图走多少；col 写进顶点颜色
export function box(w, h, d, x, y, z, col, s = .12) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, long = w >= h && w >= d ? 0 : h >= d ? 1 : 2; // 木纹顺着最长的一边
  for (let i = 0; i < p.count; i++) { const P = [p.getX(i), p.getY(i), p.getZ(i)], N = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))], ax = N[0] > .5 ? [1, 2] : N[1] > .5 ? [0, 2] : [0, 1]; if (ax[1] === long) ax.reverse(); u.setXY(i, P[ax[0]] * s, P[ax[1]] * s); }
  return tint(g, col);
}
export function tint(g, col) { if (!col) return g; const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export const merge = L => { const g = mergeGeometries(L.map(q => { if (q.index) return q; const n = q.attributes.position.count; q.setIndex([...Array(n).keys()]); return q; })); if (!g) throw new Error('几何合不起来'); return g; };
export const lathe = (pts, n = 32, x = 0, y = 0, z = 0) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n); g.translate(x, y, z); return g; };
let _loader; const _raw = new Map(), raw = u => { const h = _raw.get(u); if (h) { _raw.delete(u); return h; } const p = (async () => await early(u) || fetchBytes(u))(); if (/(lantern2|brazier2)\.glb/.test(u)) _raw.set(u, p); return p; }; // 灯笼、火盆大厅和古堡都要用：只下一次
export async function lodOf(name, dir = 'place') { const a = new Uint16Array(await raw(new URL(`../assets/${dir}/high/${name}_lod.bin`, import.meta.url).href)); return (g, mir) => { const q = new THREE.BufferGeometry(), b = a.slice(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); if (mir) for (let i = 0; i < b.length; i += 3) { const t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; } q.setIndex(new THREE.BufferAttribute(b, 1)); return q; }; } // 远处的轻档：点和贴图跟原来共用，只是少画些三角形（tools/c_lod.mjs 出的清单）
export async function loadPlace(name, tier, dir = 'place') {
  _loader ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); const g = await _loader.parseAsync(await raw(new URL(`../assets/${dir}/${tier === 'low' ? 'low' : 'high'}/${name}.glb`, import.meta.url).href), ''); let m; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) m = o; }); if (!m) throw new Error('模型里没有网格：' + name);
  // 解开压缩的坐标，方便转、量、裁
  const src = m.geometry, p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv, P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), U = new Float32Array(p.count * 2), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(N, i * 3); U[i * 2] = u.getX(i); U[i * 2 + 1] = u.getY(i); }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.BufferAttribute(N, 3)); q.setAttribute('uv', new THREE.BufferAttribute(U, 2)); q.setIndex(new THREE.BufferAttribute(new Uint32Array(src.index.array), 1)); q.computeBoundingBox(); return { geometry: q, material: m.material };
}

// ───────── 把蜡烛、火把、灯笼算进光照图
const candleLights = () => LY.CANDLES.map(c => { const f = LY.flames(c), t = c.kind === 'tree'; return { x: c.x, y: f.reduce((s, q) => s + q[1], 0) / f.length + .1, z: c.z, I: t ? 6.4 : 3.9, R: t ? 1.15 : .82, cut: t ? 9.5 : 6.2, own: t ? .95 : .34 }; });
export const TORCHES = (() => { const L = []; for (const s of [-1, 1]) { L.push([s * 19, 8.5, hZ0 + 2.6, 0, -s]); L.push([s * 17, 8, hZ1 - 2.6, Math.PI, 0]); } for (let i = -3; i <= 2; i++) { const z = hC + hP / 2 + i * hP; L.push([-hX + 6.9, 9.5, z, Math.PI / 2, 0]); L.push([hX - 6.9, 9.5, z, -Math.PI / 2, 0]); } return L; })(); // x, y, z, 朝向
export const LANTERNS = [[60.7, 19.4], [38.6, 17.2], [14.0, 18.2], [-10.6, 18.6], [-41.7, 16.4], [-62.3, 19]].flatMap(([z, x], i) => [-1, 1].map(s => [s * x, 15.5 + (i % 2) * .5 - .25 * s, z, 1.1])); // x 和 z 挑过：开始页和一路玩过去，灯笼尽量不挡在龙身前面
// 交叉口的漫射光，按 (x,z,横半径,纵半径,强度) 排。每行算一次，桌面和近处共用，仍受碗底遮蔽、脚影和爪影。
const openings = [
  [-3.3, 30, 2.6, 4.9, .21], [2.05, 31, 2, 3.7, .21], [-.3, 28.3, 2.6, 2.2, .21], [-3.35, 25.9, 2.35, 2.9, .26], [.9, 24.6, 2.55, 3.25, .26],
  [0, 21.9, 3.3, 2.6, .26], [-3.32, 19.9, 2, 4.6, .39], [3.32, 20.1, 2.1, 4, .33],
  [0, 15.6, 3.8, 3.25, .28], [-3.25, 14.2, 2.1, 4.1, .40], [3.2, 13.8, 2.05, 3.75, .35], [-1.55, 11.3, 2, 2.15, .25], [2, 11.3, 1.85, 2.15, .24],
  [0, 8.2, 2.8, 2.5, .27], [-5.85, 8.2, 1.95, 2.75, .29], [4.9, 5.9, 2.1, 2.65, .29], [1.2, -4.5, 3, 3.1, .26],
  [2.1, -9, 4.45, 5.2, .50], [-4.95, -10.85, 2, 3.9, .25], [4.7, -6.35, 1.85, 2.4, .25], [2.05, -12.6, 2.55, 4.3, .41], [0, -16.4, 2.1, 4, .42], [0, -18.7, 4.5, 2.35, .31],
  [-3.4, -21.75, 2.1, 6.35, .39], [3.4, -21.75, 2.1, 6.35, .39], [-2.65, -25.4, 2.3, 2.1, .25], [1.85, -25.5, 2.3, 2.8, .32],
  [.95, -28.75, 1.9, 2.8, .21], [.65, -33.35, 3.1, 4.4, .26],
];
function passage(G, z) {
  const row = new Float32Array(G.n[0]), step = G.s[0] / row.length, left = G.o[0] + step * .5;
  for (const [x, mid, w, d, e] of openings) {
    const a = 1 - ((z - mid) / d) ** 2;
    if (a <= 0) continue;
    for (let i = 0; i < row.length; i++) {
      const f = a - ((left + i * step - x) / w) ** 2;
      if (f > 0) row[i] = Math.max(row[i], e * f * f * (3 - 2 * f));
    }
  }
  // 夹板和扳机的两边都留暗，不把亮斑铺到夹子上。
  for (const q of LY.SNAPS) if (Math.abs(z - q.z) < 1.9) for (let i = 0; i < row.length; i++) {
    const r = ((left + i * step - q.x) / .92) ** 2 + ((z - q.z) / 1.28) ** 2;
    row[i] *= Math.min(1, Math.max(0, r - 1));
  }
  return row;
}
let seen = null; // 从镜头到火苗有没有被桌上的东西挡住，光晕用
async function bakeLight(bake) { // bake：main.js 已经解好的那份高度图；没给就自己下
  const half = THREE.DataUtils.toHalfFloat, t0 = performance.now();
  // 桌上挡光的东西：直接用玩法那一路烘好的高度图（data/world.bin），格子和它一样；读不到就用器皿的圆柱代替
  let c = .1, ox = -8, oz = -42, gx = 160, gz = 840, H = null, B = null;
  try { const { unpack, inflate, AREA, CELL } = await import('./world.js'), w = bake || unpack(await inflate(await (await fetch(new URL('../data/world.bin', import.meta.url))).arrayBuffer())); if (w.key === LY.LAYOUT_KEY) { const m = 4; c = CELL * m; ox = AREA.x0; oz = AREA.z0; gx = AREA.nx / m; gz = AREA.nz / m; H = new Float32Array(gx * gz).fill(-1); B = new Float32Array(gx * gz).fill(99); for (let j = 0; j < AREA.nz; j++, await breathe()) for (let i = 0, q = j * AREA.nx, o = (j / m | 0) * gx; i < AREA.nx; i++, q++) { const k = o + (i / m | 0); if (w.top[q] > H[k]) H[k] = w.top[q]; if (w.bot[q] < B[k]) B[k] = w.bot[q]; } } } catch (e) { console.info('大厅：高度图没读到，影子用圆柱代替。' + e.message); }
  if (!H) { H = new Float32Array(gx * gz); const put = (x, z, r, top) => { for (let j = Math.max(0, Math.floor((z - r - oz) / c)); j <= Math.min(gz - 1, Math.floor((z + r - oz) / c)); j++) for (let i = Math.max(0, Math.floor((x - r - ox) / c)); i <= Math.min(gx - 1, Math.floor((x + r - ox) / c)); i++) if (Math.hypot(i * c + ox + c / 2 - x, j * c + oz + c / 2 - z) < r) H[j * gx + i] = Math.max(H[j * gx + i], top); }; for (const v of LY.LAYOUT.vessels) if (v.h > .2 && v.t !== 'lid' && v.t !== 'spoon') put(v.x, v.z, v.r * .9, v.y + v.h); put(LY.POT.x, LY.POT.z, LY.POT.R, LY.POT.H); put(LY.RICE.x, LY.RICE.z, LY.RICE.R * .8, 1.9); put(LY.GOAL.x, LY.GOAL.z, 1.3, 7); }
  // 从 (x,y,z) 到火苗，中间有没有东西挡。自己压着的那一个不算；离火苗很近的（蜡身、铜座）也不算
  const vis = (x, y, z, l, step, skip) => { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.hypot(dx, dy, dz), n = Math.ceil(d / step), near = 1 - (l.own || .3) / d; let k = 1, out = !skip; for (let s = 1; s < n; s++) { const t = s / n; if (t > near) break; const i = Math.floor((x + dx * t - ox) / c), j = Math.floor((z + dz * t - oz) / c); if (i < 0 || j < 0 || i >= gx || j >= gz) continue; const q = j * gx + i, h = H[q], ry = y + dy * t; if (!(h > .06)) { out = true; continue; } if (!out) { if (h < ry) out = true; continue; } if (B && B[q] > ry && B[q] > .45) continue; const a = (ry - h) / (.05 + t * d * .07) + .5; if (a < k) { k = a; if (k <= 0) return 0; } } return k; };
  seen = (px, py, pz, x, y, z) => { const dx = x - px, dy = y - py, dz = z - pz, d = Math.hypot(dx, dy, dz), n = Math.ceil(d / .15); let t0 = 0; if (py > 6 && y < 6) t0 = (py - 6) / (py - y); for (let s = Math.max(1, Math.floor(t0 * n)); s < n - 4; s++) { const t = s / n, i = Math.floor((px + dx * t - ox) / c), j = Math.floor((pz + dz * t - oz) / c); if (i < 0 || j < 0 || i >= gx || j >= gz) continue; const q = j * gx + i, ry = py + dy * t; if (H[q] > ry && !(B && B[q] > ry)) return 0; } return 1; };
  const t1 = performance.now(), pil = []; for (let i = -4; i <= 3; i++) for (const s of [-1, 1]) pil.push([s * HALL.COLX, hC + hP / 2 + i * hP]);
  const slab = (x, y, z, l) => { let a = 0, b = 1; for (const [o, d, lo, hi] of [[x, l.x - x, -7, 7], [y, l.y - y, -4.3, -.05], [z, l.z - z, -40, 40]]) { if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return 1; continue; } let p = (lo - o) / d, q = (hi - o) / d; if (p > q) [p, q] = [q, p]; a = Math.max(a, p); b = Math.min(b, q); if (a >= b) return 1; } return 0; };
  const col = (x, z, l) => { const dx = l.x - x, dz = l.z - z, L2 = dx * dx + dz * dz || 1e-6; let k = 1; for (const [px, pz] of pil) { const t = ((px - x) * dx + (pz - z) * dz) / L2; if (t <= .02 || t >= .98) continue; const d = Math.hypot(x + dx * t - px, z + dz * t - pz); if (Math.hypot(x - px, z - pz) < 5.2 || Math.hypot(l.x - px, l.z - pz) < 5.2) continue; k = Math.min(k, Math.min(1, Math.max(0, (d - 2.6) / 2.2))); if (!k) return 0; } return k; };
  const fill = async (G, tex, lights, occ, moon) => { const [nx, ny, nz] = G.n, D = tex.image.data; lights.sort((a, b) => a.z - b.z); for (let k = 0; k < nz; k++) { const z = G.o[2] + (k + .5) / nz * G.s[2], near = lights.filter(l => Math.abs(l.z - z) < l.cut), row = G === NEAR && passage(G, z); for (let j = 0; j < ny; j++, await breathe()) { const y = G.o[1] + (j + .5) / ny * G.s[1]; for (let i = 0; i < nx; i++) { const x = G.o[0] + (i + .5) / nx * G.s[0]; let X = 0, Y = 0, Z = 0, S = 0; for (const l of near) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.cut * l.cut) continue; const f = 1 - d2 / (l.cut * l.cut); let e = l.I / (1 + d2 / (l.R * l.R)) * f * f * (l.ring ? Math.min(1, Math.max(0, (Math.abs(x) - 5) / 9, y / 11 - .6)) : 1); if (e < .004) continue; e *= occ(x, y, z, l); if (e < .002) continue; const d = Math.sqrt(d2) || 1; X += dx / d * e; Y += dy / d * e; Z += dz / d * e; S += e; } if (row && row[i]) { const e = row[i] * Math.min(1, Math.max(0, (4 - y) * .55)); Y += e; S += e; } const m = Math.hypot(X, Y, Z), q = ((k * ny + j) * nx + i) * 4, g = m > 1e-5 ? S / m : 0; D[q] = half(X * g); D[q + 1] = half(Y * g); D[q + 2] = half(Z * g); D[q + 3] = half(moon(x, y, z)); } } } tex.needsUpdate = true; };
  const M = { x: 0, y: 0, z: 0 }, toMoon = (x, y, z, l) => { M.x = x + MOON.x * l; M.y = y + MOON.y * l; M.z = z + MOON.z * l; return M; }, lamp = { x: HALL.LAMP[0], y: HALL.LAMP[1] - 1, z: HALL.LAMP[2], I: 4.6, R: 4.6, cut: 34 };
  await fill(NEAR, hallUniforms.hallNear.value, [...candleLights(), lamp], (x, y, z, l) => l === lamp ? 1 : vis(x, y, z, l, .25, true), (x, y, z) => vis(x, Math.max(.05, y), z, toMoon(x, Math.max(.05, y), z, 9), .3, true));
  const t2 = performance.now(); await fill(FAR, hallUniforms.hallFar.value, [lamp, ...candleLights().map(l => ({ ...l, I: l.I * .45, R: 2.6, cut: 22 })), ...RING.z.map(z => ({ x: 0, y: RING.y, z, I: 3.4, R: 11, cut: 48, ring: 1 })), ...TORCHES.map(([x, y, z]) => ({ x, y: y + 1.6, z, I: 11, R: 3.8, cut: 34 })), ...[[0, -2, 53, 2.6], [0, -2, -53, 1.6], ...RING.z.flatMap(z => [[-19, 0, z, 1.1], [19, 0, z, 1.1]])].map(([x, y, z, I]) => ({ x, y, z, I, R: 9, cut: 24 })), ...LANTERNS.map(([x, y, z]) => ({ x, y, z, I: 1.2, R: 3.4, cut: 14 }))], (x, y, z, l) => slab(x, y, z, l) && col(x, z, l), (x, y, z) => slab(x, y, z, toMoon(x, y, z, 30)) && col(x, z, M));
  const t3 = performance.now(); // 桌面单独一张细的：一格不到 .1。布不挡光，从第一格就算杯碗的遮挡，免得边上漏出一圈亮缝
  { const [nx, nz] = TOP.n, D = hallUniforms.hallTop.value.image.data, Q = new Float32Array(nx * nz * 4), L = candleLights(); for (let k = 0; k < nz; k++, await breathe()) { const z = TOP.o[2] + (k + .5) / nz * TOP.s[2], near = L.filter(l => Math.abs(l.z - z) < l.cut), row = passage(TOP, z); for (let i = 0; i < nx; i++) { const x = TOP.o[0] + (i + .5) / nx * TOP.s[0]; let X = 0, Y = 0, Z = 0, S = 0; for (const l of near) { const dx = l.x - x, dy = l.y - .06, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > l.cut * l.cut) continue; const f = 1 - d2 / (l.cut * l.cut); let e = l.I / (1 + d2 / (l.R * l.R)) * f * f; if (e < .012) continue; e *= vis(x, .06, z, l, .13, false); const d = Math.sqrt(d2); X += dx / d * e; Y += dy / d * e; Z += dz / d * e; S += e; } { const dx = lamp.x - x, dy = lamp.y, dz = lamp.z - z, d2 = dx * dx + dy * dy + dz * dz, e = lamp.I / (1 + d2 / (lamp.R * lamp.R)) * Math.max(0, 1 - d2 / 1156) ** 2, d = Math.sqrt(d2); X += dx / d * e; Y += dy / d * e; Z += dz / d * e; S += e; } let ao = 0; for (const [r, w] of [[.09, .085], [.2, .055], [.36, .025]]) for (let a = 0; a < 6; a++) { const b = a * 1.0472 + r * 7, p = Math.floor((x + Math.cos(b) * r - ox) / c), o = Math.floor((z + Math.sin(b) * r - oz) / c); if (p >= 0 && o >= 0 && p < gx && o < gz && H[o * gx + p] > r * .5 + .06 && (!B || B[o * gx + p] < r * .8)) ao += w; } ao = Math.max(.25, 1 - ao); Y += row[i]; S += row[i]; const m = Math.hypot(X, Y, Z), q = (k * nx + i) * 4, g = m > 1e-5 ? S / m * ao : 0; Q[q] = X * g; Q[q + 1] = Y * g; Q[q + 2] = Z * g; Q[q + 3] = vis(x, .06, z, toMoon(x, .06, z, 7), .2, false) * ao; } }
    const R = new Float32Array(Q.length); for (const [st, n, src, dst] of [[4, nx, Q, R], [nx * 4, nz, R, Q]]) for (let k = 0; k < nz; k++, await breathe()) for (let i = 0; i < nx; i++) { const p = st === 4 ? i : k, q = (k * nx + i) * 4, a = p > 0 ? q - st : q, b = p < n - 1 ? q + st : q; for (let e = 0; e < 4; e++) dst[q + e] = src[q + e] * .4 + (src[a + e] + src[b + e]) * .3; } // 柔一遍，看不出格子
    for (let i = 0; i < Q.length; i++) D[i] = half(Q[i]); hallUniforms.hallTop.value.needsUpdate = true; }
  hallUniforms.hallU.value.set([0, 3.6, .60, .12]); return [t1 - t0, t2 - t1, t3 - t2, performance.now() - t3].map(Math.round).join(' + ');
}

// ───────── 各种面
const wood = (N) => texSetA(N, (u, v) => { const w = fbm(u + .03 * Math.sin(v * 6.283), v, 4, 3), g = vnoise(u * 96 + 6 * w, v * 6, 96, 6) * .5 + vnoise(u * 24 + 5 * w, v * 3, 24, 3) * .5, l = .66 + .3 * g + .08 * (w - .5); return [l, l * .97, l * .93, g * .16, .42 + .22 * g]; }, { bump: 1.2 });
export function fret(x, X, Y, s, col, lw) { // 一格回纹，边长 s
  x.strokeStyle = col; x.lineWidth = lw; x.lineCap = 'butt'; x.lineJoin = 'miter'; const a = s * .1, b = s * .9; x.beginPath(); x.moveTo(X, Y + b); x.lineTo(X + a, Y + b); x.lineTo(X + a, Y + a); x.lineTo(X + b * .92, Y + a); x.lineTo(X + b * .92, Y + s * .7); x.lineTo(X + s * .34, Y + s * .7); x.lineTo(X + s * .34, Y + s * .4); x.lineTo(X + s * .6, Y + s * .4); x.moveTo(X + a, Y + b); x.lineTo(X + s, Y + b); x.stroke();
}
const TEAL = '#1d857b', GOLD = '#dba94e';
export function cloud(x, X, Y, s, flip) { x.save(); x.translate(X, Y); x.scale(s * flip, s); x.beginPath(); for (const [a, b, r, d] of [[0, 0, 1, 1], [1.15, .35, .7, -1], [-1.05, .4, .62, 1]]) { for (let i = 0; i <= 40; i++) { const t = i / 40 * 4.4, q = r * (1 - t / 5.6), k = d * t + (d > 0 ? 2.4 : .7); const px = a + Math.cos(k) * q, py = b + Math.sin(k) * q; i ? x.lineTo(px, py) : x.moveTo(px, py); } } x.moveTo(-1.7, .95); x.bezierCurveTo(-.6, 1.4, .8, 1.3, 2.1, .8); x.stroke(); x.restore(); }
function topTex(N) { // 桌面：x 14 宽，z 16 一循环。暗花 + 两边金色回纹边
  return canvasTex(N, N, (x, W, H) => { const u = W / 14, v = H / 16; x.fillStyle = TEAL; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,20,30'},${.012 + .012 * RND[i]})`; const X = RND[i + 300] * W, Y = RND[i + 700] * H, r = (.4 + 1.5 * RND[i + 900]) * u; for (const o of [-H, 0, H]) { x.beginPath(); x.ellipse(X, Y + o, r, r * .7, RND[i] * 3, 0, 7); x.fill(); } }
    x.strokeStyle = 'rgba(170,235,215,.15)'; x.lineWidth = .11; x.lineCap = 'round'; for (let j = -1; j < 5; j++) for (let i = 0; i < 4; i++) { const X = (2.1 + i * 3.3 + (j & 1 ? 1.6 : 0)) * u, Y = (2 + j * 4) * v; if (X > 12.4 * u) continue; cloud(x, X, Y, .62 * u, (i + j) & 1 ? 1 : -1); }
    for (const s of [0, 1]) { const X = c => (s ? 14 - c : c) * u; x.fillStyle = 'rgba(8,60,62,.55)'; const a = X(.42), b = X(1.12); x.fillRect(Math.min(a, b), 0, Math.abs(b - a), H); x.fillStyle = GOLD; for (const [c, w] of [[.38, .05], [1.12, .07]]) x.fillRect(X(c) - w * u / 2, 0, w * u, H); for (let k = 0; k < 32; k++) fret(x, X(.77) - .25 * u, k * .5 * v, .5 * u, GOLD, .045 * u); }
  }, { repeat: [1, 5] });
}
const weave = N => { const P = 8, d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = ((Math.floor(i / P) + Math.floor(j / P)) & 1) === 0, t = Math.abs(Math.sin((o ? i : j) / P * Math.PI)), e = (.25 + .75 * t) * 255, k = (j * N + i) * 4; d.set([e, e, e, 255], k); } const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
// 沿用桌面 damask 的四瓣卷云和飘带。两排错开，左右各多画一朵接住褶子上的拼缝。
function hemClouds(x, k, u, v) {
  const head = new Path2D(`M -19 -19 C -22 -44 19 -51 22 -19 C 44 -25 58 11 27 19
    C 19 32 6 32 0 27 C -8 34 -22 29 -25 19 C -52 11 -46 -24 -19 -19 Z`);
  const tails = new Path2D(`M 11 -15 C 23 -36 31 -36 45 -33 C 66 -31 63 -53 92 -43
    C 69 -42 79 -23 58 -22 C 37 -23 49 -9 27 -6 Z
    M -15 10 C -26 21 -34 22 -49 17 C -62 12 -66 32 -83 24
    C -65 24 -73 6 -50 5 C -30 6 -41 -10 -25 -10 Z`);
  const veins = new Path2D();
  for (const [a, b, r, d, side] of [[-16, 1, 17, -.8, 1], [16, 1, 17, 3.94, -1], [0, -18, 13, 2.6, 1]]) {
    veins.moveTo(a + Math.cos(d) * r, b + Math.sin(d) * r);
    for (let i = 1; i <= 42; i++) {
      const t = d + i * .238 * side, q = r * (1 - i / 45);
      veins.lineTo(a + Math.cos(t) * q, b + Math.sin(t) * q);
    }
  }
  for (let j = 0; j < 2; j++) for (let i = -1; i <= 4; i++) {
    const small = (i + j) & 1, scale = small ? .0094 : .011;
    x.save(); x.translate((.91 + 2 * i + .93 * j) * u, (.77 + 1.09 * j + .1 * small) * v);
    x.scale(scale * u, scale * v); x.rotate(small ? -.09 : .06);
    x.lineJoin = 'round';
    for (const p of [tails, head]) {
      x.strokeStyle = k.fill('rgba(3,52,65,.23)', .32); x.lineWidth = 5; x.stroke(p);
      x.fillStyle = k.fill('rgba(70,188,205,.23)', .37); x.fill(p);
    }
    x.setLineDash([4.5, .93, 4, .81, 3.6, 1.05, 4.1, .86, 4.2, 3.7]);
    x.strokeStyle = k.fill('rgba(116,224,223,.32)', .41); x.lineWidth = 1.7;
    x.stroke(tails); x.stroke(head); x.stroke(veins); x.restore();
  }
}
function hemTex(W, H) {
  return weaveCloth(W, H, (x, _w, _h, k) => {
    const u = W / 8, v = H / 4.4, Y = q => q * v;
    x.fillStyle = k.fill('#187e99', .34); x.fillRect(0, 0, W, H);
    if (!k.h) {
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(0,30,34,0)'); g.addColorStop(1, 'rgba(0,30,34,.38)');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    hemClouds(x, k, u, v);
    x.fillStyle = k.fill('#b3241b', .48); x.fillRect(0, Y(2.62), W, Y(1.3)); x.fillStyle = k.fill('rgba(70,0,0,.28)', .44); x.fillRect(0, Y(3.6), W, Y(.8)); x.fillStyle = k.fill('rgba(30,0,0,.45)', .30); for (const y of [2.60, 2.755, 3.70, 4.0]) x.fillRect(0, Y(y), W, Y(.03));
    x.fillStyle = k.gold(1); for (const [y, h] of [[2.49, .11], [2.675, .06], [3.715, .06], [3.85, .15]]) x.fillRect(0, Y(y), W, Y(h)); for (let i = 0; i < 10; i++) { if (!k.h) fret(x, (i * .8 + .02) * u, Y(2.845), .8 * u, 'rgba(40,0,0,.55)', .13 * u); fret(x, i * .8 * u, Y(2.82), .8 * u, k.gold(1), .092 * u); } x.fillStyle = k.fill('#8e1b14', .42); x.fillRect(0, Y(4.0), W, Y(.4)); }, { bump: 1.85, weave: 'satin' });
}
function medal(N) { // 正面垂边中间的团寿：整块是另外绣好缝上去的
  return weaveCloth(N, N, (x, W, _h, k) => { const c = W / 2, r = W * .47, G = s => k.gold(s); x.translate(c, c); if (k.h) { x.fillStyle = 'rgb(60,60,60)'; x.fillRect(-c, -c, W, W); } x.fillStyle = k.fill('#a81f18', .45); x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); for (const [q, w] of [[.96, .035], [.86, .014], [.6, .02]]) { if (!k.h) { x.strokeStyle = 'rgba(40,0,0,.4)'; x.lineWidth = r * w * 2.8; x.beginPath(); x.arc(0, r * .006, r * q, 0, 7); x.stroke(); } x.strokeStyle = G(1); x.lineWidth = r * w * 2; x.beginPath(); x.arc(0, 0, r * q, 0, 7); x.stroke(); } for (let i = 0; i < 16; i++) { x.save(); x.rotate(i * Math.PI / 8); x.translate(0, -r * .73); x.strokeStyle = G(r * .055); x.lineWidth = .18; cloud(x, 0, -r * .02, r * .055, i & 1 ? 1 : -1); x.restore(); } x.font = `900 ${r * .92}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; if (!k.h) { x.fillStyle = 'rgba(40,0,0,.5)'; x.fillText('壽', r * .012, r * .035); } x.fillStyle = G(1); x.fillText('壽', 0, r * .02); x.setTransform(1, 0, 0, 1, 0, 0); /* 原点挪回左上角：不然后面压的布纹只盖住右下四分之一 */ }, { bump: 2.6, weave: 'satin', repeat: false });
}
const FONT = '"Songti SC","STSong","SimSun","Noto Serif CJK SC",serif';
function bannerTex(W, H) { // 旧红旗：褪色、烟熏、下摆烂了；云纹和团花是金线绣的，磨得断断续续
  return weaveCloth(W, H, (x, _w, _h, k) => { if (k.h) { x.fillStyle = 'rgb(86,86,86)'; x.fillRect(0, 0, W, H); } else { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3a0b09'); g.addColorStop(.35, '#7a1711'); g.addColorStop(.8, '#941f17'); g.addColorStop(1, '#54100c'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    const O = s => k.gold(s), edge = (w, a) => { x.lineWidth = w; x.strokeStyle = a; }; x.fillStyle = k.fill('rgba(30,3,3,.55)', .42); x.fillRect(0, 0, W * .055, H); x.fillRect(W * .945, 0, W * .055, H); edge(W * .022, O(1)); x.strokeRect(W * .075, -9, W * .85, H * .93); edge(W * .010, O(1)); x.strokeRect(W * .12, -9, W * .76, H * .915); x.lineCap = 'round'; for (let j = 0; j < 9; j++) { const s = W * .085, a = [x, W * (j & 1 ? .37 : .63), H * (.07 + j * .098), s, j & 1 ? 1 : -1]; if (Math.abs(j * .098 + .07 - .5) < .13) continue; if (!k.h) { edge(.42, 'rgba(30,2,2,.35)'); cloud(...a); } edge(.24, O(s)); cloud(...a); }
    x.save(); x.translate(W / 2, H * .5); x.fillStyle = k.fill('rgba(50,6,5,.8)', .40); x.beginPath(); x.arc(0, 0, W * .31, 0, 7); x.fill(); for (const [r, w] of [[.29, .024], [.245, .009], [.16, .011]]) { edge(W * w, O(1)); x.beginPath(); x.arc(0, 0, W * r, 0, 7); x.stroke(); } for (let i = 0; i < 10; i++) { x.save(); x.rotate(i * Math.PI / 5); x.translate(0, -W * .205); edge(.2, O(W * .021)); cloud(x, 0, 0, W * .021, i & 1 ? 1 : -1); x.restore(); } edge(.17, O(W * .062)); cloud(x, 0, W * .01, W * .062, 1); x.restore();
    if (!k.h) for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${i % 4 ? '14,4,3' : '150,80,50'},${.03 + .08 * RND[i + 20]})`; x.beginPath(); x.ellipse(RND[i] * W, RND[i + 200] * H, W * (.01 + .10 * RND[i + 90]), H * (.004 + .06 * RND[i + 60]), 0, 0, 7); x.fill(); } // 污渍、磨断的金线
    x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.moveTo(-5, H + 5); for (let i = 0; i <= 90; i++) { const t = i / 90; x.lineTo(t * W, H * (.985 - .035 * vnoise(t * 9, 3) - .012 * vnoise(t * 26 + 4, 7) - .006 * RND[i + 100])); } x.lineTo(W + 5, H + 5); x.fill(); x.globalCompositeOperation = 'source-over'; }, { bump: 2.2, weave: 3, repeat: false });
}

// 桃子头上的宫灯：六角，黑铁骨架，纸面透着火光。原点在灯身中间
function palaceLamp() {
  const n = 6, R = 2.1, h = 1.5, at = (i, r, y) => [Math.cos(i * Math.PI / 3 + .26) * r, y, Math.sin(i * Math.PI / 3 + .26) * r], bar = (a, b, w, c) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(w, w, A.distanceTo(B), 6); g.applyMatrix4(new THREE.Matrix4().compose(A.clone().lerp(B, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1))); return tint(g, c); }, I = '#2a1a10', O = '#c98d35', L = [];
  for (let i = 0; i < n; i++) { L.push(bar(at(i, R, -h), at(i, R, h), .1, I), bar(at(i, R, h), at(i + 1, R, h), .12, O), bar(at(i, R, -h), at(i + 1, R, -h), .12, O), bar(at(i, R * .98, h * .45), at(i + 1, R * .98, h * .45), .05, I), bar(at(i, R * 1.0, h), at(i, R * 1.55, h + .55), .12, O), bar(at(i, R * 1.55, h + .55), at(i, .35, h + 1.9), .08, I), bar(at(i, R * 1.55, h + .55), at(i, R * 1.55, h - .7), .03, '#a3281c'), tint(new THREE.SphereGeometry(.13, 6, 4).translate(...at(i, R * 1.55, h - .8)), O)); }
  const roof = new THREE.ConeGeometry(R * 1.5, 1.5, 6, 1, true).rotateY(Math.PI / 6 * 0 + 1.31).translate(0, h + 1.15, 0); L.push(tint(roof, '#5a1a12'), tint(new THREE.CylinderGeometry(.3, .5, .6, 8).translate(0, h + 2.1, 0), O), bar([0, h + 2.3, 0], [0, 40, 0], .07, I));
  // 灯底留空，三根细铜条托住红烛。内壁、顶纸共用灯纱的贴图。
  for (let i = 0; i < n; i += 2) L.push(bar(at(i, R, -h), [0, -h, 0], .047, O));
  const profile = [[0, -1.64, 3], [.08, -1.64, 4.2], [.13, -1.58, 1.5], [.19, -1.56, 3.5], [.31, -1.52, 1.8], [.36, -1.43, 2.4], [.37, -1.38, 4]]; // 烛托每一圈的半径、高度、反光
  const cup = tint(lathe(profile, 10), O), brass = cup.attributes.color;
  for (let i = 0; i < brass.count; i++) {
    const k = profile[i % profile.length][2];
    brass.setXYZ(i, brass.getX(i) * k, brass.getY(i) * k, brass.getZ(i) * k);
  }
  L.push(cup, tint(new THREE.CylinderGeometry(.22, .25, .78, 10).translate(0, -1.03, 0), '#e03b17'),
    bar([0, -.65, 0], [0, -.45, 0], .033, I));
  const paper = new THREE.CylinderGeometry(R * .97, R * .97, h * 2, 6, 1, true).rotateY(1.31);
  const inside = paper.clone(), roofPaper = new THREE.CircleGeometry(R * .97, 6, .26).rotateX(Math.PI / 2).translate(0, h, 0);
  inside.index.array.reverse();
  // 同一张贴图上方画外面的云，下四分之一画内壁和顶纸的金光。
  for (const g of [paper, inside, roofPaper]) {
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setY(i, g === paper ? .26 + .74 * u.getY(i) : .01 + .23 * u.getY(i));
  }
  return { frame: merge(L), body: merge([paper, inside, roofPaper]) };
}

// ───────── 反光用的小房间：黑屋子里一串火苗、左边几道冷窗。瓷器和漆面上的亮点从这里来
function envRoom() {
  const s = new THREE.Scene(), b = (w, h, d, c, i, x, y, z, back) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: back ? THREE.BackSide : THREE.FrontSide })); m.position.set(x, y, z); s.add(m); };
  b(90, 58, 172, '#1a2236', .5, 0, 21, 0, true); b(88, .2, 170, '#2a2420', .5, 0, -7.6, 0); b(14, .2, 80, '#1d6a5e', .5, 0, -2.2, 0);
  for (let i = -1; i <= 2; i++) b(.3, 13, 2.6, '#7fa8ff', 5, -44.6, 27.5, hC + i * hP);
  for (const z of [-18, 0, 18]) for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; b(.7, 1.5, .7, '#ffb765', 60, Math.cos(a) * 5, 12.6, z + Math.sin(a) * 5); }
  for (const [x, y, z] of [[-6, 2.5, -7], [5, 2, -9], [-5, 2, 8], [6, 2.5, 6], [0, 2, -16], [-6, 2, 15], [6, 2, 16]]) b(.35, .8, .35, '#ffb45e', 60, x, y, z);
  for (const [x, y, z] of TORCHES) b(1.6, 3, 1.6, '#ff9440', 22, x, y + 1.6, z); return s;
}

// ───────── 桌布垂边的形状
function skirt(high) {
  const hx = 7, hz = 40, r = .7, A = 2 * (hx - r), B = 2 * (hz - r), Q = Math.PI * r / 2, L = 2 * (A + B) + 4 * Q, H = 4.3;
  const at = s => { s = ((s % L) + L) % L; const seg = [[A, d => [-hx + r + d, hz, 0, 1, 0]], [Q, d => { const a = d / r; return [hx - r + Math.sin(a) * r, hz - r + Math.cos(a) * r, Math.sin(a), Math.cos(a), Math.sin(a * 2)]; }], [B, d => [hx, hz - r - d, 1, 0, 0]], [Q, d => { const a = d / r; return [hx - r + Math.cos(a) * r, -hz + r - Math.sin(a) * r, Math.cos(a), -Math.sin(a), Math.sin(a * 2)]; }], [A, d => [hx - r - d, -hz, 0, -1, 0]], [Q, d => { const a = d / r; return [-hx + r - Math.sin(a) * r, -hz + r - Math.cos(a) * r, -Math.sin(a), -Math.cos(a), Math.sin(a * 2)]; }], [B, d => [-hx, -hz + r + d, -1, 0, 0]], [Q, d => { const a = d / r; return [-hx + r - Math.cos(a) * r, hz - r + Math.sin(a) * r, -Math.cos(a), Math.sin(a), Math.sin(a * 2)]; }]]; for (const [l, f] of seg) { if (s <= l) return f(s); s -= l; } return seg[0][1](0); };
  const k1 = 2 * Math.PI * Math.round(L / 2.05) / L, k2 = 2 * Math.PI * Math.round(L / 13) / L, k3 = 2 * Math.PI * Math.round(L / 5.3) / L;
  const FO = s => { const a = k1 * s + 1.7 * Math.sin(k2 * s + 1) + .6 * Math.sin(k3 * s + 2); return [.5 + .5 * Math.sin(a), .92 + .15 * Math.sin(k3 * 1 * s + 4) + .13 * Math.sin(k2 * 3 * s + .7), .5 + .5 * Math.sin(a * 2.35 + 1)]; }; // 一道道褶子：宽窄、深浅都不一样
  const P = (s, v, out = 0) => { const [x, z, nx, nz, c] = at(s), [f, am, f2] = FO(s), e = .16, d = v * H; let o, y; if (d < e * 1.571) { const a = d / e; o = -e + Math.sin(a) * e; y = -e + Math.cos(a) * e; } else { o = 0; y = -e - (d - e * 1.571); } const q = Math.pow(v, 1.05); o += q * (.06 + am * (.46 * Math.pow(f, 1.7) + .07 * f2) + .05 * Math.sin(k3 * s)) + c * q * .9 + out; y -= c * q * .55 + q * .06 * Math.sin(k3 * s + 2); return [x + nx * o, y, z + nz * o]; };
  const grid = (s0, s1, ns, vs, out, uv, sh) => { const g = new THREE.BufferGeometry(), p = [], u = [], ix = [], co = [], m = vs.length; for (let i = 0; i <= ns; i++) for (let j = 0; j < m; j++) { const s = s0 + (s1 - s0) * i / ns; p.push(...P(s, vs[j], out)); u.push(...uv(i / ns, vs[j], j / (m - 1), s)); if (sh) { const [f, am, f2] = FO(s), k = 1 - Math.min(1, vs[j] * 5) * Math.min(1, am) * (.66 * Math.pow(1 - f, 1.6) + .12 * (1 - f2)); co.push(k, k, k); } } for (let i = 0; i < ns; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; ix.push(a, a + 1, b, b, a + 1, b + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); if (sh) g.setAttribute('color', new THREE.Float32BufferAttribute(co, 3)); g.computeVertexNormals(); if (s1 - s0 > L - .01) { const n = g.attributes.normal; for (let j = 0; j < m; j++) { const b = ns * m + j, x = n.getX(j) + n.getX(b), y = n.getY(j) + n.getY(b), z = n.getZ(j) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const i of [j, b]) n.setXYZ(i, x / l, y / l, z / l); } } return g; }; // 头尾接上：接缝两边用同一个朝向
  const ns = high ? 960 : 420, vs = high ? [0, .02, .04, .058, .14, .3, .48, .66, .84, 1] : [0, .03, .058, .3, .6, 1], rep = Math.round(L / 8);
  return { cloth: grid(0, L, ns, vs, 0, (a, v) => [a * rep, 1 - v], true), fringe: grid(0, L, ns, [1, 1.055, 1.11], 0, (a, v, j) => [a * L / 1.6, 1 - j]), medal: (() => { const g = grid(A / 2 - 1.75, A / 2 + 1.75, high ? 48 : 16, Array.from({ length: 13 }, (_, i) => .035 + i / 12 * .8), .035, (a, v, j) => [a, 1 - j]); return g; })() };
}

// 火苗：一张永远朝着镜头的片，尖上抖，外面一圈光晕。每一朵：a = 位置和高，b = 光晕的大小和亮度，vis = 看得见几成。大厅和古堡外景共用
export function flameMat(T, [f0, f1] = [230, 60], grow = .011) {
  const flameM = new THREE.ShaderMaterial({ uniforms: { T }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, vertexShader: `uniform float T; attribute vec4 a; attribute vec2 b; attribute float vis; varying float vH; varying vec2 vP; varying float vS, vG, vF, vD; void main(){ vS = fract( sin( dot( a.xz, vec2( 12.98, 78.2 ) ) ) * 4375.5 ); float R = max( b.x * ( 1. + ${F(grow)} * max( 0., length( ( viewMatrix * vec4( a.xyz, 1. ) ).xyz ) - 6. ) * step( .02, a.w ) ), a.w * .6 ); vP = position.xy * R / a.w; float vD0 = length( ( viewMatrix * vec4( a.xyz, 1. ) ).xyz ); vG = b.y; vG *= vis; vH = mix( 1., vis, smoothstep( 14., 24., vD0 ) ); vF = 1. + .16 * sin( T * ( 9. + 3. * vS ) + vS * 50. ) * sin( T * 5.3 + vS * 20. ); vec4 m = viewMatrix * vec4( a.xyz, 1. ); vD = -m.z; if ( a.w > .008 ) m.xyz *= 1. - min( .12 + a.w * .25, vD * .3 ) / vD; if ( a.w < .02 ) { vP = position.xy * 3.4; vL = 3.4; vS = -1.; } m.xy += position.xy * R; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform float T; varying float vH; varying vec2 vP; varying float vS, vG, vF, vD; void main(){ vec2 p = vP; float y = ( p.y / vF + .5 ), s = T * 3.1 + vS * 40.; p.x += ( sin( s * 2.3 + y * 5. ) * .07 + sin( s * 1.1 ) * .05 ) * y * y; float w = .30 * pow( clamp( y, 0., 1. ), .42 ) * pow( clamp( 1. - y, 0., 1. ), .72 ) * 1.35, d = abs( p.x ) / max( w, .001 ), in1 = step( 0., y ) * step( y, 1. ), f = vH * step( 0., vS ) * in1 * smoothstep( 1., .45, d ), c = vH * step( 0., vS ) * in1 * smoothstep( .75, .1, d + ( y - .3 ) * .7 );
  vec3 col = mix( vec3( 1., .42, .08 ), vec3( 1., .74, .30 ), c ) * f + vec3( .5, .42, .30 ) * c * f; col = mix( col, vec3( .10, .16, .5 ) * f, smoothstep( .16, .0, y ) * .8 );
  float r = length( vP - vec2( 0., -.05 ) ), rr = length( vP ) / vL; col += vec3( 1., .47, .15 ) * vG * vF * ( exp( -rr * 4.2 ) * .75 + exp( -r * r * 4. ) * .45 ) * smoothstep( 1., .5, rr ); gl_FragColor = vec4( col * smoothstep( ${F(f0)}, ${F(f1)}, vD ), 1. ); }`.replace('LIM', 'vL').replace('varying vec2 vP;', 'varying vec2 vP; varying float vL;') });
  flameM.vertexShader = flameM.vertexShader.replace('varying vec2 vP;', 'varying vec2 vP; varying float vL;').replace('vG = b.y;', 'vG = b.y; vL = R / a.w;');
  return flameM;
}
export function flameMesh(FL, T, fade, grow) { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2), A = (n, f, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(FL.flatMap(f)), k)); g.index = q.index; g.setAttribute('position', q.attributes.position); A('a', f => f.slice(0, 4), 4); A('b', f => f.slice(4, 6), 2); A('vis', () => [1], 1); g.instanceCount = FL.length; const m = new THREE.Mesh(g, flameMat(T, fade, grow)); m.frustumCulled = false; m.renderOrder = 7; return m; }
// 外景等模型的时候先算好大厅反光。放在开门以后做，生成整套反光会与着色器争用显卡。
export function hallReflections(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  try { return pm.fromScene(envRoom(), .008, .1, 400); }
  finally { pm.dispose(); }
}
export async function makeHall(scene, renderer, tier = 'high', { top: showTop = false, bake, reflections } = {}) {
  const hi = tier !== 'low', G = new THREE.Group(), N = hi ? 512 : 256; G.name = 'hall'; const { X, Z0, Z1, Y0, Y1, P, C, COLX } = HALL, len = Z1 - Z0, midZ = (Z0 + Z1) / 2, tm0 = performance.now(), got = Promise.all([wallTex(tier), detTex(tier), paveTex(tier), loadPlace('dragonpillar2', tier), loadPlace('brazier2', tier), loadPlace('lantern2', tier), hi ? lodOf('dragonpillar2') : null]), bakeMs = await bakeLight(bake), [WT, det, PV, pil, bra, lan, pilF] = await got;
  const add = (g, m, o = {}) => { const k = new THREE.Mesh(g, m); k.receiveShadow = !!o.rs; k.castShadow = !!o.cs; if (o.name) k.name = o.name; k.matrixAutoUpdate = !!o.move; k.updateMatrix(); G.add(k); return k; };
  const inst = (g, m, L, o = {}) => { const k = new THREE.InstancedMesh(g, m, L.length); L.forEach((q, i) => k.setMatrixAt(i, q)); k.castShadow = !!o.cs; k.receiveShadow = !!o.rs; k.computeBoundingSphere(); k.name = o.name || ''; G.add(k); return k; }, M4 = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
  // 一样东西摆很多个：不在画面里的不画；给了 lod（几何、材质、多远）的，远处的换轻的那份
  // 玩到一半降到低档：SLIM 里一样样换轻的，一格只换一样，不卡（由下面 moonpaper 的 userData.lite 叫起来，见 stage.js 的 S.slim）
  const SLIM = [], swap = (k, g) => { const o = k.geometry; k.geometry = g; o.dispose(); }, cutM = L => { const c = hi && cutter(L), g = merge(L); if (c) SLIM.push(() => c(g)); return g; }, slim = async () => { await new Promise(r => setTimeout(r, 600)); /* 桌上的东西也在这时候换，错开 */ for (const f of SLIM.splice(0)) { await new Promise(r => setTimeout(r, 40)); try { await f(); } catch (e) { console.warn('大厅有一样没换成低档：' + e.message); } } };
  const LIVE = [], FR = new THREE.Frustum(), FM = new THREE.Matrix4(), CP = new THREE.Vector3(), live = (g, m, L, o = {}) => { const k = inst(g, m, L, o), q = o.lod && inst(o.lod[0], o.lod[1], L, o); g.computeBoundingBox(); for (const e of [k, q]) if (e) e.frustumCulled = false; LIVE.push({ k, q, d: o.lod?.[2], L, B: L.map(q => g.boundingBox.clone().applyMatrix4(q)), P: L.map(q => new THREE.Vector3().setFromMatrixPosition(q)), on: -1, far: -1 }); return k; };
  // 从巷子看进来，柱、灯、火盆要穿过月洞门才看得见。用包围盒在门洞
  // 平面上的外接矩形，在石墙内沿再留半个单位，物体经过门边时不会闪掉。
  const gateZ = Z1 + .4, gateR2 = (HALL.GATE.r + .5) ** 2;
  const blocked = ({ min, max }) => {
    if (max.z >= gateZ) return false;
    const a = (CP.z - gateZ) / (CP.z - min.z), b = (CP.z - gateZ) / (CP.z - max.z);
    const dx = Math.max(0, CP.x + (min.x - CP.x) * (min.x < CP.x ? b : a), -CP.x - (max.x - CP.x) * (max.x > CP.x ? b : a));
    const y = CP.y - HALL.GATE.y;
    const dy = Math.max(0, y + (min.y - CP.y) * (min.y < CP.y ? b : a), -y - (max.y - CP.y) * (max.y > CP.y ? b : a));
    return dx * dx + dy * dy > gateR2;
  };
  const liveUp = cam => { FR.setFromProjectionMatrix(FM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); CP.setFromMatrixPosition(cam.matrixWorld); for (const e of LIVE) { let on = 0, far = 0; e.B.forEach((s, i) => { if (!FR.intersectsBox(s) || (!hi && CP.z > 90 && CP.z < 170 && blocked(s))) return; const b = 1 << i; if (e.q && Math.hypot(CP.x - e.P[i].x, CP.z - e.P[i].z) > e.d + (e.far > 0 && e.far & b ? -1.5 : 1.5)) far |= b; else on |= b; }); if (on === e.on && far === e.far) continue; e.on = on; e.far = far; for (const [k, bits] of [[e.k, on], [e.q, far]]) if (k) { let n = 0; e.L.forEach((q, i) => { if (bits >> i & 1) k.setMatrixAt(n++, q); }); k.count = n; k.instanceMatrix.needsUpdate = true; } } };
  // 光
  const rt = reflections || hallReflections(renderer); scene.environment = rt.texture; scene.environmentIntensity = .44; scene.background = new THREE.Color('#05070c'); scene.fog = new THREE.Fog('#0a0f1c', 45, 260);
  await breathe();
  const sun = new THREE.DirectionalLight('#ffc27c', 6.4); sun.position.copy(SUN).multiplyScalar(50); sun.target.position.set(0, 0, 0); sun.castShadow = true; const sh = sun.shadow; sh.mapSize.set(hi ? 4096 : 2048, hi ? 1024 : 512); sh.radius = 3.6; sh.bias = -.0005; sh.normalBias = .022; sh.camera.up.set(1, 0, 0); Object.assign(sh.camera, { left: -44, right: 44, top: 11, bottom: -11, near: 25, far: 75 }); sh.camera.updateProjectionMatrix(); G.add(sun, sun.target);

  const T = { value: 0 }, wd = await wood(N), UN = { uDet: { value: det }, uT: T }, hm = (m, o) => hallMat(m, { ...o, uni: { ...UN, ...o.uni } }), K = 1 / 24;
  // 旧木头：顺着木纹一条条深浅，下半截脏
  const woodM = hm(new THREE.MeshStandardMaterial({ ...wd, vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(.9, .9) }), { key: 'wood', pre: 'vec4 w2 = texture2D( uDet, vMapUv * vec2( 2.6, .55 ) ), w3 = texture2D( uDet, vMapUv * vec2( .6, .27 ) + .4 ); diffuseColor.rgb *= ( .35 + 1.3 * w2.a ) * ( .55 + .9 * w3.a ) * mix( .5, 1., smoothstep( -7.5, -5.2, rq.y ) );', nrm: 'normal = normalize( normal + ( viewMatrix * vec4( w2.x - .5, w2.y - .5, w2.y - .5, 0. ) ).xyz * .8 );', rgh: 'roughnessFactor = clamp( roughnessFactor + ( .5 - w2.a ) * .5, .25, 1. );' });
  const goldM = new THREE.MeshStandardMaterial({ color: '#8a6428', metalness: .85, roughness: .46 });
  // 铁：锤打的坑、锈
  const ironM = hm(new THREE.MeshStandardMaterial({ color: '#2b2723', metalness: .55, roughness: .56 }), { key: 'iron', pre: 'vec4 md = texture2D( uDet, ( rq.xy + rq.zz * vec2( .8, .3 ) ) * .16 ); float mp = texture2D( uDet, ( rq.xy + rq.zz ) * .037 + .3 ).a; diffuseColor.rgb *= ( .35 + 1.25 * md.a ) * mix( vec3( .60, .64, .62 ), vec3( 1.5, 1.02, .74 ), smoothstep( .44, .64, mp ) );', nrm: 'normal = normalize( normal + ( viewMatrix * vec4( md.x - .5, md.y - .5, md.x - .5, 0. ) ).xyz * .9 );', rgh: 'roughnessFactor = clamp( roughnessFactor + ( .5 - md.a ) * .7 + .25 * smoothstep( .44, .64, mp ), .25, 1. );' });
  // 石头：和巷子同一套贴图、同一种砌法。水痕从上往下流，火把上方熏黑，越往下越潮越深
  const stoneM = hm(new THREE.MeshStandardMaterial({ ...WT, roughnessMap: WT.normalMap, vertexColors: true, roughness: 1.75, envMapIntensity: .5 }), { key: 'stone', dull: '.6', pre: `diffuseColor.rgb = max( diffuseColor.rgb, 0. ); vec3 rn = abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ) ); vec2 ru = rn.y > .75 ? rq.xz : vec2( rq.x + rq.z, rq.y ); vec4 rd = texture2D( uDet, ru * .17 ), r2 = texture2D( uDet, ru.yx * .73 + .37 ); { float n2 = 1. - smoothstep( 25., 110., length( vViewPosition ) ); rd = vec4( rd.xy + ( r2.xy - .5 ) * n2 * .85, 0., rd.a + ( r2.a - .5 ) * n2 * .55 ); }
{ float g = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ), h = rq.z + rq.x, st = texture2D( uDet, vec2( h * .013, rq.y * .0031 + h * .001 ) ).a, s2 = texture2D( uDet, vec2( h * .043 + .4, rq.y * .006 ) ).a; diffuseColor.rgb = mix( vec3( g ), diffuseColor.rgb, .55 ) * vec3( .90, .85, .79 ) * ${F(STONE_K)} * mix( .76, 1., smoothstep( -84., -46., rq.z ) ) * ( .35 + 1.3 * rd.a ) * mix( 1., smoothstep( .22, .62, st * .6 + s2 * .4 ) * .75 + .42, step( rn.y, .75 ) ) * mix( .6, 1., smoothstep( -7.5, 1., rq.y ) );
if ( rq.z < ${F(Z0 + 3.6)} ) diffuseColor.rgb *= mix( .16, 1., smoothstep( 8., 21., length( rq.xy - vec2( 0., 8. ) ) ) );
if ( abs( rq.x ) > 38. ) { float d = abs( mod( rq.z - ${F(C)}, ${F(P)} ) - ${F(P / 2)} ), y = rq.y - 11.5; diffuseColor.rgb *= 1. - .74 * smoothstep( 0., 3., y ) * smoothstep( 24., 4., y ) * smoothstep( 1.8 + y * .14, .2, d + 5. * ( rd.a - .5 ) ); } }`,
    nrm: '{ vec2 dn = ( rd.xy - .5 ) * 2.; normal = normalize( normal + ( viewMatrix * vec4( rn.y > .75 ? vec3( dn.x, 0., dn.y ) : rn.x > rn.z ? vec3( 0., dn.y, dn.x ) : vec3( dn, 0. ), 0. ) ).xyz ); }' });
  const uvS = (g, k = K) => { g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)); u[i * 2] = (a > .6 ? p.getZ(i) : p.getX(i)) * k; u[i * 2 + 1] = (b > .6 ? p.getZ(i) : p.getY(i)) * k; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; }, SB = (w, h, d, x, y, z, c = '#ffffff') => tint(uvS(new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed()), c);
  await breathe();
  // 地
  const fl = new THREE.PlaneGeometry(X * 2, len); fl.rotateX(-Math.PI / 2); fl.translate(0, Y0, midZ); { const u = fl.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * X * 2 / 26, u.getY(i) * len / 26); } { const u = fl.attributes.uv, p = fl.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) / 21, p.getZ(i) / 26); } // 石板和桥面同一张：每块自己歪一点，角磕掉。常走的地方磨得发亮，墙根潮
  add(fl, hm(new THREE.MeshStandardMaterial({ ...PV, roughness: 1, envMapIntensity: 1.2, normalScale: new THREE.Vector2(.7, .7) }), { key: 'floor', fs: 'float hallJ = 0.;', post: '{ float l = dot( outgoingLight, vec3( .3, .5, .2 ) ); outgoingLight = mix( outgoingLight, ( l / ( 1. + l * 16. ) + .0044 ) * vec3( 1.42, .98, .66 ), hallJ ); }', pre: `vec4 fd = texture2D( uDet, rq.xz * .13 ); float pw = texture2D( uDet, rq.xz * .0113 + .31 ).a * .6 + texture2D( uDet, rq.xz * .034 ).a * .4, damp = smoothstep( .44, .62, pw + .12 * smoothstep( 26., 42., abs( rq.x ) ) ), wear = exp( -pow( ( abs( rq.x ) - 15.5 ) / 5., 2. ) ); diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( .333 ) ) ), diffuseColor.rgb, .7 ) * vec3( 1.06, 1., .92 ) * ${F(FLOOR_K * 1.5)} * ( .5 + 1. * fd.a ) * mix( 1., 1.2, wear ) * mix( 1., .62, damp );`, nrm: '{ vec3 fu = normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ); hallJ = max( smoothstep( .965, .80, dot( normal, fu ) ), smoothstep( .034, .010, diffuseColor.g ) ); roughnessFactor = mix( roughnessFactor, 1., hallJ ); } /* 石板的缝和缝边：深灰褐，不接天光的青 */ { vec2 dn = ( fd.xy - .5 ) * 1.2; normal = normalize( normal + ( viewMatrix * vec4( dn.x, 0., dn.y, 0. ) ).xyz ); }', rgh: 'roughnessFactor = mix( mix( roughnessFactor, .52, wear * .75 ), .34, damp * .8 );' }), { rs: true, name: 'floor' });
  const blob = canvasTex(128, 128, (x, W) => { const im = x.createImageData(W, W); for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = Math.abs(i / (W - 1) * 2 - 1), b = Math.abs(j / (W - 1) * 2 - 1), f = t => 1 - Math.pow(Math.min(1, Math.max(0, (t - .45) / .55)), .8), v = f(a) * f(b); im.data[(j * W + i) * 4 + 3] = 215 * v * v; } x.putImageData(im, 0, 0); }, { srgb: false }), blobM = new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, color: '#020203', polygonOffset: true, polygonOffsetFactor: -2 }), bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
  const colZ = []; for (let i = -4; i <= 3; i++) { const z = C + P / 2 + i * P; if (z > Z0 + 5 && z < Z1 - 5) colZ.push(z); }
  inst(bg, blobM, [M4(0, Y0 + .02, 0, 0, [30, 1, 98]), ...colZ.flatMap(z => [-1, 1].map(s => M4(s * COLX, Y0 + .03, z, 0, [17, 1, 17])))]).renderOrder = 1;

  await breathe();
  // 墙：一块块有厚薄的石头砌的（和巷子同一种）。左墙高处四个窄窗，窗洞往里收。STN：按前后分成几段，看不见的段不画；ST：石头后面垫的平墙，只在窗洞、门洞里露出来
  const ST = [], W = [], winZ = [-1, 0, 1, 2].map(i => C + i * P), STN = [[], [], [], [], []], zi = z => z < -38 ? 0 : z < 12 ? 1 : 2, ns = hi ? [5, 3] : [3, 3], nl = [3, 3], RB = rng(31), CB = new THREE.Color();
  const blk = (A, w, h, d, x, y, z, k = 1) => { const t = (.60 + .5 * RB()) * k, u = (RB() - .5) * .09; A.push(chamfer(w, h, d, x + (RB() - .5) * .07, y, z + (RB() - .5) * .07, { b: hi ? .2 : 0, patch: PATCH[Math.floor(RB() * PATCH.length)], col: CB.setRGB(t * (1 + u), t, t * (1 - u)) })); }, run = (a, b, l0, l1, f) => { let x = a; while (x < b - .01) { let w = l0 + (l1 - l0) * RB(); if (b - x - w < l0 * .6) w = b - x; f(x + w / 2, w - .05); x += w; } };
  { const sp = new THREE.Shape(); sp.moveTo(Z0, Y0); sp.lineTo(Z1, Y0); sp.lineTo(Z1, Y1 + 2); sp.lineTo(Z0, Y1 + 2); sp.closePath(); for (const z of winZ) { const w = WIN.w + 1.1, h = new THREE.Path(); h.moveTo(z - w, WIN.y0 - 1); h.lineTo(z - w, WIN.y1); h.absarc(z, WIN.y1, w, Math.PI, 0, true); h.lineTo(z + w, WIN.y0 - 1); h.closePath(); sp.holes.push(h); } const g = new THREE.ExtrudeGeometry(sp, { depth: 4, bevelEnabled: false, curveSegments: 10 }); g.rotateY(-Math.PI / 2); g.translate(-X - .4, 0, 0); ST.push(tint(uvS(g), '#a8a29a')); }
  { const g = new THREE.PlaneGeometry(len, Y1 - Y0 + 2); g.rotateY(-Math.PI / 2); g.translate(X + .4, (Y0 + Y1 + 2) / 2, midZ); ST.push(tint(uvS(g.toNonIndexed()), '#a8a29a')); }
  const pz = [Z0 + .5, ...colZ], ww = WIN.w + 1.55, wr = WIN.w + 1.9;
  for (const s of [-1, 1]) { const at = (z0, o = 0) => (u, v, d) => [s * (X - o - d), v, z0 + u];
    pz.forEach((z, i) => { const A = STN[zi(z)], b0 = z + 3.1, b1 = i + 1 < pz.length ? pz[i + 1] - 3.1 : Z1, B = STN[zi((b0 + b1) / 2)], zw = s < 0 ? winZ.find(q => q > b0 && q < b1) : undefined, sd = 100 * i + (s > 0 ? 50 : 0);
      // 两根扶壁柱中间：墙脚、下半截、腰线、上半截（左边的要让开窗洞）
      B.push(stones({ rim: -.05, soft: .3, u: [0, b1 - b0], v: [Y0, Y0 + 5.2], h: [2.4, 2.8], l: [4.5, 9], seed: sd + 1, n: nl, dep: .5 }, at(b0, 1.4)), stones({ rim: -.05, soft: .3, u: [0, b1 - b0], v: [Y0 + 6.3, 17], h: [2.4, 3.5], l: [3.8, 8], seed: sd + 2, n: ns, dep: .5 }, at(b0)));
      const up = (u0, u1, e, n) => { const hole = e ? (u, v) => v < WIN.y1 ? Math.abs(b0 + u - zw) < ww : Math.hypot(b0 + u - zw, v - WIN.y1) < wr : undefined; B.push(stones({ rim: -.05, soft: .3, u: [u0, u1], v: [18.2, 38], h: [2.5, 3.7], l: [3.8, 8], seed: sd + n, n: nl, dep: .5, hole }, (u, v, d) => { let z = b0 + u; if (hole?.(u, v)) { const q = z - zw; if (v < WIN.y1) z = zw + e * ww; else { const r = Math.hypot(q, v - WIN.y1) || 1; z = zw + q / r * wr; v = WIN.y1 + (v - WIN.y1) / r * wr; } } return [s * (X - d), v, z]; })); }; if (zw === undefined) up(0, b1 - b0, 0, 3); else { up(0, zw - b0, -1, 3); up(zw - b0, b1 - b0, 1, 7); } // 有窗的一段分左右两半砌，石头不会横跨窗洞
      run(b0, b1, 5, 8.5, (c, w) => blk(B, 2.5, 1.3, w, s * (X - 1.05), Y0 + 5.75, c, 1.05)); run(b0, b1, 5, 8.5, (c, w) => blk(B, 1.9, 1.4, w, s * (X - .75), 17.6, c, 1.05));
      if (zw !== undefined) { blk(B, 2.6, 1.5, 6.6, -X + .5, 19.2, zw, 1.05); for (const e of [-1, 1]) run(19.9, WIN.y1, 1.9, 2.7, (y, h) => { const w = 1.0 + .75 * RB(); blk(B, 1.5, h, w, -X + .1, y, zw + e * (WIN.w + 1.05 + w / 2)); }); B.push(stones({ rim: -.05, soft: .3, u: [0, Math.PI], v: [0, 1.75], h: [1.75, 1.76], l: [Math.PI / 9 * .92, Math.PI / 9 * 1.08], seed: sd + 9, n: nl, b: [.05, .2], dep: .5, one: true }, (a, r, d) => [-X + .55 + d, WIN.y1 + Math.sin(a) * (WIN.w + 1.05 + r), zw - Math.cos(a) * (WIN.w + 1.05 + r)])); }
      // 扶壁柱：正面和两个侧面都砌，墩子和柱头是整块的
      A.push(stones({ rim: -.05, soft: .3, u: [0, 6.4], v: [Y0 + 6.6, 35.3], h: [2.3, 3.4], l: [2.6, 6.4], seed: sd + 4, n: ns, dep: .42 }, at(z - 3.2, 4.4))); for (const e of [-1, 1]) if (z + e * 3.2 > Z0) A.push(stones({ rim: -.05, soft: .3, u: [0, 4.5], v: [Y0 + 6.6, 35.3], h: [2.3, 3.4], l: [2.3, 4.5], seed: sd + 5 + e, n: nl, dep: .42 }, (u, v, d) => [s * (X - u), v, z + e * (3.2 + d)]));
      run(z - 4, z + 4, 2.4, 4.2, (c, w) => blk(A, 6, 2.7, w, s * (X - 2.6), Y0 + 1.35, c, .95)); run(z - 4, z + 4, 2.6, 4.4, (c, w) => blk(A, 5.9, 2.7, w, s * (X - 2.6), Y0 + 4.05, c)); run(z - 4.2, z + 4.2, 3.6, 4.8, (c, w) => blk(A, 6.5, 1.4, w, s * (X - 2.65), Y0 + 6.05, c, 1.1)); run(z - 3.8, z + 3.8, 3.4, 4.2, (c, w) => blk(A, 5.7, 1.6, w, s * (X - 2.6), 36, c)); }); }
  await breathe();
  // 远墙、门洞那面墙：洞边的石头切成弧的，外面再砌一圈券石
  const wallHole = (z, y, r, thick, dir) => { const sp = new THREE.Shape(); sp.moveTo(-X, Y0); sp.lineTo(X, Y0); sp.lineTo(X, Y1 + 2); sp.lineTo(-X, Y1 + 2); sp.closePath(); const h = new THREE.Path(), a0 = Math.asin(Math.max(-1, (Y0 - y) / r)); if (y - r < Y0) { const n = 72; for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI - 2 * a0) * i / n, px = Math.cos(a) * r, py = y + Math.sin(a) * r + (i === 0 || i === n ? .001 : 0); i ? h.lineTo(px, py) : h.moveTo(px, py); } } else h.absarc(0, y, r, 0, Math.PI * 2, true); sp.holes.push(h); const g = new THREE.ExtrudeGeometry(sp, { depth: thick, bevelEnabled: false, curveSegments: 72 }); g.translate(0, 0, dir > 0 ? z : z - thick); return tint(uvS(g), '#a8a29a'); };
  const NI = { y: 8, r: 13.2 }; ST.push(wallHole(Z0 - .4, NI.y, NI.r, 3.6, -1), wallHole(Z1 + .4, HALL.GATE.y, HALL.GATE.r, 2.6, 1));
  const cutWall = (A, z, dir, v0, y, r, seed) => { const hole = (u, v) => Math.hypot(u - X, v - y) < r; A.push(stones({ rim: -.05, soft: .3, u: [0, X * 2], v: [v0, 38], h: [2.5, 3.7], l: [3.8, 8.5], seed, n: ns, dep: .5, hole }, (u, v, d) => { let x = u - X; if (hole(u, v)) { const q = Math.hypot(x, v - y) || 1; x *= r / q; v = y + (v - y) * r / q; } return [x, v, z + dir * d]; })); };
  cutWall(STN[3], Z0, 1, Y0 + 4.2, NI.y, NI.r + 1.4, 71); cutWall(STN[4], Z1, -1, Y0, HALL.GATE.y, HALL.GATE.r + 1.3, 72);
  const arch = (A, z, dir, y, r, w, a0, a1, n, seed) => { const da = (a1 - a0) / n; A.push(stones({ rim: -.05, soft: .3, u: [0, a1 - a0], v: [0, w], h: [w, w + .01], l: [da * .9, da * 1.1], seed, n: hi ? [4, 4] : [3, 3], b: [.2 / r, .22], dep: .5, one: true }, (a, q, d) => [-Math.cos(a0 + a) * (r + q), y + Math.sin(a0 + a) * (r + q), z + dir * d])); const m = 72, p = [], ix = []; for (let i = 0; i <= m; i++) { const a = a0 + (a1 - a0) * i / m; for (const d of [.2, -1.6]) p.push(Math.cos(a) * (r + .06), y + Math.sin(a) * (r + .06), z + dir * d); if (i < m) ix.push(...(dir > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]).map(q => i * 2 + q)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2).fill(.42), 2)); A.push(tint(g, '#8a857e')); };
  arch(STN[3], Z0 + 1.0, 1, NI.y, NI.r - .1, 2.1, 0, Math.PI * 2, 34, 81); { const a = Math.asin((Y0 - HALL.GATE.y) / HALL.GATE.r); arch(STN[4], Z1 - .6, -1, HALL.GATE.y, HALL.GATE.r - .05, 2.1, a, Math.PI - a, 19, 82); }
  const ring = (z, y, r, w, d, a0 = 0, a1 = Math.PI * 2, n = 96, pr = [[r - .1, d], [r + w * .2, d + .25], [r + w, d], [r + w, 0], [r - .1, 0]]) => { const g = new THREE.BufferGeometry(), p = [], ix = [], m = pr.length; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; for (const [q, h] of pr) p.push(Math.cos(a) * q, y + Math.sin(a) * q, z + h); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m, c = a + m, e = b + m; ix.push(a, c, b, b, c, e); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  // 桃子身后：一扇关着的木格月亮门，和巷子尽头那扇同一套花格（方格、隔一格一个菱形、两道圆圈、中间一朵八瓣），放大到这个门洞。木头是真有厚薄的，后面糊着旧纸，透一点很暗的光
  { const k = NI.r / HALL.GATE.r, u = 1.6 * k, zf = Z0 + .15, R = NI.r - .55, r0 = 3.6 * k, n = hi ? 96 : 56, D = '#4a2816', E = '#371c10', V = [], put = (g, c) => V.push(tint(g, c)), bar = (w, h, d, x, y, z, c, o) => V.push(chamfer(w, h, d, x, NI.y + y, z, { b: hi ? .07 : 0, col: c, off: x * .37 + y * .23, ...o }));
    for (let i = -6; i <= 6; i++) { const c = i * u, a = Math.sqrt(Math.max(0, R * R - c * c)), b = Math.abs(c) < r0 ? Math.sqrt(r0 * r0 - c * c) : 0; if (a < .8) continue; for (const [p, q] of b ? [[-a, -b], [b, a]] : [[-a, a]]) { if (i) bar(.30, q - p, .42, c, (p + q) / 2, zf, D); bar(q - p, .30, .36, (p + q) / 2, c, zf - .02, D); } }
    for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) { const x = (i + .5) * u, y = (j + .5) * u, r = Math.hypot(x, y); if (!((i + j) & 1) || r > R - .5 || r < r0 + .3) continue; bar(.80, .80, .30, x, y, zf - .03, E, { rz: Math.PI / 4 }); if (hi) { bar(u - .3, .11, .16, x, y, zf - .1, E); bar(.11, u - .3, .16, x, y, zf - .1, E); for (const g of V.slice(-2)) g.userData.cut = 'x'; } }
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (i & 3 || i === 0 || i === 4) { const g = chamfer(2.2 * k, .34, .34, 2.4 * k, 0, 0, { b: hi ? .07 : 0, off: i }); g.rotateZ(a); g.translate(0, NI.y, zf); put(g, D); } }
    for (const [r, w, d, c] of [[1.3 * k - .2, .4, .34, D], [r0 - .33, .66, .42, D], [7.2 * k - .33, .66, .42, D], [NI.r - .95, 1.2, .62, E]]) put(uvS(ring(zf - .25, NI.y, r, w, d, 0, Math.PI * 2, n, [[r, d], [r + w, d], [r + w, 0], [r, 0]]).toNonIndexed(), .12), c);
    for (const e of [-1, 1]) bar(.66, 2 * NI.r - 1.4, .6, e * .37, 0, zf + .04, E); add(cutM(V), woodM, { name: 'moongate' });
    const N = hi ? 512 : 256, t = canvasTex(N, N, (x, W) => { const c = W / 2, q = W / (2 * NI.r), im = x.createRadialGradient(c, c * 1.12, 0, c, c, c); im.addColorStop(0, '#8a4f20'); im.addColorStop(.45, '#8a4c1e'); im.addColorStop(.8, '#6a3816'); im.addColorStop(1, '#3a1d0e'); x.fillStyle = im; x.fillRect(0, 0, W, W); for (let i = 0; i < 200; i++) { x.fillStyle = `rgba(${i & 1 ? '20,8,4' : '255,190,110'},${.008 + .022 * RND[i]})`; x.beginPath(); x.ellipse(RND[i + 11] * W, RND[i + 101] * W, W * (.02 + .12 * RND[i + 5]), W * (.02 + .09 * RND[i + 6]), RND[i] * 3, 0, 7); x.fill(); }
      x.beginPath(); x.rect(0, 0, W, W); x.arc(c, c, r0 * q, 0, 7); x.clip('evenodd'); for (const [w, a] of [[1.1, .16], [.75, .20], [.5, .26]]) { x.strokeStyle = `rgba(16,6,3,${a})`; x.lineWidth = w * q; for (let i = -6; i <= 6; i++) { const X = c + i * u * q; x.beginPath(); x.moveTo(X, 0); x.lineTo(X, W); x.moveTo(0, X); x.lineTo(W, X); x.stroke(); } for (const r of [r0, 7.2 * k]) { x.lineWidth = (w + .4) * q; x.beginPath(); x.arc(c, c, r * q, 0, 7); x.stroke(); } } }, { repeat: [1, 1] });
    const g = new THREE.CircleGeometry(NI.r + .2, 48); { const p = g.attributes.position, q = g.attributes.uv; for (let i = 0; i < p.count; i++) q.setXY(i, p.getX(i) / NI.r / 2 + .5, p.getY(i) / NI.r / 2 + .5); } g.translate(0, NI.y, zf - .32); add(g, new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1, 1, 1).multiplyScalar(.58) }), { name: 'moonpaper' }); if (hi) g.userData.lite = () => { slim(); return g; };
    const P = [ring(Z0 + .75, NI.y, NI.r + 2, .4, .9, -.805, Math.PI + .805)]; /* 下半截埋在墙脚石后面，不画 */ for (const e of [-1, 1]) { const a = ring(zf + .3, 0, .02, .62, .1, 0, Math.PI * 2, 20), b = new THREE.TorusGeometry(.40, .075, 6, 18); b.translate(0, -.42, .5); b.translate(0, 0, zf); for (const g of [a, b]) { const m = new THREE.BufferGeometry(); m.setAttribute('position', g.attributes.position); m.setAttribute('normal', g.attributes.normal); m.setIndex(g.index); m.translate(e * 1.05, NI.y - 6.2, 0); P.push(m); } } add(merge(P), goldM); } // 两只铜拉环
  { const A = STN[3]; for (const s of [-1, 1]) for (const [x, w] of [[22.4, 3.4], [41, 6]]) { A.push(stones({ rim: -.05, soft: .3, u: [0, w], v: [Y0 + 4.4, 38], h: [2.3, 3.4], l: [w * .5, w], seed: 90 + x + s, n: ns, dep: .4 }, (u, v, d) => [s * x - w / 2 + u, v, Z0 + 3 + d])); for (const e of [-1, 1]) A.push(stones({ rim: -.05, soft: .3, u: [0, 3], v: [Y0 + 4.4, 38], h: [2.3, 3.4], l: [3, 3.1], seed: 95 + x + s + e, n: nl, dep: .4, one: true }, (u, v, d) => [s * x + e * (w / 2 + d), v, Z0 + u])); run(s * x - w / 2 - .5, s * x + w / 2 + .5, 2, 3.6, (c, q) => blk(A, q, 4.8, 3.9, c, Y0 + 2.4, Z0 + 1.9)); }
    run(-X, X, 5, 8.5, (c, w) => blk(A, w, 1.6, 2.4, c, 26.6, Z0 + 1.2, 1.05)); run(-X, X, 5, 8.5, (c, w) => blk(A, w, 1.4, 2.2, c, 38.4, Z0 + 1.1)); run(-X, X, 4.5, 8.5, (c, w) => blk(A, w, 2.4, 1.7, c, Y0 + 1.2, Z0 + .85, .95)); run(-X, X, 4.5, 8.5, (c, w) => blk(A, w, 2.2, 1.6, c, Y0 + 3.5, Z0 + .8)); }
  await breathe();
  { const g = merge(ST); add(g, stoneM, { name: 'stone' }); } for (const L of STN) { add(cutM(L), stoneM, { name: 'stones' }); await breathe(); }
  // 窗：夜空、铁条、窗口一圈冷光
  { const t = canvasTex(64, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#dfeaff'); g.addColorStop(.4, '#9fbdf5'); g.addColorStop(1, '#5a7fc8'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#05070c'; x.fillRect(w * .46, 0, w * .08, h); for (let i = 1; i < 6; i++) x.fillRect(0, h * i / 6 - 3, w, 6); }), g = new THREE.PlaneGeometry(WIN.w * 2 + 2.2, 17); g.rotateY(Math.PI / 2); inst(g, new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(.95, 1, 1.1), fog: false }), winZ.map(z => M4(-X - 3.8, 28.2, z)), { name: 'windows' });
    const gt = canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); for (let i = 0; i <= 10; i++) { const a = i / 10; g.addColorStop(a, `rgba(120,160,255,${(.34 * Math.pow(1 - a, 2.2)).toFixed(3)})`); } x.fillStyle = g; x.fillRect(0, 0, w, w); }), gg = new THREE.PlaneGeometry(22, 34); gg.rotateY(Math.PI / 2); inst(gg, new THREE.MeshBasicMaterial({ map: gt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), winZ.map(z => M4(-X + .6, 27.6, z))).renderOrder = 4; }
  await breathe();
  // 匾：一块旧匾，金字被灯照着
  { const pt = canvasTex(768, 320, (x, w, h) => { x.fillStyle = '#8d6526'; x.fillRect(0, 0, w, h); x.fillStyle = '#0d1a28'; x.fillRect(26, 26, w - 52, h - 52); x.strokeStyle = '#a87c34'; x.lineWidth = 5; x.strokeRect(42, 42, w - 84, h - 84); x.fillStyle = '#e0b358'; x.font = `900 196px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; [...PLAQUE].forEach((c, i, a) => x.fillText(c, w * (.5 + (i - (a.length - 1) / 2) * .4), h * .52)); for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(6,6,8,${.05 + .12 * RND[i]})`; x.beginPath(); x.ellipse(RND[i + 9] * w, RND[i + 99] * h, 6 + 60 * RND[i + 5], 3 + 16 * RND[i + 6], RND[i], 0, 7); x.fill(); } }); const g = new THREE.PlaneGeometry(18.4, 7.7), b = chamfer(19.9, 9.2, 1.2, 0, 0, -.75, { b: .3, col: '#3b1a10' }); for (const q of [g, b]) { q.rotateX(.2); q.translate(0, 32.4, Z0 + 4.2); } add(g, new THREE.MeshStandardMaterial({ map: pt, emissiveMap: pt, emissive: '#ffb765', emissiveIntensity: .20, roughness: .5, metalness: .2 })); W.push(b); }
  await breathe();
  // 屋顶：粗黑的木梁
  let wq = 0; const bm = (w, h, d, x, y, z, col, b = .2) => chamfer(w, h, d, x, y, z, { b, col, off: wq += .37 });
  { const B = '#5b4634', D = '#3d2f25'; for (const z of [...colZ, Z0 + 6, Z1 - 6]) W.push(bm(92, 3.6, 3.4, 0, 39.4, z, B, .32), bm(60, 2.6, 2.6, 0, 46, z, D), bm(1.8, 5, 1.8, -13, 43.4, z, D), bm(1.8, 5, 1.8, 13, 43.4, z, D)); for (const s of [-1, 1]) W.push(bm(3, 3.4, len, s * COLX, 36, midZ, B, .3), bm(2.2, 2.2, len, s * 13, 47.8, midZ, D)); W.push(bm(2.4, 2.4, len, 0, 41.8, midZ, D)); for (let z = Z0 + 4; z < Z1; z += 5) W.push(box(92, .8, 1, 0, 49, z, '#2c231c')); const g = new THREE.PlaneGeometry(X * 2, len); g.rotateX(Math.PI / 2); g.translate(0, Y1, midZ); add(g, new THREE.MeshStandardMaterial({ color: '#0d0b0a', roughness: 1 })); }
  // 盘龙柱：石柱身，龙是旧金的，头都朝着桌子；右排是镜像的。金色平时压着，只在火光照到的地方亮，远处的再暗一点
  { const flip = g => { const q = g.clone().scale(-1, 1, 1), a = q.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; } return q; }, gold = m => { m.envMapIntensity = .22; return hm(m, { key: 'pillar', pre: 'float pg = smoothstep( .06, .22, ( diffuseColor.r - diffuseColor.b ) / ( diffuseColor.r + .02 ) ), pd = length( vViewPosition ); diffuseColor.rgb *= mix( 1., .50, pg ) * mix( 1., .46, smoothstep( 32., 95., pd ) );', post: `
      // 只擦过探出柱身的额角、须和吻部。背光的下颚仍是旧金。
      float brow = pg * smoothstep( 21., 25., rq.y ) * ( 1. - smoothstep( 29., 32., rq.y ) ) * ( 1. - smoothstep( 21., 24., abs( rq.x ) ) );
      float rim = 1. - saturate( dot( normal, normalize( vViewPosition ) ) );
      outgoingLight += vec3( .031, .065, .125 ) * brow * rim * rim * smoothstep( -.25, .60, ( normal * mat3( viewMatrix ) ).y );
    ` }); }, gn = pil.geometry.translate(0, Y0, 0), gR = flip(gn), mn = gold(pil.material);
    for (const s of [-1, 1]) live(s < 0 ? gn : gR, mn, colZ.map((z, i) => M4(s * COLX, 0, z, s * [.1, -.08, .05, -.12, .08, -.05, .1][i % 7])), { name: 'pillars', ...(pilF ? { lod: [pilF(s < 0 ? gn : gR, s > 0), mn, 46] } : {}) }); if (pilF) SLIM.push(() => { for (const e of LIVE) if (e.q) e.d = -9; }); }
  { const cy = Y0 + 43.66; for (const z of colZ) for (const s of [-1, 1]) [[7.4, 1.2, '#5b4634'], [5.6, .9, '#3d2f25'], [8.6, 1, '#5b4634'], [6.6, .9, '#3d2f25']].reduce((y, [w, h, c]) => { W.push(bm(w, h, w * .8, s * COLX, y + h / 2, z, c, .16)); return y + h; }, cy); }

  await breathe();
  // 铁烛圈、火把架、蜡烛（桌上的蜡烛和铜座在 stage.js）
  const FL = []; // 每朵火苗：x, y, z, 高, 光晕大小, 光晕多亮
  { const rg = hi => ringGeo({ R: RING.r, H: 28, heights: i => .85 + .5 * RND[i], hi }), g = rg(hi), L = RING.z.map(z => M4(0, RING.y, z)); for (const rz of RING.z) for (const [x, y, z] of g.fl) FL.push([x, RING.y + y, rz + z, .78, 2.7, .30]); const kr = live(g.iron, ironM, L, { name: 'rings' }), kw = live(g.wax, hm(new THREE.MeshStandardMaterial({ color: '#cdb78c', roughness: .55, vertexColors: true }), { key: 'wax', post: 'outgoingLight += vec3( 1., .40, .10 ) * pow( vColor.r, 5. ) * .55;' }), L); if (hi) SLIM.push(() => { const q = rg(false); swap(kr, q.iron); swap(kw, q.wax); }); }
  await breathe();
  // 墙上的火盆：铁架子钉在石头上，盆里有炭火
  { const L = TORCHES.map(([x, y, z, ry]) => M4(x, y, z, ry)), bs = 3.3, m = hm(bra.material, { key: 'bowl', fs: 'varying vec3 vO;', vs: ['varying vec3 vO;', 'vO = position;'], post: '{ float c = smoothstep( .47, .30, length( vO.xz ) ) * smoothstep( .10, .22, vO.y ); outgoingLight += c * vec3( 1., .19, .02 ) * pow( texture2D( uDet, vO.xz * 1.7 + vec2( 0., uT * .008 ) ).a, 2.6 ) * 2.2 * ( .8 + .2 * sin( uT * 5. + vO.x * 20. ) ); }' }); m.metalnessMap = null; m.metalness = .35; m.roughness = 1; m.envMapIntensity = .6; ironM.side = THREE.DoubleSide; const kt = live(bracketGeo(2.3, hi), ironM, L, { name: 'torches' }); if (hi) SLIM.push(() => swap(kt, bracketGeo(2.3, false)), async () => bra.geometry.setIndex((await lodOf('brazier2'))(bra.geometry).index), async () => lan.geometry.setIndex((await lodOf('lantern2'))(lan.geometry).index)); live(bra.geometry, m, L.map((q, i) => q.clone().multiply(new THREE.Matrix4().makeRotationY(i * 1.3)).multiply(new THREE.Matrix4().makeScale(bs, bs * 1.2, bs)).setPosition(TORCHES[i][0], TORCHES[i][1] - .1, TORCHES[i][2])), { name: 'braziers' });
    for (const [x, y, z] of TORCHES) FL.push([x, y + 1.7, z, 3.3, 8.5, .34], [x + .45, y + 1.35, z + .35, 2.3, 0, 0], [x - .48, y + 1.4, z - .3, 2.5, 0, 0]); }
  await breathe();
  let lampSee = null; const TF = []; for (const c of LY.CANDLES) { const f = LY.flames(c); f.forEach((q, i) => TF.push([q[0], q[1], q[2], FL.length + i])); f.forEach(([x, y, z], i) => FL.push([x, y + .07, z, .34, c.kind === 'tree' ? 1.5 : 2.1, c.kind === 'tree' ? .26 : .46])); }
  FL.push([HALL.LAMP[0], HALL.LAMP[1] - .15, HALL.LAMP[2], .78, 2.5, .46]); // 宫灯里的烛芯
  for (const z of RING.z) FL.push([0, RING.y + 1.6, z, .01, 12.5, .10]); FL.push([HALL.LAMP[0], 7.2, HALL.LAMP[2] - 7, .005, 22, .42]); // 烛圈整圈的光晕；桃塔背后的光晕，把它从暗墙上托出来
  const flameM = flameMat(T);
  { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('a', new THREE.InstancedBufferAttribute(new Float32Array(FL.flatMap(f => f.slice(0, 4))), 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(new Float32Array(FL.flatMap(f => f.slice(4))), 2)); g.instanceCount = FL.length; const va = new THREE.InstancedBufferAttribute(new Float32Array(FL.length).fill(1), 1), cur = new Float32Array(TF.length).fill(1), last = new THREE.Vector3(1e9, 0, 0), cp = new THREE.Vector3(); va.setUsage(THREE.DynamicDrawUsage); g.setAttribute('vis', va); const m = add(g, flameM, { name: 'flames' }); lampSee = cam => { cp.setFromMatrixPosition(cam.matrixWorld); if (cp.z > 75 || !seen) return; const jump = cp.distanceTo(last) > 2.5; last.copy(cp); TF.forEach(([x, y, z, i], k) => { const v = seen(cp.x, cp.y, cp.z, x, y - .24, z); cur[k] = jump ? v : cur[k] + (v - cur[k]) * .16; va.array[i] = cur[k]; }); va.needsUpdate = true; }; m.frustumCulled = false; m.renderOrder = 7; }
  await breathe();
  // 灯笼：柱子里侧一盏小的，暗红；桃子头上一盏大宫灯
  { const S = 5.4, LM = LANTERNS.map(([x, y, z, s], i) => M4(x, y - .9, z, i * 1.9, S * s)), m = hm(lan.material, { key: 'lantern', vs: ['varying vec3 vO, vR; uniform float uT;', 'vO = position; vR = normalMatrix * mat3( instanceMatrix ) * vec3( position.x, position.y * 1.7 + .1, position.z ); { float ph = instanceMatrix[ 3 ].x * .31 + instanceMatrix[ 3 ].z * .17, a = .070 * sin( uT * 1.5 + ph ) + .022 * sin( uT * 3.1 + ph * 2. ); transformed.x += ( .5 - position.y ) * sin( a ); }'], fs: 'varying vec3 vO, vR;', post: `{ float pp = smoothstep( -.255, -.22, vO.y ) * smoothstep( .325, .29, vO.y ), rb = smoothstep( .10, .24, diffuseColor.r - diffuseColor.b ), v = max( 0., dot( normalize( normalize( vNormal ) * .45 + normalize( vR ) ), normalize( vViewPosition ) ) ), fl = 1. + .05 * sin( uT * 7. + rq.z ) * sin( uT * 3.3 + rq.x ); float c = vO.y + .06; outgoingLight += pp * fl * ( .14 + .86 * rb ) * ( vec3( 1., .14, .015 ) * ( .10 + .50 * v * v ) + vec3( 1., .38, .08 ) * .95 * pow( v, 3. ) * exp( -c * c * 24. ) ); }`, pre: 'diffuseColor.rgb *= vec3( .42, .34, .30 );' }); m.metalnessMap = null; m.metalness = 0; m.roughness = 1; m.envMapIntensity = .5; live(lan.geometry, m, LM, { name: 'lanterns' }); add(merge(LANTERNS.map(([x, y, z, s]) => { const g = rod([x, y - .9 + S * s * .49, z], [x, 49, z], .05, 4); g.deleteAttribute('color'); return g; })), ironM); // 灯笼挂在梁上，绳子一直到顶
    const pl = palaceLamp(), f = add(pl.frame, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .3, side: THREE.DoubleSide }), { name: 'lamp' }), b = add(pl.body, new THREE.MeshBasicMaterial({ map: canvasTex(384, 128, (x, w, H) => {
      const h = H * .75, glow = x.createLinearGradient(0, h, 0, H);
      glow.addColorStop(0, '#c05619'); glow.addColorStop(.68, '#ffb750'); glow.addColorStop(1, '#d66112');
      x.fillStyle = glow; x.fillRect(0, h, w, H - h);
      for (let i = 0; i < 6; i++) { const X = i * w / 6, g = x.createRadialGradient(X + w / 12, h * .58, 2, X + w / 12, h * .55, h * .7); g.addColorStop(0, '#fff6d8'); g.addColorStop(.45, '#ffcf7c'); g.addColorStop(1, '#e07a28'); x.fillStyle = g; x.fillRect(X, 0, w / 6 + 1, h); x.strokeStyle = 'rgba(150,40,16,.75)'; x.lineWidth = .16; cloud(x, X + w / 12, h * .5, h * .13, i & 1 ? 1 : -1); } }), color: new THREE.Color(1.15, 1.05, .95), fog: false })); for (const o of [f, b]) { o.position.set(...HALL.LAMP); o.scale.setScalar(1.15); o.updateMatrix(); } }
  await breathe();
  // 旧红旗：远墙两面，柱子之间几面
  const flagM = hm(new THREE.MeshStandardMaterial({ ...bannerTex(hi ? 256 : 128, hi ? 1024 : 512), alphaTest: .5, side: THREE.DoubleSide, roughness: 1, color: '#ffffff', envMapIntensity: .15, emissive: '#ff8a50', emissiveIntensity: .06 }), { key: 'flag', dull: '.25', fs: 'varying vec2 vFd;', vs: ['uniform float uT; varying vec2 vFd;', `{ float k = 1. - uv.y, s = instanceMatrix[ 3 ].x + instanceMatrix[ 3 ].z, w = position.x * 2.3 + s + .5 * sin( k * 4. + s ), a = .36 * ( .35 + k * .85 ); transformed.z += k * ( .7 * sin( uT * .7 + s + k * 3. ) + .35 * sin( uT * 1.3 + s * 2. + position.x * .8 ) ) + a * sin( w ) + .16 * sin( w * 2.7 + 1. ); transformed.x -= position.x * k * ( 1. - k ) * .22; vFd = vec2( sin( w ), a * 2.3 * cos( w ) + .43 * cos( w * 2.7 + 1. ) ); }`], pre: 'vec4 fd = texture2D( uDet, vMapUv * vec2( 1.1, 3.4 ) ); diffuseColor.rgb *= ( .5 + .5 * smoothstep( -1., .6, vFd.x ) ) * ( .55 + .9 * fd.a );', nrm: 'normal = normalize( normal - faceDirection * ( viewMatrix * vec4( vFd.y * .8, 0., 0., 0. ) ).xyz );' }); flagM.emissiveMap = flagM.map; // 竖着的褶子：鼓起来的地方接光，凹下去的地方暗
  { const g = new THREE.PlaneGeometry(6.4, 28, hi ? 26 : 14, hi ? 18 : 12); g.translate(0, -14, 0); const L = [], pole = (w, x, y, z) => { const q = (g, c) => W.push(tint(g, c)); q(rod([x - w / 2, y, z], [x + w / 2, y, z], .26, 8), '#4a3626'); for (const e of [-1, 1]) { q(new THREE.SphereGeometry(.48, 10, 7).translate(x + e * (w / 2 + .25), y, z), '#8a6428'); q(rod([x + e * w * .36, y, z], [x + e * w * .36, y + 4.2, z], .06, 4), '#2c231c'); } }; for (const s of [-1, 1]) { L.push(M4(s * 30.6, 33, Z0 + 4.2, 0, [1.35, 1, 1])); pole(9.6, s * 30.6, 33.1, Z0 + 4.2); for (const z of [colZ[1], colZ[3], colZ[5]]) { if (z === undefined) continue; L.push(M4(s * 34, 37.6, z + 2.2, 0, [1.2, 1, 1])); } } live(g, flagM, L, { name: 'flags' }); }
  await breathe();
  add(merge(W), woodM, { name: 'beams' });

  await breathe();
  // 桌子
  const sk = skirt(hi), wv = weave(256), KM = hi ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial, sheen = hi ? { sheen: .55, sheenColor: new THREE.Color('#7fd6c8'), sheenRoughness: .6 } : {}, clothOpt = { roughness: .9, bumpMap: wv, bumpScale: 1.1, ...sheen }; wv.repeat.set(12, 68);
  await breathe();
  let cloth = null; if (showTop) { const top = new THREE.PlaneGeometry(13.7, 79.7, 28, 160); top.rotateX(-Math.PI / 2); const p = top.attributes.position, u = top.attributes.uv; for (let i = 0; i < p.count; i++) { u.setXY(i, p.getX(i) / 14 + .5, (p.getZ(i) + 40) / 80); p.setY(i, -.012); } cloth = add(top, new KM({ ...clothOpt, map: topTex(hi ? 1024 : 512) }), { rs: true, name: 'cloth' }); } else wv.dispose(); // 桌面那块布归 stage.js；这里只在单独测试时有
  await breathe();
  // 垂边：一道道褶子，凹进去的地方暗；回纹边是绣上去的，凸着
  const hem = hm(new KM({ ...hemTex(hi ? 1024 : 512, hi ? 512 : 256), normalScale: new THREE.Vector2(.8, .8), roughness: .9, vertexColors: true, side: THREE.DoubleSide, ...sheen }), { key: 'hem', pre: 'vec4 hd = texture2D( uDet, vMapUv * vec2( .7, .45 ) ); diffuseColor.rgb *= .72 + .56 * hd.a;' }); add(sk.cloth, hem, { rs: true, cs: true, name: 'skirt' }); if (hi) SLIM.push(() => { sparse(sk.cloth, 10, 2, [0, 1, 3, 5, 7, 9]); sparse(sk.fringe, 3, 2, [0, 2]); });
  await breathe();
  add(sk.fringe, hm(new THREE.MeshStandardMaterial({ map: canvasTex(256, 64, (x, w, h) => { x.clearRect(0, 0, w, h); for (let i = 0; i < 64; i++) { const r = RND[i + 40], X = i * 4 + (r - .5) * 1.6, g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5e3d12'); g.addColorStop(.18, i % 3 ? '#c4913a' : '#e2b65c'); g.addColorStop(1, i % 2 ? '#a8792c' : '#7d571c'); x.strokeStyle = g; x.lineWidth = 2.2 + 1.2 * r; x.beginPath(); x.moveTo(i * 4 + 1.5, 0); x.quadraticCurveTo(i * 4 + 2, h * .5, X + 2, h * (.84 + .15 * RND[i + 90])); x.stroke(); } x.fillStyle = '#8a5f20'; x.fillRect(0, 0, w, 7); }, { repeat: [1, 1] }), alphaTest: .45, side: THREE.DoubleSide, roughness: .7 }), { key: 'fringe' }), {});
  await breathe();
  add(sk.medal, thinSurface(new THREE.MeshStandardMaterial({ ...medal(512), normalScale: new THREE.Vector2(.8, .8), transparent: true, alphaTest: .3, roughness: .7, metalness: .05 })), { rs: true });
  { const L = [], c = '#5a3a26'; for (const x of [-5.6, 5.6]) { for (const z of [-38, -19, 0, 19, 38]) { L.push(bm(1.5, 6.6, 1.5, x, -3.5, z, c, .22), bm(2.1, .95, 2.1, x, -7.02, z, c, .3), bm(1.85, .35, 1.85, x, -6.42, z, '#7a4a2a', .1), bm(1.8, .3, 1.8, x, -6.0, z, c, .1)); } L.push(bm(.7, 1.2, 77, x, -5.4, 0, c, .14), bm(.8, 1.8, 78, x, -1.2, 0, c, .14)); } for (const z of [-38, 38]) L.push(bm(12, 1.8, .8, 0, -1.2, z, c, .14), bm(12, 1.1, .7, 0, -5.4, z, c, .14)); L.push(bm(13.4, .5, 79.4, 0, -.5, 0, c, .1)); add(merge(L), woodM, { rs: true, cs: true }); }
  await breathe();
  // 长凳：两边各一条，凳面 y=-4.6
  { const L = [], c = ['#7a5236', '#6c4830', '#84593b'], c2 = '#54382a', R = rng(8); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const z = (i - 2) * 16.6, tilt = (R() - .5) * .012; for (let j = 0; j < 3; j++) L.push(bm(1.13, .5 + .05 * R(), 16.35 - .25 * R(), s * 9.55 + (j - 1) * 1.17, -4.87, z + (R() - .5) * .12, c[Math.floor(R() * 3)], .07).applyMatrix4(new THREE.Matrix4().makeRotationY(tilt * .2))); L.push(bm(.35, .75, 15.6, s * 9.55 - 1.35, -5.45, z, c2, .06), bm(.35, .75, 15.6, s * 9.55 + 1.35, -5.45, z, c2, .06)); for (const q of [-1, 1]) { L.push(bm(2.9, .5, .5, s * 9.55, -6.5, z + q * 6.8, c2, .07)); for (const r of [-1, 1]) L.push(chamfer(.62, 2.55, .72, s * 9.55 + r * 1.28, -6.28, z + q * 6.8, { b: .08, col: c2, off: wq += .37, rz: r * .09 })); } } add(merge(L), woodM, { rs: true, cs: true, name: 'bench' }); }

  await breathe();
  // 月光柱：四个窗各一道，斜着落下来
  const shaftM = new THREE.ShaderMaterial({ uniforms: { T, K: { value: hi ? .085 : .2 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vU; varying vec3 vW; varying float vD; void main(){ vU = uv; vec4 w = modelMatrix * vec4( position, 1. ); vW = w.xyz; vec4 m = viewMatrix * w; vD = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `uniform float T, K; varying vec2 vU; varying vec3 vW; varying float vD; float h( vec2 p ){ return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); } float n( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f *= f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1 ) ), f.x ), f.y ); }
void main(){ float e = .05 + .16 * vU.x, a = smoothstep( 0., e, vU.y ) * smoothstep( 1., 1. - e, vU.y ); a *= .45 + 1.1 * n( vec2( vU.y * 6., vU.x * 2. - T * .04 ) ) * n( vec2( vU.y * 15. + T * .05, vU.x * 5. ) + 9. ) * 2.2; a *= ( exp( -vU.x * 1.2 ) ) * smoothstep( 4., 26., vD ) * smoothstep( 0., .03, vU.x ) * smoothstep( -6., 2.5, vW.y ); gl_FragColor = vec4( vec3( .42, .62, 1. ) * a * K, 1. ); }` });
  { const L = [], tm = (WIN.y1 - Y0) / MOON.y, per = hi ? 3 : 1; for (const z of winZ) for (let i = 0; i < per; i++) { const zz = z + (per > 1 ? (i - 1) * .85 : 0), g = new THREE.BufferGeometry(), x0 = -X + .2, e = [x0 - MOON.x * tm, -MOON.y * tm, zz - MOON.z * tm]; g.setAttribute('position', new THREE.Float32BufferAttribute([x0, WIN.y0, zz, x0, WIN.y1 + 1, zz, e[0], WIN.y0 + e[1], e[2], e[0], WIN.y1 + 1 + e[1], e[2]], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2)); g.setIndex([0, 1, 2, 2, 1, 3]); L.push(g); } const m = add(merge(L), shaftM, { name: 'shafts' }); m.renderOrder = 5; m.frustumCulled = false; }
  // 桃塔上的光柱：从宫灯底下罩下来
  { const h0 = HALL.LAMP[1] - 1.6, g = new THREE.CylinderGeometry(1.7, 4.4, h0, 48, 1, true).translate(HALL.LAMP[0], h0 / 2, HALL.LAMP[2]), bm = new THREE.ShaderMaterial({ uniforms: { T }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 m = modelViewMatrix * vec4( position, 1. ); vN = normalMatrix * vec3( normal.x, 0., normal.z ); vV = -m.xyz; gl_Position = projectionMatrix * m; }', fragmentShader: 'uniform float T; varying float vY; varying vec3 vN, vV; void main(){ float e = abs( dot( normalize( vN ), normalize( vV ) ) ); gl_FragColor = vec4( vec3( 1., .66, .30 ) * ( gl_FrontFacing ? .12 : 1.5 ) * pow( e, 2.2 ) * mix( .02, .15, vY * vY ) * smoothstep( 0., .25, vY ) * ( 1. - smoothstep( .94, 1., vY ) ) * ( 1. + .05 * sin( T * 6. ) ), 1. ); }' }), m = add(g, bm, { name: 'peachbeam' }); m.renderOrder = 5; }
  await breathe();
  // 灰尘：月光里是冷的，桌子上方是暖的，别处看不见。跟着镜头走
  const ND = hi ? 460 : 150, dustM = new THREE.ShaderMaterial({ uniforms: { T, S: { value: 1 }, ...hallUniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `${GLSL_SUN}
uniform float T, S; attribute float r; varying vec3 vA; void main(){ vec3 B = vec3( 34., 16., 34. ), p = position * B + vec3( sin( T * .11 + r * 40. ), T * ( .1 + r * .14 ) * ( r > .5 ? -1. : 1. ), cos( T * .09 + r * 70. ) ) * 1.; vec3 f = -vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ), o = cameraPosition + f * 15.; p = o + mod( p - o + B * .5, B ) - B * .5; vec4 m = viewMatrix * vec4( p, 1. ); float d = -m.z; vA = ( vec3( .5, .7, 1. ) * hallMoon( p ) + vec3( 1., .62, .28 ) * hallPool( p ) * .5 ) * smoothstep( 1.5, 5., d ) * smoothstep( 32., 18., d ) * ( .35 + .65 * r ) * step( -7., p.y ) * ( .6 + .4 * sin( T * ( .5 + r ) + r * 90. ) ); gl_Position = projectionMatrix * m; gl_PointSize = S * ( 1.2 + 2.2 * r ) * clamp( 14. / d, .7, 2.6 ); }`,
    fragmentShader: 'varying vec3 vA; void main(){ float d = length( gl_PointCoord - .5 ); gl_FragColor = vec4( vA * smoothstep( .5, .1, d ) * .55, 1. ); }' });
  { const g = new THREE.BufferGeometry(), R = rng(5), p = [], r = []; for (let i = 0; i < ND; i++) { p.push(R(), R(), R()); r.push(R()); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('r', new THREE.Float32BufferAttribute(r, 1)); const m = new THREE.Points(g, dustM); m.frustumCulled = false; m.renderOrder = 6; m.name = 'dust'; m.onBeforeRender = r => { const s = r.getDrawingBufferSize(new THREE.Vector2()); dustM.uniforms.S.value = s.y / 720; }; G.add(m); }
  const oldBR = scene.onBeforeRender; scene.onBeforeRender = function (r, s, cam, rt) { oldBR.call(this, r, s, cam, rt); if (cam.isPerspectiveCamera) { lampSee?.(cam); liveUp(cam); } }; // 画每一帧以前先看哪几朵火苗被挡住
  scene.add(G); let t = 0, looked = false; const U = hallUniforms.hallU.value, tick = dt => { t += dt; T.value = t; U[0] = t; }; scene.userData.hallClock = { get t() { return t; }, add: tick }; // 开场时 intro.js 用它让灰尘也在飘
  // 桃塔：白身子、红尖（颜色靠贴图，不再整片染粉、发光）；离得再远也不用最粗的那档面，不然一颗颗糊成横条
  const cold = q => q.traverse(o => {
    if (o.isSkinnedMesh && o.skeleton.bones.some(b => b.name === 'Hip')) rim(o, .8);
  }); scene.addEventListener('childadded', e => { const c = e.child; queueMicrotask(() => cold(c)); }); // 老鼠身上那道冷色轮廓光：一进场景就加，跟着加载一起编译；晚了会在开始页卡一下
  const tower = () => scene.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry' && o.geometry.parameters.width === .34 && o.material.sheen) { const m = o.material; m.color.set('#7c150c'); m.sheen = .3; m.sheenColor.set('#b8502e'); m.emissive.set('#4a0c04'); m.emissiveIntensity = .22; return; } const cap = o.isMesh && !o.isInstancedMesh && o.userData.food === 'peachbun' && o.parent?.parent && Math.abs(o.getWorldPosition(new THREE.Vector3()).z - LY.GOAL.z) < 1 && o.getWorldPosition(new THREE.Vector3()).y > LY.GOAL.h + 2, pile = o.isInstancedMesh && (o.name === 'pile' || o.parent?.name === 'pile'); if (!cap && !pile) return; o.material.color.set('#fff1e6'); o.material.emissiveIntensity = .05; const old = o.onBeforeRender; o.onBeforeRender = function (r, s, c, g, ...q) { old.call(this, r, s, c, g, ...q); const L = g.userData.lod; if (L && g.drawRange.start >= L.r[L.r.length - 1][0] && L.r.length > 2) g.setDrawRange(...L.r[1]); }; });
  const rim = (o, k = 1) => o.traverse(m => { if (!m.isMesh) return; for (const q of Array.isArray(m.material) ? m.material : [m.material]) { if (!q.isMeshStandardMaterial || q.defines?.HALL_RIM) continue; q.defines = { ...q.defines, HALL_RIM: F(hi ? k : k * .55), ...(hi ? {} : { HALL_RIM_SOFT: '' }) }; q.needsUpdate = true; } }); // 冷色轮廓光
  scene.userData.hallMs = `大厅 ${(performance.now() - tm0) | 0} 毫秒，其中算光 ${bakeMs} 毫秒，火苗 ${FL.length} 朵`;
  return { sun, group: G, cloth, env: rt.texture, HALL, SUN, rim,
    update(dt) { tick(dt); if (!looked) { looked = true; tower(); cold(scene); } },
    dispose() { scene.onBeforeRender = oldBR; scene.remove(G); G.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const k of Object.values(o.material)) if (k && k.isTexture && !k.userData.keep) k.dispose(); o.material.dispose(); } }); rt.dispose(); if (sun.shadow.map) sun.shadow.map.dispose(); } };
}
