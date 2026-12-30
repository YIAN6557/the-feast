// 统一的取模型接口。几何和贴图都在 assets/high、assets/low 里（web/tools/slim.mjs 做的），清单是 assets/manifest.json。
//   await loadAssets(tier, onProgress)   tier：'high' | 'low'；onProgress(0..1) 按下载的字节数走
//   get(name)                            新的 Object3D：最长边 = 1，底在 y=0，x、z 居中，投影和受影都开
//   getInstanced(name, matrices)         一批同样的东西，一盘一次画完（Group 里一个或几个 InstancedMesh：各盘各算远近，不会因为一盘近就整批都细）
//   sizeOf(name)                         → { x, y, z }，最长边 = 1 时三个方向各多长。叠东西的时候用
//   NAMES                                有哪些
//   （城堡那组现在是空的：外景 C 自己做，在 assets/place，用 hall.js 的 loadPlace 取）第四批（任务单 26）的器皿和城堡在另外两组里，不跟着菜一起下载：loadAssets(tier, on, ['food', 'table']) 一起载；loadAssets(tier, on, ['castle']) 单独载；namesOf('table') 有哪些；infoOf(名) 清单里那一条（归一办法、高宽比、火苗位置……）；dropAssets('castle') 用完放掉显存
//   loadMouse(tier, onProgress)          带骨头、带 6 个动作的老鼠
//   retier(tier, onProgress)             换档：已经摆在场景里的东西原地换成另一档，不用重摆
// 朝向：虾、螃蟹、鸭子、凤凰头朝 +Z；桂鱼、糖葫芦长边沿 Z（鱼头朝 +Z）；龙虾长边沿 X（钳子朝 -X）；饺子、春卷、虾饺长边沿 X。
// 场景里第一盏平行光要是太阳（面皮、豆腐的透光只认它）。
import { LOD, setLevels, hookMesh } from './lod.js';
import * as THREE from 'three'; import { early } from './pre.js'; import { Kin } from './uber.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
// 一件菜占画面高多少以下换中、换远：清单里记着每样粗了以后差多少（lodErr，占自己大小的几成），换成屏幕上差不到 3、4 个像素才换，所以差得多的（凤凰、螃蟹）晚换，圆滑的（叉烧包、麻球）早换
const seenOf = (name, tier) => { const low = tier === 'low', cup = name === 'teacup', px = cup ? (low ? 1.7 / 720 : 1.4 / 1080) : low ? 3.8 / 720 : 2.6 / 1080, c = (v, a, b) => Math.min(b, Math.max(a, v)), e = MAN.items[name][tier].lodErr; return [c(px / e[0], cup ? 0.05 : 0.1, low ? 0.42 : 0.24), c(px / e[1], cup ? 0.03 : 0.05, low ? 0.15 : 0.08)]; }; // 茶杯口是一个薄圆，差 2 个像素就看得出棱，近处多用密的那档
const BASE = new URL('../assets/', import.meta.url).href, lib = {}, live = new Set(); let MAN = null, TIER = 'high';
export let NAMES = [];

// 西兰花的花蕾：一小块能平铺的图，现算，不用下载。R、G 法线，B 明暗（中间亮、缝里暗，平均是 0.5），A 高低
import { takeBuds } from './tiles.js';
let BUD = null; function budTile() {
  if (BUD) return BUD;
  const D = takeBuds(), N = 512;
  BUD = new THREE.DataTexture(D, N, N); BUD.wrapS = BUD.wrapT = THREE.RepeatWrapping; BUD.magFilter = THREE.LinearFilter; BUD.minFilter = THREE.LinearMipmapLinearFilter; BUD.generateMipmaps = true; BUD.anisotropy = 8; BUD.needsUpdate = true; return BUD;
}

