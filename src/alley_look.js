// 巷子的样子（开场用，任务单 34）：光是 Blender 烘好的，这里只管「哪一排灯亮了多少」。
//   const L = await loadAlley(tier) → { geo: {wall, floor, ring, lac, iron, leafL…}, tex, head }     模型和贴图（03_工具/开场重做/巷子/ 出的）
//   const S = looks(U, L, { env, hi })  → { stone, floor, obj, paper, air, specks, own }                材质；own：这里自己的几个数，alley.js 每帧填
// 五排灯各有一张烘好的光（带砖缝、柱子、坛子的影子），亮多少就加多少；离灯近的先亮，慢慢往外爬。
// 湿地、黑釉、铜、漆里映的东西不另画一遍场景：顺着反射的方向算它打到哪面墙、哪盏灯、圆门的哪一格。
import * as THREE from 'three'; import { OUT } from './post.js';
import { early, fetchBytes } from './pre.js';
const at = (tier, f) => new URL(`../assets/alley/${tier === 'low' ? 'low' : 'high'}/${f}`, import.meta.url).href;
// 门开后资源也可能只来半张。下载和首屏共用无进展重试，交给浏览器异步解码和翻转。
export async function alleyTexture(url) {
  const bytes = await early(url) || await fetchBytes(url);
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), {
    imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none'
  });
  const t = new THREE.Texture(image);
  t.needsUpdate = true;
  t.addEventListener('dispose', () => image.close());
  return t;
}
// 两张单通道烘焙图。直接把彩色图传给 R8 要让显卡临时转换格式，
// 先在内存取红通道，分段让出主线程。像素、方向和采样方式不变。
async function redTexture(url) {
  const t = await alleyTexture(url);
  const { width: w, height: h } = t.image;
  const data = new Uint8Array(w * h);
  const c = document.createElement('canvas');
  c.width = w; c.height = Math.min(256, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return t;
  let at = performance.now();
  for (let y = 0; y < h; y += c.height) {
    const n = Math.min(c.height, h - y);
    g.drawImage(t.image, 0, y, w, n, 0, 0, w, n);
    const rgba = g.getImageData(0, 0, w, n).data;
    for (let i = 0; i < w * n; i++) data[y * w + i] = rgba[4 * i];
    if (performance.now() - at > 4) {
      await new Promise(ok => setTimeout(ok, 0));
      at = performance.now();
    }
  }
  t.dispose();
  const out = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  out.generateMipmaps = true; out.magFilter = THREE.LinearFilter;
  out.minFilter = THREE.LinearMipmapLinearFilter;
  out.needsUpdate = true;
  return out;
}
export async function loadAlley(tier) {
  const tx = (f, o = {}) => (o.format === THREE.RedFormat ? redTexture : alleyTexture)(at(tier, f + '.webp')).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = tier === 'low' ? 4 : 8; Object.assign(t, o); return t; }), sr = { colorSpace: THREE.SRGBColorSpace }, one = { format: THREE.RedFormat };
  const [buf, wc, wn, wl, fc, fn, lc, ln, dt, lm] = await Promise.all([fetchBytes(at('high', 'alley.bin')), tx('wall_c', sr), tx('wall_n'), tx('wall_l', one), tx('floor_c', sr), tx('floor_n'), tx('lac_c', { ...sr, wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping }), tx('lac_n', { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping }), alleyTexture(new URL(`../assets/outside/detail.${tier === 'low' ? 'low' : 'high'}.webp`, import.meta.url).href).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = tier === 'low' ? 2 : 8; return t; }), tx('lm', { ...one, generateMipmaps: false, minFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 1 })]);
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), o = 4 + n, geo = {};
  for (const m of head.mesh) { const g = new THREE.BufferGeometry(), A = (k, T, s, z) => g.setAttribute(k, new THREE.BufferAttribute(new T(buf, o + m[z], m.n * s), s, true)); { const b = new THREE.InterleavedBuffer(new Int16Array(buf, o + m.pos, m.n * 4), 4); g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('aRow', new THREE.InterleavedBufferAttribute(b, 1, 3)); } A('normal', Int8Array, 4, 'nrm'); A('uv', Uint16Array, 2, 'uv'); A('lm', Uint16Array, 2, 'lm'); A('color', Uint8Array, 4, 'col'); g.setIndex(new THREE.BufferAttribute(new (m.n < 65536 ? Uint16Array : Uint32Array)(buf, o + m.idx, m.i), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); geo[m.kind] = g; }
  return { geo, tex: { wc, wn, wl, fc, fn, lc, ln, dt, lm }, head };
}

const F = v => (+v).toFixed(5), LAMPS = 5;
// 大门缝里漏出来的光：两扇门之间一条竖着的亮线，照在门板边、门钉侧面、地上、老鼠身上。外景的石头、门板、地面都调它（见 alley.js 的 fireOn）
//   uSlit：x 多亮，y 缝在哪（z），z 缝多宽，w 门底下那条缝多亮
export const SLIT = `uniform vec4 uSlit;
vec3 slitLight( vec3 p, vec3 n ) { if ( uSlit.x <= .001 || p.z < uSlit.y - 1. || p.z > uSlit.y + 46. || abs( p.x ) > 30. ) return vec3( 0. );
  vec2 d = vec2( -p.x, uSlit.y + .55 - p.z ); float r = sqrt( dot( d, d ) + .012 ), out1 = clamp( -d.y / r, 0., 1. ), up = p.y + 7.5; // out1：从缝里往外照，正前方最亮，贴着门板的只沾一点边
  float hole = .55 + .75 * texture2D( uDet, vec2( .37, p.y * .013 ) ).a + .5 * ( texture2D( uDet, vec2( .71, p.y * .05 ) ).a - .5 ) * exp( -r * .5 ); hole *= mix( .55 + .75 * exp( -up * .07 ), 1., .25 ); // 门缝有宽有窄，下面漏得多
  float e = ( max( 0., dot( normalize( d ), n.xz ) ) * .95 + .05 + 1.6 * max( 0., n.y ) * exp( -up * .35 ) ) * ( .10 + .90 * out1 ) / ( .30 + r ) * smoothstep( 47., 38., p.y );
  float b = uSlit.w * max( 0., n.y * .8 + .35 * n.z ) * exp( -up * 1.4 ) * .55 / ( .35 + max( 0., -d.y - .4 ) ) * smoothstep( 15.6, 13., abs( p.x ) ) * ( .5 + texture2D( uDet, vec2( p.x * .04, .2 ) ).a );
  return vec3( 1., .50, .155 ) * uSlit.x * ( e * hole * 4.2 + b ); }
`;
const VS = `varying vec3 vP, vN; varying vec2 vUv, vLm; varying vec4 vC; varying float vR; attribute vec2 lm; attribute vec4 color; attribute float aRow;
void main() { vec4 q = vec4( position.xyz * KS, 1. ); vN = normal; vR = VROW; vUv = uv * UVS; vLm = lm; vC = color * CMUL;
#ifdef USE_INSTANCING
 q = instanceMatrix * q; vN = mat3( instanceMatrix ) * normal;
#endif
 q = modelMatrix * q; vP = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const ROOM = `
