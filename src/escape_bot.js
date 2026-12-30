// 只送按键。返程镜头朝 +z，A 往 +x，D 往 −x。straight 始终按 Shift+W。
// clean 熟手看菜林让路、取补给、过桥。edge 沿用贴边和蒸笼背街，bridge 指定中路作对照。
// newbie 记得去程的岔路，十次/秒换方向，看见影子后再反应，重试会熟悉些。
// 躲：newbie 被追了，就近找一个看得见、走得直的藏身处，蹲下，等猫的图标变成问号、光斑转开，再溜。
//   只看玩家也看得见的：猫头上的图标（追、找）、桌布上的光斑、闻声、爪影。猫心里的钟一个都不读。
// 对照：newbie-run 一样的手脚，从不躲，一路硬跑。crawl 一直蹲着爬。
// attempt 从 0 起。同种子同次数的走法可以重放。
import { KEY, RUN, G } from './mouse.js';
import { FALL } from './cats.js';
import { FOOT } from './escape_traps.js';
import { SURF } from './world.js';
import { rng } from './rng.js';
import { NOOKS } from './escape_nooks.js';

const forest = [
  [0, -25.32], [-3.52, -25.3], [-3.52, -23.24], [-3.02, -21.88],
  [-3.56, -20.68], [-3.6, -18.78]
];
const cutting = [[0, -25.3], [0, -23.88], [0, -21.5], [0, -18.75]];
const near = [
  [-5.9, -18.48], [-6.12, -15.86],
  [-5.8, -12.56], [-4.96, -10.91], [-6.13, -9.14], [-6.16, -4.64],
  [-5.07, -3.02], [-5.04, -1.81], [-6.3, .32], [-6.53, 3.48],
  [-6.09, 4.57], [-6.09, 8.37]
];
const far = [
  [6.03,-18.53], [6.11,-15.56], [5.08,-14.1], [6.09,-12.57],
  [6.12,-8.66], [4.82,-6.7], [4.85,-5.58], [6.08,-4.12], [6.34,.41],
  [6.48,3.5], [5.6,4.43], [4.85,5.79], [5.89,8.47]
];
const backStreet = [[-6.09, 9.57], [-5.07, 11.39], [-3.32, 11.42], [-3.32, 21.55], [-.94, 21.75]];
const middle = [[-1.15, 8.62], [-.23, 9.05], [-.21, 11.32], [.12,13.1], [-.18,18.5], [.28,21.28]];
const cups = [[-.27, 23.12], [-1.65, 24.65], [-3.24, 24.97], [-3.35, 38.6]];
const mirror = points => points.map(([x,z])=>[-x,z]);
const rice = [[0,-16.6], [.8,-15.1], [1.86,-13.97], [1.8,-10.1], [1.66,-7.05], [.35,-2.8], [.1,8.9]];
const F = KEY.fwd, B = KEY.back, A = KEY.left, D = KEY.right, R = KEY.run;
const keys = [F, F|A, A, B|A, B, B|D, D, F|D];
const dir = (x, z) => keys[(8 + Math.round(Math.atan2(x, z) * 4 / Math.PI)) % 8];
const input = k => ({ k, yaw: 3.1416, pitch: .12 });

export class EscapeBot {
  constructor(g, { kind = 'newbie', attempt = 0 } = {}) {
    this.g = g; this.kind = kind; this.clean = ['clean','edge','bridge'].includes(kind);
    this.practice = Math.min(2, attempt);
    this.rand = rng(g.seed ^ 0xe5ca9e ^ (attempt * 7919));
    const right = !this.clean && this.rand() < .43;
    const main = right || !this.clean && this.rand() < .5;
    this.lane = right ? '+' : '-'; this.street = main ? 'mid' : 'back';
    this.path = [...(right ? cutting : forest), ...(right ? far : near),
      ...(right ? mirror(middle) : main ? middle : backStreet), ...cups];
    const cross = !this.clean && this.rand() < .22;
    if (kind === 'bridge' || kind === 'newbie-bridge' || (cross && kind === 'newbie')) this.cross();
    this.delay = this.clean ? .11 + this.rand() * .06 : .27 + this.rand() * .16 - .035 * this.practice;
    // 路熟、反应快慢分开抽，别因为换了岔路顺带换掉前半程的按键。
    this.caution = rng(g.seed ^ 0x3468 ^ (attempt * 7919))();
    this.i = this.k = this.tick = this.backs = 0;
    this.throwAt = this.jumpAt = this.walkTo = this.check = 0;
    this.heard = g.events.length; this.ear = -Infinity;
    this.aims = new Map(); this.dive = 0;
    this.savvy = this.clean || rng(g.seed ^ 0x2c1f ^ (attempt * 7919))() < .75 + .1 * this.practice; // 新手四个里有三个看得懂白汽能躲
    this.hides = ['newbie', 'newbie-edge', 'newbie-bridge'].includes(kind);
    this.luck = rng(g.seed ^ 0x71de ^ (attempt * 7919)); this.tried = new Set(); this.nook = null; this.redAt = this.markAt = 0; this.sniffs = [];
  }

