import { pushCover } from './view_cats_push.js';
// 会动的东西的画面：老鼠夹、蒸笼盖、红汤里的浮块、麻球、茶杯、桃子和绸带、小旗、热气。
import { thinSurface } from './uber.js';
import * as THREE from 'three';
import { TABLE, START, SNAPS, LIDS, BALL, GOAL, PEACH, POT, LAYOUT, CUP } from './layout.js';
import { SNAP, LID, local } from './traps.js';
import { lite, levels, canvas, silkTex, Silk, tasselGeo, peanutTex, peanutGeo, boardTex, ironTex, trapIron, boardGeo } from './vessels.js';
import { foodKin } from './assets.js';
import { solidMat, fallingStage } from './stage.js'; import { hookMat } from './lod.js';
import { WIN } from './game.js';
import { returnLid } from './cam.js';
import { mousePose, JAW } from './view_mouse.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, sh = o => { o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); return o; };
const mesh = (g, m, p) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); o.castShadow = o.receiveShadow = true; return o; };

// 藕片是翘着的，翘起来那头底下是空的，还露出一根根孔壁：把底面往下拉进汤里。只改画面，上面踩的高度不动
function sink(src) {
  const g = src.clone(), P = src.attributes.position, N = src.attributes.normal, p = new Float32Array(P.count * 3), M = [0, 0, 0, 0, 0, 0], V = [0, 0, 0]; // 上面那一面拟合成一块斜的平面 y = a·x + b·z + c
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); p.set([x, y, z], i * 3); if (N.getY(i) < 0.8) continue; M[0] += x * x; M[1] += x * z; M[2] += x; M[3] += z * z; M[4] += z; M[5]++; V[0] += x * y; V[1] += z * y; V[2] += y; }
  const [a, b, c] = new THREE.Vector3(...V).applyMatrix3(new THREE.Matrix3().set(M[0], M[1], M[2], M[1], M[3], M[4], M[2], M[4], M[5]).invert()).toArray(), dep = i => a * P.getX(i) + b * P.getZ(i) + c - P.getY(i); let s = 0, n = 0; for (let i = 0; i < P.count; i++) if (N.getY(i) < -0.8) { s += dep(i); n++; }
  const th = s / n, R = Math.max(...p), q = new Float32Array(P.count * 3), I = src.index, mv = new Uint8Array(P.count); for (let i = 0; i < P.count; i++) mv[i] = dep(i) > th * 0.6 ? 1 : 0; for (let i = 0; i < I.count; i += 3) { const T = [0, 1, 2].map(k => I.getX(i + k)); if (T.some(k => mv[k] === 1)) for (const k of T) if (!mv[k]) mv[k] = 2; }
  for (let i = 0; i < P.count; i++) { let x = N.getX(i), y = N.getY(i), z = N.getZ(i); if (mv[i] === 2) y = Math.min(y, 0.25 * Math.hypot(x, z)); if (mv[i] === 1) { p[i * 3 + 1] -= 0.2; y = 0; const X = P.getX(i), Z = P.getZ(i), r = Math.hypot(X, Z); if (r > 0.84 * R || Math.hypot(x, z) < 0.5) { x = X / r + x * 0.25; z = Z / r + z * 0.25; } } const l = Math.hypot(x, y, z) || 1; q.set([x / l, y / l, z / l], i * 3); } g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeBoundingBox(); g.computeBoundingSphere(); g.userData.cut = [new THREE.Vector4(a, b, c, th), R]; return g;
}
// 往下拉出来的侧面把原来的贴图拉成一道道竖纹，像木头：侧面不用贴图，按离切面多深现算一层藕皮（奶白、一点浅褐斑、挨着汤的地方染红）
const lotus = foodKin.add({
  vs: ['varying vec3 vCut; varying float vCutY;', 'vCut = position; vCutY = ( modelMatrix * vec4( position, 1. ) ).y;'],
  fs: `varying vec3 vCut; varying float vCutY; uniform vec4 uCut; uniform float uCutR, uBroth;
float cutH( vec3 p ) { p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float cutN( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f ); return mix( mix( mix( cutH( i ), cutH( i + vec3( 1, 0, 0 ) ), f.x ), mix( cutH( i + vec3( 0, 1, 0 ) ), cutH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( cutH( i + vec3( 0, 0, 1 ) ), cutH( i + vec3( 1, 0, 1 ) ), f.x ), mix( cutH( i + vec3( 0, 1, 1 ) ), cutH( i + vec3( 1 ) ), f.x ), f.y ), f.z ); }`,
  map: `{ float d = uCut.x * vCut.x + uCut.y * vCut.z + uCut.z - vCut.y; cutK = smoothstep( .14, .42, d / uCut.w ); float cutO = smoothstep( .8, .88, length( vCut.xz ) / uCutR );
  float n = cutN( vCut * vec3( 9., 16., 9. ) ) * .6 + cutN( vCut * vec3( 26., 40., 26. ) ) * .4, s = smoothstep( .66, .8, cutN( vCut * vec3( 34., 60., 34. ) + 7. ) ); vec3 c = mix( vec3( .64, .47, .29 ), vec3( .84, .70, .49 ), smoothstep( .25, .75, n ) ); c = mix( c, vec3( .42, .25, .12 ), s * .35 );
  c = mix( c, c * vec3( .92, .34, .16 ), ( 1. - smoothstep( .015, .1 + .05 * n, vCutY - uBroth ) ) * .75 ); c *= mix( mix( .8, .3, smoothstep( .3, 2.4, d / uCut.w ) ), 1., cutO ); diffuseColor.rgb = mix( diffuseColor.rgb, c, cutK ); }`,
  rough: 'texelRoughness.r = mix( texelRoughness.r, 1., cutK ); roughnessFactor = mix( roughnessFactor, .5, cutK );'
});
function skin(m0, [cut, R]) {
  const m = m0.clone(), on = m.onBeforeCompile, u = { uCut: { value: cut }, uCutR: { value: R }, uBroth: { value: POT.broth } };
  m.userData.kin |= lotus;
  m.onBeforeCompile = (q, r) => { on.call(m, q, r); Object.assign(q.uniforms, u); };
  return m;
}
const RIB = { W: 0.4, L: 3.16, lay: 0.55, n: 30, z: GOAL.dish * 0.985, y: 0.075 }; // 绸带：多宽、垂下来多长、压在盘子上多长、几个节点、在离盘心多远的地方翻过边、比盘面高多少
export class TrapsView {
  constructor(scene, A, S, lights) {
    this.tip = new THREE.Vector3(); this.center = new THREE.Vector3();
    this.seat = new THREE.Vector3(); this.offset = new THREE.Vector3();
    this.lights = lights;
    this.scene = scene; this.S = S; const { M } = S, root = this.root = new THREE.Group(); scene.add(root); this.dyn = o => { lights.add(o); return o; };
    // 花生：老鼠夹和盖子底下的饵
    const low = S.G.low, nutM = A.foodMat(peanutTex(low), { si: 0.55, cc: 0, sss: [0.42, 0.28, 0.14, 0.6], amb: [1.5, 1.35, 1.15] }, low ? 'low' : 'high'), nutG = low ? peanutGeo(true) : lite(levels([peanutGeo(false), peanutGeo(true)], 0.6, [0.10]), () => peanutGeo(true)); hookMat(nutM);
    // 老鼠夹：旧木板、两卷弹簧、弓、压弓的细杆、带锈的踏板、花生。hold 压着弓的细杆，合上的时候弹开
    const wood = new THREE.MeshStandardMaterial({ ...boardTex(low), roughness: 1 }), iT = ironTex(), iron = new THREE.MeshStandardMaterial({ ...iT, metalnessMap: iT.roughnessMap, metalness: 1, roughness: 1, color: new THREE.Color(1.25, 1.25, 1.25), envMapIntensity: 1.8 }), two = f => low ? f(true) : lite(levels([f(false), f(true)], 1, [0.13]), () => f(true)) /* 离开几步就换成省面的那份 */, W = Object.fromEntries(['fix', 'bow', 'bar', 'ped'].map(k => [k, two(q => trapIron(q, SNAP.w, SNAP.l)[k])])), bG = two(q => boardGeo(q, SNAP.w, SNAP.l)); wood.normalScale.set(1, -1); iron.normalScale.set(1, -1); const tin = iron.clone(); tin.color.setRGB(0.62, 0.58, 0.52); tin.envMapIntensity = 1; hookMat(iron); hookMat(tin); hookMat(wood); // 踏板暗一点，别像镜子。远处自动换粗的
    this.snaps = SNAPS.map((s, i) => { const o = new THREE.Group(); o.position.set(s.x, 0, s.z); o.rotation.y = s.yaw || 0; const fix = mesh(W.fix, iron); o.add(mesh(bG, wood), fix); const bow = new THREE.Group(); bow.position.y = JAW.axis; bow.add(mesh(W.bow, iron, [0, -JAW.drop, 0])); const hold = new THREE.Group(); hold.position.set(0, 0.15, -SNAP.l + 0.07); hold.add(mesh(W.bar, iron)); const ped = new THREE.Group(); ped.position.set(0, 0.112, 0.17); { const p = mesh(W.ped, tin); p.position.z = 0.15; ped.add(p); } const nut = mesh(nutG, nutM, [0.01, 0.225, 0.315]); nut.rotation.order = 'YXZ'; nut.rotation.set(0, .4 + i * .31, Math.PI / 2); o.add(bow, hold, ped, nut); root.add(o); this.dyn(o); return { o, bow, nut, hold, ped, fix }; });
    // 盖子：一边靠地，一边被筷子撑着；底下三颗花生
    this.lids = LIDS.map(l => { const hinge = new THREE.Group(); hinge.position.set(l.x - l.side * l.R, 0, l.z); const lid = A.get('steamertop'); lid.position.set(l.side * l.R, 0, 0); lid.rotation.y = l.z; lid.scale.setScalar(l.R); hinge.add(lid); root.add(hinge); const H = 2 * l.R * Math.sin(LID.tilt), st = mesh(new THREE.CylinderGeometry(0.035, 0.05, H + 0.1, 10), M.lacq); st.geometry.translate(0, (H + 0.1) / 2, 0); st.position.set(l.x + l.side * (2 * l.R * Math.cos(LID.tilt) - l.R - 0.05), 0, l.z); root.add(st); for (const [a, b, c] of [[0.05, 0.1, 0.4], [-0.25, -0.12, 1.7], [0.2, -0.28, 2.6]]) { const n = mesh(nutG, nutM, [l.x + a, 0.108, l.z + b]); n.rotation.set(c * 2, c, Math.PI / 2, 'YXZ'); root.add(n); lights.stat.push(n); } this.dyn(hinge); this.dyn(st); return { hinge, st }; });
    // 红汤里的浮块
    this.plats = S.plats = []; // 位置由 world.plats 给
    this.A = A; this.rollQ = new THREE.Quaternion(); this.ball = new THREE.Group(); lights.ball = this.ball; { const b = A.get('sesameball'), s = BALL.r * 2, box = new THREE.Box3().setFromObject(b), h = box.max.y - box.min.y; b.scale.set(s, s / h, s); b.position.y = -BALL.r; b.traverse(m => { if (m.isMesh) m.material = solidMat(m.material); }); this.ballIn = new THREE.Group(); this.ballIn.add(b); this.ball.add(this.ballIn); this.ball.rotation.order = 'YXZ'; root.add(this.ball); this.dyn(this.ball); }
    // 倒扣的茶杯：和桌上的大茶碗一样的象牙白釉
    { const o = this.cup = new THREE.Group(), c = A.get('teacup'); lights.cup = o; c.children[0].material = S.ivory; c.scale.set(CUP.r, CUP.h / A.infoOf('teacup').hr, CUP.r); c.rotation.x = Math.PI; c.position.y = CUP.h; o.add(c); root.add(o); this.dyn(o); }
    // 桃子、光、绸带
    { const o = this.peach = new THREE.Group(), p = A.get('peachbun'); p.scale.setScalar(PEACH.s); o.add(p);
      // 存下模型原本的底心、尖点。旋转绕桃心，变小也不偏心。
      const geo = p.children[0].geometry, a = geo.attributes.position;
      let top = 0; for (let i = 1; i < a.count; i++) if (a.getY(i) > a.getY(top)) top = i;
      this.peak = new THREE.Vector3().fromBufferAttribute(a, top).multiplyScalar(PEACH.s);
      this.half = this.peak.y * .5; root.add(o); this.dyn(o); p.traverse(m => { if (m.isMesh) { m.material = solidMat(m.material); m.material.color.set('#ffa894'); m.material.emissive.set('#ff9480'); m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = 0.16; } });
      const gl = canvas(256, 256, x => { const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,214,150,.85)'); g.addColorStop(0.3, 'rgba(255,180,110,.32)'); g.addColorStop(1, 'rgba(255,160,90,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }); this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gl, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); this.glow.scale.set(8, 11, 1); this.glow.position.set(GOAL.x, GOAL.h + GOAL.pile * 0.62, GOAL.z - 1.4); root.add(this.glow);
      const cg = new THREE.CylinderGeometry(0.8, 2.7, 11, 40, 1, true), cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float y; varying vec3 n,v; void main(){ y=uv.y; vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-p.xyz; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float y; varying vec3 n,v; void main(){ float f=abs(dot(normalize(n),normalize(v))); gl_FragColor=vec4(vec3(1.,.8,.5)*.16*pow(f,1.5)*smoothstep(0.,.35,y)*mix(.4,1.,y),1.); }' }); this.beam = new THREE.Mesh(cg, cm); this.beam.position.set(GOAL.x, GOAL.h + 5.2, GOAL.z); root.add(this.beam);
      // 绸带：从寿桃塔底下穿出来，搭过盘子边垂下来。平时轻轻飘；老鼠一拉就绷直，桃子滚下来以后整条滑下来，落在桌布上
      const t = silkTex(S.G.low), rm = this.ribM = new THREE.MeshPhysicalMaterial({ ...t, metalnessMap: t.roughnessMap, metalness: 1, roughness: 1, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color('#ff7a5c'), side: THREE.DoubleSide, emissive: '#ff5a48', emissiveMap: t.map, emissiveIntensity: 0.16, vertexColors: true }); rm.normalScale.set(0.7, -0.7); this.silk = new Silk(S.G.low, RIB.lay + RIB.L, RIB.W); this.rib = mesh(this.silk.g, rm); this.rib.frustumCulled = false; root.add(this.rib); this.dyn(this.rib);
      const tg = tasselGeo(S.G.low).scale(0.8, 0.8, 0.8), tm = new THREE.MeshStandardMaterial({ color: '#e0a848', roughness: 0.42, metalness: 0.35 }); this.tas = [0, 1].map(() => { const o = mesh(tg, tm); root.add(o); this.dyn(o); return o; }); this.ribP = Array.from({ length: RIB.n }, () => [0, 0, 0]); this.ribV = null; this.pull = 0; if (!S.G.low) S.slims.push(() => { this.rib.geometry.dispose(); this.silk = new Silk(true, RIB.lay + RIB.L, RIB.W); this.rib.geometry = this.silk.g; const g = tasselGeo(true).scale(0.8, 0.8, 0.8); tg.dispose(); for (const o of this.tas) o.geometry = g; }); }
    this.flagRay = new THREE.Vector3(); this.flagPoint = new THREE.Vector3();
    this.flags = new THREE.Group(); root.add(this.flags); this.steam();
  }
  bindPlats(world, key) { if (!this.plats.length) for (const p of world.plats) { const o = this.A.get(p.k); if (p.k === 'lotus') { const l = o.children[0]; l.geometry = this.sunk ??= sink(l.geometry); l.material = this.skin ??= skin(l.material, this.sunk.userData.cut); } o.scale.setScalar(p.s); o.rotation.y = p.yaw * Math.PI / 180; this.root.add(o); this.dyn(o); this.plats.push(o); } this.world = world; this.S.soup?.bind(world); void key; }
  // 小旗：上次输在哪，插一面，写第几次。走得最远的那次，桌布上绣一条细金线：「最远 63%」
  setFlags(list, best = 0, at = null) {
    this.flags.clear(); this.flagT ||= new Map(); const stick = this.stickG ||= new THREE.CylinderGeometry(0.016, 0.011, 0.78, 6).translate(0, 0.39, 0), pm = this.pickM ||= new THREE.MeshStandardMaterial({ color: '#e2c088', roughness: 0.8 }), fg = this.flagG ||= (() => { const g = new THREE.PlaneGeometry(0.46, 0.3, 10, 1).translate(0.235, 0.61, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11) * 0.03); g.computeVertexNormals(); return g; })();
    const face = n => { if (!this.flagT.has(n)) { const t = canvas(192, 126, (x, W, H) => { x.fillStyle = '#c8281c'; x.fillRect(0, 0, W, H); x.strokeStyle = '#f3d27a'; x.lineWidth = 9; x.strokeRect(4, 4, W - 8, H - 8); x.fillStyle = '#fff3d6'; x.font = `700 ${n > 99 ? 70 : 88}px Georgia, serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), W / 2, H / 2 + 4); }); this.flagT.set(n, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.7, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.22 })); } return this.flagT.get(n); };
    for (const [n, m] of this.flagT) if (!list.some(f => f.n === n)) { m.map.dispose(); m.dispose(); this.flagT.delete(n); }
    for (const f of list) { const o = new THREE.Group(); o.add(new THREE.Mesh(stick, pm), new THREE.Mesh(fg, face(f.n))); o.scale.setScalar(0.5); o.position.set(f.x, f.y || 0, f.z); o.rotation.set(0.06 * Math.sin(f.n * 2.3), (f.n * 0.37) % 0.7 - 0.35, 0.08 * Math.sin(f.n * 1.7)); o.traverse(m => { if (m.isMesh) m.receiveShadow = true; }); this.flags.add(o); }
    this.setBest(best, at);
    this.flags.children.forEach(o => this.plant(o, .26));
    if (this.bestL) this.plant(this.bestL, .42);
  }
  // 纸幅保持原进度，留够旗面和竹签的宽度。两侧都挤满了就只留金线。
  plant(o, pad) {
    const p = o.position, z = p.z;
    const clear = (x, z) => Math.abs(x) + pad < TABLE.x
      && !SNAPS.some(s => { const [dx, dz] = local(s, x, z); return Math.abs(dx) < SNAP.w + pad && Math.abs(dz) < SNAP.l + pad; })
      && !LIDS.some(l => Math.hypot(x - l.x, z - l.z) < l.R + pad)
      && Math.hypot(x - GOAL.x, z - GOAL.z) > GOAL.dish + pad;
    if (!clear(p.x, z)) {
      for (let n = 1; n <= 20; n++) for (const side of [-1, 1]) {
        const x = p.x + n * side * .09;
        if (clear(x, z) && [-pad, 0, pad].every(dx => this.world.topAt(x + dx, z) < .05)) {
          p.set(x, 0, z); return;
        }
      }
      // 窄巷里两旁都是笼子，编号小旗移到同一只盖的外沿。
      if (o !== this.bestL) for (const side of [1, -1]) for (let n = 1; n <= 15; n++) {
        const q = z + n * side * .1;
        if (clear(p.x, q) && this.world.topAt(p.x, q) < .05) { p.set(p.x, 0, q); return; }
      }
      o.userData.blocked = true;
    }
  }
  setBest(best, at) {
    const key = [best, at].join(); if (this.bestV === key) return; this.bestV = key; if (this.bestO) { this.root.remove(this.bestO); this.bestO.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); } }); this.bestO = this.bestL = null; } if (!(best > 3 && best < 100)) return;
    const z = START.z - best / 100 * (START.z - GOAL.z - 1), o = this.bestO = new THREE.Group(), w = this.world, M = (t, k) => thinSurface(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.45, metalness: 0.25, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: k, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const th = canvas(64, 16, (x, W, H) => { x.clearRect(0, 0, W, H); x.lineCap = 'round'; for (const [c, y, l] of [['#8a5a14', 9.5, 7], ['#f0c452', 8, 6], ['#fff0b4', 6.6, 1.6]]) { x.strokeStyle = c; x.lineWidth = l; x.beginPath(); x.moveTo(8, y); x.lineTo(W - 12, y); x.stroke(); } }); th.wrapS = THREE.RepeatWrapping; th.repeat.set(32, 1);
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(TABLE.x * 2 - 0.9, 0.11).rotateX(-Math.PI / 2), M(th, 0.6)); ln.position.set(0, 0.006, z);
    const tx = canvas(768, 192, (x, W, H) => { x.fillStyle = '#f6e6bd'; x.fillRect(0, 0, W, H); x.strokeStyle = '#b3231a'; x.lineWidth = 10; x.strokeRect(9, 9, W - 18, H - 18); x.textBaseline = 'middle'; x.textAlign = 'left'; const P = [['最远', '700 100px "Songti SC", "STSong", "Noto Serif SC", serif', '#a81c14'], ['Farthest', 'italic 600 62px Georgia, serif', '#7a4a1c'], [best + '%', '700 104px Georgia, serif', '#a81c14']], g = 26, wd = P.map(([s, f]) => { x.font = f; return x.measureText(s).width; }); let X = (W - wd[0] - wd[1] - wd[2] - g * 2) / 2; P.forEach(([s, f, c], i) => { x.font = f; x.fillStyle = c; x.fillText(s, X, H / 2 + 5); X += wd[i] + g; }); });
    // 小纸幅像终点线一样，横在上次自己跑到最远的地方，两根竹签撑着，老鼠从底下跑过去就是破记录
    let [bx, by, yaw] = at || [0, 0, 0]; yaw = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -0.7, 0.7); bx = clamp(bx, 0.9 - TABLE.x, TABLE.x - 0.9); by = clamp(by, 0, 4.5); if (Math.hypot(bx - POT.x, z - POT.z) < POT.R - 0.3) by = POT.broth + 0.1;
    const lb = new THREE.Group(), pg = new THREE.PlaneGeometry(1.5, 0.375, 12, 1), pp = pg.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.05 * Math.cos(pp.getX(i) * 2)); pg.computeVertexNormals(); const pm = new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.2 }); lb.add(new THREE.Mesh(pg, pm)); lb.children[0].position.y = 1.5; for (const k of [-0.72, 0.72]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 2.7, 6).translate(k, 0.42, 0.02), new THREE.MeshStandardMaterial({ color: '#e2c088', roughness: 0.8, map: null })); lb.add(s); } lb.position.set(bx, by, z); lb.rotation.y = yaw; lb.scale.setScalar(0.5); this.bestL = lb; lb.traverse(m => { if (m.isMesh) m.receiveShadow = true; }); ln.receiveShadow = true; ln.renderOrder = 1; o.add(ln, lb); this.root.add(o);
  }
  steam() {
    const map = canvas(128, 128, x => { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = (i * 7 % 34), X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, R = 12 + i * 5 % 17, g = x.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, 'rgba(255,255,255,.13)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); } });
    this.puffs = []; const add = (x, y, z, n, w, h, o, s) => { for (let i = 0; i < n; i++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, opacity: 0, rotation: i * 1.9 })); this.root.add(p); this.puffs.push({ p, x, y, z, k: i / n, w, h, o, s, a: i * 2.399 }); } };
    add(POT.x, POT.chim.h, POT.z, 7, 0.3, 3.4, 0.3, 1.5); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.7; add(POT.x + Math.cos(a) * 3, POT.broth, POT.z + Math.sin(a) * 3, 3, 1.3, 1.5, 0.16, 1.5); }
    const st = LAYOUT.vessels.filter(v => v.t === 'steamer' || v.t === 'bowl' && v.soup).filter((_, i) => i % 3 === 0).slice(0, 16); for (const v of st) add(v.x, v.y + 0.6, v.z, 2, v.r * 0.4, 1.1, 0.16, v.r * 1.1);
    const eg = new THREE.BufferGeometry(), N = 16; this.em = new Float32Array(N * 3); this.emc = new Float32Array(N * 3); eg.setAttribute('position', new THREE.BufferAttribute(this.em, 3)); eg.setAttribute('color', new THREE.BufferAttribute(this.emc, 3)); this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: '#ff8a30', vertexColors: true, size: 0.034, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); this.embers.frustumCulled = false; this.root.add(this.embers);
  }

  // 按游戏原来的离塔、回弹和接稳时刻走两段弧。只挪显示模型，判定点不动。
  carry(g, mv) {
    const o = this.peach, p = this.center, h = this.half, w = g.win || g.haul, t = g.finish ? WIN.stop : w?.t || 0;
    let scale = 1, pitch = 0, yaw = .3, roll = 0;
    const top = GOAL.h + GOAL.pile + h;
    p.set(GOAL.x, top, GOAL.z);
    if (t > WIN.tug && w) {
      const dx = (w.x - GOAL.x) / WIN.back, dz = (w.z - GOAL.z) / WIN.back;
      const u = clamp((t - WIN.tug) / (WIN.hop - WIN.tug)), v = clamp((t - WIN.hop) / (WIN.land - WIN.hop));
      const bounce = 5.98, rim = 2.10;
      const r = rim * u * (1.84 - .84 * u) + 1.65 * v * (1 - v);
      p.set(GOAL.x + dx * r, top + (bounce - top) * u * u + 1.53 * u * (1 - u), GOAL.z + dz * r);
      // 结尾全景留大桃。切回鼠背追逐机位后让出前路和爪影。
      scale = g.haul ? .14 - .035 * g.m.duck : 1 - .42 * ease(v);
      pitch = 2 * Math.PI * (u * u + v);
      yaw += (Math.atan2(dx, dz) - yaw) * ease(u);
      if (v > 0) {
        const lift = ease((t - WIN.land + .22) / .22), m = g.m;
        this.seat.set(m.x, m.y + .60, m.z);
        if (mv) this.seat.lerp(mv.crown, lift);
        p.x += (this.seat.x - GOAL.x - dx * rim) * v;
        p.z += (this.seat.z - GOAL.z - dz * rim) * v;
        p.y = bounce + (this.seat.y + scale * h - bounce) * v + 8.42 * v * (1 - v);
        yaw += (.35 - yaw) * ease(v);
      }
      if (t >= WIN.land) {
        const sway = .045 * ease((t - WIN.land) * 5);
        // 停稳抬眼时，沿头顶支点把叶子略向后仰。晃动也留出完整的眼睛。
        const steady = ease((t - WIN.stop) / .65), lean = .072 * steady;
        pitch = Math.sin(g.t * 9) * sway * (1 - .55 * steady) - lean;
        roll = Math.sin(g.t * 7) * sway;
        p.z -= Math.sin(lean) * h * scale; p.y += (Math.cos(lean) - 1) * h * scale;
      }
    }
    if (g.finish) {
      scale = .14 + .13 * ease((g.finish.t || 0) / .65);
      const m = g.m;
      this.seat.set(m.x, m.y + .60, m.z);
      if (mv) this.seat.copy(mv.crown);
      p.copy(this.seat); p.y += h * scale;
    }
    o.rotation.set(pitch, yaw, roll, 'YXZ');
    o.scale.setScalar(scale);
    o.position.copy(p).sub(this.offset.set(0, h * scale, 0).applyQuaternion(o.quaternion));
    this.tip.copy(this.peak).multiplyScalar(scale).applyQuaternion(o.quaternion).add(o.position);
  }
  // 跑动时杯沿随着两脚轻轻摇。甩杯先提过耳朵，再斜滑到绸带的另一边。
  cover(g, mv) {
    const c = g.cup, m = g.m, w = g.win, o = this.cup;
    if (!w) this.thrown = false;
    if (m.cup) {
      const up = mv ? ease(mv.tailOut * 1.9) : +!!(m.air || m.speed >= .12);
      const bob = Math.sin(m.phase * Math.PI * 2);
      o.position.set(m.x, m.y + .001 + up * (.098 + Math.abs(bob) * .03), m.z);
      o.rotation.set(0, m.yaw, bob * .05 * up);
    } else if (w && this.thrown) {
      const t = w.t, side = -this.silkSide, u = 1 - (1 - clamp(t / .54)) ** 3;
      const x = ease(t / .18) * .81 + ease((t - .1) / .45) * .74;
      const y = .68 * ease(t / .104) * (1 - ease((t - .124) / .20)) + .055 * Math.sin(clamp((t - .33) / .11) * Math.PI);
      const floor = g.tray?.height(w.x0 + side*x, w.z0 + .38*u) || 0;
      o.position.set(w.x0 + side * x, .001 + y + this.cupStart * (1 - ease(t / .09)) + floor*ease(t/.42), w.z0 + .38 * u);
      o.rotation.set(0, c.yaw + side * u * .98, -side * Math.sin(Math.PI * clamp(t / .32)) * .29, 'YXZ');
    } else {
      o.position.set(c.x, .001 + c.y, c.z); o.rotation.set(0, c.yaw, 0);
    }
  }
  step(g, dt) {
    const mv = mousePose(g), w = g.win;
    if (this.lastGame !== g) {
      this.lastGame = g; this.hadCup = this.thrown = false; this.silkSide = 1;
      // 初次重置在预画之前。连跑和单跑的垫脚笼先随桌面预热，仍等返程陷阱启用才显示。
      if (g.escape || g.log.trip) this.falling ??= fallingStage(this.S, this.A, this.lights);
    }
    const traps = g.traps;
    traps.snaps.forEach((s, i) => {
      const v = this.snaps[i];
      if (s.t < 0 && !s.arm) v.delay = 0;
      else if (!v.delay) v.delay = s.arm;
    });
    // 逐步累加实走距离。拐弯时只换滚动轴，不能把球上所有芝麻一齐掉头。
    const b = traps.ball;
    if (b.st === 'top' || b.st === 'loose') {
      this.ballIn.quaternion.identity();
    } else if (b.d > this.rolled) {
      const axis = this.offset.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
      this.ballIn.quaternion.premultiply(this.rollQ.setFromAxisAngle(axis, (b.d - this.rolled) / (b.r || BALL.r)));
    }
    this.rolled = b.d;
    if (w && this.hadCup) { this.thrown = true; this.cupStart = Math.max(0, this.cup.position.y - .001); }
    this.hadCup = g.m.cup;
    this.pull = w ? clamp(w.t / WIN.tug) : 0; this.dt = dt;
    this.cover(g, mv); pushCover(g, this.cup); this.carry(g, mv);
    if (!w && g.m.z < GOAL.z + 3) this.chooseSide();
    this.tug(g, dt, mv);
  }
  // 以杯肩的包络约束下端的各个节点。提前选定从哪边掠过，以免越过杯心时突然翻面。
  chooseSide() {
    const p = this.cup.position, x = p.x - GOAL.x;
    if (Math.hypot(x, p.z - GOAL.z - RIB.z - .10) > .83) this.silkSide = x > .20 ? -1 : 1;
  }
  skirt(g) {
    const o = this.cup.position, x = o.x - GOAL.x, z = o.z - (GOAL.z + RIB.z + .10);
    if (!g.win) this.chooseSide();
    if (Math.abs(x) > 1.15 || Math.abs(z) > 1.15) return;
    const side = this.silkSide, top = o.y + CUP.h, reach = clamp(1.07 - Math.hypot(x, z));
    for (const p of this.ribP) {
      if (p[1] > top + .91) continue;
      const y = p[1] - top, across = p[2] - o.z;
      const r = .684 * ease((.91 - y) / .78);
      if (Math.abs(across) < r) {
        const gap = Math.sqrt(r * r - across * across) - (p[0] - o.x) * side;
        if (gap > 0) p[0] += side * gap * ease(reach / .34);
      }
    }
  }
  // 绸带平时的样子：u 从 0（塔底下）到 1（下端）。t 秒
  hang(t, g) { const n = RIB.n, L = RIB.lay + RIB.L, y1 = GOAL.h + RIB.y, z1 = GOAL.z + RIB.z, c = 0.09; for (let i = 0; i < n; i++) { const p = this.ribP[i], s = i / (n - 1) * L - RIB.lay; if (s < 0) { p[0] = GOAL.x + 0.03 * Math.sin(s * 9); p[1] = y1 + 0.018 * Math.sin(s * 13) ** 2; p[2] = z1 + s; continue; } const a = Math.min(Math.PI / 2, s / c), r = Math.max(0, s - c * Math.PI / 2), u = r / RIB.L; p[0] = GOAL.x + 0.13 * u * u * Math.sin(t * 1.55 - u * 4.2) + 0.045 * u * Math.sin(t * 2.7 - u * 9 + 1) + 0.05 * u; p[1] = y1 - c + c * Math.cos(a) - r * (1 - 0.012 * u); p[2] = z1 + c * Math.sin(a) + 0.05 * Math.sin(u * 3) + 0.11 * u * u * Math.sin(t * 1.2 - u * 3.4 + 0.8) + 0.03 * u * Math.sin(t * 3.3 - u * 10); } if (g) this.skirt(g); return this.ribP; }
  // 拉绸带：节点一个个受重力、拉着不许变长。老鼠嘴里咬着下端；桃子滚下来以后上端松开
  tug(g, dt, mv) {
    const w = g.win; if (!w) { this.ribV = null; return; } const n = RIB.n, P = this.ribP; if (!this.ribV) { this.hang(g.t, g); this.ribV = P.map(p => [...p]); this.ribE = [...P[n - 1]]; } const O = this.ribV, L = (RIB.lay + RIB.L) / (n - 1), m = g.m, k = clamp((w.t - .048) / .123), s = k * k * (3 - 2 * k), fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), E = this.ribE, hold = w.t < WIN.tug + .015, H = mv ? mv.mouth.toArray() : [m.x + fx * 0.25, m.y + 0.33, m.z + fz * 0.25], top0 = w.t < WIN.tug - 0.05, y1 = GOAL.h + RIB.y;
    for (let i = 0; i < n; i++) { const p = P[i], o = O[i]; for (let a = 0; a < 3; a++) { const v = Math.max(-.115, Math.min(.115, (p[a] - o[a]) * (a === 1 ? 0.985 : 0.97))); o[a] = p[a]; p[a] += v; } p[1] -= 15 * dt * dt; if (!hold) p[0] += Math.sin(i * 0.9 + w.t * 7) * 0.0006; }
    for (let q = 0; q < 14; q++) { if (top0) { P[0][0] = GOAL.x; P[0][1] = y1; P[0][2] = GOAL.z + RIB.z - RIB.lay + 0.16 * s; } if (hold) for (let a = 0; a < 3; a++) P[n - 1][a] = E[a] + (H[a] - E[a]) * s; for (let i = 0; i < n - 1; i++) { const a = P[i], b = P[i + 1], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1e-6, e = (l - L) / l * 0.5; if (l < L && (l > L * 0.75 || !hold && a[1] < 0.13)) continue; a[0] += x * e; a[1] += y * e; a[2] += z * e; b[0] -= x * e; b[1] -= y * e; b[2] -= z * e; }
      for (let i = 0; i < n; i++) { const p = P[i], r = Math.hypot(p[0] - GOAL.x, p[2] - GOAL.z); if (r < RIB.z + 0.05 && p[1] < y1 && p[1] > y1 - 0.45) { if (p[1] > y1 - 0.16) p[1] = y1; else { const f = (RIB.z + 0.05) / (r || 1); p[0] = GOAL.x + (p[0] - GOAL.x) * f; p[2] = GOAL.z + (p[2] - GOAL.z) * f; } } const lay = 0.028 + (hold ? 0 : 0.085 * (1 - i / n)); if (p[1] < lay) { p[1] = lay; if (!hold && !q) { const v = i / (n - 1), a = v * 3.4 * Math.PI + 0.5, tx = w.x + 0.12 + 0.44 * Math.sin(a), tz = w.z - 0.30 - 0.62 * (1 - v) + 0.05 * Math.cos(a * 2), e = Math.min(1, dt * 7); p[0] += (tx - p[0]) * e; p[2] += (tz - p[2]) * e; } O[i][0] = p[0] - (p[0] - O[i][0]) * 0.4; O[i][2] = p[2] - (p[2] - O[i][2]) * 0.4; O[i][1] = p[1]; } } }
    // 最后一次长度约束后重钉唇线，燕尾收成一束。滑杯离开前继续绕肩。
    if (this.thrown && w.t < .145) this.skirt(g);
    if (hold) {
      for (let a = 0; a < 3; a++) P[n - 1][a] = E[a] + (H[a] - E[a]) * s;
      // 先从唇缝向外走，绕过鼻尖再往上。让上游节点分担转弯，免得收束处折进脑门。
      if (mv) {
        const x = H[0] - mv.crown.x, z = H[2] - mv.crown.z, r = Math.hypot(x, z) || 1;
        const grip = ease((w.t - .098) / .081);
        for (let j = 1; j <= 6; j++) {
          const p = P[n - 1 - j], bend = j === 1 ? .098 : .129;
          const a = grip * (1 - ease((j - 3) / 4));
          p[0] += (H[0] + bend * x / r - p[0]) * a;
          p[1] += (H[1] + L * j - .052 - p[1]) * a;
          p[2] += (H[2] + bend * z / r - p[2]) * a;
        }
      }
    }
  }
  // 旗收起时仍是实物。失手或结尾不立旗，避开鼠身、机关和远处的桃尖。
  shy(o, g, cam, y, dt) {
    const p = o.position, m = g.m, c = cam.position, T = g.traps;
    const point = this.flagPoint.copy(p); point.y += y;
    const d = point.distanceTo(c), size = o === this.bestL ? .4 : .24;
    const ray = this.flagRay.copy(point).sub(c).normalize();
    const overlaps = (x, y, z, r) => {
      const dx = x - c.x, dy = y - c.y, dz = z - c.z, u = dx * ray.x + dy * ray.y + dz * ray.z;
      if (u <= 0) return false;
      const margin = r + size * u / d;
      return dx * dx + dy * dy + dz * dz - u * u < margin * margin;
    };
    const blocked = o.userData.blocked || g.over || g.win || d < 5
      || overlaps(m.x, m.y + .31, m.z, .51)
      || overlaps(this.tip.x, this.tip.y - .45, this.tip.z, .96)
      || T.snaps.some(s => overlaps(s.x, .2, s.z, .53) || overlaps(s.x, .15, s.z + .5, .5) || overlaps(s.x, .15, s.z - .5, .5))
      || T.lids.some(l => overlaps(l.x, .48, l.z, l.R))
      || overlaps(T.ball.x, T.ball.y, T.ball.z, BALL.r);
    // 新立的旗不闪现一帧。先留空，再从桌面竖起来。
    const k = o.userData.k = blocked ? 0 : Math.min(1, d - 5, (o.userData.k ?? 1) + 2.5 * dt);
    o.visible = k > .01; o.scale.setScalar(.5 * ease(k));
  }
  snap(s, v, t, cam) {
    v.fix.visible = v.hold.visible = v.ped.visible = !cam || Math.hypot(cam.position.x - s.x, cam.position.z - s.z) < 12;
    const shut = s.t >= 0, armed = s.arm > 0, left = armed ? s.arm : 9;
    const tension = armed && v.delay ? 1 - left / v.delay : 0;
    const lift = armed ? (.046 + .139 * tension + .021 * Math.sin(t * 42) * (1 + tension)) : 0;
    // 压杆先脱钩，铁弓在剩余的 70 毫秒内扫过。响声和定格那一步已扣住。
    const release = shut ? 1 : ease((SNAP.shut + .065 - left) / .082);
    const swing = shut ? 1 : clamp(1 - left / SNAP.shut) ** 1.46;
    const bounce = shut ? Math.abs(Math.sin(s.t * 53)) * Math.exp(-s.t * 14) : 0;
    v.bow.rotation.x = lift * (1 - swing) + JAW.shut * swing - .012 * bounce;
    // 脱钩的尾端随铰环偏到侧边，别在逃开的鼠背后直竖着。
    const kick = ease((release - .56) / .44);
    v.hold.rotation.set(-3.09 * release - 1.21 * lift * (1 - release) + .15 * bounce, -.44 * kick, 0, 'YXZ');
    const down = shut || armed ? 1 : 0;
    v.ped.rotation.x = .018 * down; v.ped.position.y = .118 - .005 * down;
    // 踏板一压，饵先被拨到旁边，别穿过背心，也别在合弓那步消失。
    const age = shut ? v.delay + s.t : armed ? v.delay - left : 0;
    const u = clamp(age / .31), side = s.x > 0 ? -1 : 1;
    v.nut.position.set(.01 + side * .71 * (1 - (1 - u) ** 2), .227 - .113 * u + .25 * 4 * u * (1 - u), .315 + .062 * u);
    v.nut.rotation.z = Math.PI / 2 - side * Math.PI * u;
  }
  lid(l, v, rear) {
    const shake = l.st === 'shake', fall = l.st === 'fall', down = l.st === 'down';
    const swing = shake ? .027 * Math.sin(l.t * 40) * (1 - l.t) : 0;
    const a = down ? .048 * Math.abs(Math.sin(l.t * 34)) * Math.exp(-l.t * 8) : Math.min(LID.tilt, l.a + swing);
    // 返程把实心盖子撑到六十度，镜头能从中间看见鼠和桃。顶点始终抵着盖沿。
    if (rear) {
      const { angle, rod:[base, tip], length } = returnLid(l);
      v.hinge.rotation.z = l.side * (down ? a : angle);
      v.st.position.set(base[0], .035, base[2]);
      v.st.scale.y = length / (2 * l.R * Math.sin(LID.tilt) + .1);
      v.st.rotation.set(Math.asin(clamp((tip[2] - base[2]) / length)), 0, l.side * angle / 2, 'ZXY');
      return;
    }
    v.st.scale.y = 1;
    v.st.rotation.set(0, 0, 0);
    v.hinge.rotation.z = l.side * a;
    // 筷子顶在盖沿下，杆脚顺通道往前滑开，侧面那摞蒸笼里没有容纳整根杆的空位。
    const h = 2 * l.R * Math.sin(LID.tilt) + .1;
    const at = fall || down ? LID.tilt * .90 : a;
    const start = Math.acos(clamp((1.93 * l.R * Math.sin(at) + .019) / h));
    const tilt = start + (1.57 - start) * (down ? 1 : fall ? ease(l.t / LID.fall) : 0);
    const x = 1.93 * l.R * Math.cos(at) - .018;
    v.st.rotation.x = tilt;
    v.st.position.set(l.x + l.side * (x - l.R), .048 * Math.sin(tilt), l.z - h * Math.sin(tilt));
  }
  pose(g, t, cam) { this.S.sway?.(t, cam); this.silk.far(!!cam && Math.hypot(cam.position.x - GOAL.x, cam.position.z - GOAL.z) > 24);
    const dt = clamp(t - (this.shyT ?? t), 0, .1); this.shyT = t;
    for (const o of this.flags.children) this.shy(o, g, cam, .30, dt);
    if (this.bestL) this.shy(this.bestL, g, cam, .75, dt);
    const T = g.traps;
    T.snaps.forEach((s, i) => this.snap(s, this.snaps[i], t, cam));
    T.lids.forEach((l, i) => this.lid(l, this.lids[i], g.haul));
    this.falling?.(T.returning);
    this.S.soup?.pose(t, cam, this.world.wave);
    this.world.plats.forEach((p, i) => this.plats[i].position.set(p.x, p.y0 + p.dy + (p.swell || 0) + Math.sin(t * 1.7 + i * 1.3) * 0.006, p.z));
    const b = T.ball;
    this.ball.scale.setScalar((b.r || BALL.r) / BALL.r);
    this.ball.position.set(b.x, b.y, b.z); this.ball.rotation.set(0, 0, 0);
    if (b.st === 'loose') {
      const u = clamp(b.t / (T.returning ? .46 : .6)), rub = Math.sin(u * Math.PI * 3) * (1 - u) * .123;
      this.ball.position.x -= rub * .26; this.ball.position.z -= rub;
      this.ball.position.y += rub * .33 - .032 * Math.sin(Math.PI * u);
      this.ball.rotation.x = -rub / BALL.r;
    }
    if (b.st === 'stuck') this.ball.position.z += Math.sin(b.t * 30) * .03 * Math.exp(-b.t * 6);
    this.glow.material.opacity = g.haul || g.finish ? 0 : g.win ? Math.max(0, 1 - g.win.t * 1.5) : 0.8 + 0.12 * Math.sin(t * 2.1); this.beam.visible = !(g.haul || g.finish) && (!g.win || g.win.t < 0.8);
    { const w = g.win, k = w ? ease((w.t - .04) / .12) : 0, fall = w ? Math.max(0, Math.min(1, (w.t - WIN.tug) / 0.5)) : 0, taut = k * (1 - fall); if (!w) this.hang(t, g); // 绷直的时候褶变细变直、越靠近嘴越收成一把；落下来又松开
      this.silk.set(this.ribP, u => (0.80 + 0.20 * u) * (1 - taut * (0.30 + 0.57 * u ** 3)), u => (0.044 + 0.014 * Math.sin(u * 7 + 1)) * (1 - 0.45 * taut) * (1 - 0.6 * fall), u => (1 - taut) * (0.55 * u * Math.sin(t * 0.7 - u * 1.4) + 0.25 * u) * (1 - fall), t * 0.35 * (1 - k));
      this.tas.forEach((o, i) => { const p = this.silk.tip[i]; o.position.set(p[0], Math.max(0.03, p[1] - 0.012), p[2]); if (p[1] < 0.22) o.rotation.set(1.45, i * 2 + 0.6, 0, 'YXZ'); else o.rotation.set(0.10 * Math.sin(t * 1.2 - 3.1), 0, 0.12 * Math.sin(t * 1.55 - 4.8 + i * 0.5)); }); }
    for (const s of this.puffs) { const k = (s.k + t * 0.16) % 1; s.p.position.set(s.x + Math.cos(s.a) * s.w * (0.4 + k) + k * 0.3, s.y + 0.15 + k * s.h, s.z + Math.sin(s.a) * s.w * (0.4 + k)); s.p.scale.setScalar(s.s * (0.5 + k * 1.1)); const near = cam ? clamp((cam.position.distanceTo(s.p.position) - 1) / 2.5) : 1; s.p.material.opacity = s.o * Math.sin(Math.min(1, k * 1.15) * Math.PI) * near; }
    // 炭火星：各飘各的，越高越暗，只在烟囱口上面一点点
    { const h = (i, q) => { const v = Math.sin(i * 127.1 + q * 311.7) * 43758.5453; return v - Math.floor(v); }; for (let i = 0; i < 16; i++) { const k = (h(i, 1) + t * (0.3 + 0.35 * h(i, 2))) % 1, a = h(i, 3) * 6.283 + Math.sin(t * (1 + h(i, 4)) + i) * 0.7, r = 0.1 + (0.15 + 0.5 * h(i, 5)) * k, c = (1 - k) ** 1.6 * (0.6 + 0.4 * Math.sin(t * 9 + i * 2)); this.em[i * 3] = POT.x + Math.cos(a) * r; this.em[i * 3 + 1] = POT.chim.h - 0.15 + k * (0.7 + 0.7 * h(i, 6)); this.em[i * 3 + 2] = POT.z + Math.sin(a) * r; this.emc[i * 3] = c; this.emc[i * 3 + 1] = c * 0.8; this.emc[i * 3 + 2] = c * 0.6; } } this.embers.geometry.attributes.position.needsUpdate = this.embers.geometry.attributes.color.needsUpdate = true;
  }
}
