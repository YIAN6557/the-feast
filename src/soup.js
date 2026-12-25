// 汤：大铜锅里的牛油红汤（半透的深红汤、浮在面上的油花、辣椒花椒葱花、滚起来的水泡），和小碗里的汤、茶、蘸料。
// 只管画面。踩在哪、汤有多高还是看 layout.js 和 data/world.bin，这里一律不改。
import * as THREE from 'three';
import { POT, CANDLES, flames } from './layout.js';
import { SURF, AREA, CELL } from './world.js';
import { rng } from './rng.js';
const F = v => (+v).toFixed(4), TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const D0 = 0.16, TILE = 5.4, HALF = POT.R + 0.45; // D0：油花图里记到离边多远；TILE：油花图铺一遍多大；HALF：距离图从锅中间往外多远
export const SPOTS = [0.7, 2.27, 3.84, 5.41].map((a, i) => [Math.cos(a) * (3.35 + (i & 1) * 0.5), Math.sin(a) * (3.35 + (i & 1) * 0.5), 0.34 + 0.08 * (i % 3)]); // 锅中间烟囱四周以外，另外几处在小滚（离锅心的位置、多大）

const tex = (d, n, m = n, wrap = THREE.RepeatWrapping) => { const t = new THREE.DataTexture(d, n, m); t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };

// 油花图（能平铺）：R 离油花边多远（0.5 是边，里面大），G、B 往里走的方向，A 每朵自己的一个数。
// 挨着的两朵谁也不叠谁：中间压出一条平的界线，和真的油花挤在一起一样
const oils = new Map();
function oilTile(N) {
  if (oils.has(N)) return oils.get(N); const rnd = rng(41), L = [], S = N / TILE, G = 12, bins = Array.from({ length: G * G }, () => []), dst = (a, b) => { let x = Math.abs(a[0] - b[0]), y = Math.abs(a[1] - b[1]); return Math.hypot(Math.min(x, TILE - x), Math.min(y, TILE - y)); };
  const near = q => { const o = [], a = Math.floor(q[0] / TILE * G), b = Math.floor(q[1] / TILE * G); for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) o.push(...bins[(b + j + G) % G * G + (a + i + G) % G]); return o; };
  // 大的先放，允许挤进去一点；小的填缝；很小的成串撒在大的边上
  for (const [n, r0, r1, pw, gap] of [[15, 0.34, 0.6, 1, 0.84], [60, 0.13, 0.3, 1.5, 0.87], [270, 0.05, 0.12, 1.4, 0.93], [620, 0.014, 0.045, 1.6, 1.05]]) for (let i = 0, t = 0; i < n && t < n * 14; t++) { const q = [rnd() * TILE, rnd() * TILE, r0 + (r1 - r0) * rnd() ** pw, rnd() * TAU, rnd(), rnd() * TAU]; if (near(q).some(o => dst(o, q) < (o[2] + q[2]) * gap)) continue; L.push(q); bins[Math.floor(q[1] / TILE * G) * G + Math.floor(q[0] / TILE * G)].push(q); i++; }
  const A = new Float32Array(N * N).fill(-9), B = new Float32Array(N * N).fill(-9), I = new Uint8Array(N * N);
  for (const [x, y, r, p, id, p2] of L) { const reach = r + Math.min(D0, r * 1.6 + 0.02), n = Math.ceil(reach * S), cx = x * S, cy = y * S, w = 0.055 + 0.05 * id; for (let v = -n; v <= n; v++) for (let u = -n; u <= n; u++) { const px = Math.floor(cx) + u, py = Math.floor(cy) + v, dx = (px + 0.5 - cx) / S, dy = (py + 0.5 - cy) / S, d = Math.hypot(dx, dy); if (d > reach) continue; const a = r > 0.045 ? Math.atan2(dy, dx) : 0, s = r * (1 + (r > 0.045 ? w * Math.sin(2 * a + p) + 0.4 * w * Math.sin(3 * a + p2) : 0)) - d, k = ((py % N + N) % N) * N + (px % N + N) % N; if (s > A[k]) { B[k] = A[k]; A[k] = s; I[k] = 40 + id * 215; } else if (s > B[k]) B[k] = s; } }
  const H = A; for (let k = 0; k < H.length; k++) { const s = A[k], q = B[k] > -8 ? (s - B[k]) * 0.5 - 0.007 : 9, e = Math.max(0, 0.035 - Math.abs(s - q)) / 0.035; H[k] = cl(Math.min(s, q) - e * e * 0.035 * 0.25, -D0, D0); }
  const Z = H.slice(), T = new Float32Array(N * N); for (let r = 0; r < 2; r++) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) T[y * N + x] = (Z[y * N + (x + N - 1) % N] + 2 * Z[y * N + x] + Z[y * N + (x + 1) % N]) / 4; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) Z[y * N + x] = (T[(y + N - 1) % N * N + x] + 2 * T[y * N + x] + T[(y + 1) % N * N + x]) / 4; } // 柔一遍再求方向，边上才不会出锯齿一样的小虚线
  const O = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = y * N + x, gx = Z[y * N + (x + 1) % N] - Z[y * N + (x + N - 1) % N], gy = Z[(y + 1) % N * N + x] - Z[(y + N - 1) % N * N + x], l = Math.max(Math.hypot(gx, gy), 1e-5), m = Math.min(1, l * S * 0.8); O[k * 4] = Math.round(((H[k] * 0.5 + Z[k] * 0.5) / D0 * 0.5 + 0.5) * 255); O[k * 4 + 1] = Math.round(127.5 + gx / l * m * 127); O[k * 4 + 2] = Math.round(127.5 + gy / l * m * 127); O[k * 4 + 3] = I[k]; }
  const t = tex(O, N); oils.set(N, t); return t;
}
// 沉在汤里的料：一张带透明的图，边都是糊的（隔着浑汤看）。辣椒皮、花椒、蒜末、姜末
function sunkTex(N) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = N; const rnd = rng(23), put = f => { const X = rnd() * N, Y = rnd() * N, a = rnd() * TAU; const m = N * 0.08; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { if (X + i * N < -m || X + i * N > N + m || Y + j * N < -m || Y + j * N > N + m) continue; x.save(); x.translate(X + i * N, Y + j * N); x.rotate(a); f(); x.restore(); } }; x.lineCap = 'round';
  for (let i = 0; i < 64; i++) { const l = N * (0.02 + rnd() * 0.036), w = N * (0.012 + rnd() * 0.012), b = (rnd() - 0.5) * l, h = 2 + rnd() * 10; put(() => { x.strokeStyle = `hsla(${h},90%,${8 + h * 0.9}%,1)`; x.lineWidth = w; x.beginPath(); x.moveTo(-l, 0); x.quadraticCurveTo(0, b, l, 0); x.stroke(); x.strokeStyle = 'rgba(255,120,60,.55)'; x.lineWidth = w * 0.22; x.beginPath(); x.moveTo(-l * 0.8, -w * 0.2); x.quadraticCurveTo(0, b - w * 0.2, l * 0.8, -w * 0.2); x.stroke(); }); }
  for (let i = 0; i < 90; i++) { const r = N * (0.0045 + rnd() * 0.004); put(() => { x.fillStyle = rnd() < 0.8 ? '#240a05' : '#4a1a0a'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill(); }); } for (let i = 0; i < 150; i++) { const r = N * (0.003 + rnd() * 0.006); put(() => { x.fillStyle = 'rgba(255,190,110,.9)'; x.beginPath(); x.ellipse(0, 0, r, r * 0.6, 0, 0, 7); x.fill(); }); }
  // 整张柔一次。一笔一笔加滤镜会把显卡拖垮
  const o = document.createElement('canvas'), y = o.getContext('2d'); o.width = o.height = N; y.fillStyle = y.createPattern(c, 'repeat'); y.filter = `blur(${N / 340}px)`; y.fillRect(-N, -N, 3 * N, 3 * N); const t = new THREE.CanvasTexture(o); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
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
export function brothMat(tier) {
  const hi = tier !== 'low', m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2, metalness: 0 }); U.uOil.value = oilTile(hi ? 1024 : 512); U.uSunk.value = sunkTex(hi ? 1024 : 512); U.uPot.value ||= tex(new Uint8Array([255, 128, 128, 0]), 1, 1, THREE.ClampToEdgeWrapping); m.userData.broth = 1;
  const wave = [[4.3, 0.9, 0.35, 1.7, 0.016], [2.1, -5.2, 2.2, 1.5, 0.014], [-8.6, 3.1, 4.6, 2.4, 0.012], ...(hi ? [[-3.5, -12.4, 1.2, 3.1, 0.012], [15.7, 7.3, 0.3, 3.7, 0.010], [-19, 14.6, 2.9, 4.4, 0.009]] : [])];
  return patch(m, 'broth' + (hi ? 1 : 0), [[VS, '#include <common>', 'varying vec3 vBw;'], [VS, '#include <begin_vertex>', 'vBw = ( modelMatrix * vec4( transformed, 1. ) ).xyz;'],
    [FS, '#include <common>', `varying vec3 vBw; uniform sampler2D uOil, uSunk, uPot; uniform float uT; uniform vec4 uPop[ 6 ]; vec3 bN, bV, bGlow; float bOil, bRough;`],
    [FS, '#include <lights_pars_begin>', GLINT(hi ? 12 : 5)],
    [FS, '#include <map_fragment>', `{
  vec2 P = vBw.xz - vec2( ${F(POT.x)}, ${F(POT.z)} ); float R = length( P ); bV = normalize( cameraPosition - vBw );
  vec4 Q = texture2D( uPot, P / ${F(2 * HALF)} + .5 ); float dP = Q.r * .5, boil = Q.a; vec2 gP = Q.gb * 2. - 1.;
  // 水面的坡度：一直在晃的细波，烟囱脚和几处小滚往外一圈圈推，水泡破了再推一圈
  vec2 w = vec2( 0. ); ${wave.map(([x, y, p, s, a]) => `w += vec2( ${F(x)}, ${F(y)} ) * ( cos( dot( P, vec2( ${F(x)}, ${F(y)} ) ) + ${F(p)} + uT * ${F(s)} ) * ${F(a / Math.hypot(x, y) * 2.2)} );`).join(' ')}
  { float q = max( 0., R - 1.5 ); w += P / max( R, .1 ) * cos( q * 15. - uT * 6.2 ) * exp( - q * 1.25 ) * .30; }
  ${SPOTS.map(([x, y, r], i) => `{ vec2 e = P - vec2( ${F(x)}, ${F(y)} ); float d = length( e ); w += e / max( d, .05 ) * cos( d * 17. - uT * ${F(6.6 + i * 0.7)} ) * exp( - max( 0., d - ${F(r * 0.5)} ) * 2.3 ) * .26; }`).join(' ')}
  ${hi ? 'for ( int i = 0; i < 6; i ++ ) { vec2 e = P - uPop[ i ].xy; float d = length( e ), a = uPop[ i ].z, x = ( d - a * .75 ) * 13.; w += e / max( d, .03 ) * sin( x ) * exp( - x * x * .06 - a * 2.4 ) * uPop[ i ].w; }' : ''}
  // 油花：整层慢慢绕着烟囱转，边转边被水波推得变形；碰到浮块、锅壁和滚的地方会让开
  float an = uT * .011, cs = cos( an ), sn = sin( an ); vec2 p2 = P + w * .16 + .075 * vec2( sin( P.y * 1.7 + uT * .21 ), sin( P.x * 1.9 - uT * .17 ) ); p2 = vec2( cs * p2.x - sn * p2.y, sn * p2.x + cs * p2.y );
  vec4 O = texture2D( uOil, p2 / ${F(TILE)} ); vec2 g = O.gb * 2. - 1.; g = vec2( cs * g.x + sn * g.y, - sn * g.x + cs * g.y );
  float s = ( O.r - .5 ) * ${F(2 * D0)} - .075 * exp( - dP / .05 ) - .13 * smoothstep( .35, .95, boil ); vec2 px = dFdx( vBw.xz ), py = dFdy( vBw.xz ); float ft = max( length( px ), length( py ) ), fm = sqrt( length( px ) * length( py ) ), aw = max( abs( dot( g, px ) ) + abs( dot( g, py ) ), .0015 ); bOil = smoothstep( - aw, aw, s ); float in0 = max( s, 0. ), ex0 = max( - s, 0. );
  // 坡度合起来：油花像一片鼓起来的薄透镜，边上最陡；浮块和锅壁把汤吸上来一圈
  float men = exp( - dP / .038 ), lens = bOil * exp( - in0 / .030 ) * .62 - ( 1. - bOil ) * exp( - ex0 / .016 ) * .22, fd = clamp( .02 / aw, 0., 1. );
  vec2 sl = w * mix( 1., .72, bOil ) + g * lens * fd - gP * men * 1.15 * smoothstep( .0, .012, dP );
  bN = normalize( vec3( - sl.x, 1., - sl.y ) );
  // 汤：半透的深红。沉在里面的料按折射的方向错开一点，越斜着看、越深，越看不见
  vec2 rf = - bV.xz / max( bV.y, .28 ) * .62 - sl * .5; float see = smoothstep( .08, .62, bV.y );
  vec4 K = texture2D( uSunk, ( P * .985 + rf * .20 ) / 3.7 + vec2( uT * .0012, - uT * .0009 ) ); float mu = texture2D( uOil, ( P + rf * .55 + vec2( - uT * .02, uT * .014 ) ) * .047 + .31 ).r;
  vec3 soup = mix( vec3( .185, .0105, .0030 ), vec3( .070, .0034, .0014 ), smoothstep( .15, .75, mu ) ); soup = mix( soup, K.rgb * vec3( .62, .20, .12 ), K.a * mix( .25, .8, see ) );
  soup *= 1. + 1.1 * boil; soup = mix( soup, vec3( .30, .026, .005 ), smoothstep( .45, 1., boil ) * .6 );
  // 油：越厚越红，边上薄，透出橙黄
  float th = in0 / ( in0 + .045 ), id = fract( O.a * 5.3 ); vec3 oil = mix( vec3( .50, .092, .0075 ), mix( vec3( .165, .0098, .0014 ), vec3( .235, .0230, .0024 ), id ), th ); 
  { vec4 K2 = ${hi ? 'texture2D( uSunk, ( P * .985 + rf * .12 + g * exp( - in0 / .06 ) * .10 ) / 3.7 + vec2( uT * .0012, - uT * .0009 ) )' : 'K'}; vec3 un = mix( vec3( .052, .0022, .0008 ), vec3( .150, .0085, .0016 ), smoothstep( .2, .8, mu ) ); un = mix( un, K2.rgb * vec3( .95, .34, .13 ), K2.a * mix( .30, .9, see ) ); oil = mix( oil, un, mix( .55, .90, see ) * th * th );
    ${hi ? `vec4 Z = texture2D( uOil, p2 * 2.63 / ${F(TILE)} + .37 ); float z = ( Z.r - .5 ) * ${F(2 * D0)} - .035, zw = aw * 2.63, zo = smoothstep( - zw, zw, z ) * smoothstep( .05, .12, in0 ) * smoothstep( .022, .008, ft ), zr = exp( - max( z, 0. ) / .035 ); vec2 zg = Z.gb * 2. - 1.; zg = vec2( cs * zg.x + sn * zg.y, - sn * zg.x + cs * zg.y ); oil = mix( oil, oil * ( .80 + .75 * zr * max( dot( zg, vec2( .4, .9 ) ), 0. ) ) + vec3( .16, .030, .003 ) * zr, zo ); sl += zg * zo * zr * .22; bN = normalize( vec3( - sl.x, 1., - sl.y ) );` : ''} }
  // 光从火苗那边斜着进到油花里：背光那边的边上聚起一道亮，迎光那边是暗的
  vec2 Lx = vec2( .4, .9 );
  #if defined( HALL_SUN ) && ! defined( NO_HALL_SUN )
  { vec4 h = hallVol( vBw + vec3( 0., .1, 0. ), vec3( 0., 1., 0. ) ); Lx = h.xz / max( length( h.xyz ), .001 ); }
  #endif
  float ed = bOil * exp( - in0 / .020 ), fa = dot( g, Lx ); oil += vec3( .95, .30, .035 ) * ed * max( fa, 0. ) * .85 * fd; oil *= 1. - .5 * ed * max( - fa, 0. ) * fd;
  soup *= 1. - .55 * exp( - ex0 / .020 ) * ( 1. - bOil ) * ( .55 - .45 * fa ) * fd; // 油花在汤面上压出的一圈暗
  vec3 c = mix( soup, oil, bOil );
  // 细泡沫：滚的地方一小撮一小撮，一颗颗长大、破掉
  { vec2 q = P * 2.9 + w * .4; vec4 f = texture2D( uOil, q / ${F(TILE)} ); float a = fract( f.a * 17.3 + uT * ( .22 + .3 * f.a ) ), e = ( f.r - .5 ) * ${F(2 * D0)} - .06 * ( 1. - smoothstep( 0., .5, a ) ) - .5 * step( .93, a ), on = smoothstep( .32, .8, boil + .25 * ( f.a - .5 ) ) * step( .02, dP ), fw = max( fwidth( e ), .002 ), k = on * smoothstep( - fw, fw, e ) * smoothstep( .024, .009, fm ); vec2 h = f.gb * 2. - 1.; bN = normalize( bN - vec3( h.x, 0., h.y ) * k * exp( - max( e, 0. ) / .05 ) * .9 ); c = mix( c, vec3( .52, .088, .016 ), k * ( .10 + .75 * exp( - max( e, 0. ) / .012 ) ) ); bOil = max( bOil, k * .6 ); }
  // 浮块和锅壁边上：先一圈暗，贴着的那一线汤爬上去，薄了，透亮
  c *= 1. - .72 * exp( - dP / .085 ); c += vec3( .52, .085, .012 ) * exp( - dP / .016 ) * .55;
  bRough = mix( .24, .085, bOil ); diffuseColor.rgb = c; bGlow = c * mix( .26, .34, bOil );
}`],
    [FS, '#include <roughnessmap_fragment>', 'roughnessFactor = bRough;'], [FS, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( bN, 0. ) ).xyz );'], [FS, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += bGlow;'],
    [FS, '#include <lights_physical_fragment>', 'material.specularColor = vec3( .030 ); material.specularF90 = mix( .20, .42, bOil );'], // 斜着看也不反成一片白
    [FS, '#include <aomap_fragment>', `{ float fr = .035 + .55 * pow( 1. - saturate( dot( bN, bV ) ), 4. ); reflectedLight.directSpecular += glint( vBw, bV, bN, mix( .0022, .0007, bOil ) ) * fr * mix( 34., 80., bOil )
#if defined( HALL_SUN ) && ! defined( NO_HALL_SUN )
 * mix( 1., hallDyn, .5 )
#endif
; }`]]);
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
  const hi = tier !== 'low', [deep, thin, thick, fat, oil] = KIND[kind], C = c => { const k = new THREE.Color(c); return `vec3( ${F(k.r)}, ${F(k.g)}, ${F(k.b)} )`; }, has = !!SPRIN[kind], m = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0 }); if (has) m.map = sprinkles(kind, hi ? 256 : 128); U.uOil.value ||= oilTile(hi ? 1024 : 512); m.defines = { ...m.defines, USE_UV: '' };
  return patch(m, 'soup' + kind + (hi ? 1 : 0), [[VS, '#include <common>', 'varying vec3 vBw; varying vec3 vBc;'], [VS, '#include <begin_vertex>', `#ifdef USE_INSTANCING
  vBw = ( modelMatrix * instanceMatrix * vec4( transformed, 1. ) ).xyz; vBc = vec3( position.xz, length( instanceMatrix[ 0 ].xyz ) );
  #else
  vBw = ( modelMatrix * vec4( transformed, 1. ) ).xyz; vBc = vec3( position.xz, length( modelMatrix[ 0 ].xyz ) );
  #endif`],
    [FS, '#include <common>', 'varying vec3 vBw; varying vec3 vBc; uniform sampler2D uOil; uniform float uT; vec3 bN, bV; float bOil, bEdge;'], [FS, '#include <lights_pars_begin>', GLINT(hi ? 4 : 1).replace(/for \( int i[^\n]*\n/, '\n')],
    [FS, '#include <map_fragment>', `{ vec2 c = vBc.xy; float r = length( c ), e = ( 1. - r ) * vBc.z; bV = normalize( cameraPosition - vBw ); vec2 o = c / max( r, .001 ), sl = vec2( 0. ); vec4 spr = ${has ? 'vec4( diffuseColor.rgb, texture2D( map, vMapUv ).a )' : 'vec4( 0. )'}; bOil = 0.;
  sl += .012 * vec2( cos( vBw.x * 7. + uT * 1.3 ), cos( vBw.z * 6. - uT * 1.1 ) );
  // 碗是圆底的：往里看，看穿的那一点按折射错开；中间最深
  vec2 q = c - bV.xz / max( bV.y, .3 ) * .22; float dp = sqrt( max( 0., 1. - dot( q, q ) * .97 ) ); vec3 a = pow( ${C(deep)} / ${C(thin)}, vec3( min( 1.6, dp * dp * ${F(thick)} * .75 ) ) ), col = ${C(thin)} * a;
  ${fat ? `{ vec4 O = texture2D( uOil, vBw.xz * ${kind === 'clear' || kind === 'veg' ? '1.1' : '1.7'} / ${F(TILE)} + .13 ); float s = ( O.r - .5 ) * ${F(2 * D0)} - ${F(0.05 * (1 - fat))} - .05 * exp( - e / .03 ), w = max( fwidth( s ), .002 ); bOil = smoothstep( - w, w, s ); vec2 g = O.gb * 2. - 1.; float rim = exp( - max( s, 0. ) / .02 ) * clamp( .02 / w, 0., 1. ); sl += g * bOil * rim * .4; vec3 f = mix( col, ${C(oil)}, .42 + .25 * fract( O.a * 5.3 ) ); f *= 1. + .55 * rim * dot( g, vec2( .4, .9 ) ); col = mix( col, f, bOil * ${F(0.35 + 0.5 * fat)} ); col *= 1. - .3 * exp( - max( - s, 0. ) / .015 ) * ( 1. - bOil ); }` : ''}
  col = mix( col, spr.rgb, spr.a );
  // 弯液面：贴着碗壁一圈，先暗一线，最外面薄得透亮
  bEdge = exp( - e / .022 ); sl -= - o * bEdge * .9; col *= 1. - .5 * exp( - pow( ( e - .045 ) / .03, 2. ) ); col = mix( col, ${C(thin)} * 1.15, bEdge * .6 );
  bN = normalize( vec3( - sl.x, 1., - sl.y ) ); diffuseColor.rgb = col; }`],
    [FS, '#include <roughnessmap_fragment>', 'roughnessFactor = mix( .15, .09, bOil );'], [FS, '#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( bN, 0. ) ).xyz );'], [FS, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .10;'],
    [FS, '#include <lights_physical_fragment>', 'material.specularColor = vec3( .035 ); material.specularF90 = .6;'],
    [FS, '#include <aomap_fragment>', `{ float fr = .035 + .5 * pow( 1. - saturate( dot( bN, bV ) ), 4. ); reflectedLight.directSpecular += glint( vBw, bV, bN, .004 ) * fr * 20.; }`]]);
}

// ———— 浮在面上的料和水泡 ————
const paint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3), k = new THREE.Color(); for (let i = 0; i < p.count; i++) { f(k, p.getX(i), p.getY(i), p.getZ(i), i); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
// 沿 X 的一根弯管子：r(t) 粗细，bend 弯多少；open：两头是切口，看得见里面空的
function tube(L, seg, n, r, bend, open) {
  const P = [], I = [], C = [], k = new THREE.Color(), ring = (x, y, q, col, wob) => { const b = P.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * TAU, w = 1 + wob * Math.sin(a * 3 + x * 9); P.push(x, y + Math.cos(a) * q * w, Math.sin(a) * q * w); k.set(col); C.push(k.r, k.g, k.b); } return b; }, join = (a, b) => { for (let i = 0; i < n; i++) I.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i); };
  const y = t => bend * (1 - (2 * t - 1) ** 2), X = t => (t - 0.5) * L; let was = -1; if (open) { const a = ring(X(0) + L * 0.12, y(0.1), r(0) * 0.62, '#3a0603', 0.05), b = ring(X(0), y(0), r(0) * 0.70, '#e8955a', 0.05); join(a, b); was = ring(X(0), y(0), r(0), '#b01208', 0.05); join(b, was); }
  for (let s = 0; s <= seg; s++) { const t = s / seg, q = ring(X(t), y(t), r(t), open || t > 0.1 ? (s & 1 ? '#a30d06' : '#8e0a05') : '#5a7a26', 0.07); if (was >= 0) join(was, q); was = q; }
  if (open) { const a = ring(X(1), y(1), r(1) * 0.70, '#e8955a', 0.05), b = ring(X(1) - L * 0.12, y(0.9), r(1) * 0.62, '#3a0603', 0.05); join(was, a); join(a, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
const scallion = n => { const g = new THREE.LatheGeometry([[0.056, 0.030], [0.066, 0.036], [0.086, 0.030], [0.093, 0], [0.086, -0.030], [0.060, -0.030], [0.056, 0.030]].map(p => new THREE.Vector2(...p)), n); return paint(g, (k, x, y, z) => { const r = Math.hypot(x, z); k.set(r > 0.08 ? '#3f8a1a' : r > 0.062 ? '#8fc04a' : '#d6e6a0'); }); };
const pepper = hi => new THREE.SphereGeometry(0.047, hi ? 14 : 9, hi ? 10 : 6);
const M0 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), VV = new THREE.Vector3(), SS = new THREE.Vector3();

// 花椒：细疙瘩和裂开的口子在着色器里现算
const seed = () => patch(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 }), 'seed', [[VS, '#include <common>', 'varying vec3 vSd;'], [VS, '#include <begin_vertex>', 'vSd = position * 21.;'], [FS, '#include <common>', 'varying vec3 vSd; float sdH( vec3 p ) { return sin( p.x * 9. + sin( p.y * 7. ) ) * sin( p.y * 10. + sin( p.z * 8. ) ) * sin( p.z * 9.5 + sin( p.x * 6. ) ); }'],
  [FS, '#include <map_fragment>', '{ float h = sdH( vSd ), m = smoothstep( .16, .06, abs( vSd.z + .10 * sin( vSd.x * 4. ) ) ) * smoothstep( -.1, .35, vSd.y ), l = smoothstep( .30, .16, abs( vSd.z ) ) * smoothstep( -.1, .35, vSd.y ); diffuseColor.rgb = mix( vec3( .055, .013, .005 ), vec3( .21, .058, .020 ), smoothstep( -.25, .6, h ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .42, .23, .10 ), l * .8 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .012, .004, .002 ), m ); }'],
  [FS, '#include <normal_fragment_maps>', '{ float h = sdH( vSd ); vec3 a = dFdx( vViewPosition ), b = dFdy( vViewPosition ), r1 = cross( b, normal ), r2 = cross( normal, a ); float d = dot( a, r1 ); normal = normalize( abs( d ) * normal + sign( d ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ) * .0055 ); }']]);

