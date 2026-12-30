// 着色器合成几种（任务单 28-M 第二轮）。显卡每认识一种新的着色器要停 0.1 秒左右，期间整页都不动（只靠 CSS 动的也停）；一张满桌有九十多种，大半只差「有没有贴图、单面还是双面、带不带顶点颜色、有没有清漆」这种开关。
// 这里把开关从「另编一种」改成「在着色器里看一眼」：没给贴图就跳过那一步，算出来的颜色一点不变。只管 MeshStandard / MeshPhysical；在第一个材质编译以前调一次（pre.js、main.js 都会调，只做第一次）。
//   uber({ cc })   cc：MeshPhysical 都带上清漆那一层（没有清漆的跳过不算）。精细档用；流畅档本来就没有清漆，不带
// 怎么看有没有贴图：three 给空着的贴图位放一张 1×1 的黑图，所以宽大于 1 就是真的有。1×1 的贴图别用。
import * as THREE from 'three';
let done = false;
export function uber({ cc = true } = {}) {
  if (done) return; done = true; const C = THREE.ShaderChunk, P = THREE.ShaderLib.physical;
  const sub = (o, k, a, b) => { if (!o[k].includes(a)) throw new Error('uber.js：three 的 ' + k + ' 里没有 ' + a.slice(0, 60)); o[k] = o[k].replace(a, () => b); }, both = (k, a, b) => sub(C, k, a, `#ifdef UBER\n${b}\n#else\n${a}\n#endif`);
  const maps = [['MAP'], ['ROUGHNESSMAP'], ['METALNESSMAP'], ['EMISSIVEMAP']], on = k => `#ifndef USE_${k}\n#define USE_${k}\n#define ${k}_UV uv\n#endif\n`;
  const head = `#define STANDARD\n#define UBER\n#define HAS( t ) ( textureSize( t, 0 ).x > 1 )\n${maps.map(([k]) => on(k)).join('')}#if ! defined( USE_NORMALMAP ) && ! defined( USE_BUMPMAP )\n#define USE_NORMALMAP\n#define USE_NORMALMAP_TANGENTSPACE\n#define NORMALMAP_UV uv\n#endif\n${cc ? '#if defined( PHYSICAL ) && ! defined( USE_CLEARCOAT )\n#define USE_CLEARCOAT\n#endif\n' : ''}`;
  sub(P, 'vertexShader', '#define STANDARD', head); sub(P, 'fragmentShader', '#define STANDARD', head + '#ifndef DOUBLE_SIDED\n#define DOUBLE_SIDED\n#endif\n#if ! defined( USE_COLOR ) && ! defined( USE_COLOR_ALPHA )\n#define USE_COLOR\n#endif\n'); // 单面的只画得到正面，gl_FrontFacing 一直是真：当双面算结果一样
  // 顶点颜色：没有就是白的
  for (const k of ['color_pars_vertex', 'color_vertex']) sub(C, k, 'defined( USE_BATCHING_COLOR )', 'defined( USE_BATCHING_COLOR ) || defined( UBER )');
  both('map_fragment', 'vec4 sampledDiffuseColor = texture2D( map, vMapUv );', 'vec4 sampledDiffuseColor = vec4( 1. ); if ( HAS( map ) ) sampledDiffuseColor = texture2D( map, vMapUv );');
  both('roughnessmap_fragment', 'vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );', 'vec4 texelRoughness = vec4( 1. ); if ( HAS( roughnessMap ) ) texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );');
  both('metalnessmap_fragment', 'vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );', 'vec4 texelMetalness = vec4( 1. ); if ( HAS( metalnessMap ) ) texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );');
  both('emissivemap_fragment', 'vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );', 'vec4 emissiveColor = vec4( 1. ); if ( HAS( emissiveMap ) ) emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );');
  { const a = '#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )'; sub(C, 'normal_fragment_begin', a, `#if defined( UBER ) && defined( USE_NORMALMAP_TANGENTSPACE ) && ! defined( USE_TANGENT )\n\tmat3 tbn = mat3( 1. ); if ( HAS( normalMap ) ) { tbn = getTangentFrame( - vViewPosition, normal, vNormalMapUv );\n\t#ifndef FLAT_SHADED\n\ttbn[ 0 ] *= faceDirection; tbn[ 1 ] *= faceDirection;\n\t#endif\n\t}\n#el${a.slice(1)}`); }
  { const a = 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n\tmapN.xy *= normalScale;\n\tnormal = normalize( tbn * mapN );'; both('normal_fragment_maps', a, 'vec3 mapN = vec3( 0., 0., 1. ); if ( HAS( normalMap ) ) { mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n\tmapN.xy *= normalScale;\n\tnormal = normalize( tbn * mapN ); }'); }
  if (cc) { sub(C, 'lights_fragment_maps', 'clearcoatRadiance += getIBLRadiance(', 'if ( material.clearcoat > 0. ) clearcoatRadiance += getIBLRadiance('); sub(C, 'lights_physical_pars_fragment', 'clearcoatSpecularDirect += ccIrradiance', 'if ( material.clearcoat > 0. ) clearcoatSpecularDirect += ccIrradiance'); }
}

// 一族材质只差几句话（几种釉、几种石头和木头）：全编进一个着色器，用一个数挑哪几句算。
//   const K = new Kin(); const bit = K.add({ fs, vs: [声明, 代码], uni, 段名: 代码… })    每样小改动登记一次，还一个编号（2 的几次方，几样可以加起来）
//   在 onBeforeCompile 里：K.use(s, 编号) 填好参数；K.fs() 放在 #include <common> 后面；K.at('段名') 放在原来那几句的位置；顶点那边是 K.vs(0)、K.vs(1)。customProgramCacheKey 里带上 K.n
// 每样自己的变量自动改名、提到最外面，前一段算的后一段还能用，几样之间不会撞名。代码里别写 # 开头的行
const cut = (s, stop) => { const L = []; let d = 0, a = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if ('({['.includes(c)) d++; else if (')}]'.includes(c)) { d--; if (!d && c === '}' && stop === ';') { L.push(s.slice(a, i + 1)); a = i + 1; } } else if (!d && c === stop) { L.push(s.slice(a, i)); a = i + 1; } } if (s.slice(a).trim()) L.push(s.slice(a)); return L.map(x => x.trim()).filter(Boolean); };
const bare = s => (s || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' '), TYPE = /^(float|int|bool|vec[234]|mat[234])\s+(?!\w+\s*\()([\s\S]+)$/;
export class Kin {
  constructor() { this.n = 0; this.parts = []; this.decl = [new Set(), new Set()]; this.uni = {}; }
  #glob(k, text) { for (const s of cut(bare(text), ';')) { const m = s.match(/^((?:uniform|varying|attribute)\s+(?:highp\s+)?\w+)\s+([\s\S]+)$/); if (m) for (const v of cut(m[2], ',')) this.decl[k].add(`${m[1]} ${v};`); else this.decl[k].add(s.endsWith('}') ? s : s + ';'); } }
  add({ fs = '', vs = null, uni = {}, ...seg }) {
    const id = this.n++, names = []; if (id > 30) throw new Error('uber.js：一族最多 31 样'); Object.assign(this.uni, uni); this.#glob(0, vs?.[0]); this.#glob(1, fs);
    const out = {}; for (const [k, c0] of Object.entries(seg)) { if (!c0) continue; const c = bare(c0); if (c.includes('#')) throw new Error('uber.js：' + k + ' 里有 # 开头的行，合不了'); out[k] = cut(c, ';').map(s => { const m = s.match(TYPE); if (!m) return s.endsWith('}') ? s : s + ';'; return cut(m[2], ',').map(v => { const [, nm, dim, val] = v.match(/^(\w+)\s*(\[[^\]]*\])?\s*(?:=\s*([\s\S]+))?$/); names.push(nm); this.decl[1].add(`${m[1]} @${nm}${dim || ''};`); return val ? `@${nm} = ${val};` : ''; }).join(' '); }).join(' '); }
    const re = names.length ? new RegExp(`(?<![\\w.@])(${[...new Set(names)].join('|')})(?!\\w)`, 'g') : null, fix = s => (re ? s.replace(re, '@$1') : s).replaceAll('@', `k${id}_`); for (const k in out) out[k] = fix(out[k]); for (const s of [...this.decl[1]]) if (s.includes('@')) { this.decl[1].delete(s); this.decl[1].add(fix(s)); }
    this.parts.push({ id, vs: vs ? bare(vs[1]).replace(/\binstanceMatrix\b/g, 'KIN_M').replace(/\binstanceColor\b/g, 'KIN_C') : '', seg: out }); return 2 ** id;
  }
  at(k) { return this.parts.filter(p => p.seg[k]).map(p => `if ( ( uKin & ${2 ** p.id} ) != 0 ) { ${p.seg[k]} }`).join('\n'); }
  fs() { return '#ifndef USE_MAP\nconst vec2 vMapUv = vec2( 0. );\n#endif\n#if ! defined( USE_COLOR ) && ! defined( USE_COLOR_ALPHA ) && ! defined( USE_INSTANCING_COLOR ) && ! defined( USE_BATCHING_COLOR )\nconst vec3 vColor = vec3( 1. );\n#endif\nuniform int uKin;\n' + /* 前几行只有 ?nouber=1 用得到：不合时没有贴图、没有顶点颜色的，给个空的 */ [...this.decl[1]].join('\n') + '\n'; }
  vs(i) { return i ? this.parts.filter(p => p.vs).map(p => `if ( ( uKin & ${2 ** p.id} ) != 0 ) { ${p.vs} }`).join('\n') : '#ifdef USE_INSTANCING\n#define KIN_M instanceMatrix\n#else\n#define KIN_M mat4( 1. )\n#endif\n#ifdef USE_INSTANCING_COLOR\n#define KIN_C instanceColor\n#else\n#define KIN_C vec3( 1. )\n#endif\nuniform int uKin;\n' + [...this.decl[0]].join('\n') + '\n'; }
  use(s, bits) { const u = s.uniforms; for (const k in this.uni) u[k] ??= this.uni[k]; u.uKin = { value: bits | 0 }; for (const d of [...this.decl[0], ...this.decl[1]]) { const m = d.match(/^uniform\s+(?:highp\s+)?sampler\w+\s+(\w+)/); if (m) u[m[1]] ??= { value: null }; } } // 用不到的贴图位也要放个空的，不然会和别的种类的贴图撞在一个位子上
}

