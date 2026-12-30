// 只接管游戏自己的静态文件。试听者指定的外部曲子沿用原来的 fetch。
async function audioBytes(url) {
  if (globalThis.feastLoad && new URL(url, location.href).origin === location.origin) return feastLoad.bytes(url);
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status + ' ' + url);
  return r.arrayBuffer();
}
// 《满汉全席》第二版的声音：夜里又大又空的石头大厅，偷偷摸摸、好笑。用法：
//   const audio = createAudio();                        // 自己会听点击、按键来解锁（浏览器规定要用户动一下才能出声）；也可以手动 audio.unlock()
//   audio.preload();                                    // 加载页的时候先把文件下载、解码好，解锁以后马上有声；await 它可以等到全部备好
//   audio.contacts(g, mv);                             // 每个逻辑步，mv.step 之后读当步停杯和扛桃落脚
//   audio.frame(g, camera, {tier, mode});                             // 游戏里每画一帧调一次：放新事件（g.events）、更新听的位置、红汤和蜡烛的远近、大厅底噪
//   audio.intro(t, intro.cues, camera);                 // 「推开大门」点下去：先 audio.unlock()，再从 t = 0 开始每帧调一次；开场完了直接调 frame，风声自己换成大厅
//   audio.event(name, vol, x, y, z);                    // 单独放一个事件（game.js 的 ev 吐出来的样子）；一个事件可能是几个声音叠起来，见 EVENTS
//   audio.play('ui_click'); audio.play('step_rice', { vol: .8, x, y, z });   // 单独放一个声音；给了位置就有远近和左右
//   audio.loop('boil', true, .7, [x, y, z]);            // 循环音，每帧重复调没关系，只会平滑改音量
//   audio.music(url); audio.music(null); audio.music(); // 换成整首循环的外曲、无配乐、还原《Tiptoe Heist》。平时不用叫：frame 看局面自己换段，见 song.js
//   audio.mute(true);
import * as LY from './layout.js'; // 只读 POT（红汤在哪）、CANDLES（蜡烛在哪）
import { rng } from './rng.js';

// n = 几个变化；db = 音量（文件已经统一过响度，这里只排大小）；ref = 多远以内不变小（1 单位 = 10 厘米）；det = 每次随机变调的幅度；seq = 按顺序播；flat = 不分远近左右
// wet = 送多少进大厅的回声（dB）；gap = 同一个声音隔多久才能再响（秒）；low = 声音太多的时候先不放它
export const SOUNDS = {
  // 老鼠
  // 开场（任务单 34）
  eave_bell: { n: 2, db: 1, flat: true, det: .02, wet: -8 }, step_wet: { n: 5, db: 0, ref: 20, det: .06, wet: -14, gap: .035, low: 1 }, skid: { n: 1, db: 2, ref: 18, det: .04, wet: -13 }, push_slip: { n: 3, db: -2, flat: true, det: .04, wet: -14 }, gate_thud: { n: 1, db: 0, flat: true, det: 0, wet: -7 }, gate_swing: { n: 1, db: 0, flat: true, det: 0, wet: -10 },
  lamp_on: { n: 4, db: 0, ref: 16, det: .05, wet: -11 }, cat_low: { n: 1, db: -1, flat: true, det: 0, wet: -9 }, heart: { n: 1, db: 0, flat: true, det: .02, wet: -26, gap: .1 }, lattice_open: { n: 1, db: 0, flat: true, det: 0, wet: -9 }, cloth_pull: { n: 3, db: 2, ref: 12, det: .06, wet: -17, gap: .05 },
  step_cloth: { n: 5, db: -6, ref: 2.5, det: .05, wet: -26, gap: .06, low: 1 }, step_china: { n: 5, db: -2, ref: 2.5, det: .04, wet: -20, gap: .06, low: 1 }, step_rice: { n: 5, db: -3, ref: 2.5, det: .05, wet: -26, gap: .06, low: 1 },
  step_wood: { n: 5, db: -1.5, ref: 2.5, det: .05, wet: -20, gap: .06, low: 1 }, step_food: { n: 5, db: -4.5, ref: 2.5, det: .06, wet: -26, gap: .06, low: 1 },
  jump: { n: 3, db: -4.5, ref: 2.5, det: .05, wet: -22 }, land: { n: 4, db: -2, ref: 2.5, det: .05, wet: -20 }, slide: { n: 3, db: -7, ref: 2.5, det: .05, wet: -22 },
  splash: { n: 3, db: -1, ref: 3, det: .04, wet: -14 }, bubble: { n: 5, db: -8, ref: 2.5, det: .10, wet: -20, low: 1 }, clink: { n: 5, db: 1, ref: 3, det: .03, wet: -12 },
  flag: { n: 5, db: -2, ref: 4, det: 0, seq: true, wet: -14 }, grab: { n: 3, db: -2, ref: 3, det: .03, wet: -18 }, carry: { n: 3, db: -4, ref: 3, det: .04, wet: -18 }, squeak: { n: 2, db: -6, ref: 3, det: .05, wet: -14 },
  cup_on: { n: 1, db: 0, ref: 3, det: .02, wet: -18 }, cup_off: { n: 1, db: 0, ref: 3, det: .02, wet: -13 },
  // 猫：位置跟着事件走。远的时候干的那份小下去，回声还在，所以听得出「在大厅那头」
  cat_step: { n: 4, db: 1, ref: 5, det: .05, wet: -11, gap: .15 }, bell: { n: 4, db: -7, ref: 5, det: .04, wet: -10, gap: .2 }, cat_up: { n: 3, db: 0, ref: 7, det: .04, wet: -10 }, cat_down: { n: 2, db: -5, ref: 6, det: .05, wet: -11 },
  snore_stop: { n: 2, db: 0, ref: 9, det: .04, wet: -10 }, ear: { n: 3, db: 1, ref: 9, det: .04, wet: -10 }, eye_open: { n: 2, db: 1, ref: 14, det: 0, wet: -9 }, seen: { n: 1, db: 0, flat: true, det: 0, wet: -13, gap: .5 },
  meow: { n: 4, db: -5, ref: 10, det: .03, wet: -10 }, whoosh: { n: 3, db: -4, ref: 5, det: .05, wet: -16 }, slap: { n: 4, db: 0, ref: 6, det: .05, wet: -10 }, bonk: { n: 1, db: 0, ref: 9, det: 0, wet: -10 }, gulp: { n: 1, db: 0, ref: 7, det: 0, wet: -14 },
  // 陷阱
  trap_snap: { n: 2, db: 0, ref: 5, det: .03, wet: -10 }, basket_prop: { n: 2, db: -1, ref: 4, det: .04, wet: -14 }, basket_fall: { n: 2, db: 0, ref: 5, det: .03, wet: -10 }, ball_loose: { n: 1, db: 0, ref: 5, det: 0, wet: -14 }, ball_stuck: { n: 1, db: 0, ref: 6, det: 0, wet: -9 },
  // 漆木转盘。n = 0 不下载，第一次响时合成。
  trayBrake: { n: 0, make: ctx => traySound(ctx, true), db: -2, ref: 5, wet: -19, gap: .96 },
  trayStart: { n: 0, make: ctx => traySound(ctx, false), db: -2, ref: 5, wet: -18, gap: .2 },
  // 输赢、界面、开场
  squash: { n: 3, db: 0, ref: 5, det: .04, wet: -16 }, fall: { n: 1, db: -2, ref: 6, det: 0, wet: -13, gap: .5 }, lose: { n: 1, db: -5, flat: true, det: 0, wet: -13, gap: 1 }, win: { n: 1, db: -2, flat: true, det: 0, wet: -13 },
  ribbon: { n: 1, db: 0, ref: 5, det: 0, wet: -15 }, peach_drop: { n: 1, db: 0, ref: 7, det: 0, wet: -13 }, peach_thud: { n: 1, db: 0, ref: 5, det: 0, wet: -13 }, ui_click: { n: 1, db: -6, flat: true, det: 0, wet: -30 },
  hall_hum: { n: 1, db: -4, flat: true, det: 0, wet: -9 }, torch_lit: { n: 3, db: -4, flat: true, det: .04, wet: -12 },
};
// 循环音：文件前后各多留 0.1 秒，真正循环的是 [0.1, 0.1 + sec]，这样 mp3 开头补的空白不会造成断口。on / off：淡入淡出几秒
export const LOOPS = {
  boil: { sec: 12, db: -8, on: .5, off: .5, ref: 1.6, wet: -18 }, snore: { sec: 9.2, db: -9, on: .25, off: .05, wet: -14 }, room: { sec: 20, db: -12, on: 1.5, off: .8 }, wind: { sec: 14, db: -9, on: .8, off: 1.2 },
  torch: { sec: 6, db: -10, on: .6, off: .8, wet: -16 }, candle: { sec: 9, db: -10, on: .3, off: .4, ref: .9, wet: -24 }, ball_roll: { sec: 4, db: 1, on: .12, off: .25, ref: 2.2, wet: -14 },
};
export const LOOP_PAD = .1;

