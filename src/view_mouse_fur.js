// 老鼠的毛和皮。模型是 tools/m_fur.mjs 出的：身子是光滑的，每个点记着毛色、毛长、毛往哪边倒。
//   dressMouse(m, tier) → { body, shell, U }   m 是 loadMouse 给的那一组；U 是要每帧改的数（毛往哪边甩、轮廓光、压扁……）
// 长毛的办法：同一片身子一层套一层往外画（high 14 层、low 5 层；离镜头远了自动少几层），每一层只留毛尖还够得着的地方。毛的位置来自一小块立体的图，现算，不下载。
import * as THREE from 'three';
const LAY = { high: 14, low: 5, thin: 5 }, DEN = { high: 17.4, low: 10.1 }, CELLS = 14, TEX3 = 56; // 立体图里一边有几根毛、几格
let HAIR = null;
// R：这一点上的毛有多高（0..1，越靠近毛根中心越高）；G：这一根的深浅
function hairTex() {
  if (HAIR) return HAIR; const N = TEX3, C = CELLS, d = new Uint8Array(N * N * N * 2); let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }, pt = new Float32Array(C * C * C * 5); for (let i = 0; i < C * C * C; i++) { pt[i * 5] = rnd(); pt[i * 5 + 1] = rnd(); pt[i * 5 + 2] = rnd(); pt[i * 5 + 3] = .62 + .38 * rnd(); pt[i * 5 + 4] = rnd(); }
  const k = C / N; for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = (x + .5) * k, Y = (y + .5) * k, Z = (z + .5) * k, cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z); let b = 0, t = .5; for (let a = -1; a < 2; a++) for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) { const i = ((cz + a + C) % C * C + (cy + e + C) % C) * C + (cx + f + C) % C, dx = cx + f + pt[i * 5] - X, dy = cy + e + pt[i * 5 + 1] - Y, dz = cz + a + pt[i * 5 + 2] - Z, h = pt[i * 5 + 3] * (1 - (dx * dx + dy * dy + dz * dz) / .72); if (h > b) { b = h; t = pt[i * 5 + 4]; } } const q = ((z * N + y) * N + x) * 2; d[q] = b * 255; d[q + 1] = t * 255; }
  const t = HAIR = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const FURC = 'vec3( 1.82, 1.70, 1.60 )';
