// 两只猫的毛（一层层的毛、抹在皮上的毛、毛的受光），和拍人用的前腿：一只真看得出来的猫爪（四个脚趾、趾缝、粉肉垫、小爪尖）加一条有毛、有条纹的腿。
// 平时用模型自己的前腿；抬起来拍的时候换成这一条。模型自己的爪子只有两瓣，放大了不像猫爪，所以另做。
// 坐标都是「猫自己的坐标」（1 = 猫高）。爪子自己的坐标：脚趾朝 +X，朝上 +Y，y=0 是肉垫底，宽约 1。
import * as THREE from 'three'; import { onLevel } from './perf.js'; import { AREA, CELL } from './world.js';
const V3 = THREE.Vector3, V = (x, y, z) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const rimU = { orange: { value: new THREE.Color('#ffe2bd').multiplyScalar(0.10) }, black: { value: new THREE.Color('#d9d6d6').multiplyScalar(0.20) } }; // 边上那圈毛尖自己兜的一点光：不用偏蓝的，像描边

// ---------- 真的毛（两只猫的身子、尾巴、拍人的前腿共用） ----------
// high：同一片皮一层套一层往外画，每一层只留毛还够得着的地方，毛根暗、毛尖亮，整根顺着梳的方向倒下去；离镜头远的层数少。low：不套层，顺着梳的方向在皮上抹出一缕一缕。
// 毛长在哪、多粗、往哪撮成一缕，都按「静止时的身体坐标」查两张立体小图，跟着皮走，不滑、不闪。图是现算的，不下载。
// 这一点是不是塞在桌上的东西里：0 在外面，1 在里面。里面的毛要收短，不然会从蒸笼盖、碗边戳出来。用的是玩法那份高度图（main.js 解好的），只读
let MAP = null; export const heights = b => { MAP = b?.top && b.bot ? b : null; };
export function buried(x, y, z) { if (!MAP || y < 0.02 || y > 6) return 0; const i = Math.floor((x - AREA.x0) / CELL), j = Math.floor((z - AREA.z0) / CELL); if (i < 0 || j < 0 || i >= AREA.nx || j >= AREA.nz) return 0; const k = j * AREA.nx + i, t = MAP.top[k]; return t < 0.05 || y >= t || y < MAP.bot[k] ? 0 : clamp((t - y) / 0.05); }
export const LMAX = 0.05; const CELLS = 14, CC = 6; let T3 = null; // 毛长 1 = LMAX（猫高为 1）；立体图一边有几根毛、几撮
export function furTex() {
  if (T3) return T3; let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }, make = (N, C, ch, f) => { const d = new Uint8Array(N * N * N * ch), pt = Float32Array.from({ length: C * C * C * 5 }, rnd), k = C / N; for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f(d, ((z * N + y) * N + x) * ch, (x + .5) * k, (y + .5) * k, (z + .5) * k, pt, C); const t = new THREE.Data3DTexture(d, N, N, N); t.format = ch === 2 ? THREE.RGFormat : THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const scan = (X, Y, Z, pt, C, g) => { const cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z); for (let a = -1; a < 2; a++) for (let e = -1; e < 2; e++) for (let f = -1; f < 2; f++) { const i = (((cz + a + C) % C * C + (cy + e + C) % C) * C + (cx + f + C) % C) * 5; g(cx + f + pt[i] - X, cy + e + pt[i + 1] - Y, cz + a + pt[i + 2] - Z, pt[i + 3], pt[i + 4]); } };
  const hair = make(56, CELLS, 2, (d, q, X, Y, Z, pt, C) => { let b = 0, t = .5; scan(X, Y, Z, pt, C, (x, y, z, h, r) => { const v = (.62 + .38 * h) * (1 - (x * x + y * y + z * z) / .72); if (v > b) { b = v; t = r; } }); d[q] = b * 255; d[q + 1] = t * 255; }); // R 这一点上毛有多高，G 这一根的深浅
  const clump = make(36, CC, 4, (d, q, X, Y, Z, pt, C) => { let b = 9, o = [0, 0, 0, 0]; scan(X, Y, Z, pt, C, (x, y, z, h) => { const v = x * x + y * y + z * z; if (v < b) { b = v; o = [x, y, z, h]; } }); for (let i = 0; i < 3; i++) d[q + i] = clamp(o[i] * .5 + .5) * 255; d[q + 3] = o[3] * 255; }); // 离得最近的那一撮的中心在哪个方向
  return T3 = { hair, clump };
}
// D.hd 毛有多细，D.curl 撮得多紧，D.tint 毛尖的颜色
export const furU = (D, low) => { const t = furTex(); return { uHair: { value: t.hair }, uClump: { value: t.clump }, uHD: { value: D.hd }, uN: { value: 16 }, uLow: { value: low ? 1 : 0 }, uLen: { value: D.len || 1 }, uTipC: { value: new THREE.Color(D.tip) }, uShade: { value: new THREE.Vector4(...D.shade) }, uCap: { value: new THREE.Vector3(...D.cap) }, uRimC: rimU[D.id] }; };
export const FUR_V = `
varying vec3 vRoot, vT, vC; varying float vH, vLn; uniform float uN, uLen;
float furH(){ return (float(gl_InstanceID)+.5)/uN; }
vec3 furOff(vec3 n, vec3 c, float h){ return n*(h*.44+.02)+c*h*(.34+.56*h); } /* 先立起来一点，再顺着倒 */
vec3 furTan(vec3 n, vec3 c, float h){ return n*.44+c*(.34+1.12*h); }`;
export const FUR_F = `
varying vec3 vRoot, vT, vC; varying float vH, vLn; uniform mediump sampler3D uHair, uClump; uniform float uHD, uLow, uN; uniform vec3 uTipC, uRimC, uCap; uniform vec4 uShade; float gH=0., gW=1., gJ=0., gAo=1., gGl=0.; /* 是不是毛、这一根歪多少、缝里多暗、湿不湿 */
// 一层毛：返回这一点有多实，v = (这一根的深浅, 离这一撮的中心多远, 这一撮的深浅)
float furA(vec3 r, vec3 st, float h, float kk, out vec3 v){ vec4 k=texture(uClump,r*uHD*.40); vec3 d=(k.xyz-.5)*2.; float a=.42*h*h*kk; vec3 q=r*uHD-d*(${(1 / CC).toFixed(5)}/.40)*(a/(1.-a)); vec3 e=st*uHD; vec4 t=texture(uHair,q+e), t2=texture(uHair,q-e); if(t2.r>t.r) t=t2; /* 两层之间隔多远，横截面就拉多长，不然斜着看是一串点 */ float px=length(fwidth(r))*uHD*${CELLS.toFixed(1)}*.7, w=.07+.45*smoothstep(.35,1.7,px), l=length(d); v=vec3(t.g,l,k.w);
  float hh=t.r*(1.16-.42*kk*smoothstep(.25,.85,l)+.22*kk*(k.w-.5)); return smoothstep(h-w,h+w*.5,hh); }
// 皮上的毛（没有套层的地方：low 档、远处、后腿）：从毛尖那一层往下一层层找，先碰到哪根就是哪根。和一层层的毛是同一批毛，只是立不起来
vec4 furS(vec3 r, vec3 c, float ln, float kk, float px){ vec4 k=textureLod(uClump,r*uHD*.40,0.); vec3 d=(k.xyz-.5)*2., acc=vec3(0.); float lod=max(0.,log2(px*4./.7)-.5), w=.10+.45*smoothstep(.35,1.7,px), l=length(d), A=0., cut=1.16-.42*kk*smoothstep(.25,.85,l)+.22*kk*(k.w-.5);
  for(int i=0;i<9;i++){ float h=(8.5-float(i))/9., a=.42*h*h*kk; vec3 q=(r-c*ln*h*(.34+.56*h))*uHD-d*(${(1 / CC / 0.40).toFixed(5)}*a/(1.-a)); vec4 t=textureLod(uHair,q,lod); float m=smoothstep(h-w,h+w*.5,t.r*cut)*(1.-A); acc+=m*vec3(h,t.g,0.); A+=m; if(A>.96) break; } return vec4(acc.xy+(1.-A)*vec2(0.,.5),l,k.w); }
`;
// 毛的受光：边上包一点光，横着照亮、顺着照暗，一点点丝光，逆光时毛尖透亮
export const FUR_L = `
vec3 gT; 
void RE_Direct_Fur(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 E, const in vec3 Nc, const in PhysicalMaterial M, inout ReflectedLight R){
  float nl=dot(N,L.direction), wr=.32*gW, d=saturate((nl+wr)/((1.+wr)*(1.+wr))), th=dot(gT,L.direction), sn=sqrt(max(0.,1.-th*th)); d*=mix(1.,.45+.65*sn,.7*gW);
  vec3 H=normalize(L.direction+E); float hh=dot(gT,H), s=pow(max(0.,1.-hh*hh),22.)*saturate(nl*1.6+.25)*gW*(.3+.7*gH), b=pow(saturate(.15-dot(L.direction,E)),1.6)*saturate(nl*.8+.5)*(.25+.75*gH*gH)*gW;
  vec3 c=L.color*RECIPROCAL_PI; R.directDiffuse+=c*M.diffuseColor*(d+b*1.5); R.directSpecular+=c*s*uShade.w*(.05+.55*M.diffuseColor)+c*gGl*pow(saturate(dot(N,H)),36.)*saturate(nl*4.); }
#undef RE_Direct
#define RE_Direct RE_Direct_Fur
#undef RE_IndirectSpecular
`;
// 收尾：灯的颜色压淡一点（烛光太黄，橘毛会变红），太亮的地方压住，边上的毛尖兜一圈光
export const FUR_END = `{ vec3 kd=max(diffuseColor.rgb,vec3(.012)), lt=outgoingLight/kd; lt=mix(lt,vec3(dot(lt,vec3(.36,.46,.18))),mix(.62,.40-.16*smoothstep(.35,.8,min(kd.r,kd.b)*1.3),gW)); float L=dot(lt,vec3(.3,.6,.1)); if(L>uCap.x) lt*=(uCap.x+uCap.y*(1.-exp(-(L-uCap.x)/uCap.y)))/L; L=min(L,uCap.x+uCap.y);
  vec3 eN=normalize(vNormal), eV=normalize(vViewPosition); float f=pow(1.-saturate(abs(dot(eN,eV))),2.4), up=.5+.5*dot(eN,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)), tp=(.25+.75*max(gH,.45*uLow))*gW; outgoingLight=kd*lt*(1.+uCap.z*f*tp)+uRimC*f*tp*gAo*(.12+.88*up*up)+uRimC*min(L,1.2)*.5*f*tp; }`;
