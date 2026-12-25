// 老鼠的身体：怎么走、跳、滑、掉、被压扁。只有数学，画面在 view_mouse.js。
// 朝向 yaw：0 是朝 -Z（往桃子走），逆时针为正；往前 = (-sin yaw, -cos yaw)。
import { SURF, BODY } from './world.js';
import { RICE } from './layout.js';
export const KEY = { fwd: 1, back: 2, left: 4, right: 8, run: 16, jump: 32, grab: 64 };
export const WALK = 1.9, RUN = 3.6, PLATRUN = 3.1, G = 11, JUMP = Math.sqrt(2 * G * 0.8), STRIDE = { walk: 0.56, run: 0.92 }; // STRIDE：左右脚各一步走多远
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const STEP = { 0: 'step_cloth', 1: 'step_china', 2: 'step_rice', 3: 'step_wood', 9: 'step_wood', 12: 'step_china' };
export const hard = id => id === SURF.china || id === SURF.copper || id === SURF.stand; // 碰了会「叮」的
export const CUPWALK = 1.4; // 顶着茶杯走多快

export class Mouse {
  constructor(world, x, z, yaw) { this.w = world; this.vx = this.vy = this.vz = 0; this.x = x; this.z = z; this.y = world.ground(x, z, 3, 0).h; this.yaw = yaw; this.mode = 'play'; this.air = false; this.slide = false; this.surf = 0; this.plat = -1; this.wob = 0; this.wobT = 0; this.phase = 0; this.sq = 0; this.sqv = 0; this.coyote = 0; this.jbuf = 0; this.held = false; this.fallY = this.y; this.lean = 0; this.s = [0, 0]; this.flat = 0; this.fl = null; this.still = 0; this.airT = 0; this.clinkT = 0; this.wish = 0; this.nip = 0; this.cup = false; this.dead = null; this.deadT = 0; this.up = 0; this.wx = this.wz = 0; this.sd = 1; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  squash(v) { this.sqv += v; }

  step(k, yaw, dt, ev) {
    const w = this.w; this.clinkT = Math.max(0, this.clinkT - dt); this.nip = Math.max(0, this.nip - dt);
    // 压扁、拉长：一根弹簧。sq < 0 是扁
    this.sqv += (-this.sq * 190 - this.sqv * 15) * dt; this.sq = clamp(this.sq + this.sqv * dt, -0.45, 0.35);
    if (this.mode === 'dead') { this.deadT += dt; return; }
    if (this.mode === 'script') return;

    // 想往哪走
    let f = ((k & 1) ? 1 : 0) - ((k & 2) ? 1 : 0), s = ((k & 8) ? 1 : 0) - ((k & 4) ? 1 : 0); const l = Math.hypot(f, s) || 1, sy = Math.sin(yaw), cy = Math.cos(yaw), wx = (-sy * f + cy * s) / l, wz = (-cy * f - sy * s) / l, go = f || s, run = !!(k & KEY.run) && !this.cup;
    this.wish = go ? (run ? 2 : 1) : 0; this.wx = go ? wx : 0; this.wz = go ? wz : 0;
    const g0 = w.ground(this.x, this.z, this.y, this.air ? 0.02 : 0.16); let id = g0.id; const sl = w.slope(this.x, this.z, this.y, this.s), steep = Math.hypot(sl[0], sl[1]);
    let max = go ? (this.cup ? CUPWALK : run ? RUN : WALK) : 0, acc = 18, dec = 16;
    if (!this.air) {
      const up = go ? sl[0] * wx + sl[1] * wz : 0; // 往上走是正
      if (id === SURF.rice) { acc = 12; dec = 10; max *= up > 0 ? 1 / (1 + 0.95 * up) : 1; }
      else if (id === SURF.china) { acc = 13; dec = 10; }
      else if (id === SURF.plat) { acc = 12; dec = 18; max = Math.min(max, PLATRUN); } /* 浮块上晃，跑不快：跳出去的远近不变 */
      else max *= up > 0 ? 1 / (1 + 0.5 * up) : 1;
      if (this.nip > 0) max *= 0.5;
    } else { acc = 9; dec = 0.6; max = Math.max(max, go ? Math.min(this.speed, 4.3) : 0); }

    // 坐着滑：在米饭上朝下坡、已经有速度
    const sp = this.speed, down = sp > 0.3 ? -(sl[0] * this.vx + sl[1] * this.vz) / sp : 0;
    if (!this.air && !this.slide && go && sp > 1.5 && id === SURF.rice && down > 0.5) { this.slide = true; ev('slide', 0.9); }
    if (this.slide) {
      if (this.air || ![SURF.rice, SURF.china].includes(id)) { if (!this.air) this.slide = false; else if (go) { this.vx += wx * 8 * dt; this.vz += wz * 8 * dt; const v = this.speed; if (v > 4.2) { this.vx *= 4.2 / v; this.vz *= 4.2 / v; } } } /* 从碗沿飞出去，空中也能转向 */
      else { const c = 1 / (1 + steep * steep); this.vx += -sl[0] * c * G * 0.62 * dt; this.vz += -sl[1] * c * G * 0.62 * dt; const drag = id === SURF.rice ? 0.55 : id === SURF.china ? 1 : 0.2; this.vx *= 1 - drag * dt; this.vz *= 1 - drag * dt; if (go) { this.vx += wx * 3.2 * dt; this.vz += wz * 3.2 * dt; } const v = this.speed; if (v > 4.2) { this.vx *= 4.2 / v; this.vz *= 4.2 / v; } if (v < 0.9 || down < 0.1 && id === SURF.rice || down < -0.35) this.slide = false; }
    }
    if (!this.slide) {
      const tx = wx * max, tz = wz * max, dx = tx - this.vx, dz = tz - this.vz, d = Math.hypot(dx, dz), a = (go ? acc : dec) * dt; if (d > 1e-6) { const q = Math.min(1, a / d); this.vx += dx * q; this.vz += dz * q; }
    }
    // 筷子桥：跑快了会晃
    if (!this.air && id === SURF.stick) { this.wobT += dt; this.wob = clamp(this.wob + (sp > 2.4 ? 0.95 : -1.3) * dt, 0, 1.15); const st = w.sticks, L = Math.hypot(st.dx, st.dz), q = Math.sin(this.wobT * 7) * this.wob * this.wob * 9 * dt; this.vx += -st.dz / L * q; this.vz += st.dx / L * q; } else this.wob = Math.max(0, this.wob - dt * 1.5);

    // 跳
    const jp = !!(k & KEY.jump) && !this.cup; if (jp && !this.held) this.jbuf = 0.12; else this.jbuf = Math.max(0, this.jbuf - dt); this.held = jp; this.coyote = this.air ? Math.max(0, this.coyote - dt) : 0.1;
    if (this.jbuf > 0 && this.coyote > 0) { this.vy = JUMP * (this.plat >= 0 ? 0.96 : 1); this.air = true; this.slide = false; this.coyote = 0; this.jbuf = 0; this.fallY = this.y; this.airT = 0; this.squash(2.2); ev('jump', 0.6); }

    this.move(dt, ev);

    // 朝向：有惯性，跟着速度转
    const v = this.speed; if (v > 0.25 && (go || this.slide)) { const want = Math.atan2(-this.vx, -this.vz), d = wrap(want - this.yaw), t = clamp(d * 11, -10, 10) * dt; this.yaw = wrap(this.yaw + (Math.abs(t) > Math.abs(d) ? d : t)); this.lean += (clamp(-d * 0.35 * v / RUN, -0.3, 0.3) - this.lean) * Math.min(1, dt * 9); } else this.lean *= 1 - Math.min(1, dt * 9);
    this.still = v < 0.12 && !this.air ? this.still + dt : 0;
    // 脚步：按走过的路算，不按时间，所以不滑步
    if (!this.air && !this.slide && v > 0.12) { const q = clamp((v - 1.5) / 1.8, 0, 1), L = STRIDE.walk + (STRIDE.run - STRIDE.walk) * q, p = this.phase; this.phase += v * dt / L; if (Math.floor(p * 2) !== Math.floor(this.phase * 2)) ev(STEP[id] || 'step_food', 0.2 + 0.5 * v / RUN); if (this.phase > 1e4) this.phase -= 1e4; }
  }

  // 顺着边滑：先照撞到的方向滑，不行就把想去的方向一点一点拐开；身子已经被挤住了，就往最近的空处挪
  slip(hx, hz, dt) {
    const w = this.w, a = this.air, y = this.y, x = this.x, z = this.z, bump = (px, pz) => w.blocked(px, pz, y, a) && !(w.hit.top - y <= BODY.climb && !a && w.hit.nx * (px - x) + w.hit.nz * (pz - z) >= 0), X = x + this.vx * dt + hx * 0.004, Z = z + this.vz * dt + hz * 0.004; if (!bump(X, Z)) return [X, Z];
    const n0 = w.blocked(x, z, y, a) ? w.hit.n : 0, go = Math.hypot(this.wx, this.wz) > 0.1 && this.wish;
    if (!n0) { if (go) { const b = Math.atan2(this.wx, this.wz), L = Math.max(this.speed, 0.8) * dt; for (let i = 1; i <= 8; i++) for (const s of [this.sd, -this.sd]) { const t = b + s * i * 0.19, k = L * Math.max(0.25, Math.cos(i * 0.19)), px = x + Math.sin(t) * k, pz = z + Math.cos(t) * k; if (!bump(px, pz)) { this.sd = s; this.vx = Math.sin(t) * k / dt; this.vz = Math.cos(t) * k / dt; return [px, pz]; } } } this.vx *= 0.6; this.vz *= 0.6; return [x, z]; }
    const b = go ? Math.atan2(this.wx, this.wz) : Math.atan2(hx, hz), L = 1.6 * dt; for (let r = 0.03; r < 0.5; r += 0.03) for (let i = 0; i <= 8; i++) for (const s of [1, -1]) { const t = b + s * i * Math.PI / 8, px = x + Math.sin(t) * r, pz = z + Math.cos(t) * r; if (!w.blocked(px, pz, y, a)) { const k = Math.min(1, L / r); this.vx *= 0.6; this.vz *= 0.6; return [x + (px - x) * k, z + (pz - z) * k]; } }
    if (!a) { w.blocked(x, z, y, a); if (w.hit.top < 90) this.y = Math.min(w.hit.top, y + 3.4 * dt), this.up = 0.16; } return [x, z]; // 四面都挤：往上爬
  }

  // 一步一步挪，撞到就顺着边滑
  move(dt, ev) {
    const w = this.w; let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; const was = this.speed;
    // 坐着滑到碗沿：顺势弹起来，从碗沿上飞出去
    const rd = Math.hypot(this.x - RICE.x, this.z - RICE.z); if (!this.air && was > 1.4 && rd < RICE.R && rd > RICE.R - 0.7 && this.y > 0.7 && (this.x - RICE.x) * this.vx + (this.z - RICE.z) * this.vz > 0 && w.blocked(nx, nz, this.y, false) && !w.blocked(nx, nz, this.y + 0.5, false)) { this.vy = 2.6; this.air = true; this.airT = 0; this.fallY = this.y; this.squash(1.8); this.lip = 0.3; ev('jump', 0.8); }
    this.lip = Math.max(0, (this.lip || 0) - dt); if (this.lip > 0) { const h = w.topAt(nx, nz); if (h > this.y && h < this.y + 0.5) this.y = h; }
    this.up = Math.max(0, this.up - dt);
    if (w.blocked(nx, nz, this.y, this.air)) {
      const h = w.hit, hid = h.id, top = h.top, hx = h.nx, hz = h.nz, into = -(this.vx * hx + this.vz * hz), face = -(this.wx * hx + this.wz * hz);
      // 正在离开它（蹭到的是身后的东西）：不挡
      if (!this.air && into <= 0 && top - this.y <= BODY.climb) { /* 照走 */ }
      // 比脚下高得不多的：正对着走就爬上去，不用按跳
      else if (!this.air && !this.cup && face > 0.3 && top - this.y <= BODY.climb && !w.blocked(this.x, this.z, top, false)) {
        if (this.up <= 0) { this.squash(1.1); ev('climb', 0.35); } this.up = 0.16; this.y = Math.min(top, this.y + 3.4 * dt); nx = this.x + this.wx * 0.5 * dt; nz = this.z + this.wz * 0.5 * dt; if (w.blocked(nx, nz, this.y, false)) { nx = this.x; nz = this.z; } this.vx = this.wx * 0.9; this.vz = this.wz * 0.9;
      } else {
        if (into > 0) { this.vx += hx * into; this.vz += hz * into; }
        [nx, nz] = this.slip(hx, hz, dt);
      }
      if (into > 0.5 && this.clinkT <= 0 && hard(hid)) { this.clinkT = 0.4; ev('clink', clamp(into / RUN, 0.15, 1), 'bump'); }
    }
    this.x = nx; this.z = nz;
    if (this.air) {
      this.airT += dt; this.vy -= G * dt; const y0 = this.y; this.y += this.vy * dt; this.fallY = Math.max(this.fallY, this.y);
      if (this.vy > 0 && w.ceiling(this.x, this.z, this.y)) this.vy = Math.min(this.vy, 0.2);
      const g = w.ground(this.x, this.z, Math.max(y0, this.y), 0.12);
      if (this.vy <= 0 && this.y <= g.h) { const drop = this.fallY - g.h, v = -this.vy; this.y = g.h; this.air = false; this.vy = 0; this.surf = g.id; this.plat = g.plat; if (!this.wish && was < 4) { this.vx *= 0.35; this.vz *= 0.35; } /* 松了键落地就站稳 */ this.squash(-clamp(v * 1.35, 0.8, 7)); ev('land', clamp(v / 7, 0.15, 1)); this.fallY = this.y; if (hard(g.id) && drop > 0.12) { this.clinkT = 0.4; ev('clink', clamp(0.25 + v / 9 + was / 12, 0.2, 1), 'land'); } if (g.plat >= 0) { w.plats[g.plat].load = Math.max(w.plats[g.plat].load, 0.12); this.vx *= 0.38; this.vz *= 0.38; } } // 落在小块上脚下一沉，惯性就卸掉大半
      else { this.surf = -1; this.plat = -1; }
    } else {
      const g = w.ground(this.x, this.z, this.y, 0.16); if (this.up > 0 && g.h < this.y - 0.02) { this.surf = g.id; this.plat = g.plat; return; } /* 正在往上爬，手还扒着边 */ const d = g.h - this.y, hold = this.surf === SURF.rice || g.id === SURF.stick ? 0.2 : 0.09;
      if (d < -hold && !(g.plat >= 0 && d > -0.3)) { this.air = true; this.fallY = this.y; this.airT = 0; this.vy = this.slide ? 1.9 : 0; if (this.slide) { this.squash(1.6); ev('jump', 0.7); } this.surf = -1; this.plat = -1; }
      else { if (g.id !== this.surf && hard(g.id) && !hard(this.surf) && this.clinkT <= 0 && was > 1.0) { this.clinkT = 0.4; ev('clink', clamp(0.12 + 0.6 * was / RUN * was / RUN, 0.1, 0.8), 'step'); } this.y += d * Math.min(1, dt * (g.plat >= 0 ? 40 : 24)); if (this.y < g.h - 0.1) this.y = g.h - 0.1; this.surf = g.id; this.plat = g.plat; }
    }
  }

  // 输了：定在原地，画面按 kind 演
  die(kind) { this.mode = 'dead'; this.dead = kind; this.deadT = 0; this.vx = this.vz = 0; this.vy = 0; this.slide = false; }
}
