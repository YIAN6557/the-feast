// 照 layout.js 把一桌菜摆出来。同一段桌子上同样的东西合成一批画（按 z 每 8 一段，看不见的段不画）。
import { LOD } from './lod.js';
import * as THREE from 'three';
import { TABLE, LAYOUT, POT, RICE, BRIDGE, GOAL, CANDLES, CANDLE_SHAPE, riceY, FOREST } from './layout.js';
import { makeMats, spoonGeo, lathe, canvas, clothTextures, borderTex, shouTex, blueTex } from './vessels.js';
import { SURF, AREA, CELL } from './world.js';
import { rng } from './rng.js';
import { Soup } from './soup.js';
const CH = 8, chunk = z => Math.floor((z + 40) / CH), q0 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const mat4 = (x, y, z, sx, sy, sz, yaw = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q0.setFromEuler(E.set(rx, yaw, rz)), new THREE.Vector3(sx, sy, sz));

// 复制一份材质，连着色器的改动一起带上（麻球、桃子要单独调颜色）
export function solidMat(m) { const c = m.clone(), key = m.customProgramCacheKey(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => key; return c; }

// 改粗糙度：竹子是哑光的，高光减半，粗糙度往上抬（笼屉、竹盖）。瓷器的青花在釉底下，不该鼓出来：凹凸压到两成，底层粗糙度有下限，不然烛火会照出贴图压缩的小方块；亮的那层釉不动
const BAMBOO = ['steamerbase', 'steamertop'], CHINA = ['bowl', 'plate', 'teacup', 'dipdish', 'teapot'], BRASS = Object.values(CANDLE_SHAPE).map(c => c.model);
function patch(m, tag, L, uni) { // L：[顶点还是片段, 接在哪一句后面, 加什么]
  const old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, uni); for (const [k, a, b] of L) { if (!s[k].includes(a)) throw new Error('stage.js：' + tag + ' 的着色器里没有 ' + a); s[k] = s[k].replace(a, a + '\n' + b); } }; m.customProgramCacheKey = () => key + '|' + tag; return m;
}
const FS = 'fragmentShader', VS = 'vertexShader', rough = (m, tag, code) => patch(m, tag, [[FS, '#include <roughnessmap_fragment>', code]]);
const matte = m => { m.specularIntensity *= 0.5; rough(m, 'matte', 'roughnessFactor = mix( roughnessFactor, 1., .55 );'); }, glaze = m => { m.normalScale.multiplyScalar(0.2); patch(m, 'glaze', [[FS, '#include <roughnessmap_fragment>', 'roughnessFactor = max( roughnessFactor, .17 );'], [FS, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 1.3;']]); }; // 瓷薄，背光的一面也透一点亮
// 小茶杯、酒杯：浅的粉青釉，只留原来贴图的深浅，不留墨绿
const fen = m => patch(m, 'fen', [[FS, '#include <map_fragment>', 'diffuseColor.rgb = vec3( .46, .66, .585 ) * mix( .74, 1.12, smoothstep( .03, .5, dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ) ) );']]);
// 青花的蓝：夜里背光的地方会黑成一团，把蓝的地方提亮，白的不动
const cobalt = m => patch(m, 'cobalt', [[FS, '#include <map_fragment>', '{ vec3 d = diffuseColor.rgb; float b = smoothstep( .015, .14, d.b - d.r ) * smoothstep( .5, .12, d.g ); diffuseColor.rgb = d + b * ( d * .9 + vec3( .012, .035, .10 ) ); }']]);
// 大茶碗：形状还是茶杯那只，釉换成象牙白，碗口一圈青花边和金线是 bowl 那张贴图绕着圈重复 6 次，和盘子、碗是一套。band：bowl 的颜色图；外壁才有花，里面是素的
const bigU = { tBand: { value: null } }, HRIM = 1.611, ivory = m => patch(m, 'ivory', [[VS, '#include <common>', 'varying vec4 vCup;'], [VS, '#include <begin_vertex>', 'vCup = vec4( position, dot( normal.xz, normalize( position.xz + 1e-5 ) ) );'], [FS, '#include <common>', 'varying vec4 vCup; uniform sampler2D tBand; float cupG;'],
  [FS, '#include <map_fragment>', `{ float a = atan( vCup.z, vCup.x ) / 6.2831853, b = fract( a ), v = .218 + ( ${HRIM} - vCup.y ) * .76, on = max( smoothstep( -.05, .12, vCup.w ), smoothstep( ${HRIM - 0.03}, ${HRIM - 0.01}, vCup.y ) ) * step( v, .655 ); vec2 dx = vec2( abs( dFdx( a ) ) < abs( dFdx( b ) ) ? dFdx( a ) : dFdx( b ), 0. ), dy = vec2( abs( dFdy( a ) ) < abs( dFdy( b ) ) ? dFdy( a ) : dFdy( b ), 0. ); dx = vec2( dx.x * 6., dFdx( v ) ); dy = vec2( dy.x * 6., dFdy( v ) );
    vec3 c = mix( vec3( .625, .625, .60 ), textureGrad( tBand, vec2( a * 6., v ), dx, dy ).rgb, on ); cupG = on * smoothstep( .12, .28, c.r - c.b ); c += vec3( .012, .04, .15 ) * smoothstep( .0, .25, c.b - c.r ); diffuseColor.rgb = c * vec3( 1.48, 1.41, 1.23 ); }`], [FS, '#include <metalnessmap_fragment>', 'metalnessFactor = max( metalnessFactor, cupG * .8 ); roughnessFactor = mix( roughnessFactor, .32, cupG );']], bigU);

// 烛台是旧铜：头顶的烛火照不到弯臂朝镜头的那面，金属又没有漫反射，走近了就黑成剪影。补几样：周围的反光多收一点；桌布反上来一点光；火苗在上方，朝上的面和轮廓边上带一道暖的反光。只是旧铜，不发亮
const brass = m => patch(m, 'brass', [[FS, '#include <roughnessmap_fragment>', 'roughnessFactor = max( roughnessFactor, .38 );'], [FS, '#include <aomap_fragment>', `{ vec3 bN = normalize( normal ), bV = normalize( vViewPosition ), bW = inverseTransformDirection( bN, viewMatrix ); float bE = pow( 1. - saturate( dot( bN, bV ) ), 2.2 ), bU = saturate( bW.y * .5 + .5 );
  vec3 bC = diffuseColor.rgb * 1.15 + vec3( .042, .021, .009 ); reflectedLight.indirectSpecular *= 2.2; reflectedLight.directSpecular += texelRoughness.r * bC * ( vec3( 1., .62, .30 ) * ( .07 + .5 * bU * bU + 1.7 * bE * ( .35 + .65 * bU ) ) + vec3( .75, .66, .36 ) * ( 1. - bU ) * ( .05 + .20 * pow( saturate( dot( bN, bV ) ), 2. ) ) + vec3( .30, .42, .62 ) * .3 * bE * ( 1. - bU ) ); }`]]);

// 蜡身靠近火苗的上半截透橙光：离自己那根烛芯越近越亮，棉芯不亮。wt：烛芯顶在模型里多高；v：模型竖着放大多少
function litWax(m, kind) {
  const { v } = CANDLE_SHAPE[kind], wt = kind === 'tree' ? 'length( position.xz ) < .16 ? 1. : .8' : '1.', old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); const put = (k, a, b) => { if (!s[k].includes(a)) throw new Error('stage.js：蜡的着色器里没有 ' + a); s[k] = s[k].replace(a, b); }; put('vertexShader', '#include <common>', '#include <common>\nvarying float vLit;'); put('vertexShader', '#include <begin_vertex>', `#include <begin_vertex>\n{ float k = clamp( 1. - ( ( ${wt} ) - position.y ) * ${v.toFixed(2)} / .5, 0., 1. ); vLit = k * k * ( 1.6 - .6 * k ); }`); put('fragmentShader', '#include <common>', '#include <common>\nvarying float vLit;'); put('fragmentShader', '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float wax = smoothstep( .08, .3, diffuseColor.g ); totalEmissiveRadiance += diffuseColor.rgb * mix( vec3( .85, .26, .05 ), vec3( 1.2, .62, .2 ), vLit ) * vLit * wax * .8; }'); };
  m.customProgramCacheKey = () => key + '|wax' + kind;
}

// 桌上的烛光：离火苗近的地方封顶，蜡的滴痕、竹丝、桌布的织纹才看得见；够不到封顶线的地方一点不变，整张桌子的明暗就不变。头顶铁烛圈照得正亮的地方，封顶线再低一点
// 火苗：以前整张片朝着镜头，低头看就从烛芯上滑下来；现在立在烛芯上，近处不再把后面的东西叠成一片白。外面那圈光晕，镜头越近收得越小
// 大厅的光和火苗的画法写在 hall.js 里，这里只接着改桌面上空这一块；那边的写法变了会报错，不会悄悄失效
function softCandles(scene) {
  const C = THREE.ShaderChunk, k = 'lights_fragment_begin', a = 'if ( he > .002 ) {'; if (!C[k].includes('hallVol(') || C[k].includes('heTop')) return; if (!C[k].includes(a)) throw new Error('stage.js：hall.js 里算烛光的那一段变了，近处封顶插不进去');
  C[k] = C[k].replace(a, `if ( ht > 0. && he > .5 ) { float heTop = mix( 1.15, .7, saturate( hallPool( hp ) * 1.2 * hn.y ) ), q = max( 0., he - heTop ); he = mix( he, min( he, heTop + q / ( 1. + q * 1.5 ) ), ht ); }\n\t` + a);
  const f = scene.getObjectByName('flames'), m = f?.material; if (!m) return; const put = (s, a, b) => { if (!m[s].includes(a)) throw new Error('stage.js：火苗的着色器里没有 ' + a); m[s] = m[s].replace(a, b); };
  put('vertexShader', 'varying vec2 vP;', 'varying float vT; varying vec2 vP;'); put('vertexShader', 'vP = position.xy * R / a.w;', 'vT = step( .3, a.w ) * step( a.w, .36 ); float dT = length( ( viewMatrix * vec4( a.xyz, 1. ) ).xyz ); R = mix( R, max( a.w * .6, min( R, dT * .3 ) ), vT ); vP = position.xy * R / a.w;');
  put('vertexShader', 'vG *= vis;', 'vG *= vis * mix( 1., mix( .35, 1., smoothstep( 1.2, 5., dT ) ) * ( b.x < 1.6 ? .72 : 1. ), vT );');
  put('vertexShader', 'm.xy += position.xy * R;', 'vec3 fU = normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ), fX = normalize( cross( normalize( m.xyz ), fU ) ); m.xyz += mix( vec3( position.xy, 0. ), fX * position.x + fU * position.y, vT ) * R;');
  put('fragmentShader', 'varying vec2 vP;', 'varying float vT; varying vec2 vP;'); put('fragmentShader', ', 1. ); }', ', vT * f * .8 ); }');
  Object.assign(m, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, needsUpdate: true }); // 桌上的火苗遮住一点后面的东西；别的火苗 alpha 是 0，和原来的叠加一样
}
export function buildStage(scene, A, tier = 'high', heights = null) { // heights：data/world.bin 读出来的高度图，算贴地的暗影用；烘的时候还没有，就不画
  LOD.coarse = tier === 'low' ? 1 : 1.4; // 高画质的菜和碗碟早一点换成粗的（1080 的画面上差不到 4 个像素），同屏少十几万面
  const M = makeMats(tier), G = { disc: new THREE.CircleGeometry(1, tier === 'low' ? 24 : 48).rotateX(-Math.PI / 2), spoon: spoonGeo(tier) }, riceM = riceMat(tier), root = new THREE.Group(), bake = [], batches = new Map(), foods = new Map(), S = { root, M, G, bake, trees: null, dyn: {} }; scene.add(root);
  softCandles(scene); const add = (geo, mat, surf, m, z, shadow = true) => { const k = geo.uuid + mat.uuid + chunk(z) + surf; let b = batches.get(k); if (!b) batches.set(k, b = { geo, mat, surf, list: [], shadow }); b.list.push(m); };
  // 模型做的器皿（assets.js 的 table 组，半径都是 1）：半径 r，竖着放大 v
  const models = new Map(), ovals = new Map(), ware = (name, surf, x, y, z, r, v, yaw = 0, look = name) => { const k = [name, surf, chunk(z), look].join('|'); (models.get(k) || models.set(k, []).get(k)).push(mat4(x, y, z, r, v, r, yaw)); };
  for (const v of LAYOUT.vessels) { const { t, x, y, z, r, h, yaw } = v;
    if (t === 'plate') ware('plate', SURF.china, x, y, z, r, r * PLATE_V * (v.sy || 1), yaw + spin(x, z));
    else if (t === 'oval') { const k = h + '|' + chunk(z); (ovals.get(k) || ovals.set(k, []).get(k)).push(mat4(x, y, z, r, r * PLATE_V, r, yaw)); }
    else if (t === 'bowl' || t === 'ricebowl') { ware('bowl', SURF.china, x, y, z, r, h / A.infoOf('bowl').hr, yaw + spin(x, z)); if (v.soup) add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.62, z, r * 0.815, 1, r * 0.815), z, false); else if (t === 'ricebowl') add(dome(), riceM, SURF.rice, mat4(x, y + h * 0.75, z, r * 0.9, r * 0.62, r * 0.9, yaw), z); }
    else if (t === 'cup') { ware('teacup', SURF.china, x, y, z, r, h / A.infoOf('teacup').hr, spin(x, z), v.v === 'blue' ? 'teacup' : 'bigcup'); if (v.soup) add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.78, z, r * 0.855, 1, r * 0.855), z, false); }
    else if (t === 'dip') { ware('dipdish', SURF.china, x, y, z, r, h / A.infoOf('dipdish').hr, spin(x, z)); add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.66, z, r * 0.878, 1, r * 0.878), z, false); }
    else if (t === 'steamer') ware('steamerbase', SURF.wood, x, y, z, r, h / A.infoOf('steamerbase').hr, yaw + spin(x, z));
    else if (t === 'lid') ware('steamertop', SURF.wood, x, y, z, r, r, yaw + spin(x, z));
    else if (t === 'step') { // 盖着竹盖的蒸笼：盖沿的高度 = h，从桌布到盖沿直上直下，中间没有能踩着爬上去的台阶。flat：垫脚的那两只，盖子压平，站上去离锅沿还差一跳
      const { hr } = A.infoOf('steamerbase'), top = r * (v.flat ? 0.3 : 0.9), hb = h - LID_RIM * top, n = [1, 2, 3].reduce((a, i) => { const q = Math.abs(Math.log(hb / r / (hr * i))); return q < a[0] ? [q, i] : a; }, [9, 0])[1], a0 = yaw + spin(x, z);
      for (let i = 0; i < n; i++) ware('steamerbase', SURF.wood, x, y + hb * i / n, z, r * (1 - i * 0.012), hb / n / hr, a0 + i * 2.1); ware('steamertop', SURF.wood, x, y + hb, z, r, top, a0 + 1); }
    else if (t === 'teapot') { const s = h / A.infoOf('teapot').hr; ware('teapot', SURF.china, x, y, z, s, s, yaw); }
    else if (t === 'spoon') add(G.spoon, M.por, SURF.china, mat4(x, y, z, r, r, r, yaw), z);
    else throw new Error('不认识的器皿：' + t);
  }
  // 烛台和蜡身（火苗归 hall.js）
  for (const [kind, { model, wicks }] of Object.entries(CANDLE_SHAPE)) { const e = A.infoOf(model); if (JSON.stringify(e.wicks) !== JSON.stringify(wicks)) throw new Error('layout.js 里的烛芯位置和模型清单对不上：' + model); litWax(A.get(e.wax).children[0].material, kind); }
  for (const c of CANDLES) { const { model, v, w } = CANDLE_SHAPE[c.kind]; for (const n of [model, A.infoOf(model).wax]) ware(n, SURF.copper, c.x, c.y, c.z, w, v, c.yaw); }
  S.onMaterial = (m, old, name) => { for (const [kind, { model }] of Object.entries(CANDLE_SHAPE)) if (A.infoOf(model).wax === name) litWax(m, kind); if (BAMBOO.includes(name)) matte(m); if (CHINA.includes(name)) glaze(m); if (name === 'bowl') { if (!m.userData.blue) { const a = m.map, t = blueTex(tier === 'low' ? 1024 : 2048, a.image); t.repeat.copy(a.repeat); t.offset.copy(a.offset); t.channel = a.channel; m.map = t; m.userData.blue = 1; } bigU.tBand.value = m.map; if (old) S.thinRim?.(); } if (name === 'teapot') cobalt(m); if (BRASS.includes(name)) brass(m); if (name === 'teacup') { const b = S.ivory || (S.ivory = solidMat(m)); if (old) Object.assign(b, { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, clearcoat: m.clearcoat }); else ivory(b); fen(m); } if (name === 'hotpot') m.color.setRGB(1.7, 1.6, 1.5); /* 锅里暗，铜色提一点 */ }; for (const n of [...BAMBOO, ...CHINA, ...BRASS, 'hotpot']) S.onMaterial(A.get(n).children[0].material, null, n); // 换档以后新的蜡也要透光，新的竹子也要哑光
  for (const [k, l] of models) { const [name, surf, , look] = k.split('|'), o = A.getInstanced(name, l); if (look === 'bigcup') for (const c of o.children) c.material = S.ivory; tintEach(o, TINT[look]); root.add(o); bake.push([o, +surf]); }
  for (const [k, l] of ovals) { const o = A.getOval('plate', parseFloat(k), l); root.add(o); bake.push([o, SURF.china]); }
  for (const b of batches.values()) { const o = new THREE.InstancedMesh(b.geo, b.mat, b.list.length); b.list.forEach((m, i) => o.setMatrixAt(i, m)); o.castShadow = b.shadow; o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); bake.push([o, b.surf]); }
  for (const f of LAYOUT.foods) { const k = f.k + '|' + chunk(f.z); (foods.get(k) || foods.set(k, []).get(k)).push(mat4(f.x, f.y, f.z, f.s, f.s, f.s, f.yaw, f.rx, f.rz)); }
  for (const [k, l] of foods) { const o = A.getInstanced(k.split('|')[0], l); root.add(o); bake.push([o, SURF.food]); }
  S.trees = A.getInstanced('broccoli', LAYOUT.trees.map(f => mat4(f.x, f.y, f.z, f.s, f.s, f.s, f.yaw))); root.add(S.trees);
  { // 西兰花的茎和盘面相接的地方：一圈暗，跟着盘面的高低贴（盘子中间平、边上翘）
    const { x: X, z: Z, R, flat } = FOREST, PR = [[0, 0.0549], [0.42, 0.0583], [0.6, 0.0432], [0.68, 0.0629], [0.76, 0.1139], [0.85, 0.2286], [0.98, 0.3106], [1.1, 0.3106]], hAt = r => { r = Math.min(1.09, r / R); let i = 1; while (PR[i][0] < r) i++; const [a, b] = [PR[i - 1], PR[i]]; return (a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0])) * R * flat * PLATE_V; };
    const P = [], C = [], I = [], n = 18, ring = [[0, 0.85], [0.42, 0.85], [0.56, 0.56], [0.74, 0.22], [1, 0]]; for (const f of LAYOUT.trees) { const b = P.length / 3, k = f.s * 0.37; for (const [q, a] of ring) for (let i = 0; i < n; i++) { const g = i / n * Math.PI * 2, x = f.x + Math.cos(g) * q * k, z = f.z + Math.sin(g) * q * k, r = Math.hypot(x - X, z - Z); P.push(x, hAt(r) + 0.006, z); C.push(0.01, 0.014, 0.004, r > R * 0.97 ? 0 : a); } for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; I.push(a, c, a + n, c, c + n, a + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); o.renderOrder = 2; o.name = 'treefoot'; root.add(o); }

  const solo = (geo, mat, surf, x, y, z, parent = root) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); if (surf >= 0) bake.push([o, surf]); return o; };
  // 大铜锅：宽锅沿能站，中间一根炭火烟囱（火山）。汤面的内外圈都藏在铜壁里
  const one = (name, surf, x, z, r, v, yaw = 0) => { const o = A.get(name); o.position.set(x, 0, z); o.rotation.y = yaw; o.scale.set(r, v, r); root.add(o); if (surf >= 0) bake.push([o, surf]); return o; };
  { const { x, z, R, lip, broth, chim } = POT, s = R + lip; one('hotpot', SURF.copper, x, z, s, s); solo(new THREE.RingGeometry(chim.r0 * 0.9, R - 0.05, tier === 'low' ? 64 : 160, 1).rotateX(-Math.PI / 2), M.broth, SURF.broth, x, broth, z).castShadow = false; solo(new THREE.CircleGeometry(chim.r1 * 0.9, 32).rotateX(-Math.PI / 2), M.ember, SURF.copper, x, chim.h - 0.22, z).castShadow = false; }
  S.soup = new Soup(root, tier); // 辣椒、葱花、水泡；等 view_traps.js 把浮块的形状给它
  // 大饭碗和米饭山
  { const { x, z, R, H } = RICE; const big = one('bowl', -1, x, z, R, (H + 0.02) / A.infoOf('bowl').hr, 0.4).children[0];
    // 踩上去的手感照原来那只碗（外壁、碗口和看到的差不到 0.1）：从饭山滑下来，碗口那一下正好把老鼠弹出去，麻球追的节奏靠它。这个形状不画，只给 bake.mjs 量高低
    const feel = new THREE.Mesh(lathe([[0, 0.05], [R * 0.36, 0.05], [R * 0.4, 0], [R * 0.45, 0.05], [R * 0.74, H * 0.34], [R * 0.94, H * 0.74], [R, H], [R * 0.982, H + 0.02], [R * 0.92, H * 0.74], [R * 0.7, H * 0.4], [0, H * 0.2]], 128, 48), M.por); feel.position.set(x, 0, z); bake.push([feel, SURF.china]); (S.thinRim = () => { const old = big.userData.thin; big.geometry = big.userData.thin = thinRim(A.get('bowl').children[0].geometry, feel.geometry, (H + 0.02) / A.infoOf('bowl').hr); old?.dispose(); })();
    const r = solo(riceGeo(tier), riceM, SURF.rice, x, RICE.base, z); r.name = 'rice'; if (tier !== 'low') root.add(S.grains = grains(M, 2600)); }
  // 筷子桥
  { const a = new THREE.Vector3(...BRIDGE.a), b = new THREE.Vector3(...BRIDGE.b), d = b.clone().sub(a).normalize(), off = new THREE.Vector3(-d.z, 0, d.x).normalize(), L = BRIDGE.L; for (const s of [-1, 1]) { const o = solo(new THREE.CylinderGeometry(BRIDGE.r1 * 1.1, BRIDGE.r0, L, 20), M.lacq, -1, 0, 0, 0); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); o.position.copy(a).addScaledVector(off, BRIDGE.gap * s).addScaledVector(d, L / 2 - 0.5); for (const e of [L / 2 - 0.5, L / 2 - 0.62, L / 2 - 1.1]) { const t = new THREE.Mesh(new THREE.TorusGeometry(BRIDGE.r1 * 1.12, 0.013, 8, 28), M.gold); t.rotation.x = Math.PI / 2; t.position.y = e; o.add(t); } } }
  // 高脚盘
  { const { x, z, r, h, dish } = GOAL; solo(lathe([[0, 0], [r, 0], [r, 0.08], [r * 0.8, 0.18], [0.2, 0.45], [0.15, 0.9], [0.24, 1.15], [0.15, 1.4], [0.16, h - 0.45], [0.42, h - 0.24], [dish * 0.8, h - 0.1], [dish, h + 0.06], [dish * 0.97, h + 0.08], [dish * 0.78, h], [0, h - 0.02]], 72, 90), M.lacq, SURF.stand, x, 0, z); for (const [y, q] of [[0.09, r * 1.0], [1.15, 0.245], [h + 0.07, dish * 0.985]]) { const t = solo(new THREE.TorusGeometry(q, 0.022, 8, 72), M.gold, -1, x, y, z); t.rotation.x = Math.PI / 2; } tower(root, A, M, tier); }
  S.cloth = cloth(root, tier, heights && contact(heights, tier));
  S.tris = () => { let n = 0; scene.traverse(o => { if (o.isMesh && o.visible) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); }); return Math.round(n); };
  return S;
}
// 同一样东西每只深浅不一样：按摆的位置定，每次打开都一样。[深浅差多少, 冷暖差多少, 整体乘的红、绿、蓝]。笼屉的木色原来偏红偏暗，调得和竹盖是一套
const LID_RIM = 0.172 /* 竹盖模型的盖沿多高 */, PLATE_V = 0.45 /* 盘子压浅：盘沿和以前一样矮，走得上去 */, TINT = { steamerbase: [0.17, 0.07, 2.15, 2.75, 2.35], steamertop: [0.15, 0.06, 1.75, 1.75, 1.75], bowl: [0.06, 0.03, 1.2, 1.17, 1.1], teapot: [0.03, 0.02, 1.34, 1.31, 1.25], plate: [0.04, 0.05, 1.08, 1.08, 1.08], teacup: [0.13, 0.1, 1, 1, 1], bigcup: [0.05, 0.04, 1, 1, 1], dipdish: [0.16, 0.08, 1.7, 1.7, 1.65] }, rnd1 = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }, spin = (x, z) => rnd1(x, z, 1) * 6.2832;
function tintEach(o, t) { if (!t) return; const m4 = new THREE.Matrix4(), c = new THREE.Color(); o.traverse(m => { if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); const [x, y, z] = m4.elements.slice(12, 15), l = 1 + (rnd1(x + y * 3.7, z, 2) * 2 - 1) * t[0], w = (rnd1(x + y * 3.7, z, 3) * 2 - 1) * t[1]; m.setColorAt(i, c.setRGB(t[2] * l * (1 + w * 0.5), t[3] * l, t[4] * l * (1 - w))); } }); }
// 小饭碗里的饭：和大饭山同一张米粒贴图
let DG; function dome() { if (DG) return DG; const g = new THREE.SphereGeometry(1, 36, 12, 0, 6.2832, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.03 * Math.sin(x * 9) * Math.cos(z * 8 + y * 5); p.setXYZ(i, x * k, y * k, z * k); g.attributes.uv.setXY(i, x * 0.5, z * 0.5); } g.computeVertexNormals(); return DG = g; }