// 西兰花的茎：贴图里有棱、皱褶、叶疤、切口；再细的纤维贴图装不下，在这里现算。fib 是每个点「顺着枝条走」的坐标（a、b 横着，s 顺着）加上这一点的坐标可不可信，由 tools/slim_stem.mjs 算好存在模型里
const STEM = {
  vs: [['#include <common>', '#include <common>\nattribute vec4 fib; varying vec4 vFib;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvFib = fib;']],
  head: `varying vec4 vFib; float stM, stV; vec3 stG;
float stH( vec3 p ) { p = fract( p * .1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
vec4 stN( vec3 x ) { vec3 i = floor( x ), f = x - i, u = f * f * ( 3. - 2. * f ), d = 6. * f * ( 1. - f ); float a = stH( i ), b = stH( i + vec3( 1, 0, 0 ) ), c = stH( i + vec3( 0, 1, 0 ) ), e = stH( i + vec3( 1, 1, 0 ) ), g = stH( i + vec3( 0, 0, 1 ) ), h = stH( i + vec3( 1, 0, 1 ) ), k = stH( i + vec3( 0, 1, 1 ) ), l = stH( i + vec3( 1, 1, 1 ) );
  float k1 = b - a, k2 = c - a, k3 = g - a, k4 = a - b - c + e, k5 = a - c - g + k, k6 = a - b - g + h, k7 = - a + b + c - e + g - h - k + l; return vec4( a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z - .5, d * vec3( k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y ) ); }`,
  // 远了、或者两根枝条交界的地方，一个像素里挤了太多条就淡掉，不闪
  col: () => `stM = 1. - budM; stG = vec3( 0. ); stV = 0.; { vec3 q = vFib.xyz, qx = dFdx( q ), qy = dFdy( q ); float w = max( length( qx.xy ), length( qy.xy ) ), ok = smoothstep( .02, .3, vFib.w ); if ( stM > .02 ) { vec3 F = vec3( 118., 118., 6.5 ); vec4 a = stN( q * F ); float wa = ok * ( 1. - smoothstep( .3, .8, w * 118. ) ); stV = a.x * wa * ( uFk.z > .5 ? 1.25 : 1.8 ); stG = .0017 * a.yzw * F * wa;
      F = vec3( 265., 265., 15. ); a = stN( q * F + 17.3 ); wa = ok * ( 1. - smoothstep( .3, .8, w * 265. ) ); stV += a.x * 1.15 * wa; stG += .00095 * a.yzw * F * wa;
      if ( uFk.z > .5 ) { wa = ok * ( 1. - smoothstep( .45, 1.1, w * 700. ) ); if ( wa > .01 ) { F = vec3( 700., 700., 34. ); a = stN( q * F + 41.7 ); stV += a.x * 1.3 * wa; stG += .0005 * a.yzw * F * wa; F = vec3( 150., 150., 95. ); a = stN( q * F + 5.1 ); float dt = smoothstep( .27, .36, a.x ) * wa; stV += dt * .9; stG += dt * .0006 * a.yzw * F; } } /* 贴着镜头的时候再加一层更细的丝和几点浅色的皮孔 */ }
      diffuseColor.rgb *= 1. + stM * vec3( .30, .20, .32 ) * stV; }`,
  rough: 'roughnessFactor = clamp( roughnessFactor - stM * .22 * stV, .12, 1. );',
  nor: `if ( stM > .02 ) { vec3 q = vFib.xyz, qx = dFdx( q ), qy = dFdy( q ), sx = dFdx( vViewPosition ), sy = dFdy( vViewPosition ); float k = ( length( sx ) + length( sy ) ) / max( length( qx ) + length( qy ), 1e-6 ); vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx ); float dt = dot( sx, r1 ); vec3 g = sign( dt ) * ( dot( stG, qx ) * r1 + dot( stG, qy ) * r2 ) * k * stM; normal = normalize( abs( dt ) * normal + g ); }`,
  spec: 'material.specularColor *= 1. + 1.6 * stM; material.specularF90 *= 1. - .6 * stM;',
  thin: `#if NUM_DIR_LIGHTS > 0
      { float bk = max( 0., dot( - normal, directionalLights[ 0 ].direction ) ); reflectedLight.directDiffuse += diffuseColor.rgb * vec3( .62, .74, .22 ) * directionalLights[ 0 ].color * RECIPROCAL_PI * stM * smoothstep( .30, .46, vFib.z ) * ( .03 + .16 * bk ) * ao * ao; }
      #endif` };

