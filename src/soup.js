// 汤：大铜锅里的牛油红汤（半透的深红汤、浮在面上的油花、辣椒花椒葱花、滚起来的水泡），和小碗里的汤、茶、蘸料。
// 只管画面。踩在哪、汤有多高还是看 layout.js 和 data/world.bin，这里一律不改。
import { thinSurface } from './uber.js';
import * as THREE from 'three';
import { POT, CANDLES, flames } from './layout.js';
import { SURF, AREA, CELL } from './world.js';
import { rng } from './rng.js';
import { swell } from './escape_traps.js';
const F = v => (+v).toFixed(4), TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
import { MAKE, D0, TILE } from './tiles.js';
const HALF = POT.R + 0.45; // 距离图从锅中间往外多远
export const SPOTS = [0.7, 2.27, 3.84, 5.41].map((a, i) => [Math.cos(a) * (2.43 + (i & 1) * 0.34), Math.sin(a) * (2.43 + (i & 1) * 0.34), 0.31 + 0.06 * (i % 3)]); // 锅中间烟囱四周以外，另外几处在小滚（离锅心的位置、多大）

const tex = (d, n, m = n, wrap = THREE.RepeatWrapping) => { const t = new THREE.DataTexture(d, n, m); t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };

// 油花由 tiles.js 先算。线程没开或来不及，现场算同一份，不先贴空图。
const oils = new Map();
function oilTile(N, pre) {
  if (oils.has(N)) return oils.get(N);
  const t = tex((pre || MAKE.oil(N === 512)).map, N); oils.set(N, t); return t;
}
// 沉在汤里的料：一张带透明的图，边都是糊的（隔着浑汤看）。辣椒皮、花椒、蒜末、姜末
function sunkTex(N) {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = N; const rnd = rng(23), put = f => { const X = rnd() * N, Y = rnd() * N, a = rnd() * TAU; const m = N * 0.08; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { if (X + i * N < -m || X + i * N > N + m || Y + j * N < -m || Y + j * N > N + m) continue; x.save(); x.translate(X + i * N, Y + j * N); x.rotate(a); f(); x.restore(); } }; x.lineCap = 'round';
  for (let i = 0; i < 64; i++) { const l = N * (0.02 + rnd() * 0.036), w = N * (0.012 + rnd() * 0.012), b = (rnd() - 0.5) * l, h = 2 + rnd() * 10; put(() => { x.strokeStyle = `hsla(${h},90%,${8 + h * 0.9}%,1)`; x.lineWidth = w; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, b, l, 0); x.stroke(); x.strokeStyle = 'rgba(255,120,60,.55)'; x.lineWidth = w * 0.22; x.beginPath(); x.moveTo(-l * 0.8, -w * 0.2); x.quadraticCurveTo(0, b - w * 0.2, l * 0.8, -w * 0.2); x.stroke(); }); }
  for (let i = 0; i < 90; i++) { const r = N * (0.0045 + rnd() * 0.004); put(() => { x.fillStyle = rnd() < 0.8 ? '#240a05' : '#4a1a0a'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); }); } for (let i = 0; i < 150; i++) { const r = N * (0.003 + rnd() * 0.006); put(() => { x.fillStyle = 'rgba(255,190,110,.9)'; x.beginPath(); x.ellipse(0, 0, r, r * 0.6, 0, 0, 7); x.fill(); }); }
  // 整张柔一次。一笔一笔加滤镜会把显卡拖垮
  const o = document.createElement('canvas'), y = o.getContext('2d', { willReadFrequently: true }); o.width = o.height = N; y.fillStyle = y.createPattern(c, 'repeat'); y.filter = `blur(${N / 340}px)`; y.fillRect(-N, -N, 3 * N, 3 * N); // 辣子碎和花椒末留在浅处。贴图里预画，不另加一次采样。
  // 碎料仍按原顺序逐粒叠色，保留原来的模糊半径。每次只在长轴加四倍
  // 模糊半径的区域里算，避免近两千粒各自让浏览器分配一整张汤底。
  const r = Math.ceil(N * (.008 + 4 / 340)) + 1;
  for (let j = 0; j < 180; j++) {
    const u = rnd() * N, v = rnd() * N, n = 2 + rnd() * 17, a = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const h = N * .024 * rnd(), l = N * .004 * (1 + rnd()), b = a + rnd() * 4;
      const X = (N + u + h * Math.cos(b)) % N, Y = (N + v + h * Math.sin(b)) % N;
      y.save();
      y.beginPath(); y.rect(Math.floor(X) - r, Math.floor(Y) - r, r * 2 + 1, r * 2 + 1); y.clip();
      y.fillStyle = rnd() < .20 ? 'rgba(255,149,43,.64)' : rnd() < .32 ? 'rgba(155,24,3,.8)' : 'rgba(61,10,3,.60)';
      y.beginPath(); y.ellipse(X, Y, l, l * (.35 + .52 * rnd()), b, 0, TAU); y.fill(); y.restore();
    }
  }
  const t = new THREE.CanvasTexture(o); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