// 东西和桌布挨着的地方暗下去，不然小菜、小碟看着像浮着。照玩法用的高度图（data/world.bin）算一张图，画进桌布自己的颜色里：
// 圆的、长的、歪的都贴着真的脚印，也不会从盘子底下透上来（以前另垫黑圆片，远看透过盘面，就是西兰花盘子里那圈黑）
function contact(b, tier) {
  const q = tier === 'low' ? 3 : 2, w = AREA.nx / q | 0, h = AREA.nz / q | 0, A = new Float32Array(w * h), B = new Float32Array(w * h); // A 贴着布的（窄而黑），B 高的、悬着一点的（宽而淡）
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * q + (q >> 1)) * AREA.nx + i * q + (q >> 1), t = b.top[k], u = b.bot[k]; if (t < 0.03 || u > 1.2) continue; const g = Math.max(0, u); A[j * w + i] = Math.max(0, 1 - g / 0.09) * Math.min(1, t / 0.12); B[j * w + i] = Math.exp(-g * 2.6) * Math.min(1, t / 0.75); }
  const blur = (F, r) => { const T = new Float32Array(w * h); for (let n = 0; n < 2; n++) { for (let j = 0; j < h; j++) { let s = 0; for (let i = -r; i < w; i++) { if (i + r < w) s += F[j * w + i + r]; if (i - r - 1 >= 0) s -= F[j * w + i - r - 1]; if (i >= 0) T[j * w + i] = s / (2 * r + 1); } } for (let i = 0; i < w; i++) { let s = 0; for (let j = -r; j < h; j++) { if (j + r < h) s += T[(j + r) * w + i]; if (j - r - 1 >= 0) s -= T[(j - r - 1) * w + i]; if (j >= 0) F[j * w + i] = s / (2 * r + 1); } } } return F; };
  blur(A, tier === 'low' ? 1 : 2); blur(B, tier === 'low' ? 4 : 6); const O = new Uint8Array(w * h); for (let k = 0; k < O.length; k++) { const a = Math.min(1, A[k] * 1.55), c = Math.min(1, B[k] * 1.5); O[k] = 255 * (1 - 0.70 * a * a * (3 - 2 * a)) * (1 - 0.44 * c * c * (3 - 2 * c)); }
  const t = new THREE.DataTexture(O, w, h, THREE.RedFormat); t.unpackAlignment = 1; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const onCloth = (m, t) => t ? patch(m, 'touch', [[VS, '#include <common>', 'varying vec2 vTc;'], [VS, '#include <begin_vertex>', `vTc = ( ( modelMatrix * vec4( transformed, 1. ) ).xz - vec2( ${AREA.x0}, ${AREA.z0} ) ) / vec2( ${(AREA.nx * CELL).toFixed(4)}, ${(AREA.nz * CELL).toFixed(4)} );`], [FS, '#include <common>', 'varying vec2 vTc; uniform sampler2D tTouch;'], [FS, '#include <opaque_fragment>', 'gl_FragColor.rgb *= texture2D( tTouch, vTc ).r;']], { tTouch: { value: t } }) : m;

