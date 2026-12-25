// 两只猫的画面：走、站住听、搭桌沿抬头看、发现、拍、下去、头撞头。
// 模型是 Tripo 的猫，经过 tools/cats_slim.mjs 减面、补骨头、统一骨头名字；动作全部在这里用公式算，两只通用。
// 猫自己的坐标：脸朝 +X，Y 向上，+Z 是它的右边；1 = 猫的全高（带尾巴）。世界里的大小 = 它 × S。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HeroArm, RIM, rimU } from './view_cats_arm.js';
import { mouthUniforms, MOUTH_VERT_HEAD, MOUTH_VERT, MOUTH_FRAG_HEAD, MOUTH_FRAG } from './view_cats_mouth.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, V = (x, y, z) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, seg = (t, a, b) => ease((t - a) / (b - a)), RAD = Math.PI / 180;
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), EDGE = 7, BENCH = -4.6;
const v0 = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), q0 = new Q4(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();

// 两只猫各自的尺寸和脾气。骨头叫什么、怎么来的，见 tools/cats_def.mjs 的对照表；这里只认统一以后的名字，缺的（脊柱、尾巴、耳朵节数不同）自动跳过。
export const CAT = {
  orange: { S: 7.67, lane: 8.95, stride: 2.05, lift: 0.045, waddle: 5, theta: 47, bend: 4, eyeX: 6.95, pawX: 0.78, pawZ: 1.0, neck: 0, headYaw: 0, thin: 0.55, upT: 0.15, upThin: 0.75, pawC: 0.058,
    home: { FL: [0.165, -0.074], FR: [0.165, 0.132], HL: [-0.262, -0.135], HR: [-0.29, 0.128] },
    eyes: [{ c: [0.4255, 0.5418, 0.0925], n: [0.990, 0.03, 0.14] }, { c: [0.4164, 0.5433, -0.0434], n: [0.975, 0.0, -0.22] }], eyeR: 0.0405, eyeIn: 0.0225, pawY: 0.74, tailHz: 2.1, lazy: 0.62, squint: 0.66, ear: [[0.315, 0.585, 0.125], [0.305, 0.578, -0.085]],
    iris: ['#ffc21f', '#f08a10', '#3a1503', '#f6e2bd'], lid: ['#dd8a3a', '#4a1c08'], rim: '#8a4a18',
    fur: ['#e8853b', '#b9500f', '#f0b06c', '#fbd2a4', '#ef8f8a'], stripe: 4.6, armL: 0.33, armR: [0.115, 0.080], tuft: 0.052, paw: 0.235, paw0: 0.150, tuck: 0.15,
    nose: 0.485, hitX: 3.7, hitY: 0.7, sitX: 5.0, butt: 2.2, sit: { lean: 1.0, dy: -0.27, foot: [0.10, 0.10, 0.17], paw: [0.20, 0.17, 0.10], mid: 0.0 } },
  black: { S: 5.72, lane: 8.45, stride: 3.1, lift: 0.07, waddle: 2, theta: 38, bend: -2, eyeX: 7.0, pawX: 0.72, pawZ: 0.62, neck: 0.15, headYaw: 41, thin: 1.12, upT: 0.7, upThin: 0.9, pawC: 0.052,
    home: { FL: [0.225, -0.036], FR: [0.225, 0.084], HL: [-0.326, -0.064], HR: [-0.326, 0.106] },
    eyes: [{ c: [0.4473, 0.7325, -0.0020], n: [0.899, 0.057, -0.434] }, { c: [0.3585, 0.7415, -0.1030], n: [0.577, 0.10, -0.805] }], eyeR: 0.0410, eyeIn: 0.0225, pawY: 0.62, tailHz: 3.3, lazy: 0.85, squint: 0.74, ear: [[0.430, 0.825, 0.085], [0.285, 0.825, -0.090]],
    iris: ['#c8f07a', '#3fae4c', '#062b14', '#e6f3d6'], lid: ['#1d1a19', '#050505'], rim: '#5f6b82',
    fur: ['#2b231f', '#1a1411', '#3a302a', '#f0dccd', '#ee8f92'], stripe: 3.1, armL: 0.36, armR: [0.082, 0.056], tuft: 0.040, paw: 0.255, paw0: 0.135, tuck: 0.02, bell: { c: [0.372, 0.548, -0.004], r: 0.036, on: 'nk1' },
    nose: 0.475, hitX: 2.7, hitY: 0.35, sitX: 4.6, butt: 2.0, sit: { lean: 1.05, dy: -0.44, foot: [0.05, 0.07, 0.15], paw: [0.14, 0.13, 0.08], mid: 0.023 } },
};

// ---------- 骨架：自己算，不走 three 的层级 ----------
class Rig {
  constructor(bones) {
    this.b = bones; const n = bones.length; this.ix = {}; bones.forEach((b, i) => this.ix[b.name] = i); this.par = bones.map(b => bones.indexOf(b.parent)); const kids = bones.map(() => []); this.par.forEach((p, i) => { if (p >= 0) kids[p].push(i); }); this.kids = kids;
    this.has = n => this.ix[n] !== undefined; this.list = p => [1, 2, 3, 4, 5, 6, 7].map(i => p + i).filter(n => this.has(n)); this.order = []; const go = i => { this.order.push(i); kids[i].forEach(go); }; this.par.forEach((p, i) => { if (p < 0) go(i); }); this.sub = bones.map((_, i) => { const o = []; const f = k => { for (const c of kids[k]) { o.push(c); f(c); } }; f(i); return o; });
    const A = f => bones.map(f); this.rp = A(() => V()); this.rq = A(() => new Q4()); const s = V(); bones.forEach((b, i) => b.matrixWorld.decompose(this.rp[i], this.rq[i], s)); // 静止时的位置和朝向
    this.lp = A((_, i) => { const p = this.par[i]; return p < 0 ? this.rp[i].clone() : this.rp[i].clone().sub(this.rp[p]).applyQuaternion(q0.copy(this.rq[p]).invert()); }); this.lq = A((_, i) => { const p = this.par[i]; return p < 0 ? this.rq[i].clone() : this.rq[p].clone().invert().multiply(this.rq[i]); });
    this.p = A(() => V()); this.q = A(() => new Q4()); this.s = A(() => V(1, 1, 1)); this.m = A(() => null); this.reset();
  }
  i(n) { const k = this.ix[n]; if (k === undefined) throw new Error('猫少一根骨头 ' + n); return k; }
  reset() { for (let i = 0; i < this.b.length; i++) { this.p[i].copy(this.rp[i]); this.q[i].copy(this.rq[i]); this.s[i].set(1, 1, 1); this.m[i] = null; } }
  // 后代跟着动：保持每根和父亲的相对关系（转动以前先记下来的相对量，用现在的姿势算）
  rot(n, dq, pivot) { const i = typeof n === 'number' ? n : this.i(n), o = v5.copy(pivot || this.p[i]); if (pivot) this.p[i].sub(o).applyQuaternion(dq).add(o); this.q[i].premultiply(dq); for (const c of this.sub[i]) { this.p[c].sub(o).applyQuaternion(dq).add(o); this.q[c].premultiply(dq); } }
  turn(n, axis, a) { this.rot(n, q2.setFromAxisAngle(axis, a)); }
  move(n, d) { const i = this.i(n); this.p[i].add(d); for (const c of this.sub[i]) this.p[c].add(d); }
  point(n, end, to) { const i = this.i(n); v3.copy(this.p[this.i(end)]).sub(this.p[i]).normalize(); v4.copy(to).sub(this.p[i]).normalize(); this.rot(i, q2.setFromUnitVectors(v3, v4)); }
  // 两节骨头够到目标；pole 是中间关节朝哪边弯
  ik(a, b, e, to, pole) { const A = this.p[this.i(a)], B = this.p[this.i(b)], E = this.p[this.i(e)], l1 = A.distanceTo(B), l2 = B.distanceTo(E), d = v0.copy(to).sub(A), L = clamp(d.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995); d.normalize(); const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c), pp = v1.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(), k = v2.copy(A).addScaledVector(d, c * l1).addScaledVector(pp, s * l1), T = V().copy(A).addScaledVector(d, L); this.point(a, b, k); this.point(b, e, T); }
  setQ(n, dq) { const i = this.i(n); q1.copy(dq).multiply(this.rq[i]); this.rot(i, q1.multiply(q0.copy(this.q[i]).invert())); } // 转成「静止朝向再转 dq」
  flush(world) { for (let i = 0; i < this.b.length; i++) { if (this.m[i]) m0.copy(this.m[i]); else m0.compose(this.p[i], this.q[i], this.s[i]); this.b[i].matrixWorld.multiplyMatrices(world, m0); } }
  mat(n, o) { const i = this.i(n); return this.m[i] ? o.copy(this.m[i]) : o.compose(this.p[i], this.q[i], this.s[i]); }
}

