import { spinRun } from './spin_cats.js';
// 总控：每一步 1/60 秒，把老鼠、两只猫、陷阱、红汤、茶杯、桃子串起来。只吃「这一步按了什么、镜头朝哪」，吐出状态和事件。
// 一局 = 三条命（LIVES）。同一个种子 + 同一个 help + 同一串输入 = 一模一样的结果。三条都用完才算输，新开一局。
// 被打中 → hurt()。over 里有 spare：还有命，SPARE_T 秒以后 revive() 放回最近的安全地方接着跑；没有 spare：真的输了，LOSE_T 秒以后 done。时间一直走，不扣进度
// help：暗中帮忙，0 到 0.3，猫整个慢这么多（main.js 按连着输了几次给，不告诉玩家）
import { returnHome } from './return_home.js';
import { arrive, finishStep } from './escape_end.js';
import { startHunt, rattled, WAKE } from './escape_hunt.js';
import { World, SURF } from './world.js';
import { Snacks } from './snacks.js';
import { Mouse, KEY, hard } from './mouse.js';
import { Cat, sight, quiet, GULP, CAMP, GRAZE } from './cats.js';
import { Traps } from './traps.js';
import { TABLE, START, GOAL, CUP, POT, BALL, SECTIONS, sectionAt, BARE } from './layout.js';
import { rng } from './rng.js';
export const DT = 1 / 60, LOSE_T = 1.6, LIVES = 3, SPARE_T = 1.05, GHOST = 2, AWAY = [4.2, 1.6, 1.3], HOME = 4, FARTHEST = 9, WIN = { tug: 0.5, hop: 1.0, land: 1.85, cats: 2.08, bonk: 3.0, hit: 0.27, run: 3.28, stop: 5.08, end: 6.95, back: 2.35 }; // LIVES：几条命；SPARE_T：掉一条命，躺多久接着跑；GHOST：接着跑以后几秒没人抓；AWAY：抓到你的那只猫、另一只猫，几秒不抬头；最后一个数是在最后一桌时的另一只（不然掉一条命就等于白送一趟空桌布）；HOME：往回最多几个单位。tug：往后退着拉绸带；hop：大桃子从塔尖滚下来，在塔身上弹一下；land：落到头上；back：退到离桃塔多远。bonk：两只猫从起跳到滑下去一共多久；hit：其中额头撞上的那一刻
export const RUNSND = { t: 0.8, loud: 0.22, calm: 0.6 }; // 连着跑 t 秒响一声，多响；calm：不跑了，攒着的退得多快（退得慢，一冲一停也占不到便宜）
// 连着输了几次 → 猫慢多少：每次 6%，最多 30%。赢了清零。不告诉玩家
export const helpOf = lost => Math.min(0.3, 0.06 * Math.max(0, lost));
export const KINDS = ['cat', 'trap', 'basket', 'soup', 'ball', 'fall'];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };

// 对应 layout.js 的两排主路和六块支路。-1 代表朝筷子桥。
const NEXT_PLAT = [1, 2, 3, 4, 5, -1, 7, 8, 9, 10, 11, -1, 4, 9, 2, 17, -1, -1];

import { TRAY, Turntable, aboard } from './turntable.js';