// 距离图：锅里每一处离最近的东西（浮块、锅壁、烟囱脚）有多远（R，满格是 0.5），往外走的方向（G、B），滚得多厉害（A）。形状直接取自玩法用的高度图，所以藕片的缺口、豆腐的角都对得上
function potMap(world, N) {
  const S = 2 * HALF / N, inside = new Float32Array(N * N), at = k => (k + 0.5) * S - HALF, lvl = POT.broth + 0.012, W = world.b || world;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = POT.x + at(i), z = POT.z + at(j), a = Math.floor((x - AREA.x0) / CELL), b = Math.floor((z - AREA.z0) / CELL); let on = Math.hypot(x - POT.x, z - POT.z) > POT.R + 0.05 || W.id[b * AREA.nx + a] !== SURF.broth; if (!on) for (const p of world.plats) if (Math.abs(x - p.x) < p.h && Math.abs(z - p.z) < p.h && world.platTop(p, x, z) - p.dy > lvl) { on = true; break; } inside[j * N + i] = on ? 0 : 1e9; }
  const f = new Float32Array(N), d = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1), pass = (o, st) => { for (let q = 0; q < N; q++) f[q] = inside[o + q * st]; let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20; for (let q = 1; q < N; q++) { let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; } k = 0; for (let q = 0; q < N; q++) { while (z[k + 1] < q) k++; inside[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; } }; void d;
  for (let i = 0; i < N; i++) pass(i, N); for (let j = 0; j < N; j++) pass(j * N, 1);
  let H = inside.map(q => Math.sqrt(q) * S); for (let r = 0; r < 2; r++) { const T = H.slice(); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; T[k] = H[k] * 0.4 + (H[k - 1] + H[k + 1] + H[k - N] + H[k + N]) * 0.15; } H = T; }
  const O = new Uint8Array(N * N * 4), c0 = POT.chim.r0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, x = at(i), y = at(j), gx = H[Math.min(k + 1, N * N - 1)] - H[Math.max(k - 1, 0)], gy = H[Math.min(k + N, N * N - 1)] - H[Math.max(k - N, 0)], l = Math.hypot(gx, gy) || 1; let b = Math.exp(-Math.max(0, Math.hypot(x, y) - c0 - 0.42) / 0.3); for (const [a, c, r] of SPOTS) b = Math.max(b, Math.exp(-((x - a) ** 2 + (y - c) ** 2) / (r * r))); O[k * 4] = Math.round(cl(H[k] / 0.5) * 255); O[k * 4 + 1] = Math.round(127.5 + gx / l * 127); O[k * 4 + 2] = Math.round(127.5 + gy / l * 127); O[k * 4 + 3] = Math.round(b * 255); }
  return { map: tex(O, N, N, THREE.ClampToEdgeWrapping), far: (x, z) => { const i = Math.floor((x + HALF) / S), j = Math.floor((z + HALF) / S); return i < 0 || j < 0 || i >= N || j >= N ? 0 : H[j * N + i]; } };
}

const U = { uT: { value: 0 }, uOil: { value: null }, uSunk: { value: null }, uPot: { value: null }, uPop: { value: [...Array(6)].map(() => new THREE.Vector4(0, 0, 9, 0)) } };
function patch(m, tag, L) { const old = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, U, m.userData.uni); for (const [k, a, b] of L) { if (!s[k].includes(a)) throw new Error('soup.js：' + tag + ' 的着色器里没有 ' + a); s[k] = s[k].replace(a, a + '\n' + b); } }; m.customProgramCacheKey = () => key + '|' + tag; return m; }
const FS = 'fragmentShader', VS = 'vertexShader';
// 烛火在汤里的倒影：真的火苗在哪就照出哪。水面的坡度一变，倒影就碎成一条条。桌上近处的烛台，和头顶那圈铁烛圈
const lampsNear = n => CANDLES.flatMap(c => { const f = flames(c); return (c.kind === 'tree' ? [f[0], f[1], f[4]] : f).map(([x, y, z]) => [x, y + 0.12, z, c.kind === 'tree' ? 1.5 : 1]); }).filter(l => l[1] > POT.broth + 0.2).sort((a, b) => Math.hypot(a[0] - POT.x, a[2] - POT.z) - Math.hypot(b[0] - POT.x, b[2] - POT.z)).slice(0, n);
const GLINT = n => { const L = lampsNear(n); return `const vec4 LAMP[ ${L.length} ] = vec4[ ${L.length} ]( ${L.map(l => `vec4( ${l.map(F).join(', ')} )`).join(', ')} );
vec3 glint( vec3 p, vec3 V, vec3 N, float rough ) { vec3 r = reflect( - V, N ), s = vec3( 0. ); vec3 nw = fwidth( N ); float k = 1. / ( rough + dot( nw, nw ) * .7 ), a = min( 1., k * rough * 1.6 + .12 );
  for ( int i = 0; i < ${L.length}; i ++ ) { vec3 d = LAMP[ i ].xyz - p; float l2 = dot( d, d ), l = sqrt( l2 ); s += vec3( 1., .62, .26 ) * LAMP[ i ].w * exp( ( dot( r, d ) / l - 1. ) * k ) * ( 5. / ( 5. + l2 ) ); }
  if ( r.y > .05 ) { vec2 q = p.xz + r.xz * ( 11.4 / r.y ); float z = q.y + .5; z -= 24.6 * floor( z / 24.6 + .5 ); float e = length( vec2( q.x, z ) ) - 5., w = .35 + ( rough + dot( nw, nw ) ) * 60. / max( r.y, .1 ); s += vec3( 1., .66, .32 ) * exp( - e * e / ( w * w ) ) * .35 / w * ( .55 + .45 * sin( atan( q.x, z ) * 16. ) ); }
  return s * a; }`; };

