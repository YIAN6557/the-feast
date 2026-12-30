// 两只猫：在桌子两边的长凳上巡逻，停下、抬头、扫一遍，看见老鼠就拍。只有数学，画面在 view_cats.js。
// 给画面读的：{ id, side, z, dir, v, st, t, look, gaze:{x,z}, hit:{x,y,z}, slapT, bonk }，另外 sus 是有多起疑（0..1）、aimK 是爪影有多实（0..1）、sniffing 是近处闻到你、正在转过来看。c.near(m)：离猫头有多近（0..1），近了蹲着没用。
import { rng } from './rng.js';
import { TABLE, POT, BARE, EDGE, CANDLES, CUP } from './layout.js';
import { TRAY } from './turntable.js';
import { LOCK, TURN, until } from './cup_lights.js';
import { SURF } from './world.js'; import { heads } from './mouse.js';
import { watch, search, outlook, WIDE, WAKE, dizzy, furious } from './escape_hunt.js'; import { roofAt, veiled, SHED } from './escape_traps.js';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
// 性子：walk 巡逻速度，look 看多久，rise 抬头要多久，far 前后看多远，deep 横着看多远，gap 两次抬头之间走多久
export const KIND = {
  orange: { side: -1, walk: 1.8, look: 2.6, rise: 0.55, down: 0.75, far: 9.5, deep: TABLE.x + 2.6, gap: [2.4, 4.2], turn: 0.1, start: [13, 33], zMax: 34, zMin: -36.5 },
  black: { side: 1, walk: 2.9, look: 1.8, rise: 0.38, down: 0.5, far: 7, deep: TABLE.x, gap: [1.9, 3.4], turn: 0.3, start: [2, 21], zMax: 22, zMin: -36.5 },
};
export const TUNE = { spot: 0.5, pair: 0.2, run: 2, still: 0.45, duck: 0.3, crawl: 0.7, near: 1.3, aim: 0.78, fast: 0.62, long: 2.8 }; // spot：光斑照到身上多久才认出来；pair：两只一起看的机会；run、still：老鼠跑着、站着不动时，认出来快几倍；duck、crawl：蹲着不动、蹲着爬；near：离得近，蹲着、站着不动都按这个算；aim：爪影落下来到拍下去多久（和 view_cats.js 里爪子举着的时间一样）；fast：你是一路跑过来的，就快一点，而且算着你往哪跑；long：连着跑了多久算「一路跑过来」
// 一关比一关紧，前两关比后三关松一截。EASY：认出来的时间、站住竖耳朵的时间乘这么多（第四关再小，离猫六个单位蹲着也常被认出来）；HANG：爪影举着的时间乘这么多；REST：两次抬头中间走多久乘这么多。暗中帮忙（game.js 的 help，0 到 0.3）：猫整个慢这么多，走路、抬头、认人、拍下来都慢
export const EASY = [1.6, 1.6, 1.4, 1.2, 0.38], HANG = [1.2, 1.2, 1.1, 0.85, 0.65], REST = [1.3, 1.3, 1.1, 0.8, 0.48], easy = g => EASY[g.sec] || 1, slow = g => 1 - (g.help || 0);
export const CATCH = 4.8, STOP = 0.85, FALL = 0.12, PAW = 0.72, GRAZE = 0.55, /* 爪子边上再多这么宽，算「擦着边躲过」 */ TRACK = 0.33, LEAD = [0.05, 0.3], SPOT_R = 2.6, SNAPV = 13; // SPOT_R：桌布上那个光斑多大，照到身上才算看见，照不到一定不算；SNAPV：猫闻到你、转头盯过来的时候，光斑移得多快
// 锅上有热气、锅里咕嘟响，米饭是软的：在这两个地方跑跳，不比走着更惹眼，也没有脚步声
export const quiet = m => Math.hypot(m.x - POT.x, m.z - POT.z) < POT.R + POT.lip || m.surf === SURF.rice;
// 老鼠这会儿有多惹眼。near：离猫头多近（见 nearAt），近了蹲着、不动都不管用
export const rate = (m, near = 0) => { if (m.duck <= 0.5 && m.speed > 0.25) return m.speed > 2.5 && !quiet(m) ? TUNE.run : 1; const r = m.duck > 0.5 ? m.speed > 0.15 ? TUNE.crawl : TUNE.duck : TUNE.still; return r + (TUNE.near - r) * near; };
export const NOSE = { x: 1.45, z: 2.3, t: 0.8 }, HEAR = 4; // NOSE：离桌沿多近、在猫前后多远会被闻到，站住多久才抬头。HEAR：响声离它这么近，就不用走过去，当场站住听
export const CAMP = { r: 1.2, t: 20, again: 4 }; // 老鼠在 r 这么大的一块地方赖了 t 秒（顶着茶杯不算），猫就闻着味找过来：专挑一个看得见它的位置站住抬头。没有这条，有几处蒸笼缝里永远没猫看得见
export const GCUT = 0.1, GULP = 0.42, MOUTH = -1.9; // 掉下桌子以后多久进嘴、嘴在多高
export const eyeOf = (side, look, z, dir, out = [0, 0, 0]) => { out[0] = side * (7.6 - 0.9 * look); out[1] = -0.5 + 2.6 * look; out[2] = z + dir * 1.2; return out; };
// 返程闻着找的时候，猫撑着桌沿站起来、头从碗上面探过来。lean：探了多少（0–1）。去程没有
export const LEAN = { x: 1.25, y: .95, z: .3, max: 2.4 }, leaned = (e, c) => { const l = c.lean; if (l) { e[0] -= c.side * LEAN.x * l; e[1] += LEAN.y * Math.min(1, l) + LEAN.z * Math.max(0, l - 1); } return e; };
// 离猫远，蹲着能躲；离猫近，它闻得到。SMELL：到猫头的平面距离，前一个以内一定闻得到，后一个以外闻不到；STEAM：踩在浮块上，热气要到这么近才挡不住；WHIFF：你躲严了，它在旁边最多多闻几秒；FAIR：每一关，从光斑照到身上到爪子拍下来，至少几秒
export const SMELL = [3.6, 5.6], STEAM = [2.6, 3.6], WHIFF = 0.8, FAIR = [1.2, 1.2, 0.8, 0.8, 0.8]; const EYE = [0, 0, 0], fade = (d, [a, b]) => 1 - ease((d - a) / (b - a)), gap = (c, x, z) => { const e = leaned(eyeOf(c.side, 1, c.z, c.dir, EYE), c); return Math.hypot(x - e[0], z - e[2]); };
// 0–1：站在 x、z 离这只猫抬起来的头有多近。c 只要有 side、z、dir
const scent = (load = 0) => load * 0.6;
export const nearAt = (c, x, z, load = 0) => fade(gap(c, x, z) - scent(load), SMELL);
// 挡没挡住：猫眼到老鼠头、身子两条线，0 / 0.5 / 1。duck：蹲了多少，离得近就按站着的高度算。猫、教学、机器人都用这一个（near 只有还不懂这条规矩的新手机器人才自己填 0）
export function sight(w, c, look, x, y, z, duck = 0, near = duck > 0 ? nearAt(c, x, z) : 0) { const [h0, h1] = heads(duck * (1 - near)), e = leaned(eyeOf(c.side, look, c.z, c.dir, EYE), c); return (w.see(e[0], e[1], e[2], x, y + h0, z) ? 0.5 : 0) + (w.see(e[0], e[1], e[2], x, y + h1, z) ? 0.5 : 0); }

// 给界面的「猫盯上你了」：level 0 没事，0.2 猫站住竖耳朵，0.4 抬头在扫，0.5–0.9 光斑照到你、越来越起疑，1 爪子要拍下来。cat 是最凶的那一只
export function alertOf(g) {
  let level = 0, cat = null; if (!g.over && !g.win && g.m.mode === 'play') for (const c of g.cats) { const d = Math.abs(c.z - g.m.z), a = c.st === 'aim' || c.st === 'slap' ? 1 : c.cupPush ? c.cupPush.away > .5 ? 0 : .4 : c.lamp && c.lamp.k !== 'on' ? c.lamp.k === 'idle' ? 0 : .2 : c.st === 'look' ? (c.warned > 0 || c.sus > 0.02 ? 0.5 + 0.4 * c.sus : d < c.K.far + 3 ? 0.4 : 0) : c.st === 'stop' && d < c.K.far + 3 ? 0.2 : 0; if (a > level) { level = a; cat = c; } } return { level, cat };
}

