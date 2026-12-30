// 陷阱：老鼠夹、筷子撑着的蒸笼盖、山顶滚下来的麻球。只有数学，画面在 view_traps.js。
import { SNAPS, LIDS, BALL, GAP, RICE, TABLE } from './layout.js';
import { ReturnTraps } from './escape_traps.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const SNAP = { w: 0.43, l: 0.75, near: -0.14, r: 0.3, shut: 0.07 }; // 半宽、半长；扳机踏板的位置和多大；合上要多久
export const LID = { wait: 0.75, fall: 0.13, h: 0.55, tilt: 0.66 };
export const HITBOX = { x: 0.3, near: 0.44, far: 0.36 }; // 老鼠身子的中心要踩进这么大一块才算：比看得见的板（半宽 0.43、半长 0.75）小一圈，擦着板边过去没事
export const CLICK = { first: 1.2, early: 0.3, t: 0.14 }; // 踩到踏板先「咔」一声，过这么久才合上：跑得快就夹个空。一局里踩到的第一个是教学：只要还在走，就从尾巴后面合上；early：蒸笼街里的
// 夹子自己的坐标：px 朝右、pz 朝后（+z），正的一头是老鼠来的方向
export function local(s, x, z) { const c = Math.cos(s.yaw || 0), n = Math.sin(s.yaw || 0), dx = x - s.x, dz = z - s.z; return [dx * c - dz * n, dx * n + dz * c]; }