  // 从这里到那里，一路走得通、看得见
  line(x, z) {
    const { m, world: w } = this.g, d = Math.hypot(x - m.x, z - m.z), n = Math.ceil(d / .12);
    for (let i = 1; i <= n; i++) { const X = m.x + (x - m.x) * i / n, Z = m.z + (z - m.z) * i / n; if (w.blocked(X, Z, .02) || Math.abs(X) > 6.75) return false; }
    return w.see(m.x, m.y + .5, m.z, x, .3, z);
  }

  // 返回要按的键，或者 null：不躲，照常走
  hide() {
    const { g, luck } = this, { m, t } = g, red = g.haul.hunt.mode !== 'search', nerve = .34 - .06 * this.practice;
    // 图标变红、变问号，都要过一会儿才反应过来
    if (red) { this.markAt = 0; this.redAt ||= t; } else { this.redAt = 0; this.markAt ||= t; }
    if (g.haul.hunt.mode === 'final' || m.z < -19.6 /* 刚撞完头，菜林里先跑再说 */ || this.lane === 'bridge' && m.z > -15.4 && m.z < 8.4 && !(m.z > -8.4 && m.z < -4.6) /* 上桥以前可以在锅前先躲一躲 */ || m.air || m.y > .5) { this.nook = null; return null; }
    const N = this.nook;
    if (!N) {
      if (!this.redAt || t - this.redAt < nerve || t < (this.rest || 0)) return null;
      let best = 6.2, s = null;
      NOOKS.forEach((q, i) => {
        if (this.tried.has(i) || q.shed != null && g.traps.returning?.sheds[q.shed].t >= 0 || q.z < m.z - 1) return;
        const d = Math.hypot(q.x - m.x, q.z - m.z) + (q.z < m.z ? 2 : 0) + (q.shed != null ? -.6 : 0);
        if (d < best && this.line(q.x, q.z)) { best = d; s = { ...q, i }; }
      });
      if (!s) return null;
      this.tried.add(s.i);
      if (luck() > .8 + .07 * this.practice) return null; // 没留意到那儿能躲
      this.nook = { ...s, at: t, st: 'go', wait: 1 + 1.3 * luck(), tired: 4.6 + 2 * luck(), k0: 0 };
      return this.hide();
    }
    const dx = N.x - m.x, dz = N.z - m.z, d = Math.hypot(dx, dz);
    const leave = quiet => { this.nook = null; this.rest = t + 1.3; this.sneak = quiet ? t + 1.8 + 2.4 * luck() : 0; this.near(); return null; };
    if (N.st === 'go') {
      if (d < .26 || t - N.at > 2.6 && d < .6) { N.st = 'in'; N.at = t; return KEY.duck; }
      if (t - N.at > 3.2) return leave();
      return dir(dx - .06 * m.vx, dz - .06 * m.vz) | (d > .7 ? R : 0);
    }
    // 光斑在哪：桌布上看得见。离要走的路远了，才算溜得掉
    const spot = Math.min(...g.cats.map(c => c.look > .5 ? Math.min(Math.hypot(c.gaze.x - m.x, c.gaze.z - m.z), Math.hypot(c.gaze.x - m.x, c.gaze.z - m.z - 2.2)) : 9));
    const near = this.sniffs.filter(q => t - q < 1.3).length >= 2; // 闻声一声接一声：过来了
    if (near && t - N.at > 1) return leave(false);
    if (red && t - N.at > 1.9 + nerve) return leave(false);
    if (!red && t - this.markAt > N.wait && (spot > 2.9 || t - N.at > N.tired)) return leave(spot < 4.5 && luck() < .6);
    return KEY.duck | (d > .3 ? dir(dx, dz) : 0);
  }