varying vec3 vP, vN; varying vec2 vUv, vLm; varying vec4 vC; varying float vR;
uniform sampler2D uDet, tW; uniform float uT, uGlow, uGap, uLit[ ${LAMPS} ], uPap; uniform vec4 uDoor; // uDoor：x 圆门开了多少，y z 厅里那团光在哪（高、深），w 多亮
const vec3 WARM = vec3( 1., .385, .105 ), PAPC = vec3( 1., .55, .205 );
float sq( float x ) { return x * x; }
float lit( float k ) { return uLit[ int( clamp( k + .5, 0., ${F(LAMPS - 1)} ) ) ] * ( 1. + .035 * sin( uT * 9. + k * 5. ) + .03 * sin( uT * 23. + k * 11. ) ); }
float creep( float b, float d2 ) { return b * mix( exp( -d2 * .022 / max( .05, b ) ), 1., smoothstep( .35, 1.02, b ) ); } // 刚点着只照亮灯边上一圈，慢慢爬出去
vec3 lampAt( float k, float s ) { return vec3( s * 12., 13.4, 169. - 14.5 * k ); }
// 圆门：厅里的光从那团火来，穿过格子门落到 p。拉开的地方全透，没拉开的隔着纸，格子影越远越虚
float lat( vec2 q, float g, float b ) { vec2 u = abs( fract( vec2( abs( q.x ) - g, q.y ) / 1.6 + .5 ) - .5 ) * 1.6; float m = smoothstep( .10 - b, .10 + b, min( u.x, u.y ) ), r = length( vec2( abs( q.x ) - g, q.y ) ); m *= smoothstep( .16 - b, .16 + b, abs( r - 7.2 ) ) * smoothstep( .18 - b, .18 + b, abs( r - 3.6 ) ) * smoothstep( .35 - b, .35 + b, abs( q.x ) - g ); return mix( m, .74, smoothstep( .30, 1.1, b ) ); }
float doorT( vec3 p ) { vec3 S = vec3( 0., uDoor.yz ); float t = ( 89. - S.z ) / ( p.z - S.z ); if ( t >= 1. || t <= 0. ) return 0.; vec2 q = mix( S.xy, p.xy, t ) - vec2( 0., 1. ); float b = .06 + 2.2 * ( 1. - t ) * .55, g = uDoor.x * 11., o = 1. - smoothstep( g - b, g + b, abs( q.x ) );
  return ( 1. - smoothstep( 9.8 - b, 9.8 + b, length( q ) ) ) * mix( .34 * lat( q, g, b ), 1., o ); }
