// 老鼠的画面：把 mouse.js 算出来的状态变成动作。脚步相位跟着走过的路，不跟时间，所以不滑步。
import * as THREE from 'three';
import { RUN, WALK } from './mouse.js';
import { SURF } from './world.js';
const D = Math.PI / 180, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();

export class MouseView {
  constructor(scene, m) {
    this.o = new THREE.Group(); this.tilt = new THREE.Group(); this.back = new THREE.Group(); this.o.add(this.tilt); this.tilt.add(m); this.m = m; this.o.rotation.order = 'YXZ'; m.traverse(o => { if (o.isMesh) { o.frustumCulled = false; this.mesh = o; if (!o.geometry.attributes.position) throw new Error('老鼠模型是空的'); o.material.side = THREE.FrontSide; const t = o.material; t.emissive.set('#ffffff'); t.emissiveMap = t.map; t.emissiveIntensity = 0.08; } }); /* 自带一点亮度，背光时不至于黑成一团 */ scene.add(this.o);
    this.b = {}; m.traverse(o => { if (o.isBone) this.b[o.name] = o; }); this.rest = {}; for (const k in this.b) this.rest[k] = this.b[k].quaternion.clone(); this.hip0 = this.b.Hip.position.clone();
    this.mx = new THREE.AnimationMixer(m.children[0]); this.act = {}; for (const c of m.userData.animations) { this.dedrift(c); const a = this.mx.clipAction(c); a.play(); a.setEffectiveWeight(0); this.act[c.name] = a; }
    this.w = { idle: 1, run: 0, jump: 0, jump_down: 0, look_around: 0, scared_01: 0 }; this.t = 0; this.legs = ['L_Thigh', 'R_Thigh', 'L_Calf', 'R_Calf', 'L_Foot', 'R_Foot', 'L_Upperarm', 'R_Upperarm']; this.mean = this.meanPose(); this.off = 0; this.pitch = 0; this.roll = 0; this.carry = 0; this.sit = 0; this.flail = 0; this.flat = 0; this.hold = 0; this.spin = 0; this.head = 0; this.amp = 0; this.sink = 0; this.duck = 0; this.hang = 0; this.red = 0; this.hid = 0; this.cupk = 0; this.ft = { L: { on: false, pin: 0, d: 0, z: 0 }, R: { on: false, pin: 0, d: 0, z: 0 } };
    m.updateMatrixWorld(true); this.toe0 = 0; this.keepTail();
  }
  // 跑步动作自己会往前走，把这一段位移减掉；跳的动作去掉离地的高度（高度由物理算）
  dedrift(c) { const t = c.tracks.find(t => t.name.startsWith('Hip.') && t.name.endsWith('position')); const v = t.values, n = t.times.length, T = t.times[n - 1], h = this.hip0; for (let a = 0; a < 3; a++) { const s = v[a], e = v[(n - 1) * 3 + a]; for (let i = 0; i < n; i++) { v[i * 3 + a] -= s + (e - s) * t.times[i] / T; v[i * 3 + a] += h.getComponent(a); if (c.name === 'jump' || c.name === 'jump_down') v[i * 3 + a] = h.getComponent(a) + clamp(v[i * 3 + a] - h.getComponent(a), -0.06, 0.03); } } }
  meanPose() { const a = this.act.run, out = {}, N = 24; for (const k of this.legs) out[k] = new THREE.Quaternion(0, 0, 0, 0); a.setEffectiveWeight(1); for (let i = 0; i < N; i++) { a.time = a.getClip().duration * i / N; this.mx.update(0); for (const k of this.legs) { const q = this.b[k].quaternion, m = out[k], s = (m.x * q.x + m.y * q.y + m.z * q.z + m.w * q.w) < 0 ? -1 : 1; m.x += q.x * s; m.y += q.y * s; m.z += q.z * s; m.w += q.w * s; } } for (const k of this.legs) out[k].normalize(); a.setEffectiveWeight(0); return out; }
  // 把一根骨头绕「老鼠自己的」某根轴转一个角度
  bend(name, axis, a) { const b = this.b[name]; if (!b || !a) return; b.parent.getWorldQuaternion(q1); this.m.getWorldQuaternion(q2); q1.premultiply(q2.invert()); q3.setFromAxisAngle(axis, a); b.quaternion.premultiply(q1.clone().invert().multiply(q3).multiply(q1)); b.updateMatrixWorld(true); }
  power(name, k) { const b = this.b[name], m = this.mean[name]; q1.copy(m).invert().multiply(b.quaternion); if (q1.w < 0) { q1.x *= -1; q1.y *= -1; q1.z *= -1; q1.w *= -1; } const s = Math.hypot(q1.x, q1.y, q1.z), a = 2 * Math.atan2(s, q1.w); if (s < 1e-5) return; v1.set(q1.x / s, q1.y / s, q1.z / s); q2.setFromAxisAngle(v1, clamp(a * k, -1.5, 1.5)); b.quaternion.copy(m).multiply(q2); }