// 顶杯坐转盘时，没轮到的猫看这些：桃塔边的高烛台、供盘里的点心、桌沿的茶盅、蒸笼。x 按猫那一侧算。
const THINGS = [{ x: 3.9, z: -36.9, y: 2.3 }, { x: 5.15, z: -38.3, y: .6 }, { x: 6.18, z: -28.6, y: .9 }, { x: 3.9, z: -29.1, y: 1.3 }];

// 出手时和落地后等猫巡到时都按落点选。出了爪、正吃东西的都不抢。
const BAIT_RADIUS = 12, MEAL = [1, 1.8, 3];
const tall = CANDLES.filter(p => p.kind === 'tree');
export const TO_MOUTH = 0.6; // 猫爪碰到点心到叼进口中，咀嚼和舔嘴在此之后计时
// 只预判，不动猫、不耗随机数。出手挑落点和猫后来巡到用同一套距离、遮挡。
export function baitPlan(g, x, z) {
  let c = null, best = Infinity;
  for (const q of g.cats) {
    if (!['walk', 'stop', 'look', 'down'].includes(q.st)) continue;
    const d = Math.hypot(q.side * TABLE.x - x, q.z - z);
    if (d <= BAIT_RADIUS && d < best) { best = d; c = q; }
  }
  if (!c) return;
  const m = g.m, d = Math.sign(z - c.z) || c.dir;
  if (g.haul) return { c, tz: bench(c,z-d*1.2,d), score:4 };
  const base = c.look > 0 && Math.abs(z - c.z - c.dir * 1.2) < 3 && c.clear()
    ? c.z : c.fit(clamp(z - d * 1.2, c.K.zMin, c.K.zMax + 4));
  // 让嘴和两颊都露出来；按猫走到该点后的实际朝向算头的位置。
  let tz = base, score = -10;
  for (const shift of [0, -.9, .9, -1.8, 1.8, -2.7, 2.7]) {
    const t = base + shift, dir = Math.sign(t - c.z) || c.dir, face = t + dir * 1.2;
    if (t < c.K.zMin || t > c.K.zMax + 4 || !c.clear(t, dir) || Math.abs(face - z) > 3) continue;
    const see = (x,y,dz) => g.world.see(m.x,m.y+1.48,m.z,c.side*x,y,face+dz,.1);
    const open = 2*see(5.5,1.18,0) + see(6.14,1.85,-.56) + see(6.14,1.85,.56);
    // 五头烛台的枝杈间能穿过一根视线，却放不下整张脸。
    const dx = c.side*6.1-m.x, dz = face-m.z;
    const candle = tall.some(p => {
      const k = clamp(((p.x-m.x)*dx+(p.z-m.z)*dz)/(dx*dx+dz*dz || 1));
      return Math.hypot(p.x-m.x-k*dx,p.z-m.z-k*dz) < 1.05;
    });
    const value = open - 2*candle - .14*Math.abs(shift) - .1*Math.abs(face-z);
    if (value > score) { score = value; tz = t; }
    if (open === 4 && !candle) break;
  }
  return { c, tz, score };
}
export function bait(g, item) {
  if (item.cat != null) return;
  const { aimX: x, aimY: y, aimZ: z } = item;
  const plan = baitPlan(g, x, z);
  if (!plan) return;
  const { c, tz } = plan;
  item.cat = c.id; c.bait = item; c.go('bait');
  c.alert = null; c.lesson = c.smell = c.can = false;
  c.sus = c.aimK = c.warned = 0; c.cause = 'bait';
  c.gaze.x = x; c.gaze.z = z;
  c.hit.x = x; c.hit.y = y; c.hit.z = z;
  c.tz = tz;
  c.biteAt = 0;
  // 今日招牌翻倍只管记分。第二碟起猫吃快些，不延长连投的安全时间。
  c.meal = g.haul ? 1.15 : (MEAL[(item.base ?? item.pts) - 1] ?? MEAL[0]) * (item.combo > 0 ? 0.8 : 1);
  c.rush = !!g.haul;
  if (g.haul?.side===c.side) {
    // 轮到它出爪却被引走。另一只要从追尾重新绕到前面，不能当场补位。
    const h=g.haul;
    h.next=Math.max(h.next,g.t+1.46); h.ear=0; h.second=null; h.side=-c.side;
  }
}

// 返程两边的长凳一直通到起点。绕开靠桌沿的高盘，走在前头时给猫脸留位置。
function bench(c,z,dir=1) {
  for (const p of c.edge) {
    const d=z+dir*1.2-p.z;
    if (Math.abs(d)<1.55) z+=Math.sign(d||1)*1.55-d;
  }
  return clamp(z,-38,38);
}
const free = c => c.away<=0 && (c.st==='walk' || c.st==='look' || c.st==='down');
const ready = (c,m) => free(c) && c.eye>0 && Math.abs(m.z-c.z)<5.8 && c.clear(); // eye：这会儿看得见老鼠（escape_hunt.js）。看不见就不出爪

// 锅内拍汤，桥上和浮块上不用被逼着往下跳。其余地方就近找一块放得下爪子的路面。
function pawPoint(g,c,x,z,water) {
  const {world:w,m}=g;
  if (water) {
    let best=Infinity, point;
    for (let j=-4;j<=4;j++) for (let i=3;i<=9;i++) {
      const X=c.side*i*.52, Z=POT.z+j;
      const {id,h}=w.ground(X,Z,6,0);
      if (id!==SURF.broth || Math.hypot(X,Z-POT.z)<1.45) continue;
      const d=Math.hypot(X-x,Z-z);
      if (d<best) {best=d;point={x:X,y:h,z:Z};}
    }
    if (point) return point;
  }
  x=clamp(x,-6.58,6.58); z=clamp(z,-38,37.44);
  const roof=roofAt(g,x,z,.15); // 躲在笼盖底下：这一爪拍在盖子上，把盖子掀了
  if (roof && m.y<.6) return {x:roof.x,y:SHED.y1,z:roof.z};
  for (const [dx,dz] of [[0,0],[.27,0],[-.27,0],[0,-.32],[0,.32],[.56,0],[-.56,0],[0,-.6],[0,.6]]) {
    const X=x+dx*c.side, Z=z+dz, y=w.ground(X,Z,6,0).h;
    if (y<0 || y>m.y+.75 || w.blocked(X,Z,y)) continue;
    return {x:X,y,z:Z};
  }
  return {x,y:w.ground(x,z,6,0).h,z};
}

function aimRush(g,c,hit,second,pair=false,perch=false) { // perch：拍脚下的浮块，影子多停一会儿，来得及跳
  c.go('aim'); c.v=0; c.look=1; c.sure=true; c.aimK=.49; c.slaps=second ? 1 : 0;
  c.aimT=(pair ? .81 : perch ? .95 : second ? .66 : .72)/slow(g);
  c.paw=PAW*(furious(g) ? WIDE : 1); // 火气上来了，爪子张得大：影子也跟着大，要躲远一点
  Object.assign(c.hit,hit); c.gaze.x=hit.x; c.gaze.z=hit.z;
  c.cause='chase'; c.sus=1; c.warned=0;
  g.ev('meow',pair ? .72 : .87,c.side*6.5,1.6,c.z+1.2); g.spotted++;
}