  // 从藏身处出来，接回路线上走得过去的那一点
  near() {
    const { m } = this.g; let best = Infinity, pick = this.i;
    for (let i = 0; i < this.path.length; i++) {
      const [x, z] = this.path[i]; if (z < m.z - .6) continue;
      const d = Math.hypot(x - m.x, z - m.z) + (this.line(x, z) ? 0 : 5);
      if (d < best) { best = d; pick = i; }
    }
    this.i = pick; this.check = 0;
  }

  cross() {
    this.lane = 'bridge'; this.street = 'mid';
    this.path = [...cutting, ...rice, ...middle.slice(1), ...cups];
  }

  // 补给在米山脚下。看见菜梗让开，先穿过去，等看清踏脚笼再决定要不要上山。
  choose() {
    const {m, world:w, traps, snacks:s} = this.g;
    if (this.kind === 'edge' || this.kind === 'newbie-edge' || this.lane === 'bridge' || !traps.returning?.cleared) return;
    if (!this.cut && m.z < -23 && Math.abs(m.x) < 1.5 && !w.blocked(0,-23.95,.02) &&
        (this.clean || this.caution > .1 - .03*this.practice)) {
      this.cut = true;
      this.path = [...cutting, ...this.path.slice(this.lane === '+' ? cutting.length : forest.length)];
      this.i = this.check = 0;
    }
    if (m.z < -19.8 || m.z > -16 || Math.abs(m.x) > 2.4) return;
    const p = s.refill;
    const food = p?.st === 'table' && s.bag.length < 3 &&
      w.see(m.x,m.y+1.4,m.z,p.x,p.y+.3,p.z);
    if (this.clean || this.caution > (food ? .16 : .38) - .06*this.practice) {
      this.cross();
      this.i = cutting.length - 1; this.check = 0;
    }
  }

  // 敲中了以后，从起身的那段继续。立在桥上或浮块上要重新找落点。
  resume() {
    const { m, backs } = this.g;
    this.backs = backs; this.k = this.tick = this.check = 0;
    this.land = null; this.retry = false; this.nook = null; this.redAt = this.markAt = 0; this.tried.clear();
    if (m.plat >= 0) this.lane = 'bridge';
    let best = Infinity;
    for (let i = 0; i < this.path.length; i++) {
      const [x,z] = this.path[i];
      const d = Math.hypot(x - m.x, z - m.z) + Math.max(0, m.z - z) * 2;
      if (d < best) { this.i = i; best = d; }
    }
  }