// 大锅的汤
export function brothMat(tier, oil) {
  const hi = tier !== 'low', m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, metalness: 0 }); U.uOil.value = oilTile(hi ? 1024 : 512, oil); U.uSunk.value = sunkTex(hi ? 1024 : 512); U.uPot.value ||= tex(new Uint8Array([255, 128, 128, 0]), 1, 1, THREE.ClampToEdgeWrapping); m.userData.broth = 1;
  const wave = [[4.3, 0.9, 0.35, 1.7, 0.016], [2.1, -5.2, 2.2, 1.5, 0.014], [-8.6, 3.1, 4.6, 2.4, 0.012], ...(hi ? [[-3.5, -12.4, 1.2, 3.1, 0.012], [15.7, 7.3, 0.3, 3.7, 0.010], [-19, 14.6, 2.9, 4.4, 0.009]] : [])];
  return patch(m, 'broth' + (hi ? 1 : 0), [[VS, '#include <common>', 'varying vec3 vBw;'], [VS, '#include <begin_vertex>', 'vBw = ( modelMatrix * vec4( transformed, 1. ) ).xyz;'],
    [FS, '#include <common>', `varying vec3 vBw; uniform sampler2D uOil, uSunk, uPot; uniform float uT; uniform vec4 uPop[ 6 ]; vec3 bN, bV, bGlow; float bOil, bRough, bFleck, bWarm;`],
    [FS, '#include <lights_pars_begin>', GLINT(hi ? 12 : 5)],
    [FS, '#include <map_fragment>', `{
  vec2 P = vBw.xz - vec2( ${F(POT.x)}, ${F(POT.z)} ); float R = length( P ); bV = normalize( cameraPosition - vBw );
  vec4 Q = texture2D( uPot, P / ${F(2 * HALF)} + .5 ); float dP = Q.r * .5, boil = Q.a; vec2 gP = Q.gb * 2. - 1.;
  // 水面的坡度：一直在晃的细波，烟囱脚和几处小滚往外一圈圈推，水泡破了再推一圈
  vec2 w = vec2( 0. ); ${wave.map(([x, y, p, s, a]) => `w += vec2( ${F(x)}, ${F(y)} ) * ( cos( dot( P, vec2( ${F(x)}, ${F(y)} ) ) + ${F(p)} + uT * ${F(s)} ) * ${F(a / Math.hypot(x, y) * 2.2)} );`).join(' ')}
  { float q = max( 0., R - 1.5 ); w += P / max( R, .1 ) * cos( q * 15. - uT * 6.2 ) * exp( - q * 1.25 ) * .30; }
  ${SPOTS.map(([x, y, r], i) => `{ vec2 e = P - vec2( ${F(x)}, ${F(y)} ); float d = length( e ); w += e / max( d, .05 ) * cos( d * 17. - uT * ${F(6.6 + i * 0.7)} ) * exp( - max( 0., d - ${F(r * 0.5)} ) * 2.3 ) * .26; }`).join(' ')}
  ${hi ? 'for ( int i = 0; i < 6; i ++ ) { vec2 e = P - uPop[ i ].xy; float d = length( e ), a = uPop[ i ].z, x = ( d - a * .75 ) * 13.; w += e / max( d, .03 ) * sin( x ) * exp( - x * x * .06 - a * 2.4 ) * uPop[ i ].w; }' : ''}
  // 锅心在翻，靠壁一圈只跟着慢流。两层共用油花图，第二层兼作深浅和油膜底子。
  float current = smoothstep( .45, 2.05, ${F(POT.R)} - R );
  w *= ( .14 + .86 * current ) * ( .64 + .36 * smoothstep( .0, .22, dP ) );
  float an = uT * .011, cs = cos( an ), sn = sin( an );
  vec2 flow = sin( P.yx * vec2( 1.7, 1.9 ) + vec2( .21, -.17 ) * uT );
  vec2 p2 = P + w * .23 + .18 * flow;
  p2 = vec2( cs * p2.x - sn * p2.y, sn * p2.x + cs * p2.y );
  vec4 O = texture2D( uOil, p2 / ${F(TILE)} );
  vec4 B = texture2D( uOil, ( P + w * .44 + flow * .30 + vec2( -.026, .018 ) * uT ) * .047 + .31 );
  float mu = B.r, layer = .20 * flow.x + .17 * flow.y + .65 * ( mu - .49 );
  float s = ( O.r - .40 ) * .20 + .051 + .25 * layer - .052 * exp( - dP / .060 ) - .13 * boil;
  vec2 px = dFdx( vBw.xz ), py = dFdy( vBw.xz );
  float fm = sqrt( length( px ) * length( py ) ), aw = .025 + min( .052, fwidth( s ) );
  bOil = smoothstep( - aw, aw, s );
  vec2 g = O.gb * 2. - 1.;
  g = vec2( cs * g.x + sn * g.y, - sn * g.x + cs * g.y ) * .62 + ( B.gb * 2. - 1. ) * .38;
  float men = exp( - dP / .038 ), edge = exp( - abs( s ) / .026 ), fd = min( 1., .025 / aw );
  vec2 sl = w * mix( 1., .78, bOil ) + g * edge * fd * .16 - gP * men * .78 * smoothstep( .0, .012, dP );
  // 辣椒皮沉在油下，折射偏移。厚油深红，浮到薄处才透出亮橘，背光薄边只亮半边。
  vec2 rf = - bV.xz / max( bV.y, .28 ) * .62 - sl * .47;
  float see = smoothstep( .08, .62, bV.y );
  vec4 K = texture2D( uSunk, ( P * .985 + rf * .20 ) / 3.7 + vec2( uT * .0012, - uT * .0009 ) );
  vec3 soup = mix( vec3( .104, .018, .0035 ), vec3( .041, .005, .0012 ), smoothstep( .15, .82, mu ) );
  soup = mix( soup, vec3( .34, .028, .003 ), boil * .80 );
  float th = smoothstep( -.045, .136, s );
  vec3 oil = mix( vec3( .213, .025, .0025 ), vec3( .060, .003, .0007 ), th );
  // 油越薄，斜光越容易透进来。用两个尺度合在一起，让薄油连成断续的琥珀色。
  float veil = ( 1. - smoothstep( -.018, .094, s ) ) * smoothstep( -.32, -.14, layer ) * ( 1. - boil );
  oil *= .66 + .67 * mu;
  // 翻泡区的碎亮本就密，薄油和烛影各收两成，锅边照旧。
  bWarm = .80 + .20 * smoothstep( 2.85, 3.75, R );
  oil += vec3( .33, .101, .006 ) * veil * bWarm;
  ${hi ? `vec4 Z = texture2D( uOil, p2 * 3.61 / ${F(TILE)} + .37 );
  float grain = ( Z.r - .5 ) * ( 1. - smoothstep( .006, .022, fm ) );
  oil *= 1. + .62 * grain;
  sl += ( Z.gb * 2. - 1. ) * .044 * abs( grain );` : ''}
  bN = normalize( vec3( - sl.x, 1., - sl.y ) );
  vec2 Lx = vec2( .4, .9 );
  #if defined( HALL_SUN ) && ! defined( NO_HALL_SUN )
  { vec4 h = hallVol( vBw + vec3( 0., .1, 0. ), vec3( 0., 1., 0. ) ); Lx = h.xz / max( length( h.xyz ), .001 ); }
  #endif
  float fa = dot( g, Lx );
  oil += vec3( .31, .069, .004 ) * edge * max( fa, .0 ) * fd;
  vec3 c = mix( soup, oil, bOil );
  c = mix( c, K.rgb * vec3( .68, .22, .085 ), K.a * ( .30 + .22 * see ) * ( 1. - .8 * boil ) );
  ${hi ? `vec4 K2 = texture2D( uSunk, ( p2 + w * .052 ) * .735 + .18 );
  c = mix( c, K2.rgb * vec3( .59, .20, .10 ), K2.a * .47 * ( 1. - boil ) );` : ''}
  // 细泡沫：滚的地方一小撮一小撮，一颗颗长大、破掉
  { vec2 q = ( P + .065 * flow ) * 3.4 + w * .33; vec4 f = texture2D( uOil, q / ${F(TILE)} ); float a = fract( f.a * 17.3 + uT * ( .22 + .3 * f.a ) ), e = ( f.r - .5 ) * ${F(2 * D0)} - .06 * ( 1. - smoothstep( 0., .5, a ) ) - .5 * step( .93, a ), on = smoothstep( .32, .8, boil + .25 * ( f.a - .5 ) ) * step( .02, dP ), fw = max( fwidth( e ), .002 ), k = on * smoothstep( - fw, fw, e ) * smoothstep( .024, .009, fm ); vec2 h = f.gb * 2. - 1.;
    // 同一次取样，把少量细油珠留在浮沫退去的地方。只照亮朝向火的一小段。
    float fleck = ( 1. - smoothstep( .013, .032, fm ) ) * exp( - abs( f.r - .5 ) * 11. ) * smoothstep( .49, .82, f.a );
    float catchLight = max( dot( h, Lx ), .0 );
    bFleck = ( .54 + .46 * current ) * ( .64 + .36 * smoothstep( .36, .74, f.r ) );
    c += vec3( .30, .097, .012 ) * fleck * ( .28 + .72 * veil ) * catchLight * catchLight;
    bN = normalize( bN - vec3( h.x, 0., h.y ) * ( k * exp( - max( e, 0. ) / .05 ) * .9 + fleck * .073 ) ); c = mix( c, vec3( .52, .088, .016 ), k * ( .10 + .75 * exp( - max( e, 0. ) / .012 ) ) ); bOil = max( bOil, k * .6 ); }
  // 浮块和锅壁边上：先一圈暗，贴着的那一线汤爬上去，薄了，透亮
  c *= 1. - .72 * exp( - dP / .085 ); c += vec3( .52, .085, .012 ) * exp( - dP / .016 ) * .55;
  bRough = mix( .28, .145, bOil ) + ( 1. - bFleck ) * .073; diffuseColor.rgb = c; bGlow = c * mix( .26, .34, bOil );
}`],
    [FS, '#include <roughnessmap_fragment>', 'roughnessFactor = bRough;'], [FS, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( bN, 0. ) ).xyz );'], [FS, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += bGlow;'],
    [FS, '#include <lights_physical_fragment>', 'material.specularColor = vec3( .030 ); material.specularF90 = mix( .20, .42, bOil );'], // 斜着看也不反成一片白
    [FS, '#include <aomap_fragment>', `{ float fr = .035 + .55 * pow( 1. - saturate( dot( bN, bV ) ), 4. ); reflectedLight.directSpecular += glint( vBw, bV, bN, mix( .0030, .0015, bOil ) ) * fr * mix( 23., 43., bOil ) * bFleck
#if defined( HALL_SUN ) && ! defined( NO_HALL_SUN )
 * mix( 1., hallDyn, .5 )
#endif
; // 在色调映射之前压住最亮的几处烛火，保留暖色，防止一片白线。
  reflectedLight.directSpecular *= bWarm * vec3( 1., .89, .71 ) / ( 1. + .69 * reflectedLight.directSpecular.r );
  }`]]);
}

