// 顶着茶杯坐转盘，像玩「红灯绿灯」。两只猫轮流看杯子，中间有一段谁都不看。
// 轮到谁、看多久、几时看，只在这里排。猫的头、光斑、左下角的图标、提示和机器人都读同一张班表。
// tray.lamp：{ k, t, who }。k：off 没猫看，ear 耳朵先动，turn 头转过来，on 正看着杯子。
import { TRAY } from './turntable.js';
import { rng } from './rng.js';

export const EAR = .34, TURN = .34, LOCK = .52; // LOCK：被看着还在走，多久锁定
const WARN = EAR + TURN, GAP = [1.48, 2.3], LOOK = [1.2, 1.7];
const mix = ([a, b], u) => a + (b - a) * u;
const free = c => c.away <= 0 && !c.bait && c.st === 'look' && c.look > .85 && c.lamp;

// 排下一眼。先看盘几秒后停到布旁边：停着的时候不看，来不及看完就等停完再看。
// 杯子快到黑猫鼻子跟前时，把它那一眼排在那时候，凑近闻杯的近镜才演得完整。
function plan(g, q) {
  const { tray, m, cats } = g, black = cats.find(c => c.side > 0), r = q.rnd;
  q.who = q.who === 'black' ? 'orange' : 'black';
  let stop = Infinity, open = 0, enter = 0, leave = 0;
  const x0 = m.x, z0 = m.z - TRAY.z, nose = black.z - 1.2;
  if (tray.exit) { stop = 0; open = tray.stay; }
  else tray.ahead(16, (t, turn, exit) => {
    if (exit) { if (stop === Infinity) stop = t; open = t - stop; return; }
    if (stop < Infinity) return true;
    if (!tray.on || leave) return;
    const x = x0 * Math.cos(turn) + z0 * Math.sin(turn), z = TRAY.z + z0 * Math.cos(turn) - x0 * Math.sin(turn);
    const near = x > 2.3 && z < -32.1 && Math.abs(z - nose) < 2.2;
    if (near && !enter) enter = t;
    if (!near && enter) leave = t;
  });
  let best = -1;
  for (let i = 0; i < 24; i++) {
    const gap = mix(GAP, r()), dur = mix(LOOK, r()), end = gap + dur;
    if (end > stop - .15) continue;
    let score = r() * .5;
    if (enter && q.who === 'black' && gap > enter && gap + 1.24 < leave) score += 2 + dur;
    if (enter && q.who === 'orange' && enter - end < GAP[1] - .1 && leave - 1.3 - end > GAP[0] + .1) score += 1;
    const rest = stop - end;
    if (rest > GAP[1] && rest < GAP[0] + LOOK[0] + .15) score -= 1;
    if (score > best) { best = score; q.gap = gap; q.dur = dur; }
  }
  if (best < 0) { q.gap = Math.max(GAP[0], stop + open + .5 + .5 * r()); q.dur = mix(LOOK, r()); }
}

export function lights(g, dt) {
  const { tray, m, cats } = g;
  if (!tray.engaged || m.mode !== 'play' || !m.cup || m.z > -27.4 || g.over || g.win || g.escape) { tray.lamp = null; return; }
  const q = tray.lamp ||= { k: 'off', t: 0, who: 'orange', rnd: tray.dice ||= rng(g.seed ^ 0x1a3b), gap: 0, dur: 0 };
  // 橘猫在推杯，或者哪只正在拍：先不排，等它忙完从头数。
  if (tray.push || tray.retract || cats.some(c => c.st === 'aim' || c.st === 'slap')) { q.k = 'off'; q.t = q.gap = 0; return; }
  q.t += dt;
  const c = cats.find(c => c.id === q.who);
  if (q.k === 'off') {
    if (!q.gap) plan(g, q);
    if (q.t < q.gap - WARN || tray.stay > .2) return;
    let who = cats.find(c => c.id === q.who);
    if (!free(who)) who = cats.find(c => c.id !== q.who && free(c));
    if (!who) return;
    // 人在盘上挪过，停的时刻会变。看不完这一眼就让出来，停完再看。
    let soon = false;
    if (!tray.exit) tray.ahead(WARN + 1.2, (t, turn, exit) => (soon = exit));
    if (soon) { q.t = 0; q.who = q.who === 'black' ? 'orange' : 'black'; plan(g, q); return; }
    q.who = who.id; q.k = 'ear'; q.t = 0;
    g.ev('ear', .7, who.side * 7, .6, who.z);
  } else if (!free(c) || tray.stay > .2) { q.k = 'off'; q.t = q.gap = 0; }
  else if (q.k === 'ear' && q.t >= EAR) { q.k = 'turn'; q.t = 0; }
  else if (q.k === 'turn' && q.t >= TURN) { q.k = 'on'; q.t = 0; }
  else if (q.k === 'on' && q.t >= q.dur) { q.k = 'off'; q.t = q.gap = 0; }
}
// 离轮到这只猫竖耳朵还有几秒。别人还没看，就按最早的算。
export function until(tray, c) {
  const q = tray.lamp;
  if (!q || q.k !== 'off' && q.who === c.id) return 0;
  const left = q.k === 'off' ? q.gap - WARN - q.t : (q.k === 'on' ? q.dur - q.t : LOOK[0]) + GAP[0] - WARN;
  return q.k !== 'off' || q.who === c.id ? left : left + LOOK[0] + GAP[0];
}