  // 上米山连跳，顺着筷子走，踩蘑菇、豆腐和藕片过锅。
  bridge() {
    const {m, world:w, t} = this.g;
    if (!m.air && m.y < .45 && m.z > -12.6 && m.z < -8) this.retry = true;
    if (this.retry) {
      // 没跳上米碗，退到笼顶站稳再试。
      const d = Math.hypot(FOOT.x-m.x, FOOT.z-m.z);
      if (d < .56 || m.z < -14) this.retry = false;
      return d < .56 ? 0 : dir(FOOT.x-m.x, FOOT.z-m.z) | (m.held || m.air ? 0 : KEY.jump);
    }
    if (!m.air && m.y < .65 && m.z > -7 && m.z < -3) {
      // 从桥上摔下来，回锅边的横街绕行，别迎着锅壁一直跳。
      const right = m.x > 2;
      this.lane = right ? '+' : '-';
      this.path = right ? [[4.6,-5.02], ...far.slice(7), ...mirror(middle), ...cups] :
        [[-3.4,-4.81], ...near.slice(6), ...middle, ...cups];
      this.i = this.check = 0;
      return this.steer();
    }
    if (m.z < -12.52 && m.y < 1.27) {
      const jump = !m.air && !m.held && m.z > -15.12;
      return dir(FOOT.x - m.x - .08*m.vx, .62) | R | (jump ? KEY.jump : 0);
    }
    if (m.z < -2.58) {
      const b = w.sticks;
      const x = b.x + Math.min(b.t1 - .3, (m.z + .37 - b.z) / b.dz) * b.dx;
      return dir(x - m.x - .06*m.vx, .31) | (m.z < -4.1 ? R : 0);
    }
    if (m.ledge) return 0;
    if (m.z > 6.65) return dir(-m.x,.86) | R;
    if (!this.land || (!m.air && m.plat !== this.from)) {
      // 筷子末端还在往前跑，熟手能借速度直跳第二块。没助跑从最近的藕片起步。
      const launch = this.clean && m.plat < 0 && m.vz > 1.3;
      const i = m.plat < 0 ? (launch ? 4 : 5) : m.plat < 12 ? m.plat - 1 : [3,8,1,10,5,11][m.plat-12];
      const next = [0,6].includes(m.plat) ? {x:0,y0:1.2,z:7.12} : w.plats[i];
      // 新手认得要往哪跳，估计落点时会偏一点，重跑才熟悉浮块大小。
      const miss = this.clean ? 0 : .28 - .06*this.practice;
      this.land = {x:next.x + miss*(2*this.rand()-1), y:next.y0, z:next.z + miss*(2*this.rand()-1)};
      this.from = m.plat;
      this.takeoff = t + (this.clean ? launch ? 0 : .03 + .05 * this.rand() : .8 + 1.2 * this.rand() - .18*this.practice);
    }
    const p = this.land, dx = p.x - m.x, dz = p.z - m.z;
    const cloud = this.steam(p); if (cloud !== null) return cloud;
    if (!m.air && this.pressed()) this.takeoff = t; // 影子压在脚下这块上：别等了，跳
    if (!m.air) return t < this.takeoff || (!this.clean && m.speed > .7) ? 0 : dir(dx,dz) | KEY.jump | R;
    // 新手看脚下和落点间的空隙，快到时松开方向；熟手会估算余下的腾空时间。
    if (!this.clean) return Math.hypot(dx,dz) < .56 || dx*m.vx + dz*m.vz <= 0 ? 0 : dir(dx,dz) | R;
    const time = Math.max(.08, (m.vy + Math.sqrt(Math.max(0, m.vy*m.vy + 2*G*(m.y-p.y)))) / G);
    const ax = dx / time - m.vx, az = dz / time - m.vz;
    return Math.hypot(ax,az) < .5 ? 0 : dir(ax,az) | R;
  }

  // 大白汽看得见：被追着、脚下这块正罩在汽里，就蹲着等猫的图标变成问号，再等一口气。汽薄了、脚下快没顶了就走
  steam(p) {
    const { m, world: w, traps, haul, t } = this.g, V = traps.returning, H = haul.hunt;
    if (m.air || m.plat < 0 || !V || this.kind === 'newbie-run' || this.savvy === false) return null;
    const open = this.g.cats.some(c => !c.bait && !(c.away > 0) && Math.abs(c.z - m.z) < 7 && !c.fogged(this.g)); // 汽没隔在中间，蹲着没用
    const here = V.mist(m.x, m.z), next = V.mist(p.x, p.z), q = w.plats[m.plat], sunk = q.dy < -.6 * q.depth;
    if (here < .35) { this.inside = 0; if (next > .6 && H.mode !== 'search') this.takeoff = Math.min(this.takeoff, t + (this.clean ? 0 : .35)); return null; } // 前头那块在汽里：快进去
    this.inside ||= t;
    if (H.mode !== 'search') this.calm = 0; else this.calm ||= t;
    if (sunk || open && H.mode !== 'search' || here < .75 && t - this.inside > .5) return null;
    const stay = !this.calm || t - this.calm < (this.clean ? .35 : .5);
    if (!stay) { this.takeoff = Math.min(this.takeoff, t + (this.clean ? 0 : .25)); return null; }
    return KEY.duck;
  }