// 代码做的吃的（米饭、花生、汤汁、菜叶）也用这个材质，光和别的菜才是一套：foodMat({ map, normalMap, roughnessMap }, 数字, 画质)
export const foodMat = (gl, c, tier) => material(gl, c, tier);
// 几种釉、竹子、铜、蜡只比菜多一两句话：登记在这里（stage.js），和菜编成同一种着色器，每份材质的 userData.kin 说要哪几句；userData.kinU 是它自己的参数
export const foodKin = new Kin(); const SEG = { map: 'map_fragment', rough: 'roughnessmap_fragment', metal: 'metalnessmap_fragment', emi: 'emissivemap_fragment', ao: 'aomap_fragment' };
// 食物材质：一张图装三样（R 遮挡、G 粗糙度、B 油光层或金属），另外让阳光往肉里渗一点。所有菜共用一个着色器，只换数字。
function material(gl, c, tier) {
  const hi = tier !== 'low', s = c.sss || [0, 0, 0, 0.4], amb = c.amb || [1, 1, 1];
  const m = new THREE.MeshPhysicalMaterial({ map: gl.map, normalMap: gl.normalMap, roughnessMap: gl.roughnessMap, roughness: 1, metalness: c.metal ? 1 : 0, metalnessMap: c.metal ? gl.roughnessMap : null, specularIntensity: c.si ?? 1, side: c.side ? THREE.DoubleSide : THREE.FrontSide });
  const ns = c.ns ?? 1; m.normalScale.set(ns, -ns); if (hi && c.cc) { m.clearcoat = c.cc; m.clearcoatRoughness = c.ccr ?? 0.15; }
  const wet = c.wet; if (wet) { if (hi) { m.clearcoat = wet[0]; m.clearcoatRoughness = wet[1]; } else { m.roughness = wet[2]; m.specularIntensity = 1; } } // 糖壳、油壳：烛火要在上面留小亮点。低档不加第二层，把底层弄亮一点
  if (c.tint) m.color.setRGB(...c.tint); if (c.shadow) m.shadowSide = THREE.DoubleSide; // 底面去掉了的：两面都投影，不然墙根漏光
  for (const t of [m.map, m.normalMap, m.roughnessMap]) t.anisotropy = hi ? 8 : 2;
  const cc = !c.metal, bud = c.bud ? c.bud[tier] : 0, stem = bud && c.bud.stem, u = { uSss: { value: new THREE.Vector4(...s) }, uAmb: { value: new THREE.Vector3(...amb) }, uFk: { value: new THREE.Vector3(cc && !bud && !wet ? 1 : 0, wet ? 1 : 0, hi ? 1 : 0) } }; /* uFk：清漆那层乘不乘贴图；是不是糖壳、油壳；是不是精细档（茎上多一层细丝。两档一套着色器，玩到一半降档不用现编） */
  // uBud.z 控制茎纤维，普通菜不采 tBud。
  u.tBud = { value: bud ? budTile() : null }; u.uBud = { value: new THREE.Vector3(bud, c.bud?.k ?? 1, stem ? 1 : 0) };
  m.onBeforeCompile = function (q) { Object.assign(q.uniforms, u); let f = q.fragmentShader; const put = (a, b) => { if (!f.includes(a)) throw new Error('assets.js：着色器里没有 ' + a); f = f.replace(a, b); };
    put('#include <common>', '#include <common>\nuniform vec4 uSss; uniform vec3 uAmb; uniform vec3 uFk;');
    for (const [a, b] of STEM.vs) {
      if (!q.vertexShader.includes(a)) throw new Error('assets.js：茎的顶点着色器里没有 ' + a);
      q.vertexShader = q.vertexShader.replace(a, b);
    }
    put('#include <common>', '#include <common>\nuniform sampler2D tBud; uniform vec3 uBud; float budM; vec4 budT;\n' + STEM.head);
    put('#include <map_fragment>', `#include <map_fragment>
      if ( uBud.x > 0. ) {
        budM = texture2D( roughnessMap, vRoughnessMapUv ).b; budT = texture2D( tBud, vMapUv * uBud.x );
        diffuseColor.rgb *= mix( vec3( 1. ), vec3( .7, 1.04, .8 ) * budT.b * 2., budM );
        if ( uBud.z > .5 ) { ${STEM.col(hi)} }
      }`);
    put('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
      'mapN.xy *= normalScale * ( 1. - cutK ); if ( uBud.x > 0. ) { mapN.xy += ( budT.xy * 2. - 1. ) * budM * uBud.y; mapN.z = max( mapN.z - .35 * budM, .3 ); }') + '\nif ( uBud.z > .5 ) { ' + STEM.nor + ' }');
    put('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif ( uBud.z > .5 ) { ' + STEM.rough + ' }');
    put('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif ( uBud.z > .5 ) { ' + STEM.spec + ' }');
    put('vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );', 'vec3 Fcc = min( F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc ), vec3( .3 ) );'); // 油光层在贴着视线的边上会把底色全盖掉，变成一道黑线：封顶
    put('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nif ( uFk.x > .5 ) material.clearcoat *= texelRoughness.b;\n#endif');
    put('#include <aomap_fragment>', `#include <aomap_fragment>
      { float ao = texelRoughness.r; vec3 aoc = pow( vec3( ao ), vec3( .74, 1., 1.2 ) );
      #if NUM_DIR_LIGHTS > 0
      float nl = dot( normal, directionalLights[ 0 ].direction ); reflectedLight.directDiffuse += diffuseColor.rgb * ( uBud.z > .5 ? mix( uSss.rgb, vec3( .60, .70, .54 ), stM ) : uSss.rgb ) * directionalLights[ 0 ].color * RECIPROCAL_PI * max( 0., ( nl + uSss.w ) / ( 1. + uSss.w ) - max( nl, 0. ) ) * mix( .35, 1., ao );
      #endif
      if ( uBud.z > .5 ) {
      ${STEM.thin}
      }
      reflectedLight.directDiffuse *= mix( vec3( 1. ), aoc, .5 ); reflectedLight.indirectDiffuse *= aoc * uAmb; reflectedLight.indirectSpecular *= ao; reflectedLight.directSpecular *= mix( 1., ao, .5 );
      #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= uFk.y > .5 ? mix( .4, 1., ao ) : ao * ao; clearcoatSpecularDirect *= uFk.y > .5 ? mix( .5, 1., ao ) : ao;
      #endif
      }`);
    {
      const K = foodKin, W = this?.userData || {};
      // 米山反光和藕片侧面由参数选择。其余菜的 cutK 为零，沿用贴图法线。
      put('#include <common>', '#include <common>\nuniform bool uRice; float cutK = 0.;\n#define HALL_RICE uRice\n' + K.fs());
      q.uniforms.uRice = { value: !!W.rice };
      for (const k in SEG) { const t = K.at(k), a = `#include <${SEG[k]}>`; if (t) put(a, a + '\n' + t); }
      K.use(q, W.kin); for (const k in W.kinU) q.uniforms[k] = { value: new THREE.Vector2(...W.kinU[k]) };
      let v = q.vertexShader; for (const [a, b] of [['#include <common>', K.vs(0)], ['#include <begin_vertex>', K.vs(1)]]) { if (!v.includes(a)) throw new Error('assets.js：顶点着色器里没有 ' + a); v = v.replace(a, a + '\n' + b); } q.vertexShader = v;
    }
    q.fragmentShader = f; };
  m.customProgramCacheKey = () => 'foodk' + foodKin.n; m.clone = () => { const n = THREE.MeshPhysicalMaterial.prototype.clone.call(m); n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = m.customProgramCacheKey; return n; }; return m; // three 自带的 clone 会丢掉改过的着色器
}