vec3 doorOn( vec3 p, vec3 n ) { if ( uDoor.w <= .001 || p.z < 89. ) return vec3( 0. ); vec3 l = vec3( 0., uDoor.yz ) - p; float d2 = dot( l, l ); return vec3( 1., .60, .27 ) * uDoor.w * doorT( p ) * max( 0., dot( l, n ) / sqrt( d2 ) * .92 + .08 ) / ( 1. + d2 * .00042 ); }
// 大门开了多少，外面的冷光就照进来多宽一条
float moonK( vec3 p ) { const vec3 ml = vec3( -.1514, .2838, .9461 ); float t = ( 197. - p.z ) / ml.z; if ( t <= 0. || uGap <= .5 ) return 0.; float w = .35 + t * .05; return ( 1. - smoothstep( uGap - w, uGap + w, abs( p.x + ml.x * t ) ) ) * smoothstep( 44., 34., p.y + ml.y * t ) * smoothstep( 74., 14., t ); }
vec3 wallGlow( vec3 h ) { float k0 = floor( ( 169. - h.z ) / 14.5 + .5 ), e = 0.; for ( int j = -1; j < 2; j ++ ) { float k = k0 + float( j ); if ( k < 0. || k > ${F(LAMPS - 1)} ) continue; float d2 = 9. + sq( h.y - 14. ) + sq( h.z - 169. + 14.5 * k ); e += creep( lit( k ), d2 ) * 13. / ( d2 * sqrt( d2 ) + 9. ); } return WARM * e; }
// 顺着 r 看出去是什么：两边的墙、尽头的圆门、背后的大门、头顶的夜空、一盏盏灯。b：面有多糙（0 是镜子）
vec3 roomR( vec3 p, vec3 r, float b ) { vec3 c = vec3( .004, .007, .015 ); float sx = r.x < 0. ? -1. : 1., tx = ( sx * 15. - p.x ) / ( abs( r.x ) < 1e-3 ? sx * 1e-3 : r.x ), back = step( 0., r.z ), tz = ( mix( 89.7, 199., back ) - p.z ) / ( abs( r.z ) < 1e-3 ? 1e-3 * ( back * 2. - 1. ) : r.z );
  vec3 h = p + r * tx, e = p + r * tz; float side = smoothstep( -.02 - b * .4, .02 + b * .4, ( tz - tx ) / max( 1., tz ) ); // 打到边上还是尽头
  if ( side > .001 ) { vec3 w = wallGlow( h );
#ifdef HI
    vec2 u = vec2( ( sx < 0. ? 176.25 - h.z : h.z - 103.75 ) / 29., ( h.y + 7.5 ) / 33.5 ); vec3 bc = texture2D( tW, u, b * 9. ).rgb; w *= bc * 3.4 * ( 1. - .8 * smoothstep( 1.3 + b * 6., .9, abs( mod( h.z - 103.75 + 7.25, 14.5 ) - 7.25 ) ) );
#else
    w *= .7;
#endif
    c = mix( c, w * smoothstep( 66., 40., h.y ) + vec3( .010, .019, .042 ) * smoothstep( 20., 66., h.y ), side ); }
  if ( side < .999 && tz > 0. ) { vec3 w; if ( back < .5 ) { vec2 q = e.xy - vec2( 0., 1. ); float bl = .15 + b * tz * .8 + b * b * 70., l = length( q ), g = uDoor.x * 11.; w = PAPC * uPap * 1.25 * ( 1.25 - .006 * l * l ) * mix( lat( q, g, bl * .5 ), .74, .15 ) * ( 1. - smoothstep( 9.8 - bl, 9.8 + bl, l ) ); w = mix( w, vec3( .75, .40, .17 ) * ( .5 + .5 * smoothstep( 9., -4., q.y ) ) * ( 1. - smoothstep( 9.8 - bl, 9.8 + bl, l ) ), 1. - smoothstep( g - bl, g + bl, abs( q.x ) ) ); w += WARM * .05 * lit( 4. ) * exp( -abs( e.y - 14. ) * .06 ); } else w = vec3( .036, .062, .125 ) * ( 1. - smoothstep( uGap - b * 60. - 1., uGap + b * 60. + 1., abs( e.x ) ) ) * smoothstep( 46., 30., e.y ) * step( .6, uGap ); c = mix( w, c, side ); }
  float k0 = floor( ( 169. - p.z ) / 14.5 + ( back > .5 ? .5 : .5 ) );
#ifdef HI
  for ( int j = -2; j < 4; j ++ )
#else
  for ( int j = 0; j < 3; j ++ )
#endif
  { float k = k0 + float( j ); if ( k < 0. || k > ${F(LAMPS - 1)} ) continue; float o = lit( k ); if ( o < .01 ) continue; for ( int i = 0; i < 2; i ++ ) { vec3 l = lampAt( k, i == 0 ? -1. : 1. ) - p; float a = dot( l, r ); if ( a <= 0. ) continue; vec3 q = l - r * a; float w = 1.15 + b * a * .9, wy = 1.7 + b * a * 2.2; c += vec3( 1., .36, .085 ) * o * 2.6 * exp( -( q.x * q.x + q.z * q.z ) / ( w * w ) - q.y * q.y / ( wy * wy ) ) * 1.15 * 1.7 / ( w * wy ); } }
  return c; }
`;
// 猫影。和 alley.js 里别的材质用同一段
const LM = `uniform sampler2D tL; uniform float uGain[ 8 ]; float lmap( int i ) { vec2 q = ( clamp( vLm, .0015, .9985 ) + vec2( float( i % 4 ), float( i / 4 ) ) ) / vec2( 4., 2. ); return sq( texture2D( tL, q ).r ) * uGain[ i ]; }
// 烘好的光加起来。own：这一间正中那排灯擦过砖面的明暗；返回漫反射的光，spec 里是灯的高光
// 颜色（暖多少、冷多少）只看这一面朝哪：Nw 是整堵墙的朝向，N 是这个面（砖面、倒角）的朝向；石头的起伏 nb、n 只管变深变浅，不会把蓝和黄搅成一块块花斑
vec3 baked( vec3 p, vec3 N, vec3 Nw, vec3 nb, vec3 n, vec3 v, float own, float a2, inout float spec ) { vec3 dom = vec3( 0. ); float e0 = 0.; float k0 = clamp( floor( ( 169. - p.z ) / 14.5 + .5 ), 0., ${F(LAMPS - 1)} ), e = 0.; for ( int j = -1; j < 2; j ++ ) { float k = k0 + float( j ); if ( k < 0. || k > ${F(LAMPS - 1)} ) continue; float s = p.x < 0. ? -1. : 1.; vec3 l = lampAt( k, s ) - p; float d2 = dot( l, l ), c = creep( lit( k ), d2 ); if ( c < .003 ) continue; l /= sqrt( d2 );
    float t = lmap( int( k + .5 ) ) * c, rn = clamp( ( dot( N, l ) + .10 ) / max( .22, dot( Nw, l ) + .10 ), .10, 1.5 ), r = own >= 0. && abs( vR - k ) < .5 ? own * rn : clamp( ( dot( nb, l ) + .12 ) / max( .22, dot( Nw, l ) + .12 ), 0., 2.2 ); e0 += t * rn; r = t * mix( 1., r, .92 ); e += r; dom += l * r;
    vec3 h = normalize( l + v ); float nh = max( 0., dot( n, h ) ), dd = nh * nh * ( a2 - 1. ) + 1.; spec += t * max( 0., dot( n, l ) ) * a2 / ( dd * dd ) * .10; }
  vec3 lc = normalize( vec3( -p.x * .4, 16. - p.y, 199. - p.z ) ); float c0 = lmap( 6 ) * min( 1., uGap / 15. ), cw = max( 0., dot( Nw, lc ) ) + .16, cold = c0 * clamp( ( dot( nb, lc ) + .16 ) / cw, .12, 2.6 ), pa = uPap * lmap( 5 );
  dom = normalize( dom + lc * cold * .6 + vec3( 0., .1, -1. ) * pa * .6 + N * .02 ); float D = clamp( ( dot( n, dom ) + .30 ) / ( max( 0., dot( nb, dom ) ) + .30 ), .25, 1.9 );
  c0 *= clamp( ( dot( N, lc ) + .16 ) / cw, .10, 1.55 ); const vec3 CC = vec3( .27, .40, .68 ), LU = vec3( .30, .55, .15 ); vec3 am = vec3( .0085, .0098, .0135 ) + vec3( .010, .021, .050 ) * sq( smoothstep( 0., 60., p.y ) ); float ao = .25 + .75 * lmap( 7 );
  vec3 A = WARM * e + PAPC * pa + ( CC * cold + am ) * ao, B = WARM * e0 + PAPC * pa + ( CC * c0 + am ) * ao; return D * B * ( dot( A, LU ) / max( 1e-5, dot( B, LU ) ) ); }