// 贴边时同侧前爪从桌沿抹进来。挑一条真能扫到的横道，碰到高盘、米山和锅壁就收短。
// 锁定后整条路不再改。hit 永远指向着地处，swipe.x 才是每拍正在擦过桌布的肉垫。
function edgeSwipe(g,c,idle) {
  const {m,world:w}=g, from=c.side*6.84, z0=m.z+(idle ? 0 : m.vz*.96);
  // 米山出口只回勾一次。猫从前头截过来，往鼠脚边扫，光站住不一定够，能退、跳或转入横街。
  const hook=!g.haul.hooked && !idle && m.z>=-12.65 && m.z<=-6.05 && m.vz>1.1;
  let best=Infinity, sweep;
  for (const dz of [0,.28,-.28,.56,-.56,.84,-.84,1.12,-1.12,1.4,-1.4]) {
    const z=clamp(z0+dz,-38,37.44);
    const back=hook ? Math.min(1.35,Math.max(0,z-m.z-.78)/1.48) : 0;
    let span=0;
    for (let i=0;i<=22;i++) {
      const x=from-c.side*i*.12, Z=z-i*.12*back;
      if (w.ground(x,Z,6,0).h>.34 || w.ground(x,Z-.32,6,0).h>.48 || w.ground(x,Z+.32,6,0).h>.48) break;
      span=i*.12;
      if (back && span>=1.68) break;
    }
    if (span<.72) continue;
    const to=from-c.side*(span-.12);
    const cost=Math.abs(dz)+Math.max(0,c.side*(to-m.x))+.14*(2.64-span);
    if (cost<best) {
      best=cost;
      sweep={from,to,x:from,y:w.ground(from,z,6,0).h,z,fromZ:z,toZ:z-(span-.12)*back,
        duration:back ? .32 : .28,nearest:Infinity};
    }
    if (best<.14) break;
  }
  return sweep;
}

function swipeStep(g,c,live) {
  const s=c.swipe, w=g.world, m=g.m;
  if (s.done) return;
  const u=clamp((c.t-FALL)/s.duration);
  c.gaze.x=s.x=s.from+(s.to-s.from)*ease(u);
  c.gaze.z=s.z=s.fromZ+(s.toZ-s.fromZ)*ease(u);
  s.y=w.ground(s.x,s.z,6,0).h;
  if (live) {
    const d=Math.hypot(m.x-s.x,m.z-s.z);
    // 横扫贴地，准时起跳也能越过。只有扫到的那一刻有判定，不拿预告的整条影子伤人。
    if (d<c.paw && m.y<s.y+.58 && m.y>s.y-.7) {
      g.hurt('cat',{cat:c.id,x:s.x,z:s.z});
      s.done=true;
      return;
    }
    s.nearest=Math.min(s.nearest,d);
  }
  if (u===1) {
    s.done=true;
    if (live && s.nearest<c.paw+GRAZE) {
      g.close=g.t;
      g.ev('close',1-.5*clamp((s.nearest-c.paw)/GRAZE));
    }
  }
}

// 桥上前头那一段筷子，离脚下至少两步，来得及站住。
function bridgeAhead(g,z) {
  const {m,world:w}=g, Z=Math.max(z,m.z+1.35);
  for (const d of [0,.15,-.15,.3,-.3,.45,-.45,.6,-.6]) {
    const {id,h}=w.ground(m.x+d,Z,6,0);
    if (id===SURF.stick) return {x:m.x+d,y:h,z:Z};
  }
}

// 在鼠前方偏半步找能穿过的缝。避开茶杯底和烛台，不能把两个圆的中点留在碗里。
function escapeGap(g,z) {
  const {m,world:w}=g, x0=clamp(m.x+m.vx*.48,-5.24,5.24), side=x0<0 ? 1 : -1;
  const clear=x=>Math.abs(x)<=5.24 && !w.blocked(x,z,0) && !w.blocked(x,z-.3,0) && !w.blocked(x,z+.3,0);
  let fallback;
  for (const d of [.66,-.66,.84,-.84,1.06,-1.06,.54,-.54,.33,-.33,.16,-.16,0,1.3,-1.3,1.65,-1.65,2.1,-2.1]) {
    const x=x0+d*side;
    if (!clear(x)) continue;
    if (clear(x-.08) && clear(x+.08)) return x;
    fallback ??= x;
  }
  return fallback ?? x0;
}

export const PRESS = { gap: 1.7, t0: .8, t: 4, k: .85, twice: 1.5 }; // 两爪之间隔 gap 秒。一直被看着，t0 秒以后越来越短，最多短 k 秒。盯了 twice 秒以上，左右开弓。警告的时间不变
// 每帧只排一次，两只猫一起起手时用同一个钟。先听到竖耳，再看见固定的影子，最后才落爪。
function pursuit(g) {
  const {haul:h,m,cats,t}=g;
  if (h.life!==g.backs) { h.life=g.backs; h.second=null; h.ear=0; }
  if (m.mode!=='play' || m.ghost>0) return;
  const H=h.hunt;
  if (H.mode==='search' || !H.seen || t<h.start+WAKE-.42) return;
  const pair=m.z>25 && !h.paired, idle=g.camp?.t>2.6;
  if (!idle && m.z>=34.1 && (h.paired || m.z>34.7)) return;
  if (!idle && m.z>23 && m.z<=25 && !h.paired) return;
  const [a,b]=cats;
  // 刚往边上切就由这一侧追上来，另一只不隔着整张桌子伸爪。喂过的猫仍然会停下。
  // 左右开弓：盯了一阵子，刚拍完、爪子抬起来就能换一只爪子接着拍，不用等它缩回去
  const hot=H.hot>PRESS.twice, quick=c=>free(c) || hot && c.away<=0 && c.st==='slap' && c.did && c.t>FALL+.2 && (!c.swipe || c.swipe.done);
  // 前一爪还没收回去，后一爪的竖耳就能先响：耳朵竖够 0.42 秒，爪子也腾出来了，才有新的影子
  const soon=c=>quick(c) || hot && c.away<=0 && (c.st==='aim' || c.st==='slap');
  const edge=!pair && Math.abs(m.x)>4.55 && (m.x>0 ? b : a);
  if (edge && soon(edge) && !h.ear) {
    h.side=edge.side;
    h.next=Math.min(h.next,Math.max(t+.42,h.edgeRest || 0));
  }
  if (t<h.next-.42) return;
  let c=a.side===h.side ? a : b, other=c===a ? b : a;
  // 在蒸笼街刚刚喂过的猫，给它几步赶来合扑。留到茶杯巷才喂则可拆开最后一扑。
  if (pair && m.z<30.5 && (a.bait || b.bait)) return;
  const both=pair && !a.bait && !b.bait && (m.z<32 || cats.every(q=>ready(q,m)));
  if (edge && !edge.bait && edge.away<=0) {
    c=edge; other=c===a ? b : a; h.side=c.side;
  } else if (!both && (!free(c) || !c.eye || m.x*c.side< -3.5 || t>h.next+.35 && !ready(c,m)) && ready(other,m)) {
    [c,other]=[other,c]; h.side=c.side;
  }
  if (!edge && !both && !(free(c) && c.eye) && soon(other) && other.eye) { [c,other]=[other,c]; h.side=c.side; }
  if (!soon(c) || !c.eye || both && !free(other)) return;
  const key=both ? 2 : c.side;
  if (h.ear!==key) {
    h.ear=key; h.next=Math.max(h.next,t+.42);
    for (const q of cats) if (both || q===c) g.ev('ear',.8,q.side*7,.6,q.z+1.2);
  }
  if (t<h.next || !(quick(c) && c.eye && Math.abs(m.z-c.z)<5.8 && c.clear()) || both && !ready(other,m)) return;
  const second=h.second && t<h.second.until;
  const z=idle ? m.z : m.z+m.vz*(both ? .84 : second ? .74 : .69);
  if (both) {
    // 两爪之间留至少一只鼠宽。缝只在锁点时选一次，之后刹车、穿缝或绕外侧都能躲。
    const mid=escapeGap(g,z);
    for (const q of cats) {
      const x=mid+q.side*1.21, y=g.world.ground(x,z,6,0).h;
      aimRush(g,q,{x,y,z},false,true);
    }
    h.paired=true;
  } else {
    const water=!idle && m.y>.72 && (m.surf===SURF.stick || Math.hypot(m.x-POT.x,m.z-POT.z)<POT.R+.16);
    const sheltered=!idle && m.z>=6.8 && m.z<=11.2 && Math.abs(m.x)<1.25;
    // 第一爪偏向伸爪这侧。第二爪读实际闪避方向，刚停步也能认出新选的缝。
    const shift=second ? clamp(m.x-h.second.x,-1,1)*.15 : c.side*.16;
    let x=idle ? m.x : m.x+m.vx*(second ? .6 : .4)+shift;
    // 锅里平常只拍汤。一路没躲、火气上来了，才往落脚的地方拍：
    // 筷子上按在前头，松手站住就没事；浮块上按的就是脚下这一块，看见影子跳到下一块
    const onto=water && furious(g) && (m.surf===SURF.stick ? bridgeAhead(g,z) : m.plat>=0 && !m.air && {x:m.x,y:m.y,z:m.z});
    if (sheltered) x=c.side*2.3;
    else if (onto) {}
    else if (water) x=c.side*3.2;
    else x=c.side*Math.max(-3.55,c.side*x);
    const swipe=c===edge && h.struck && !water && !roofAt(g,m.x,m.z,.3) && edgeSwipe(g,c,idle);
    if (swipe) {
      aimRush(g,c,{x:swipe.from,y:swipe.y,z:swipe.z},second);
      c.swipe=swipe; c.paw=PAW; // 贴边抹过来的那一道不变宽，不然窄边上没处躲
      if (swipe.toZ!==swipe.fromZ) h.hooked=true;
    } else aimRush(g,c,onto || pawPoint(g,c,x,z,water),second,false,!!onto);
    if (!h.struck) { c.aimT=1.08/slow(g); c.paw=PAW*.82; } // 晕劲儿还没过：头一爪只有一只，又小又慢
  }
  const first=!h.struck; h.struck=true;
  const follow=!first && !edge && !second && !both && !pair && (other.eye>0 && !other.bait || H.hot>PRESS.twice) && (m.z< -4 || m.z>8);
  h.second=follow ? {x:m.x,until:t+1.95} : null;
  h.side=-c.side; h.ear=0;
  // 盯着它看得越久，拍得越密。甩掉一次就从头算
  const gap=first ? 2 : PRESS.gap-PRESS.k*ease((H.hot-PRESS.t0)/PRESS.t);
  h.next=t+(both ? 1.94 : follow ? Math.min(1.09,gap) : gap)/slow(g);
  h.edgeRest=t+(both ? 1.94 : hot ? Math.min(1.09,gap) : 1.45)/slow(g);
}

