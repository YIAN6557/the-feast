// 拍人用的前腿：一只真看得出来的猫爪（四个脚趾、趾缝、粉肉垫、小爪尖）加一条有毛、有条纹的腿。
// 平时用模型自己的前腿；抬起来拍的时候换成这一条。模型自己的爪子只有两瓣，放大了不像猫爪，所以另做。
// 坐标都是「猫自己的坐标」（1 = 猫高）。爪子自己的坐标：脚趾朝 +X，朝上 +Y，y=0 是肉垫底，宽约 1。
import * as THREE from 'three';
const V3 = THREE.Vector3, V = (x, y, z) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, sst = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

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
// 一撮毛：贴着皮往前长、尖朝外翘的小叶子。o 根，d 往哪长，n 皮的朝向，w 宽，l 长，k 翘多高
const WD = 0.34, TV = [[-0.5, 0, 0], [0.5, 0, 0], [-0.36, 0.5, 0.55], [0.36, 0.5, 0.55], [0, 1, 1]], TI = [0, 3, 1, 0, 2, 3, 2, 4, 3];

function pawGeo(low) {
  const { P, N, T } = nets(pawSdf, [LO[0], LO[1], LO[2] * (1 + WIDE)], [HI[0], HI[1], HI[2] * (1 + WIDE)], low ? [0.108, 0.108, 0.108] : [0.076, 0.070, 0.070]), pos = [], nor = [], ao = [], ix = T.slice(), hx = [], R = rng(7);
  P.forEach((p, i) => { const n = N[i]; let a = 0; for (const d of [0.05, 0.12]) a += clamp(pawSdf(p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d) / d); pos.push(...p); nor.push(...n); ao.push(0.30 + 0.35 * a); }); const skin = P.length;
  // 爪背上的小毛撮，趾缝里也长一点
  const want = low ? 26 : 96; let got = 0; for (let tr = 0; tr < 4000 && got < want; tr++) { const i = R() * P.length | 0, p = P[i], n = N[i]; if (n[1] < 0.1 || Math.abs(n[2]) > 0.75 || p[1] < 0.16 || p[0] > 0.42 || n[0] > 0.6) continue; got++; const d = V(1, 0, 0).addScaledVector(V(...n), -n[0]).normalize(), nn = V(...n), sd = V().crossVectors(nn, d), w = lerp(0.035, 0.06, R()), l = lerp(0.12, 0.19, R()), k = lerp(0.006, 0.020, R()), tw = (R() - 0.5) * 0.6, b = pos.length / 3; d.applyAxisAngle(nn, tw); sd.applyAxisAngle(nn, tw);
    for (const [a, u, h] of TV) { const q = V(...p).addScaledVector(nn, -0.012).addScaledVector(sd, a * w).addScaledVector(d, (u - 0.25) * l).addScaledVector(nn, h * k); pos.push(q.x, q.y, q.z); const m = nn.clone().addScaledVector(d, 0.10 * h).addScaledVector(sd, a * 0.12).normalize(); nor.push(m.x, m.y, m.z); ao.push(0.95 + 0.08 * h); } for (const t of TI) hx.push(b + t); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aFur', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 0 ? 2 : i % 3 === 1 && i >= skin * 3 ? 1 : 0), 3)); g.setAttribute('aAo', new THREE.Float32BufferAttribute(ao, 1)); g.setIndex(ix); const g2 = new THREE.BufferGeometry(); for (const k in g.attributes) g2.setAttribute(k, g.attributes[k]); g2.setIndex(hx); return [g, g2];
}
function clawGeo(low) { const pos = [], ix = [], n = low ? 4 : 6; for (const [tx, tz, w] of TOE) { const c = Math.cos(w), s = Math.sin(w), b = pos.length / 3, pts = [[0.12, 0.175, 0.030], [0.215, 0.160, 0.021], [0.262, 0.112, 0.0]]; pts.forEach(([u, y, r], j) => { for (let i = 0; i < (j === 2 ? 1 : n); i++) { const a = i / n * Math.PI * 2, v = Math.cos(a) * r, yy = y + Math.sin(a) * r * 1.3; pos.push(tx + u * c + v * s, yy, tz - u * s + v * c); } }); for (let i = 0; i < n; i++) { const k = (i + 1) % n; ix.push(b + i, b + n + i, b + k, b + k, b + n + i, b + n + k, b + n + i, b + 2 * n, b + n + k); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }

// ---------- 材质 ----------
// aFur：腿上 = (沿腿走到哪 0..1, cos, sin)；爪子上 = (2, 0 皮 / 1 毛撮, 0)，颜色照爪子自己的位置算
export const RIM = `{ vec3 kd=max(diffuseColor.rgb,vec3(.02)), lt=outgoingLight/kd; outgoingLight=kd*mix(lt,vec3(dot(lt,vec3(.36,.46,.18))),.42); } /* 烛光太黄，橘毛会变红：灯的颜色只留一半 */
{ vec3 gN=normalize(vNormal), gV=normalize(vViewPosition), gU=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); float f=1.-min(1.,abs(dot(gN,gV))), up=.5+.5*dot(gN,gU)*(gl_FrontFacing?1.:-1.); float e=smoothstep(.66,.97,f); outgoingLight+=uRimC*e*e*(.10+.90*up*up*up); }`; // 一道细轮廓光：上沿亮、下沿暗，不靠灯
export const rimU = { orange: { value: new THREE.Color('#9fb6e8').multiplyScalar(0.24) }, black: { value: new THREE.Color('#9fbcf5').multiplyScalar(0.80) } };
function armMat(D, id, U, T) {
  const c = k => ({ value: new THREE.Color(D.fur[k]) }), m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 }); m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U, { cB: c(0), cD: c(1), cL: c(2), cS: c(3), cP: c(4), uRimC: rimU[id], uPawT: { value: T }, uPawLo: { value: V(...LO) }, uPawSz: { value: V(HI[0] - LO[0], HI[1] - LO[1], HI[2] - LO[2]) }, uStr: { value: D.stripe } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFur; attribute float aAo; varying vec3 vF, vQ, vN2; varying float vA; uniform float uSplay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aFur; vQ=position; vN2=normal; vA=aAo; if(aFur.x>1.5) transformed.z*=1.+uSplay*smoothstep(-.05,.45,position.x);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vF, vQ, vN2; varying float vA; uniform vec3 cB,cD,cL,cS,cP,uRimC; uniform float uStr; uniform highp sampler3D uPawT; uniform vec3 uPawLo,uPawSz; uniform mat3 normalMatrix;
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float elp(vec3 p, vec3 r){ return length(p/r)-1.; }
float gFur; float gPad; vec2 gSt; vec4 gPw;`)
      .replace('#include <color_fragment>', `{ bool paw=vF.x>1.5; gPw=paw?texture(uPawT,(vQ-uPawLo)/uPawSz):vec4(0.); float th=paw?atan(vQ.z,vQ.y-.18):atan(vF.z,vF.y), s=paw?vQ.x*.5:vF.x*2.6; 
        float wv=n2(vec2(th*3.,s*5.))*.5; gSt=vec2(th*17.+wv*5.,s*9.); gFur=n2(gSt)*.55+n2(gSt*vec2(2.3,1.7)+7.)*.45;
        if(paw){ vec3 an=abs(normalize(vN2)); float fan=vQ.z/(vQ.x+1.5)*46., al=(vQ.x-vQ.y*.8)*4.5; vec2 a=vec2(fan+wv*2.,al), b=vec2(vQ.y*34.+vQ.x*5.+wv*3.,vQ.x*4.5); float fa=n2(a)*.55+n2(a*vec2(2.1,1.6)+7.)*.45, fb=n2(b)*.55+n2(b*vec2(2.1,1.6)+3.)*.45; gFur=mix(fa,fb,smoothstep(.5,.85,an.z)); } /* 爪子：毛从手腕往趾尖顺着长 */ float jag=n2(vec2(th*9.,s*4.))*.6+gFur*.4;
        vec3 c; gPad=0.;
        if(paw){ c=cS; float lo=smoothstep(.16,.02,vQ.y); vec3 q=vQ; float d=9.; ${PAD.map(([x, z, a, b]) => `d=min(d,elp(q-vec3(${x.toFixed(3)},.03,${z.toFixed(3)}),vec3(${(a * 0.98).toFixed(3)},.10,${(b * 0.98).toFixed(3)})));`).join('')}
          ${TOE.map(([x, z, w]) => { const u = 0.06, X = x + u * Math.cos(w), Z = z - u * Math.sin(w); return `d=min(d,elp(q-vec3(${X.toFixed(3)},.02,${Z.toFixed(3)}),vec3(.118,.085,.088)));`; }).join('')}
          gPad=smoothstep(.10,-.04,d)*step(q.y,.13); c=mix(c,c*vec3(.93,.80,.72),lo*(1.-gPad)); c=mix(c,cP*(1.-.25*smoothstep(-.35,.05,d)),gPad); }
        else { float sock=smoothstep(-.035,.035,vF.x-.80+(jag-.5)*.16), belly=smoothstep(.15,-.75,vF.y+(jag-.5)*.5);
          float w=vF.x*uStr+(jag-.5)*.30+.12*abs(sin(th)), st=smoothstep(.52,.66,.5+.5*sin(w*6.2832))*smoothstep(-.75,-.25,vF.y+(jag-.5)*.4);
          c=mix(cB,cL,belly*.8); c=mix(c,cD,st); c=mix(c,cS,sock); }
        c*=mix(1.,.74+.50*mix(gFur,.5,vF.x>1.5?.65*smoothstep(.18,.50,vQ.x):0.),1.-gPad); float ao=clamp(paw?(.16+.86*smoothstep(.10,.95,gPw.a))*mix(1.,vA,vF.y):vA,0.,1.25); c*=mix(vec3(ao*ao*.75,ao*ao*.62,ao*ao*.55),vec3(ao),ao); diffuseColor.rgb=c; }`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vF.x>1.5?normalMatrix*(gPw.xyz*2.-1.):vNormal);').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float k=(1.-gPad)*(vF.x>1.5?.85*(1.-.75*smoothstep(.18,.50,vQ.x)):.85); vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition); float e=gFur*.016; vec2 dh=clamp(vec2(dFdx(e),dFdy(e)),-.02,.02)*k; vec3 r1=cross(py,normal), r2=cross(normal,px); float dt=dot(px,r1); vec3 gr=sign(dt)*(dh.x*r1+dh.y*r2); vec3 nn=abs(dt)*normal-gr*3.; if(dot(nn,nn)>1e-12) normal=normalize(mix(normal,normalize(nn),.55)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(1.,.42,gPad);')
      .replace('#include <opaque_fragment>', RIM.replace('normalize(vNormal)', 'normalize(vF.x>1.5?normalMatrix*(gPw.xyz*2.-1.):vNormal)').replace('uRimC*e*e*', 'uRimC*(vF.x>1.5?smoothstep(.45,.95,gPw.a):1.)*e*e*') + '\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'cats-arm-' + id; return m;
}

// ---------- 一整条前腿 ----------
export class HeroArm {
  constructor(D, id, tier) {
    const low = tier === 'low'; this.D = D; this.U = { uSplay: { value: 0 } }; this.o = new THREE.Group(); this.o.visible = false; const pw = paw(low), mat = this.mat = armMat(D, id, this.U, pw.t);
    this.nr = low ? 13 : 30; this.ns = low ? 9 : 16; const R = rng(id === 'orange' ? 11 : 23), nt = low ? 60 : 420, nr = this.nr, ns = this.ns, nv = nr * (ns + 1) + nt * 5; this.tuft = [];
    for (let i = 0; i < nt; i++) { const f = R(), u = i < nt * 0.2 ? 0.86 + 0.13 * f : 0.10 + 0.85 * f; this.tuft.push({ u, a: R() * Math.PI * 2, w: lerp(0.8, 1.4, R()), l: lerp(0.8, 1.35, R()), k: lerp(0.5, 1.3, R()), t: (R() - 0.5) * 0.7 }); }
    const tx = [], g = this.geo = new THREE.BufferGeometry(), g2 = this.geo2 = new THREE.BufferGeometry(), fur = new Float32Array(nv * 3), ao = new Float32Array(nv).fill(1), ix = []; this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3);
    for (let i = 0; i < nr; i++) for (let j = 0; j <= ns; j++) { const k = i * (ns + 1) + j, a = j / ns * Math.PI * 2 + Math.PI; fur.set([i / (nr - 1), Math.cos(a), Math.sin(a)], k * 3); ao[k] = 0.98; if (i < nr - 1 && j < ns) ix.push(k, k + 1, k + ns + 1, k + 1, k + ns + 2, k + ns + 1); }
    this.t0 = nr * (ns + 1); this.tuft.forEach((t, i) => { const b = this.t0 + i * 5; for (let j = 0; j < 5; j++) { const [ta, tu, th] = TV[j], a = t.a + ta * D.tuft * WD * t.w / D.armR[1] + t.t * (tu - 0.2) * D.tuft * t.l / D.armR[1], u = t.u + (tu - 0.2) * D.tuft * t.l * 1.1 / D.armL; fur.set([u, Math.cos(a), Math.sin(a)], (b + j) * 3); ao[b + j] = 0.95 + 0.10 * th; } for (const q of TI) tx.push(b + q); });
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aFur', new THREE.BufferAttribute(fur, 3)); g.setAttribute('aAo', new THREE.BufferAttribute(ao, 1)); g.setIndex(ix); for (const k of ['position', 'normal', 'aFur', 'aAo']) g2.setAttribute(k, g.attributes[k]); g2.setIndex(tx);
    const mk = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; }; this.leg = mk(g, mat); const [pg, ph] = pw.g; this.paw = mk(pg, mat); const pf = mk(ph, mat); pf.castShadow = false; this.pf = pf; this.paw.add(pf); this.claw = mk(clawGeo(low), new THREE.MeshStandardMaterial({ color: '#f7ead2', roughness: 0.35 })); this.claw.castShadow = false; this.paw.add(this.claw); this.paw.matrixAutoUpdate = false; this.hair = mk(g2, mat); this.hair.castShadow = false; /* 毛撮自己不投影子，不然皮上全是小黑三角 */ this.o.add(this.leg, this.hair, this.paw); this.C = Array.from({ length: nr }, () => ({ p: V(), t: V(), n: V(), b: V(), r: 0 })); this.tris = (ix.length + tx.length + ph.index.count + this.paw.geometry.index.count + this.claw.geometry.index.count) / 3;
  }
  // A 肩膀，O 爪子底的中心，q 爪子朝向，b 爪子多大（猫高为 1），pole 肘朝哪拱，w 露不露爪尖，sq 压扁，sp 脚趾张开
  set(A, O, q, b, pole, { claw = 0, sq = 0, sp = 0, fat = 1 } = {}) {
    const D = this.D, W = V(-0.30, 0.44 * (1 - sq), 0).multiplyScalar(b).applyQuaternion(q).add(O), d = V().subVectors(W, A), L = d.length(), nat = D.armL, len = Math.max(nat, L * 1.05), l1 = len * 0.46, l2 = len * 0.54, dn = d.clone().normalize(), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), pp = pole.clone().addScaledVector(dn, -pole.dot(dn)).normalize(), E = A.clone().addScaledVector(dn, c * l1).addScaledVector(pp, Math.sqrt(1 - c * c) * l1), wt = 1.7;
    const fw = V(1, 0, 0).applyQuaternion(q), dh = V(d.x, 0, d.z).normalize().addScaledVector(V(fw.x, 0, fw.z), 0.35).normalize(), sd = V().crossVectors(dh, V(0, 1, 0)).normalize(), n = this.nr, C = this.C;
    for (let i = 0; i < n; i++) { const t = i / (n - 1), a = (1 - t) ** 2, e = 2 * wt * t * (1 - t), w = t * t, s = a + e + w; C[i].p.set(0, 0, 0).addScaledVector(A, a / s).addScaledVector(E, e / s).addScaledVector(W, w / s); }
    const st = Math.pow(clamp(nat / len, 0.35, 1), 0.28); for (let i = 0; i < n; i++) { const o = C[i], u = i / (n - 1); o.t.subVectors(C[Math.min(n - 1, i + 1)].p, C[Math.max(0, i - 1)].p).normalize(); o.n.crossVectors(sd, o.t).normalize(); o.b.crossVectors(o.t, o.n); const r = u < 0.42 ? lerp(D.armR[0], D.armR[1], sst(0, 0.42, u)) : u < 0.62 ? lerp(D.armR[1], D.armR[1] * 1.04, sst(0.42, 0.62, u)) : lerp(D.armR[1] * 1.04, b * 0.325, sst(0.62, 0.95, u)); o.r = r * lerp(1, st, Math.sin(Math.PI * u)) * fat; }
    const P = this.pos, N = this.nor, ns = this.ns, x = V(), y = V(); for (let i = 0; i < n; i++) { const o = C[i]; for (let j = 0; j <= ns; j++) { const k = (i * (ns + 1) + j) * 3, a = j / ns * Math.PI * 2 + Math.PI; x.copy(o.n).multiplyScalar(Math.cos(a)).addScaledVector(o.b, Math.sin(a)); P[k] = o.p.x + x.x * o.r; P[k + 1] = o.p.y + x.y * o.r; P[k + 2] = o.p.z + x.z * o.r; N[k] = x.x; N[k + 1] = x.y; N[k + 2] = x.z; } }
    const T = this.tuft, sz = D.tuft, pp0 = V(), tt = V(), nn = V(), bb = V(), dd = V(), ss = V(); for (let i = 0; i < T.length; i++) { const t = T[i], f = t.u * (n - 1), i0 = Math.min(n - 2, f | 0), h = f - i0, a = C[i0], c2 = C[i0 + 1], r = lerp(a.r, c2.r, h); pp0.lerpVectors(a.p, c2.p, h); tt.lerpVectors(a.t, c2.t, h).normalize(); nn.lerpVectors(a.n, c2.n, h); bb.lerpVectors(a.b, c2.b, h); x.copy(nn).multiplyScalar(Math.cos(t.a)).addScaledVector(bb, Math.sin(t.a)).normalize(); dd.copy(tt).applyAxisAngle(x, t.t); ss.crossVectors(x, dd);
      const fat2 = Math.min(1.25, r / D.armR[1]), wd = sz * WD * t.w * fat2, ln = sz * t.l * lerp(1.25, 0.95, t.u), up = sz * 0.30 * t.k; for (let j = 0; j < 5; j++) { const [ta, tu, th] = TV[j], k = (this.t0 + i * 5 + j) * 3; y.copy(pp0).addScaledVector(x, r - sz * 0.05 + th * up).addScaledVector(ss, ta * wd).addScaledVector(dd, (tu - 0.2) * ln); P[k] = y.x; P[k + 1] = y.y; P[k + 2] = y.z; const e = 0.12 * ta, g = 0.10 * th; N[k] = x.x + ss.x * e + dd.x * g; N[k + 1] = x.y + ss.y * e + dd.y * g; N[k + 2] = x.z + ss.z * e + dd.z * g; } }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
    this.paw.matrix.compose(O, q, x.set(b * (1 + sq * 0.35), b * (1 - sq), b * (1 + sq * 0.4))); this.U.uSplay.value = sp; this.claw.position.x = lerp(-0.13, 0.012, claw); this.claw.visible = claw > 0.15; this.paw.receiveShadow = this.pf.receiveShadow = x.set(1, 0, 0).applyQuaternion(q).y < 0.35; /* 抬起露肉垫时不收影子，不然脚趾投在肉垫上像折了一道 */ this.o.visible = true; return this.C[2].t;
  }
}