export class Soup {
  constructor(root, tier) { this.root = root; this.hi = tier !== 'low'; this.kinds = []; this.g = new THREE.Group(); this.g.name = 'soup'; root.add(this.g); this.t = -1; }
  bind(world) {
    if (this.pot) return; const hi = this.hi, pot = this.pot = potMap(world, hi ? 512 : 256); U.uPot.value = pot.map; const rnd = rng(61), wet = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, ...o }), all = [];
    // 撒料：离浮块、锅壁远一点，不挡路；三三两两聚着，不匀着铺
    const hubs = [...Array(15)].map(() => { const a = rnd() * TAU, r = 1.9 + rnd() * 3; return [Math.cos(a) * r, Math.sin(a) * r]; }), spot = need => { for (let t = 0; t < 90; t++) { let x, z; if (rnd() < 0.62) { const h = hubs[Math.floor(rnd() * hubs.length)], a = rnd() * TAU, r = rnd() * 0.6; x = h[0] + Math.cos(a) * r; z = h[1] + Math.sin(a) * r; } else { const a = rnd() * TAU, r = Math.sqrt(rnd()) * 5.1; x = Math.cos(a) * r; z = Math.sin(a) * r; } if (pot.far(x, z) < need + 0.13 || all.some(o => Math.hypot(o.x - x, o.z - z) < (o.s + need) * 0.8)) continue; const q = { x, z, s: need, a: rnd() * TAU, k: 0.8 + rnd() * 0.45, p: rnd() * TAU, w: 0.3 + rnd() * 0.5, tip: (rnd() - 0.5) }; all.push(q); return q; } return null; };
    for (const [geo, n, need, up, tilt, mat, foot] of [[tube(0.36, 4, hi ? 10 : 7, t => 0.066 - 0.006 * Math.sin(t * 9), 0.025, true), hi ? 24 : 13, 0.17, 0.012, 0.22, wet(), [0.22, 0.10]], [tube(0.62, hi ? 9 : 6, hi ? 9 : 6, t => t < 0.1 ? 0.014 + t * 0.12 : 0.058 * Math.pow(Math.max(0, 1 - ((t - 0.1) / 0.9) ** 1.7), 0.75) + 0.004, 0.09, false), hi ? 9 : 5, 0.28, 0.008, 0.12, wet({ roughness: 0.16 }), [0.33, 0.09]], [scallion(hi ? 16 : 10), hi ? 46 : 24, 0.08, 0.010, 0.5, wet({ roughness: 0.32, side: THREE.DoubleSide }), [0.115, 0.115]], [pepper(hi), hi ? 74 : 36, 0.045, 0.008, 3, seed(), [0.062, 0.062]]]) {
      const L = [...Array(n)].map(() => spot(need)).filter(Boolean), o = new THREE.InstancedMesh(geo, mat, L.length); o.receiveShadow = true; o.frustumCulled = false; this.g.add(o); this.kinds.push({ o, L, up, tilt, foot }); }
    // 每样料脚下一圈暗：汤贴着它凹下去
    const n = this.kinds.reduce((s, k) => s + k.L.length, 0), hm = new THREE.MeshBasicMaterial({ color: '#0c0100', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); hm.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'float hr = length( vUv * 2. - 1. ); diffuseColor.a = .62 * smoothstep( 1., .45, hr ) * smoothstep( 1., .45, hr );'); }; hm.defines = { USE_UV: '' }; this.halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), hm, n); this.halo.frustumCulled = false; this.halo.renderOrder = 1; this.g.add(this.halo);
    // 鼓起来的水泡：半球，中间透、边上亮；破了给汤面推一圈波
    const bm = new THREE.MeshStandardMaterial({ color: '#c8401a', roughness: 0.06, transparent: true, depthWrite: false, emissive: '#5a0f04', emissiveIntensity: 0.5 }); patch(bm, 'bub', [[FS, '#include <opaque_fragment>', '{ float f = 1. - saturate( dot( normal, normalize( vViewPosition ) ) ); gl_FragColor.a = clamp( .16 + .84 * pow( f, 1.7 ) + dot( reflectedLight.directSpecular, vec3( .6 ) ), 0., 1. ); gl_FragColor.rgb += vec3( 1., .42, .16 ) * ( pow( f, 4. ) * .5 + .03 ); }']]);
    const N = hi ? 54 : 26; this.bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, hi ? 18 : 10, hi ? 8 : 5, 0, TAU, 0, Math.PI / 2), bm, N); this.bub.frustumCulled = false; this.bub.renderOrder = 2; this.g.add(this.bub); this.B = [...Array(N)].map((_, i) => i); this.g.position.set(POT.x, POT.broth, POT.z);
  }
  // 画之前调一次。t 是这一局的时间：同一个 t 画出来一模一样
  pose(t, cam) {
    U.uT.value = t % 3600; if (!this.pot) return; const near = !cam || Math.hypot(cam.position.x - POT.x, cam.position.z - POT.z) < (this.hi ? 17 : 13); this.g.visible = near; if (!near) return; let h = 0; const wob = (x, z) => Math.sin(x * 4.3 + z * 0.9 + t * 1.7) * 0.006 + Math.sin(x * 2.1 - z * 5.2 + t * 1.5) * 0.005;
    for (const { o, L, up, tilt, foot } of this.kinds) { L.forEach((q, i) => { const x = q.x + Math.sin(t * 0.11 * q.w + q.p) * 0.09, z = q.z + Math.cos(t * 0.13 * q.w + q.p * 1.7) * 0.09, a = q.a + Math.sin(t * 0.07 + q.p) * 0.35; EE.set(q.tip * tilt + Math.sin(t * 1.4 + q.p) * 0.05, a, q.tip * tilt * 0.6 + Math.cos(t * 1.7 + q.p) * 0.05, 'YXZ'); o.setMatrixAt(i, M0.compose(VV.set(x, up + wob(x, z), z), QQ.setFromEuler(EE), SS.setScalar(q.k))); EE.set(0, a, 0); this.halo.setMatrixAt(h++, M0.compose(VV.set(x, 0.003, z), QQ.setFromEuler(EE), SS.set(foot[0] * q.k * 1.5, 1, foot[1] * q.k * 1.5))); }); o.instanceMatrix.needsUpdate = true; } this.halo.instanceMatrix.needsUpdate = true;
    // 水泡：第 i 个在第 n 次冒在哪、多大，都从 (i, n) 算出来
    const H = (i, n, k) => { const v = Math.sin(i * 127.1 + n * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); }; let pops = []; this.B.forEach(i => { const T = 0.8 + H(i, 0, 9) * 1.1, u = t / T + H(i, 0, 8), n = Math.floor(u), f = u - n, big = i % 3 === 0, spot = SPOTS[i % SPOTS.length]; let x, z; if (i % 5 < 3) { const a = H(i, n, 1) * TAU, r = POT.chim.r0 + 0.5 + H(i, n, 2) * 0.42; x = Math.cos(a) * r; z = Math.sin(a) * r; } else { const a = H(i, n, 1) * TAU, r = Math.sqrt(H(i, n, 2)) * spot[2] * 0.7; x = spot[0] + Math.cos(a) * r; z = spot[1] + Math.sin(a) * r; }
      const room = this.pot.far(x, z), R = Math.min(room * 0.8, (big ? 0.15 : 0.085) * (0.7 + 0.65 * H(i, n, 3))), g = Math.min(1, f / 0.62), s = f < 0.84 && R > 0.02 ? R * (1 - (1 - g) ** 3) * (1 + 0.04 * Math.sin(t * 21 + i)) : 0; this.bub.setMatrixAt(i, M0.compose(VV.set(x, -0.004, z), QQ.identity(), SS.set(s || 1e-5, (s || 1e-5) * (0.62 + 0.25 * g), s || 1e-5))); if (big && f >= 0.84 && R > 0.02) pops.push([(f - 0.84) * T, x, z, R]); else if (big && n > 0) { const a = (f + 0.16) * T; if (a < 1.3) { const an = H(i, n - 1, 1) * TAU, r = POT.chim.r0 + 0.5 + H(i, n - 1, 2) * 0.42; if (i % 5 < 3) pops.push([a, Math.cos(an) * r, Math.sin(an) * r, 0.1]); else { const r = Math.sqrt(H(i, n - 1, 2)) * spot[2] * 0.7; pops.push([a, spot[0] + Math.cos(an) * r, spot[1] + Math.sin(an) * r, 0.1]); } } } }); this.bub.instanceMatrix.needsUpdate = true;
    pops.sort((a, b) => a[0] - b[0]); U.uPop.value.forEach((v, i) => pops[i] ? v.set(pops[i][1], pops[i][2], pops[i][0], 0.30) : v.set(0, 0, 9, 0));
  }
}