mat3 frame( vec3 N, vec3 p, vec2 uv ) { vec3 a = dFdx( p ), b = dFdy( p ); vec2 c = dFdx( uv ), d = dFdy( uv ); vec3 q = cross( b, N ), r = cross( N, a ), T = q * c.x + r * d.x, B = q * c.y + r * d.y; float m = max( dot( T, T ), dot( B, B ) ); m = m == 0. ? 0. : inversesqrt( m ); return mat3( T * m, B * m, N ); }
`;
const tail = (warm = 1) => `\n col *= 1. - catSh( p ) * uCatL.w * vec3( .97, .95, .92 ); gl_FragColor = vec4( col, 1. );${END}`;

export function looks(U, L, { hi = true, cat = '', kit = {} } = {}) {
  const { tex: T, head } = L, D = hi ? { HI: 1 } : {}, own = { uPap: { value: .2 }, uDoor: { value: new THREE.Vector4(0, 20, 60, 0) } }, base = { ...U, ...own, feastG: { value: OUT }, tW: { value: T.wc }, tL: { value: T.lm }, uGain: { value: head.gain } };
  const vs = (row = '0.', col = 1.6, uv = 8.) => VS.replace('KS', (1 / head.s).toFixed(9)).replace('VROW', row).replace('UVS', F(uv)).replace('CMUL', F(col)), mk = (fs, u, o = {}, v = vs('aRow')) => new THREE.ShaderMaterial({ defines: { ...D }, uniforms: { ...base, ...u }, vertexShader: v, fragmentShader: ROOM + cat + fs, fog: false, ...o });
  // 墙、地、格子和纸共用照明、猫影、色调映射。选材只随每笔绘制变化，同一面内没有分支。
  const SURFACE = LM + SLIT + `
uniform sampler2D tC, tN, tR, tD; varying vec3 vS, vJ; uniform vec4 uK;
  // ── 石墙、石圈、石础、漆柱、漆梁：一个着色器。uK：x 漆（1）还是石头（0），y 法线多深