// 配乐《Tiptoe Heist》剪成三个文件，见 song.js。循环点放在每段开头后面 0.2 秒，文件尾也多留了一截开头，所以 mp3 前面补多少空白都接得上
const TITLE_AIR = .5, SKIP = .2;

// 游戏的事件 → 放哪些声音。[名字, { vol 再乘多少, rate 变调, delay 晚几秒, skip 从第几秒开始, len 放几秒就收, key 分开算间隔, here: false 不用事件的位置 }]
// 特别的两个：'!duck' 把底噪、红汤、配乐压下去一会儿（像屏住呼吸）；'~名字' 是循环音，hold 秒内没有新事件就自己停
// 橘猫在左边（x<0），胖，声音低；黑猫在右边（x>0），瘦，声音高，带小铃铛
const black = e => e.x > 0;
export const EVENTS = {
  section: () => [],
  climb: () => [['carry', { vol: 1.2, rate: 1.35 }]], // 爬上一个矮的东西：身子蹭一下
  cat_step: e => black(e) ? [['cat_step', { rate: 1.22, vol: .75, key: 'step_r' }], ['bell', { vol: .9 }]] : [['cat_step', { rate: .88, key: 'step_l' }]],
  cat_up: e => black(e) ? [['cat_up', { rate: 1.12 }], ['bell', { vol: .8, delay: .05 }]] : [['cat_up', { rate: .92 }]],
  cat_down: e => black(e) ? [['cat_down', { rate: 1.12 }], ['bell', { vol: .6, delay: .1 }]] : [['cat_down', { rate: .92 }]],
  heart: () => [['!duck', { to: .45, hold: .5, back: .8 }], ['seen', { vol: 1.1, skip: .29, len: .26, key: 'heart' }]],
  // 返程：猫跟丢了，疑惑地哼一声；凑过来抽鼻子，两下短短的气声
  lost: e => [['!duck', { to: .5, hold: .5, back: 1.2 }], ['meow', { vol: .5, len: .3, rate: black(e) ? 1.4 : 1.2, key: 'lost' }]],
  sniff: () => [['!duck', { to: .3, hold: .7, back: 1 }], ['whoosh', { vol: 1.1, skip: .1, len: .1, rate: 1.9, key: 'sniff1' }], ['whoosh', { vol: 1.3, skip: .1, len: .13, rate: 1.6, delay: .17, key: 'sniff2' }]],
  // 火锅：汤眼咕嘟咕嘟越响越急，再「呼」地涌上来一团白汽
  simmer: () => [0, .2, .38, .54, .68, .8, .9].map((delay, i) => ['bubble', { vol: 1.5 + .22 * i, rate: .62 + .07 * i, delay, key: 'sim' + i % 4 }]),
  gush: () => [['whoosh', { vol: 1.5, rate: .5, key: 'gush' }], ['splash', { vol: .5, rate: .6, key: 'gush2' }]],
  ear: e => [['!duck', { to: .55, hold: .6, back: .8 }], ['ear', { rate: black(e) ? 1.1 : .92 }]],
  // 被看见：猫在桌边（|x|>3）叫，就是「糟了」。底噪一下子没了 → 叮、当当 → 短短一声喵 → 半秒后爪子「嗖」「啪」。赢了以后那声喵在桌子中间，不算
  meow: e => Math.abs(e.x) > 3 ? [['!duck', { to: .12, hold: .72, back: 1 }], ['eye_open', { vol: 1.2 }], ['seen', { vol: 1 }], ['meow', { delay: .17, len: .46, rate: black(e) ? 1.12 : .96 }]] : [['meow', { rate: .82 }]],
  whoosh: () => [['whoosh', { skip: .04 }]], // 文件里 0.16 秒最响，游戏在拍下前 0.12 秒发
  squash: e => e.y < -1.5 && e.y > -3 ? [['gulp', {}]] : [['squash', {}]], // 嘴的高度（cats.js 的 MOUTH = -1.9）：掉进猫嘴里
  gulp: () => [['gulp', {}]],
  lose: e => e.y < -.5 ? [['fall', { len: .47 }], ['lose', { delay: 1.15 }]] : [['lose', { delay: .5 }]], // game.js 掉下去时也发 lose，看高度分得出来
  ball_roll: () => [['~ball_roll', { hold: .6 }]],
  ball_stuck: () => [['~ball_roll', { hold: 0 }], ['ball_stuck', {}]],
  grab: () => [['peach_thud', {}], ['grab', { vol: .6 }]], // 第二版里 grab 只有一处：桃子落到头上
};

export const lin = db => 10 ** (db / 20);
export const near = (d, ref = 2.5) => ref / (ref + Math.max(0, d - ref));           // 远近：ref 以内不变，2 倍远小 6 dB
export const fileOf = (name, i, n) => n > 1 ? `${name}_${i + 1}.mp3` : `${name}.mp3`;
// 声音放在哪：返回 { gain, pan, d }。pan -1 左 … 1 右
export function place(s, p, L) {
  if (!p || s.flat) return { gain: 1, pan: 0, d: 0 };
  const dx = p[0] - L.pos[0], dy = p[1] - L.pos[1], dz = p[2] - L.pos[2], d = Math.hypot(dx, dy, dz), h = Math.hypot(L.dir[0], L.dir[2]) || 1;
  const side = d > 1e-4 ? (dx * -L.dir[2] + dz * L.dir[0]) / h / d : 0;              // 和「右边」的夹角
  return { gain: near(d, s.ref), pan: Math.max(-1, Math.min(1, side * .85 * Math.min(1, d / 1.2))), d };
}
export function xyz(v) { if (!v) return null; const a = Array.isArray(v) ? v : [v.x, v.y, v.z]; return Number.isFinite(a[0]) && Number.isFinite(a[2]) ? [a[0], Number.isFinite(a[1]) ? a[1] : 0, a[2]] : null; }
// 挑第几个变化：不连着重复同一个
export function picker(rand) { const last = {}; return (name, s) => { let i; if (s.n === 1) i = 0; else if (s.seq) i = last[name] === undefined ? 0 : (last[name] + 1) % s.n; else if (last[name] === undefined) i = Math.floor(rand() * s.n); else i = (last[name] + 1 + Math.floor(rand() * (s.n - 1))) % s.n; last[name] = i; return i; }; }