export class Cat {
  constructor(id, seed) {
    const K = KIND[id]; this.id = id; this.K = K; this.side = K.side; this.rnd = rng(seed ^ (id === 'orange' ? 0x51ed : 0xb1ac)); this.z = this.R(...K.start); this.dir = this.rnd() < 0.5 ? 1 : -1; this.pace = this.R(0.85, 1.2); this.lazy = this.R(0.75, 1.35); /* 每一局的起点、先往哪头走、走得快慢、多久看一次都不一样 */ this.edge = EDGE.filter(e => e.x * K.side > 0); this.v = 0; this.st = 'walk'; this.t = 0; this.look = 0;
    this.gaze = { x: this.side * 5, z: this.z }; this.hit = { x: 0, y: 0, z: 0 }; this.slapT = -1; this.bonk = 0; this.sus = 0; this.aimK = 0; this.can = false; this.wait = 2.5 + this.rnd() * 2.5; this.tz = this.z; this.alert = null; this.away = 0; this.slaps = 0; this.stepD = 0; this.sweep = 1; this.long = STOP; this.lesson = false; this.cause = 'patrol'; this.how = { run: 0, walk: 0, still: 0, cup: 0, duck: 0 }; this.warned = 0; this.sniffing = false; /* 近处闻到你、正在转过来看（界面读） */ this.whiff = 0; this.lit = 0; this.nk = 0; this.eye = 0; this.lean = 0; this.paw = PAW; this.scout = this.peek = null; /* 返程用，见 escape_hunt.js */ this.bait = null; this.pick(37);
  }
  go(st) { this.st = st; this.cupWatch = null; this.t = 0; this.sniffing = false; if (st!=='slap') this.swipe=null; }
  near(m) { return m.cup ? 0 : nearAt(this, m.x, m.z, m.load); } // 离它有多近，0–1。顶着茶杯，一股茶味，闻不出来
  // 老鼠掉了一条命、要接着跑：下去走开，t 秒以内不抬头。z：老鼠放回了哪里，往离它远的那头走
  off(t, z) { this.finishBait(); if (this.st === 'catch') { this.look = 0; this.go('walk'); } else if (this.st !== 'walk' && this.st !== 'down') this.go('down'); this.away = t; this.alert = null; this.smell = false; this.sus = this.aimK = this.warned = 0; this.pair = false; this.tz = this.fit(clamp(z + (this.z >= z ? 9 : -9), this.K.zMin, this.K.zMax)); }
  R(a, b) { return a + (b - a) * this.rnd(); }
  // 下一段往哪走：在老鼠附近来回，不精确知道它在哪
  pick(mz) { const K = this.K, a = this.R(-9, 2), z = clamp(mz + a, K.zMin, K.zMax); this.tz = Math.abs(z - this.z) < 3 ? clamp(this.z + (this.rnd() < 0.5 ? -1 : 1) * this.R(3.5, 7), K.zMin, K.zMax) : z; if (Math.abs(this.tz - this.z) < 1) this.tz = clamp(this.z - 5, K.zMin, K.zMax); this.tz = this.fit(this.tz); }
  // 桌沿上有挡路菜的地方不抬头：头会钻进碗里。clear：站在 z、脸朝 d 行不行；fit：不行就挪到最近的行的地方
  clear(z = this.z, d = this.dir) { return !this.edge.some(e => Math.abs(z + d * 1.2 - e.z) < 1.5); }
  fit(z) { const d = Math.sign(z - this.z) || this.dir, e = this.edge.find(e => Math.abs(z + d * 1.2 - e.z) < 1.5); return e ? clamp(e.z - d * 1.2 + (z + d * 1.2 < e.z ? -1.55 : 1.55), this.K.zMin, this.K.zMax + 4) : z; }
  // 桌边哪一处抬头能看见老鼠：离自己近的先挑，左右挪一点还看得见才算；一处都没有就是够不着
  spy(g) {
    const K = this.K, m = g.m, w = g.world; if (TABLE.x - m.x * this.side > K.deep - 0.3) return null; const L = [], see = (z, dir) => 2 * sight(w, { side: this.side, z, dir }, 1, m.x, m.y, m.z, m.duck, nearAt({ side: this.side, z, dir }, m.x, m.z, m.load));
    for (let i = -Math.floor((K.far - 0.8) * 2); i <= (K.far - 0.8) * 2; i++) { const z = m.z + i / 2, a = Math.sign(m.z - z); if (z < K.zMin || z > K.zMax + 4) continue; const d = Math.abs(m.z - z) > 1.5 && this.clear(z, a) ? a : Math.sign(z - this.z) || this.dir; if (!this.clear(z, d)) continue; const v = Math.min(see(z - 0.3, d), see(z + 0.3, d)) * 2 + see(z, d); if (v) L.push([Math.abs(z - this.z) - v * 1.5, z]); }
    return L.length ? L.sort((p, q) => p[0] - q[0])[Math.floor(this.rnd() * Math.min(3, L.length))][1] : null;
  }
  // 听见响声：走过去看看
  hear(x, z, loud, why = 'noise') { if (this.away > 0) return; if (this.st === 'walk' || this.st === 'down') { this.alert = { x, z, loud, why }; this.tz = this.fit(clamp(z + this.R(-1.2, 1.2) - this.dir * 1.2, this.K.zMin, this.K.zMax + 4)); this.wait = 0; } else if (this.st === 'stop' || this.st === 'look') { this.alert = { x, z, loud, why }; } }