// 小碗里的汤、茶、蘸料：同一套做法的简单版。越往中间越深、越暗，碗边薄的地方透亮，贴着碗壁有一圈弯液面；油的、辣的面上有几朵油花
const KIND = { // 深处、浅处的颜色，浑不浑，油花多少，油的颜色
  tea: ['#5a1a05', '#d9822a', 1.5, 0, '#000'], soy: ['#0e0402', '#5a1d08', 2.6, 0.35, '#7a3a12'], red: ['#5e0a03', '#c93a10', 2.0, 0.9, '#e0561a'], chili: ['#6a0a04', '#d23a14', 2.4, 0.75, '#e8621c'],
  clear: ['#b0701c', '#edc873', 1.1, 0.7, '#f2c04a'], veg: ['#925c18', '#dfae58', 1.3, 0.6, '#e8b848'], mustard: ['#b4680a', '#e8a02e', 1.2, 0, '#000'] };
const SPRIN = { soy: ['scallion', 13], chili: ['sesame', 34], mustard: ['chili', 16], red: ['scallion', 10], clear: ['scallion', 14], veg: ['scallion', 12] };
function sprinkles(kind, N) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = N; const rnd = rng(kind.length * 7 + 3), [what, n] = SPRIN[kind] || ['', 0], S = N / 256, P = []; x.lineCap = 'round';
  for (let i = 0, t = 0; i < n && t < 400; t++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.36 + (rnd() < 0.3 ? 0.03 : 0), X = N * (0.5 + Math.cos(a) * r), Y = N * (0.5 + Math.sin(a) * r), g = (what === 'sesame' ? 11 : 19) * S; if (P.some(p => Math.hypot(p[0] - X, p[1] - Y) < g * (rnd() < 0.25 ? 0.55 : 1))) continue; P.push([X, Y]); i++; x.save(); x.translate(X, Y); x.rotate(rnd() * TAU); const k = S * (0.8 + rnd() * 0.45), el = 0.72 + rnd() * 0.28;
    if (what === 'scallion') { x.fillStyle = 'rgba(10,3,1,.55)'; x.beginPath(); x.ellipse(1.5 * k, 2 * k, 10 * k, 10 * k * el, 0, 0, 7); x.ellipse(1.5 * k, 2 * k, 4 * k, 4 * k * el, 0, 0, 7, true); x.fill(); for (const [r0, w, col] of [[7.2, 4.4, rnd() < 0.5 ? '#4f8f22' : '#6fae35'], [5.7, 2.4, '#b9d87a'], [8.8, 0.9, '#2f6a16']]) { x.strokeStyle = col; x.lineWidth = w * k; x.beginPath(); x.ellipse(0, 0, r0 * k, r0 * k * el, 0, 0, 7); x.stroke(); } x.strokeStyle = 'rgba(240,255,200,.75)'; x.lineWidth = 1.1 * k; x.beginPath(); x.ellipse(0, 0, 7.4 * k, 7.4 * k * el, 0, 3.6, 4.7); x.stroke(); }
    else if (what === 'sesame') { x.fillStyle = 'rgba(40,2,0,.6)'; x.beginPath(); x.ellipse(1 * k, 1.4 * k, 5.4 * k, 3.2 * k, 0, 0, 7); x.fill(); x.fillStyle = rnd() < 0.8 ? '#e8c88a' : '#c99a54'; x.beginPath(); x.moveTo(-5 * k, 0); x.quadraticCurveTo(-1 * k, -3.6 * k, 4 * k, -1.4 * k); x.quadraticCurveTo(5.6 * k, 0, 4 * k, 1.4 * k); x.quadraticCurveTo(-1 * k, 3.6 * k, -5 * k, 0); x.fill(); x.fillStyle = 'rgba(255,250,225,.7)'; x.beginPath(); x.ellipse(0.6 * k, -0.9 * k, 2.3 * k, 0.7 * k, 0, 0, 7); x.fill(); }
    else { x.fillStyle = 'rgba(70,30,0,.45)'; x.fillRect(-4.4 * k, -1.6 * k, 10 * k, 6 * k * el); x.fillStyle = rnd() < 0.5 ? '#c22a12' : '#9a1c0a'; x.beginPath(); x.moveTo(-5 * k, -2.4 * k); x.lineTo(4 * k, -3 * k * el); x.lineTo(5 * k, 2 * k); x.lineTo(-3 * k, 3 * k * el); x.closePath(); x.fill(); x.strokeStyle = 'rgba(255,170,120,.6)'; x.lineWidth = k; x.beginPath(); x.moveTo(-4 * k, -1.6 * k); x.lineTo(3.4 * k, -2 * k * el); x.stroke(); } x.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function soupMat(kind, tier) {
  const hi = tier !== 'low', [deep, thin, thick, fat, oil] = KIND[kind], C = c => new THREE.Color(c), has = !!SPRIN[kind], m = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0 }); m.userData.uni = { uDeep: { value: C(deep) }, uThin: { value: C(thin) }, uFat: { value: C(oil) }, uSk: { value: new THREE.Vector4(+F(thick), fat, kind === 'clear' || kind === 'veg' ? 1.1 : 1.7, has ? 1 : 0) } }; /* 七种汤一套着色器，只换数：深处、浅处、油的颜色；浑不浑、油花多少、油花多密、有没有撒料 */ if (has) m.map = sprinkles(kind, hi ? 256 : 128); U.uOil.value ||= oilTile(hi ? 1024 : 512); m.defines = { ...m.defines, USE_UV: '' };
  return patch(m, 'soup' + (hi ? 1 : 0), [[VS, '#include <common>', 'varying vec3 vBw; varying vec3 vBc; varying vec2 vTip;'], [VS, '#include <begin_vertex>', `#ifdef USE_INSTANCING
  vTip = instanceMatrix[ 1 ].xz; vBw = ( modelMatrix * instanceMatrix * vec4( transformed, 1. ) ).xyz; vBc = vec3( position.xz, length( instanceMatrix[ 0 ].xyz ) );
  #else
  vTip = vec2( 0. ); vBw = ( modelMatrix * vec4( transformed, 1. ) ).xyz; vBc = vec3( position.xz, length( modelMatrix[ 0 ].xyz ) );
  #endif`],
    [FS, '#include <common>', 'varying vec3 vBw; varying vec3 vBc; varying vec2 vTip; uniform sampler2D uOil; uniform float uT; uniform vec3 uDeep, uThin, uFat; uniform vec4 uSk; vec3 bN, bV; float bOil, bEdge;'], [FS, '#include <lights_pars_begin>', GLINT(hi ? 4 : 1).replace(/for \( int i[^\n]*\n/, '\n')],
    [FS, '#include <map_fragment>', `{ vec2 c = vBc.xy; float r = length( c ), e = ( 1. - r ) * vBc.z; bV = normalize( cameraPosition - vBw ); vec2 o = c / max( r, .001 ), sl = -vTip; vec4 spr = vec4( 0. );
#ifdef USE_MAP
  if ( uSk.w > .5 ) spr = vec4( diffuseColor.rgb, texture2D( map, vMapUv ).a );
#endif
  bOil = 0.;
  sl += .012 * vec2( cos( vBw.x * 7. + uT * 1.3 ), cos( vBw.z * 6. - uT * 1.1 ) );
  // 碗是圆底的：往里看，看穿的那一点按折射错开；中间最深
  vec2 q = c - bV.xz / max( bV.y, .3 ) * .22; float dp = sqrt( max( 0., 1. - dot( q, q ) * .97 ) ); vec3 a = pow( uDeep / uThin, vec3( min( 1.6, dp * dp * uSk.x * .75 ) ) ), col = uThin * a;
  if ( uSk.y > 0. ) { vec4 O = texture2D( uOil, vBw.xz * uSk.z / ${F(TILE)} + .13 ); float s = ( O.r - .5 ) * ${F(2 * D0)} - .05 * ( 1. - uSk.y ) - .05 * exp( - e / .03 ), w = max( fwidth( s ), .002 ); bOil = smoothstep( - w, w, s ); vec2 g = O.gb * 2. - 1.; float rim = exp( - max( s, 0. ) / .02 ) * clamp( .02 / w, 0., 1. ); sl += g * bOil * rim * .4; vec3 f = mix( col, uFat, .42 + .25 * fract( O.a * 5.3 ) ); f *= 1. + .55 * rim * dot( g, vec2( .4, .9 ) ); col = mix( col, f, bOil * ( .35 + .5 * uSk.y ) ); col *= 1. - .3 * exp( - max( - s, 0. ) / .015 ) * ( 1. - bOil ); }
  col = mix( col, spr.rgb, spr.a );
  // 弯液面：贴着碗壁一圈，先暗一线，最外面薄得透亮
  bEdge = exp( - e / .022 ); sl -= - o * bEdge * .9; col *= 1. - .5 * exp( - pow( ( e - .045 ) / .03, 2. ) ); col = mix( col, uThin * 1.15, bEdge * .6 );
  bN = normalize( vec3( - sl.x, 1., - sl.y ) ); diffuseColor.rgb = col; }`],
    [FS, '#include <roughnessmap_fragment>', 'roughnessFactor = mix( .15, .09, bOil );'], [FS, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( bN, 0. ) ).xyz );'], [FS, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .10;'],
    [FS, '#include <lights_physical_fragment>', 'material.specularColor = vec3( .035 ); material.specularF90 = .6;'],
    [FS, '#include <aomap_fragment>', `{ float fr = .035 + .5 * pow( 1. - saturate( dot( bN, bV ) ), 4. ); reflectedLight.directSpecular += glint( vBw, bV, bN, .004 ) * fr * 20.; }`]]);
}