// 蒸笼纸、油泡、桌裙纹样和旗子共用启用混合的光照程序。
// 只合并着色器，原材质的面向、透明度、深度和混合方式照旧。
export function thinSurface(m, kind) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uThinSurface = { value: kind === 'paper' ? 1 : kind === 'bubble' ? 2 : 0 };
    s.fragmentShader = `#ifndef USE_ALPHATEST
#define USE_ALPHATEST
#endif
uniform int uThinSurface;
` + s.fragmentShader
      .replace('#include <normal_fragment_maps>', '$&\nif (uThinSurface == 1) normal *= faceDirection;')
      .replace('#include <aomap_fragment>', '$&\nif (uThinSurface == 1) reflectedLight.indirectDiffuse *= vec3( 2.1, 2.2, 2.4 );')
      .replace('#include <opaque_fragment>', '$&\nif (uThinSurface == 2) { float f = 1. - saturate( dot( normal, normalize( vViewPosition ) ) ); gl_FragColor.a = clamp( .16 + .84 * pow( f, 1.7 ) + dot( reflectedLight.directSpecular, vec3( .6 ) ), 0., 1. ); gl_FragColor.rgb += vec3( 1., .42, .16 ) * ( pow( f, 4. ) * .5 + .03 ); }');
  };
  m.customProgramCacheKey = () => key + '|thinSurface';
  return m;
}