vec3 wallColor() { vec3 p = vP, N = normalize( vN ), v = normalize( cameraPosition - p ), Nw = N; float dist = distance( cameraPosition, p );
  bool wl = uK.x < .5 && uK.z < .5, sd = wl && vR < 4.5; float fr = 1., ed = 0., dp = 0.; // sd：两侧的墙。模型里每个面自己带着朝向和贴图；fr 是不是正面，ed 磨圆的那道棱，dp 往砖缝里走了多深
  if ( sd ) { float nx = abs( N.x ); Nw = vec3( p.x < 0. ? 1. : -1., 0., 0. ); fr = smoothstep( .80, .985, nx ); ed = smoothstep( .42, .70, nx ) * ( 1. - smoothstep( .90, .995, nx ) ); dp = clamp( ( abs( p.x ) - 14.88 ) / .42, 0., 1. ) * ( 1. - fr ); N = normalize( mix( Nw, N, .92 * smoothstep( 90., 50., dist ) ) ); }
  else if ( wl ) { vec3 fN = cross( dFdx( p ), dFdy( p ) ); fN = normalize( dot( fN, N ) < 0. ? -fN : fN ); N = normalize( mix( N, fN, .92 * smoothstep( 90., 50., dist ) ) ); } // 每个面真的朝哪：砖棱朝灯的那边暖、朝大门的那边冷
  vec3 gN = abs( N ); float mg = max( gN.x, max( gN.y, gN.z ) ), cb = wl && ! sd ? ( 1. - smoothstep( .90, .99, mg ) ) * 2.2 : 0.; vec3 c = texture2D( tC, vUv, cb ).rgb * vC.rgb, m = texture2D( tN, vUv, cb ).xyz; float br = step( .5, vC.a ), ro = m.z; m.xy = ( m.xy * 2. - 1. ) * uK.y * ( 1. - br * .7 ); vec3 n = normalize( frame( N, p, vUv ) * vec3( m.xy, sqrt( max( .05, 1. - dot( m.xy, m.xy ) ) ) ) ), nb = n; float bi = max( 0., BLK - log2( max( 1., dist / 13. ) ) );
  if ( uK.x < .5 ) { vec2 q = ( texture2D( tN, vUv, bi + cb ).xy * 2. - 1. ) * 1.25; nb = normalize( frame( N, p, vUv ) * vec3( q, sqrt( max( .05, 1. - dot( q, q ) ) ) ) ); }
  { float nr = smoothstep( 34., 9., dist ) * ( 1. - uK.x ); if ( nr > .01 ) { vec3 fN = normalize( cross( dFdx( p ), dFdy( p ) ) ); if ( mg > .95 || uK.z > .5 ) fN = gN.x > gN.y && gN.x > gN.z ? vec3( 1., 0., 0. ) : gN.z > gN.y ? vec3( 0., 0., 1. ) : vec3( 0., 1., 0. ); vec3 tU = abs( fN.y ) > .9 ? vec3( 1., 0., 0. ) : normalize( vec3( fN.z, 0., -fN.x ) ), tV = cross( fN, tU ); vec2 q = vec2( dot( p, tU ), dot( p, tV ) ); vec3 d1 = texture2D( tD, q * .17 ).rgb, d2 = texture2D( tD, q.yx * vec2( .61, -.57 ) + .4 ).rgb; vec2 dn = ( d1.xy - .5 ) * 1.5 + vec2( -d2.y + .5, d2.x - .5 ) * 1.1; vec3 tt = tU * dn.x + tV * dn.y; n = normalize( n + tt * nr ); c *= 1. + ( ( d1.b - .5 ) * .9 + ( d2.b - .5 ) * .8 ) * nr; } }
  // 正面在墙面上展开。凿开的侧面从棱向里，改在石料里取样，纹理不会被挤成长条。
  // 以墙厚、砖所在高度和离门距离取坐标，竖缝两边和砖底都能看见颗粒。
  float cut = 1. - fr, sideAO = 1.;
  if ( sd ) {
    vec2 uv = vec2( p.x + .17 * p.z, p.y + .84 * p.z );
    vec3 chip = texture2D( tD, uv * vec2( .106, .125 ) ).rgb;
    float grit = texture2D( tD, uv.yx * vec2( -.286, .328 ) + .18 ).b;
    float g = sq( texture2D( tR, vUv, -.5 ).r ) * 2.6;
    float pits = clamp( 1. + 1.75 * ( chip.b - .5 ) + 1.60 * ( grit - .5 ), .25, 1.52 );
    float shade = mix( .59, .48, smoothstep( .3, .8, -N.y ) );
    sideAO = mix( 1., .16, smoothstep( .06, 1., dp ) );
    c *= mix( 1., shade * sideAO * pits * clamp( g, .32, 1.07 ), cut );
    c *= 1. + ed * ( .40 * smoothstep( .41, .69, chip.b ) - .12 );
  }
  { float nr = smoothstep( 20., 5., dist ) * uK.x * ( 1. - br ); if ( nr > .01 ) { vec3 g = abs( N ); vec2 q = g.x > .6 ? p.zy : g.z > .6 ? p.xy : p.xz; vec4 d1 = texture2D( uDet, q * vec2( .31, .29 ) ), d2 = texture2D( uDet, q.yx * .93 + .4 ); vec2 dn = ( d1.xy - .5 ) * .9 + ( d2.xy - .5 ) * .7; vec3 tt = g.x > .6 ? vec3( 0., dn.y, dn.x ) : g.z > .6 ? vec3( dn.x, dn.y, 0. ) : vec3( dn.x, 0., dn.y ); n = normalize( n + tt * nr * .22 ); c *= mix( 1., .62 + .42 * d1.a + .34 * d2.a, nr * .5 ); } }
  float ow = -1.; if ( uK.x < .5 && vR > -.5 && vR < 4.5 ) { ow = mix( 1., sq( texture2D( tR, vUv, bi * .8 + cb ).r ) * 2.6, .70 * ( 1. - min( 1., cb * .25 ) ) ); ow = mix( 1., ow, fr ); } if ( uK.x < .5 ) ro = max( ro, max( uK.z, .78 ) ); // 石头都是干的：墙脚偏湿的地方会映出灯，被细纹打碎成一粒粒土黄

  if ( br > .5 ) {
    // 柱脚铜箍的上下翻边分别在 .32 和 1.72，沿高 2.1 展开。锈只从两道凹槽往外晕。
    float h = vUv.y * 2.1;
    float d = min( abs( h - .32 ), abs( h - 1.72 ) );
    float grain = texture2D( uDet, vec2( vUv.x * 2., p.y * .27 ) ).a;
    float edge = 1. - smoothstep( .02, .24 + grain * .18, d );
    float patina = edge * ( .12 + .26 * grain );
    float wear = 1. - smoothstep( .0, .09, abs( d - .14 ) );
    c = mix( vec3( .205, .093, .034 ) * ( .86 + .22 * grain + .24 * wear ), vec3( .09,.15,.107 ), patina );
    n = normalize( mix( N, n, .16 ) );
    ro = .47 + .14 * edge - .09 * wear;
  }
  float s = 0., foot = smoothstep( -7.5, -2., p.y ); vec3 e = baked( p, N, Nw, uK.x > .5 ? n : nb, n, v, ow, sq( ro * ro ) + .0004, s ) + doorOn( p, n ) + vec3( .30, .50, 1. ) * .55 * moonK( p ) * max( 0., dot( n, vec3( -.1514, .2838, .9461 ) ) * .8 + .2 );
  if ( N.z > .5 && p.z < 91.8 ) e += WARM * vec3( 1., 1.12, 1.3 ) * .40 * mix( .30, 1., uCatL.w ) * ( .3 + 1.05 * max( 0., dot( n, vec3( -.62, .42, .66 ) ) ) ) * smoothstep( 27., 5., length( ( p.xy - vec2( 0., 24. ) ) * vec2( .82, 1. ) ) ) * min( lit( 3. ), 1.2 ); // 灯在镜头背后，把猫的影子放大打在尽头这面墙上
  float f = .04 + .96 * pow( 1. - max( 0., dot( n, v ) ), 5. ), gl = uK.x * ( 1. - ro ) + br * .9 + ( 1. - uK.x ) * .35 * smoothstep( .75, .40, ro ); vec3 col = c * e * mix( 1., .35, br ) + ( br > .5 ? c * 2.2 : vec3( 1. ) ) * WARM * s * ( uK.x > .5 ? .55 : .40 ) * mix( 1., .31 * sideAO, cut );
#ifdef HI
  if ( gl > .05 ) col += roomR( p, reflect( -v, normalize( mix( N, n, .5 ) ) ), .10 + ro * .35 ) * gl * mix( vec3( f ), c * 1.5, br );
#endif
  return col;
}
  // ── 湿石板：低的地方积水，水面映出墙、灯、圆门