// 石头大厅的回声：代码算出来的脉冲，左右两条。先是墙上、柱子上弹回来的十几下，再是越来越密、越来越闷的尾巴（高的先没）。每条的总能量是 1
export function makeIR(sr, sec = 2.4, seed = 5) {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, s | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const n = Math.round(sr * (sec * 1.15 + .05)), out = [];
  for (let c = 0; c < 2; c++) {
    const x = new Float32Array(n); let y1 = 0, y2 = 0, hp = 0;
    for (let i = Math.round(sr * .022); i < n; i++) { const t = i / sr, rise = Math.min(1, (t - .022) / .07), a = rise * rise * 10 ** (-3 * t / sec), f = 650 + 5200 * Math.exp(-t / (sec * .16)), k = 1 - Math.exp(-2 * Math.PI * f / sr); y1 += ((rnd() * 2 - 1) - y1) * k; y2 += (y1 - y2) * k; x[i] = y2 * a / Math.sqrt(k); }
    for (let j = 0; j < 12; j++) { const t = .013 + .085 * ((j + rnd() * .8) / 12) ** 1.25, i0 = Math.round(t * sr), g = .62 * (.013 / t) ** .7 * (rnd() < .5 ? -1 : 1), w = Math.round(sr * (.0003 + .0012 * j / 12)); for (let i = -w; i <= w; i++) if (x[i0 + i] !== undefined) x[i0 + i] += g * (.5 + .5 * Math.cos(Math.PI * i / (w + 1))) / Math.sqrt(w); }
    const kh = 1 - Math.exp(-2 * Math.PI * 110 / sr); let e = 0; for (let i = 0; i < n; i++) { hp += (x[i] - hp) * kh; x[i] -= hp; if (i > n - sr * .05) x[i] *= (n - i) / (sr * .05); e += x[i] * x[i]; } const g = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) x[i] *= g; out.push(x);
  }
  return out;
}

// 木轴刹车时一粘一滑，先绷紧再一节节慢下来，停稳前收声。反转只轻碰一下，带一点回弹。
function traySound(ctx, brake) {
  const sr = 24000, b = ctx.createBuffer(1, sr * (brake ? .96 : .2), sr), x = b.getChannelData(0);
  const force = new Float32Array(x.length), rand = rng(37);
  if (brake) {
    for (let t = 0; t < .9;) {
      const tight = Math.sin(Math.PI * Math.min(1, t / .29));
      const loose = Math.sin(Math.PI * Math.max(0, t - .29) / .63);
      const hz = 91 + 156 * tight + 11 * loose - 92 * t;
      const a = (.36 + .57 * tight + .94 * loose) * (.32 + .68 * rand());
      const i = Math.round(t * sr);
      force[i] = a;
      for (let j = 1; j < 88; j++) force[i + j] = a * (.5 - rand()) * (1 - j / 88) * .38;
      t += (1 + (.5 - rand()) * (.47 - .32 * tight)) / hz;
    }
  } else {
    force[0] = 2.6;
    force[Math.round(.039 * sr)] = .75;
  }
  // 盘面低鸣，轴孔和盘沿的高音消得快。
  for (const [hz, decay, level] of [[176, 56, .082], [473, 98, .107], [917, 90, .088], [1730, 190, .053], [2930, 345, .027]]) {
    const w = 2 * Math.PI * hz / sr, r = Math.exp(-decay / sr), k = 2 * r * Math.cos(w), gain = level * Math.sin(w);
    let y = 0, prev = 0;
    for (let i = 0; i < x.length; i++) {
      const v = k * y - r * r * prev + gain * force[i];
      prev = y; y = v; x[i] += v;
    }
  }
  for (let i = 0; i < 480; i++) x[x.length - 1 - i] *= i / 480;
  return b;
}

// 一根弦、一只木鱼、一面小鼓。每样只算一次单声道，换音高改回放速率。
// 弦头偏紧，松手微微回落；泛音比基音先散。鼓皮两种振动和木鱼腔各有自己的衰减。
function instruments(ctx) {
  const sr = ctx.sampleRate, sample = (sec, fn) => {
    const b = ctx.createBuffer(1, Math.ceil(sr * sec), sr), x = b.getChannelData(0);
    for (let i = 0; i < x.length; i++) {
      const t = i / sr;
      x[i] = Math.min(1, t / .002, (sec - t) / .025) * fn(t);
    }
    return b;
  };
  const sin = f => Math.sin(2 * Math.PI * f), env = t => Math.exp(-t);
  return {
    string: sample(.82, t => {
      const f = 261.626 * t + .14 * (1 - env(46 * t));
      return .62 * env(5.2 * t) * sin(f) + .36 * env(8 * t) * sin(2.002 * f) +
        .2 * env(14 * t) * sin(3.01 * f) + .2 * env(36 * t) * sin(5.04 * f) + .12 * env(60 * t) * sin(8.15 * f);
    }),
    block: sample(.18, t => .72 * env(32 * t) * sin(521 * t) + .4 * env(65 * t) * sin(1138 * t)),
    drum: sample(.29, t => .87 * env(17 * t) * sin(139 * t + 1.32 * (1 - env(60 * t))) +
      .51 * env(26 * t) * sin(228 * t) + .37 * env(50 * t) * sin(614 * t) + .18 * env(93 * t) * sin(1237 * t)),
  };
}

// F 宫，和结尾原有的庆祝声同调。时间按局内时钟读，每步只触发刚越过的那一个音。
const stroll = [[0, 0], [3, 2], [4, 5], [8, null], [12, -3], [14, 0], [20, 2], [23, 0], [24, -5], [28, null]];
const ribbon = [[0, 0], [1, 5], [3, 9], [6, 7], [8, 9], [10, 12], [18, 0], [20, 5], [21, 7], [22, 9]];

