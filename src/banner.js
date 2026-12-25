// 每一关的大字什么时候出来：总共 1.3 秒，只在安全的时候出。前面近处有陷阱、猫站住竖耳朵或抬头，就等一等；
// 等了 3.5 秒还不安全就不出了（左上角的小字一直有）；已经出来了又遇到危险，马上收。只有数学，main.js 拿去控制界面
import { POT, RICE, BALL } from './layout.js';
export const SHOW = 1.3, WAIT = 3.5, FADE = 0.16; // 秒
const LINE = [99, 25.2, 9.7, -3.9, -17.9], NEAR = 14; // 过了哪条线就算到了（比分关线早一点点，好赶在陷阱前面出完）
// 还有几秒碰到危险：按现在的速度往前跑
export function clear(g) {
  const m = g.m, v = Math.max(m.speed, 1.6), T = g.traps, b = T.ball; if (b.st === 'loose' || b.st === 'roll') return 0; const pot = Math.hypot(m.x - POT.x, m.z - POT.z) - POT.R; if (pot < 0.3) return 0; let d = m.z > POT.z ? pot - 0.3 : 99;
  const at = (x, z, r) => { if (z < m.z + 0.4) d = Math.min(d, Math.hypot(m.x - x, m.z - z) - r); }; for (const s of T.snaps) if (s.t < 0) at(s.x, s.z, 0.75); for (const l of T.lids) if (l.st !== 'down') at(l.x, l.z, 1); if (b.st === 'top') at(BALL.x, RICE.z + 0.35, 0.8); return Math.max(0, d) / v;
}
const close = (g, c) => Math.abs(c.z - g.m.z) < NEAR, up = c => c.st === 'stop' || c.st === 'look' || c.st === 'aim' || c.st === 'slap';
export class Banner {
  constructor() { this.sec = -1; this.t = -1; this.want = 0; }
  // 每步叫一次。sec 变了 = 左上角该换字；返回 'show' 出大字、'hide' 收
  step(g, dt) {
    const m = g.m; let s = g.section; while (s < 4 && m.z < LINE[s + 1]) s++; if (s !== this.sec) { this.sec = s; this.want = WAIT; if (this.t >= 0) { this.t = -1; return 'hide'; } }
    if (this.t >= 0) { this.t += dt; if (this.t >= SHOW) this.t = -1; else if (this.t < SHOW - FADE && (g.over || g.win || clear(g) < 0.12 || g.cats.some(c => up(c) && close(g, c)))) { this.t = -1; return 'hide'; } return null; }
    if (this.want > 0) { this.want -= dt; if (!g.over && !g.win && clear(g) >= 0.95 && !g.cats.some(c => close(g, c) && (up(c) || c.st === 'down' || c.alert || c.wait < 0.7))) { this.want = 0; this.t = 0; return 'show'; } } return null;
  }
}