// ———— 浮在面上的料和水泡 ————
// 每一圈的首尾共用顶点，辣椒皮和葱叶转到背面时也不断光。
function rings(n, sections, closed) {
  const P = [], C = [], I = [], c = new THREE.Color();
  sections.forEach((section, j) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, [x, y, z, color, shade] = section(a);
      P.push(x, y, z); c.set(color).multiplyScalar(shade); C.push(c.r, c.g, c.b);
      if (!j && !closed) continue;
      const b = j * n, d = (j ? j - 1 : sections.length - 1) * n, k = (i + 1) % n;
      I.push(d + i, d + k, b + i, d + k, b + k, b + i);
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

function chili(hi, cut) {
  const length = cut ? .36 : .62, seg = cut ? 4 : hi ? 9 : 6, sections = [];
  const ring = (t, size, color) => a => {
    const arch = 4 * t * (1 - t), fold = Math.sin(3 * a + 2.8 * t) + .6 * Math.sin(5 * a - 1.5 * t);
    const r = size * (1 + .085 * fold), y = Math.cos(a) * r, z = Math.sin(a) * r;
    // 两刀斜向不同，切面、辣椒皮和内壁都随同一斜度移动。
    const bevel = cut ? y * (.64 - 1.05 * t) + z * (.55 + .26 * t) : 0;
    return [(t - .5) * length + bevel, y * .87 + arch * (cut ? .014 : .036),
      z + arch * (cut ? .009 : .045), color, .89 + .14 * fold];
  };
  if (cut) sections.push(ring(.1, .041, '#510d03'), ring(0, .047, '#ffae58'));
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const r = cut ? .066 - .006 * Math.sin(t * 9) : i === 0 ? .017 : .062 * (1 - ((t - .1) / .9) ** 1.7) ** .75 + .004;
    sections.push(ring(t, r, !cut && !i ? '#69752b' : i & 1 ? '#ac200a' : '#941407'));
  }
  if (cut) sections.push(ring(1, .046, '#ffae58'), ring(.9, .039, '#510d03'));
  return rings(hi ? (cut ? 10 : 9) : (cut ? 7 : 6), sections, cut);
}

function scallion(hi) {
  // 少用一层藏在汤下的面，把这些面留给弯折的叶边。切口一边薄一边厚。
  const leaf = [[.056, -.029, '#679531'], [.085, -.029, '#285a12'], [.091, .015, '#2f8319'], [.078, .029, '#56a52c'], [.058, .028, '#b9e483']];
  return rings(hi ? 19 : 12, leaf.map(([r, h, color]) => a => {
    const fold = .064 * Math.cos(3 * a + .4) + .053 * Math.sin(2 * a);
    const width = r * (1 + fold) + (r < .06 ? .007 * Math.cos(a) : 0);
    return [width * Math.sin(a), h + .007 * Math.sin(2 * a - .4) + .006 * Math.cos(a),
      width * Math.cos(a), color, .93 + .13 * Math.sin(a) + fold];
  }), true);
}

// 只在食材贴汤的窄边染上红油，倾斜、浮沉时水线仍在汤面上。
// 花椒和沾红油的食材共用片元程序。花椒只取表面纹路，其它食材只取水线。
function wet(roughness, peppercorn = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !peppercorn, roughness });
  m.userData.uni = { uPepper: { value: peppercorn } };
  return patch(m, 'soup-garnish', [
    [VS, '#include <common>', 'varying vec4 vSpice;'],
    [VS, '#include <begin_vertex>', `vSpice = vec4(position * 21., (modelMatrix * instanceMatrix * vec4(transformed, 1.)).y - ${F(POT.broth)});`],
    [FS, '#include <common>', 'uniform bool uPepper; varying vec4 vSpice; float sdH( vec3 p ) { return sin( p.x * 9. + sin( p.y * 7. ) ) * sin( p.y * 10. + sin( p.z * 8. ) ) * sin( p.z * 9.5 + sin( p.x * 6. ) ); }'],
    [FS, '#include <map_fragment>', 'vec3 vSd = vSpice.xyz; if (uPepper) { float h = sdH( vSd ), m = smoothstep( .16, .06, abs( vSd.z + .10 * sin( vSd.x * 4. ) ) ) * smoothstep( -.1, .35, vSd.y ), l = smoothstep( .30, .16, abs( vSd.z ) ) * smoothstep( -.1, .35, vSd.y ); diffuseColor.rgb = mix( vec3( .055, .013, .005 ), vec3( .21, .058, .020 ), smoothstep( -.25, .6, h ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .42, .23, .10 ), l * .8 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .012, .004, .002 ), m ); }'],
    [FS, '#include <color_fragment>', `float stain = uPepper ? 0. : 1. - smoothstep(.0, .016, vSpice.w);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27,.034,.003), stain * .73);`],
    [FS, '#include <normal_fragment_maps>', 'if (uPepper) { float h = sdH( vSd ); vec3 a = dFdx( vViewPosition ), b = dFdy( vViewPosition ), r1 = cross( b, normal ), r2 = cross( normal, a ); float d = dot( a, r1 ); normal = normalize( abs( d ) * normal + sign( d ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) * .0055 ); }'],
    [FS, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(.12,.022,.003) * stain * stain;']
  ]);
}
const pepper = hi => new THREE.SphereGeometry(0.047, hi ? 14 : 9, hi ? 10 : 6);
const M0 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), VV = new THREE.Vector3(), SS = new THREE.Vector3();