const LEND = `#include <lights_fragment_end>
#if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
reflectedLight.indirectDiffuse+=iblIrradiance*RECIPROCAL_PI*material.diffuseColor;
#endif
reflectedLight.indirectDiffuse*=gAo*(1.+.70*gW); /* 毛里来回弹的光，背光面不会发死 */`;
// 给一个标准材质装上毛的受光。shell：是不是一层层的毛
export function furLight(f) { return f.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + FUR_L).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngT=normalize(vT); normal=normalize(normal+gT*(.10+.30*gH)*gW+gJ*cross(gT,normal)*gW);').replace('#include <lights_fragment_end>', LEND); }
// 投在画面里有多大（像素／猫高），决定套几层
export const pxOf = (() => { const s = new THREE.Vector2(), a = V(), b = V(); return (r, cam, o, S) => { r.getDrawingBufferSize(s); return cam.isPerspectiveCamera ? S * s.y / (2 * Math.tan(cam.fov * Math.PI / 360) * Math.max(0.4, a.setFromMatrixPosition(o.matrixWorld).distanceTo(b.setFromMatrixPosition(cam.matrixWorld)))) : 200; }; })();
export function shellOf(geo, mat, range) { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); if (range) g.setDrawRange(...range); g.instanceCount = 1; g.boundingSphere = new THREE.Sphere(V(), 9); mat.transparent = true; mat.depthWrite = true; mat.side = THREE.FrontSide; return g; }
// 每一层的颜色：毛根暗、毛尖亮，一根和一根、一撮和一撮不一样深。fc 花纹的颜色，fk 是不是毛，kk 毛够不够长
const TONE = 'mix(1.,mix(uShade.x,uShade.y,g),mix(.40,1.,kk))*(1.+uShade.z*(v.y-.5))*(1.-.34*kk*smoothstep(.3,.85,v.z)*(1.-.4*g))*(1.+.30*kk*(v.w-.5))*mix(vec3(1.),uTipC,g*g*kk)'; // v.y 这一根的深浅，v.z 离这一撮的中心多远，v.w 这一撮的深浅
export const TONE_S = `gH=vH; vec3 v; float a=furA(vRoot,vC*(vLn*${(LMAX * 0.42).toFixed(4)}/uN),vH,kk,v)*fk; if(a<.06) discard; float g=smoothstep(0.,.9,vH); gJ=(v.x-.5)*.9;
fc*=${TONE.replace(/v\.(\w)/g, (_, k) => 'v.' + { y: 'x', z: 'y', w: 'z' }[k])}; diffuseColor.a=a;`;
export const TONE_B = `float un=mix(1.,uShade.x*1.15,mix(.35,1.,kk)*fk), px=length(fwidth(vRoot))*uHD*${(CELLS * 0.7).toFixed(2)}; vec3 ut=vec3(un); if(lw>.01){ vec4 v=furS(vRoot,vC,vLn*${LMAX.toFixed(3)},kk,px); float g=smoothstep(0.,.9,v.x); gJ=(v.y-.5)*.9*lw; gH=v.x*lw; ut=mix(ut,mix(vec3(1.),${TONE},fk),lw); } fc*=ut;`;
let thin = 1; onLevel(({ fx }) => { thin = [0.5, 0.65, 0.82, 1][(fx.ao ? 1 : 0) + (fx.dof ? 1 : 0) + (fx.bloom ? 1 : 0)]; }); // 机器吃力、自动关后期的时候，毛的层数跟着减
export const layersOf = px => Math.round(clamp(px * 0.018, 5, 36) * thin);