  finishBait() {
    if (!this.bait) return;
    this.bait.st = 'eaten'; this.bait.t = 0; this.bait = null;
  }
  eat(dt, ev) {
    const dz = this.tz - this.z, dist = Math.abs(dz);
    // 加速追，靠近时收步。落点远也不隔空拍。只要还在追就不看老鼠。
    const stride = Math.min(dist, dt * Math.min(8.5, Math.abs(this.v) + 20 * dt, Math.sqrt(40 * dist)));
    this.v = Math.sign(dz) * stride / dt;
    this.z += this.v * dt;
    if (stride > 0) this.dir = Math.sign(dz);
    this.stepD += stride;
    if (this.stepD > 0.95) { this.stepD = 0; ev('cat_step', 0.45, this.side * 7.8, -4.6, this.z); }
    if (this.look > 0 || dist < 2) {
      if (!this.look) ev('cat_up', 0.7, this.side * 7, 0, this.z);
      this.look = Math.min(1, this.look + dt / this.K.rise);
    }
    // biteAt 为肉垫碰到食物的时刻，画面也读同一个钟。先看完两次弹跳，再按住、送嘴、舔嘴。
    if (!this.biteAt && dist < 0.02 && this.look === 1) this.biteAt = Math.max(this.rush ? 1.1 : 1.9, this.t + 0.65);
    if (!this.biteAt) return;
    const t = this.t - this.biteAt;
    if (t >= 0.75 && t - dt < 0.75) ev('munch', 0.8, this.side * 6.5, 1.2, this.z);
    if (t >= TO_MOUTH + this.meal) { this.finishBait(); this.go('down'); ev('cat_down', 0.5, this.side * 7, 0, this.z); }
  }
  bench(z) { return bench(this,z); }
  // 头往前探，会不会碰到菜。返回最多能探多少（0 到 LEAN.max）
  room(g,z) {
    const w=g.world, s=this.side, Z=z+1.2; let k=0;
    if (!this.clear(z,1)) return 0;
    for (let l=.4;l<=LEAN.max+.01;l+=.4) {
      const x=s*(6.7-LEAN.x*l), y=2.1+LEAN.y*Math.min(1,l)+LEAN.z*Math.max(0,l-1);
      if ([[1.1,-.75,0],[.6,-.95,0],[.55,-.35,.62],[.55,-.35,-.62],[0,-.9,.5],[0,-.9,-.5]].some(([a,b,c])=>w.solid(x-s*a,y+b,Z+c,.06))) break;
      k=l;
    }
    return k;
  }
  chase(dt,g,ev,live) {
    const {haul:h,m}=g, H=h.hunt, both=!h.paired && m.z>23, on=both || this.side===h.side;
    if (H.mode==='search') return search(this,dt,g,ev);
    const at=H.last; // 只知道最后看见它在哪
    this.sniffing=false;
    // 刚撞了头，眼冒金星：摇摇晃晃站着，眼睛打转，看不见也不出爪
    this.woozy=dizzy(g);
    if (this.woozy>0) {
      this.v+=((m.z-7-this.z>0 ? 1.4 : 0)-this.v)*(1-Math.exp(-dt*5)); this.z+=this.v*dt; this.dir=1;
      this.look+=((this.clear() ? .9 : .3)-this.look)*(1-Math.exp(-dt*4)); this.st='walk'; this.sus=0; this.lean=0;
      const a=g.t*5.2+this.side; this.gaze.x=this.side*3.4+Math.cos(a)*1.3; this.gaze.z=this.z+2+Math.sin(a)*1.3;
      return;
    }
    const close=live && this.away<=0 && on;
    const rise=close ? clamp((g.t-h.next+1.22)/.79) : 0;
    const lead=both ? 3.6 : on ? -1.65+4.5*rise : h.second ? 4.2 : -2.9;
    // 沿着凳子跟，一路挑看得见它的位置。都看不见，就照老样子赶到它前后去。
    // 它还在哒哒哒地跑，听着脚步就把头从碗上面探过去；一停、一蹲，没了响声，只好缩回来
    const loud=g.runT>.2 && !quiet(m);
    if (live && (this.scan=(this.scan||0)-dt)<=0) {
      this.scan=loud ? .2 : .3;
      const ahead=H.mode==='final' ? 0 : .35, on=k=>({x:at.x+at.vx*k,z:at.z+at.vz*k}), path=loud && H.mode!=='final' ? [on(.7),on(1.05),on(1.4)] : undefined;
      this.peek=outlook(g,at.x+at.vx*ahead,at.y,at.z+at.vz*ahead,{cats:[this],span:3,deep:loud ? 1.6 : 0,want:loud ? this.z+(at.z+lead-this.z)*.35 : at.z+lead,duck:m.duck,path});
    }
    const dz=(this.peek && live ? this.peek.z : bench(this,at.z+lead))-this.z;
    { const to=live && loud && this.peek && Math.abs(dz)<1.6 ? Math.min(this.peek.lean,this.room(g,this.z)) : 0; this.lean+=(to-this.lean)*(1-Math.exp(-dt*10)); }
    const speed=clamp(dz*5,-5,12);
    this.v+=(speed-this.v)*(1-Math.exp(-dt*10));
    this.z+=this.v*dt; this.dir=1;
    this.stepD+=Math.abs(this.v)*dt;
    if (this.stepD>1.55) {
      this.stepD=0;
      ev('cat_step',on ? .64 : .39,this.side*7.8,-4.6,this.z);
    }
    const up=this.clear() && this.away<=0; // 追的时候头一直抬着，眼睛跟着老鼠
    this.look+=((up ? 1 : 0)-this.look)*(1-Math.exp(-dt*8));
    this.st=this.look>.34 ? 'look' : 'walk';
    { const tx=at.x, tz=at.z+.45, dx=tx-this.gaze.x, dg=tz-this.gaze.z, d=Math.hypot(dx,dg), mv=Math.min(d,(H.seen ? 22 : 9)*dt); if (d>1e-6) { this.gaze.x+=dx/d*mv; this.gaze.z+=dg/d*mv; } }
    this.sus=Math.max(this.eye>0 && this.look>.8 ? .35 : 0, close && H.seen ? clamp((g.t-h.next+.72)/.72) : 0);
  }
  // 转盘一动，两边都来搭桌。没有抬头以前只认盘轴，不知道杯子在哪。
  // 猫在桌侧长凳赶到盘沿，不再等鼠冲上木盘才赶路。跑到位再抬头。
  takePost(dt,g,ev) {
    const z=this.side>0?-31.62:-31.82, d=z-this.z;
    const v=Math.sign(d)*Math.min(12.8,Math.sqrt(42*Math.abs(d)));
    this.v+=clamp(v-this.v,-21*dt,21*dt);
    this.z+=this.v*dt;
    this.stepD+=Math.abs(this.v)*dt;
    if(this.stepD>1.4){this.stepD=0;ev('cat_step',.42,this.side*7.8,-4.6,this.z);}
    this.look=Math.max(0,this.look-dt*3);
    this.dir=-1;this.alert=null;this.sus=0;
    if(Math.abs(d)<.06 && Math.abs(this.v)<1.1) this.v=0;
  }
  // 木盘入口留了一条快路。猫听到奔跑声先探头，真正看到鼠才伸爪。
  // 预告的是一条固定的回勾，落爪后收回。停步、斜跑或跳过都算躲开。
  rake(g) {
    const m=g.m, t=.81, x=m.x+m.vx*t, z=m.z+m.vz*t;
    const fromZ=Math.max(-35.85,z-.18),toZ=fromZ+1.72;
    const from=x+.08*this.side,to=x-.21*this.side;
    const y=g.world.ground(from,fromZ,6,0).h;
    this.go('aim');this.sus=1;this.sure=true;this.cause='bare';this.v=0;
    this.aimT=t-FALL;this.aimK=.36;this.slaps=0;this.look=1;
    this.swipe={fromZ,toZ,from,to,x:from,y,z:fromZ,duration:.39,nearest:Infinity};
    Object.assign(this.hit,{x:from,y,z:fromZ});
    g.ev('meow',.83,this.side*6.5,1.6,this.z);g.spotted++;
  }
  // 顶着茶杯在转盘上：趴在桌沿不走，轮到了才看杯子，没轮到就忙自己的。轮到谁在 cup_lights.js 里排。
  // lamp：{ k, t, act, at }。k：idle 忙别的，ear 竖耳朵，turn 转过来，on 看着杯子。at 是正在看的东西。
  byTurns(dt, g, ev) {
    const { m, tray } = g, q = tray.lamp, post = this.side > 0 ? -31.62 : -31.82;
    this.alert = null; this.smell = this.sniffing = this.can = false; this.wait = 1.2;
    if (Math.abs(this.z - post) > .32 || Math.abs(this.v) > 1.1 || !this.clear(this.z, -1)) {
      this.lamp = this.cupWatch = null;
      if (this.st !== 'walk') this.go('walk');
      return this.takePost(dt, g, ev);
    }
    if (this.st !== 'look') {
      if (this.look < .3) ev('cat_up', .5, this.side * 7, 0, this.z);
      this.go('look'); this.slaps = this.lit = 0; this.lesson = false; this.warned = 0; this.cause = 'cup';
    }
    this.v = 0; this.dir = -1; this.look = Math.min(1, this.look + dt / this.K.rise);
    const p = this.lamp ||= { k: 'idle', t: 9, n: this.side > 0 ? 1 : 0, act: null, at: null, ok: false, stop: false };
    const k = q.k !== 'off' && q.who === this.id ? q.k : 'idle';
    if (p.k !== k) {
      p.k = k; p.t = 0; p.act = null; p.x = this.gaze.x; p.z = this.gaze.z;
      if (k === 'idle') { p.at = null; p.ok = true; }
      if (k === 'on') { this.lit = 0; this.how = { run: 0, walk: 0, still: 0, cup: 0, duck: 0 }; }
    }
    p.t += dt;
    if (k === 'on') {
      // 停住就只是一只杯子。看着它走，疑心才涨，涨满要半秒多。
      const go = m.speed >= .12 || m.air, y = m.y + CUP.h * .82, e = eyeOf(this.side, 1, this.z, this.dir, EYE);
      const seen = g.world.see(e[0], e[1], e[2], m.x, y, m.z) || sight(g.world, this, 1, m.x, m.y, m.z) > 0;
      const dx = m.x - this.gaze.x, dz = m.z - this.gaze.z, d = Math.hypot(dx, dz), f = Math.min(1, SNAPV * dt / (d || 1));
      this.gaze.x += dx * f; this.gaze.z += dz * f;
      const w = this.cupWatch ||= {}; w.seen = seen; w.y = y; w.t = p.t; w.left = q.dur - q.t; w.still = !go;
      this.can = go && seen;
      if (this.can) { this.sus = Math.min(1, this.sus + dt / LOCK); this.lit += dt; this.how.cup += dt; }
      else this.sus = Math.max(0, this.sus - dt * 1.1);
      if (this.sus >= 1) {
        this.lamp = null; this.go('aim'); this.sure = false;
        this.aimT = Math.max(TUNE.aim * HANG[g.sec] / slow(g), FAIR[g.sec] - FALL - this.lit);
        this.hit.x = m.x; this.hit.y = m.y; this.hit.z = m.z;
        ev('meow', .8, this.side * 6.5, 1.6, this.z); g.spotted++;
      }
      return;
    }
    this.cupWatch = null; this.sus = Math.max(0, this.sus - dt * 1.1);
    if (k === 'ear') return; // 只有耳朵先动，眼睛还在原来那样东西上
    if (k === 'turn') {
      const u = ease(p.t / TURN); this.gaze.x = p.x + (m.x - p.x) * u; this.gaze.z = p.z + (m.z - p.z) * u; return;
    }
    // 看一眼桌上别的东西，舔舔爪子或者打个哈欠，再看另一样。光斑离杯子够远，不会让人误会。
    const far = o => Math.hypot(o.x * this.side - m.x, o.z - m.z);
    const spare = until(tray, this);
    if (p.stop !== tray.exit) { p.stop = tray.exit; p.ok ||= tray.exit; } // 盘一停，两只都有空
    if (p.act && ((p.act.t += dt) >= p.act.d || spare < .05)) p.act = null;
    if (!p.act && p.ok && this.look === 1 && p.t > .8 && spare > 2.4) {
      // 两只不做一样的事
      const twin = g.cats.find(c => c !== this)?.lamp?.act?.k, lick = twin ? twin !== 'lick' : p.n++ % 2 === 1;
      p.ok = false; p.act = lick ? { k: 'lick', t: 0, d: 2.1 } : { k: 'yawn', t: 0, d: 1.7 };
    }
    if (!p.at || (p.hold -= dt) <= 0 || far(p.at) < 3.2) {
      let best = -1, at = p.at;
      for (const o of THINGS) {
        // 转过去的路上也不扫过杯子
        const x = o.x * this.side, dx = x - this.gaze.x, dz = o.z - this.gaze.z, u = clamp(((m.x - this.gaze.x) * dx + (m.z - this.gaze.z) * dz) / (dx * dx + dz * dz || 1));
        const cross = u > .15 ? Math.hypot(this.gaze.x + dx * u - m.x, this.gaze.z + dz * u - m.z) : 9;
        const v = Math.min(far(o), 4.6) * 1.5 + Math.min(cross, 2.6) * 1.6 + (o === p.at ? -1.5 : 0) + q.rnd() * .9;
        if (v > best) { best = v; at = o; }
      }
      p.at = at; p.hold = 1.5 + q.rnd() * 1.3;
    }
    const tx = p.at.x * this.side + Math.sin(this.t * 1.9) * .16, tz = p.at.z + Math.cos(this.t * 1.3) * .16;
    const dx = tx - this.gaze.x, dz = tz - this.gaze.z, d = Math.hypot(dx, dz), f = Math.min(1, (p.t < .5 ? SNAPV : 8.5) * dt / (d || 1));
    this.gaze.x += dx * f; this.gaze.z += dz * f;
  }
  step(dt, g, ev) {
    if (g.haul && this===g.cats[0]) { watch(g,dt); pursuit(g); }
    const K = this.K, m = g.m, live = m.mode === 'play' && !(m.ghost > 0), H = slow(g), EZ = easy(g); this.t += dt; if (this.away > 0) this.away -= dt; const gone = this.away > 0; if (gone) { this.alert = null; this.smell = false; } if (this.slapT >= 0) { this.slapT += dt; if (this.slapT > 1.2) this.slapT = -1; }
    const L = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r));
    if (this.cupPush || this.st === 'bonk') return;
    if (this.st === 'bait') return this.eat(dt, ev);
    if (g.tray?.lamp && !g.win && !g.haul && live && !gone && (this.st === 'walk' || this.st === 'down' || this.st === 'stop' || this.st === 'look')) return this.byTurns(dt, g, ev);
    if (this.lamp) { // 杯子放下了，或者下了这张桌：接着照平常的看法扫
      this.lamp = this.cupWatch = null; if (this.st === 'look') { this.cause = 'patrol'; this.t = K.rise; this.dur = K.look; this.mid = { x: m.x, z: m.z, a: .4 }; }
    }
    const table=g.tray && !g.escape && m.mode==='play' && m.z< -27.4;
    const guard=table && !m.cup && m.vz< -2.45 && !g.tray.glance && !g.cats.some(c=>c.bait);
    // 木盘的咯噔声暴露了入口，只有冲过盘边才会惊动刚拍过的猫。
    if(guard && m.z < BARE && m.z > -32.75 && this.st==='look' && this.vis(g)>0
       && !g.cats.some(c=>c!==this && c.swipe && c.t<.25))return this.rake(g);
    // 脚步冲近杯架时先竖耳，两边守不同的盘沿。躲进菜后、让猫吃菜都能绕开。
    // 杯架上的瓷杯刚罩下时先收眼。到了金边再探头，继续迈步才会露馅。
    const underCup=table && m.cup && !g.tray.engaged && !g.tray.on;
    if(table && (g.tray.glance || underCup) && this.st==='look'){
      this.go('down');ev('cat_down',.5,this.side*7,0,this.z);
    }
    const post=g.tray && !g.escape && m.mode==='play' && m.z<=-18.12 && !this.bait;
    if(post && (this.st==='walk'||this.st==='down')) {
      if(table && g.tray.glance) {
        this.look=Math.max(0,this.look-dt*3);this.v=0;return;
      }
      if(Math.abs(this.z+31.7)>.32 || Math.abs(this.v)>1.1 || !this.clear(this.z,-1)){
        this.go('walk');return this.takePost(dt,g,ev);
      }
      if(guard || (live && !gone && m.z< BARE && !m.cup && !g.cats.some(c=>c.bait))) {
        this.v=0;this.dir=-1;this.smell=.16;this.scent='bare';this.stop(ev,g);this.long=.12;
        this.alert={x:0,z:-30.6,why:'bare'};return;
      }
      this.look=Math.max(0,this.look-dt*2);this.v=0;return;
    }
    if (this.st === 'catch') { if (this.t >= GCUT) this.z = this.hit.z - this.dir * (this.id === 'orange' ? 2.6 : 1.9); /* 镜头切过去的那一刻，猫已经在底下了 */ this.look = Math.max(0, this.look - dt * 4); this.v = 0; this.sus = 0; this.aimK = 0; this.open = this.t < GULP ? ease(this.t / 0.22) : 1 - clamp((this.t - GULP) / 0.09); this.gaze.x = this.side * 5; this.gaze.z = this.z; return; } // 老鼠掉下来了：张着嘴等
    if (g.haul && this.st!=='aim' && this.st!=='slap') return this.chase(dt,g,ev,live);
    if (this.st === 'walk') {
      const far = Math.abs(m.z - this.z), guard = live && !gone && m.z < -20.5 && this.z > -30, behind = guard || live && !gone && this.z - m.z > 3.5; if (guard) { this.tz = this.side > 0 ? -31.5 : -34; this.alert = null; this.wait = Math.max(this.wait, 0.3); } /* 最后一桌：两只都先跑去桃子那头守着 */ const d = this.tz - this.z, want = Math.sign(d) * Math.max(K.walk * this.pace * (this.alert ? 1.55 : 1), guard ? 8.5 : behind || far > 13 ? CATCH : 0) * H; /* 落后了就小跑赶到老鼠前头 */ this.look = L(this.look, 0, 8); this.sus = Math.max(0, this.sus - dt);
      const w = Math.abs(d) < 0.35 ? 0 : want; this.v += clamp(w - this.v, -6 * dt, 6 * dt); this.z += this.v * dt; if (Math.abs(this.v) > 0.2) this.dir = this.v > 0 ? 1 : -1;
      this.stepD += Math.abs(this.v) * dt; if (this.stepD > 0.95) { this.stepD = 0; ev('cat_step', 0.35, this.side * 7.8, -4.6, this.z); }
      if (live && !gone && !guard && !m.cup && g.camp.t > CAMP.t && !this.alert?.at && (this.sniff = (this.sniff || 0) - dt) <= 0) { this.sniff = CAMP.again; const z = this.spy(g); if (z !== null) { this.alert = { x: m.x, z: m.z, loud: 0, at: true, why: 'camp' }; this.tz = z; } }
      const o = g.cats[0] === this ? g.cats[1] : g.cats[0], last = live && !gone && m.z < BARE + 1.5; // 两只猫错开看：一只刚看完，另一只过一会儿才抬头，中间就是跑的时候；偶尔（pair）一起看
      if (live && !gone && Math.abs(m.z - this.z) < NOSE.z + scent(m.load) && TABLE.x - m.x * this.side < NOSE.x + scent(m.load) && !m.cup) { this.wait = Math.min(this.wait, 0); this.smell = NOSE.t; this.scent = 'nose'; this.alert = null; } // 贴着桌边走，猫从旁边过就闻到了：站住，耳朵先动，过半秒抬头
      if (last && !g.tray?.on && !m.cup && m.z < BARE && m.speed > 0.5 && far < 9) { this.wait = 0; this.smell = 0.5; this.scent = 'bare'; } // 光秃秃的空桌布上有东西在动：两只都马上抬头
      if (!this.alert && !this.smell && (last || !this.pair) && o.st !== 'walk' && o.st !== 'bonk' && o.st !== 'bait' && Math.abs(o.z - m.z) < o.K.far + 3) this.wait = Math.max(this.wait, last ? 1.5 : 1.7);
      if (gone) this.wait = Math.max(this.wait, 0.3); this.wait -= dt * (last ? 1.6 : 1); const there = Math.abs(d) < 0.4; if ((this.alert ? there || !this.alert.at && Math.abs(this.alert.z - this.z) < HEAR : this.wait <= 0 && far < 15) && !gone && this.clear()) { this.stop(ev, g); } else if (there && !gone) { if (this.clear()) this.pick(m.z); else this.tz = this.fit(this.z + this.dir * 2); }
      this.gaze.x = L(this.gaze.x, this.side * 5, 3); this.gaze.z = L(this.gaze.z, this.z + this.dir * 2, 3);
    } else if (this.st === 'stop') { // 站住，耳朵转过来：给玩家躲的时间
      this.v += clamp(-this.v, -9 * dt, 9 * dt); this.z += this.v * dt; if (this.alert) { const a = Math.sign(this.alert.z - this.z); if (a && Math.abs(this.alert.z - this.z) > 1.5 && this.clear(this.z, a)) this.dir = a; }
      if (this.t >= this.long) { this.v = 0; this.go('look'); ev('cat_up', 0.8, this.side * 7, 0, this.z); this.sweep = this.rnd() < 0.5 ? 1 : -1; this.slaps = 0; this.sus = this.whiff = this.lit = this.nk = 0; this.dur = K.look + (this.lesson ? 0.8 : 0); this.how = { run: 0, walk: 0, still: 0, cup: 0, duck: 0 }; this.warned = 0; this.mid = this.alert ? { x: this.alert.x, z: this.alert.z, a: 0.45 } : { x: this.side * (TABLE.x - K.deep * 0.5), z: this.z, a: 1 }; const p = this.path(0); this.gaze.x = p[0]; this.gaze.z = p[1]; this.alert = null; }
    } else if (this.st === 'look') {
      this.look = Math.min(1, this.look + dt / K.rise * (this.lesson ? 0.5 : 1) * H); if (this.alert) { this.mid = { x: this.alert.x, z: this.alert.z, a: 0.4 }; this.alert = null; this.dur = Math.max(this.dur, this.t + 1.2); }
      const near = live ? this.near(m) : 0, vis = live ? this.vis(g) : 0, sniff = near > 0.5 && vis === 0 && this.whiff < WHIFF && this.inRange(m); if (sniff && Math.hypot(m.x - this.gaze.x, m.z - this.gaze.z) < 3) { this.whiff += dt; this.dur += dt; } /* 闻得到、可是挡严了：光斑找过来，在你旁边来回闻，多停一会儿，不算看见 */ this.sniffing = near > 0.5 && (sniff || vis > 0 || this.look < 0.85);
      const p = sniff ? [m.x + Math.sin(this.whiff * 11) * 1.4, m.z + Math.cos(this.whiff * 7) * 1.1] : this.path((this.t - K.rise) / this.dur), chase = vis > 0 && (near > 0.5 || this.sus > 0.25 && this.can || this.nose(m,g) || g.runT > 0.2 && !m.cup && !quiet(m)); /* 它睁着眼你还在跑：光斑直接扑过来 */ /* 起疑了，眼睛就跟着老鼠走；老鼠近得闻得到、就在鼻子底下、或者在光秃秃的空桌布上，目光马上转过去 */
      const tx = chase ? m.x : p[0], tz = chase ? m.z : p[1], dx = tx - this.gaze.x, dz = tz - this.gaze.z, d = Math.hypot(dx, dz), mv = Math.min(d, (chase || sniff ? d > SPOT_R * 0.7 ? SNAPV : 6.5 : 7.5) * dt); if (d > 1e-6) { this.gaze.x += dx / d * mv; this.gaze.z += dz / d * mv; }
      const r = (vis > 0 ? this.sees(m, vis) : 0) * rate(m, near); if (r > 0 && m.duck > 0.5) this.nk = near; this.lit += dt; /* 光斑照到身上多久了 */ /* 会动的看得快：不动最难认，跑着一照就认出来 */ this.can = r > 0; this.sus = clamp(this.sus + (r > 0 ? r * dt / TUNE.spot / (this.cause === 'camp' ? 0.6 : EZ) * H * (this.lesson ? 0.5 : 1) : -dt * 1.1)); if (r > 0) this.how[m.cup ? 'cup' : m.duck > 0.5 ? 'duck' : m.speed > 2.5 ? 'run' : m.speed > 0.25 ? 'walk' : 'still'] += r * dt; else if (this.sus <= 0) { this.lit = 0; this.how = { run: 0, walk: 0, still: 0, cup: 0, duck: 0 }; } // how：是怎么被看清的，输了以后拿来说「为什么」
      if (this.lesson && this.warned) { this.warned += dt; this.sus = Math.min(this.sus, 0.9); if (this.warned > 0.9) { this.go('down'); ev('cat_down', 0.5, this.side * 7, 0, this.z); } return; } // 教学那一次：瞪你一眼就下去了
      if (this.lesson && this.sus >= 1) { this.warned = dt; this.sus = 0.9; g.warned = g.t; ev('warn', 0.7, this.side * 6.5, 1.6, this.z); return; } // 一局里第一次抬头，看见了也只警告，不拍
      if(table && m.z>BARE && !m.cup){this.sus=Math.min(this.sus,.55);}
      if (this.sus >= 1) { this.go('aim'); this.sure = g.runT > TUNE.long; this.aimT = Math.max((this.sure ? TUNE.fast : TUNE.aim) * HANG[g.sec] / H, FAIR[g.sec] - FALL - this.lit); /* 照到就拍的，爪影多举一会儿，来得及跑 */ /* 一路跑过来的，猫早算准了你往哪跑：爪影落在你前面，要拐弯或急停 */ this.hit.x = m.x; this.hit.y = m.y; this.hit.z = m.z;
        ev('meow', 0.8, this.side * 6.5, 1.6, this.z); g.spotted++; }
      else if (this.t > K.rise + this.dur || this.t > K.rise + 0.9 && this.sus <= 0 && Math.abs(m.z - this.z) > K.far + 1.5) { this.go('down'); ev('cat_down', 0.5, this.side * 7, 0, this.z); }
    } else if (this.st === 'aim') { // 爪影落下来，跟一小会儿就定住
      this.look = 1; this.aimK = g.haul || this.swipe ? .49+.51*ease(this.t/this.aimT) : ease(this.t / this.aimT); if (!this.swipe && !g.haul && this.t < TRACK) { const dx = m.x + m.vx * LEAD[(this.slaps || m.z < BARE || this.sure) && m.plat < 0 ? 1 : 0] - this.hit.x, dz = m.z + m.vz * LEAD[(this.slaps || m.z < BARE || this.sure) && m.plat < 0 ? 1 : 0] - this.hit.z, d = Math.hypot(dx, dz), mv = Math.min(d, 5 * dt); /* 爪影跟得上走，跟不上跑：第一下看见影子就跑，跑得掉；第二下它会估你往哪跑，要拐弯或急停 */ if (d > 1e-6) { this.hit.x += dx / d * mv; this.hit.z += dz / d * mv; } if (!m.air) this.hit.y = m.y; } this.gaze.x = L(this.gaze.x, this.hit.x, 12); this.gaze.z = L(this.gaze.z, this.hit.z, 12);
      if (this.t >= this.aimT) { this.go('slap'); this.slapT = 0; this.did = false; ev('whoosh', 0.8, this.hit.x, this.hit.y, this.hit.z); }
    } else if (this.st === 'slap') {
      this.aimK = this.t < FALL + 0.4 ? 1 : 1 - clamp((this.t - FALL - 0.4) / 0.2);
      if (!this.did && this.t >= FALL) {
        this.did = true; this.slaps++; ev('slap', 1, this.hit.x, this.hit.y, this.hit.z);
        if (this.swipe) g.shake(.84,this.hit.x,this.hit.z);
        else g.slap(this, live && Math.hypot(m.x - this.hit.x, m.z - this.hit.z) < this.paw && m.y < this.hit.y + 1.05 && (!g.haul || m.y>this.hit.y-.7));
      }
      if (this.swipe && this.did) swipeStep(g,this,live);
      if (this.t > FALL + 0.75) { if (g.haul || this.slaps >= 2 || !live) this.go('down'); else { this.go('look'); this.t = K.rise + this.dur * 0.35; this.sus = 0.45; this.lit = 0; this.dur = K.look; this.mid = { x: this.hit.x, z: this.hit.z, a: 0.5 }; } this.aimK = 0; }
    } else if (this.st === 'down') {
      this.lesson = false; this.look = Math.max(0, this.look - dt / K.down); this.sus = Math.max(0, this.sus - dt); if (this.t > K.down) { this.go('walk'); if (this.alert) this.wait = 0; else { this.wait = this.R(...K.gap) * this.lazy * REST[g.sec] / H; this.pair = this.rnd() < TUNE.pair; const back = this.rnd() < K.turn; if (gone) this.wait = Math.max(this.wait, 0.3); else if (back) { this.wait = 1.1 + this.rnd() * 0.8; this.tz = clamp(this.z - this.dir * 3, K.zMin, K.zMax); } /* 杀回马枪：刚下去没走两步又抬头 */ else this.pick(m.z); } }
    }
  }
  catch(m) { this.finishBait(); this.go('catch'); this.open = 0; const d = Math.sign(m.z - this.z); if (d) this.dir = d; this.hit.x = this.side * (TABLE.x + 0.95); this.hit.y = MOUTH; this.hit.z = m.z; }
  stop(ev, g) { this.go('stop'); if ((!g.lesson || g.t < 9) && !(g.tray && g.sec === 4)) { g.lesson ||= this.id; this.lesson = true; } /* 第一次和开局 9 秒以内抬头都是教学：慢一倍，只警告。直接试玩最后一桌时略过。 */
    this.long = (this.smell || STOP * easy(g)) / slow(g) * (this.lesson ? 2 : 1); this.cause = this.smell ? this.scent : this.alert ? this.alert.why || 'noise' : 'patrol'; this.smell = false; ev('ear', 0.6, this.side * 7, 0.6, this.z); }
  // 目光走的路：从一头扫到另一头，中间往桌子深处探一下再收回来
  path(u) { const K = this.K, M = this.mid || { x: this.side * 3, z: this.z, a: 1 }; u = clamp(u); const s = (ease(u) * 2 - 1) * this.sweep, x0 = this.side * (TABLE.x - 2.2), x1 = this.side * (TABLE.x - K.deep + 1.5), q = Math.sin(u * Math.PI * 2.5 + 0.4) * 0.5 + 0.5; return [M.a < 1 ? M.x + Math.sin(u * 9) * 1.3 * M.a : x0 + (x1 - x0) * q, M.z + s * (K.far - 1.6) * M.a]; }
  // 教学和识别共用视距。扫到但视线被挡，才是成功躲藏。
  inRange(m) { return this.look >= 0.85 && Math.abs(m.z - this.z) <= this.K.far && TABLE.x - m.x * this.side <= this.K.deep + LEAN.x * this.lean; } // 探过去多少，就多看得见多少
  scanning(m) { return this.st === 'look' && this.inRange(m) && this.sees(m, 1) > 0; }
  // 这会儿看得见多少：0 / 0.5 / 1。火锅上热气挡眼，看清要多花几倍时间；锅沿上猫闻得到你，热气就不算；浮块上要凑到 STEAM 那么近才不算
  vis(g) {
    const m = g.m; if (this.bait || !this.inRange(m) || this.fogged(g)) return 0; if (m.cup && m.speed < 0.12 && !m.air) return 0; // 顶着茶杯不动，它就是一只茶杯
    const r = Math.hypot(m.x - POT.x, m.z - POT.z); return sight(g.world, this, this.look, m.x, m.y, m.z, m.duck, m.load ? this.near(m) : undefined) * (r < POT.R + POT.lip ? 0.2 + 0.8 * fade(gap(this, m.x, m.z) - (r > POT.R - 0.2 ? scent(m.load) : 0), r > POT.R - 0.2 ? SMELL : STEAM) : 1);
  }
  // 返程：脸就在旁边、中间没东西挡。不管眼睛看着哪、头抬到多高，都看得见
  fogged(g) { const e = leaned(eyeOf(this.side, this.look, this.z, this.dir), this); return veiled(g, g.m, e[0], e[2]); } // 中间隔着白汽
  face(g) {
    const m = g.m, d = gap(this, m.x, m.z); if (this.bait || this.away > 0 || m.cup || this.look < .34 || d > SMELL[0] + .15 || this.fogged(g)) return 0;
    const see = near => sight(g.world, this, this.look, m.x, m.y, m.z, m.duck, near); return see(1) || (see(0) === 1 ? 1 : 0); // 只从缝里露出一点脚，不算
  }
  nose(m,g) { return TABLE.x - m.x * this.side < 2.2 && Math.abs(m.z - this.z) < 6 || m.z < BARE && !g.tray?.on; }
  // 看见多少：光斑照到身上才算，照不到就是 0；光斑边上慢一半
  sees(m, vis) { const d = Math.hypot(m.x - this.gaze.x, m.z - this.gaze.z); return d > SPOT_R ? 0 : vis * (d < SPOT_R * 0.75 ? 1 : 0.5); }
}