// ---------- 背面的毛：后脑勺、脖子、背、尾巴的虎斑和毛的明暗。贴图只画了正面，背面是平的，所以在这里按「静止时的身体坐标」画，跟着皮走、不会滑 ----------
// hc 头的中心；yaw 头朝向；zc [身上中线 z, 头上中线 z]；face [脸从哪开始不画：两侧, 头顶]；hd 头从哪开始 [x0,x1,y0,y1]；cap 亮处压到几倍光
const FUR = {
  orange: { hc: [0.285, 0.50, 0.024], yaw: 0, zc: [-0.006, 0.024], face: [0.235, 0.345], hd: [0.06, 0.18, 0.42, 0.54], cap: [0.72, 0.56], stripe: 1, amp: 0.56, ear: [0.60, 0.44, 0.36], tail: [-0.42, -0.10, -0.12] },
  black: { hc: [0.345, 0.735, -0.012], yaw: 41, zc: [0.030, 0.0], face: [0.03, 0.10], hd: [0.10, 0.20, 0.62, 0.70], cap: [1.6, 1.4], stripe: 0, amp: 0.85, ear: [0.62, 0.60, 0.62], tail: [-0.40, 0.01, -0.05] },
};
const f3 = a => 'vec3(' + a.map(v => v.toFixed(4)).join(',') + ')', f1 = v => v.toFixed(4);
const BACK_HEAD = `varying vec3 vBP, vBN; varying vec2 vBW; uniform vec3 uFs, uFl; float gBk=0., gBf=0., gBw=1.;
float bh(ivec2 p){ uint h=uint(p.x)*1597334673u^uint(p.y)*3812015801u; h=(h^(h>>15))*2246822519u; h^=h>>13; return float(h&65535u)/65535.; } /* 用整数算，正弦那种写法在格子边上会对不齐，出一排排亮点 */
float bn(vec2 p){ vec2 g=floor(p), f=p-g; ivec2 i=ivec2(g); f=f*f*(3.-2.*f); return mix(mix(bh(i),bh(i+ivec2(1,0)),f.x),mix(bh(i+ivec2(0,1)),bh(i+ivec2(1,1)),f.x),f.y); }
float bw(vec2 q){ vec2 w=fwidth(q); return max(w.x,w.y*1.5)*1.15; }
vec4 bf(vec2 q, float m){ if(m>1.) return vec4(.5,0.,m,0.); q.x+=1.6*bn(q*vec2(.22,.5)+3.); float a=smoothstep(1.,.3,m), b=smoothstep(.5,.18,m), e=smoothstep(.27,.10,m), n1=(bn(q)-.5)*a, f=b>.01?(bn(q*vec2(2.3,1.6)+7.)-.5)*b:0., k=e>.01?(bn(q*vec2(4.7,1.1)+15.)-.5)*e:0.; return vec4(.5+n1*.60+f*.40+k*.25,f*.45+k*.85,m,n1*.8); } /* 毛的明暗、最细的毛尖、一个像素跨多少根、凹凸（只用粗的一层，细的会变成亮点）（太远就不画，免得闪） */`;
const backFrag = id => { const D = FUR[id], a = D.yaw * Math.PI / 180; return `{ vec3 p=vBP, n=normalize(vBN), d=p-${f3(D.hc)}; const vec3 fw=${f3([Math.cos(a), 0, -Math.sin(a)])}; vec3 h=vec3(dot(d,fw),d.y,dot(d,${f3([Math.sin(a), 0, Math.cos(a)])}));
  float ear=smoothstep(.35,.80,vBW.x)*smoothstep(.045,.075,abs(h.z)), tl=smoothstep(.15,.7,vBW.y), hW=smoothstep(${f1(D.hd[0])},${f1(D.hd[1])},p.x)*smoothstep(${f1(D.hd[2])},${f1(D.hd[3])},p.y)*(1.-tl), zc=mix(${f1(D.zc[0])},${f1(D.zc[1])},smoothstep(-.10,.18,p.x));
  float back=smoothstep(.30,-.10,dot(n,fw)), ${id === 'orange' ? 'fx=p.x, up=smoothstep(.57,.63,p.y)' : 'fx=mix(-1.,h.x,hW), up=smoothstep(.05,.10,h.y)'}, fe=mix(${f1(D.face[0])},${f1(D.face[1])},up); gBk=1.-smoothstep(fe,fe+.055,fx); gBk=mix(gBk,back,ear);${id === 'black' ? ' gBk*=1.-smoothstep(.05,.14,diffuseColor.r-diffuseColor.g);' : ''}
  ${D.stripe ? 'float gS=max(gBk,(1.-smoothstep(.380,.425,p.x))*smoothstep(.60,.64,p.y)*smoothstep(.085,.065,abs(h.z))*smoothstep(.1,.4,n.y)*(1.-ear)); /* 头顶两只耳朵中间：只接条纹，光和毛不动 */' : 'float gS=gBk;'}
  if(gS>.003){ float lat=atan(h.z,length(h.xy)), mer=atan(h.y,h.x), th=atan(p.z-zc,p.y-.34), l=mix(p.z-zc,lat*.17,hW);
    vec3 ta=vec3(${f1(D.tail[0])},0.,mix(${f1(D.tail[1])},${f1(D.tail[2])},smoothstep(.55,.95,p.y))); float tw=abs(atan(p.z-ta.z,p.x-ta.x));
    float leg=max(smoothstep(-.45,-.8,n.x),smoothstep(.36,.27,p.y))*(1.-hW), tip=smoothstep(.45,.85,abs(n.y)); /* 屁股、腿、尾巴尖、两腮后面换一套坐标，不然毛会挤成一个放射的圈 */
    vec2 q1=vec2(th*18.,p.x*22.), q2=vec2((p.z+p.x*.8)*105.+20.,p.y*20.), q3=vec2(lat*21.+60.,mer*4.6), q4=vec2(d.y*105.+50.,(d.x-d.y*.4)*22.), q5=vec2(tw*6.+80.,p.y*20.), q6=vec2(p.z*95.+33.,(p.x+p.y*.6)*24.); float m1=bw(q1), m2=bw(q2), m3=bw(q3), m4=bw(q4), m5=bw(q5), m6=bw(q6), pole=smoothstep(.80,1.05,abs(lat));
    vec4 fa=vec4(0.); { float k=(1.-hW)*(1.-tl); if(k>.004){ if(leg<.996) fa+=k*(1.-leg)*bf(q1,m1); if(leg>.004) fa+=k*leg*bf(q2,m2); } k=hW*(1.-tl); if(k>.004){ if(pole<.996) fa+=k*(1.-pole)*bf(q3,m3); if(pole>.004) fa+=k*pole*bf(q4,m4); } if(tl>.004){ if(tip<.996) fa+=tl*(1.-tip)*bf(q5,m5); if(tip>.004) fa+=tl*tip*bf(q6,m6); } } /* 只算用得到的那一套，手机省一半 */
    gBf=fa.w; gBw=fa.z; float J=fa.x-.5, K=fa.y;
    vec3 c=diffuseColor.rgb; float clump=(hW<.996?bn(vec2(th*3.2,p.x*13.))*(1.-hW):0.)+(hW>.004?bn(vec2(lat*5.+9.,mer*2.6))*hW:0.);
    ${D.stripe ? `float sd=l<0.?-1.:1., lim=mix(.052,.100,hW), al=abs(l), id=floor(l/.04+.5);
    float sl=0., sb=0., sr=0.; if(tl<.996&&al<lim+.02){ float ln=.5+.5*cos(6.2832*(l+.007*(bn(vec2(p.x*16.+mer*2.,id*3.))-.5))/.04), lk=bn(vec2(id*5.3+20.,mix(p.x*15.,mer*2.7,hW))), lt=mix(.34,.86,lk*smoothstep(.5,1.5,abs(id))+.10*hW)-.16*(1.-hW)*step(abs(id),.5); sl=smoothstep(lt-.12,lt+.16,ln+K*.75+J*.2)*smoothstep(lim,lim-.018,al+J*.012); }
    if(tl<.996&&al>lim-.03){ float w=(p.x+.16*(.5-p.y)+.050*(bn(vec2(p.y*9.+sd*7.,p.x*8.))-.5))/.068+sd*.21, bk=bn(vec2(floor(w+.5)*3.7+sd*11.,p.y*10.)), wt=mix(.38,.88,bk)+.5*smoothstep(.34,.20,p.y); sb=smoothstep(wt-.16,wt+.20,.5+.5*cos(6.2832*w)+K*.75+J*.2)*smoothstep(lim-.022,lim+.004,al+J*.012); }
    if(tl>.004) sr=smoothstep(.42,.70,.5+.5*cos(6.2832*(p.y-.775+.010*(bn(vec2(tw*2.,p.y*9.))-.5))/.1)+K*.9+J*.15)*smoothstep(.95,.90,p.y);
    float st=mix(max(sl,sb),sr,tl)*(1.-ear)*gS; c=mix(c,c*vec3(1.,1.10,1.05),gBk); c=mix(c,c*vec3(.90,.82,.72),gBk*(1.-ear)*mix(smoothstep(.45,.95,n.y),1.,tl)); c=mix(c,max(c,uFl),(.08*gBk+.10*tl)*(1.-ear)); c=mix(c,min(c,uFs*(.80+.5*J)*mix(1.,.72,tl)),st*.95);` : ''}
    c*=mix(vec3(1.),${f3(D.ear)}*(.92+.35*smoothstep(.98,.6,vBW.x)),ear*back);
    c*=mix(1.,(1.+J*2.*${f1(D.amp)})*mix(.80,1.14,clump),gBk); diffuseColor.rgb=c; } }`; };
const backBump = `{ vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition); float e=gBf*.020; vec2 dh=clamp(vec2(dFdx(e),dFdy(e)),-.03,.03)*gBk*smoothstep(.55,.2,gBw); vec3 r1=cross(py,normal), r2=cross(normal,px); float dt=dot(px,r1); vec3 nn=abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2)*2.; if(dot(nn,nn)>1e-12) normal=normalize(mix(normal,normalize(nn),.6)); }`;
const backCap = id => { const [a, b] = FUR[id].cap; return `if(gBk>.003){ const vec3 lw=vec3(.3,.6,.1); float L=dot(outgoingLight,lw)/max(.004,dot(diffuseColor.rgb,lw)); if(L>${f1(a)}) outgoingLight*=mix(1.,(${f1(a)}+${f1(b)}*(1.-exp(-(L-${f1(a)})/${f1(b)})))/L,gBk); }`; }; // 烛光再亮，背上也只亮到这里，花纹不会被冲掉
function backAttr(mesh) { // 每个点有多少属于耳朵、尾巴
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, nm = mesh.skeleton.bones.map(b => b.name), kind = nm.map(n => /^ear/.test(n) ? 0 : /^tail/.test(n) ? 1 : 2), a = new Uint8Array(si.count * 4); if (!kind.includes(0) || !kind.includes(1)) throw new Error('猫身上找不到耳朵或尾巴的骨头');
  for (let i = 0; i < si.count; i++) { const w = [0, 0, 0]; for (let k = 0; k < 4; k++) w[kind[si.getComponent(i, k)]] += sw.getComponent(i, k); a[i * 4] = Math.min(255, w[0] * 255); a[i * 4 + 1] = Math.min(255, w[1] * 255); } g.setAttribute('aBk', new THREE.BufferAttribute(a, 4, true));
}