export class Traps {
  constructor(world) { this.w = world; this.snaps = SNAPS.map(s => ({ ...s, t: -1 })); this.lids = LIDS.map(l => ({ ...l, st: 'up', t: 0, a: LID.tilt })); this.ball = { st: 'top', t: 0, x: BALL.x, z: BALL.z, y: this.rest(BALL.x, BALL.z), vy: 0, v: 0, d: 0, yaw: 0, roll: 0, i: 0, off: 0 }; }
  // 麻球卡住的那一下，老鼠正好挨着它：往外让一步，不能被夹在球里动不了
  free(m) { const b = this.ball, d = Math.hypot(m.x - b.x, m.z - b.z), R = BALL.r + 0.22; if (d >= R || m.y > BALL.r * 2) return; const a0 = Math.atan2(m.x - b.x, m.z - b.z); for (let i = 0; i < 24; i++) { const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.27, x = b.x + Math.sin(a) * R, z = b.z + Math.cos(a) * R; if (!this.w.blocked(x, z, m.y, false)) { m.x = x; m.z = z; return; } } }
  // 掉了命、放回去的地方还在球后面：球摆回山顶。不然它把两只大碗中间的缝堵死，过不去
  redo() { const b = this.ball; this.w.solids = this.w.solids.filter(s => s !== this.plug); this.plug = null; Object.assign(b, { st: 'top', t: 0, x: BALL.x, z: BALL.z, y: this.rest(BALL.x, BALL.z), vy: 0, v: 0, d: 0, yaw: 0, roll: 0, i: 0, off: 0 }); }
  rest(x, z) { const w = this.w; let h = w.topAt(x, z); if (Math.hypot(x - RICE.x, z - RICE.z) < RICE.R) h = Math.max(h, w.topAt(x, z)); return Math.max(0, h) + BALL.r; }
  step(dt, g, ev) {
    if (g.finish) return;
    const m = g.m, live = m.mode === 'play' && !(m.ghost > 0); /* 刚接着跑的两秒：踩到也不动 */
    // 老鼠夹：踩到踏板或木板中间就合
    for (const s of this.snaps) {
      if (s.t >= 0) { s.t += dt; continue; } const [px, pz] = local(s, m.x, m.z), on = live && m.y < 0.24 && Math.abs(px) < HITBOX.x && pz < HITBOX.near && pz > -HITBOX.far;
      if (!s.arm) { if (on) { s.arm = !this.clicked ? CLICK.first : g.sec < 2 ? CLICK.early : CLICK.t; this.clicked = true; ev('trap_click', 0.8, s.x, 0.1, s.z); } continue; }
      if ((s.arm -= dt) > 0) continue; s.t = 0; ev('trap_snap', 1, s.x, 0.1, s.z); g.noise(s.x, s.z, 0.9, 'trap'); if (on) g.hurt('trap', { trap: s }); else if (live && Math.hypot(m.x - s.x, m.z - s.z) < 1.4) { g.close = g.t; ev('close', 0.8); } // 夹了个空
    }
    // 蒸笼盖：碰到筷子，或者从底下过，0.5 秒后扣下来。返程盖子底下能躲猫：碰到筷子才扣，也多晃一会儿
    for (const l of this.lids) {
      const d = Math.hypot(m.x - l.x, m.z - l.z), stick = Math.hypot(m.x - (l.x + l.side * (l.R - 0.06)), m.z - l.z) < 0.24;
      if (l.st === 'up') { if (live && m.y < 0.6 && (stick || !g.haul && d < l.R - 0.18)) { l.st = 'shake'; l.t = 0; ev('basket_prop', 0.9, l.x + l.side * l.R, 0.3, l.z); } }
      else if (l.st === 'shake') { l.t += dt; { const u = clamp(l.t / LID.wait); l.a = LID.tilt * (1 - 0.16 * u * u) + Math.sin(l.t * 34) * (0.035 + 0.10 * u); } /* 扣下来以前：越晃越厉害，还往下沉一点，一眼看得出要掉 */ if (l.t >= LID.wait * (g.haul ? 1.6 : 1)) { l.st = 'fall'; l.t = 0; } }
      else if (l.st === 'fall') { l.t += dt; l.a = LID.tilt * 0.84 * (1 - clamp(l.t / LID.fall) ** 2); if (l.t >= LID.fall) { l.a = 0; l.st = 'down'; l.t = 0; ev('basket_fall', 1, l.x, 0.2, l.z); g.noise(l.x, l.z, 1, 'lid'); if (live && d < l.R - 0.04 && m.y < LID.h) g.hurt('basket', { lid: l }); else if (live && d < l.R + 0.4) { const k = (l.R + 0.4) / (d || 1); m.vx += (m.x - l.x) / (d || 1) * 1.5; m.vz += (m.z - l.z) / (d || 1) * 1.5; void k; } this.w.solids.push({ x: l.x, z: l.z, r: l.R, y0: 0, y1: LID.h }); } }
      else l.t += dt;
    }
    if (g.haul) {
      this.returning ??= new ReturnTraps(g, this.ball);
      this.returning.step(dt, g, ev, this.ball);
    } else this.roll(dt, g, ev);
  }
  // 麻球：走过山顶它就松了，沿着坡滚下来，一直追到两只碗中间卡住
  roll(dt, g, ev) {
    const b = this.ball, m = g.m, live = m.mode === 'play' && !(m.ghost > 0); b.t += dt;
    if (b.st === 'top') { if (live && m.y > 2.2 && Math.hypot(m.x - RICE.x, m.z - RICE.z) < 2.2 && (m.z < RICE.z + 0.35 || Math.hypot(m.x - b.x, m.z - b.z) < 1.2)) { b.st = 'loose'; b.t = 0; ev('ball_loose', 1, b.x, b.y, b.z); g.noise(b.x, b.z, 0.5, 'ball'); } return; }
    if (b.st === 'loose') { b.roll = Math.sin(b.t * 26) * 0.05 * (1 - b.t / 0.6); if (b.t > 0.6) { b.st = 'roll'; b.t = 0; b.v = 1.1; } return; } // 晃两下才滚
    if (b.st === 'stuck') return;
    b.v = Math.min(4.35, b.v + (b.t < 1.6 ? 3.15 : 1.55) * dt); if (g.over && g.over.kind === 'ball') b.v = Math.max(0, b.v - 9 * dt); /* 粘上老鼠以后半秒就停住，看得清它贴在球上 */ const R = BALL.rail; let left = b.v * dt; const x0 = b.x, z0 = b.z;
    let bx = b.x - b.off, bz = b.z; while (left > 0 && b.i < R.length - 1) { const q = R[b.i + 1], dx = q[0] - bx, dz = q[1] - bz, d = Math.hypot(dx, dz); if (d <= left) { bx = q[0]; bz = q[1]; left -= d; b.i++; } else { bx += dx / d * left; bz += dz / d * left; left = 0; } }
    const end = clamp((bz - BALL.stuck) / 2.2); b.off += clamp(clamp(m.x - bx, -0.45, 0.45) * end - b.off, -0.6 * dt, 0.6 * dt); { const e = BALL.r + GAP.r - 0.01, dz = bz - GAP.z, lim = Math.abs(dz) < e ? Math.max(0, GAP.half + GAP.r - Math.sqrt(e * e - dz * dz)) : 9; b.x = clamp(bx + b.off, -lim, lim); b.off = b.x - bx; } b.z = bz; // 会稍微朝老鼠那边偏一点；挨着两只大碗的碗沿滑过去，不插进碗里
    const gy = this.rest(b.x, b.z); b.vy -= 11 * dt; b.y += b.vy * dt; if (b.y <= gy) { if (b.vy < -2.4) { ev('land', 0.8, b.x, gy, b.z); b.vy *= -0.28; } else b.vy = 0; b.y = gy; } b.d += Math.hypot(b.x - x0, b.z - z0); b.yaw = Math.atan2(b.x - x0, b.z - z0); b.roll = b.d / BALL.r; b.tick = (b.tick || 0) - dt; if (b.tick <= 0) { b.tick = 0.33; ev('ball_roll', clamp(b.v / 3.4), b.x, b.y, b.z); }
    if (live && Math.hypot(m.x - b.x, m.z - b.z) < BALL.r + 0.02 && m.y < b.y + BALL.r * 0.7 && m.y > b.y - BALL.r - 0.5) { g.hurt('ball', { a0: b.roll, a1: 2 * Math.PI - 1.7, dir: b.yaw }); } /* 老鼠贴在球面的哪儿（view_mouse.js 用）：从靠镜头这一面翻到球顶上，一直看得见 */
    if (b.i >= R.length - 1) { b.st = 'stuck'; b.t = 0; ev('ball_stuck', 1, b.x, b.y, b.z); g.noise(b.x, b.z, 0.9, 'ball'); this.w.solids.push(this.plug = { x: b.x, z: b.z, r: BALL.r, y0: 0, y1: BALL.r * 2 }); this.free(m); }
  }
}