const PARS_V = `
attribute vec4 _fur, _comb; varying vec4 vFur; varying vec4 vMk; varying vec3 vRoot; uniform float uFloor;`;
// 在静止的模型上梳毛，沿着背中线向两边分。手脚、脸颊沿用模型自带毛向。
const COMB = `
vec3 combed( vec3 p, vec3 hair, vec3 n ) {
  float back = ( 1. - smoothstep( -.06, .08, p.x ) ) * smoothstep( .12, .21, p.y );
  vec3 flow = vec3( -.45 * smoothstep( .68, .91, p.y ), -.76, 3.6 * ( p.z + .028 ) );
  vec3 c = hair + back * ( flow - dot( flow, n ) * n );
  return c * inversesqrt( .04 + dot( c, c ) );
}`;
// 蓝马甲原位绕身裁。根据每像素覆盖多少线距逐渐抹匀，留下包边和针眼，红围巾不入选。
const COAT = `
vec3 jacket( vec3 tc, vec3 p ) {
  float a = atan( p.z + .028, .073 - p.x );
  float edge = .286 + .031 * sin( a ) * sin( a ) - .016 * smoothstep( 1.9, 2.8, abs( a ) );
  float h = p.y - edge, u = a * .187;
  vec2 weave = vec2( u + h * .10, h - .07 * u ) * vec2( 108., 115. );
  vec2 res = 1. - smoothstep( vec2( .20 ), vec2( .65 ), fwidth( weave ) );
  vec2 thread = cos( weave * 6.283 ) * res;
  vec3 c = ( tc * vec3( 1.3, 1.42, 1.25 ) + vec3( .004, .012, .018 ) ) *
    ( 1. + .115 * thread.x + .08 * thread.y + .13 * thread.x * thread.y );
  // 斜纹每四根纱错一根，布面缩到一两像素时仍能辨出斜向。
  float rib = ( weave.x - weave.y ) * .25;
  c *= 1. + .112 * cos( rib * 6.283 ) * ( 1. - smoothstep( .32, .74, fwidth( rib ) ) );
  float d = max( .0013, fwidth( h ) * .63 );
  c *= 1. - .31 * ( 1. - smoothstep( .016 - d, .016 + d, h ) ) +
    .60 * ( 1. - smoothstep( .001, .006 + d, abs( h - .011 ) ) ) -
    .27 * ( 1. - smoothstep( .001, .005 + d, abs( h - .018 ) ) );
  // 中缝沿背中线单独算，围巾下最窄的地方也不歪。两头更暗、线身浅蓝。
  float y = h - .026, z = p.z + .028;
  float side = abs( z ) - .008;
  float line = min( abs( y ), abs( side ) + max( 0., .033 - h ) + max( 0., p.x ) );
  float along = abs( y ) < abs( side ) || h < .033 || p.x > 0. ? u : p.y;
  float dash = cos( along * 315. + .64 * sin( along * 66. ) );
  float stitch = ( 1. - smoothstep( .00038, .00165 + d, line ) ) * min( 1., .0026 / d );
  float seam = 1. - smoothstep( .124, .168, h );
  c *= 1. - seam * .39 * ( 1. - smoothstep( .001, .0034 + d, line ) ) -
    seam * .21 * ( 1. - smoothstep( 0., .005, abs(z) ) ) * smoothstep( .027, .041, h );
  c += seam * stitch * smoothstep( -.58, .44, dash ) * vec3( .094, .194, .31 );
  return c;
}`;
// 贴着吻部原坐标抬起嘴角，眼睛和鼻尖仍用模型的曲面。仅提亮朝前的半张脸。
const GRIN = `
uniform float uGlow, uChestnut;
// 在静止姿态上给脸颊、腹部留浅毛。灯照到头顶时把侧面的亮斑压回暖棕，毛尖保留层次。
vec3 sable( vec3 lit, vec3 p ) {
  float front = smoothstep( .043, .173, p.x );
  float cheek = smoothstep( .555, .664, p.y ) * ( 1. - smoothstep( .682, .775, p.y ) );
  float belly = 1. - smoothstep( .15, .30, p.y );
  float pale = front * ( cheek + belly );
  vec3 tone = mix( vec3( .96, .82, .72 ), vec3( 1.12, 1.07, .98 ), pale );
  // 桃塔的粉光会把毛尖照成粉白色。毛根和绒层一起收回暖棕，嘴边和腹部保留浅毛。
  float peach = uChestnut * mix( .52, 1., smoothstep( .49, .71, p.y ) ) * ( 1. - .68 * pale );
  tone *= mix( vec3( 1. ), vec3( .58, .54, .39 ), peach );
  // 手臂在静止姿态下平伸。给围巾下的袖口到手腕补光，随骨骼走，保留毛纹。
  float arm = smoothstep( .116, .166, abs( p.z + .028 ) ) * ( 1. - smoothstep( .064, .096, abs( p.y - .521 ) ) );
  tone *= 1. + .86 * arm * uChestnut;
  return lit * tone / ( 1. + max( 0., lit.r - .12 ) * mix( .69, .22, pale ) );
}
void grin( inout vec3 lit, vec3 p ) {
  float x = p.z + .028, y = p.y, front = smoothstep( .082, .18, p.x );
  float mask = front * smoothstep( .565, .63, y ) * ( 1. - smoothstep( .81, .92, y ) );
  float cheek = length( vec2( x * 5.7, ( y - .667 ) * 9.4 ) );
  float cream = 1. - smoothstep( .38, 1., cheek );
  vec3 glow = lit * 1.29 + vec3( .084, .052, .029 ) + cream * vec3( .31, .225, .153 );
  glow = mix( glow, lit * 1.18 + vec3( .12, .025, .015 ), smoothstep( .294, .337, p.x ) );
  float u = abs(x) / .093;
  float top = .658 + .033 * u * u;
  float low = .656 - .048 * uGlow + .079 * u * u;
  float aa = clamp( fwidth( y ) * .62, .001, .007 );
  float edge = min( min( top - y, y - low ), .093 - abs(x) );
  float smile = smoothstep( -aa, aa, edge );
  vec3 mouth = vec3( .029, .004, .004 );
  float tongue = length( vec2( x / .059, ( y - .598 ) / .027 ) );
  mouth = mix( mouth, vec3( .77, .102, .097 ), 1. - smoothstep( .89, 1.07, tongue ) );
  float teeth = min( .022 - abs(x), y - .640 - .003 * pow( abs(x) / .022, 4. ) );
  mouth = mix( mouth, vec3( 1.25, 1., .72 ), smoothstep( -aa, aa, teeth ) * ( .65 + .35 * smoothstep( .0003, .002, abs(x) ) ) );
  glow = mix( glow, mouth, smile * smoothstep( .16, .215, p.x ) );
  lit = mix( lit, glow, uGlow * mask );
}`;
const FLOOR = `{ vec4 tw = modelMatrix * vec4( transformed, 1. ); float th = tw.y - uFloor; if ( vTl > .5 && th < .05 ) { tw.y = uFloor + .05 * exp( ( th - .05 ) / .05 ); transformed = ( inverse( modelMatrix ) * tw ).xyz; } }`;
// 蹲下时用的一对小肉掌（四根手指并拢，平平地盖住眼睛），和会睁大的眼睛。都用模型里现成、没有皮肤的骨头：肉掌 = 肘边那根，眼睛 = 眼睛那根。平时肉掌缩成一点，看不见
// 耳根和手肘的蒙皮抹匀：原来一刀切，弯得多了就是一条硬折角。最后一行：耳朵和头毛的颜色交界也抹开，原来沿着三角形走，是一排尖
function soften(body) {
  const A = body.geometry.attributes, sk = body.skeleton, P = A.position, n = P.count, id = body.geometry.index.array, key = new Map(), rep = new Int32Array(n), nb = []; for (let i = 0; i < n; i++) { const k = Math.round(P.getX(i) * 4e3) + ',' + Math.round(P.getY(i) * 4e3) + ',' + Math.round(P.getZ(i) * 4e3); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); nb.push(null); }
  for (let t = 0; t < id.length; t += 3) for (let c = 0; c < 3; c++) { const a = rep[id[t + c]], b = rep[id[t + (c + 1) % 3]]; if (a !== b) { (nb[a] ??= new Set()).add(b); (nb[b] ??= new Set()).add(a); } }
  const at = b => sk.bones.findIndex(x => x.name === b), c0 = new THREE.Vector3(), v = new THREE.Vector3(), Mi = body.matrixWorld.clone().invert(), k = new Float32Array(n); for (const [b, r, f] of [['L_Ear0', .075, 1], ['R_Ear0', .075, 1], ['L_Forearm', .055, 1], ['R_Forearm', .055, 1], ['L_Hand', .035, 1], ['R_Hand', .035, 1]]) { sk.bones[at(b)].getWorldPosition(c0).applyMatrix4(Mi); for (let i = 0; i < n; i++) { const d = v.fromBufferAttribute(P, i).distanceTo(c0) * .62 / r; if (d < 1) k[i] = Math.max(k[i], f * Math.min(1, (1 - d) * 2.5)); } }
  const nB = sk.bones.length, act = []; for (let i = 0; i < n; i++) if (rep[i] === i && k[i] > 0 && nb[i]) act.push(i); const need = new Set(act); for (const i of act) for (const j of nb[i]) need.add(j); let Wt = new Map(); for (const i of need) { const w = new Float32Array(nB); for (let c = 0; c < 4; c++) w[A.skinIndex.getComponent(i, c)] += A.skinWeight.getComponent(i, c); Wt.set(i, w); }
  for (let it = 0; it < 7; it++) { const N = new Map(Wt); for (const i of act) { const w = new Float32Array(nB), o = Wt.get(i); for (const j of nb[i]) { const x = Wt.get(j); for (let b = 0; b < nB; b++) w[b] += x[b]; } const m = nb[i].size, q = k[i] * .7; for (let b = 0; b < nB; b++) w[b] = o[b] * (1 - q) + w[b] / m * q; N.set(i, w); } Wt = N; }
  for (const s of ['L', 'R']) { const u = at(s + '_Upperarm'), f = at(s + '_Forearm'), t = at(s + '_UpperarmTwist02'); for (const w of Wt.values()) { const m = Math.min(w[u], w[f]) * .9; w[t] += m * 2; w[u] -= m; w[f] -= m; } } // 手肘弯得很，两头一混就瘪：交给肘上那根过渡骨头，它永远朝着两根的正中间
  const done = new Map(); for (const i of act) { const w = Wt.get(i), T = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), s = T.reduce((x, b) => x + w[b], 0); done.set(i, [T, T.map(b => w[b] / s)]); } for (let i = 0; i < n; i++) { const d = done.get(rep[i]); if (d) { A.skinIndex.setXYZW(i, ...d[0]); A.skinWeight.setXYZW(i, ...d[1]); } }
  const C = A._comb, e0 = ['L_Ear0', 'L_Ear1', 'R_Ear0', 'R_Ear1'].map(at), ear = i => { let w = 0; for (let c = 0; c < 4; c++) if (e0.includes(A.skinIndex.getComponent(i, c))) w += A.skinWeight.getComponent(i, c); return w; }; const E = []; for (let i = 0; i < n; i++) if (rep[i] === i && nb[i] && ear(i) > .02) E.push(i); const inE = new Set(E);
  // D：每个点离「耳朵和头毛的交界线」多远（模型里的长度）；一个点有毛、皮两份的，就在线上
  const both = new Uint8Array(n), D = new Float32Array(n).fill(9), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), far = (i, j) => a3.fromBufferAttribute(P, i).distanceTo(b3.fromBufferAttribute(P, j)) * .62; for (let i = 0; i < n; i++) both[rep[i]] |= C.getW(i) > .5 ? 2 : 1; let on = []; for (const i of E) { if (both[i] === 3) { D[i] = 0; on.push(i); } else for (const j of nb[i]) if (both[j] !== 3 && both[j] !== both[i]) { const d = far(i, j) / 2; if (d < D[i]) { D[i] = d; on.push(i); } if (d < D[j]) { D[j] = d; on.push(j); } } }
  for (let it = 0; it < 40 && on.length; it++) { const N = new Set(); for (const i of on) for (const j of nb[i]) { const d = D[i] + far(i, j); if (d < D[j] - 1e-5 && d < .07) { D[j] = d; N.add(j); } } on = [...N]; }
  const G = A._fur; let H = new Float32Array(n); for (let i = 0; i < n; i++) if (rep[i] === i) H[i] = G.getW(i); for (let it = 0; it < 5; it++) { const N = H.slice(); for (const i of E) { let q = 0; for (const j of nb[i]) q += H[j]; N[i] = Math.min(H[i], (H[i] + q / nb[i].size) / 2); } H = N; } for (let i = 0; i < n; i++) if (inE.has(rep[i])) G.setW(i, H[rep[i]]); // 毛到了耳根一圈一圈变短
  // 交界两边的点各记着两种颜色（自己的，和从对面一圈圈借来的），中间就能慢慢过渡
  const T = new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true); for (let i = 0; i < n; i++) { const w = C.getW(i) > .5 ? 1 : 0; T.setXYZW(i, G.getX(i), G.getY(i), G.getZ(i), .5 + (w - .5) * Math.min(1, D[rep[i]] / .034)); } for (const side of [0, 1]) { const V = new Map(); for (let i = 0; i < n; i++) if (rep[i] === i && (C.getW(i) > .5 ? 1 : 0) === side) V.set(i, [G.getX(i), G.getY(i), G.getZ(i)]); for (let it = 0; it < 9; it++) { const N = []; for (const i of E) if (!V.has(i)) { let m = 0; const q = [0, 0, 0]; for (const j of nb[i]) { const x = V.get(j); if (x) { m++; for (let c = 0; c < 3; c++) q[c] += x[c]; } } if (m) N.push([i, q.map(x => x / m)]); } for (const [i, x] of N) V.set(i, x); } for (let i = 0; i < n; i++) { const r = rep[i]; if (inE.has(r) && (C.getW(r) > .5 ? 1 : 0) !== side && V.has(r)) T.setXYZ(i, ...V.get(r)); } } body.geometry.setAttribute('_alt', T);
}
function paws(body, shell, hi) {
  const g0 = body.geometry, sk = body.skeleton, at = n => sk.bones.findIndex(b => b.name === n), A = g0.attributes, n0 = A.position.count; body.updateWorldMatrix(true, false); const Mi = body.matrixWorld.clone().invert(), v = new THREE.Vector3(), q = new THREE.Quaternion();
  const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, bind = (name, p, up) => { const b = sk.bones[at(name)], i = at(name); b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(q).invert(); b.quaternion.copy(q); b.position.copy(b.parent.worldToLocal(v.copy(p))); b.scale.setScalar(1); b.updateMatrixWorld(true); sk.boneInverses[i].copy(b.matrixWorld).invert().multiply(body.matrixWorld); };
  // 眼睛
  const eye = [[], []], C = A._comb; for (let i = 0; i < n0; i++) if (C.getW(i) > .5 && C.getX(i) < .1) eye[A.position.getZ(i) > 0 ? 1 : 0].push(i);
  eye.forEach((L, j) => { const c = new THREE.Vector3(); for (const i of L) c.add(v.fromBufferAttribute(A.position, i)); c.multiplyScalar(1 / L.length); { const bx = new THREE.Box3(), o = new THREE.Vector3(); for (const i of L) bx.expandByPoint(v.fromBufferAttribute(A.position, i)); bx.getCenter(o); for (const i of L) { v.fromBufferAttribute(A.position, i).sub(o).normalize(); A.normal.setXYZ(i, v.x, v.y, v.z); } } /* 眼珠面少，按圆球算朝向，光点才是圆的 */ bind(j ? 'R_Eye' : 'L_Eye', body.localToWorld(c.clone())); const id = at(j ? 'R_Eye' : 'L_Eye'); const wet = new Set(L); for (let i = 0; i < n0; i++) { const w = wet.has(i) ? 1 : .8 * ss(1, .45, v.fromBufferAttribute(A.position, i).distanceTo(c) * .62 / .046); if (w < .02) continue; /* 眼皮、眉头也跟着眼睛走一点：眼睛睁大，眉头就被撑开 */
    const I = [0, 1, 2, 3].map(k => [A.skinIndex.getComponent(i, k), A.skinWeight.getComponent(i, k) * (1 - w)]).sort((a, b) => b[1] - a[1]), t = I[0][1] + I[1][1] + I[2][1] || 1; I[3] = [id, w]; for (let k = 0; k < 3; k++) I[k][1] *= (1 - w) / t; if (w === 1) I[0] = [id, 1], I[3] = [0, 0]; A.skinIndex.setXYZW(i, ...I.map(x => x[0])); A.skinWeight.setXYZW(i, ...I.map(x => x[1])); } });
  for (const k of ['skinIndex', 'skinWeight']) shell.geometry.setAttribute(k, A[k].clone());
  // 肉掌：x 横，y 手指朝上，z 手背朝外
  const U = hi ? 24 : 16, V = hi ? 10 : 5, P = [], S = [], Q = [];
  for (const f of [1, -1]) { const o = P.length / 3; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { const u = i / U * 2 - 1, v = j / V, k = Math.min(3, Math.floor((u + 1) * 2)), t = (u + 1) * 4 - k * 2 - 1, fin = ss(.42, .75, v), gr = Math.pow(Math.abs(t), 4), w = .0335 * (.70 + .30 * ss(0, .5, v)) * Math.sqrt(1 - .55 * Math.pow(1 - Math.min(1, v * 3.2), 2)), top = .030 - .010 * Math.pow(Math.abs(u - .1), 2.4) + .0095 * Math.sqrt(Math.max(0, 1 - t * t)), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), .5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * v - 1), 5)), .5); // u 横着，v 从手腕到指尖，t 在一根手指里的左右
    P.push(u * w, -.034 + (top + .034) * v, (f > 0 ? .0125 : -.005) * e * (1 - .42 * fin * gr) + .004 * (1 - u * u) - .010 * v * v); S.push(1 - .5 * fin * gr); }
    for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = o + j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; f > 0 ? Q.push(a, b, d, a, d, c) : Q.push(a, d, b, a, c, d); } }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setIndex(Q); pg.computeVertexNormals(); const N = pg.attributes.normal, np = P.length / 3, h2 = np / 2; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) if (!j || j === V || !i || i === U) { const a = j * (U + 1) + i, b = a + h2, n = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)); if (n.lengthSq() < 1e-6) n.set(i ? i === U ? 1 : 0 : -1, j ? j === V ? 1 : 0 : -1, 0); n.normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); }
  const g = new THREE.BufferGeometry(), add = np * 2; for (const k in A) { const a = A[k], T = k === 'normal' ? Int8Array : a.array.constructor, b = new THREE.BufferAttribute(new T((n0 + add) * a.itemSize), a.itemSize, a.normalized); for (let i = 0; i < n0; i++) for (let c = 0; c < a.itemSize; c++) b.setComponent(i, c, a.getComponent(i, c)); g.setAttribute(k, b); }
  const idx = [...g0.index.array], G = g.attributes, nm = new THREE.Matrix3().setFromMatrix4(Mi); [['L', 'L_Hand'], ['R', 'R_Hand']].forEach(([s, hand], h) => { const hp = sk.bones[at(hand)].getWorldPosition(new THREE.Vector3()), bn = s + '_ElbowShareBone', id = at(bn); bind(bn, hp); let src = 0; { const H = at(hand); for (let i = 0; i < n0; i++) if (A.skinIndex.getX(i) === H && A.skinWeight.getX(i) > .8) { src = i; break; } }
    for (let i = 0; i < np; i++) { const o = n0 + h * np + i; v.set(P[i * 3] * (h ? -1 : 1), P[i * 3 + 1], P[i * 3 + 2]).add(hp).applyMatrix4(Mi); G.position.setXYZ(o, v.x, v.y, v.z); v.set(N.getX(i) * (h ? -1 : 1), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize(); G.normal.setXYZ(o, v.x, v.y, v.z); G.uv.setXY(o, A.uv.getX(src), A.uv.getY(src)); const e = S[i]; G._fur.setXYZW(o, .56 * e, .45 * e * (.7 + .3 * e), .45 * e * (.7 + .3 * e), 0); G._comb.setXYZW(o, .55, .015, 1, 1); G.skinIndex.setXYZW(o, id, 0, 0, 0); G.skinWeight.setXYZW(o, 1, 0, 0, 0); }
    for (let i = 0; i < Q.length; i += 3) h ? idx.push(n0 + np + Q[i], n0 + np + Q[i + 2], n0 + np + Q[i + 1]) : idx.push(n0 + Q[i], n0 + Q[i + 1], n0 + Q[i + 2]); });
  g.setIndex(idx); g.boundingBox = g0.boundingBox; g.boundingSphere = g0.boundingSphere; g.userData = g0.userData; body.geometry = g;
}
const parts = m => { const L = []; m.traverse(o => { if (o.isSkinnedMesh) L.push(o); }); const body = L.find(o => !o.geometry.userData.fur), shell = L.find(o => o.geometry.userData.fur); if (!body || !shell || !body.geometry.attributes._fur) throw new Error('老鼠模型是旧的：先跑 tools/m_fur.mjs'); return { L, body, shell }; };
const shellGeo = (g0, n) => { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) if (k !== 'uv') g.setAttribute(k, g0.attributes[k]); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1)); return g; };
export function dressMouse(m, tier = 'high') {
  const hi = tier !== 'low', { L, body, shell } = parts(m);
  m.updateWorldMatrix(true, true); soften(body); paws(body, shell, hi); let NL = hi ? LAY.high : LAY.low; const U = { uFloor: { value: -99 }, uRim: { value: 1 }, uSway: { value: new THREE.Vector3() }, uHair: { value: hairTex() }, uLen: { value: 1 }, uHot: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: 0 }, uChestnut: { value: 0 }, uEar: { value: 0 }, uFar: { value: 0 }, uN: { value: NL } };
  const t0 = m.userData.tail0 = body.skeleton.bones.findIndex(b => b.name === 'Tail0'); for (const o of L) { o.frustumCulled = false; } const ear0 = Math.min(...body.skeleton.bones.map((b, i) => /_Ear[01]$/.test(b.name) ? i : 1e9)), paw = body.skeleton.bones.map((b, i) => /_(Foot|ToeBase)$/.test(b.name) ? i : -1).filter(i => i >= 0); // 四根耳朵骨头挨着；脚的四根骨头
  // ———— 身子 ————
  const M = body.material; M.side = THREE.FrontSide; M.shadowSide = THREE.FrontSide; /* 屁股坐进桌布里，用背面投影子会漏光 */ M.roughness = 1; M.envMapIntensity = 1.6;
  M.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V + COMB + 'attribute vec4 _alt; varying float vPaw; varying vec4 vTint; varying vec3 vFc;').replace('#include <project_vertex>', `vFur = _fur; vMk = _comb; if ( vMk.w < .5 ) vMk.xyz = combed( position, _comb.xyz, normal ); vRoot = position; { float sk = step( .5, _comb.w ); vTint = vec4( mix( _alt.rgb, _fur.rgb, sk ), _alt.w ); vFc = mix( _fur.rgb, _alt.rgb, sk ); } vPaw = dot( ${paw.map(i => `vec4( equal( skinIndex, vec4( ${i}. ) ) )`).join(' + ')}, skinWeight ) - dot( step( ${ear0}. - .5, skinIndex ) * step( skinIndex, vec4( ${ear0}. + 3.5 ) ), skinWeight ); /* 小于 0：耳朵 */ { float vTl = step( ${t0}. - .5, skinIndex.x ) * step( skinIndex.x, ${t0}. + 7.5 ); ${FLOOR} }\n#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vFur; varying vec4 vMk; varying vec3 vRoot; uniform float uRim, uEar, uFar; varying float vPaw; varying vec4 vTint; varying vec3 vFc; uniform vec3 uHot; uniform mediump sampler3D uHair; float mRim = 1.;
${COAT}
${GRIN}
#ifdef HALL_RIM
const float RIM0 = HALL_RIM;
#undef HALL_RIM
#define HALL_RIM ( RIM0 * uRim * mRim * ( 1. + .7 * uFar ) )
#endif`).replace('#include <map_fragment>', `
{ float k = step( .5, vMk.w ); vec3 tc = texture2D( map, vMapUv ).rgb * vTint.rgb * 2., fc = vFc * vFc; fc = mix( vec3( dot( fc, vec3( .3, .55, .15 ) ) ), fc, .92 ) * ${FURC};
  float kk = vTint.w > .002 && vTint.w < .998 ? smoothstep( .1, .9, vTint.w + 1.6 * vTint.w * ( 1. - vTint.w ) * ( texture( uHair, vRoot * 7. ).r - .42 ) ) : k; // 耳根：毛色慢慢过到耳朵的颜色
  if ( kk < .995 ) { // 毛底：顺着毛倒的方向抹几下，就是一缕一缕的
    vec3 c = vMk.xyz * .041; float q = 0.; vec3 r = vRoot * 12.; for ( int i = 0; i < 5; i ++ ) q += texture( uHair, r + c * ( float( i ) - 2. ) ).r; q *= .2;
    fc *= ${hi ? 'mix( .8, mix( .53, .94, smoothstep( .16, .59, q ) ), smoothstep( .02, .2, vFur.a ) )' : 'mix( .54, 1.22, smoothstep( .18, .62, q ) )'}; }
  if ( k > .5 && vMk.z < .5 && vMk.x > .1 && tc.b > tc.r * 1.25 && vRoot.y > .26 ) tc = jacket( tc, vRoot );
  if ( k > .5 && vMk.x < .1 ) tc = mix( tc * .42, vec3( .012, .008, .007 ), uEar ); // 眼睛。贴图里画死了一块灰白的高光，偷看时眼睛睁大，像蒙了一层：蹲着就不用它，换成两颗亮点（下面）
  tc = mix( tc, vec3( .56, .235, .185 ), smoothstep( .3, .8, vPaw ) * ( 1. - smoothstep( .05, .22, dot( tc, vec3( .3, .55, .15 ) ) ) ) ); // 脚底贴图是黑的：换成粉色肉垫
  diffuseColor.rgb *= mix( fc, tc, kk ) * uHot; mRim = mix( ${hi ? '.25 * smoothstep( .1, .4, vFur.a )' : '.5'}, vMk.z > .5 ? .55 : vMk.x < .1 ? .05 : .34, kk ); if ( k > .5 && vMk.y > .02 ) { vec3 fn = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); mRim *= 1. - smoothstep( .2, .55, abs( dot( fn, normalize( vViewPosition ) ) ) ) * smoothstep( .5, .95, vTint.w ); }  mRim *= .16 + .84 * smoothstep( .016, .051, abs( vRoot.y - .284 ) ); mRim *= 1. - uEar * smoothstep( .01, .12, - vPaw ); /* 耳朵折起来的地方，面朝着镜头、法线却是斜的，会白一块：这种不加轮廓光；蹲着时耳朵折得厉害，全不加 */ }`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMk.w > .5 ? mix( .92, clamp( vMk.x, .05, 1. ), smoothstep( .5, .9, vTint.w ) ) : .92;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb; if ( vMk.w > .5 && vMk.x < .1 && uEar > .01 ) { vec3 en = normalize( vNormal ); totalEmissiveRadiance += uEar * vec3( 1., .95, .86 ) * ( .85 * smoothstep( .962, .976, dot( en, vec3( -.270, .250, .930 ) ) ) + .4 * smoothstep( .986, .992, dot( en, vec3( .360, -.230, .904 ) ) ) ); }')
      .replace('#include <opaque_fragment>', `if ( vMk.w < .5 ) outgoingLight = sable( outgoingLight, vRoot );
      if ( uGlow > .001 ) {
        if ( vMk.w > .5 && vMk.x < .1 ) {
          vec3 n = normalize( vNormal );
          float spark = smoothstep( .932, .961, dot( n, vec3( -.185, .25, .95 ) ) ) +
            .52 * smoothstep( .958, .98, dot( n, vec3( .29, -.22, .931 ) ) );
          outgoingLight = mix( outgoingLight, vec3( .018, .009, .005 ) + vec3( 1.85, 1.68, 1.5 ) * spark, uGlow );
        } else if ( vMk.w < .5 || vMk.z > .5 ) grin( outgoingLight, vRoot );
      }
#include <opaque_fragment>`)
      // 耳朵薄：光从背面透过来，是红的
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
#if defined( HALL_SUN )
if ( vMk.w > .5 && vMk.y > .02 ) { vec3 ep = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ), en = normalize( geometryNormal * mat3( viewMatrix ) ); vec4 ev = hallVol( ep, -en ); float ee = length( ev.xyz ), eb = saturate( .18 - dot( en, ev.xyz ) / max( ee, 1e-3 ) ) * min( ee, 1.6 ) + .5 * saturate( .1 - dot( en, normalize( vec3( -.36, 1., -.34 ) ) ) ) * hallPool( ep ); reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1., .30, .16 ) * eb * smoothstep( .02, .3, vMk.y ) * smoothstep( .5, .95, vTint.w ) * .95; }
#endif`);
  }; M.customProgramCacheKey = () => 'mouse-body' + tier; M.needsUpdate = true;
  // ———— 毛 ————
  shell.geometry = shellGeo(shell.geometry, NL);
  const F = shell.material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: true }); shell.castShadow = false; shell.receiveShadow = true; shell.renderOrder = 1; shell.name = 'mouse-fur';
  { const sz = new THREE.Vector2(), a = new THREE.Vector3(), b = new THREE.Vector3(); shell.onBeforeRender = (r, _, c) => { if (!c.isPerspectiveCamera) return; r.getDrawingBufferSize(sz); const px = .62 * sz.y / (2 * Math.tan(c.fov * Math.PI / 360) * Math.max(.3, a.setFromMatrixPosition(m.matrixWorld).distanceTo(b.setFromMatrixPosition(c.matrixWorld)))); U.uFar.value = 1 - Math.min(1, Math.max(0, (px - 190) / 260)); shell.geometry.instanceCount = U.uN.value = Math.round(Math.min(NL, Math.max(Math.min(5, NL), px / (hi ? 15 : 24)))); }; } // px：老鼠在画面里有多高
  F.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V + COMB + `\nuniform float uN, uLen, uEar; uniform vec3 uSway; varying float vH; varying vec3 vT;`)
      .replace('#include <beginnormal_vertex>', `vH = ( float( gl_InstanceID ) + .5 ) / uN; vec3 cm = combed( position, _comb.xyz, normal ) + .07 * sin( position.yzx * 61. + position.zxy * 37. ); vec3 sw = uSway - normal * min( 0., dot( uSway, normal ) + .25 ); vec3 objectNormal = normalize( normal + cm * ( .06 + .25 * vH ) );`)
      .replace('#include <begin_vertex>', `vRoot = position; vFur = _fur; float ew = dot( step( vec4( ${ear0}. - .5 ), skinIndex ) * step( skinIndex, vec4( ${ear0}. + 3.5 ) ), skinWeight ); vMk = vec4( ew, cm ); vFur.a *= 1. - uEar * smoothstep( .08, .3, ew ); /* 耳朵往后倒时，耳根的毛会从耳朵里戳出来：收掉 */ float ln = vFur.a * .046 * uLen; vec3 off = normal * ( vH * .39 + .02 ) + cm * vH * ( .66 + .28 * vH ) + sw * vH * vH * .7; vec3 transformed = position + off * ln + normal * .0011; vT = off;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vFur; varying vec4 vMk; varying vec3 vRoot; varying float vH; uniform mediump sampler3D uHair; uniform float uRim, uFar; uniform vec3 uHot;
${GRIN}`).replace('#include <map_fragment>', `
{ if ( vFur.a < .015 ) discard; vec3 r = vRoot * ${DEN[hi ? 'high' : 'low'].toFixed(2)}; // 同样三次采样，顺毛向连起一撮，缩远后仍有细纹。
  vec3 d = vMk.yzw * .045;
  float bias = mix( .27, -.71, uFar );
  vec2 t = texture( uHair, r, bias ).rg;
  vec2 tuft = ( texture( uHair, r + d, bias ).rg + texture( uHair, r - d, bias ).rg + t ) * .333;
  float cl = tuft.r; float px = length( fwidth( vRoot ) ) * ${(DEN[hi ? 'high' : 'low'] * CELLS).toFixed(1)}, w = .15 + .34 * smoothstep( .3, 2., px );
  float a = smoothstep( vH - w, vH + w * .5, ( .35 * t.r + .65 * cl ) * 1.24 ); a *= mix( 1., .78, vH ); { float cut = .39; a = clamp( ( a - cut ) / ( 1. - cut * 1.6 ), 0., 1. ); } a *= mix( 1., smoothstep( 0., .22, vFur.a * 1.5 - .55 * ( 1. - t.r ) + .06 ), smoothstep( .01, .05, vMk.x ) ); /* 耳根：毛越短越稀，不留一刀切的边 */ if ( a < .05 ) discard;
  vec3 c = vFur.rgb * vFur.rgb; c = mix( vec3( dot( c, vec3( .3, .55, .15 ) ) ), c, .92 ) * ${FURC}; float k = mix( .45, 1., smoothstep( .25, .8, vFur.a ) ) * mix( .54, 1., uFar ); /* 脸上毛短，深浅差小一点，不然一颗一颗的 */ c *= mix( 1. - .48 * k, 1. + .34 * k, smoothstep( 0., .95, vH ) ) * ( 1. + .72 * k * ( tuft.g - .5 ) ) * ( 1. + .52 * k * ( smoothstep( .22, .62, cl ) - .5 ) ); diffuseColor = vec4( c * uHot, a ); }`)
      // 边上一圈柔光：迎着边的毛尖把周围的光兜住，暗处还有一点冷光，认得出轮廓
      .replace('#include <opaque_fragment>', `{ float fr = pow( 1. - saturate( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 2.2 ) * vH * smoothstep( .12, .5, vFur.a ); vec3 inl = ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ); outgoingLight += diffuseColor.rgb * .16 + ( inl * 1.34 + vec3( .55, .55, .59 ) * .47 * ( .35 + .65 * saturate( vNormal.y ) ) ) * fr * uRim * ( 1. + 1.1 * uFar ); outgoingLight = sable( outgoingLight, vRoot ); if ( uGlow > .001 ) grin( outgoingLight, vRoot ); }
#include <opaque_fragment>`);
  }; F.customProgramCacheKey = () => 'mouse-fur' + tier;
  // 玩到一半降到低档：取来低档的老鼠，只要它的形状，接在同一副骨头、同一套着色器上（不用现编）。活分几格做，最后一格只换两份几何
  const thin = async (l, wait) => {
    const P = parts(l), a = body.skeleton.bones, b = P.body.skeleton.bones; if (a.length !== b.length || a.some((x, i) => x.name !== b[i].name)) return false; l.updateWorldMatrix(true, true); soften(P.body); await wait(); paws(P.body, P.shell, false); await wait();
    const o = [body.geometry, shell.geometry]; NL = LAY.thin; body.geometry = P.body.geometry; shell.geometry = shellGeo(P.shell.geometry, NL); for (const g of o) g.dispose(); for (const t of ['map', 'normalMap', 'roughnessMap']) P.body.material[t]?.dispose(); return true;
  };
  return { body, shell, U, thin };
}