vec3 floorColor() { vec3 p = vP, N = vec3( 0., 1., 0. ), v = normalize( cameraPosition - p ); vec3 c = texture2D( tC, vUv ).rgb, m = texture2D( tN, vUv ).xyz; float w = texture2D( uDet, p.xz * .0113 + .31 ).a * .6 + texture2D( uDet, p.xz * .034 ).a * .4, lv = mix( .36, .75, smoothstep( .43, .60, w ) ), ph = lv - m.z + ( texture2D( uDet, p.xz * .21 ).a - .5 ) * .10, pw = .035 + fwidth( ph ) * 1.2, pud = smoothstep( -pw, pw, ph ), damp = smoothstep( .34, .54, w ); vec3 n = normalize( vec3( m.x * 2. - 1., 1.15, 1. - m.y * 2. ) );
  vec4 rp = texture2D( uDet, p.xz * .10 + vec2( uT * .005, uT * .009 ) ); vec3 fl = normalize( N + vec3( rp.x - .5, 0., rp.y - .5 ) * .03 ), nd = normalize( mix( n, fl, pud ) ), nr = normalize( mix( mix( n, N, .55 ), fl, pud ) ); float ro = mix( mix( .62, .30, damp ), .06, pud ), s = 0.;
  vec3 e = baked( p, N, N, nd, nd, v, -1., sq( ro * ro ) + .0006, s ) + doorOn( p, nd ) + slitLight( p, nd ) * 1.6 + vec3( .30, .50, 1. ) * .8 * moonK( p ) * max( 0., dot( nd, vec3( -.1514, .2838, .9461 ) ) * .9 + .1 );
  if ( p.z > 192. ) { float g = 0.; for ( int i = 0; i < 4; i ++ ) { vec3 l = vec3( i < 2 ? 27. : 23.5, i < 2 ? 21.4 : 34.4, i < 2 ? 206. : 211. ); if ( i == 1 || i == 3 ) l.x = -l.x; l -= p; float d2 = dot( l, l ); g += ( i < 2 ? 1. : 1.5 ) * max( 0., dot( l, nd ) / sqrt( d2 ) ) / ( 1. + d2 * .0105 ); } e += ( vec3( 1., .40, .115 ) * 1.9 * g + vec3( .05, .085, .17 ) ) * smoothstep( 192., 197., p.z ); } // 门槛外面：吃得到大门口的火
  float f = .02 + .98 * pow( 1. - max( 0., dot( nr, v ) ), 5. ); vec3 r = reflect( -v, nr ); r.y = abs( r.y ); vec3 col = c * mix( 1., .50, damp ) * mix( 1., .5, pud ) * e + WARM * s * .12 * ( 1. - pud ) + roomR( p, r, mix( mix( .30, .12, damp ), .008, pud ) ) * f * mix( mix( .30, .85, damp ), 1., pud );
  return col;
}
  // ── 坛子（黑釉）、铁架、格子门的木头
vec3 lampE( vec3 p, vec3 n ) { float k0 = clamp( floor( ( 169. - p.z ) / 14.5 + .5 ), 0., ${F(LAMPS - 1)} ), e = 0.; for ( int j = -1; j < 2; j ++ ) for ( int i = 0; i < 2; i ++ ) { float k = k0 + float( j ); if ( k < 0. || k > ${F(LAMPS - 1)} ) continue; vec3 l = lampAt( k, i == 0 ? -1. : 1. ) - p; float d2 = dot( l, l ); e += creep( lit( k ), d2 ) * max( 0., dot( l, n ) / sqrt( d2 ) * .88 + .12 ) * 1.6 / ( 1. + d2 * .046 ); } return WARM * e; }
vec3 objectColor() { vec3 p = vP, N = normalize( vN ), v = normalize( cameraPosition - p ), c = vec3( .03, .024, .02 ), n = N, col; if ( uK.x < .5 || uK.x > 1.5 ) { c = texture2D( tC, vUv ).rgb * vC.rgb; vec3 m = texture2D( tN, vUv ).xyz * 2. - 1.; m.xy *= uK.y; n = normalize( frame( N, p, vUv ) * vec3( m.xy, sqrt( max( .05, 1. - dot( m.xy, m.xy ) ) ) ) ); }
  vec3 amb = vec3( .008, .012, .022 ) + PAPC * uPap * .5 * smoothstep( 125., 92., p.z ) * max( 0., -n.z * .7 + .3 ), e = lampE( p, n ) + amb + doorOn( p, n ) + vec3( .30, .50, 1. ) * .5 * moonK( p ) * max( 0., n.z * .8 + .2 ); float nv = max( 0., dot( n, v ) ), f = pow( 1. - nv, 5. );
  if ( uK.x < .5 ) { // 坛子：红布是布，别处是黑釉，釉面映着一屋子的灯
    float cl = smoothstep( .07, .17, c.r - c.b ); vec3 S = normalize( vS ); float an = atan( S.z, S.x ), dt = texture2D( uDet, vec2( an * .9, vJ.y * .35 ) ).a, ph = an * 7. + dt * 7. + vS.y * 2., fd = sin( ph ), f2 = sin( an * 19. + dt * 16. ), fk = cl * smoothstep( .1, .5, length( S.xz ) ); { vec3 tg = normalize( vec3( -S.z, 0., S.x ) + 1e-4 ); n = normalize( n + tg * ( cos( ph ) * .34 + cos( an * 19. + dt * 16. ) * .12 ) * fk ); e = mix( e, lampE( p, n ) + amb + doorOn( p, n ), fk ); } float ao = smoothstep( -7.8, -5.0, p.y ) * .8 + .2; ao *= .55 + .45 * smoothstep( 15.4, 12.6, abs( p.x ) ); vec3 ng = normalize( S + ( n - N ) * .045 * ( 1. - cl ) * smoothstep( .10, .55, dot( S, v ) ) ); float ns = max( 0., dot( ng, v ) ); vec3 r = reflect( -v, ng ); if ( r.y < 0. ) r = normalize( vec3( r.x, abs( r.y ) * .6, r.z ) );
    float hl = 0.; { float k0 = clamp( floor( ( 169. - p.z ) / 14.5 + .5 ), 0., 4. ); for ( int j = -1; j < 2; j ++ ) for ( int i = 0; i < 2; i ++ ) { float k = k0 + float( j ); if ( k < 0. || k > 4. ) continue; vec3 l = lampAt( k, i == 0 ? -1. : 1. ) - p; float a = dot( l, r ); if ( a <= 0. ) continue; vec3 q = l - r * a; hl += lit( k ) * ( exp( -( q.x * q.x + q.z * q.z ) / 3.4 - q.y * q.y / 9. ) + .10 * exp( -( q.x * q.x + q.z * q.z ) / 30. - q.y * q.y / 60. ) ); } } // 灯在釉面上弯弯的一点亮
    vec3 rr = roomR( p, r, .30 ); rr /= 1. + 1.6 * max( rr.r, rr.b ); // 釉面映着屋子：边要虚，亮的地方压住，贴着轮廓的那一圈收掉（不然像挂着一条破绳子）
    vec3 gz = ( c * .9 + vec3( .020, .0095, .005 ) * ( .5 + texture2D( uDet, vec2( an * .5, p.y * .06 ) ).a ) ) * e + vec3( 1., .56, .22 ) * hl * .62 * mix( .4, 1., ao ) + rr * ( .05 + .40 * pow( 1. - ns, 2.6 ) ) * smoothstep( .16, .66, ns ) * 1.5 * mix( .35, 1., ao ) + PAPC * uPap * .050 * smoothstep( -.55, .45, dot( ng, normalize( vec3( 0., 1., 89. ) - p ) ) ) * smoothstep( .0, .30, ns ) * smoothstep( 150., 96., p.z ) * ao, cloth = c * vec3( 1.05, .85, .85 ) * ( .80 + .20 * fd ) * ( .92 + .08 * f2 ) * ( .8 + .4 * texture2D( uDet, vec2( an * 1.6, p.y * .5 ) ).a ) * e * 1.35 + c * WARM * .20 * pow( 1. - nv, 2.5 ) * e.r * 2.; col = mix( gz, cloth, cl ) * mix( .5, 1., ao ); }
  else if ( uK.x < 1.5 ) { col = c * e + roomR( p, reflect( -v, n ), .30 ) * .10 * ( .4 + .6 * f ); }
  else { float br = step( .5, vC.a ), sd = 1. - abs( N.z ); c = mix( vec3( dot( c, vec3( .5, .35, .15 ) ) ) * vec3( 1.05, .66, .40 ), c, .18 ); /* 旧木头，不是大红漆 */ e += PAPC * uPap * ( .16 + 1.3 * sd ) * ( 1. - uDoor.x * .7 ); col = br > .5 ? vC.rgb * ( e * .5 + roomR( p, reflect( -v, n ), .12 ) * 1.6 ) : c * e * 1.2 + vec3( 1. ) * e * .05 * f; }
  return col;
}
  // ── 格子门上的纸：背后有光，中间亮四边暗，贴着木条的地方压一道暗边