// 高脚盘底下的金莲瓣，和盘子上的寿桃塔（塔尖那只大桃子会滚下来，在 view_traps.js）
function tower(root, A, M, tier) {
  const { x, z, h, dish, pile } = GOAL, under = r => { const P = [[0.15, h - 0.5], [0.42, h - 0.25], [dish * 0.8, h - 0.115], [dish, h + 0.03]]; let i = 1; while (i < 3 && r > P[i][0]) i++; const [a, b] = P[i - 1], [c, d] = P[i]; return b + (d - b) * (r - a) / (c - a); };
  // 一瓣：金边、里面往根上变红、几道细筋。自己带一点光，抬头看也不黑
  const pt = canvas(128, 256, (c, W, H) => { const g = c.createLinearGradient(0, H, 0, 0); g.addColorStop(0, '#a3261a'); g.addColorStop(0.45, '#d8612a'); g.addColorStop(1, '#f7c65c'); c.fillStyle = g; c.fillRect(0, 0, W, H); for (let i = -5; i <= 5; i++) { c.strokeStyle = 'rgba(255,214,120,.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(W / 2 + i * 9, H); c.quadraticCurveTo(W / 2 + i * 11, H * 0.4, W / 2 + i * 4, H * 0.06); c.stroke(); } const e = c.createLinearGradient(0, 0, W, 0); for (const [q, a] of [[0, 1], [0.1, 1], [0.17, 0], [0.83, 0], [0.9, 1], [1, 1]]) e.addColorStop(q, `rgba(255,205,92,${a})`); c.fillStyle = e; c.fillRect(0, 0, W, H); });
  const gold = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.36, metalness: 0.35, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: pt, emissiveIntensity: 0.32 }), petals = (n, r0, r1, off, bulge, turn) => { const nu = tier === 'low' ? 4 : 10, nt = tier === 'low' ? 5 : 14, P = [], U = [], I = []; for (let k = 0; k < n; k++) { const b0 = P.length / 3; for (let j = 0; j <= nt; j++) for (let i = 0; i <= nu; i++) { const t = j / nt, u = i / nu * 2 - 1, r = r0 + (r1 - r0) * t, w = Math.PI / n * 1.04 * Math.pow(1 - t ** 5, 0.55), a = (k + turn) / n * 2 * Math.PI + u * w; P.push(x + Math.sin(a) * r, under(r) - off - bulge * (1 - u * u) * Math.sin(Math.min(1, t * 0.95 + 0.08) * Math.PI), z + Math.cos(a) * r); U.push(i / nu, t); } for (let j = 0; j < nt; j++) for (let i = 0; i < nu; i++) { const a = b0 + j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const o = new THREE.Mesh(g, gold); o.castShadow = o.receiveShadow = true; o.name = 'petals'; root.add(o); };
  petals(16, 0.55, dish * 1.0, 0.012, 0.09, 0); petals(12, 0.2, 1.02, 0.05, 0.1, 0.5);
  { const g = lathe([[0.2, under(0.2) - 0.006], [0.42, under(0.42) - 0.006], [0.8, under(0.8) - 0.006], [dish * 0.8, under(dish * 0.8) - 0.02], [dish * 0.985, under(dish) - 0.03]], tier === 'low' ? 32 : 72, 16), o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#a81b14', roughness: 0.4, side: THREE.DoubleSide, emissive: '#8a1408', emissiveIntensity: 0.5 })); o.position.set(x, 0, z); o.receiveShadow = true; root.add(o); }
  // 一层一层码上去，越往上越少；尖朝上微微往外歪，里面塞一根芯子，缝里不透光
  const L = [], rnd = rng(8), s = 0.84, dy = 0.565, n = 7; for (let j = 0; j < n; j++) { const t = j / (n - 1), r = 1.1 * (1 - t) + 0.34 * t, k = Math.max(4, Math.round(2 * Math.PI * r / 0.68)); for (let i = 0; i < k; i++) { const a = (i + (j & 1) * 0.5) / k * 2 * Math.PI, q = s * (0.97 + rnd() * 0.06), y = h + 0.04 + j * dy; L.push(mat4(x + Math.sin(a) * r, y, z + Math.cos(a) * r, q, q, q, a, 0.16 + rnd() * 0.06, 0)); } }
  const o = A.getInstanced('peachbun', L); o.name = 'pile'; o.traverse(m => { if (m.isMesh) { m.material = solidMat(m.material); m.material.color.set('#ffb8a6'); m.material.emissive.set('#ff9c86'); m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = 0.1; } }); root.add(o);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 1.0, pile, 24), new THREE.MeshStandardMaterial({ color: '#7d9a4a', roughness: 0.8, emissive: '#5a3a1a', emissiveIntensity: 0.4 })); core.position.set(x, h + pile / 2, z); root.add(core);
  const cap = new THREE.Mesh(lathe([[0, 0], [0.3, 0], [0.5, 0.05], [0.66, 0.16], [0.63, 0.17], [0.46, 0.08], [0, 0.05]], tier === 'low' ? 20 : 48, 20), gold); cap.position.set(x, h + pile - 0.1, z); cap.castShadow = cap.receiveShadow = true; root.add(cap);
}

// 米饭：表面的米粒画成凹凸贴图，再在上面撒一层真的
function riceMat(tier) {
  const N = tier === 'low' ? 512 : 1024, rnd = rng(31), L = []; for (let i = 0; i < 2600; i++) L.push([rnd() * N, rnd() * N, rnd() * 3.1416, 0.8 + rnd() * 0.4]); const k = N / 1024;
  const draw = (fill, base) => canvas(N, N, x => { x.fillStyle = base; x.fillRect(0, 0, N, N); for (const [X, Y, a, s] of L) for (const dx of X < 40 * k ? [0, N] : X > N - 40 * k ? [0, -N] : [0]) for (const dy of Y < 40 * k ? [0, N] : Y > N - 40 * k ? [0, -N] : [0]) { x.save(); x.translate(X + dx, Y + dy); x.rotate(a); x.scale(s * k, s * k); fill(x); x.restore(); } }, base !== '#000000');
  const map = draw(x => { x.fillStyle = 'rgba(120,104,72,.35)'; x.beginPath(); x.ellipse(2, 4, 25, 11, 0, 0, 7); x.fill(); const g = x.createLinearGradient(0, -10, 0, 10); g.addColorStop(0, '#fffefa'); g.addColorStop(1, '#ece5d2'); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, 23, 9.5, 0, 0, 7); x.fill(); }, '#d9cfb8'), bump = draw(x => { const g = x.createRadialGradient(0, 0, 1, 0, 0, 23); g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#bbbbbb'); g.addColorStop(1, '#333333'); x.scale(1, 0.42); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 23, 0, 7); x.fill(); }, '#000000');
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 3, roughness: 0.62, emissive: '#fff4e0', emissiveIntensity: 0.1 });
}
// 大饭碗看得见的碗沿内壁比踩得到的厚，站在那里脚会陷进去：把内壁收到和 feel 的内壁一样（只改画面）。碗沿那一圈往外收；它下面第一圈直接挪到饭边上，再往下都给米饭盖住了。ky：这只碗竖着放大多少
function thinRim(src, feel, ky) {
  const P = src.attributes.position, N = src.attributes.normal, g = src.clone(), p = new Float32Array(P.count * 3), n = new Float32Array(P.count * 3), F = feel.attributes.position, L = [], EDGE = 0.927;
  for (let i = 0; i < F.count && (!i || Math.abs(F.getX(i)) < 1e-6); i++) L.push([Math.hypot(F.getX(i), F.getZ(i)) / RICE.R, F.getY(i) / ky]); const top = L.reduce((a, q, i) => q[1] > L[a][1] ? i : a, 0); L.splice(0, top); // 从碗口最高处往里走的那一半
  const at = (v, j) => { for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1]; if (v > b[j]) { const k = Math.max(0, (a[j] - v) / (a[j] - b[j])), dr = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dr, dy); return [a[0] + dr * k, a[1] + dy * k, dy / d, -dr / d]; } } return null; }, e = at(EDGE, 0); e[0] += 0.009; // 两圈之间是直的，会鼓出来一点：多挪一点抵掉
  const inner = i => { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z); return r > 0.2 && (x * N.getX(i) + z * N.getZ(i)) / r < 0.35 && N.getY(i) > -0.2; }; let y2 = 0; for (let i = 0; i < P.count; i++) if (inner(i) && P.getY(i) < e[1]) y2 = Math.max(y2, P.getY(i));
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = [N.getX(i), N.getY(i), N.getZ(i)]; const r = Math.hypot(x, z), f = !inner(i) ? null : y >= e[1] ? at(y, 1) : y > y2 - 0.05 ? e : null;
    if (f) { const c = x / r, s = z / r; if (f === e) y = e[1]; x = c * f[0]; z = s * f[0]; if (y < L[0][1] - 0.02) q = [c * f[2], f[3], s * f[2]]; }
    p.set([x, y, z], i * 3); n.set(q, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.computeBoundingSphere(); return g;
}
function riceGeo(tier) { const R = RICE.mr, g = new THREE.RingGeometry(0.001, R, tier === 'low' ? 48 : 120, tier === 'low' ? 24 : 60).rotateX(-Math.PI / 2), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, riceY(x, z)); u.setXY(i, x / 1.7, z / 1.7); } g.computeVertexNormals(); return g; }
function grains(M, N) { const rnd = rng(3), g = new THREE.CapsuleGeometry(0.026, 0.066, 2, 6), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.5, emissive: '#fff4e0', emissiveIntensity: 0.1 }), N), d = new THREE.Object3D(), n = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(); for (let i = 0; i < N; i++) { const a = rnd() * 6.2832, r = RICE.mr * 0.985 * Math.sqrt(rnd()), x = Math.cos(a) * r, z = Math.sin(a) * r, e = 0.02; n.set(riceY(x - e, z) - riceY(x + e, z), 2 * e, riceY(x, z - e) - riceY(x, z + e)).normalize(); t.set(rnd() - 0.5, (rnd() - 0.5) * 0.7, rnd() - 0.5); t.addScaledVector(n, -0.7 * n.dot(t)).normalize(); d.position.set(RICE.x + x, RICE.base + riceY(x, z) + 0.005 + rnd() * 0.02, RICE.z + z); d.quaternion.setFromUnitVectors(Y, t); d.scale.setScalar(0.85 + rnd() * 0.4); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.receiveShadow = true; m.computeBoundingSphere(); return m; }