const seed = () => wet(.55, true);

export class Soup {
  constructor(root, tier, surface) { this.surface = surface; this.root = root; this.hi = tier !== 'low'; this.kinds = []; this.g = new THREE.Group(); this.g.name = 'soup'; root.add(this.g); this.t = -1; }
  bind(world) {
    if (this.pot) return; const hi = this.hi, pot = this.pot = potMap(world, hi ? 512 : 256); U.uPot.value = pot.map; const rnd = rng(61), all = [];
    // 撒料：离浮块、锅壁远一点，不挡路；三三两两聚着，不匀着铺
    const hubs = [...Array(15)].map(() => { const a = rnd() * TAU, r = 1.9 + rnd() * 3; return [Math.cos(a) * r, Math.sin(a) * r]; }), spot = need => { for (let t = 0; t < 90; t++) { let x, z; if (rnd() < 0.62) { const h = hubs[Math.floor(rnd() * hubs.length)], a = rnd() * TAU, r = rnd() * 0.6; x = h[0] + Math.cos(a) * r; z = h[1] + Math.sin(a) * r; } else { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 5.1; x = Math.cos(a) * r; z = Math.sin(a) * r; } if (pot.far(x, z) < need + 0.13 || all.some(o => Math.hypot(o.x - x, o.z - z) < (o.s + need) * 0.8)) continue; const q = { x, z, s: need, a: rnd() * TAU, k: 0.8 + rnd() * 0.45, p: rnd() * TAU, w: 0.3 + rnd() * 0.5, tip: (rnd() - 0.5) }; all.push(q); return q; } return null; };
    for (const [geo, n, need, up, tilt, mat, foot, kind] of [
      [chili(hi, true), hi ? 24 : 13, .17, -.008, .84, wet(.29), [.22, .10], 'cut'],
      [chili(hi, false), hi ? 9 : 5, .28, -.007, .26, wet(.26), [.33, .09], 'whole'],
      [scallion(hi), hi ? 46 : 24, .08, .006, .48, wet(.38), [.115, .115], 'leaf'],
      [pepper(hi), hi ? 74 : 36, .045, .008, 3, seed(), [.062, .062], 'seed']
    ]) {
      const L = [...Array(n)].map(() => spot(need)).filter(Boolean), o = new THREE.InstancedMesh(geo, mat, L.length);
      // 沿用撒料时已有的随机数。每段的长短、扁圆、厚薄和入水角度各自固定。
      L.forEach(q => {
        const u = q.w - .55, v = q.p / TAU - .5;
        q.sx = q.sy = q.sz = q.k;
        if (kind === 'leaf') { q.sx *= 1.12 + .38 * u; q.sy *= .88 + .5 * v; q.sz *= .76 - .68 * u; }
        else if (kind !== 'seed') { q.sx *= .94 + (kind === 'cut' ? .64 : .31) * u; q.sy *= .93 + .4 * v; q.sz *= .98 - .36 * u; }
      });
      o.receiveShadow = true; o.frustumCulled = false; this.g.add(o); this.kinds.push({ o, L, up, tilt, foot });
    }
    // 每样料脚下一圈暗：汤贴着它凹下去
    const n = this.kinds.reduce((s, k) => s + k.L.length, 0), hm = new THREE.MeshBasicMaterial({ color: '#0c0100', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); hm.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float hr = 1. - smoothstep( .38, 1., length( vUv * 2. - 1. ) ); diffuseColor.a = .49 * hr * hr;'); }; hm.defines = { USE_UV: '' }; this.halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), hm, n); this.halo.frustumCulled = false; this.halo.renderOrder = 1; this.g.add(this.halo);
    // 鼓起来的水泡：半球，中间透、边上亮；破了给汤面推一圈波
    const bm = new THREE.MeshStandardMaterial({ color: '#c8401a', roughness: 0.06, transparent: true, depthWrite: false, emissive: '#5a0f04', emissiveIntensity: 0.5 }); thinSurface(bm, 'bubble');
    const N = hi ? 54 : 26; this.bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, hi ? 18 : 10, hi ? 8 : 5, 0, TAU, 0, Math.PI / 2), bm, N); this.bub.frustumCulled = false; this.bub.renderOrder = 2; this.g.add(this.bub); this.B = [...Array(N)].map((_, i) => i); this.g.position.set(POT.x, POT.broth, POT.z);
  }
  // 画之前调一次。t 是这一局的时间：同一个 t 画出来一模一样
  pose(t, cam, wave) {
    // 用原来的汤面材质。浪来时才细分，浪走了换回去，辣椒、浮沫、阴影和浮块一齐抬头。
    if (wave || this.flat) {
      const surface = this.surface;
      this.flat ??= surface.geometry;
      if (wave) {
        const g = this.rolling ??= new THREE.RingGeometry(POT.chim.r0 * .9, POT.R - .05, this.hi ? 72 : 48, this.hi ? 20 : 12).rotateX(-Math.PI / 2);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, swell(wave, POT.x + p.getX(i), POT.z + p.getZ(i)));
        p.needsUpdate = true;
        surface.geometry = g;
      } else { surface.geometry = this.flat; this.flat = null; }
    }
    U.uT.value = t % 3600; if (!this.pot) return; const near = !cam || Math.hypot(cam.position.x - POT.x, cam.position.z - POT.z) < (this.hi ? 17 : 13); this.g.visible = near; if (!near) return; let h = 0; const wob = (x, z) => Math.sin(x * 4.3 + z * 0.9 + t * 1.7) * 0.006 + Math.sin(x * 2.1 - z * 5.2 + t * 1.5) * 0.005;
    for (const { o, L, up, tilt, foot } of this.kinds) { L.forEach((q, i) => { const x = q.x + Math.sin(t * 0.11 * q.w + q.p) * 0.09, z = q.z + Math.cos(t * 0.13 * q.w + q.p * 1.7) * 0.09, a = q.a + Math.sin(t * 0.07 + q.p) * 0.35, rise = swell(wave, POT.x + x, POT.z + z); EE.set(q.tip * tilt + Math.sin(t * 1.4 + q.p) * 0.05, a, q.tip * tilt * 0.6 + Math.cos(t * 1.7 + q.p) * 0.05, 'YXZ'); o.setMatrixAt(i, M0.compose(VV.set(x, up + wob(x, z) + rise, z), QQ.setFromEuler(EE), SS.set(q.sx, q.sy, q.sz))); EE.set(0, a, 0); this.halo.setMatrixAt(h++, M0.compose(VV.set(x, .0003 + rise, z), QQ.setFromEuler(EE), SS.set(foot[0] * q.sx * 1.5, 1, foot[1] * q.sz * 1.5))); }); o.instanceMatrix.needsUpdate = true; } this.halo.instanceMatrix.needsUpdate = true;
    // 水泡：第 i 个在第 n 次冒在哪、多大，都从 (i, n) 算出来
    const H = (i, n, k) => { const v = Math.sin(i * 127.1 + n * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); }; let pops = []; this.B.forEach(i => { const T = 0.8 + H(i, 0, 9) * 1.1, u = t / T + H(i, 0, 8), n = Math.floor(u), f = u - n, big = i % 3 === 0, spot = SPOTS[i % SPOTS.length]; let x, z; if (i % 5 < 3) { const a = H(i, n, 1) * TAU, r = POT.chim.r0 + 0.5 + H(i, n, 2) * 0.42; x = Math.cos(a) * r; z = Math.sin(a) * r; } else { const a = H(i, n, 1) * TAU, r = Math.sqrt(H(i, n, 2)) * spot[2] * 0.7; x = spot[0] + Math.cos(a) * r; z = spot[1] + Math.sin(a) * r; }
      const room = this.pot.far(x, z), R = Math.min(room * 0.8, (big ? 0.15 : 0.085) * (0.7 + 0.65 * H(i, n, 3))), g = Math.min(1, f / 0.62), s = f < 0.84 && R > 0.02 ? R * (1 - (1 - g) ** 3) * (1 + 0.04 * Math.sin(t * 21 + i)) : 0; this.bub.setMatrixAt(i, M0.compose(VV.set(x, -.004 + swell(wave, POT.x + x, POT.z + z), z), QQ.identity(), SS.set(s || 1e-5, (s || 1e-5) * (0.62 + 0.25 * g), s || 1e-5))); if (big && f >= 0.84 && R > 0.02) pops.push([(f - 0.84) * T, x, z, R]); else if (big && n > 0) { const a = (f + 0.16) * T; if (a < 1.3) { const an = H(i, n - 1, 1) * TAU, r = POT.chim.r0 + 0.5 + H(i, n - 1, 2) * 0.42; if (i % 5 < 3) pops.push([a, Math.cos(an) * r, Math.sin(an) * r, 0.1]); else { const r = Math.sqrt(H(i, n - 1, 2)) * spot[2] * 0.7; pops.push([a, spot[0] + Math.cos(an) * r, spot[1] + Math.sin(an) * r, 0.1]); } } } }); this.bub.instanceMatrix.needsUpdate = true;
    pops.sort((a, b) => a[0] - b[0]); U.uPop.value.forEach((v, i) => pops[i] ? v.set(pops[i][1], pops[i][2], pops[i][0], 0.30) : v.set(0, 0, 9, 0));
  }
}