  steer() {
    const { m, t } = this.g;
    this.choose();
    if (this.lane === 'bridge' && m.z > -15.49 && m.z < 8.4) return this.bridge();
    // 在笼脚边起身，先退到两排蒸笼之间的横街再绕进去。
    if (this.street === 'back' && m.x < -4.75 && m.z > 11.65 && m.z < 13.3)
      return dir(-4.8-m.x, 11.35-m.z) | R;
    let [x, z] = this.path[this.i];
    while (this.i < this.path.length - 1 && (Math.hypot(x - m.x, z - m.z) < .39 || m.z > z + .55)) {
      [x,z] = this.path[++this.i]; this.check = 0;
      if (!this.clean && this.rand() < .72 - .09 * this.practice && this.kind !== 'newbie-run') this.walkTo = t + 1.1 + 1.55 * this.rand();
    }
    // 塔倒了就蹲着走完这个门洞。
    if (Math.abs(m.x) < 1 && m.z > 8.86 && m.z < 10.97 && this.g.traps.returning?.tower?.down)
      return dir(-m.x, .62) | KEY.duck;
    let dx = x - m.x, dz = z - m.z;
    const d = Math.hypot(dx, dz);
    if (d < this.closest - .12 || !this.check) { this.closest = d; this.check = t; }
    // 碰到碟沿或走偏：先跳，再从另一侧试一次。
    let jump = 0;
    if (t - this.check > .45 && t > this.jumpAt && !m.air) {
      jump = KEY.jump; this.jumpAt = t + 1;
    }
    if (t - this.check > 1.5) { this.check = t; this.closest = d; dx += m.x < -5.5 ? 1 : -1; }
    if (d > 1.2) { dx *= 1.2 / d; dz *= 1.2 / d; }
    const wobble = this.clean ? 0 : (.17 - this.practice * .03) * Math.sin(4 * t + this.g.seed);
    // 茶杯巷出口前找双爪的缝，锅耳边防着踩空。
    const careful = !this.clean && (m.z > 24 && m.z < 31 || Math.abs(m.x) > 5.45 && m.z > -4 && m.z < 4.5);
    return dir(dx - .07 * m.vx + wobble, dz - .07 * m.vz) | jump | (this.walkTo > t || careful ? 0 : R);
  }

  // 影子就压在自己站的地方（要先看见，再反应过来）
  pressed() {
    const { m, cats } = this.g;
    return cats.some(c => c.st === 'aim' && this.aims.has(c) && c.t >= this.aims.get(c) && Math.hypot(c.hit.x - m.x, c.hit.z - m.z) < 1.1);
  }
  // 窄路上横切不了：影子落在前头，看见了就松手站住，等它拍完
  halt(k) {
    const { m, cats } = this.g;
    for (const c of cats) {
      if (c.st !== 'aim' && !(c.st === 'slap' && !c.did)) { this.aims.delete(c); continue; }
      if (!this.aims.has(c)) this.aims.set(c, this.delay + (this.clean ? 0 : .19 * (this.rand() - .5)));
      if (c.st === 'aim' && c.t < this.aims.get(c) || c.hit.y < .6 || Math.abs(c.hit.x - m.x) > 1.1) continue;
      const ahead = c.hit.z - m.z; if (ahead > -.2 && ahead < 1.1 + m.vz * .9) return 0;
    }
    return k;
  }