vec3 paperColor() { vec3 p = vP; vec2 q = ( vUv - .5 ) * 20.; float l = length( q ), fb = texture2D( uDet, q * .11 ).a * .6 + texture2D( uDet, q * vec2( .5, .06 ) ).a * .4; vec2 u = abs( fract( q / 1.6 + .5 ) - .5 ) * 1.6; float ed = min( min( u.x, u.y ) - .1, abs( l - 7.2 ) - .17 ), z = 1. - .5 * exp( -max( 0., ed ) * 7. );
  vec3 col = mix( PAPC, vec3( 1., .70, .36 ), smoothstep( 7., 0., length( q + vec2( 0., 2. ) ) ) ) * uPap * 1.55 * ( 1.35 - .0085 * l * l ) * ( .74 + .52 * fb ) * z * ( 1. + .04 * sin( uT * 5.3 ) * sin( uT * 2.1 ) ); col += vec3( .03, .013, .005 ) * lit( 4. );
  return col;
}
void main() {
  vec3 p = vP, col;
  if ( uK.w < .5 ) col = wallColor();
  else if ( uK.w < 1.5 ) col = floorColor();
  else if ( uK.w < 2.5 ) col = objectColor();
  else col = paperColor();` + tail() + '}';
  const solidVS = vs('aRow').replace('void main() {', 'varying vec3 vS, vJ; void main() { vS = normal; vJ = position;');
  const solid = (kind, c, n, x = 0, y = 1, z = 0, vertex = solidVS, side = THREE.FrontSide) => mk(SURFACE, {
    tC: { value: c }, tN: { value: n }, tR: { value: T.wl }, tD: { value: T.dt }, uK: { value: new THREE.Vector4(x, y, z, kind) }
  }, { defines: { ...D, BLK: hi ? '3.4' : '2.4' }, side }, vertex);
  const stone = solid(0, T.wc, T.wn), ring = solid(0, T.wc, T.wn, 0, 1, .80), lac = solid(0, T.lc, T.ln, 1, .9);
  const floor = solid(1, T.fc, T.fn);
  const jm = kit.jar, one = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); one.needsUpdate = true;
  const jarVS = vs('0.', 1, 1).replace(/position\.xyz \* [\d.]+/, 'position.xyz').replace('attribute vec2 lm; attribute vec4 color; attribute float aRow;', '').replace(/vLm = lm;/, 'vLm = vec2( 0. );').replace(/vC = color \* [\d.]+;/, 'vC = vec4( 1., 1., 1., 0. );').replace('void main() {', 'attribute vec3 sn; varying vec3 vS, vJ; void main() { vS = sn; vJ = position;').replace('vN = mat3( instanceMatrix ) * normal;', 'vN = mat3( instanceMatrix ) * normal; vS = mat3( instanceMatrix ) * sn;');
  const jar = solid(2, jm.map, jm.normalMap, 0, 1, 0, jarVS), iron = solid(2, one, one, 1), leaf = solid(2, T.lc, T.ln, 2);
  const paper = solid(3, one, one, 0, 1, 0, solidVS, THREE.DoubleSide);
  // ── 空气里的光：圆门涌出来的那束、大门跟进来的那条冷光。几层薄片，贴近镜头就淡掉
  const air = mk(`uniform float uCrack, uWide; void main() { vec3 p = vP; float d = distance( cameraPosition, p ), a = smoothstep( 1.5, 14., d ), sm = .55 + .9 * texture2D( uDet, p.xy * .017 + vec2( uT * .010 + p.z * .13, -uT * .006 ) ).a; vec2 q = p.xy - vec2( 0., 1. ); vec3 col = vec3( 0. );
  if ( p.z < 135. ) { col += vec3( 1., .58, .25 ) * uDoor.w * doorT( p ) * .0052 * exp( -( p.z - 89. ) * .022 ); col += PAPC * uPap * .085 * exp( -( p.z - 89. ) * .075 ) * exp( -max( 0., length( q ) - 7.5 ) * .26 ); }
  if ( p.z > 190. ) { float g = texture2D( uDet, vec2( .37, p.y * .013 ) ).a; float g2 = texture2D( uDet, vec2( .71, p.y * .06 ) ).a, y1 = smoothstep( -7., 34., p.y ); float ax = abs( p.x ), wd = ( .10 + .07 * g ) * ( 1. - .6 * y1 ) * uWide; col = ( vec3( 1., .80, .50 ) * 1.5 * exp( -ax * ax / ( wd * wd ) ) + vec3( 1., .47, .13 ) * .30 * exp( -ax * 4.5 ) * ( .4 + 1.2 * g2 ) ) * uCrack * mix( 1.1, .05, sq( y1 ) ); a = sm = 1.; } else col += vec3( .30, .52, 1. ) * .016 * moonK( p ); gl_FragColor = vec4( col * a * sm, 1. );${END}}`, { uCrack: { value: 0 }, uWide: { value: 1 } }, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, `varying vec3 vP, vN; varying vec2 vUv, vLm; varying vec4 vC; varying float vR; void main() { vP = position; vN = vec3( 0. ); vUv = vLm = vec2( 0. ); vC = vec4( 1. ); vR = 0.; gl_Position = projectionMatrix * viewMatrix * vec4( vP, 1. ); }`);
  air.fragmentShader = air.fragmentShader.replace(cat, '');
  // ── 点：0 飘着的灰，1 灯笼点着时的火星，2「咚」一声门上掉下来的灰，3 掉下来的渣
  const specks = new THREE.ShaderMaterial({ uniforms: { ...U, ...own, uNow: { value: 0 }, uPx: { value: 1 }, uLan0: { value: new THREE.Vector4() }, feastG: { value: OUT } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: ROOM.replace(/varying vec3 vP.*\n/, '').replace(/uniform sampler2D uDet, tW;/, 'uniform sampler2D uDet, tW;').replace(/texture2D\( tW, u, b \* 9\. \)/, 'texture2D( tW, u )') + `
uniform float uNow, uPx; uniform vec4 uLan0; attribute vec4 a; varying vec3 vA; varying float vH; // a：哪一种，三个随机数；uLan0：第一排几秒点着、隔多久、「咚」几秒、门缝多亮
void main() { vec3 p = position, c = vec3( 0. ); float s = 1., t; vH = 0.;
  if ( a.x < .5 ) { vec3 B = vec3( 29., 26., 40. ), o = vec3( 0., 5.5, cameraPosition.z - 24. ); p = p * B + vec3( sin( uT * .13 + a.y * 40. ), uT * ( .10 + a.z * .16 ) * ( a.y > .35 ? -1. : 1. ), cos( uT * .10 + a.z * 70. ) ) * 1.3; p = o + mod( p - o + B * .5, B ) - B * .5; float k0 = floor( ( 169. - p.z ) / 14.5 + .5 ), e = 0.; for ( int i = 0; i < 2; i ++ ) { vec3 l = lampAt( k0, i == 0 ? -1. : 1. ) - p; float d2 = dot( l, l ); if ( k0 > -.5 && k0 < 4.5 ) e += creep( lit( k0 ), d2 ) / ( 1. + d2 * .06 ); }
    c = WARM * e * 1.1 + vec3( .35, .58, 1. ) * moonK( p ) * .75 + ( p.z > 89.5 ? vec3( 1., .62, .30 ) * uDoor.w * doorT( p ) * .55 : vec3( 0. ) ); c *= ( .45 + .55 * sin( uT * ( .6 + a.w ) + a.w * 90. ) ) * ( .3 + .7 * a.y ) * step( -7.4, p.y ) * step( p.z, 186. ) * step( 86., p.z ); s = .012 + .026 * a.w * a.w; c *= smoothstep( 3., 10., cameraPosition.z - p.z ); }
  else if ( a.x < 1.5 ) { float k = floor( ( 169. - p.z ) / 14.5 + .5 ); t = uNow - uLan0.x - k * uLan0.y - a.y * .10; float L = .28 + .50 * a.z, u = t / L; if ( u > 0. && u < 1. ) { float an = a.w * 40., sp = 2.5 + 5. * a.z; p += vec3( cos( an ) * sp * t, ( 1.5 + 5. * fract( a.w * 17. ) ) * t - 11. * t * t, sin( an ) * sp * t ); c = mix( vec3( 1., .62, .25 ), vec3( 1., .20, .03 ), u ) * 3.2 * ( 1. - u * u ); s = .10 * ( 1. - .5 * u ); } }
  else { t = uNow - uLan0.z - a.y * ( a.x > 2.5 ? .35 : .22 ) * step( 0., uNow - uLan0.z ); float L = a.x > 2.5 ? 1.3 : 2.6, u = t / L; if ( u > 0. && u < 1. ) { float sw = sin( a.w * 60. ); if ( a.x > 2.5 ) { p.y = max( -7.3, p.y - 26. * t * t ); p.x += sw * .8 * t; p.z += ( .4 + a.z ) * 2.2 * t; s = .04 + .05 * a.w; } else { float dr = 1. - exp( -t * 2.2 ); p.y -= 7. * t + 2. * dr; p.x += sw * 1.6 * dr; p.z += ( .5 + 2.6 * a.z ) * dr; s = ( .30 + 1.5 * a.w ) * ( .5 + 1.3 * dr ); vH = 1.; }
      float x = abs( p.x ); c = vec3( 1., .52, .18 ) * uLan0.w * ( .06 + .8 / ( 1. + x * x * .25 ) ) + vec3( .10, .14, .22 ); c *= ( 1. - u ) * smoothstep( 0., .06, u ) * ( a.x > 2.5 ? .7 : .034 ); } }
  vA = c; vec4 m = viewMatrix * vec4( p, 1. ); float d = -m.z; vA *= smoothstep( .8, 3., d ); gl_Position = projectionMatrix * m; float px = s * 2. * uPx / max( .1, d ); vA *= min( 1., sq( px / 1.6 ) ); gl_PointSize = clamp( px, 1.6, 220. ); if ( vA.r + vA.g + vA.b < .0008 ) gl_Position = vec4( 2., 2., 2., 1. ); }`,
    fragmentShader: `varying vec3 vA; varying float vH; void main() { float d = length( gl_PointCoord - .5 ) * 2.; gl_FragColor = vec4( vA * mix( smoothstep( 1., .15, d ), ( 1. - smoothstep( 0., 1., d ) ) * .9, vH ), 1. );${END}}` });
  return { stone, ring, lac, floor, jar, iron, leaf, paper, air, specks, own, one };
}