// ---------- 爪子的形状 ----------
const TOE = [[0.27, -0.365, 0.30], [0.415, -0.128, 0.09], [0.415, 0.128, -0.09], [0.27, 0.365, -0.30]]; // x, z, 往外撇多少
const PAD = [[-0.03, 0, 0.17, 0.165], [-0.14, 0.15, 0.13, 0.12], [-0.14, -0.15, 0.13, 0.12]]; // 大肉垫三瓣
const el = (x, y, z, a, b, c) => { x /= a; y /= b; z /= c; const k0 = Math.sqrt(x * x + y * y + z * z); x /= a; y /= b; z /= c; const k1 = Math.sqrt(x * x + y * y + z * z); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function pawSdf(x, y, z) {
  let t = 9; for (const [tx, tz, w] of TOE) { const c = Math.cos(w), s = Math.sin(w), dx = x - tx, dz = z - tz, u = dx * c - dz * s, v = dx * s + dz * c; let d = el(u, y - 0.215, v, 0.235, 0.215, 0.152); d = smin(d, el(u + 0.19, y - 0.33, v, 0.20, 0.165, 0.138), 0.10); d = smin(d, el(u - 0.055, y - 0.045, v, 0.115, 0.068, 0.088), 0.03); t = smin(t, d, 0.028); }
  let d = el(x + 0.15, y - 0.36, z, 0.40, 0.30, 0.41); d = smin(d, el(x + 0.36, y - 0.46, z, 0.27, 0.27, 0.32), 0.16); d = smin(d, t, 0.085);
  for (const [px, pz, a, b] of PAD) d = smin(d, el(x - px, y - 0.055, z - pz, a, 0.085, b), 0.035);
  return d;
}
// 把形状切成小格子，取出表面（surface nets），再贴到准确的表面上
const WIDE = 0.9, wide = x => 1 + WIDE * sst(-0.05, 0.40, x); // 脚趾那一段横着撑开多少再切格子（切完缩回去），趾缝很窄，不撑开就只剩碎面
function nets(f, lo, hi, [hx, hy, hz]) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / [hx, hy, hz][i]) + 1), [nx, ny, nz] = n, id = (i, j, k) => (k * ny + j) * nx + i, F = new Float32Array(nx * ny * nz), at = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = lo[0] + i * hx; F[id(i, j, k)] = f(x, lo[1] + j * hy, (lo[2] + k * hz) / wide(x)); }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { let c = 0, X = 0, Y = 0, Z = 0; const e = (a, b) => { const p = F[id(i + a[0], j + a[1], k + a[2])], q = F[id(i + b[0], j + b[1], k + b[2])]; if (p < 0 === q < 0) return; const t = p / (p - q); c++; X += a[0] + (b[0] - a[0]) * t; Y += a[1] + (b[1] - a[1]) * t; Z += a[2] + (b[2] - a[2]) * t; }; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { e([0, a, b], [1, a, b]); e([a, 0, b], [a, 1, b]); e([a, b, 0], [a, b, 1]); } if (c) { at[id(i, j, k)] = P.length; const x = lo[0] + (i + X / c) * hx; P.push([x, lo[1] + (j + Y / c) * hy, (lo[2] + (k + Z / c) * hz) / wide(x)]); } }
  const quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) T.push(a, c, b, a, d, c); else T.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = F[id(i, j, k)] < 0; if (s !== F[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s); if (s !== F[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s); if (s !== F[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s); }
  const g = (p, o) => { const e = 0.004, x = f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), y = f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), z = f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e), l = Math.hypot(x, y, z) || 1; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o; }, N = [], gn = [0, 0, 0];
  for (const p of P) { for (let r = 0; r < 2; r++) { g(p, gn); const d = clamp(f(...p), -hz * 0.5, hz * 0.5); for (let i = 0; i < 3; i++) p[i] -= gn[i] * d; } N.push(g(p, [0, 0, 0])); }
  return { P, N, T };
}
// 一张立体小图（整只爪子的盒子）：每一格记着「皮朝哪」和「缝里有多暗」。着色时按像素查它，趾缝就是圆滑的，跟三角面多少没关系
const LO = [-0.84, -0.25, -0.76], HI = [0.86, 0.96, 0.76], bakes = {};
function pawTex(low) {
  const h = low ? 0.036 : 0.026, [nx, ny, nz] = LO.map((l, i) => Math.ceil((HI[i] - l) / h)), [sx, sy, sz] = [nx, ny, nz].map((n, i) => (HI[i] - LO[i]) / n), F = new Float32Array(nx * ny * nz), O = new Uint8Array(nx * ny * nz * 4), id = (i, j, k) => (k * ny + j) * nx + i, cl = (v, n) => v < 0 ? 0 : v > n ? n : v;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[id(i, j, k)] = pawSdf(LO[0] + (i + 0.5) * sx, LO[1] + (j + 0.5) * sy, LO[2] + (k + 0.5) * sz);
  const at = (x, y, z) => { const a = cl((x - LO[0]) / sx - 0.5, nx - 1.001), b = cl((y - LO[1]) / sy - 0.5, ny - 1.001), c = cl((z - LO[2]) / sz - 0.5, nz - 1.001), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, q = id(i, j, k), Y = nx, Z = nx * ny; return ((F[q] * (1 - u) + F[q + 1] * u) * (1 - v) + (F[q + Y] * (1 - u) + F[q + Y + 1] * u) * v) * (1 - w) + ((F[q + Z] * (1 - u) + F[q + Z + 1] * u) * (1 - v) + (F[q + Z + Y] * (1 - u) + F[q + Z + Y + 1] * u) * v) * w; };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = id(i, j, k); let x = (F[id(Math.min(i + 1, nx - 1), j, k)] - F[id(Math.max(i - 1, 0), j, k)]) / sx, y = (F[id(i, Math.min(j + 1, ny - 1), k)] - F[id(i, Math.max(j - 1, 0), k)]) / sy, z = (F[id(i, j, Math.min(k + 1, nz - 1))] - F[id(i, j, Math.max(k - 1, 0))]) / sz; const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; let a = 1;
    if (Math.abs(F[q]) < 0.12) { const X = LO[0] + (i + 0.5) * sx - x * F[q], Y = LO[1] + (j + 0.5) * sy - y * F[q], Z = LO[2] + (k + 0.5) * sz - z * F[q]; a = 0; for (const [d, w] of [[0.045, 0.40], [0.10, 0.35], [0.20, 0.25]]) a += w * clamp(at(X + x * d, Y + y * d, Z + z * d) / d); }
    O[q * 4] = (x * 0.5 + 0.5) * 255; O[q * 4 + 1] = (y * 0.5 + 0.5) * 255; O[q * 4 + 2] = (z * 0.5 + 0.5) * 255; O[q * 4 + 3] = a * 255; }
  const t = new THREE.Data3DTexture(O, nx, ny, nz); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const paw = low => bakes[low ? 1 : 0] ||= { g: pawGeo(low), t: pawTex(low) }; // 两只猫的爪子形状一样，只算一次