// opt：tail 回声多长（秒，手机可以短一点）；ctx、rand、raw、log 是给检查脚本离线混音用的（02_素材/音效/混音检查.mjs）
export function createAudio(base = new URL('../assets/audio/', import.meta.url).href, opt = {}) {
  const rand = opt.rand || Math.random, off = !!opt.ctx, L = { pos: [0, 0, 0], dir: [0, 0, -1] }, pick = picker(rand), raw = new Map(), buf = new Map(), want = {}, live = {}, lastAt = {}, warned = new Set();
  let ctx = null, master = null, bed = null, send = null, hall = null, ready = null, muted = false, voices = 0, game = null, seenE = 0, scene = '', introT = -1, song = null, tune, outside = []; const said = new Set();
  let paused = false, hidden = false, reverb, impulse, output;
  const playing = new Set();
  const warn = (k, ...a) => { if (!warned.has(k)) { warned.add(k); console.warn('[audio]', ...a); } }, on = () => ctx && !muted && !paused && !hidden && (off || ctx.state === 'running');
  const files = () => { const f = ['gate_swing.mp3', ...Object.keys(LOOPS).map(k => k + '.mp3')]; for (const [k, s] of Object.entries(SOUNDS)) if (k !== 'gate_swing') for (let i = 0; i < s.n; i++) f.push(fileOf(k, i, s.n)); return f; };
  // 解码用一个不出声的离线环境，所以用户点之前就能全部备好，点下去马上有声
  let dec = null; const decode = b => new Promise((ok, no) => { const c = ctx || (dec ??= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100)), p = c.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(no); });
  // 过桥只用到这些声音。后面的碗筷和猫叫别同时挤到近景贴图前面。
  const bridge = ['eave_bell', 'wind', 'jump', 'whoosh', 'step_wet', 'skid', 'push_slip'];
  const later = ['gate_thud', 'squeak', 'gate_swing', 'torch', 'cat_step', 'cat_low', 'heart', 'lattice_open', 'room'];
  const sequence = bridge.concat(later);
  const clip = f => f.replace(/(?:_\d+)?\.mp3$/, '');
  const order = name => { const n = sequence.indexOf(clip(name)); return n < 0 ? 100 : n; };
  const line = [];
  let active = 0;
  async function read(f) {
    if (opt.opening && active >= 5) await new Promise(next => line.push(next));
    else active++;
    try {
      if (!f.startsWith('song_')) return await fromPack(base, f, bridge.includes(clip(f)) ? 'bridge' : later.includes(clip(f)) ? 'later' : 'rest');
      return await audioBytes(base + f);
    } finally { if (line.length) line.shift()(); else active--; }
  }
  const load = f => {
    if (!raw.has(f)) raw.set(f, read(f).then(decode).then(b => {
      buf.set(f, b);
      // 玩家已经推门时，风声到手就开始，不等最后一只碗。
      if (opt.opening) for (const k of Object.keys(want)) if ((want[k]?.clip || k) + '.mp3' === f) apply(k);
    }).catch(e => { raw.delete(f); throw e; }));
    return raw.get(f);
  };
  const queue = first => {
    const all = files();
    if (!opt.opening) return all;
    return all.filter(f => !first || bridge.includes(clip(f))).sort((a, b) => order(a) - order(b));
  };
  // 回声的脉冲要算约 0.1 秒：加载时按两种常见的采样率先算好，点下去那一刻不用等
  const irs = {}, irOf = sr => irs[sr] ??= makeIR(sr, opt.tail || 2.4); const warm = () => [48000, 44100].forEach((sr, i) => setTimeout(() => irOf(sr), 60 + i * 120));
  const preload = (first = false) => (warm(), Promise.all(queue(first).map(f => load(f).catch(() => { })))); // 没下到的，解锁时再试一次；全好了这个 Promise 才完

  function openHall() {
    reverb = ctx.createConvolver(); reverb.normalize = false; reverb.buffer = impulse;
    send.connect(reverb); reverb.connect(hall);
  }
  function unlock() {
    if (ctx) { if (!off && ctx.state !== 'running' && !document.hidden) ctx.resume(); return ready; }
    const AC = opt.ctx ? null : window.AudioContext || window.webkitAudioContext; if (!AC && !opt.ctx) return Promise.resolve();
    ctx = opt.ctx || new AC({ latencyHint: 'interactive' }); if (!off && ctx.state !== 'running') ctx.resume();
    master = ctx.createGain(); bed = ctx.createGain(); bed.connect(master);
    score = ctx.createGain(); score.gain.value = level = 0; score.connect(master);
    air = ctx.createGain(); air.gain.value = 0; let way = air; for (const v of Object.values(veil)) { v.f = ctx.createBiquadFilter(); v.f.type = 'highshelf'; v.f.frequency.value = v.hz; v.f.gain.value = 0; way.connect(v.f); way = v.f; } way.connect(master);
    send = ctx.createGain(); hall = ctx.createGain(); hall.connect(master);
    const ir = irOf(ctx.sampleRate);
    impulse = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    ir.forEach((x, i) => impulse.copyToChannel(x, i));
    // 末级给爪声、夹响和失手音重叠留余量。
    output = ctx.createGain(); output.connect(ctx.destination);
    if (opt.raw) master.connect(output);
    else {
      const c = ctx.createDynamicsCompressor(), post = ctx.createGain();
      c.threshold.value = -6; c.knee.value = 0; c.ratio.value = 12; c.attack.value = .002; c.release.value = .12;
      post.gain.value = lin(-2); master.connect(c); c.connect(post); post.connect(output);
    }
    if (!off) {
      hidden = document.hidden;
      document.addEventListener('visibilitychange', () => {
        hidden = document.hidden; gate();
        if (hidden) ctx.suspend(); else ctx.resume();
      });
    }
    gate();
    ready = Promise.all(queue(false).map(f => load(f).catch(e => console.warn('[audio] 没加载到', f, e.message)))).then(() => { for (const k of Object.keys(want)) apply(k); return off && tune === undefined ? fetchSong() : null; });
    if (tune) music(tune.url, tune.vol);
    return ready;
  }
  if (!off && typeof window !== 'undefined') for (const k of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(k, unlock, { capture: true, passive: true });

  // 配乐独走一路，警报出现前压低，持续到声头过去再慢回。鼓和弦不送大厅长回声。
  let bank, score, level, hush = 0, shade = 0, dip = 0, sceneBeat = '', beat = -1, low = opt.tail <= 1.4;
  const notes = new Map();
  // 猫的脚步、铃铛落下来，曲子那一刻盖得住它，才把曲子的高处按下去一下，刚好让出来就够：脚步压 1200 Hz 以上，铃压 4000 Hz 以上。
  // 大多数脚步本来就露在外面，不用动；低音和旋律照走
  const veil = { paw: { hz: 1200, max: 28, till: 0, db: 0 }, bell: { hz: 4000, max: 40, till: 0, db: 0 } }, MARGIN = 9, YIELD = .15;
  function part(kind, g, delay) {
    const t = ctx.currentTime, d = decks.find(d => d.loop && d.t <= t && t < d.off), v = veil[kind]; if (!d) return;
    const s = SONG[d.k], i = Math.floor((where(d, t) + delay) / .05), x = 20 * Math.log10(s.vol / g) - 40 + MARGIN; let db = 0;
    for (let j = i; j < i + 3; j++) { const of = k => parseInt(s[k][j] || '0', 36) * 2 + x; db = Math.max(db, kind === 'bell' ? of('bell') : of('step') > 0 ? of('high') : 0); }
    db = Math.min(v.max, db * 1.25); let hold = delay + YIELD; if (db < 1) return; // 1.25：滤波器在转弯的地方压不足
    if (t < v.till && v.db > db) { db = v.db; hold = Math.max(hold, v.till - t); }
    v.db = db; v.till = t + hold; const k = v.f.gain; k.cancelScheduledValues(t); k.setTargetAtTime(-db, t, .002); k.setTargetAtTime(0, t + hold, .05);
  }
  function protect(name, delay = 0, g = 1) {
    const t = ctx.currentTime + delay;
    if (name === 'bell') part('bell', g, delay); else if (name === 'step_l' || name === 'step_r') part('paw', g, delay);
    if (name === 'bell') shade = Math.max(shade, t + .07);
    else if (['ear', 'cupStill', 'trap_click', 'trap_snap', 'basket_prop', 'basket_fall', 'ball_loose', 'whoosh', 'slap'].includes(name)) hush = Math.max(hush, t + .20);
    else if (name === 'heart') hush = Math.max(hush, t + .27);
    else if (name === 'seen' || name === 'eye_open') hush = Math.max(hush, t + .14);
  }
  function quietNotes(wait = 0) {
    for (const [n, a] of notes) {
      if (wait) a.gain.setTargetAtTime(0, ctx.currentTime + Math.max(0, wait - .004), .001);
      n.stop(ctx.currentTime + wait);
    }
    notes.clear();
  }
  function strike(key, semitone, vol, at = 0) {
    // 单声部换音前先把旧音收掉，留 4 ms 松弦。
    const wait = Math.max(low && notes.size ? .004 : 0, at - ctx.currentTime);
    if (low && notes.size) quietNotes(wait);
    if (key === 'drum') dip = Math.max(dip, ctx.currentTime + wait + .12);
    const n = ctx.createBufferSource(), a = ctx.createGain();
    bank ??= instruments(ctx); n.buffer = bank[key]; n.playbackRate.value = 2 ** (semitone / 12);
    a.gain.value = vol; n.connect(a); a.connect(score);
    notes.set(n, a); n.onended = () => { notes.delete(n); a.disconnect(); }; n.start(ctx.currentTime + wait);
    opt.log?.({ name: 'score', key, t: ctx.currentTime + wait, rate: n.playbackRate.value, vol, low, part: sceneBeat });
  }
  let pulse = 0, pulseTime = 0;
  function scoreFrame(g, mode, rush) {
    const t = ctx.currentTime, w = g.win?.t, cats = g.cats || [];
    const end = mode === 'won' || w >= 4.62, active = mode === 'play' && !end;
    if (!g.over && !g.win && active) {
      if (g.m?.lit > .08 && g.beat < .12) protect('heart');
      for (const c of cats) {
        // 返程急跑时不再更新巡逻的 wait，步幅也从 .95 换成 1.55。
        if (!rush && c.st === 'walk' && Math.abs(c.z - g.m?.z) < 15 && !c.alert && c.wait > 0 && c.wait < .07) protect('ear');
        if (c.side > 0 && (c.st === 'walk' && c.stepD + Math.abs(c.v) * .06 > (rush ? 1.55 : .95) || c.st === 'stop' && c.long - c.t < .06)) protect('bell');
      }
    }
    const gap = w >= 2.65 - 1e-6 && w <= 3.25 + 1e-6;
    const v = !active || g.over || gap ? 0 : w >= 2.48 && w < 2.65 ? .001 : t < hush ? .07 : t < shade ? .5 : 1;
    if (level !== v) {
      const k = score.gain; k.cancelScheduledValues(t);
      if (gap) k.setValueAtTime(0, t);
      else k.setTargetAtTime(v, t, v < level ? (v === .001 ? .023 : .0007) : .072);
      level = v;
    }
    if (tune !== undefined) {
      if (active && song?.buffer && !song.n) {
        const n = song.n = ctx.createBufferSource();
        n.buffer = song.buffer; n.loop = true; n.connect(song.a); n.start(t, song.offset); song.start = t;
      }
      if (end && song?.n) stopSong(true, .012);
      return;
    }
    const piece = songFrame(g, mode, active, t); // '' 没有曲子（退回合成声）；wait 还在下；on 在响
    if ((sceneBeat === 'rush') !== !!rush) quietNotes(.004);
    if (!active || g.over) { sceneBeat = ''; return; }
    // 茶杯巷换成一重一轻的心鼓。按局内走过的时间积拍，减速躲爪时一起慢下来。
    // 竖耳、挥爪、落掌让出声头，跳过的拍子不补。
    if (rush && piece === 'on' && beatAt) { heartOnBeat(t, rush); return; }
    if (rush) {
      if (sceneBeat !== 'rush') { sceneBeat = 'rush'; beat = -1; pulse = 0; pulseTime = g.t; }
      pulse += (g.t - pulseTime) * (2 + rush * 1.15);
      pulseTime = g.t;
      const i = 2 * Math.floor(pulse) + (pulse % 1 >= .36 ? 1 : 0);
      if (i === beat) return;
      beat = i;
      if (t >= hush) strike('drum', i % 2 ? 3 : -4, (.125 + .135 * rush) * (i % 2 ? .59 : 1));
      return;
    }
    const chase = cats.find(c => c.st === 'aim'), stop = cats.find(c => c.st === 'stop' || c.st === 'look' && c.t < .78);
    const part = g.win ? 'ribbon' : chase ? 'aim' : stop ? 'drum' : 'stroll';
    if (piece && (part === 'stroll' || part === 'ribbon' && piece === 'on')) { sceneBeat = part; beat = -1; return; } // 有曲子就不用合成的拨弦，猫停下、瞄准的鼓点照打
    const u = g.win ? w / .2 : chase ? (chase.t - .16) / .15 :
      stop ? (stop.t + (stop.st === 'look' ? stop.long : 0) - .265) / .68 : (g.t - .35) / .4;
    const i = Math.floor(u + 1e-6);
    if (!Number.isFinite(i) || part === sceneBeat && i === beat) return;
    sceneBeat = part; beat = i;
    if (i < 0 || u - i > .55 || gap || t < hush && !chase) return;
    const up = piece ? 1.75 : 1; // 底下有曲子，鼓点重一点
    if (part === 'aim') strike('drum', i % 2 ? 7 : 3, up * (i % 2 ? .118 : .167));
    else if (part === 'drum') {
      if (i % 3 !== 2) strike('drum', i % 3 ? 3 : -2, up * (i % 3 ? .072 : .098));
    } else {
      const step = g.win ? i : i % 32, note = (g.win ? ribbon : stroll).find(p => p[0] === step);
      if (!note) return;
      if (note[1] === null) strike('block', 0, .037);
      else strike('string', note[1], g.win ? .077 : .066);
    }
  }

  // ———— 曲子。放哪一段只看这一格的局面，所以暂停、切后台、重来以后照局面接回去，不会叠两层 ————
  const tape = {}; let SONG = null, tapeP = null, tapeAgain = 0, tapeWait = 10, noTape = false, decks = [], plan = '', kept = null, beatAt = null, gait = 1, lastPulse = 0;
  const fetchSong = () => tapeP ??= (async () => { if (!off) await ready; ({ SONG } = await import('./song.js')); await Promise.all(Object.keys(SONG).map(async k => { tape[k] ??= await read(SONG[k].f).then(decode); })); noTape = false; })()
    .catch(e => { noTape = true; tapeP = null; tapeAgain = ctx.currentTime + (tapeWait *= 2); warn('song', '配乐没加载到，先用合成', e.message); });
  const where = (d, t) => { const s = SONG[d.k], end = s.at + SKIP + s.loop, p = d.from + t - d.t; return p < end ? p : end - s.loop + (p - end) % s.loop; };
  // 下一个小节头（div = 1）或下一拍（div = 4）在什么时候
  const head = (d, t, div) => { const s = SONG[d.k], step = s.loop / s.bars / div, u = where(d, t) - s.at - s.lag, w = step - ((u % step) + step) % step; return t + (w < .02 ? w + step : w); };
  function spin(k, at, from, fade) {
    const s = SONG[k], n = ctx.createBufferSource(), a = ctx.createGain(), d = { k, n, a, t: at, from, loop: !!s.loop, off: Infinity };
    n.buffer = tape[k]; if (s.loop) { n.loop = true; n.loopStart = s.at + SKIP; n.loopEnd = s.at + SKIP + s.loop; }
    a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(s.vol, at + fade); n.connect(a); a.connect(air);
    n.onended = () => { a.disconnect(); decks = decks.filter(x => x !== d); }; n.start(at, from); decks.push(d); opt.log?.({ name: 'song', k, t: at, from }); return d;
  }
  function cut(d, at, fade = .008) { const g = d.a.gain; g.cancelScheduledValues(at - fade); g.setValueAtTime(SONG[d.k].vol, at - fade); g.linearRampToValueAtTime(0, at); d.n.stop(at + .01); d.off = at; }
  let air = null, airLevel = -1;
  // 曲子全停，记住停在哪。下一帧照局面接着放；rewind 就从头
  function halt(rewind, fade = 0) {
    const t = ctx.currentTime, d = decks.find(d => d.loop && d.t <= t && t < d.off); kept = rewind ? null : d ? { k: d.k, at: where(d, t) } : kept;
    for (const d of decks) d.n.stop(t + fade); decks = []; plan = ''; airLevel = -1;
    air.gain.cancelScheduledValues(t); if (fade) air.gain.setTargetAtTime(0, t, fade / 6); else air.gain.setValueAtTime(0, t);
  }
  function songFrame(g, mode, active, t) {
    if (!tapeP && t >= tapeAgain) fetchSong(); // 第一次画大厅的时候才开始下：开场已经放完，不和它抢
    const w = g.win?.t, f = g.finish?.t, want = f !== undefined ? 'end' : w !== undefined || g.haul ? 'chase' : 'sneak', T = SONG?.turns;
    const need = want === 'sneak' ? tape.sneak : tape.chase && tape.turns, run = decks.find(d => d.loop && d.t <= t && t < d.off);
    beatAt = null; if (!need && run && run.k !== want) cut(run, t + .02);
    if (need && plan !== want && (active || mode === 'title' || mode === 'go')) {
      const roll = (from, a, b) => { if (b - a > .05) cut(spin('turns', a, from, .003), b, .015); };
      if (want === 'sneak') { spin('sneak', t + .01, kept?.k === 'sneak' ? kept.at : SONG.sneak.at, kept || mode !== 'title' ? .25 : 2.2); }
      else if (want === 'chase') {
        // 拉绸：走完这一小节 → 一串滚奏，拉到多长算多长 → 一拍下滑 → 两只猫撞上的那一下正好是追逐的小节头
        const s = SONG.chase, go = t + (w === undefined ? -1 : 2.9 - w), up = go - s.slide - .004;
        if (up > t + .02) { const a = run ? Math.min(head(run, t, 1), up) - .004 : t + .01; if (run) cut(run, a); roll(T.roll, a, up); spin('chase', up, s.at - s.slide, .004); }
        else { if (run) cut(run, t + .012, .01); spin('chase', t + .01, kept?.k === 'chase' ? kept.at : go > t ? s.at - (go - t) : s.at, .25); }
      } else if (f < .7) {
        // 到家：走完这一拍 → 高音滚奏 → 最后两下，第二下对上落进竹篮
        const end = t + 1.05 - f - T.last - .004, a = run ? Math.min(head(run, t, 4), end) - .004 : t + .01; if (run) cut(run, a); roll(T.trill, a, end); spin('turns', end, T.end, .003);
      }
      plan = want; kept = null;
    }
    // 音量：标题很轻；被发现、掉命收住；猫的声音、提醒的鼓点响的时候让开
    const look = !active || g.over || !g.cats ? 1 : g.cats.some(c => c.st === 'aim') ? .32 : g.m?.lit > .08 || !g.haul && !g.win && g.cats.some(c => c.st === 'stop' || c.st === 'look' && c.lamp?.k !== 'idle' && Math.abs(c.z - g.m.z) < 9) ? .62 : 1;
    const v = g.over ? 0 : (mode === 'title' ? TITLE_AIR : 1) * Math.min(look, t < hush ? .07 : t < dip ? .1 : t < shade ? .6 : 1);
    if (v !== airLevel) { const k = air.gain; k.cancelScheduledValues(t); k.setTargetAtTime(v, t, v < airLevel ? .006 : v > .4 && airLevel >= .5 ? .4 : airLevel ? .09 : .3); airLevel = v; }
    if (run?.k === 'chase') beatAt = run;
    return need ? 'on' : noTape ? '' : 'wait';
  }
  // 最后一段的心鼓踩着曲子的拍子打，越近越快：先一拍一下，再半拍一下。早一点点排好，不受画面快慢影响
  function heartOnBeat(t, rush) {
    const s = SONG.chase, step = s.loop / s.bars / 4; if (sceneBeat !== 'rush') { sceneBeat = 'rush'; gait = 1; lastPulse = t; }
    const u = (where(beatAt, t) - s.at - s.lag) / step, on = t - (((u % 1) + 1) % 1) * step; // 这一拍的头
    if (rush < .3) gait = 1; else if (rush > .5) gait = 2;
    for (let i = 0; i < 2 * gait + 2; i++) for (const dub of [0, 1]) { const at = on + (i + dub * .36) * step / gait; if (at <= lastPulse + .02 || at < t || at > t + .07) continue; lastPulse = at; if (at >= hush) strike('drum', dub ? 3 : -4, (.15 + .16 * rush) * (dub ? .59 : 1), at); }
  }

  function out(node, pan) { if (!ctx.createStereoPanner) return node; const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); return p; }
  function play(name, o = {}) {
    const s = SOUNDS[name]; if (!s) { warn(name, '没有这个声音', name); return; } if (!on()) return;
    const t = ctx.currentTime, key = o.key || name; if (t - (lastAt[key] ?? -9) < (key === 'heart' ? .03 : s.gap ?? .03) || voices >= (s.low ? 20 : 32)) return;
    const f = s.make ? name : fileOf(name, pick(name, s), s.n);
    if (s.make && !buf.has(f)) buf.set(f, s.make(ctx));
    const b = buf.get(f); if (!b) return; const { gain, pan, d } = place(s, xyz(o), L), v = lin(s.db) * (o.vol ?? 1), g = v * gain, w = v * lin(s.wet ?? -16) * near(d, (s.ref || 5) * 3); if (g < .0008 && w < .0004) return; lastAt[key] = t;
    protect(key, o.delay, g);
    const n = ctx.createBufferSource(), a = ctx.createGain(), q = ctx.createGain(), t0 = t + (o.delay || 0), skip = o.skip || 0; n.buffer = b; n.playbackRate.value = (o.rate || 1) * (s.make ? 1 : 1 + (rand() * 2 - 1) * s.det);
    a.gain.value = g; q.gain.value = g > 1e-6 ? w / g : 0; n.connect(a); a.connect(q); q.connect(send); const p = out(a, pan); p.connect(master);
    if (opt.log) opt.log({ name, key, t: t0, g, w, d, vol: o.vol ?? 1, rate: n.playbackRate.value });
    playing.add(n); voices++; n.onended = () => { if (playing.delete(n)) voices--; a.disconnect(); q.disconnect(); if (p !== a) p.disconnect(); }; n.start(t0, skip);
    if (o.len) { a.gain.setValueAtTime(g, t0 + o.len - .07); a.gain.linearRampToValueAtTime(0, t0 + o.len); n.stop(t0 + o.len + .02); } // 只能先 start 再 stop
    return { a, n };
  }

  // 循环音：want 是想要的样子，live 是真的在响的
  function apply(name) {
    const w = want[name], clip = w?.clip || name, s = LOOPS[clip], b = buf.get(clip + '.mp3'); if (!ctx || !b || !w || paused || hidden || muted) return; const t = ctx.currentTime, cur = live[name], { gain, pan } = place({ ref: s.ref || 5 }, w.pos, L), g = w.on ? lin(s.db) * w.vol * gain : 0;
    if (g > .0012) {
      if (cur) { cur.a.gain.setTargetAtTime(g, t, .08); if (cur.p.pan) cur.p.pan.setTargetAtTime(pan, t, .08); return; }
      const n = ctx.createBufferSource(), a = ctx.createGain(), q = ctx.createGain(); n.buffer = b; n.loop = true; n.loopStart = LOOP_PAD; n.loopEnd = LOOP_PAD + s.sec; a.gain.setValueAtTime(0, t); a.gain.setTargetAtTime(g, t, s.on / 3); q.gain.value = s.wet === undefined ? 0 : lin(s.wet);
      n.playbackRate.value = w.rate || 1;
      n.connect(a); a.connect(q); q.connect(send); const p = out(a, pan); p.connect(name === 'ball_roll' ? master : bed); playing.add(n); n.onended = () => { playing.delete(n); a.disconnect(); q.disconnect(); p.disconnect(); }; n.start(t, LOOP_PAD + (w.skip || 0)); live[name] = { n, a, p, q };
    } else if (cur) { delete live[name]; cur.a.gain.cancelScheduledValues(t); cur.a.gain.setTargetAtTime(0, t, s.off / 3); cur.n.stop(t + s.off * 2.5); }
  }
  function loop(name, yes = true, vol = 1, pos = null) {
    if (!LOOPS[name]) { warn(name, '没有这个循环音', name); return; } const p = xyz(pos), w = want[name];
    if (w && !p && !w.pos && w.on === !!yes && Math.abs(w.vol - vol) < .004) return; want[name] = { on: !!yes, vol, pos: p, till: null }; apply(name);
  }

  // 同一段呼噜，橘猫从呼气起，黑猫从吸气起。用各自猫头的位置，埋头吃就收掉那一边。
  function purr(g, rush) {
    for (const c of g.cats) {
      const right = c.side > 0, key = right ? 'purrR' : 'purrL';
      if (!rush || c.bait || c.away > 0) {
        if (want[key]) { want[key].on = false; apply(key); delete want[key]; }
        continue;
      }
      const z = c.z + 1.2, behind = Math.min(1, Math.max(0, (g.m.z - z + 2) / 4));
      want[key] = { clip: 'snore', on: true, pos: [c.side * 6.7, 1.2, z],
        vol: Math.sqrt(rush) * (.96 + .75 * behind), rate: right ? 1.34 : 1.08, skip: right ? .15 : 1.84 };
      apply(key);
    }
  }

  function duck({ to = .3, hold = .6, back = .8 }) { if (!on()) return; const g = bed.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, .025); g.setTargetAtTime(1, t + hold, back / 3); }
  function event(name, vol = 1, x, y, z) {
    if (!on()) return;
    if (name === 'trap_click') protect(name);
    const e = { vol, x, y, z }, f = EVENTS[name], list = f ? f(e) : SOUNDS[name] ? [[name, {}]] : null; if (!list) { warn('e:' + name, '不认识的事件', name); return; }
    for (const [k, o] of list) {
      if (k === '!duck') duck(o);
      else if (k[0] === '~') { const n = k.slice(1); loop(n, o.hold > 0, vol * (o.vol ?? 1), o.hold > 0 ? [x, y, z] : null); if (ctx && o.hold > 0) want[n].till = ctx.currentTime + o.hold; }
      else play(k, { ...o, vol: vol * (o.vol ?? 1), ...(o.here === false ? {} : { x, y, z }) });
    }
  }

  function setListener(pos, dir) { const p = xyz(pos), d = xyz(dir); if (p) L.pos = p; if (d && Math.hypot(...d) > 1e-6) L.dir = d; }
  function ear(cam) { if (!cam) return; const e = cam.matrixWorld && cam.matrixWorld.elements; setListener(cam.position, e ? [-e[8], -e[9], -e[10]] : null); }
  function space(k) { if (hall) hall.gain.setTargetAtTime(k, ctx.currentTime, .35); } // 1 是大厅里，外面和巷子小一点
  function inHall() { if (scene === 'hall' || !ctx) return; scene = 'hall'; loop('wind', false); loop('torch', false); loop('room', true); space(1); for (const s of outside) { const t = ctx.currentTime; s.a.gain.setTargetAtTime(0, t, .15); s.n.stop(t + 1); } outside = []; } // 跳过开场时，开门声别拖进大厅

  // 标题画面的底噪：大厅的空气声托高，加上烛火的毕剥和远处的猫呼噜。开始玩就慢慢退回去
  const REST = [['restFire', 'candle', 2.2, .94, 2], ['restPurr', 'snore', .62, .86, 0]]; let rest = false, restK = 0;
  function restStep() { restK += ((rest ? 1 : 0) - restK) * .045; if (!rest && restK < .01) { if (!restK) return; restK = 0; } if (scene !== 'hall') return; loop('room', true, 1 + 2.0 * restK); for (const [k, clip, vol, rate, skip] of REST) if (restK) { want[k] = { clip, on: true, vol: vol * restK, pos: null, rate, skip, till: null }; apply(k); } else if (want[k]) { want[k].on = false; apply(k); delete want[k]; } }

  const cheerAt = 4.8;
  let movingCup = false, cheer = null, lastMode = '';
  function bind(g) {
    if (g === game) return;
    if (game) reset(lastMode !== 'title'); // 从标题点开始，曲子接着走，不从头再来
    game = g; seenE = 0; movingCup = false; cheer = null;
  }
  function contacts(g, mv) {
    bind(g);
    const m = g.m;
    if (mv.resplash) {
      const [x, y, z] = mv.resplash;
      play('splash', { key: 'resplash', x, y, z, vol: .82, rate: 1.23, len: .34 });
    }
    // 杯子走过才收声。截取瓷沿的碰响，起疑时压低、缩短，已瞄准就只留警报。
    if (movingCup && mv.cupStill && !g.over && !g.cats.some(c => c.st === 'aim' || c.st === 'slap' || c.sus >= 1)) {
      const doubt = g.cats.some(c => c.sus > 0);
      play('cup_on', { x: m.x, y: m.y, z: m.z, key: 'cupStill', rate: doubt ? .74 : 1.12, vol: doubt ? .36 : .63, len: doubt ? .1 : .14 });
    }
    movingCup = !!m.cup && !mv.cupStill && !g.over;
    // 普通跑动由规则发声。扛桃时只听当步后脚着地，不按时间另打拍子。
    if (g.win && g.peach?.on && !g.win.hop) for (const p of mv.contacts) {
      play('step_cloth', { x: p.x, y: p.y, z: p.z, key: 'peach' + p.side, rate: .86, vol: mv.contacts.length > 1 ? .9 : 1.65 });
    }
  }

  function frame(g, cam, { tier, mode = 'play' } = {}) {
    bind(g); lastMode = mode;
    if (!on()) { seenE = g.events.length; return; }
    if (tier && low !== (tier === 'low')) { low = tier === 'low'; if (low) quietNotes(); }
    ear(cam); inHall(); rest = mode === 'title'; restStep();
    // 镜头遇到高碗会贴近。追逐声的距离跟着鼠耳走，左右跟着屏幕走。
    const chasing=g.haul && !g.finish && !g.over;
    if(chasing)setListener([g.m.x,g.m.y+.48,g.m.z],null);
    const dash = chasing && mode === 'play' ? Math.min(1, Math.max(0, (g.m.z - 22) / 11)) : 0;
    const rush = dash * dash * (3 - 2 * dash);
    if (rush || want.purrL || want.purrR) purr(g, rush);
    for (; seenE < g.events.length; seenE++) {
      const e = g.events[seenE];
      if (e.t < g.t - .25) continue; // 开场、切到后台时攒下的旧事件不补放
      if (chasing && e.name==='meow') {
        // 同时扑时保留左右两声，别让居中的警报盖掉离得近的那一只。
        duck({to:.37,hold:.46,back:.55});
        play('meow',{x:e.x,y:e.y,z:e.z,vol:e.vol,rate:e.x>0?1.11:.93,
          key:e.x>0?'dashL':'dashR',len:.42});
      } else if(chasing && (e.name==='cat_step'||e.name==='ear')){
        const near=Math.max(0,1-Math.abs(g.m.z-e.z)/8);
        event(e.name,e.vol*(.65+near*.62),e.x,e.y,e.z);
        // 追到身后才听见短刮。用猫原来的落脚事件，左右各算一次，吃饵时不抓。
        if (rush > .1 && e.name === 'cat_step' && e.z < g.m.z && want[e.x > 0 ? 'purrR' : 'purrL']) {
          play('slide', { key: e.x > 0 ? 'rakeR' : 'rakeL', x: e.x * .71, y: 0, z: e.z,
            vol: 1.18 * rush * near, rate: e.x > 0 ? 1.64 : 1.27, len: .14 });
        }
      } else if (rush && e.name === 'slap' && e.y < .14) {
        event(e.name, e.vol, e.x, e.y, e.z);
        // 合扑可能落在同一半边桌上，按出爪的猫分声部。刮布紧贴肉垫拍下的那一下。
        const c = g.cats.find(c => c.st === 'slap' && Math.abs(c.hit.x - e.x) < .001);
        if (c) play('slide', { key: 'claw' + c.side, x: e.x, y: e.y, z: e.z,
          vol: (.86 + .46 * rush) * (e.y > .04 ? .54 : 1), rate: c.side > 0 ? 1.46 : 1.07,
          len: c.swipe?.duration || .2, delay: .025 });
      } else if (e.name === 'win' && g.win) cheer = e;
      // 顶杯时，抬头声和项圈会盖住接下来的一声轻叮。
      else if (e.name === 'cat_up' && g.m?.cup) event(e.name, e.vol * .55, e.x, e.y, e.z);
      else if (e.name === 'squash' && g.over?.eaten) event('gulp', e.vol, e.x, e.y, e.z);
      else if (e.name === 'splash') play('splash', { x: e.x, y: e.y, z: e.z, vol: e.vol, rate: .94, len: .30 });
      else event(e.name, e.vol, e.x, e.y, e.z);
    }
    // 撞头当帧照响。庆祝音的重拍在文件第 0.60 秒，对齐 5.4 秒抬眼。跟演出走，暂停不抢跑。
    if (cheer && g.win?.t >= cheerAt - 1e-6) {
      if (g.win.t < cheerAt + .25) event('win', cheer.vol, cheer.x, cheer.y, cheer.z);
      cheer = null;
    }
    scoreFrame(g, mode, rush);
    for (const k of Object.keys(want)) if (want[k].till && ctx.currentTime > want[k].till) loop(k, false);
    const P = LY.POT, p = L.pos; if (P) { const dx = P.x - p[0], dz = P.z - p[2], d = Math.hypot(dx, dz) || 1, k = Math.max(0, d - P.R * .7) / d; loop('boil', d < 16, 1, [p[0] + dx * k, P.broth ?? 1, p[2] + dz * k]); } // 从锅里离你最近的那一片汤发出来
    let b = null, bd = 4.5; for (const c of LY.CANDLES || []) { const d = Math.hypot(c.x - p[0], (c.y || 0) + c.h - p[1], c.z - p[2]); if (d < bd) { bd = d; b = c; } } loop('candle', !!b, b ? (1 - bd / 4.5) ** .5 : 0, b && [b.x, (b.y || 0) + b.h, b.z]);
  }

  // 开场：cues 是 intro.js 给的 [{ t, name }]
  const at3 = c => c.p ? { x: c.p[0], y: c.p[1], z: c.p[2] } : {}, CUE = {
    eave: c => play('eave_bell', { vol: c.vol }), leap: () => play('jump', { vol: .9, rate: .8 }), rush: () => play('whoosh', { vol: .5, rate: .42 }), paw: c => play('step_wet', { ...at3(c), vol: c.vol }), tap: c => play('step_china', { ...at3(c), vol: c.vol * .7 }), pull: c => play('cloth_pull', { ...at3(c), vol: c.vol }), skid: c => play('skid', { ...at3(c), vol: c.vol }), push: c => play('push_slip', { vol: c.vol }),
    thud: () => { duck({ to: .35, hold: .5, back: .8 }); play('gate_thud'); }, yelp: () => play('squeak', { vol: .8, rate: 1.12 }), cat_low: () => play('cat_low'), heart: c => play('heart', { vol: c.vol }), dish: c => play('clink', { ...at3(c), vol: c.vol }),
    gate_open: () => { const s = play('gate_swing'); if (s) outside.push(s); },
    torch: c => { // 左右灯笼分开计时。两声都在这一帧排，不能让同名声音的最短间隔吞掉稍晚的左灯。
      const q = at3(c), vol = Math.SQRT1_2;
      play('lamp_on', { ...q, vol });
      play('lamp_on', { ...q, vol, x: -q.x, key: 'lamp_left', delay: .05 });
      loop('torch', true);
    },
    cat_step: () => play('cat_step', { vol: .7, rate: .72 }), moon_open: () => play('lattice_open'), hall_enter: () => { inHall(); play('hall_hum'); }, wind: c => { if (scene !== 'hall') loop('wind', true, c.vol); }, rest: () => { rest = true; }, mouse_peek: () => play('squeak', { vol: 1.4 }),
  };
  function intro(t, cues, cam) {
    if (!on()) return;
    if (cam) ear(cam); if (scene !== 'out' && scene !== 'hall' && ctx) { scene = 'out'; loop('room', false); loop('wind', true); space(.5); }
    if (t < introT) { said.clear(); rest = false; } restStep(); introT = t; // 从头再放一次
    for (const c of cues || []) { if (c.t > t || said.has(c)) continue; const late = t - c.t, wait = c.name === 'gate_open' ? 1.2 : .3; if (!CUE[c.name]) { said.add(c); warn('c:' + c.name, '不认识的开场提示', c.name); } else if (late > wait) { said.add(c); if (c.name === 'hall_enter') inHall(); else if (c.name === 'rest') rest = true; } else if (on() && buf.has('gate_swing.mp3')) { said.add(c); CUE[c.name](c); } } // 刚点下去那几十毫秒声音还没醒：等一下再放，不漏掉开门声
  }

  function stopSong(rewind, fade = 0) {
    if (!song) return;
    if (song.n) {
      song.offset = (song.offset + ctx.currentTime - song.start) % song.buffer.duration;
      song.n.stop(ctx.currentTime + fade); song.n = null;
    }
    if (rewind) song.offset = 0;
  }
  // music(url) 整局只用这首曲子，music(null) 撤掉配乐，music() 还原合成。
  // 解码完成只存到手里的这一首，等下一帧再开声。加载期间静音、切后台、换歌都不会补放。
  async function music(url, vol = .13) {
    tune = url ? { url, vol } : url;
    if (!ctx) return;
    quietNotes(.004); if (tune !== undefined) halt(false, .024);
    if (url && song?.url === url) { song.a.gain.setTargetAtTime(vol, ctx.currentTime, .06); return; }
    if (song) {
      song.a.gain.setTargetAtTime(0, ctx.currentTime, .004);
      stopSong(true, .024); song = null;
    }
    if (!url) return;
    const me = song = { url, a: ctx.createGain(), offset: 0 };
    me.a.gain.value = vol; me.a.connect(score);
    try {
      const b = await decode(await audioBytes(url));
      if (song === me) me.buffer = b;
    } catch (e) {
      if (song !== me) return;
      me.a.disconnect(); song = null; tune = undefined;
      warn('music:' + url, '配乐没加载到，改用合成', e.message);
    }
  }

  // 关声时连同预约的声音和残响一起清掉。恢复只开本帧的循环声，换局还要把曲子倒回头。
  function silence(restart) {
    if (!ctx) return;
    const t = ctx.currentTime;
    quietNotes(); stopSong(restart);
    halt(restart);
    for (const n of playing) n.stop();
    playing.clear(); voices = 0; outside = [];
    for (const map of [live, want, lastAt]) for (const k of Object.keys(map)) delete map[k];
    bed.gain.cancelScheduledValues(t); bed.gain.setValueAtTime(1, t);
    score.gain.cancelScheduledValues(t); score.gain.setValueAtTime(0, t);
    level = hush = shade = dip = 0; sceneBeat = ''; scene = '';
    reverb.disconnect(); send.disconnect(); reverb = null;
  }
  function gate() {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (muted || paused || hidden) {
      output.gain.cancelScheduledValues(t);
      output.gain.setValueAtTime(0, t);
      if (reverb) silence(false);
    } else if (!reverb) {
      openHall();
      // 切后台时音频时钟也停，恢复时等压缩器的预读队列清空。
      output.gain.setTargetAtTime(1, t + .008, .004);
    }
  }
  function mute(b = true) { muted = !!b; gate(); }
  function pause(b = true) { paused = !!b; gate(); }
  function reset(rewind = true) {
    game = null; movingCup = false; cheer = null; seenE = 0;
    if (reverb) {
      output.gain.cancelScheduledValues(ctx.currentTime);
      output.gain.setValueAtTime(0, ctx.currentTime);
      silence(rewind);
    } else { stopSong(true); if (rewind) kept = null; }
    gate();
  }
  return { unlock, preload, setListener, play, loop, event, contacts, frame, intro, music, mute, pause, reset, get voices() { return voices; }, get state() { return ctx ? ctx.state : 'none'; }, get missing() { return files().filter(f => !buf.has(f)); } };
}

const packs = {}; // 一包下一次就够；没下成，下回再试
function fromPack(base, f, k) { packs[k] ??= audioBytes(base + k + '.bin').then(b => { const n = new DataView(b).getUint32(0, true); return { b, o: 4 + n, idx: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) }; }).catch(e => { delete packs[k]; throw e; }); return packs[k].then(({ b, o, idx }) => { const e = idx[f]; if (!e) throw new Error('404 ' + f); return b.slice(o + e[0], o + e[0] + e[1]); }); }