// 桌布：桌面这一块归这里，两边垂下去的归 hall.js
function cloth(root, tier, tc) {
  const { x: X, z: Z } = TABLE, prof = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; prof.push([X - 0.14 + Math.sin(a) * 0.2, -0.2 + Math.cos(a) * 0.2 - 0.001]); } const xs = [...prof.slice().reverse().map(([x, y]) => [-x, y]), [-5, 0], [-2.5, 0], [0, 0], [2.5, 0], [5, 0], ...prof], ns = xs.length, nz = 160, P = [], U = [], I = [];
  for (let j = 0; j <= nz; j++) { const z = -Z - 0.05 + (2 * Z + 0.1) * j / nz; xs.forEach(([x, y]) => { P.push(x, y + (Math.abs(x) < 6.7 ? -0.003 : 0), z); U.push(x, z); }); } for (let j = 0; j < nz; j++) for (let i = 0; i < ns - 1; i++) { const a = j * ns + i; I.push(a, a + ns, a + 1, a + 1, a + ns, a + ns + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const [map, bump] = clothTextures(tier === 'low' ? 256 : 512), opt = { color: '#1f8f84', map, bumpMap: bump, bumpScale: 0.7, roughness: 0.95 };
  const m = tier === 'low' ? new THREE.MeshStandardMaterial(opt) : new THREE.MeshPhysicalMaterial({ ...opt, sheen: 0.6, sheenColor: new THREE.Color('#7fd6c8'), sheenRoughness: 0.6 }), o = new THREE.Mesh(g, onCloth(m, tc)); o.receiveShadow = true; root.add(o);
  const bt = borderTex(), bm = new THREE.MeshStandardMaterial({ map: bt, transparent: true, roughness: 0.55, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); onCloth(bm, tc); const strip = (len, x, z, ry) => { const g = new THREE.PlaneGeometry(len, 0.62).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.round(len / 1.24)); const s = new THREE.Mesh(g, bm); s.position.set(x, 0.002, z); s.rotation.y = ry; s.receiveShadow = true; s.renderOrder = 1; root.add(s); };
  // 空桌布上的大团寿：金线绣，只画在布上，不挡路
  { const [sm, sb] = shouTex(tier === 'low' ? 1024 : 2048), o = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8).rotateX(-Math.PI / 2), onCloth(new THREE.MeshStandardMaterial({ map: sm, bumpMap: sb, bumpScale: 2.2, transparent: true, roughness: 0.42, metalness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }), tc)); o.name = 'shou'; o.position.set(0, 0.002, -32.95); o.receiveShadow = true; o.renderOrder = 1; root.add(o); }
  strip(2 * Z - 0.9, -6.42, 0, Math.PI / 2); strip(2 * Z - 0.9, 6.42, 0, -Math.PI / 2); strip(2 * 6.1, 0, Z - 0.42, 0); strip(2 * 6.1, 0, -Z + 0.42, 0); return o;
}