  step(g, dt) {
    const m = g.m, E = g.win, O = g.over, dead = O ? O.kind : '', w = this.w, sp = E ? E.sp || 0 : m.speed; this.t += dt; const an = dead === 'trap' || dead === 'soup' || dead === 'fall' ? 'scramble' : '', awake = g.cats.some(c => (c.st === 'look' || c.st === 'aim' || c.st === 'stop') && Math.abs(c.z - m.z) < 10);
    // 每个动作要多少
    const moving = !m.air && !m.slide && (sp > 0.12) || an === 'scramble', slip = false, want = { idle: 0, run: 0, jump: 0, jump_down: 0, look_around: 0, scared_01: 0 };
    const flying = dead === 'fall'; if (m.slide || flying) want.jump_down = 1; else if (dead === 'cat' || dead === 'ball' || dead === 'basket') want.idle = 1; else if (m.air) { if (m.vy > -1) want.jump = 1; else want.jump_down = 1; } else if (moving || slip) want.run = 1; else if (E && !E.sp && E.t > 1.3 || awake && !E && m.still > 0.2) want.scared_01 = 1; else if (!E && m.still > 1.1) want.look_around = 1; else want.idle = 1;
    let sum = 0; const f = 1 - Math.exp(-dt * (m.air || moving ? 16 : 9)); for (const k in w) { w[k] += (want[k] - w[k]) * f; sum += w[k]; }
    for (const k in w) { const a = this.act[k], d = a.getClip().duration; a.setEffectiveWeight(w[k] / sum); if (k === 'run') a.time = (((an ? this.t * 3.2 : m.phase * 0.5)) % 1 + 1) % 1 * d; else if (k === 'jump') a.time = clamp(0.16 + (m.airT || 0) * 0.8, 0, 0.7); else if (k === 'jump_down') a.time = m.slide ? 2.45 : clamp(1.45 + (m.airT || 0) * 0.5, 0, 2.0); else if (k === 'look_around') a.time = (a.time + dt * 1.6) % d; else if (k === 'scared_01') a.time = (a.time + dt * 1.5) % d; else a.time = (a.time + dt) % d; }
    this.mx.update(0);
    const L = (k, v, r) => { this[k] += (v - this[k]) * (1 - Math.exp(-dt * r)); };
    // 走快了步子要大：把腿的摆动放大
    const v = an === 'scramble' ? RUN : Math.max(sp, slip ? 2 : 0); L('amp', clamp((v - WALK * 0.6) / (RUN - WALK * 0.6)), 10); const kr = w.run / sum; if (kr > 0.05) { const A = 1.75 + 0.85 * this.amp; for (const n of this.legs) this.power(n, 1 + ((n.includes('arm') ? A * 0.8 : n.includes('Calf') ? A * 0.85 : n.includes('Foot') ? 1 : A) - 1) * kr); }
    L('sit', m.slide && !m.air ? 1 : 0, 12); L('carry', E && g.peach && g.peach.on ? 1 : 0, 18); L('flail', flying || dead === 'soup' || dead === 'trap' || m.slide && m.air ? 1 : 0, 12); L('red', dead === 'soup' ? 1 : 0, 14); L('hang', dead === 'trap' ? 1 : 0, 20); L('cupk', m.cup ? 1 : 0, 12); L('hold', m.wob > 0.15 ? 1 : 0, 8);
    this.o.position.set(0, 0, 0); this.o.rotation.set(0, 0, 0); this.o.scale.setScalar(1); this.tilt.position.set(0, 0, 0); this.tilt.rotation.set(0, 0, 0); this.o.updateMatrixWorld(true);
    // 坐下：两腿伸到前面，手举起来
    if (this.sit > 0.01) { const s = this.sit; for (const S of ['L', 'R']) { this.bend(S + '_Thigh', X, -0.35 * s); this.bend(S + '_Calf', X, -0.75 * s); this.bend(S + '_Upperarm', Z, (S === 'L' ? 1 : -1) * 1.5 * s); } }
    if (this.hold > 0.01) for (const S of ['L', 'R']) { const k = S === 'L' ? 1 : -1; this.bend(S + '_Upperarm', Z, k * (1.25 + 0.5 * Math.sin(g.t * 13 + k)) * this.hold * (0.4 + m.wob)); }
    if (this.flail > 0.01) for (const S of ['L', 'R']) { const k = S === 'L' ? 1 : -1; this.bend(S + '_Upperarm', Z, k * (1.7 + 0.8 * Math.sin(g.t * 31 + k * 1.3)) * this.flail); this.bend(S + '_Thigh', X, (0.7 * Math.sin(g.t * 27 + k * 1.6)) * this.flail); }
    // 被拍扁：四仰八叉躺平，脸朝天，从上面一看就知道是只老鼠
    if (this.flat > 0.02) for (const S of ['L', 'R']) { const k = S === 'L' ? 1 : -1, F = this.flat; for (const n of ['_Clavicle', '_Upperarm', '_Forearm', '_Thigh', '_Calf']) this.b[S + n].quaternion.slerp(this.rest[S + n], F); this.b[S + '_Clavicle'].updateMatrixWorld(true); this.bend(S + '_Upperarm', Z, k * 0.25 * F); this.bend(S + '_Thigh', Z, k * 0.55 * F); }
    if (this.carry > 0.01) for (const S of ['L', 'R']) { const k = S === 'L' ? 1 : -1; this.b[S + '_Clavicle'].quaternion.slerp(this.rest[S + '_Clavicle'], this.carry); this.b[S + '_Upperarm'].quaternion.slerp(this.rest[S + '_Upperarm'], this.carry); this.b[S + '_Forearm'].quaternion.slerp(this.rest[S + '_Forearm'], this.carry); this.b[S + '_Upperarm'].updateMatrixWorld(true); this.bend(S + '_Upperarm', Z, k * 1.12 * this.carry); this.bend(S + '_Forearm', Z, k * 0.25 * this.carry); }
    // 头顶是花球：弯腰、屈腿，低着头钻过去。往前多看一点，还没碰到就先低
    if (!E && m.mode === 'play') { let low = 99; const hx = -Math.sin(m.yaw), hz = -Math.cos(m.yaw), far = 0.16 + sp * 0.1; for (const f of [-0.1, 0.06, far]) for (const e of [-0.19, 0, 0.19]) { const h = g.world.over(m.x + hx * f - hz * e, m.z + hz * f + hx * e); if (h > m.y + 0.2) low = Math.min(low, h); } L('duck', Math.min(1.35 - 0.55 * kr * (0.4 + 0.6 * this.amp), Math.sqrt(Math.max(0, m.y + 0.65 - low) / 0.14)), low < 9 ? 16 : 7); } else L('duck', 0, 9); if (this.cupk > 0.01) this.duck = Math.max(this.duck, 0.55 * this.cupk);
    if (this.duck > 0.01) { const d = this.duck; this.bend('Waist', X, 0.5 * d); this.bend('Spine01', X, 0.42 * d); this.bend('Spine02', X, 0.36 * d); this.bend('NeckTwist01', X, -0.2 * d); this.bend('Head', X, -(0.55 + 0.3 * kr) * d); for (const S of ['L', 'R']) { this.bend(S + '_Thigh', X, -0.6 * d); this.bend(S + '_Calf', X, 0.95 * d); this.bend(S + '_Foot', X, -0.35 * d); } }
    // 踩住：脚在地上往后蹬的那一小段，脚趾要和地面一起走；差多少，就转大腿补多少
    this.m.updateMatrixWorld(true); { const lz = this.b.L_ToeBase.getWorldPosition(v1).clone(), rz = this.b.R_ToeBase.getWorldPosition(v2).clone(), lo = Math.min(lz.y, rz.y) + 0.025; for (const [S, p] of [['L', lz], ['R', rz]]) { const f = this.ft[S], on = kr > 0.6 && an !== 'scramble' && !m.air && !m.slide && p.y < lo && p.z < f.z; if (on) { if (!f.on) f.pin = p.z + f.d; f.pin -= sp * dt; f.d = clamp(f.pin - p.z, -0.1, 0.1); f.pin = p.z + f.d; } else f.d *= Math.exp(-dt * 15); f.on = on; f.z = p.z; if (Math.abs(f.d) > 1e-4) { const r = Math.max(0.12, this.b[S + '_Thigh'].getWorldPosition(v3).y - p.y); this.bend(S + '_Thigh', X, -Math.atan(f.d / r) * kr); } } }
    // 脚踩实：看最低的那只脚趾，把整个身体上下挪一点
    this.m.updateMatrixWorld(true); const ly = this.b.L_ToeBase.getWorldPosition(v1).y, ry = this.b.R_ToeBase.getWorldPosition(v2).y; let off = 0; if (!m.air || flying || dead) { off = -Math.min(ly, ry) - 0.002; if (this.sit > 0.01) off = off * (1 - this.sit) + (0.02 - (this.b.Hip.getWorldPosition(v1).y - 0.085)) * this.sit; } else off = -Math.min(ly, ry) * 0.6; this.off += (clamp(off, (kr > 0.5 && !this.sit ? -0.025 : -0.12) - 0.12 * this.duck, 0.1) - this.off) * (1 - Math.exp(-dt * 40));
    const hop = kr * (0.012 + 0.03 * this.amp) * Math.abs(Math.sin(m.phase * Math.PI * 2 + 0.6));
    // 身子跟着坡和速度倾
    const s = m.s || [0, 0], fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw), rx = -fz, rz = fx, onG = !m.air && m.mode === 'play' ? 1 : 0; const slF = clamp(s[0] * fx + s[1] * fz, -1.5, 1.5), slR = clamp(s[0] * rx + s[1] * rz, -1.5, 1.5);
    const face = m.slide && !m.air ? Math.atan(slF) * 0.95 + 0.3 : -onG * Math.atan(slF) * 0.3 - 0.2 * this.amp * kr - (m.air && !flying ? clamp(m.vy * 0.03, -0.12, 0.16) : 0); L('pitch', face, 11); L('roll', onG * Math.atan(slR) * 0.4 - m.lean * kr + (m.wob > 0.05 ? Math.sin(m.wobT * 7 + 0.5) * m.wob * 0.42 : 0), 11);
    this.spin = flying ? O.t * 9 : 0;
    // 压扁
    const flat = dead === 'cat' || dead === 'ball' || dead === 'basket' ? 1 : 0; L('flat', flat, flat ? 60 : 26); const F = this.flat, sq = m.sq, sy = (1 + sq * (1 - F)) * (1 - 0.86 * F), sxz = (1 - sq * 0.55 * (1 - F)) * (1 + 0.45 * F);
    this.o.rotation.y = m.yaw + Math.PI; this.o.position.set(m.x, m.y, m.z); this.o.scale.set(sxz, sy, sxz); this.tilt.rotation.set(-this.pitch, 0, -this.roll); // 模型脸朝 +Z：前倾是绕 X 正转
    L('sink', !m.air && m.surf === SURF.rice ? 0.05 : 0, 10); /* 踩在米饭上陷下去一点 */ this.tilt.position.y = this.off + hop - this.sink; if (this.spin) { const c = 0.3; this.tilt.rotation.x = -this.spin; this.tilt.position.y = c - c * Math.cos(this.spin); this.tilt.position.z = c * Math.sin(this.spin); }
    if (F > 0.01) { this.tilt.rotation.x = this.tilt.rotation.x * (1 - F) - Math.PI / 2 * F; this.tilt.position.y = this.tilt.position.y * (1 - F) + 0.15 * F; this.tilt.position.z += 0.3 * F; }
    this.pose(g, O, dt);
    this.uFloor.value = m.air || m.slide || dead || E || F > 0.02 || Math.hypot(...(m.s || [0, 0])) > 0.15 ? -99 : m.y + 0.004;
    this.o.updateMatrixWorld(true);
  }
  // 六种输法：压成饼、尾巴被夹住翘起来、盖子底下露出尾巴、烫得通红冒烟、粘在麻球上转走、掉下桌子
  pose(g, O) {
    const m = g.m, o = this.o, M = this.mesh.material; M.emissive.setRGB(1, 1 - 0.75 * this.red, 1 - 0.85 * this.red); M.emissiveIntensity = 0.08 * (1 - 0.5 * this.flat) + 0.55 * this.red; M.color.setRGB(1, 1 - 0.55 * this.red, 1 - 0.65 * this.red).multiplyScalar(1 - 0.45 * this.flat); /* 躺平了正对着顶灯，照得比站着亮：压回平时的颜色 */ this.back.rotation.set(0, 0, 0); this.back.position.set(0, 0, 0); this.back.scale.setScalar(1); this.o.visible = true; this.uRim.value = 1 - 0.92 * this.flat; /* 压扁以后整片毛都斜对着镜头，轮廓光会铺满全身，毛和衣服发白：收掉 */ this.nibble(g, O); if (!O) return; const t = O.t, D2 = Math.PI / 2;
    if (O.kind === 'trap') { const s = O.trap, j = Math.exp(-t * 2.2), up = 0.34 + 0.16 * Math.abs(Math.sin(t * 9)) * j; o.position.set(s.x - Math.sin(s.yaw) * 0.12, up * Math.min(1, t / 0.08), s.z + 0.32); o.rotation.set(0, s.yaw + Math.PI + Math.sin(t * 23) * 0.14 * (0.3 + j), 0); this.tilt.rotation.x = 0.85 + 0.12 * Math.sin(t * 17); this.tilt.position.y += 0.02; }
    else if (O.kind === 'basket') { const l = O.lid, k = Math.min(1, t / 0.1), a = clamp((O.x - l.x) * 0.9, -0.7, 0.7) /* 总是从朝镜头这一边露出屁股和尾巴 */, r = l.R - 0.02; o.position.set(l.x + Math.sin(a) * r, 0.03, l.z + Math.cos(a) * r); o.rotation.y = a + Math.sin(t * 15) * 0.16; void k; }
    else if (O.kind === 'soup') { const b = Math.sin(t * 11) * 0.06, sink = Math.max(0, t - 0.95) * 0.8; if (O.px === undefined) { O.px = O.pz = 0; const p = g.world.plats.find(p => Math.hypot(p.x - O.x, p.z - O.z) < 0.95); if (p) { const dx = O.x - p.x || 0.2, dz = O.z - p.z || 0.2, d = Math.hypot(dx, dz); O.px = p.x + dx / d * 1.1 - O.x; O.pz = p.z + dz / d * 1.1 - O.z; } } { const u = Math.min(1, t / 0.45); o.position.x += O.px * u; o.position.z += O.pz * u; } /* 从豆腐上弹开，掉到旁边的汤里 */ o.position.y = O.y - 0.16 + Math.abs(Math.sin(Math.min(1, t / 0.45) * Math.PI)) * 0.55 + b - sink; o.rotation.y += Math.sin(t * 14) * 0.5; }
    else if (O.kind === 'ball') { const b = g.traps.ball; if (O.a0 === undefined) { O.a0 = b.roll; O.dir = b.yaw; } const a = b.roll - O.a0 + 0.9, R = 0.8; /* 贴在球面上，跟着转 */ o.position.set(b.x + Math.sin(O.dir) * Math.sin(a) * R, b.y + Math.cos(a) * R, b.z + Math.cos(O.dir) * Math.sin(a) * R); o.rotation.set(0, O.dir, 0); o.rotation.order = 'YXZ'; o.rotation.x = a; }
    else if (O.kind === 'cat') { o.position.y = Math.max(O.y, m.y) + 0.01; const f = Math.max(0, t - 0.55); if (f > 0) this.tilt.rotation.z += Math.sin(t * 21) * 0.05; }
    void D2;
  }
  // 掉进猫嘴里：人不见了，嘴边露出一条尾巴晃几下，最后「吸溜」进去
  nibble(g, O) {
    const c = O && O.kind === 'fall' && O.cat && g.cats.find(c => c.id === O.cat); if (!c || !O.eaten) { if (this.wisp) this.wisp.visible = false; if (c) this.o.scale.multiplyScalar(1 - 0.35 * clamp(O.t / 0.42)); return; }
    this.o.visible = false; if (!this.wisp) { const n = 14, geo = new THREE.CylinderGeometry(0.035, 0.012, 1, 8, n, false).translate(0, -0.5, 0); this.wisp = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#d98f86', roughness: 0.6, emissive: '#7a3a34', emissiveIntensity: 0.25 })); this.wisp.castShadow = true; this.wisp.frustumCulled = false; this.wisp0 = geo.attributes.position.array.slice(); this.o.parent.add(this.wisp); }
    const w = this.wisp, p = w.geometry.attributes.position, A = this.wisp0, t = O.t, L = 0.95 * (1 - clamp((t - 1.15) / 0.3) ** 2), k = 0.35 + 0.65 * Math.exp(-(t - 0.42) * 1.2); w.visible = L > 0.02; w.position.set(c.hit.x, c.hit.y, c.hit.z);
    for (let i = 0; i < p.count; i++) { const u = -A[i * 3 + 1], b = u * u; p.setXYZ(i, A[i * 3] + c.side * (0.35 * u + 0.12 * b) * L + Math.sin(t * 15 - u * 4) * 0.2 * u * k, -0.75 * b * L - 0.12 * u * L, A[i * 3 + 2] + Math.sin(t * 19 - u * 5) * 0.26 * u * k); }
    p.needsUpdate = true; w.geometry.computeVertexNormals();
  }
  // 尾巴碰到桌面就贴着桌面，不扎进去。先按站着的样子认出哪些点是尾巴，再在着色器里托住
  keepTail() {
    const g = this.mesh.geometry, n = g.attributes.position.count, A = new Float32Array(n), inv = this.o.matrixWorld.clone().invert(); this.o.updateMatrixWorld(true); inv.copy(this.o.matrixWorld).invert();
    for (let i = 0; i < n; i++) { this.mesh.getVertexPosition(i, v1); this.mesh.localToWorld(v1); v1.applyMatrix4(inv); if (v1.y > 0.05 && (v1.z < -0.03 || v1.x < -0.13 && v1.y < 0.2 && v1.z < 0.06)) A[i] = 1; }
    g.setAttribute('aTail', new THREE.BufferAttribute(A, 1)); const u = this.uFloor = { value: -99 }, dim = this.uRim = { value: 1 }, m = this.mesh.material; m.onBeforeCompile = s => { s.uniforms.uFloor = u; s.uniforms.uRim = dim; /* 大厅给老鼠的冷色轮廓光（hall.js 的 HALL_RIM）乘上 uRim */ s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim;\n#ifdef HALL_RIM\nconst float RIM0 = HALL_RIM;\n#undef HALL_RIM\n#define HALL_RIM ( RIM0 * uRim )\n#endif'); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTail; uniform float uFloor;').replace('#include <project_vertex>', 'if(aTail>.5){ vec4 tw=modelMatrix*vec4(transformed,1.); float th=tw.y-uFloor; if(th<.05){ tw.y=uFloor+.05*exp((th-.05)/.05); transformed=(inverse(modelMatrix)*tw).xyz; } }\n#include <project_vertex>'); }; m.customProgramCacheKey = () => 'mouse-tail'; m.needsUpdate = true;
  }
  feet() { return [this.b.L_ToeBase.getWorldPosition(new THREE.Vector3()), this.b.R_ToeBase.getWorldPosition(new THREE.Vector3())]; }
}