const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
async function bytes(url, on) { { const b = await early(url); if (b) { on(b.byteLength); return b; } } /* pre.js 一打开就在下的 */ const r = await fetch(url); if (!r.ok) throw new Error(`模型没下载到（${r.status}）：${url}`); if (!r.body) { const b = await r.arrayBuffer(); on(b.byteLength); return b; } const rd = r.body.getReader(), l = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; l.push(value); n += value.length; on(value.length); } const o = new Uint8Array(n); let p = 0; for (const c of l) { o.set(c, p); p += c.length; } return o.buffer; }
async function one(name, tier, on) {
  const e = MAN.items[name], g = await loader.parseAsync(await bytes(`${BASE}${tier}/${name}.glb?v=${MAN.v || 0}`, on), BASE); const all = []; let src = null; g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (o.isMesh) all.push(o); }); src = all[0]; if (!src || all.length !== 3) throw new Error(name + ' 里的网格不对（应当是近、中、远三套）');
  // 压缩过的整数坐标换回最长边 = 1 的小数，矩阵就不用再带一层
  const a = src.geometry, geo = new THREE.BufferGeometry(), P = a.attributes.position, N = a.attributes.normal, U = a.attributes.uv, n = P.count, p = new Float32Array(n * 3), q = new Int8Array(n * 4), w = new Uint16Array(n * 2), v = new THREE.Vector3(), rep = e.rep || 1; // rep：贴图绕一圈重复几次（青花碗），坐标先除掉，靠贴图的 repeat 乘回来
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(src.matrixWorld); p.set([v.x, v.y, v.z], i * 3); q[i * 4] = Math.round(N.getX(i) * 127); q[i * 4 + 1] = Math.round(N.getY(i) * 127); q[i * 4 + 2] = Math.round(N.getZ(i) * 127); w[i * 2] = Math.round(U.getX(i) * 65535 / 4095 / rep); w[i * 2 + 1] = Math.round(U.getY(i) * 65535 / 4095); }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(q, 4), 3, 0, true)); geo.setAttribute('uv', new THREE.BufferAttribute(w, 2, true)); geo.computeBoundingBox(); geo.computeBoundingSphere();
  if (e.mat?.bud?.stem) { const F = a.attributes._fib; if (!F) throw new Error(name + ' 缺茎的坐标 _FIB'); const f = new Float32Array(n * 4); for (let i = 0; i < n; i++) f.set([F.getX(i) / 8192, F.getY(i) / 8192, F.getZ(i) / 8192, F.getW(i) / 8192], i * 4); geo.setAttribute('fib', new THREE.BufferAttribute(f, 4)); }
  { const I = all.map(o => o.geometry.index.array), T = new Uint16Array(I.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of I) { T.set(x, o); o += x.length; } geo.setIndex(new THREE.BufferAttribute(T, 1)); setLevels(geo, I.map(x => x.length), Math.max(...e.size), seenOf(name, tier)); geo.userData.lod.low = tier === 'low'; } // 近、中、远三段面接在一起
  a.dispose();
  for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = src.material[k]; if (!t || !t.image) throw new Error(`${name} 缺贴图 ${k}`); t.repeat.set(rep, 1); t.offset.set(0, 0); t.rotation = 0; t.updateMatrix(); }
  return { geo, mat: material(src.material, e.mat || {}, tier) };
}
let manP = null; const manifest = () => manP ??= (async () => await early(BASE + 'manifest.json') || fetch(BASE + 'manifest.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('没有模型清单 assets/manifest.json'); return r.arrayBuffer(); }))().then(b => { MAN = JSON.parse(new TextDecoder().decode(b)); NAMES = namesOf('food'); });
export const namesOf = set => Object.keys(MAN.items).filter(k => (MAN.items[k].set || 'food') === set), infoOf = name => MAN.items[name];
async function fetchTier(tier, onProgress, names) {
  await manifest();
  const todo = [...names()].sort((a, b) => MAN.items[b][tier].b - MAN.items[a][tier].b), all = todo.reduce((s, k) => s + MAN.items[k][tier].b, 0), out = {}; let got = 0; const on = n => { got += n; onProgress(Math.min(0.99, got / all)); };
  await Promise.all([...Array(6)].map(async () => { while (todo.length) { const k = todo.shift(); out[k] = await one(k, tier, on); } })); onProgress(1); return out;
}
export async function loadAssets(tier = 'high', onProgress = () => { }, sets = ['food']) { TIER = tier === 'low' ? 'low' : 'high'; Object.assign(lib, await fetchTier(TIER, onProgress, () => [sets].flat().flatMap(namesOf))); return lib; }
const free = o => { o.geo.dispose(); for (const g of (o.oval || new Map()).values()) g.dispose(); for (const t of ['map', 'normalMap', 'roughnessMap']) o.mat[t].dispose(); o.mat.dispose(); };
export function dropAssets(set) { for (const k of namesOf(set)) if (lib[k]) { free(lib[k]); delete lib[k]; } for (const w of [...live]) { const m = w.deref(); if (!m || !lib[m.userData.food]) live.delete(w); } }
const need = k => { const a = lib[k]; if (!a) throw new Error(`没有这个模型：${k}（先 await loadAssets；有的是：${NAMES.join(' ')}）`); return a; };
// 远近分级在 lod.js：每样有近、中、远三段面，点和贴图共用
export const setLOD = v => { LOD.on = v; }; // false：全用最近的那套（出大图可以关）
const reg = (ms, name) => { const o = new THREE.Group(); o.name = name; for (const m of [ms].flat()) { m.name = name; m.castShadow = m.receiveShadow = true; m.userData.food = name; live.add(new WeakRef(m)); hookMesh(m); o.add(m); } return o; };
export function get(name) { const a = need(name); return reg(new THREE.Mesh(a.geo, a.mat), name); }
// 分盘：离得不到 0.9 的算同一盘；5 件以上的盘单独一批，零散的合成一批
function plates(L) { const n = L.length; if (n < 8) return [L]; const id = L.map((_, i) => i), f = i => { while (id[i] !== i) i = id[i]; return i; }; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = L[i].elements, b = L[j].elements; if (Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]) < 0.9) id[f(i)] = f(j); } const M = new Map(); L.forEach((m, i) => { const r = f(i); (M.get(r) || M.set(r, []).get(r)).push(m); }); const big = [...M.values()].filter(l => l.length > 4), rest = [...M.values()].filter(l => l.length < 5).flat(); return rest.length ? [...big, rest] : big; }
export function getInstanced(name, matrices) { const a = need(name); return reg(plates(matrices).map(L => { const m = new THREE.InstancedMesh(a.geo, a.mat, L.length); L.forEach((q, i) => m.setMatrixAt(i, q)); m.instanceMatrix.needsUpdate = true; m.computeBoundingBox(); m.computeBoundingSphere(); return m; }), name); }
// 椭圆盘：直接把圆盘压扁的话，花边在长的两头是两侧的 1.6 倍宽。这里把盘沿照原来的宽窄贴着椭圆走一圈，花纹也按周长匀开，哪一边都一样粗。h：短的一头是长的几成。
// 出来的盘子长半径 1、短半径 h，摆的时候用一样的缩放 (r, r, r)，不要再乘 h
function ovalGeo(a, h) {
  const m = a.oval ||= new Map(), k = h.toFixed(3); if (m.has(k)) return m.get(k); const g0 = a.geo, P = g0.attributes.position, N = g0.attributes.normal, n = P.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), M = 1440, S = [0]; for (let i = 1; i <= M; i++) { const t = (i - 0.5) / M * Math.PI * 2; S.push(S[i - 1] + Math.hypot(Math.sin(t), h * Math.cos(t)) * Math.PI * 2 / M); }
  const L = S[M], c = L / Math.PI / 2, r1 = 0.6, tOf = u => { const s = (u - Math.floor(u)) * L; let lo = 0, hi = M; while (hi - lo > 1) { const e = (lo + hi) >> 1; S[e] <= s ? lo = e : hi = e; } return (lo + (s - S[lo]) / (S[hi] - S[lo])) / M * Math.PI * 2; };
  for (let i = 0; i < n; i++) { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z), t = tOf(Math.atan2(z, x) / Math.PI / 2 + 1), C = Math.cos(t), D = Math.sin(t), l = Math.hypot(h * C, D), nx = h * C / l, nz = D / l, w = (1 - Math.max(r, r1)) * c, f = Math.min(1, r / r1); p.set([(C - nx * w) * f, P.getY(i), (h * D - nz * w) * f], i * 3); const nr = r > 1e-4 ? (N.getX(i) * x + N.getZ(i) * z) / r : 0; q.set([nx * nr, N.getY(i), nz * nr], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', g0.attributes.uv); g.setIndex(g0.index); g.userData.lod = g0.userData.lod; g.setDrawRange(...g0.userData.lod.r[0]); g.computeBoundingBox(); g.computeBoundingSphere(); m.set(k, g); return g;
}
export function getOval(name, h, matrices) { const a = need(name); if (infoOf(name).norm !== 'r') throw new Error(name + ' 不是圆的，做不成椭圆'); return reg([matrices].flat().map(q => { const m = new THREE.Mesh(ovalGeo(a, h), a.mat); m.userData.oval = h; m.applyMatrix4(q); return m; }), name); }
export function sizeOf(name) { const s = MAN?.items[name]?.size; if (!s) throw new Error('没有这个模型：' + name); return { x: s[0], y: s[1], z: s[2] }; }
// 换档：新的一档下载好了再一起换，中间不闪、不缺。别人给材质加过的东西（onBeforeCompile、透明之类）要在 onMaterial(新材质, 旧材质, 名字) 里自己接上
// ready(新的几何和材质, 场景里用着它的一件)：玩到一半换档时，先把贴图传好、着色器编好再换上，一样一样来，不挤在一帧里
export async function retier(tier, onProgress = () => { }, onMaterial = null, ready = null) {
  if (tier === TIER) return; const has = Object.keys(lib), n = await fetchTier(tier, onProgress, () => has), old = { ...lib }; TIER = tier; Object.assign(lib, n); if (onMaterial) for (const k of has) onMaterial(n[k].mat, old[k].mat, k);
  if (ready) for (const k of has) await ready(n[k], [...live].map(w => w.deref()).filter(m => m?.userData.food === k));
  let last = null; for (const w of [...live].sort((a, b) => ((a.deref()?.userData.food || '') < (b.deref()?.userData.food || '') ? -1 : 1))) { const m = w.deref(); if (!m) { live.delete(w); continue; } if (ready && last !== m.userData.food) { last = m.userData.food; await new Promise(requestAnimationFrame); } const a = n[m.userData.food], o = old[m.userData.food]; if (m.userData.oval) m.geometry = ovalGeo(a, m.userData.oval); else if (m.geometry === o.geo) m.geometry = a.geo; if (m.material === o.mat) m.material = a.mat; else for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) for (const q of ['map', 'normalMap', 'roughnessMap']) if (m.material[k] && m.material[k] === o.mat[q]) m.material[k] = a.mat[q]; /* 大麻球、桃子用的是材质的副本：几何换了，贴图也要跟着换，不然对不上，乱成方块 */ if (m.isInstancedMesh) { m.computeBoundingBox(); m.computeBoundingSphere(); } }
  for (const k of has) free(old[k]);
}
export const tierNow = () => TIER;
// 老鼠：带骨头，2 个动作在 userData.animations（idle look_around；别的动作在 view_mouse.js 里现算）。高 0.62，底在 y=0，脸朝 +Z；children[0] 是带骨架的那一层，动作混合器挂在它上面
export async function loadMouse(tier = TIER, onProgress = () => { }) {
  const t = tier === 'low' ? 'low' : 'high'; await manifest(); const all = MAN.mouse[t].b; let got = 0; const g = await loader.parseAsync(await bytes(`${BASE}${t}/mouse.glb?v=${MAN.v || 0}`, n => onProgress(Math.min(0.99, (got += n) / all))), BASE), root = g.scene, w = new THREE.Group(); root.rotation.y = -Math.PI / 2; w.add(root); w.updateMatrixWorld(true);
  let b = new THREE.Box3().setFromObject(w); root.scale.multiplyScalar(0.62 / (b.max.y - b.min.y)); w.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(w); const c = b.getCenter(new THREE.Vector3()); root.position.set(root.position.x - c.x, root.position.y - b.min.y, root.position.z - c.z); let n = 0;
  w.traverse(o => { if (!o.isSkinnedMesh) return; n++; o.castShadow = o.receiveShadow = true; for (const k of ['map', 'normalMap', 'roughnessMap']) if (o.material[k]) o.material[k].anisotropy = t === 'low' ? 2 : 8; }); if (!n || g.animations.length < 2) throw new Error('老鼠模型不对：没有骨头，或者动作不到 2 个'); w.userData.animations = g.animations; w.userData.tier = t; onProgress(1); return w;
}