// ---------- 材质：身体被桌子挡住的地方压扁，不穿桌 ----------
const uTab = { value: new THREE.Vector4(EDGE + 0.06, 0.015, 1, 0) };
function furMat(m, tier, rim, id, MO) {
  m.normalScale.set(0.9, 0.9); m.roughness = 1; m.metalness = 0; m.envMapIntensity = 0.9;
  m.onBeforeCompile = s => { s.uniforms.uTab = uTab; s.uniforms.uRim = { value: new THREE.Color(rim) }; s.uniforms.uRimC = tier === 'low' ? { value: rimU[id].value.clone().multiplyScalar(0.55) } : rimU[id]; Object.assign(s.uniforms, MO); s.uniforms.uFs = { value: new THREE.Color(CAT[id].fur[1]) }; s.uniforms.uFl = { value: new THREE.Color(CAT[id].fur[2]) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim, uRimC;' + MOUTH_FRAG_HEAD + BACK_HEAD).replace('#include <color_fragment>', '#include <color_fragment>\n' + backFrag(id)).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + backBump).replace('#include <opaque_fragment>', `{ float f=1.-min(1.,abs(dot(normalize(mix(normal,normalize(vNormal),gBk)),normalize(vViewPosition)))); outgoingLight+=uRim*(1.-${id === 'orange' ? '.75' : '.35'}*gBk)*f*f*f*(.35+dot(reflectedLight.directDiffuse+reflectedLight.indirectDiffuse,vec3(.33))/max(.05,dot(diffuseColor.rgb,vec3(.33)))); }\n${backCap(id)}\n${RIM.replace('uRimC*e*e*', `uRimC*mix(vec3(1.),${id === 'orange' ? 'vec3(.62,.40,.20)' : 'vec3(.9)'},gBk)*e*e*`)}\n${MOUTH_FRAG}\n#include <opaque_fragment>`); // 毛边一圈柔光
    s.vertexShader = s.vertexShader.replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n#ifdef USE_SKINNING\n{ mat4 nM=mat4(0.); nM+=skinWeight.x*boneMatX; nM+=skinWeight.y*boneMatY; nM+=skinWeight.z*boneMatZ; nM+=skinWeight.w*boneMatW; objectNormal=normalize(transpose(inverse(mat3(bindMatrixInverse*nM*bindMatrix)))*normal); }\n#endif').replace('#include <common>', '#include <common>\nuniform vec4 uTab; attribute vec4 aBk; varying vec3 vBP, vBN; varying vec2 vBW;' + MOUTH_VERT_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP=(bindMatrix*vec4(position,1.)).xyz*'+f1(1.1)+'; vBN=normal; vBW=aBk.xy;\n' + MOUTH_VERT).replace('#include <project_vertex>', `vec4 wP=modelMatrix*vec4(transformed,1.); { float dx=uTab.x-abs(wP.x), dy=uTab.y-wP.y; if(dx>0.&&dy>0.){ if(dy<dx) wP.y=uTab.y; else wP.x=(wP.x<0.?-1.:1.)*uTab.x; } } vec4 mvPosition=viewMatrix*wP; gl_Position=projectionMatrix*mvPosition;`).replace('#include <worldpos_vertex>', '#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)||defined(USE_TRANSMISSION)||NUM_SPOT_LIGHT_COORDS>0\nvec4 worldPosition=wP;\n#endif'); };
  m.customProgramCacheKey = () => 'cats-fur-' + id; return m;
}

// ---------- 眼睛：盖在画的眼睛上面的真眼珠，瞳孔、眼神、眼皮都能动 ----------
// 眼睛自己的坐标：+Z 朝外，+Y 朝上，半径 1
function eyeMat(iris, U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0, envMapIntensity: 0.25 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U, { uI0: { value: new THREE.Color(iris[0]) }, uI1: { value: new THREE.Color(iris[1]) }, uI2: { value: new THREE.Color(iris[2]) }, uW: { value: new THREE.Color(iris[3]) } });
    s.vertexShader = s.vertexShader.replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n#ifdef USE_SKINNING\n{ mat4 nM=mat4(0.); nM+=skinWeight.x*boneMatX; nM+=skinWeight.y*boneMatY; nM+=skinWeight.z*boneMatZ; nM+=skinWeight.w*boneMatW; objectNormal=normalize(transpose(inverse(mat3(bindMatrixInverse*nM*bindMatrix)))*normal); }\n#endif').replace('#include <common>', '#include <common>\nvarying vec3 vE, vS; uniform mat3 uRot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvE=normalize(position); vS=uRot*vE;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vE, vS; uniform vec3 uPu; uniform float uTime, uGlow; uniform vec3 uI0,uI1,uI2,uW; float eh(float x){ return fract(sin(x*127.1)*43758.5); } float en(float x){ float i=floor(x); return mix(eh(i),eh(i+1.),smoothstep(0.,1.,x-i)); }`)
      .replace('#include <color_fragment>', `{ vec3 e=normalize(vE); vec2 q=e.xy; float r=e.z>0.?length(q):1.5, a=atan(q.y,q.x), f=en(a*16.+40.)*.55+en(a*43.+9.)*.45, aw=fwidth(r)*1.2+.004;
        vec3 c=mix(uI0,uI1,smoothstep(.25,.74,r)); c*=.82+.34*f; c+=uI0*.35*smoothstep(.1,-.6,q.y)*smoothstep(.74,.45,r); c=mix(c,uI2,smoothstep(.69,.80,r)); c=mix(c,uW,smoothstep(.83-aw,.86+aw,r));
        float h=uPu.y, w=uPu.x, ty=clamp(1.-(q.y*q.y)/(h*h),0.,1.), hw=w*pow(ty,mix(.95,.5,smoothstep(.2,.9,w/h))), pa=fwidth(q.x)+.006, pu=smoothstep(hw+pa,hw-pa,abs(q.x))*step(abs(q.y),h)*step(0.,e.z); c=mix(c,vec3(.012,.008,.008),pu);
        if(uPu.z>.001){ float sp=sin(a+r*15.-uTime*9.), k=smoothstep(-.25,.25,sp); vec3 sc=mix(vec3(.05,.03,.03),mix(uW,uI0,.35),k); c=mix(c,e.z>0.?sc:uW,uPu.z); }
        diffuseColor.rgb=c*mix(.55,1.,smoothstep(.95,.15,vS.y)); }`)
      .replace('#include <opaque_fragment>', `{ vec3 dc=max(diffuseColor.rgb,vec3(.004)), lt=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse; float li=clamp(dot(lt,vec3(.4))/dot(dc,vec3(.4)),.30,1.15); float er=length(vE.xy), inIris=step(0.,vE.z)*smoothstep(.86,.70,er); outgoingLight=dc*li+mix(uI0,uI1,.35)*uGlow*inIris*smoothstep(.02,.16,dot(dc,vec3(.33)))*(.75+.55*smoothstep(.75,.2,er)); /* 夜里自己发亮，瞳孔还是黑的 */ vec2 g=vS.xy; if(vS.z>0.) outgoingLight+=vec3(1.,.98,.94)*(1.5*smoothstep(.19,.15,length((g-vec2(-.30,.36))*vec2(1.,.92)))+.6*smoothstep(.085,.06,length(g-vec2(.30,-.30)))); }
        #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'cats-eye'; return m;
}
class Eye {
  constructor(D, e, tier, U) {
    this.o = new THREE.Group(); this.o.matrixAutoUpdate = false; const n = V(...e.n).normalize(), up = V(0, 1, 0).addScaledVector(n, -n.y).normalize(), rt = V().crossVectors(up, n); this.rest = new THREE.Matrix4().makeBasis(rt, up, n).setPosition(V(...e.c).addScaledVector(n, -D.eyeIn)); this.sgn = e === D.eyes[0] ? 1 : -1;
    const hi = tier !== 'low', a = hi ? 28 : 16, R = D.eyeR, ball = this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, a, a * 0.7 | 0), eyeMat(D.iris, this.U = { ...U, uRot: { value: new THREE.Matrix3() } })); ball.scale.setScalar(R); ball.receiveShadow = true;
    const lid = new THREE.MeshStandardMaterial({ color: D.lid[0], roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.8 }), rim = new THREE.MeshStandardMaterial({ color: D.lid[1], roughness: 0.7 }), sh = new THREE.SphereGeometry(1.07, a, a / 4 | 0, 0, Math.PI * 2, 0, Math.PI / 2), tr = new THREE.TorusGeometry(1.07, 0.055, hi ? 6 : 4, a).rotateX(Math.PI / 2);
    const mk = s => { const g = new THREE.Group(); g.add(new THREE.Mesh(sh, lid), new THREE.Mesh(tr, rim)); if (s < 0) g.rotation.z = Math.PI; const w = new THREE.Group(); w.add(g); w.scale.setScalar(R * (s < 0 ? 0.995 : 1)); return w; }; this.upL = mk(1); this.loL = mk(-1); this.upL.rotation.order = this.loL.rotation.order = 'ZXY'; this.o.add(ball, this.upL, this.loL);
  }
  // hm：头的蒙皮矩阵；dir：看的方向（猫自己的坐标）；x：表情
  set(hm, dir, x) {
    this.o.matrix.multiplyMatrices(hm, this.rest); if (x.big !== 1) this.o.matrix.multiply(m0.makeScale(x.big, x.big, x.big));
    const d = v0.copy(dir).transformDirection(m0.copy(hm).multiply(this.rest).invert()), yw = clamp(Math.atan2(d.x, Math.max(0.15, d.z)), -0.5, 0.5), pt = clamp(Math.asin(clamp(d.y, -1, 1)), -0.42, 0.34); this.ball.rotation.set(-pt, yw, 0, 'YXZ'); this.ball.updateMatrix(); this.U.uRot.value.setFromMatrix4(m0.makeRotationFromEuler(this.ball.rotation));
    this.upL.rotation.set(lerp(0.06, -1.22, x.open), 0, x.tilt * this.sgn); this.loL.rotation.set(lerp(-0.06, 1.12, x.low), 0, x.tilt * this.sgn * 0.3);
  }
}

// 眼睛的光晕：加亮叠上去的软圆点，永远朝着镜头；脸转过去就没有
let haloTex = null; function haloMat(c) { if (!haloTex) { const n = 64, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const r = Math.hypot((i % n + 0.5) / n - 0.5, ((i / n | 0) + 0.5) / n - 0.5) * 2, v = Math.pow(Math.max(0, 1 - r), 2.6) * 255; d.set([v, v, v, 255], i * 4); } haloTex = new THREE.DataTexture(d, n, n); haloTex.magFilter = haloTex.minFilter = THREE.LinearFilter; haloTex.needsUpdate = true; } return new THREE.SpriteMaterial({ map: haloTex, color: c, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 }); }

// ---------- 一只猫 ----------
const FALL = 0.12, HOLD = 0.40, AIM = 0.6, HIT = 0.27; // 爪子落下、按住、举着瞄准多久；bonk 走到 HIT 时额头撞上
const spring = (o, k, to, dt, w = 260, d = 17) => { const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { o['v' + k] = (o['v' + k] || 0) + ((to - o[k]) * w - (o['v' + k] || 0) * d) * h; o[k] += o['v' + k] * h; } };
const heading = (al, side) => Math.atan2(-Math.sin(al), -side * Math.cos(al)); // al：0 正对桌子，±90° 沿着桌边
class CatView {
  constructor(id, gltf, tier) {
    const D = this.D = CAT[id]; this.id = id; this.tier = tier; this.g = new THREE.Group(); this.g.name = 'cat_' + id; let mesh; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; }); if (!mesh) throw new Error('猫的模型里没有带骨头的网格');
    const sk = mesh.skeleton; this.rig = new Rig(sk.bones); this.mesh = mesh; mesh.removeFromParent(); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.material.shadowSide = THREE.DoubleSide; { const dm = mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal*.012;'); }; } /* 投影子时身体收瘦一点，不然光擦着皮过去的地方自己挡自己，出一块硬边的黑斑 */ /* 只画背面的话，爪子贴着桌面的地方会漏一道光 */ this.MO = mouthUniforms(id); { const h = this.rig.i('head'), K = new THREE.Matrix4().compose(this.rig.rp[h], this.rig.rq[h], V(1, 1, 1)).multiply(sk.boneInverses[h]).multiply(mesh.bindMatrix), U = this.MO.U; U.uMk.value.multiplyMatrices(this.MO.Fi, K); U.uMi.value.setFromMatrix4(m0.copy(U.uMk.value).invert()); U.uHd.value = h; } backAttr(mesh); furMat(mesh.material, tier, D.rim, id, this.MO.U); this.g.add(mesh); mesh.onBeforeRender = (_r, _s, cm) => { const U = this.MO.U; if (U.uMo.value.x > 0) U.uMc.value.setFromMatrixPosition(cm.matrixWorld).applyMatrix4(m1.copy(this.g.matrixWorld).invert()).applyMatrix4(m1.copy(this.hm).invert()).applyMatrix4(this.MO.Fi); }; /* 嘴里是照镜头位置算的，画之前现取，切镜头也不会错一帧 */ // 骨头不进场景，世界矩阵由 Rig 直接写
    this.g.scale.setScalar(D.S); this.g.rotation.order = 'YZX'; this.dist = 0; this.pz = null; this.t = 0; this.walk = 0; this.sd = null; this.sl = 9; this.k = { yaw: 0, pit: 0, roll: 0, body: 0 };
    this.U = { uPu: { value: V(0.1, 0.6, 0) }, uTime: { value: 0 }, uGlow: { value: 0.5 } }; this.eyes = D.eyes.map(e => new Eye(D, e, tier, this.U)); for (const e of this.eyes) this.g.add(e.o); const R = this.rig, h = R.i('head'); this.headI = new THREE.Matrix4().compose(R.rp[h], R.rq[h], V(1, 1, 1)).invert(); this.hm = new THREE.Matrix4();
    this.halo = this.eyes.map(() => { const o = new THREE.Sprite(haloMat(D.iris[0])); o.renderOrder = 6; this.g.add(o); return o; }); this.glow = 0.5;
    if (D.bell) this.makeBell(tier); this.arm3 = new HeroArm(D, id, tier); this.g.add(this.arm3.o);
    this.x = { pu: 0.15, big: 1, open: 0.8, low: 1, tilt: 0, earR: 0, earL: 0, flat: 0, perk: 0, puff: 0, swirl: 0 }; this.look = V(1, 0, 0); this.sm = V(1, 0, 0); this.lastSt = ''; this.stT = 0;
    // 量一次「抬到头、看正前方」时眼睛在哪，以后按它放位置
    const K = { walk: 0, ph: 0, yaw: 0, pit: 0, roll: 0, paws: null }; this.pose({ ...K, u: 1 }); this.eyeUp = this.eyeMid(V()); this.pose({ ...K, u: 0 }); this.eyeDn = this.eyeMid(V());
  }
  makeBell(tier) { const b = this.D.bell, g = this.bell = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#f0b429', metalness: 0.9, roughness: 0.25 }), dk = new THREE.MeshStandardMaterial({ color: '#3a2305', roughness: 0.8 }), n = tier === 'low' ? 12 : 24, add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; }; add(new THREE.SphereGeometry(1, n, n * 0.7 | 0), gold, 0, -1, 0); add(new THREE.TorusGeometry(1.0, 0.09, 6, n), gold, 0, -1, 0).rotation.x = Math.PI / 2; add(new THREE.TorusGeometry(0.3, 0.1, 6, 12), gold, 0, 0.12, 0); add(new THREE.BoxGeometry(0.3, 0.16, 1.5), dk, 0.42, -1.72, 0).rotation.z = 0.5; g.matrixAutoUpdate = false; this.g.add(g); this.bellI = new THREE.Matrix4().compose(this.rig.rp[this.rig.i(b.on)], this.rig.rq[this.rig.i(b.on)], V(1, 1, 1)).invert(); }
  eyeMid(o) { const e = this.D.eyes, R = this.rig, h = R.i('head'); o.set(0, 0, 0); for (const k of e) o.add(v0.fromArray(k.c).sub(R.rp[h]).applyQuaternion(q0.copy(R.rq[h]).invert()).applyQuaternion(R.q[h]).add(R.p[h])); return o.multiplyScalar(1 / e.length); }
  // 摆姿势（猫自己的坐标）。k：walk 走路的程度，ph 步子走到第几圈，u 抬起来的程度，yaw/pit/roll 头朝哪，paws / feet 前爪、后脚的目标 [左, 右]（没有就踩地）
  pose(k) {
    const R = this.rig, D = this.D, X0 = this.x, u = k.u, w = k.walk, TAU = Math.PI * 2, ph = k.ph; R.reset();
    // 身子：走时一颠一扭；抬起来时以胯为轴往上翻
    const hip = R.rp[R.i('sp1')].clone(), breath = Math.sin(this.t * 1.7) * 0.5, bob = w * (Math.sin(ph * TAU * 2) * 0.006 - 0.004), roll = w * D.waddle * RAD * Math.sin(ph * TAU) + (k.lurch || 0), sway = w * 0.05 * Math.sin(ph * TAU + 0.6) + (k.wig || 0), th = D.theta * RAD * u + (k.lean || 0), dip = Math.sin(Math.PI * clamp(u * 1.6)) * (u < 0.625 ? 1 : 0);
    R.rot('root', new Q4().setFromAxisAngle(Z, th).multiply(new Q4().setFromAxisAngle(X, roll)).multiply(new Q4().setFromAxisAngle(Y, sway)), hip); R.move('root', V(0.02 * u, bob + 0.03 * u - 0.05 * dip + (k.dy || 0), w * 0.006 * Math.sin(ph * TAU)));
    for (const n of ['sp2', 'sp3', 'sp4']) if (R.has(n)) { R.turn(n, Z, (D.bend + breath * 0.5) * RAD * u + (k.arch || 0)); R.turn(n, Y, -sway * 0.7); }
    // 后腿
    const foot = (n, off) => { const s = ((ph + off) % 1 + 1) % 1, B = 0.64, half = D.stride / D.S * B / 2 * (k.long || 1); let x, y = 0; if (s < B) x = lerp(half, -half, s / B); else { const f = (s - B) / (1 - B); x = lerp(-half, half, ease(f)); y = Math.sin(f * Math.PI) * D.lift; } const h = D.home[n]; return { x: h[0] + x * w, y: y * w, z: h[1], up: y * w / D.lift }; };
    for (const [s, off] of [['L', 0], ['R', 0.5]]) { const f = foot('H' + s, off), a = R.rp[R.i('hock' + s)], to = V(f.x + 0.03 * u, a.y + f.y + 0.012 * f.up, f.z), F = k.feet && k.feet[s === 'R' ? 1 : 0]; if (F) to.lerp(F.p, F.k); R.ik('hip' + s, 'knee' + s, 'hock' + s, to, V(1, 0.25, 0)); R.setQ('hock' + s, new Q4().setFromAxisAngle(Z, lerp(-0.5 * f.up - 0.12 * u, F ? F.pit : 0, F ? F.k : 0))); }
    // 前腿
    ['L', 'R'].forEach((s, i) => { const f = foot('F' + s, i ? 0.75 : 0.25), a = R.rp[R.i('paw' + s)], to = V(f.x, a.y + f.y, f.z), P = k.paws && k.paws[i]; if (P) to.copy(P.p); const lift = P ? P.k : 0, sg = i ? 1 : -1;
      if (lift > 0) R.turn('sc' + s, Z, 0.5 * lift);
      if (P && P.hero) { this.hero(s, P); return; }
      R.ik('up' + s, 'arm' + s + '0', 'paw' + s, to, lift > 0 ? V(-1 + 0.6 * lift, -0.5 * lift, sg * 0.75 * lift) : V(-1, 0, 0)); R.setQ('paw' + s, new Q4().setFromAxisAngle(Y, P ? P.yaw : 0).multiply(q1.setFromAxisAngle(Z, P ? P.pit : -0.75 * f.up)).multiply(q0.setFromAxisAngle(X, P && P.roll || 0)).clone()); });
    // 头：先定头要朝哪，脖子分担一部分
    const hd = R.i('head'), goal = new Q4().setFromAxisAngle(Y, k.yaw).multiply(q0.setFromAxisAngle(Z, k.pit)).multiply(q1.setFromAxisAngle(X, k.roll)).multiply(q2.setFromAxisAngle(Y, -D.headYaw * RAD)).multiply(R.rq[hd]), part = (n, f) => { const d = goal.clone().multiply(q0.copy(R.q[hd]).invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); R.rot(n, new Q4().slerp(d, f)); };
    const nk = (k.neck || 0) + D.neck * u; if (nk) R.turn('nk1', Z, nk); if (R.has('nk2')) { part('nk1', 0.22); part('nk2', 0.4); } else part('nk1', 0.4); R.rot('head', goal.clone().multiply(q0.copy(R.q[hd]).invert()));
    // 耳朵：绕自己的根转；flat 往后压平，perk 竖高
    const hq = R.q[hd].clone().multiply(q0.copy(R.rq[hd]).invert()).multiply(q1.setFromAxisAngle(Y, D.headYaw * RAD)), ax = (x, y, z) => V(x, y, z).applyQuaternion(hq);
    for (const [s, sg, a] of [['R', 1, X0.earR], ['L', -1, X0.earL]]) { const pv = V(...D.ear[sg > 0 ? 0 : 1]).sub(R.rp[hd]).applyQuaternion(q0.copy(R.rq[hd]).invert()).applyQuaternion(R.q[hd]).add(R.p[hd]), e = new Q4().setFromAxisAngle(ax(0, 1, 0), a).premultiply(q0.setFromAxisAngle(ax(0, 0, 1), 0.95 * X0.flat)).premultiply(q1.setFromAxisAngle(ax(1, 0, 0), sg * 0.75 * X0.flat)); R.rot('ear' + s + '1', e, pv); const sc = 1 + 0.10 * X0.perk; for (const n of R.list('ear' + s)) R.s[R.i(n)].setScalar(sc); }
    // 尾巴：抬起来时根部往回掰，尾巴还是朝天；puff 炸毛变粗
    const tl = this.t, amp = k.tail ?? 1; for (let i = 0; i < 7; i++) { const n = 'tail' + i; if (!R.has(n)) break; if (i < 2) R.turn(n, Z, -th * 0.42); R.turn(n, X, Math.sin(tl * D.tailHz - i * 0.75) * 0.11 * (0.35 + i * 0.18) * amp); if (i > 2) R.turn(n, X, X0.perk * Math.sin(tl * 17) * 0.05 * (i - 2)); R.turn(n, Z, X0.puff * 0.10 * (i < 3 ? 1 : -1)); const pf = 1 + X0.puff * (0.75 + 0.2 * Math.sin(i * 1.3)); R.s[R.i(n)].set(pf, 1, pf); }
    R.mat('head', this.hm).multiply(this.headI);
    if (this.bell) { const b = D.bell, sw = Math.sin(tl * 7) * 0.12 * (0.3 + w); R.mat(b.on, this.bell.matrix).multiply(this.bellI).multiply(m0.makeTranslation(...b.c)); v1.setFromMatrixPosition(this.bell.matrix); this.bell.matrix.compose(v1, q0.setFromAxisAngle(X, sw), v0.setScalar(b.r)); } // 铃铛总是往下垂
  }
  // 拍人的前腿：模型自己的小臂和爪子收起来，换上 view_cats_arm.js 那一条；上臂朝它伸出去的方向转，肩膀接得上
  hero(s, P) {
    const R = this.rig, h = P.hero, up = R.i('up' + s), sg = s === 'R' ? 1 : -1, A = R.p[up].clone(), q = new Q4().setFromAxisAngle(Y, h.yaw).multiply(q0.setFromAxisAngle(Z, h.pit)).multiply(q1.setFromAxisAngle(X, h.roll || 0)), t = this.arm3.set(A, h.o, q, h.b, V(-0.35, 1, 0.55 * sg), h);
    v3.copy(R.p[R.i('arm' + s + '0')]).sub(A).normalize(); R.rot(up, q2.setFromUnitVectors(v3, v4.copy(t).normalize()).slerp(q3.identity(), 0.62)); R.s[up].set(0.62, 0.62, 0.62); /* 原来那条上臂只跟着转一点，不把胸口的皮拽起来 */ const z = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(v3.copy(R.p[R.i('arm' + s + '0')]).sub(A).multiplyScalar(0.62).add(A)); /* 收在那截短胳膊的头上 */ for (const i of R.sub[up]) R.m[i] = z;
  }
  update(c, dt, cam) {
    const D = this.D, k = this.k, x = this.x, side = c.side, st = c.st; this.t += dt; this.U.uTime.value = this.t; const mv = this.pz === null ? 0 : Math.abs(c.z - this.pz), run = Math.max(1, Math.abs(c.v || 0) / 5); if (mv < 1.5) this.dist += mv / (D.stride * Math.min(run, 2.2)); this.pz = c.z; const a = r => dt ? 1 - Math.exp(-dt * r) : 1; if (st !== this.lastSt) { this.lastSt = st; this.stT = 0; if (st === 'slap') this.sl = 0; } else { this.stT += dt; this.sl += dt; }
    this.sd = this.sd === null ? c.dir : this.sd + clamp(c.dir - this.sd, -dt * 4.2, dt * 4.2); this.g.visible = true; this.g.scale.setScalar(D.S);
    this.MO.U.uMo.value.x = this.MO.U.uMo.value.y = 0; if (c.st === 'catch') return this.catchIt(c, dt, cam); if (c.bonk > 0) return this.bonk(c, dt);
    const u = clamp(c.look || 0), wk = st === 'walk' ? clamp(Math.abs(c.v) / 0.5) : 0; this.walk += (wk - this.walk) * a(8);
    const ez = c.z + this.sd * 1.2, hot = st === 'aim' || st === 'slap', hit = c.hit || { x: 0, y: 0, z: ez };
    // 拍的时间线：s < 0 举起来，0 是拍到的那一刻
    let s = null; if (st === 'aim') s = Math.min(-FALL, c.t - AIM - FALL); else if (st === 'slap') s = (c.slapT >= 0 ? c.slapT : c.t) - FALL; else if (this.sl < 1.5) s = this.sl - FALL; if (st === 'slap') this.sl = s + FALL; if (st === 'aim') this.sl = 9;
    // 身子的朝向：走时沿着长凳；抬头时转过来对着桌子，略偏前进方向
    const gx = hot ? hit.x : c.gaze ? c.gaze.x : 0, gz = hot ? hit.z : c.gaze ? c.gaze.z : ez, al = lerp(this.sd * Math.PI / 2, this.sd * 12 * RAD, seg(u, 0, 0.7)), tb0 = heading(this.sd * 12 * RAD, side);
    const gy = Math.atan2(-(gz - ez), gx - side * D.eyeX), rel = Math.atan2(Math.sin(gy - tb0), Math.cos(gy - tb0)), gw = seg(u, 0.35, 0.9);
    k.body += (clamp(rel * (hot ? 0.5 : 0.28), hot ? -0.75 : -0.4, hot ? 0.75 : 0.4) * gw - k.body) * a(hot ? 9 : 6); const yaw = heading(al, side) + k.body;
    // 拍的时候整个身子往前扑一点
    const reach = s === null ? 0 : s < 0 ? seg(s, -0.62, -0.14) * 0.80 + 0.20 * seg(s, -FALL, 0.02) : 1 - seg(s, HOLD + 0.05, HOLD + 0.5), hx = hit.x - side * D.eyeX, hz = hit.z - ez, hl = Math.hypot(hx, hz) || 1, lun = clamp(hl - D.armL * D.S * 1.05, 0, 6.0) * reach, lx = hx / hl * lun, lz = hz / hl * lun, ll = lun / 3.7;
    const cs = Math.cos(yaw), sn = Math.sin(yaw), put = (e, px, pz, o) => o.set(px - D.S * (e.x * cs + e.z * sn), BENCH, pz - D.S * (-e.x * sn + e.z * cs)), A = put(this.eyeDn, side * D.lane, ez, V()), B = put(this.eyeUp, side * D.eyeX + lx, ez + lz, V()); this.g.position.lerpVectors(A, B, seg(u, 0.05, 0.85)); this.g.position.y += Math.min(ll, 1) * 2.1 + 0.35 * Math.max(0, ll - 1); this.g.rotation.set(0, yaw, 0); this.g.updateMatrix(); m1.copy(this.g.matrix).invert(); const G = this.g.matrix, inv = m1.clone();
    // 用哪只爪拍：离镜头远的那只（镜头总在老鼠后面，也就是 +z 那头），胳膊才不会挡住它吃惊的脸
    if (s !== null && this.arm === undefined) this.arm = side > 0 ? 1 : 0; if (s === null) this.arm = undefined;
    // 两只前爪：从长凳抬起来，绕到桌沿上面，再按下去
    this.fall = (this.fall || 0) + ((st === 'down' ? 1 : 0) - (this.fall || 0)) * a(16); const fl = this.fall; /* 下去时爪子先松开，不然上臂会被桌边压平 */
    const pawAt = i => { const kk = seg(u, lerp(i ? 0.22 : 0.36, i ? 0.46 : 0.54, fl), lerp(i ? 0.72 : 0.86, i ? 0.92 : 0.98, fl)); if (kk <= 0) return null; const rt = i ? 1 : -1, zz = ez + rt * -side * D.pawZ, h = D.home[i ? 'FR' : 'FL'], from = V(h[0], this.rig.rp[this.rig.i('paw' + (i ? 'R' : 'L'))].y, h[1]).applyMatrix4(G), to = V(side * (EDGE - D.pawX) + lx * 0.75, D.pawY, zz + lz * 0.6), mid = V(side * (EDGE + 0.6), 2.0, zz); return { p: from.multiplyScalar((1 - kk) ** 2).addScaledVector(mid, 2 * kk * (1 - kk)).addScaledVector(to, kk * kk), k: kk, pit: -0.9 * Math.sin(kk * Math.PI), yaw: clamp(-k.body, -0.5, 0.5) + rt * -0.12, roll: 0 }; };
    const paws = u > 0.02 ? [pawAt(0), pawAt(1)] : null; let shake = 0;
    if (s !== null && paws && paws[this.arm]) {
      // o：爪子底的中心（世界）。home 按在桌沿上的老地方，over 举高，down 拍在老鼠身上，side2 抬起来甩
      const P = paws[this.arm], ha = P.yaw + yaw, hd = D.pawC * D.S, home = P.p.clone().add(v0.set(Math.cos(ha) * hd, -D.pawY, -Math.sin(ha) * hd)), aimY = Math.atan2(-(hit.z - ez), hit.x - side * (EDGE + 1)), top = (hit.y || 0) + 0.01, over = V(lerp(side * EDGE, hit.x, 0.86), top + 2.3, lerp(ez, hit.z, 0.86)), down = V(hit.x, top, hit.z), side2 = V(side * (EDGE - 2.9), 2.2, ez + (this.arm ? 1 : -1) * -side * 1.5);
      // 爪子朝镜头偏一点：从老鼠那边看，看得见脚趾和肉垫
      let tw = 0; if (cam) { const cy = Math.atan2(-(cam.position.z - hit.z), cam.position.x - hit.x); tw = clamp(Math.atan2(Math.sin(cy - aimY), Math.cos(cy - aimY)) * 0.45, -0.75, 0.75); const ax = hit.x - cam.position.x, az = hit.z - cam.position.z, al = Math.hypot(ax, az) || 1, k = clamp(1.6 - al * 0.09, 0, 1.1); over.x += ax / al * k; over.z += az / al * k; /* 举着的时候停在老鼠后上方，玩家抬眼就看见肉垫 */
        if (cam.isPerspectiveCamera) { const upv = V(0, 1, 0).applyQuaternion(cam.quaternion), fw = V(0, 0, -1).applyQuaternion(cam.quaternion), R0 = D.paw * D.S * 0.80, c0 = over.clone().sub(cam.position).addScaledVector(Y, D.paw * D.S * 0.42), dp = c0.dot(fw), ty0 = Math.tan(cam.fov * RAD / 2); if (dp > 1) { const ov = c0.dot(upv) + R0 - ty0 * dp * 0.97; if (ov > 0) over.y = Math.max(top + 1.25, over.y - ov / Math.max(0.5, upv.y)); } /* 整只爪子要在画面里：顶出画面多少就放低多少 */ } }
      const H = { o: null, b: 0, yaw: 0, pit: 0, roll: 0, claw: 0, sq: 0, sp: 0 }, B0 = D.paw0, B1 = D.paw; let ww = aimY + tw;
      if (s < -FALL) { const h = clamp((s + FALL + AIM) / AIM), e = ease(h * 1.2), wob = Math.sin(this.t * 34) * 0.05 * seg(h, 0.6, 0.8); H.o = home.clone().lerp(over, e); H.o.y += Math.sin(e * Math.PI) * 1.2 + 0.35 * seg(h, 0.7, 1); H.b = lerp(B0, B1, seg(h, 0.02, 0.6)); H.pit = lerp(P.pit, 0.95, seg(h, 0, 0.5)) + wob; ww = lerp(ha, aimY + tw, seg(h, 0.05, 0.6)); H.claw = seg(h, 0.55, 0.9); H.sp = 0.22 * seg(h, 0.4, 0.8); }
      else if (s < 0) { const f = 1 + s / FALL, e = f * f; H.o = over.clone().lerp(down, e); H.o.y += 0.35 * (1 - e); H.b = B1 * 1.04; H.pit = lerp(0.95, 0, f * f * f); H.claw = 1; H.sp = 0.22; }
      else if (s < HOLD) { H.o = down.clone(); H.b = B1 * 1.04; H.sq = Math.exp(-s * 13) * 0.36 * Math.cos(s * 38) + 0.05; H.sp = 0.16 + 0.22 * Math.exp(-s * 9); H.claw = 1; }
      else { const h = s - HOLD, e = ease(h / 0.3), dn = st === 'down' ? seg(c.t, 0, 0.28) : 0, bk = Math.max(seg(h, 0.72, 0.94), dn); shake = seg(h, 0.2, 0.3) * (1 - seg(h, 0.68, 0.8)) * (1 - dn); const w = Math.sin(h * 52) * shake; H.o = down.clone().lerp(side2, e); H.o.y += Math.sin(e * Math.PI) * 1.3; H.o.lerp(home, bk); H.o.x += w * 0.20; H.o.z += w * 0.16; H.o.y += Math.abs(w) * 0.18; H.b = lerp(B1, B0, bk); ww = lerp(aimY + tw, ha, bk); H.pit = lerp(0, 0.75, e) * (1 - bk) + w * 0.5; H.roll = w * 0.8; H.claw = 1 - seg(h, 0.1, 0.3); H.sp = 0.16 * (1 - e) + 0.25 * Math.abs(w); }
      H.yaw = Math.atan2(Math.sin(ww - yaw), Math.cos(ww - yaw)); if (!(s >= HOLD && (s > HOLD + 0.96 || st === 'down' && c.t > 0.28))) { P.hero = H; P.p.copy(H.o); }
    }
    this.pawW = paws && paws[this.arm] ? paws[this.arm].p.clone() : null; if (paws) for (const P of paws) if (P) { P.p.applyMatrix4(inv); if (P.hero) P.hero.o.applyMatrix4(inv); } this.arm3.o.visible = false; const plant = ll > 0.01 ? ['L', 'R'].map((n, i) => { const h = D.home['H' + n], a = this.rig.rp[this.rig.i('hock' + n)]; return { p: V(a.x, a.y, a.z).multiplyScalar(D.S).applyAxisAngle(Y, yaw).add(V(this.g.position.x - lx, BENCH, this.g.position.z - lz)).applyMatrix4(inv), k: 1, pit: -0.5 * Math.min(ll, 1.3), h, i }; }) : null; // 扑出去时后脚还蹬着凳子
    // 头：眼睛先到，头跟上
    const dx = gx - side * D.eyeX - lx, dz = gz - ez - lz, py = Math.atan2(-1.8, Math.hypot(dx, dz)); let ty = clamp(Math.atan2(Math.sin(gy - yaw), Math.cos(gy - yaw)), -1.15, 1.15) * gw, tp = clamp(py * 0.6, -0.45, 0.2) * gw, tr = 0;
    if (st === 'stop') { ty = -side * c.dir * 0.3 * seg(this.stT, 0.3, 0.55); tr = 0.10 * side * seg(this.stT, 0.05, 0.3); tp = 0.10 * seg(this.stT, 0, 0.25); } if (st === 'aim') tp += 0.16 * Math.exp(-c.t * 7); if (shake > 0) { ty += (this.arm ? -0.25 : 0.25) * shake; tr = 0.18 * shake; }
    k.yaw += (ty - k.yaw) * a(hot ? 16 : 8); k.pit += (tp - k.pit) * a(hot ? 16 : 9); k.roll += (tr - k.roll) * a(9);
    this.face(c, dt, s);
    const wig = st === 'aim' ? Math.sin(c.t * 46) * 0.035 * seg(c.t, 0.12, 0.25) * (1 - seg(c.t, 0.5, 0.6)) : 0;
    this.pose({ walk: this.walk, ph: this.dist, long: Math.min(1 + (run - 1) * 0.45, 1.5), u, lean: -0.30 * Math.min(ll, 1) - 0.62 * Math.max(0, ll - 1), yaw: k.yaw, pit: k.pit, roll: k.roll, paws, feet: plant, wig, tail: st === 'stop' ? 0.25 : hot ? 0.3 : 1, neck: st === 'aim' ? 0.12 * Math.exp(-c.t * 7) : 0 }); this.rig.flush(G);
    // 眼珠
    const gt = u > 0.3 ? V(gx, 0.3, gz) : st === 'stop' ? V(side * 2, 0.5, ez + this.sd * 2) : V(side * D.lane, BENCH + 3.4, ez + this.sd * 9); if (shake > 0.2 && this.pawW) gt.copy(this.pawW); this.look.copy(gt).applyMatrix4(inv).sub(this.eyeMid(V())).normalize(); this.sm.lerp(this.look, a(hot ? 40 : 16)).normalize(); this.setEyes();
  }
  // 眼睛多亮：平时幽幽的，看见老鼠更亮；离得越远光晕越大，远处先看见四个亮点
  lights(dt, cam, c) { const st = c.st, hot = st === 'aim' || st === 'slap', want = c.bonk > 0 ? 0.35 : hot ? 1.35 : st === 'look' ? 0.60 + 0.55 * clamp(c.sus || 0) : st === 'stop' ? 0.7 : st === 'catch' ? 0.8 : 0.55; this.glow += (want - this.glow) * (dt ? 1 - Math.exp(-dt * (hot ? 18 : 5)) : 1); this.U.uGlow.value = this.glow; if (!cam) return;
    this.eyes.forEach((e, i) => { const h = this.halo[i], m = m0.multiplyMatrices(this.g.matrix, e.o.matrix), p = v0.setFromMatrixPosition(m), n = v1.setFromMatrixColumn(m, 2).normalize(), d = v2.copy(cam.position).sub(p), l = d.length(), f = clamp((n.dot(d) / l - 0.05) / 0.5), open = clamp(this.x.open * 1.4 - 0.1); h.position.setFromMatrixPosition(e.o.matrix).addScaledVector(v3.copy(d).divideScalar(l).applyQuaternion(q0.copy(this.g.quaternion).invert()), this.D.eyeR * 1.3); const far = clamp((l - 6) / 26), sz = this.D.eyeR * lerp(3.4, 5.6, far) * (0.8 + 0.2 * this.glow); h.scale.setScalar(sz); h.material.opacity = f * open * (1 - this.x.swirl) * Math.min(1, this.glow * lerp(0.10, 1.45, far * far)); h.visible = h.material.opacity > 0.01; }); }
  setEyes() { const x = this.x, p = clamp(x.pu, 0, 1.2); this.U.uPu.value.set(lerp(0.085, 0.64, p), 0.66, x.swirl); for (const e of this.eyes) e.set(this.hm, this.sm, x); }
  // 表情：眼皮、瞳孔、耳朵、尾巴炸毛
  face(c, dt, s) {
    const x = this.x, D = this.D, st = c.st, T = this.stT, a = r => dt ? 1 - Math.exp(-dt * r) : 1; let open = D.lazy, low = 0.92, tilt = 0, pu = 0.18, big = 1, flat = 0, perk = 0, puff = 0, eR = 0, eL = 0; const inn = -c.side * c.dir; // 桌子在它左边（+1）还是右边（-1）
    if (st === 'walk') { eR = 0.10 * Math.sin(this.t * 1.3); eL = 0.10 * Math.sin(this.t * 1.7 + 1); }
    else if (st === 'stop') { open = 1; pu = 0.45; perk = seg(T, 0, 0.12); const tw = inn * 1.25, n = seg(T, 0.06, 0.2), f = seg(T, 0.3, 0.46); if (inn < 0) { eR = tw * n; eL = tw * f; } else { eL = tw * n; eR = tw * f; } }
    else if (st === 'look') { open = D.squint; low = 0.80; tilt = 0.16; pu = 0.10 + 0.5 * clamp(c.sus || 0); eR = -0.25; eL = 0.25; }
    else if (st === 'down') { open = 0.5; pu = 0.12; eR = 0.35; eL = -0.35; }
    if (st === 'aim') { open = 1.16; low = 1.12; pu = 1; big = 1.24; flat = 1; puff = 1; tilt = -0.06; }
    if (s !== null && s > -FALL) { open = 1.0; low = 0.9; tilt = 0.2; pu = 0.9; big = 1.12; flat = 0.8; puff = 0.6; if (s > HOLD + 0.05) { const m = seg(s, HOLD + 0.05, HOLD + 0.3); open = lerp(1, 0.55, m); pu = lerp(0.9, 0.25, m); big = 1; flat = lerp(0.8, 0.35, m); puff = 0.3; tilt = lerp(0.2, -0.22, m); } }
    // 眨眼
    this.bl = (this.bl ?? 2) - dt; if (this.bl < 0) this.bl = 1.9 + 1.7 * (Math.sin(this.t * 91.7) * 0.5 + 0.5); const b = st === 'aim' || st === 'slap' ? 0 : clamp(1 - Math.abs(this.bl - 0.09) / 0.09);
    x.open += (open * (1 - b) - x.open) * a(st === 'aim' ? 45 : b > 0 ? 60 : 16); x.low += (low * (1 - 0.35 * b) - x.low) * a(20); x.tilt += (tilt - x.tilt) * a(12); spring(x, 'pu', pu, dt, st === 'aim' ? 520 : 200, 22); spring(x, 'big', big, dt, 700, 20); x.flat += (flat - x.flat) * a(st === 'aim' ? 26 : 9); x.perk += (perk - x.perk) * a(18); spring(x, 'puff', puff, dt, 300, 15); x.earR += (eR - x.earR) * a(20); x.earL += (eL - x.earL) * a(20); x.swirl = 0;
  }
  // 老鼠掉下桌子：趴低前身、仰着头张大嘴等 → 0.42 秒掉进来，啪地合上，腮帮子鼓一下 → 眯眼咽下去，眨眨眼，看向镜头
  catchIt(c, dt, cam) {
    if (c.t < 0.1) return; // 镜头还没切过来，先别动
    const D = this.D, S = D.S, x = this.x, t = c.t, side = c.side, dir = c.dir || 1, H = c.hit, G0 = 0.42, U = this.MO.U, op = clamp(c.open ?? (t < G0 ? ease(t / 0.22) : 1 - (t - G0) / 0.09)), T = t - G0, ate = T > 0; this.arm3.o.visible = false; this.walk = 0; this.sl = 9;
    const chew = ate ? seg(T, 0.12, 0.2) * (1 - seg(T, 0.5, 0.62)) : 0, puff = ate ? seg(T, 0.02, 0.10) * (1 - seg(T, 0.52, 0.66)) * (1 + 0.16 * Math.sin(T * 30)) : -0.25 * op, gulp = seg(T, 0.52, 0.60) * (1 - seg(T, 0.62, 0.76)), end = seg(T, 0.62, 0.9);
    U.uMo.value.x = op; U.uMo.value.y = puff;
    // 身子顺着长凳，略朝桌子斜；脸偏向镜头
    const al = 0.17, yaw = Math.atan2(-dir * Math.cos(al), -side * Math.sin(al)); const at0 = V(H.x + side * 3.0, H.y - 0.55, H.z + dir * 4.5), cw = cam && cam.position.distanceTo(at0) < 2 ? cam.position.clone() : at0; /* 刚切镜头那一帧拿到的还是旧镜头，就先朝着新机位该在的地方 */ let rel = Math.atan2(-(cw.z - H.z), cw.x - H.x) - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); const cp = Math.atan2(cw.y - H.y - 0.6, Math.hypot(cw.x - H.x, cw.z - H.z)); rel = clamp(rel, -1.1, 1.1);
    const hy = rel * lerp(0.62, 0.92, end), snap = ate ? Math.exp(-T * 11) * Math.sin(T * 24) : 0, pit = lerp(lerp(0.40 + 0.03 * Math.sin(t * 30), 0.10, seg(T, 0, 0.12)), cp * 0.8, end) - 0.30 * snap + 0.13 * gulp + 0.04 * chew * Math.sin(T * 30), roll = Math.sign(rel || 1) * 0.17 * end;
    Object.assign(this.k, { yaw: hy, pit, roll, body: 0 }); this.g.rotation.set(0, yaw, 0); this.g.scale.setScalar(S); this.g.position.set(0, BENCH, 0); this.g.updateMatrix(); const want = H.y - 0.22 * snap - BENCH, mo = V(); this.cl ??= -0.2;
    const wig = ate ? 0 : Math.sin(t * 40) * 0.05; for (let n = 0; n < 4; n++) { this.pose({ walk: 0, ph: 0, u: 0, yaw: hy, pit, roll, paws: null, feet: null, lean: this.cl, dy: -0.03, wig, tail: 1.3, lurch: 0 }); mo.set(0, -0.5 * op * U.uMo.value.w - 0.012 * (1 - op), 0).applyMatrix4(this.MO.F).applyMatrix4(this.hm); const e = want / S - mo.y; if (Math.abs(e) < 0.0015) break; this.cl = clamp(this.cl + e / 0.62, -0.85, 0.35); } // 前身趴多低，算到嘴正好在老鼠掉下来的地方
    mo.applyMatrix4(this.g.matrix); this.g.position.x += H.x - mo.x; this.g.position.z += H.z - mo.z; this.g.updateMatrix(); this.rig.flush(this.g.matrix); const inv = this.g.matrix.clone().invert();
    // 表情
    const shut = ate ? seg(T, 0, 0.05) * (1 - seg(T, 0.36, 0.46)) : 0, bk = f => clamp(1 - Math.abs(T - f) / 0.07), b = Math.max(bk(0.74), bk(0.94)); x.open = ate ? lerp(lerp(1.05, lerp(1.0, 0.74, end), seg(T, 0.36, 0.5)), 0, Math.max(shut, b)) : 1.15; x.low = ate ? lerp(0.95, 0.0, shut) : 1.08; x.tilt = ate ? -0.22 * shut - 0.10 * end : 0; x.pu = ate ? lerp(0.85, 0.62, end) : 1; x.big = ate ? lerp(1.2, 1.06, seg(T, 0, 0.3)) : 1.2; x.flat = ate ? 0.25 * shut : 0; x.perk = ate ? 0 : 1; x.puff = ate ? 0 : 0.35; x.earR = x.earL = 0; x.earR = 0.5 * chew * Math.sin(T * 30); x.earL = -x.earR; x.swirl = 0;
    const at = ate ? cw.clone() : V(H.x, H.y + 1.6 + 5 * Math.max(0, 1 - t / G0), H.z); this.look.copy(at).applyMatrix4(inv).sub(this.eyeMid(V())).normalize(); this.sm.copy(this.look); this.setEyes();
  }
  // 结尾：从长凳跃上桌 → 额头撞额头 → 弹回去一屁股坐下，转圈眼 → 软软往后滑下桌沿
  bonk(c, dt) {
    this.arm3.o.visible = false;
    const D = this.D, x = this.x, b = c.bonk, side = c.side, S = D.S, z0 = c.z, face = heading(0, side); this.walk = 0; const air = seg(b, 0.05, 0.12), hitP = clamp((b - 0.07) / (HIT - 0.07)), back = clamp((b - HIT - 0.02) / 0.10), sit = seg(b, HIT + 0.03, HIT + 0.12), sl = clamp((b - 0.68) / 0.30), after = b > HIT;
    const xs = side * D.lane, xh = side * D.hitX, xt = side * D.sitX, xe = side * (EDGE + 4.2), wob = sit * (1 - seg(b, 0.9, 1)), ta = this.t * 5.2 + (side > 0 ? 1.3 : 0);
    let px, py, lean, yw = lerp(heading(this.sd * Math.PI / 2, side), face, 1); { const h0 = heading(this.sd * Math.PI / 2, side), d = Math.atan2(Math.sin(face - h0), Math.cos(face - h0)); yw = h0 + d * seg(b, 0, 0.09) + (heading(48 * RAD, side) - heading(0, side)) * seg(b, HIT + 0.04, HIT + 0.14); }
    if (!after) { const e = hitP * hitP * 0.35 + hitP * 0.65; px = lerp(xs, xh, e); py = lerp(BENCH, D.hitY, Math.sin(hitP * Math.PI / 2)) + Math.sin(hitP * Math.PI) * 1.1 - 0.5 * Math.sin(seg(b, 0, 0.07) * Math.PI); lean = lerp(0.75, -0.12, seg(hitP, 0.1, 0.95)) * air; }
    else { const e = 1 - (1 - back) ** 2, j = sl * sl; px = lerp(xh, xt, e); py = lerp(D.hitY, 0, back * back) + Math.sin(back * Math.PI) * 1.3; lean = lerp(-0.12, 0, e); px = lerp(px, xe, j * (1.6 - 0.6 * j)); const off = clamp((Math.abs(px) - EDGE + 0.5) / 3.2); py -= sl > 0 ? off * off * 8.5 : 0; /* 重心过了桌沿才往下掉 */ lean += 0.35 * seg(off, 0, 0.6); }
    // 撞上的一瞬间前后压扁
    const q = b - HIT, imp = after ? Math.exp(-q * 60) * Math.cos(q * 130) : 0, bump = back >= 1 ? Math.exp(-(b - HIT - 0.12) * 70) * Math.cos((b - HIT - 0.12) * 150) : 0; this.g.scale.set(S * (1 - 0.26 * imp + 0.10 * bump), S * (1 + 0.14 * imp - 0.16 * bump), S * (1 + 0.14 * imp + 0.10 * bump));
    // 表情
    x.open = after ? (b < HIT + 0.09 ? 0.0 : lerp(0, 1.05, seg(b, HIT + 0.09, HIT + 0.13))) * (1 - 0.45 * seg(b, 0.72, 0.95)) : 1.12; x.low = after && b < HIT + 0.09 ? 0.25 : 1.05; x.tilt = after && b < HIT + 0.09 ? 0.35 : 0; x.pu = after ? 0.9 : 1; x.big = after ? lerp(1, 1.18, sit) : 1.18; x.swirl = seg(b, HIT + 0.08, HIT + 0.1); x.flat = after ? 0.55 : 0.9; x.puff = after ? 0.25 : 0.8; x.perk = 0; x.earR = after ? 0.5 * Math.sin(ta) * wob : 0; x.earL = after ? 0.5 * Math.sin(ta + 1) * wob : 0;
    this.g.position.set(px, py, z0); this.g.rotation.set(0, yw, 0); this.g.updateMatrix();
    // 腿：空中前后伸直；坐下时后腿朝前叉开、前爪搭在肚子前面；滑下去时前爪朝上扬
    const fl = air * (1 - sit), F = i => { const sg = i ? 1 : -1, hh = this.rig.rp[this.rig.i('hock' + (i ? 'R' : 'L'))], fly = V(hh.x - 0.09, hh.y + 0.08, hh.z), st = V(D.sit.foot[0], D.sit.foot[1] + 0.20 * seg(b, 0.76, 0.85), D.sit.foot[2] * sg + D.sit.mid); return { p: fly.lerp(st, sit), k: Math.max(air, sit), pit: lerp(-0.9, 1.25, sit) }; };
    const P = i => { const sg = i ? 1 : -1, h = this.rig.rp[this.rig.i('paw' + (i ? 'R' : 'L'))], fly = V(D.nose - D.tuck, h.y + 0.15, h.z * 1.05), st = V(D.sit.paw[0], D.sit.paw[1] + 0.012 * Math.sin(ta + i), D.sit.paw[2] * sg + D.sit.mid), up = V(D.sit.paw[0] + 0.02, D.sit.paw[1] + 0.25, D.sit.paw[2] * 1.5 * sg + D.sit.mid); return { p: h.clone().lerp(fly, air).lerp(st, sit).lerp(up, seg(b, 0.74, 0.84)), k: Math.max(0.6 * air, sit), pit: lerp(lerp(0, 0.5, air), -0.5, sit) + 0.9 * seg(b, 0.74, 0.84), yaw: 0, roll: 0 }; };
    const hy = Math.cos(ta) * 0.30 * wob, hp = after ? Math.sin(ta) * 0.16 * wob + 0.05 - 0.25 * Math.max(0, imp) + 0.35 * seg(b, 0.72, 0.9) : lerp(0, -0.35, seg(hitP, 0.5, 1)), hr = Math.sin(ta) * 0.30 * wob; Object.assign(this.k, { yaw: 0, pit: 0, roll: 0, body: 0 });
    this.pose({ walk: 0, ph: 0, u: 0, lean: lean + D.sit.lean * sit + 0.5 * seg(b, 0.72, 0.95), dy: D.sit.dy * sit, arch: lerp(0.06 * fl, -0.10, sit), lurch: Math.sin(ta + 0.8) * 0.10 * wob, yaw: hy, pit: hp, roll: hr, paws: [P(0), P(1)], feet: [F(0), F(1)], tail: 1 }); this.rig.flush(this.g.matrix); this.sm.set(1, 0, 0); this.setEyes(); this.g.visible = b < 0.995;
  }
}

// ---------- 桌布上的眼光斑、爪子影子、撞头的星星 ----------
function spotMesh() { // 目光：一圈暖金色的亮光加在桌布上。里头匀匀地亮，外沿一道更亮的软边，跟烛光的亮块分得开
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { K: { value: 0 }, S: { value: 0 } }, vertexShader: 'varying vec2 q; varying vec3 w; void main(){ q=position.xz; w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 q; varying vec3 w; uniform float K,S; void main(){ if(abs(w.x)>6.98||abs(w.z)>39.95) discard; float r=length(q), disc=smoothstep(1.,.62,r), ring=exp(-pow((r-.72)/.16,2.))*smoothstep(1.,.80,r), core=.80+.20*smoothstep(.1,.7,r); vec3 c=mix(vec3(.80,.55,.20),vec3(.98,.40,.09),S); gl_FragColor=vec4(c*(disc*core*.80+ring*.16)*K,K*(disc*.44+ring*.06)); }' });
  const o = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), m); o.renderOrder = 2; o.visible = false; o.name = 'gaze_spot'; return o;
}
function pawShadow() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { K: { value: 0 }, F: { value: 0.3 } }, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 q; uniform float K,F; float c(vec2 p,float r){ return length(p)-r; } float sm(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); } void main(){ float d=c(q*vec2(.92,1.),.50); d=sm(d,c(q-vec2(-.42,.36),.20),.08); d=sm(d,c(q-vec2(-.15,.52),.22),.08); d=sm(d,c(q-vec2(.15,.52),.22),.08); d=sm(d,c(q-vec2(.42,.36),.20),.08); gl_FragColor=vec4(.02,.03,.05,K*smoothstep(F,-F,d)); }' });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), m); o.renderOrder = 3; o.visible = false; o.name = 'paw_shadow'; return o;
}
function starGeo() { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + i * Math.PI / 5; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2 }); g.translate(0, 0, -0.08); return g; }

export async function makeCatsView(scene, tier = 'high', opt = {}) {
  const L = new GLTFLoader(), base = opt.base || new URL('../assets/cats/', import.meta.url).href, ids = opt.ids || ['orange', 'black'], view = {}, eyes = {}, spots = {}, shades = {};
  await Promise.all(ids.map(async id => { view[id] = new CatView(id, await L.loadAsync(`${base}${id}_${tier === 'low' ? 'low' : 'high'}.glb`), tier); }));
  for (const id of ids) { scene.add(view[id].g); eyes[id] = V(); scene.add(spots[id] = spotMesh()); if (opt.pawShadow) scene.add(shades[id] = pawShadow()); }
  const NS = 5, stars = new THREE.InstancedMesh(starGeo(), new THREE.MeshStandardMaterial({ color: '#ffd23c', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.1 }), NS * ids.length); stars.frustumCulled = false; stars.visible = false; stars.name = 'bonk_stars'; scene.add(stars);
  return { cats: view, stars, spots, shades,
    update(cats, dt, camera) {
      let any = false; cats.forEach((c, ci) => { const v = view[c.id], sp = spots[c.id], sh = shades[c.id]; if (!v) return; const lk = c.look || 0; eyes[c.id].set(c.side * (7.6 - 0.9 * lk), -0.5 + 2.6 * lk, c.z + c.dir * 1.2); v.update(c, dt, camera); v.lights(dt, camera, c);
        const on = c.bonk > 0 ? 0 : seg(lk, 0.6, 1) * (c.st === 'aim' || c.st === 'slap' ? 0.35 : 1); sp.visible = on > 0.01 && !!c.gaze; if (sp.visible) { const big = c.id === 'orange' ? 2.75 : 2.6; sp.position.set(c.gaze.x, 0.02, c.gaze.z); sp.scale.set(big, 1, big); sp.material.uniforms.K.value = on; sp.material.uniforms.S.value = clamp(c.sus || 0); }
        if (sh) { let k = 0, f = 0.3, g = 1.5; if (c.st === 'aim') { const h = c.aimK ?? ease(c.t / AIM); k = 0.62 * h; f = lerp(0.42, 0.14, h); g = lerp(1.5, 0.95, h); } else if (c.st === 'slap') { const s = (c.slapT >= 0 ? c.slapT : c.t) - FALL; k = 0.7 * (1 - seg(s, HOLD, HOLD + 0.2)); f = 0.10; g = 0.95; } sh.visible = k > 0.01; if (sh.visible) { sh.position.set(c.hit.x, (c.hit.y || 0) + 0.025, c.hit.z); sh.rotation.y = Math.atan2(c.hit.x - c.side * 8, c.hit.z - (c.z + c.dir * 1.2)); sh.scale.set(g, 1, g); sh.material.uniforms.K.value = k; sh.material.uniforms.F.value = f; } }
        if (c.bonk > HIT && c.bonk < 0.97) { any = true; const b = c.bonk, out = clamp((b - HIT) / 0.10), pop = seg(b, HIT, HIT + 0.03) * (1 - seg(b, 0.86, 0.97)), hd = v3.set(0, 0, 0).applyMatrix4(v.hm), hw = V(...v.D.eyes[0].c).add(v0.fromArray(v.D.eyes[1].c)).multiplyScalar(0.5).applyMatrix4(v.hm).applyMatrix4(v.g.matrix); void hd;
          for (let i = 0; i < NS; i++) { const a = v.t * 3.4 * c.side + i * Math.PI * 2 / NS, o = V(hw.x + c.side * 1.0 + Math.cos(a) * 1.75, hw.y + 1.95 + Math.sin(a * 2 + i) * 0.12, hw.z + Math.sin(a) * 1.75), an = (i + 0.5) / NS * Math.PI - Math.PI / 2, f = V(c.side * (0.3 + Math.cos(an) * 3.0 * out), 4.2 + Math.sin(an) * 2.6 * out + 0.6, c.z + (i % 2 ? 1 : -1) * 1.4 * out).lerp(o, ease((b - HIT - 0.03) / 0.13)), sz = 0.30 * pop * (1 + 0.6 * (1 - out)); q0.setFromAxisAngle(Y, v.t * 4 + i).multiply(q1.setFromAxisAngle(Z, v.t * 2.2 + i * 2)); stars.setMatrixAt(ci * NS + i, m0.compose(f, q0, v0.setScalar(sz))); } }
        else for (let i = 0; i < NS; i++) stars.setMatrixAt(ci * NS + i, m0.makeScale(0, 0, 0)); });
      stars.visible = any; stars.instanceMatrix.needsUpdate = true;
    },
    eye(id) { return eyes[id]; } }; // 固定的公式，不从骨头上读，重放才对得上
}