export class Game {
  constructor(bake, seed = 1, { help = 0, v, tray = v == null || v >= 6, turn = false, escape = false, bag = 0, trip = false, cargo = null, receipt = null } = {}) {
    this.seed = seed; this.help = clamp(help, 0, 0.3); this.hits = 0; this.crumbs = []; this.gnd = 0; this.backs = 0; /* 接着跑过几次 */ this.ducks = 0; this.ducked = false; this.deaths = []; /* 每条命怎么掉的 */ this.lesson = null; this.warned = -9; this.close = -9; this.world = new World(bake); this.n = 0; this.t = 0; this.events = []; this.sum = 2166136261; this.m = new Mouse(this.world, START.x, START.z, START.yaw); this.cats = [new Cat('orange', seed), new Cat('black', seed)]; this.traps = new Traps(this.world);
    this.over = null; this.win = null; this.spotted = 0; this.loud = 0; this.near = null; this.cup = { x: CUP.x, z: CUP.z, y: 0, yaw: 0 }; this.pk = 0; this.minZ = START.z; this.far = [START.x, 0, START.yaw]; this.shakes = []; this.brnd = rng(seed ^ 0xb0b); this.bub = 1; this.sunk = this.world.plats.map(() => 0); this.dash = 0; this.runT = 0; this.camp = { x: START.x, z: START.z, t: 0 }; this.sec = 0; this.snacks = new Snacks(this); this.log = { seed, v: 5, help: this.help, frames: [] };
    // 旧的逐帧记录按原桌面放。试玩直达只换出生点，照常顶杯、拉绸和掉命。
    if (tray) {
      this.tray = this.world.tray = new Turntable(this);
      this.log.v = 7;
      if (turn) {
        const c = {x:CUP.x, y:0, z:CUP.z+.59, yaw:0, plat:-1};
        this.log.turn = true;
        this.m.revive(c,0); this.sec = 4; this.near = 'cup';
        this.crumbs.push(c); this.far = [c.x,0,0]; this.minZ = c.z;
        for (const cat of this.cats) { cat.z = cat.fit(-32+cat.side*2); cat.tz = cat.z; }
      }
    }
    // 独立试跑。直接从桃塔拉绸，撞头后朝起点跑。新一局仍从原来的背包开始。
    if (trip) this.log.trip=true;
    if (escape) {
      this.log.escape = this.escape = true;
      this.log.bag = Math.min(3, Math.max(0, bag|0));
      if (cargo) {
        this.log.cargo=cargo.slice();
        this.log.bag=cargo.length;
      }
      this.snacks.arm(this,cargo || this.log.bag);
      if (receipt) this.log.receipt=this.receipt={...receipt};
      else this.sealMenu(0);
      this.sec=4; this.bestZ=GOAL.z+1.35;
      Object.assign(this.m, { x: GOAL.x, z: GOAL.z + 1.35, yaw: 0 });
      for (const c of this.cats) c.z = GOAL.z + 6;
    }
    this.ev = (name, vol = 1, x, y, z) => { const source = name === 'clink' ? x : undefined; if (typeof x !== 'number') { if (name === 'clink') this.noise(this.m.x, this.m.z, 0.16 + 0.42 * vol, 'clink'); else if (name === 'step_china' && this.m.speed > 2.9) this.noise(this.m.x, this.m.z, 0.22, 'china'); /* 在盘子上跑，哒哒哒也吵 */ x = this.m.x; y = this.m.y; z = this.m.z; } this.events.push({ n: this.n, source, t: +this.t.toFixed(4), name, x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), vol: +vol.toFixed(2) }); };
  }
  get done() { return !!(this.escaped || this.over && !this.over.spare && this.over.t >= LOSE_T || this.win && this.win.t >= WIN.end); }
  // 左上角和死因用脚下的关。sec 保留闯过的最远关，回头不重复播报，也不改变猫的速度。
  get section() { return sectionAt(this.over?.z ?? this.m.z); }
  get action() { if(this.haul)return this.over || this.finish ? null : this.snacks.bag.length ? 'throw' : null;
    return this.over || this.win || this.m.air ? null : this.near || this.snacks.action || (this.m.cup ? 'drop' : null); }
  get progress() { if(this.escape)return clamp((this.bestZ+31)/68.5); return clamp((START.z - this.minZ) / (START.z - GOAL.z - 1)); }
  get left() { return Math.max(0, LIVES - this.hits); } // 还剩几条命
  // 响声：最近的、听得见的那只猫会过去看；很响的话两只都去
  noise(x, z, loud, why) { this.loud = Math.max(this.loud, clamp(loud)); if (this.over || this.win) return; const R = 3 + 15 * loud, near = this.cats.filter(c => Math.abs(c.z - z) < R).sort((a, b) => Math.hypot(a.side * 7.6 - x, a.z - z) - Math.hypot(b.side * 7.6 - x, b.z - z)); if (near[0]) near[0].hear(x, z, loud, why); if (loud > 0.95 && near[1]) near[1].hear(x, z, loud, why); }
  shake(k, x = this.m.x, z = this.m.z) { this.shakes.push({ t: this.t, k, x, z }); } // 镜头震一下：多重、从哪里来（cam.js 按远近减弱）
  slap(cat, hit) { this.shake(1, cat.hit.x, cat.hit.z); if (hit) this.hurt('cat', { cat: cat.id, x: cat.hit.x, z: cat.hit.z }); else { this.noise(cat.hit.x, cat.hit.z, 0, 'paw'); const m = this.m, d = Math.hypot(m.x - cat.hit.x, m.z - cat.hit.z); if (m.mode === 'play' && d < cat.paw + GRAZE) { this.close = this.t; this.ev('close', 1 - clamp((d - cat.paw) / GRAZE) * 0.5); } /* 擦着边躲过 */ if ((!this.haul || rattled(this)) && m.mode === 'play' && !m.air && d < 3) { m.vy = 1.7; m.air = true; m.airT = 0; m.fallY = m.y; } } }
  // 被打中（猫拍、夹子、盖子、汤、麻球、掉下去都走这里）
  hurt(kind, info = {}) { if (this.over || this.win || this.m.ghost > 0 && kind !== 'soup' && kind !== 'fall') return; if(!this.escape)this.snacks.spill(this); this.hits++; this.lose(kind, { ...info, spare: this.hits < LIVES }); }
  // ———— 接着跑：一路记下站稳过的地方（crumbs），掉了命就挑一处放回去 ————
  // 这一处自己安不安全：离桌沿、汤、夹子、盖子、滚着的麻球都够远，站得下。空桌布上没处躲，不算
  safe(c) {
    if (Math.abs(c.x) > TABLE.x - 0.5 || Math.abs(c.z) > TABLE.z - 0.5 || c.z < BARE) return false; const T = this.traps, b = T.ball; if (!c.bridge && c.y > 0.9 && Math.hypot(c.x - POT.x, c.z - POT.z) < POT.R + 0.5) return false;
    for (const s of T.snaps) if (s.t < 0 && Math.hypot(c.x - s.x, c.z - s.z) < 1.2) return false; for (const l of T.lids) if (l.st !== 'down' && Math.hypot(c.x - l.x, c.z - l.z) < l.R + 0.45) return false;
    if ((b.st === 'loose' || b.st === 'roll') && c.z < BALL.stuck + 0.5 /* 在球后面的不用怕：放回去的时候球会摆回山顶 */) { let x = b.x, z = b.z; for (let i = b.i + 1; i < BALL.rail.length; i++) { const [u, v] = BALL.rail[i], dx = u - x, dz = v - z, q = clamp(((c.x - x) * dx + (c.z - z) * dz) / (dx * dx + dz * dz || 1)); if (Math.hypot(x + dx * q - c.x, z + dz * q - c.z) < BALL.r + 0.5) return false; x = u; z = v; } }
    const w = this.world, floor = w.ground(c.x, c.z, c.y + 0.05, 0.1);
    return floor.h >= 0 && Math.abs(c.y - floor.h) <= 0.15 && floor.id !== SURF.broth && floor.plat < 0 &&
      (!c.bridge || floor.id === SURF.stick) && !w.blocked(c.x, c.z, floor.h);
  }
  // 两只猫要是现在就抬头，看不看得见这里
  unseen(c) { return this.cats.every(q => { if (Math.abs(c.z - q.z) > q.K.far + 1 || TABLE.x - c.x * q.side > q.K.deep + 0.3) return true; return !sight(this.world, q, 1, c.x, c.y, c.z); }); }
  // 只在踩过的浮块上起步。左右两排依次通向筷子，零散浮块朝能接上的下一块。
  platformHome(i) {
    const w = this.world, p = w.plats[i], b = w.sticks;
    const next = w.plats[NEXT_PLAT[i]];
    const t = Math.max(0.5, (p.z - b.z) / b.dz);
    const target = next || { x: b.x + t * b.dx, z: b.z + t * b.dz };
    return { x: p.x, y: POT.broth + p.up, z: p.z, plat: i, yaw: Math.atan2(p.x - target.x, p.z - target.z) };
  }
  // 入汤先回脚下那一块。其余死因优先四单位内有遮挡的地面和桥。
  home() {
    if(this.haul)return returnHome(this);
    // 回到杯前，可立即选择顶杯或诱猫。活动盘上的脚印不作复活点。
    if(this.tray && this.over.z<BARE)return {x:CUP.x,y:0,z:CUP.z+.59,yaw:0,plat:-1};
    const O = this.over, dist = c => Math.hypot(c.x - O.x, c.z - O.z);
    const p = this.lastPlat;
    if (O.kind === 'soup' && p && dist(p) <= HOME) {
      const again = this.home0?.kind === 'soup' && this.home0.plat === p.plat;
      return { ...p, retry: again ? 2 : 1 };
    }
    const solid = this.crumbs.filter(c => c.plat < 0).map(c => ({ ...c, d: dist(c) })).sort((a, b) => a.d - b.d);
    const hidden = solid.find(c => c.d <= HOME && this.safe(c) && this.unseen(c));
    if (hidden) return hidden;
    if (p && Math.hypot(O.x - POT.x, O.z - POT.z) < POT.R + 0.5 && dist(p) <= HOME) return { ...p };
    // 已经过了锅，宁可借两秒保护起步，也别为了避猫送回对岸。
    const near = solid.find(c => this.safe(c));
    const back = solid.find(c => c.d <= FARTHEST && this.safe(c) && this.unseen(c));
    if (back && near && near.z < POT.z && O.z < POT.z && back.z > O.z + HOME) return near;
    return back || near || { x: START.x, y: 0, z: START.z, plat: -1 };
  }
  revive() {
    const O = this.over, m = this.m, w = this.world, c = this.home(), had = m.cup; this.over = null; this.backs++;
    if (c.plat >= 0) { const p = w.plats[c.plat]; p.dy = p.vy = p.load = 0; }
    c.y = w.ground(c.x, c.z, c.y + 0.05, 0.1).h;
    this.home0 = { ...c, x0: O.x, z0: O.z, kind: O.kind };
    if (!this.haul && this.traps.ball.st !== 'top' && c.z > BALL.stuck + 0.5) this.traps.redo();
    m.revive(c, GHOST); if (had || this.cup.z < BARE) { this.cup.x = CUP.x; this.cup.z = CUP.z; this.cup.yaw = 0; if (this.tray) this.tray.parked = false; } // 顶着茶杯被抓的：茶杯回到原来的地方
    if(this.haul) {
      this.haul.next=this.t+1.95;
      this.crumbs.length=0;
      this.lastPlat=null;
      m.rest=true;
    }
    if(this.tray && !this.escape)this.tray.restart();
    const by = this.cats.find(q => q.id === O.cat) || null; for (const q of this.cats) q.off(q === by ? AWAY[0] : c.z < BARE + 6 ? AWAY[2] : AWAY[1], c.z); if (this.haul) for (const q of this.cats) { q.st = 'walk'; q.look = 0; } /* 眼前一黑的工夫，爪子和头都收走了 */ this.runT = this.dash = this.loud = 0; this.camp = { x: m.x, z: m.z, t: 0 }; this.gnd = 0; this.near = null; this.ev('back', 0.8);
  }
  // 真的是怎么输的：只看记下来的事实。返回一个键，局末的小提示照它挑（hints.js）。smell：蹲着，可是离猫近，被闻到了
  why(kind, info) {
    const m = this.m; if (kind === 'cat') { const c = this.cats.find(c => c.id === info.cat), h = c.how, top = Object.keys(h).reduce((a, k) => h[k] > h[a] ? k : a, 'walk'); if (m.cup || top === 'cup') return 'cup'; if (c.cause === 'bare' || m.z < BARE) return 'bare'; if (top === 'duck' && c.nk > 0.5) return 'smell'; if (c.cause === 'run' || c.cause === 'china' || c.cause === 'clink' || c.cause === 'nose' || c.cause === 'camp' || c.cause === 'lid') return c.cause; if (this.runT > 1.2 || top === 'run') return 'seenrun'; if (c.slaps >= 2) return 'twice'; return top === 'duck' ? 'duck' : top === 'still' ? 'light' : 'lit'; }
    if (kind === 'soup') return m.why || 'wade'; if (kind === 'basket') return m.speed < 1 ? 'lidstop' : 'lidslow'; if (kind === 'fall') return m.why === 'jump' ? 'falljump' : 'fall'; return kind;
  }
  lose(kind, info = {}) { if (this.over || this.win) return; const m = this.m, why = this.why(kind, info); if (kind === 'cat') { const k = 0.8, x = m.x + (info.x - m.x) * k, z = m.z + (info.z - m.z) * k; if (!this.world.blocked(x, z, m.y, false)) { m.x = x; m.z = z; } } /* 爪子结结实实压在身上，不是擦着边 */ this.over = { kind, why, t: 0, ...info, x: m.x, y: m.y, z: m.z }; m.die(kind); if (kind === 'fall') { m.vy = -3; const c = Math.abs(m.x) > TABLE.x - 0.2 && Math.abs(m.z) < TABLE.z - 1 ? this.cats.find(c => c.side === Math.sign(m.x)) : null; if (c) { c.catch(m); this.over.cat = c.id; } } /* 从两边掉下去：正好掉进那边那只猫的嘴里 */ const end = info.spare ? 'hurt' : 'lose'; this.ev(kind === 'cat' || kind === 'ball' ? 'squash' : kind === 'soup' ? 'splash' : end, 1); if (kind !== 'soup' && kind !== 'fall') this.shake(kind === 'trap' ? 0.8 : 1); this.ev(end, 1); this.deaths.push({ kind, why, t: this.t, x: this.over.x, z: this.over.z, sec: this.section }); }

  // 同一道菜只亮一次。点心被拿去喂猫，已带到桃塔的成绩仍算。
  sealMenu(time) {
    const s=this.snacks;
    let {mask,score,gold}=s;
    for(const id of s.bag) {
      const p=s.items[id];
      mask |= 1<<p.kind; score+=p.pts;
      if(p.special)gold |= 1<<p.kind;
    }
    this.receipt={mask,score,gold,time};
  }

  // 连跑的交棒点。把上桌时就存好的留给小鼠，背上剩的带回家。
  turnBack() {
    this.sealMenu(this.t);
    this.cargo=this.snacks.bag.slice();
    this.escape=true; this.hits=0; this.bestZ=GOAL.z+1.35;
    this.lastPlat=this.home0=null;
    this.m.retry=this.m.ghost=0;
    this.traps.redo();
    for (const c of this.cats) { c.finishBait(); c.away=0; c.alert=null; }
    this.snacks.arm(this,this.cargo);
  }

  step(inp) { this.tick(inp); const m = this.m; for (const v of [m.x, m.y, m.z, m.yaw, this.cats[0].z, this.cats[1].z, this.traps.ball.z]) this.sum = Math.imul(this.sum ^ Math.round(v * 1e8), 16777619) >>> 0; }
  tick(inp) {
    if (this.escaped || this.escape && this.done) return;
    const k = inp.k | 0, m = this.m, w = this.world, ev = this.ev; this.log.frames.push([k, inp.yaw, inp.pitch || 0]); this.n++; this.t = this.n * DT; this.loud = Math.max(0, this.loud - DT * 0.55);
    if (this.finish) { finishStep(this,DT); return; }
    if ((this.bub -= DT) <= 0) { this.bub = 0.8 + this.brnd() * 1.4; const a = this.brnd() * 6.283, r = 1.4 + Math.sqrt(this.brnd()) * 3.6; ev('bubble', 0.35 + this.brnd() * 0.4, POT.x + Math.cos(a) * r, POT.broth, POT.z + Math.sin(a) * r); }
    w.plats.forEach((p, i) => { const s = p.dy < -p.depth * 0.85 ? 1 : p.dy > -p.depth * 0.3 ? 0 : this.sunk[i]; if (s !== this.sunk[i]) { this.sunk[i] = s; ev('bubble', s ? 0.9 : 0.6, p.x, POT.broth, p.z); } });
    if (this.over) { const O = this.over, t0 = O.t; O.t += DT; if (O.kind === 'fall' && O.cat) { const H = this.cats.find(c => c.id === O.cat).hit, u = clamp(O.t / GULP); m.x = O.x + (H.x - O.x) * u; m.z = O.z + (H.z - O.z) * u; m.y = O.y + (H.y - O.y) * u * (0.35 + 0.65 * u); if (t0 < GULP && O.t >= GULP) { O.eaten = true; this.shake(0.8); ev('squash', 0.9, H.x, H.y, H.z); } } else if (O.kind === 'fall') { const by = Math.abs(m.x) < 9.5 ? TABLE.benchY : TABLE.floorY; m.vy -= 11 * DT; m.y += m.vy * DT; if (m.y <= by) { m.y = by; if (m.vy < -3) { m.squash(-7); ev('squash', 0.8); m.vy *= -0.3; } else m.vy = 0; } } if (O.spare && O.t >= SPARE_T) this.revive(); }
    if (!this.haul) this.tray?.step(this, DT);
    this.snacks.tick(this, DT);
    if (this.win) {
      // 拉绸的那一下不能连扔。演出中松过再按住才算第二次。
      if (this.escape) { this.pk &= k; if (!(k & KEY.jump)) m.held=false; }
      this.finale(DT); w.tick(DT, -1);
      if (this.escape && this.win.t >= WIN.stop) {
        this.haul = { ...this.win, picked:0, start:this.t, next:this.t+WAKE, side:-1, hunt:startHunt(this) };
        this.win = null; m.mode = 'play'; this.crumbs.length=0;
        // 回程只保留已经停下的漆盘画面，脚底按普通桌面算。
        if (this.tray) { this.world.tray = null; this.tray.on = this.tray.moving = false; m.y = 0; }
        for (const c of this.cats) { c.bonk=0; c.dir=1; c.go('walk'); }
      }
      return;
    }
    if(this.haul && this.over){
      m.step(0,inp.yaw,DT,ev);
      for(const cat of this.cats)if(cat.st==='catch')cat.step(DT,this,ev);
      return;
    }
    // 茶杯巷渐快。只提步速，松键和蹲下仍能刹住，落爪的钟不加速。
    const dash = this.haul ? clamp((m.z-22)/11) : 0;
    { const p0 = m.plat, a0 = m.air; m.step(k, inp.yaw, DT, ev, 1+.13*dash*dash*(3-2*dash)); if (m.mode === 'play') { if (!a0 && m.air) m.why = m.vy > 2 ? 'jump' : p0 >= 0 ? 'offplat' : 'wade'; else if (!m.air && m.surf === SURF.broth) m.why = p0 >= 0 && w.plats[p0].load > 1 ? 'sank' : m.why === 'jump' ? 'missed' : p0 >= 0 || m.why === 'offplat' ? 'offplat' : 'wade'; else if (!m.air && (m.surf !== SURF.broth)) m.why = ''; } } /* why：最后一次离地是跳的还是踩空的 */ w.tick(DT, m.air || m.mode !== 'play' || m.rest ? -1 : m.plat); this.traps.step(DT, this, ev);
    if (m.mode === 'play' && m.speed > 2.5) this.runT += DT; else if (!m.air) this.runT = 0; // 连着跑了多久
    { const c = this.camp; if (m.mode !== 'play' || m.cup || Math.hypot(m.x - START.x, m.z - START.z) < CAMP.r /* 起步那里不算，让人先看清楚按哪个键 */ || Math.hypot(m.x - c.x, m.z - c.z) > CAMP.r) { c.x = m.x; c.z = m.z; c.t = 0; } else c.t += DT; } // 在一处赖了多久，猫会找过来（cats.js 的 CAMP）
    // 跑有声音：连着跑，每 0.8 秒一声，六个多单位以内的猫会过来看。冲一小下没事；慢慢走没有声音
    if (m.mode === 'play' && !m.air && m.speed > 2.5 && !quiet(m)) { this.dash += DT; if (this.dash >= RUNSND.t) { this.dash -= RUNSND.t; this.noise(m.x, m.z, RUNSND.loud, 'run'); } } else if (!m.air || m.mode !== 'play') this.dash = Math.max(0, this.dash - DT * RUNSND.calm);
    this.mark(); if (!this.haul && m.ghost > 0 && m.z < BARE) m.ghost = 0; // 踏上空桌布就不闪了：不能靠这两秒直冲桃子
    if (m.mode === 'play') {
      if (m.z < this.minZ) { this.minZ = m.z; this.far = [m.x, m.air ? Math.max(0, this.world.topAt(m.x, m.z)) : m.y, m.yaw]; } const s = sectionAt(m.z); if (s !== this.sec && (this.haul ? s < this.sec : s > this.sec)) { this.sec = s; ev('section', 0.5); }
      if (!m.air && m.surf === SURF.broth) this.hurt('soup'); else if (m.y < -0.9) this.hurt('fall');
    }
    // E 只取本次按下。绸带和杯子保留原有范围，靠篮优先存，走开才扔。
    this.snacks.action = null;
    const press = (k & KEY.grab) && !(this.pk & KEY.grab); this.pk = k; this.near = null;
    if(this.haul){
      if(this.over)return;
      this.bestZ=Math.max(this.bestZ,m.z);
      if(m.z>=37.5){ arrive(this); return; }
      if(m.mode==='play')this.snacks.fire(this,press);
    } else if (m.mode === 'play' && !m.air) {
      const c = this.cup, atGoal = !this.haul && Math.hypot(m.x - GOAL.x, m.z - GOAL.z) < GOAL.grab + (m.cup ? 0.25 : 0);
      if (atGoal) { this.near = 'ribbon'; if (press) {
        if(this.log.trip)this.turnBack();
        else if(!this.escape)this.snacks.settle(this);
        if (m.cup) { this.dropCup(ev); c.x = m.x + 1.35; c.z = m.z - 0.1; } { const a = this.tray ? 0 : clamp(Math.atan2(m.x - GOAL.x, m.z - GOAL.z), -0.35, 0.35); this.win = { t: 0, x0: m.x, z0: m.z, x: GOAL.x + Math.sin(a) * WIN.back, z: GOAL.z + Math.cos(a) * WIN.back, time: this.t }; } m.mode = 'script'; m.vx = m.vz = 0; this.peach = { x: GOAL.x, y: GOAL.h + GOAL.pile, z: GOAL.z, on: false, roll: 0 }; ev('ribbon', 1); return; } }
      else if (this.escape) { /* 试跑只带去程没存的，桌上的不补货 */ }
      else if (this.snacks.basket(m)) this.snacks.use(this, press);
      else if (m.cup) { if (press) { this.dropCup(ev); this.tray?.setDown(m); } }
      else if (!this.haul && Math.hypot(m.x - c.x, m.z - c.z) < 0.95 && !this.snacks.byCup(this)) { this.near = 'cup'; if (press) { this.near = null; this.snacks.spill(this, 1); m.cup = true; m.x = c.x; m.z = c.z; if (this.tray && c.y) m.y = c.y; m.vx = m.vz = 0; ev('cup_on', 0.8); } }
      else this.snacks.use(this, press);
      if (m.cup) { c.x = m.x; c.z = m.z; c.yaw = m.yaw; }
    }
    if (!this.escape) this.tray?.after(this, DT);
    if (!this.escape || this.haul) for (const c of this.cats) c.step(DT, this, ev);
    { let v = 0; if (m.duck > 0 && m.mode === 'play') for (const c of this.cats) if ((c.st === 'look' || c.st === 'aim') && c.look > 0.6) v = Math.max(v, clamp((3 - Math.hypot(m.x - c.gaze.x, m.z - c.gaze.z)) / 1.8)); const C = this.haul?.hunt.close; if (C && m.duck > 0 && Math.hypot(m.x - C.x, m.z - C.z) < 1.2) v = Math.max(v, .3 + .4 * clamp(C.t / 1.7)); /* 返程：猫凑过来闻，心跳越来越快 */ m.lit = v * m.duck; if (m.lit > 0.08) { if ((this.beat -= DT * (1 + 1.1 * m.lit)) <= 0) { this.beat = 0.62; ev('heart', (0.45 + 0.55 * m.lit) * (this.haul ? 1.5 : 1)); } } else this.beat = 0.12; /* 光斑贴着扫过去：心跳，越近越快 */ if (m.duckT > 0.3 && !this.ducked) { this.ducked = true; this.ducks++; } else if (m.duck < 0.1) this.ducked = false; } // lit：蹲着，猫的光斑离得多近（画面拿去发抖）；ducks：蹲过几次
  }
  // 扒上边但还没落脚的不算。只在第一次站上新的一块时更新。
  mark() {
    const m = this.m, L = this.crumbs, s = m.surf, w = this.world;
    // 活动盘上的位置不能复活。反复搭车也要保留上盘前的最后几个落脚点。
    if (this.tray && !this.haul && m.z < BARE) { this.gnd = 0; return; }
    if (m.mode !== 'play' || m.air || m.ledge || m.slide || m.up > 0 || s === SURF.broth || m.y < -0.02) { this.gnd = 0; return; }
    if (m.retry && m.plat !== this.home0.plat) m.retry = 0; // 到了下一块就收掉这一跳的帮助
    if (m.plat >= 0 && this.lastPlat?.plat !== m.plat) this.lastPlat = this.platformHome(m.plat);
    // 连续站稳 0.12 秒。筷子桥只收中段落脚面，排除两侧半悬的位置。
    const bridge = s === SURF.stick;
    if (bridge && Math.abs(w.stick(m.x, m.z).w) > 0.16) { this.gnd = 0; return; }
    if ((this.gnd += DT) < 0.12) return;
    const a = L[L.length - 1];
    if (a && a.plat === m.plat && a.bridge === bridge && (m.plat >= 0 || Math.hypot(a.x - m.x, a.z - m.z) < 0.25)) return;
    L.push({ x: m.x, y: m.y, z: m.z, plat: m.plat, bridge }); if (L.length > 700) L.shift();
  }
  dropCup(ev) { const m = this.m, c = this.cup; m.cup = false; c.x = m.x + Math.sin(m.yaw) * 0.75; c.z = m.z + Math.cos(m.yaw) * 0.75; ev('cup_off', 0.8); }

  // 赢了：拉绸带 → 桃子滚下来落在头上 → 两只猫从两边扑过来头撞头 → 老鼠顶着桃子从中间溜走
  finale(dt) {
    const W = this.win, m = this.m, ev = this.ev, P = this.peach, t0 = W.t; W.t += dt; const t = W.t, at = s => t0 < s && t >= s; m.sqv += (-m.sq * 190 - m.sqv * 15) * dt; m.sq = clamp(m.sq + m.sqv * dt, -0.45, 0.35);
    const sx = W.x, sz = W.z, face = Math.atan2(-(GOAL.x - sx), -(GOAL.z - sz)); W.sp = 0;
    if (t < WIN.land) { const d = Math.atan2(Math.sin(face - m.yaw), Math.cos(face - m.yaw)); m.yaw += d * Math.min(1, dt * 12); }
    if (t < WIN.tug + 0.1) { const u = ease(t / WIN.tug), x = W.x0 + (sx - W.x0) * u, z = W.z0 + (sz - W.z0) * u; m.phase -= Math.hypot(x - m.x, z - m.z) / 0.5; m.x = x; m.z = z; } // 咬着绸带往后退
    const deck = this.tray && aboard(m.x,m.z) ? TRAY.y : 0;
    if (this.tray && !W.hop) m.y += (deck-m.y)*.55;
    if (at(WIN.tug)) ev('peach_drop', 0.8, GOAL.x, GOAL.h + GOAL.pile, GOAL.z);
    if (t >= WIN.tug && t < WIN.land) { // 两段抛物线：塔尖 → 塔身上弹一下 → 老鼠头上
      const top = GOAL.h + GOAL.pile, mid = GOAL.h + 1.9, dx = (sx - GOAL.x) / WIN.back, dz = (sz - GOAL.z) / WIN.back, g = 19, one = t < WIN.hop, t1 = one ? t - WIN.tug : t - WIN.hop, T = one ? WIN.hop - WIN.tug : WIN.land - WIN.hop, a = one ? [0, top] : [1.0, mid], b = one ? [1.0, mid] : [WIN.back, 0.6 + deck], u = t1 / T, d = a[0] + (b[0] - a[0]) * (one ? u * u : u), v = (b[1] - a[1] + g * T * T / 2) / T;
      P.x = GOAL.x + dx * d; P.z = GOAL.z + dz * d; P.y = a[1] + v * t1 - g * t1 * t1 / 2; P.roll = clamp((t - WIN.tug) / (WIN.land - WIN.tug)) * 4 * Math.PI;
    }
    if (at(WIN.hop)) ev('land', 0.5, P.x, P.y, P.z);
    if (at(WIN.land)) { P.on = true; m.squash(-7); ev('land', 1); ev('grab', 1); }
    if (t >= WIN.land) { const u = clamp((t - WIN.land - 0.1) / 0.35); m.yaw = face + Math.PI * ease(u); }
    // 两只猫：先贴着桌边跑到跟前，再同时跳上来
    for (const c of this.cats) { const tz = sz + 1.5; if (c.st !== 'bonk') { c.look = Math.max(0, c.look - dt * 3); c.st = 'walk'; const v = clamp((tz - c.z) / Math.max(0.12, WIN.cats - t), -22, 22); c.v = v; c.z += v * dt; if (Math.abs(v) > 0.2) c.dir = Math.sign(v); if (t >= WIN.cats) { c.st = 'bonk'; c.t = 0; c.z = tz; c.v = 0; if (c.id === 'orange') ev('meow', 1, 0, 1, tz); } } else { c.t += dt; c.bonk = clamp(c.t / WIN.bonk); } }
    if (at(WIN.cats + WIN.bonk * WIN.hit)) { ev('bonk', 1, 0, 1.4, sz + 1.5); this.shake(1); m.vy = 1.6; W.hop = 1; }
    if (W.hop) { m.vy -= 11 * dt; m.y = Math.max(deck, m.y + m.vy * dt); if (m.y <= deck && m.vy < 0) W.hop = 0; }
    if(this.tray && this.escape) spinRun(this,dt);
    else if (t > WIN.run) { const v = 2.4 * ease((t - WIN.run) / 0.4) * (1 - ease((t - WIN.stop) / 0.45)); W.sp = v; m.vz = v; m.z += v * dt; m.x += (0 - m.x) * Math.min(1, dt * 1.5); m.phase += v * dt / 0.7; m.yaw = Math.PI; } else m.vz = 0;
    if (P.on) { P.x = m.x; P.z = m.z; P.y = m.y + 0.6; }
    if (!this.escape && at(WIN.land + 0.5)) ev('win', 1);
  }
  hash() { const m = this.m, f = v => v.toFixed(9); return [this.n, f(m.x), f(m.y), f(m.z), f(m.yaw), this.over ? this.over.kind : this.escaped ? 'escaped' : this.win ? 'win' : '-', this.events.length, this.sum].join('|') + (this.escape || this.snacks.steals ? '|' + this.snacks.hash() : ''); }
}