  // 看见影子才开始反应。两只同时扑时，两边都要看。
  dodge(k) {
    const { m, cats, world } = this.g;
    const paws = [];
    for (const c of cats) {
      const swipe = c.swipe;
      if (c.st !== 'aim' && !(c.st === 'slap' && (!c.did || swipe && !swipe.done))) { this.aims.delete(c); continue; }
      if (!this.aims.has(c)) this.aims.set(c, this.delay + (this.clean ? 0 : .19 * (this.rand() - .5)));
      if (c.st === 'aim' && c.t < this.aims.get(c)) continue;
      // 横向的长影子会扫过来。没赶到就让它先过去，已经冲过就别回头。
      if (swipe && (m.x - swipe.to) * c.side > -.64) {
        const left = (c.st === 'aim' ? c.aimT : 0) + FALL + swipe.duration - c.t;
        if (m.z + Math.max(m.vz,1.9)*left > swipe.z - .8)
          return m.z >= swipe.z ? F|R : this.clean && m.z > swipe.z - 1.12 ? B|R : 0;
      }
      paws.push({x:c.hit.x, z:c.hit.z, r:c.paw, left: (c.st === 'aim' ? c.aimT : 0) + FALL - c.t});
    }
    if (!paws.length) { this.dive = 0; return k; }
    if (!this.clean) {
      // 第一次只顾正前方：影子压在脚下就横切，窄路来不及换边时先松手。
      if (this.dive > this.g.t) return this.brake;
      const p = paws.find(p => Math.hypot(p.x - m.x - m.vx * p.left, p.z - m.z - m.vz * p.left) < 1);
      if (!p) return k;
      const side = p.x < m.x ? 1 : -1;
      const narrow = Math.abs(m.x + side) > 6.7 || world.blocked(m.x + side * .7, m.z + .3, m.y);
      this.brake = narrow ? (p.z < m.z + .3 ? F | R : 0) : (side === 1 ? A : D) | R;
      this.dive = this.g.t + .27;
      return this.brake;
    }
    // 估计现在按住某个方向，到拍下时会在哪。墙边不能横切就刹车。
    const safe = key => {
      const vx = !!(key & A) - !!(key & D), vz = !!(key & F) - !!(key & B);
      const speed = (key & R ? RUN : 1.9) / (Math.hypot(vx, vz) || 1);
      const tx = speed * vx, tz = speed * vz;
      const turn = Math.hypot(tx - m.vx, tz - m.vz) / (m.air ? 9 : 17);
      for (const p of paws) {
        const dt = Math.max(0, p.left), u = Math.min(dt, turn);
        const drift = turn ? u * (1 - .5 * u / turn) : 0;
        const x = m.x + m.vx * drift + tx * (dt - drift), z = m.z + m.vz * drift + tz * (dt - drift);
        if (Math.hypot(x - p.x, z - p.z) < p.r + .16) return false;
        if (Math.abs(x) > 6.78 || world.blocked(x, z, m.y) || world.blocked((m.x+x)/2, (m.z+z)/2, m.y)) return false;
      }
      return true;
    };
    if (safe(k)) return k;
    const side = m.x < paws[0].x ? D : A, other = side === D ? A : D;
    for (const s of [F|R|side, F|R|other, 0, side|R, other|R, B|R]) if (safe(s)) return s;
    return k;
  }

  step() {
    const { g } = this;
    if (g.done || g.over || g.finish) return input(0);
    if (!g.haul) return { k: g.win ? 0 : KEY.grab, yaw: 0, pitch: 0 };
    if (this.kind === 'straight') return input(F | R);
    if (this.backs !== g.backs) this.resume();
    if (this.tick-- > 0) return input(this.k);
    this.tick = this.clean ? 2 : 5;
    if (this.kind === 'crawl') { const k = this.steer() & ~(R | KEY.jump) | KEY.duck; return input(this.k = k); }
    const cover = this.hides ? this.hide() : null;
    let steering = cover ?? this.steer();
    if (cover === null && this.sneak > g.t && g.haul.hunt.mode === 'search') steering &= ~R;
    // 筷子上和笼塔底下没有横切的空间。
    const narrow = (steering & KEY.duck) && cover === null || this.lane === 'bridge' &&
      (g.m.surf === SURF.stick || g.m.z > -6.9 && g.m.z < 6.8);
    const k = narrow ? this.halt(steering) : this.dodge(steering);
    this.k = k & ~KEY.jump;
    // 熟手在菜林里先闪，把点心留到出林上米山。新手听到竖耳提示才反应。
    while (this.heard < g.events.length) {
      const e = g.events[this.heard++];
      if (e.name === 'ear') this.ear = e.t;
      if (e.name === 'sniff') this.sniffs.push(e.t);
    }
    const alert = g.t - this.ear;
    const toss = this.clean ? g.m.z > cutting.at(-1)[1] && g.cats.some(c => c.st === 'look' && c.sus > .4)
      : alert >= this.delay && alert < .65;
    if (g.snacks.bag.length && g.t >= this.throwAt && !g.m.air && toss) {
      this.throwAt = g.t + 1.6;
      return input(k | KEY.grab);
    }
    return input(k);
  }
}