function pawGeo(low) {
  const { P, N, T } = nets(pawSdf, [LO[0], LO[1], LO[2] * (1 + WIDE)], [HI[0], HI[1], HI[2] * (1 + WIDE)], low ? [0.090, 0.090, 0.090] : [0.076, 0.070, 0.070]), pos = [], nor = [], ao = [], ix = T.slice();
  P.forEach((p, i) => { const n = N[i]; let a = 0; for (const d of [0.05, 0.12]) a += clamp(pawSdf(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d) / d); pos.push(...p); nor.push(...n); ao.push(0.30 + 0.35 * a); });
  const cb = []; P.forEach((p, i) => { const n = N[i], d = V(1, -0.25 * sst(0.2, 0.5, p[0]), 0).addScaledVector(V(...n), -(n[0] - 0.25 * sst(0.2, 0.5, p[0]) * n[1])), l = d.length() || 1, k = Math.min(1, l * 2); cb.push(d.x / l * k, d.y / l * k, d.z / l * k, (1 - sst(-0.25, -0.75, n[1])) * sst(-0.02, 0.06, p[1]) * lerp(1.25, 0.75, sst(-0.3, 0.45, p[0]))); }); // 毛从手腕往趾尖倒；肉垫上没有毛，趾尖短、手腕长
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aFur', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 0 ? 2 : 0), 3)); g.setAttribute('aCb', new THREE.Float32BufferAttribute(cb, 4)); g.setAttribute('aAo', new THREE.Float32BufferAttribute(ao, 1)); g.setIndex(ix); return g;
}
function clawGeo(low) { const pos = [], ix = [], n = low ? 4 : 6; for (const [tx, tz, w] of TOE) { const c = Math.cos(w), s = Math.sin(w), b = pos.length / 3, pts = [[0.12, 0.175, 0.030], [0.215, 0.160, 0.021], [0.262, 0.112, 0.0]]; pts.forEach(([u, y, r], j) => { for (let i = 0; i < (j === 2 ? 1 : n); i++) { const a = i / n * Math.PI * 2, v = Math.cos(a) * r, yy = y + Math.sin(a) * r * 1.3; pos.push(tx + u * c + v * s, yy, tz - u * s + v * c); } }); for (let i = 0; i < n; i++) { const k = (i + 1) % n; ix.push(b + i, b + n + i, b + k, b + k, b + n + i, b + n + k, b + n + i, b + 2 * n, b + n + k); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }

// ---------- 材质 ----------
// aFur：腿上 = (沿腿走到哪 0..1, cos, sin)；爪子上 = (2, 0, 0)，颜色照爪子自己的位置算。aCb：毛往哪倒、多长
function armMat(D, U, F, T, shell) {
  const c = k => ({ value: new THREE.Color(D.fur[k]) }), m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.9 }); m.shadowSide = THREE.DoubleSide; m.defines = { ...m.defines, NO_GAZE: 1, NO_PAW_PRINT: 1 }; if (shell) m.defines.SHELL = 1;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, F, U, { cB: c(0), cD: c(1), cL: c(2), cS: c(3), cP: c(4), uPawT: { value: T }, uPawLo: { value: V(...LO) }, uPawSz: { value: V(HI[0] - LO[0], HI[1] - LO[1], HI[2] - LO[2]) }, uStr: { value: D.stripe }, uArm: { value: new THREE.Vector4(D.armL, D.armR[1], D.paw, D.hair[2] / LMAX) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFur; attribute vec4 aCb; attribute float aAo, aBur; varying float vBur; varying vec3 vF, vQ; varying float vA; uniform float uSplay; uniform vec4 uArm;' + FUR_V)
      .replace('#include <beginnormal_vertex>', `bool paw=aFur.x>1.5; vec3 cm=aCb.xyz; vLn=aCb.w*(paw?uArm.w:1.); vH=0.; vec3 off=vec3(0.); vRoot=paw?position*uArm.z*1.55+3.:vec3(aFur.x*uArm.x,aFur.yz*uArm.y); vC=paw?cm:vec3(1.,0.,0.); vBur=aBur;
#ifdef SHELL
vLn*=1.-aBur; vH=furH(); cm+=.17*sin(vRoot.yzx*97.+vRoot.zxy*61.); off=furOff(normal,cm,vH)*vLn*${LMAX.toFixed(3)}*uLen/(paw?uArm.z:1.);
#endif
vec3 objectNormal=normal; vT=normalMatrix*furTan(normal,cm,vH);`)
      .replace('#include <begin_vertex>', 'vec3 transformed=position+off; vF=aFur; vQ=position; vA=aAo; if(paw) transformed.z*=1.+uSplay*smoothstep(-.05,.45,position.x);');
    s.fragmentShader = furLight(s.fragmentShader).replace('#include <common>', `#include <common>
varying vec3 vF, vQ; varying float vA, vBur; uniform vec3 cB,cD,cL,cS,cP; uniform float uStr; uniform highp sampler3D uPawT; uniform vec3 uPawLo,uPawSz; uniform mat3 normalMatrix;
float elp(vec3 p, vec3 r){ return length(p/r)-1.; }
float gPad; vec4 gPw;` + FUR_F)
      .replace('#include <color_fragment>', `{ bool paw=vF.x>1.5; gPw=paw?texture(uPawT,(vQ-uPawLo)/uPawSz):vec4(0.); vec3 fc=cS; float fk=smoothstep(.04,.12,vLn), kk=smoothstep(.06,.40,vLn); gPad=0.; gAo=paw?smoothstep(.02,.95,gPw.a):1.; gAo=mix(.22,1.,gAo);
        // 毛色从肩一路接到趾根，毛梢顺着爪尖方向盖住分界。两层用同一根部位置。
        float tabby=step(4.,uStr);
        if(paw){
          vec3 q=vQ;
          float tuft=texture(uClump,q*vec3(1.6,4.7,5.4)).a-.5;
          float tip=texture(uHair,q*vec3(2.,6.,8.)).g-.5;
          float edge=.235-.134*smoothstep(.18,.41,abs(q.z))+.045*q.z;
          float hair=q.x+tuft*.108+tip*.048-.048*vH;
          float sock=smoothstep(-.084,.091,hair-edge+.18*(.35-q.y));
          float belly=1.-smoothstep(.13,.37,q.y);
          float band=q.x+.19+.09*cos(q.z*6.+.35)-.19*(q.y-.45)+.032*tuft;
          float stripe=(1.-smoothstep(.024,.086,abs(band)))*smoothstep(.14,.57,q.y);
          vec3 coat=mix(cB,cL,.60*belly);
          coat=mix(coat,cD,stripe*.91*tabby);
          fc=mix(coat,cS,max(sock,belly*.78));
          // 只在向下的掌面上露粉色。趾缝由法线和柔和的遮蔽分开，不画棕线。
          gAo=.57+.43*smoothstep(.06,.96,gPw.a);
#ifndef SHELL
          float d=9.;  ${PAD.map(([x, z, a, b]) => `d=min(d,elp(q-vec3(${x.toFixed(3)},.03,${z.toFixed(3)}),vec3(${(a * 0.98).toFixed(3)},.10,${(b * 0.98).toFixed(3)})));`).join('')}
          ${TOE.map(([x, z, w]) => { const u = 0.06, X = x + u * Math.cos(w), Z = z - u * Math.sin(w); return `d=min(d,elp(q-vec3(${X.toFixed(3)},.02,${Z.toFixed(3)}),vec3(.118,.085,.088)));`; }).join('')}
          gPad=(1.-smoothstep(-.04,.10,d))*(1.-smoothstep(.085,.128,q.y))*(1.-smoothstep(.42,.64,gPw.y));
          fc=mix(fc,cP*(1.-.22*smoothstep(-.35,.05,d)),gPad); fk*=1.-gPad; gGl=.5*gPad;
#endif
          fc*=mix(.83,1.,gPw.a);
        } else {
          float th=atan(vF.z,vF.y);
          float tuft=texture(uClump,vec3(th*.9,vF.x*2.6,.3)).a-.5;
          float belly=1.-smoothstep(-.75,.15,vF.y+tuft*.27);
          float w=vF.x*uStr+tuft*.085+.22*sin(th+.24)+.065*sin(3.*th+vF.x*12.);
          float st=smoothstep(.10,.78,sin(w*6.2832))*smoothstep(-.78,-.16,vF.y+tuft*.18);
          fc=mix(mix(cB,cL,belly*.64),cD,st*tabby*.94);
        }
        gW=fk;
#ifdef SHELL
        if(vLn<.03) discard; ${TONE_S}
#else
        float lw=max(uLow,vBur); ${TONE_B} /* 毛收短了的地方，皮上抹出毛来，不秃 */
#endif
        diffuseColor.rgb=fc; }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vF.x>1.5?normalMatrix*(gPw.xyz*2.-1.):vNormal); nonPerturbedNormal=normal;')
      .replace('#include <opaque_fragment>', FUR_END + '\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'cats-arm' + (shell ? '-s' : ''); return m;
}

// ---------- 一整条前腿 ----------
const TM = new THREE.Matrix4();
export class HeroArm {
  constructor(D, F, tier) {
    const low = tier === 'low'; this.D = D; this.U = { uSplay: { value: 0 } }; this.o = new THREE.Group(); this.o.visible = false; const pw = paw(low), mat = this.mat = armMat(D, this.U, F, pw.t, false);
    this.nr = low ? 13 : 30; this.ns = low ? 14 : 18; const nr = this.nr, ns = this.ns, nv = nr * (ns + 1), g = this.geo = new THREE.BufferGeometry(), fur = new Float32Array(nv * 3), ao = new Float32Array(nv).fill(1), ix = []; this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3); this.cb = new Float32Array(nv * 4);
    for (let i = 0; i < nr; i++) for (let j = 0; j <= ns; j++) { const k = i * (ns + 1) + j, a = j / ns * Math.PI * 2 + Math.PI, u = i / (nr - 1); fur.set([u, Math.cos(a), Math.sin(a)], k * 3); this.cb[k * 4 + 3] = lerp(lerp(D.hair[0], D.hair[1], sst(0, 0.55, u)), D.hair[2] * 1.25, sst(0.55, 0.92, u)) / LMAX; if (i < nr - 1 && j < ns) ix.push(k, k + 1, k + ns + 1, k + 1, k + ns + 2, k + ns + 1); }
    const dyn = (n, a, w) => g.setAttribute(n, new THREE.BufferAttribute(a, w).setUsage(THREE.DynamicDrawUsage)); dyn('position', this.pos, 3); dyn('normal', this.nor, 3); dyn('aCb', this.cb, 4); g.setAttribute('aFur', new THREE.BufferAttribute(fur, 3)); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1)); g.setIndex(ix);
    const mk = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; }; this.leg = mk(g, mat); this.paw = mk(low ? pw.g : new THREE.BufferGeometry().copy(pw.g), mat); this.claw = mk(clawGeo(low), new THREE.MeshStandardMaterial({ color: '#f7ead2', roughness: 0.35 })); this.claw.castShadow = false; this.paw.add(this.claw); this.paw.matrixAutoUpdate = false; this.o.add(this.leg, this.paw); this.furs = [];
    if (!low) { for (const [o, k] of [[this.leg, 0.8], [this.paw, 0.6]]) { const sm = armMat(D, this.U, F, pw.t, true), sg = shellOf(o.geometry, sm), f = new THREE.Mesh(sg, sm); f.userData.bur = new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count), 1).setUsage(THREE.DynamicDrawUsage); for (const q of [sg, o.geometry]) q.setAttribute('aBur', f.userData.bur); f.frustumCulled = false; f.receiveShadow = true; f.renderOrder = -1; f.name = 'cat_fur'; f.onBeforeRender = (r, _s, cm, g) => { g.instanceCount = F.uN.value = Math.max(4, Math.round(layersOf(pxOf(r, cm, this.o.parent, D.S)) * k)); }; o.add(f); this.furs.push(f); } }
    this.C = Array.from({ length: nr }, () => ({ p: V(), t: V(), n: V(), b: V(), r: 0 }));
  }
  slim() { for (const f of this.furs) f.visible = false; this.furs = []; }
  // 塞进桌上东西里的那一段，毛收短。G：猫的世界矩阵
  tuck(G) {
    if (!this.o.visible || !MAP) return; const sp = this.U.uSplay.value, M = TM;
    this.furs.forEach((f, n) => { const P = f.geometry.attributes.position.array, H = f.userData.bur, A = H.array, e = (n ? M.multiplyMatrices(G, this.paw.matrix) : M.copy(G)).elements; let ch = false; for (let i = 0, q = 0; i < A.length; i++, q += 3) { const x = P[q], y = P[q + 1], z = n ? P[q + 2] * (1 + sp * sst(-0.05, 0.45, x)) : P[q + 2], v = buried(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); if (v !== A[i]) { A[i] = v; ch = true; } } if (ch) H.needsUpdate = true; });
  }
  // A 肩膀，O 爪子底的中心，q 爪子朝向，b 爪子多大（猫高为 1），pole 肘朝哪拱，w 露不露爪尖，sq 压扁，sp 脚趾张开
  set(A, O, q, b, pole, { claw = 0, sq = 0, sp = 0, fat = 1 } = {}) {
    const D = this.D, W = V(-0.30, 0.44 * (1 - sq), 0).multiplyScalar(b).applyQuaternion(q).add(O), d = V().subVectors(W, A), L = d.length(), nat = D.armL, len = Math.max(nat, L * 1.05), l1 = len * 0.46, l2 = len * 0.54, dn = d.clone().normalize(), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), pp = pole.clone().addScaledVector(dn, -pole.dot(dn)).normalize(), E = A.clone().addScaledVector(dn, c * l1).addScaledVector(pp, Math.sqrt(1 - c * c) * l1), wt = 1.7;
    const fw = V(1, 0, 0).applyQuaternion(q), dh = V(d.x, 0, d.z).normalize().addScaledVector(V(fw.x, 0, fw.z), 0.35).normalize(), sd = V().crossVectors(dh, V(0, 1, 0)).normalize(), n = this.nr, C = this.C;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), a = (1 - t) ** 2, e = 2 * wt * t * (1 - t), w = t * t, s = a + e + w; C[i].p.set(0, 0, 0).addScaledVector(A, a / s).addScaledVector(E, e / s).addScaledVector(W, w / s); }
    const st = Math.pow(clamp(nat / len, 0.35, 1), 0.19); for (let i = 0; i < n; i++) { const o = C[i], u = i / (n - 1); o.t.subVectors(C[Math.min(n - 1, i + 1)].p, C[Math.max(0, i - 1)].p).normalize(); o.n.crossVectors(sd, o.t).normalize(); o.b.crossVectors(o.t, o.n); const r = u < 0.42 ? lerp(D.armR[0], D.armR[1], sst(0, 0.42, u)) : u < 0.62 ? lerp(D.armR[1], D.armR[1] * 1.04, sst(0.42, 0.62, u)) : lerp(D.armR[1] * 1.04, b * 0.325, sst(0.62, 0.95, u)); o.r = r * lerp(1, st, Math.sin(Math.PI * u)) * fat; }
    // 腕管末圈要整圈埋在掌根里。掌被拍扁时，腕口跟掌用同一套缩放。
    // 只收靠掌这段的皮，不动给镜头测距的中心线和半径。
    const scale = V(1 + sq * .35, 1 - sq, 1 + sq * .4), inv = q.clone().invert();
    const P = this.pos, N = this.nor, B = this.cb, ns = this.ns;
    const x = V(), p = V(), local = V(), tip = V();
    for (let i = 0; i < n; i++) {
      const o = C[i], blend = 1 - sst(0, .62 * b, o.p.distanceTo(W));
      for (let j = 0; j <= ns; j++) {
        const id = i * (ns + 1) + j, a = j / ns * Math.PI * 2 + Math.PI;
        x.copy(o.n).multiplyScalar(Math.cos(a)).addScaledVector(o.b, Math.sin(a));
        p.copy(x).multiplyScalar(o.r);
        if (blend > 0) {
          local.copy(x).applyQuaternion(inv);
          // W 对应掌内 (-.30, .44, 0)。补回摊掌时根部沿 X 后移的一点。
          tip.copy(local).multiplyScalar(.21).multiply(scale);
          tip.x -= .30 * (scale.x - 1);
          p.lerp(tip.applyQuaternion(q).multiplyScalar(b), blend);
          x.lerp(local.divide(scale).applyQuaternion(q).normalize(), blend).normalize();
        }
        p.add(o.p).toArray(P, id * 3);
        x.toArray(N, id * 3);
        o.t.toArray(B, id * 4);
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = this.geo.attributes.aCb.needsUpdate = true;
    this.paw.matrix.compose(O, q, scale.multiplyScalar(b)); this.U.uSplay.value = sp; this.claw.position.x = lerp(-0.13, 0.012, claw); this.claw.visible = claw > 0.15; this.paw.receiveShadow = x.set(1, 0, 0).applyQuaternion(q).y < 0.35; /* 抬起露肉垫时不收影子，不然脚趾投在肉垫上像折了一道 */ this.o.visible = true; return this.C[2].t;
  }
}
