// 《满汉全席》第二版的声音：夜里又大又空的石头大厅，偷偷摸摸、好笑。用法：
//   const audio = createAudio();                        // 自己会听点击、按键来解锁（浏览器规定要用户动一下才能出声）；也可以手动 audio.unlock()
//   audio.preload();                                    // 加载页的时候先把文件下载、解码好，解锁以后马上有声；await 它可以等到全部备好
//   audio.frame(g, camera);                             // 游戏里每画一帧调一次：放新事件（g.events）、更新听的位置、红汤和蜡烛的远近、大厅底噪
//   audio.intro(t, intro.cues, camera);                 // 「推开大门」点下去：先 audio.unlock()，再从 t = 0 开始每帧调一次；开场完了直接调 frame，风声自己换成大厅
//   audio.event(name, vol, x, y, z);                    // 单独放一个事件（game.js 的 ev 吐出来的样子）；一个事件可能是几个声音叠起来，见 EVENTS
//   audio.play('ui_click'); audio.play('step_rice', { vol: .8, x, y, z });   // 单独放一个声音；给了位置就有远近和左右
//   audio.loop('boil', true, .7, [x, y, z]);            // 循环音，每帧重复调没关系，只会平滑改音量
//   audio.music(url, vol); audio.music(null);           // 配乐的口子：循环放，被猫看见时自己压低；null 是淡出
//   audio.mute(true);
import * as LY from './layout.js'; // 只读 POT（红汤在哪）、CANDLES（蜡烛在哪）

// n = 几个变化；db = 音量（文件已经统一过响度，这里只排大小）；ref = 多远以内不变小（1 单位 = 10 厘米）；det = 每次随机变调的幅度；seq = 按顺序播；flat = 不分远近左右
// wet = 送多少进大厅的回声（dB）；gap = 同一个声音隔多久才能再响（秒）；low = 声音太多的时候先不放它
export const SOUNDS = {
  // 老鼠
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
  // 输赢、界面、开场
  squash: { n: 3, db: 0, ref: 5, det: .04, wet: -16 }, fall: { n: 1, db: -2, ref: 6, det: 0, wet: -13, gap: .5 }, lose: { n: 1, db: -5, flat: true, det: 0, wet: -13, gap: 1 }, win: { n: 1, db: -2, flat: true, det: 0, wet: -13 },
  ribbon: { n: 1, db: 0, ref: 5, det: 0, wet: -15 }, peach_drop: { n: 1, db: 0, ref: 7, det: 0, wet: -13 }, peach_thud: { n: 1, db: 0, ref: 5, det: 0, wet: -13 }, ui_click: { n: 1, db: -6, flat: true, det: 0, wet: -30 },
  gate_open: { n: 1, db: 0, flat: true, det: 0, wet: -8 }, hall_hum: { n: 1, db: -4, flat: true, det: 0, wet: -9 }, torch_lit: { n: 3, db: -4, flat: true, det: .04, wet: -12 },
};
// 循环音：文件前后各多留 0.1 秒，真正循环的是 [0.1, 0.1 + sec]，这样 mp3 开头补的空白不会造成断口。on / off：淡入淡出几秒
export const LOOPS = {
  boil: { sec: 12, db: -8, on: .5, off: .5, ref: 1.6, wet: -18 }, snore: { sec: 9.2, db: -9, on: .25, off: .05, wet: -14 }, room: { sec: 20, db: -12, on: 1.5, off: .8 }, wind: { sec: 14, db: -9, on: .8, off: 1.2 },
  torch: { sec: 6, db: -10, on: .6, off: .8, wet: -16 }, candle: { sec: 9, db: -10, on: .3, off: .4, ref: .9, wet: -24 }, ball_roll: { sec: 4, db: 1, on: .12, off: .25, ref: 2.2, wet: -14 },
};
export const LOOP_PAD = .1;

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

// opt：tail 回声多长（秒，手机可以短一点）；ctx、rand、raw、log 是给检查脚本离线混音用的（02_素材/音效/混音检查.mjs）
export function createAudio(base = new URL('../assets/audio/', import.meta.url).href, opt = {}) {
  const rand = opt.rand || Math.random, off = !!opt.ctx, L = { pos: [0, 0, 0], dir: [0, 0, -1] }, pick = picker(rand), raw = new Map(), buf = new Map(), want = {}, live = {}, lastAt = {}, warned = new Set();
  let ctx = null, master = null, bed = null, send = null, hall = null, ready = null, muted = false, voices = 0, game = null, seenE = 0, scene = '', introT = -1, song = null, tune = null, outside = []; const said = new Set();
  const warn = (k, ...a) => { if (!warned.has(k)) { warned.add(k); console.warn('[audio]', ...a); } }, on = () => ctx && (off || ctx.state === 'running');
  const files = () => { const f = ['gate_open.mp3', ...Object.keys(LOOPS).map(k => k + '.mp3')]; for (const [k, s] of Object.entries(SOUNDS)) if (k !== 'gate_open') for (let i = 0; i < s.n; i++) f.push(fileOf(k, i, s.n)); return f; };
  // 解码用一个不出声的离线环境，所以用户点之前就能全部备好，点下去马上有声
  let dec = null; const decode = b => new Promise((ok, no) => { const c = ctx || (dec ??= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100)), p = c.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(no); });
  const load = f => { if (!raw.has(f)) raw.set(f, fromPack(base, f).then(decode).then(b => { buf.set(f, b); }).catch(e => { raw.delete(f); throw e; })); return raw.get(f); };
  // 回声的脉冲要算约 0.1 秒：加载时按两种常见的采样率先算好，点下去那一刻不用等
  const irs = {}, irOf = sr => irs[sr] ??= makeIR(sr, opt.tail || 2.4); const warm = () => [48000, 44100].forEach((sr, i) => setTimeout(() => irOf(sr), 60 + i * 120));
  const preload = () => (warm(), Promise.all(files().map(f => load(f).catch(() => { })))); // 没下到的，解锁时再试一次；全好了这个 Promise 才完

  function unlock() {
    if (ctx) { if (!off && ctx.state !== 'running' && !document.hidden) ctx.resume(); return ready; }
    const AC = opt.ctx ? null : window.AudioContext || window.webkitAudioContext; if (!AC && !opt.ctx) return Promise.resolve();
    ctx = opt.ctx || new AC({ latencyHint: 'interactive' }); if (!off && ctx.state !== 'running') ctx.resume();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1; bed = ctx.createGain(); bed.connect(master);
    // 大厅的回声
    send = ctx.createGain(); hall = ctx.createGain(); hall.gain.value = 1; { const c = ctx.createConvolver(), ir = irOf(ctx.sampleRate), b = ctx.createBuffer(2, ir[0].length, ctx.sampleRate); ir.forEach((x, i) => b.copyToChannel(x, i)); c.normalize = false; c.buffer = b; send.connect(c); c.connect(hall); hall.connect(master); }
    // 防爆音：很多声音叠在一起时压住。压缩器自带约 3.3 dB 的补偿，后面减掉
    if (opt.raw) master.connect(ctx.destination); else { const c = ctx.createDynamicsCompressor(), post = ctx.createGain(); c.threshold.value = -6; c.knee.value = 0; c.ratio.value = 12; c.attack.value = .002; c.release.value = .12; post.gain.value = lin(-1); master.connect(c); c.connect(post); post.connect(ctx.destination); }
    if (!off) document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
    ready = Promise.all(files().map(f => load(f).catch(e => console.warn('[audio] 没加载到', f, e.message)))).then(() => { for (const k of Object.keys(want)) apply(k); });
    if (tune) music(tune.url, tune.vol);
    return ready;
  }
  if (!off && typeof window !== 'undefined') for (const k of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(k, unlock, { capture: true, passive: true });

  function out(node, pan) { if (!ctx.createStereoPanner) return node; const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); return p; }
  function play(name, o = {}) {
    const s = SOUNDS[name]; if (!s) { warn(name, '没有这个声音', name); return; } if (!on() || muted) return;
    const t = ctx.currentTime, key = o.key || name; if (t - (lastAt[key] ?? -9) < (s.gap ?? .03) || voices >= (s.low ? 20 : 32)) return;
    const b = buf.get(fileOf(name, pick(name, s), s.n)); if (!b) return; const { gain, pan, d } = place(s, xyz(o), L), v = lin(s.db) * (o.vol ?? 1), g = v * gain, w = v * lin(s.wet ?? -16) * near(d, (s.ref || 5) * 3); if (g < .0008 && w < .0004) return; lastAt[key] = t;
    const n = ctx.createBufferSource(), a = ctx.createGain(), q = ctx.createGain(), t0 = t + (o.delay || 0), skip = o.skip || 0; n.buffer = b; n.playbackRate.value = (o.rate || 1) * (1 + (rand() * 2 - 1) * s.det);
    a.gain.value = g; q.gain.value = g > 1e-6 ? w / g : 0; n.connect(a); a.connect(q); q.connect(send); const p = out(a, pan); p.connect(master);
    if (opt.log) opt.log({ name, t: t0, g, w, d, vol: o.vol ?? 1 });
    voices++; n.onended = () => { voices--; a.disconnect(); q.disconnect(); if (p !== a) p.disconnect(); }; n.start(t0, skip);
    if (o.len) { a.gain.setValueAtTime(g, t0 + o.len - .07); a.gain.linearRampToValueAtTime(0, t0 + o.len); n.stop(t0 + o.len + .02); } // 只能先 start 再 stop
    return { a, n };
  }

  // 循环音：want 是想要的样子，live 是真的在响的
  function apply(name) {
    const s = LOOPS[name], w = want[name], b = buf.get(name + '.mp3'); if (!ctx || !b || !w) return; const t = ctx.currentTime, cur = live[name], { gain, pan, d } = place({ ref: s.ref || 5 }, w.pos, L), g = w.on ? lin(s.db) * w.vol * gain : 0;
    if (g > .0012) {
      if (cur) { cur.a.gain.setTargetAtTime(g, t, .08); if (cur.p.pan) cur.p.pan.setTargetAtTime(pan, t, .08); return; }
      const n = ctx.createBufferSource(), a = ctx.createGain(), q = ctx.createGain(); n.buffer = b; n.loop = true; n.loopStart = LOOP_PAD; n.loopEnd = LOOP_PAD + s.sec; a.gain.setValueAtTime(0, t); a.gain.setTargetAtTime(g, t, s.on / 3); q.gain.value = s.wet === undefined ? 0 : lin(s.wet);
      n.connect(a); a.connect(q); q.connect(send); const p = out(a, pan); p.connect(name === 'ball_roll' ? master : bed); n.start(t, LOOP_PAD); live[name] = { n, a, p, q };                          // 每次都从头开始：呼噜从吸气起
    } else if (cur) { delete live[name]; cur.a.gain.cancelScheduledValues(t); cur.a.gain.setTargetAtTime(0, t, s.off / 3); cur.n.stop(t + s.off * 2.5); cur.n.onended = () => { cur.a.disconnect(); cur.q.disconnect(); cur.p.disconnect(); }; }
  }
  function loop(name, yes = true, vol = 1, pos = null) {
    if (!LOOPS[name]) { warn(name, '没有这个循环音', name); return; } const p = xyz(pos), w = want[name];
    if (w && !p && !w.pos && w.on === !!yes && Math.abs(w.vol - vol) < .004) return; want[name] = { on: !!yes, vol, pos: p, till: null }; apply(name);
  }

  function duck({ to = .3, hold = .6, back = .8 }) { if (!on()) return; const g = bed.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, .025); g.setTargetAtTime(1, t + hold, back / 3); }
  function event(name, vol = 1, x, y, z) {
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

  function frame(g, cam) {
    ear(cam); inHall(); if (g !== game) { game = g; seenE = 0; } for (; seenE < g.events.length; seenE++) { const e = g.events[seenE]; if (e.t < g.t - .25) continue; /* 开场、切到后台时攒下的旧事件不补放 */ event(e.name, e.vol, e.x, e.y, e.z); }
    if (!ctx) return; for (const k of Object.keys(want)) if (want[k].till && ctx.currentTime > want[k].till) loop(k, false);
    const P = LY.POT, p = L.pos; if (P) { const dx = P.x - p[0], dz = P.z - p[2], d = Math.hypot(dx, dz) || 1, k = Math.max(0, d - P.R * .7) / d; loop('boil', d < 16, 1, [p[0] + dx * k, P.broth ?? 1, p[2] + dz * k]); } // 从锅里离你最近的那一片汤发出来
    let b = null, bd = 4.5; for (const c of LY.CANDLES || []) { const d = Math.hypot(c.x - p[0], (c.y || 0) + c.h - p[1], c.z - p[2]); if (d < bd) { bd = d; b = c; } } loop('candle', !!b, b ? (1 - bd / 4.5) ** .5 : 0, b && [b.x, (b.y || 0) + b.h, b.z]);
  }

  // 开场：cues 是 intro.js 给的 [{ t, name }]
  const CUE = {
    gate_open: () => { const s = play('gate_open'); if (s) outside.push(s); }, torch: () => { play('torch_lit', { vol: .8 }); loop('torch', true); }, cat_step: () => play('cat_step', { vol: .7, rate: .72 }), moon_open: () => play('gate_open', { vol: .4, rate: 1.4 }), hall_enter: () => { inHall(); play('hall_hum'); }, mouse_peek: () => play('squeak', { vol: 1.4 }),
  };
  function intro(t, cues, cam) {
    if (cam) ear(cam); if (scene !== 'out' && scene !== 'hall' && ctx) { scene = 'out'; loop('room', false); loop('wind', true); space(.5); }
    if (t < introT) said.clear(); introT = t; // 从头再放一次
    for (const c of cues || []) { if (c.t > t || said.has(c)) continue; const late = t - c.t, wait = c.name === 'gate_open' ? 1.2 : .3; if (!CUE[c.name]) { said.add(c); warn('c:' + c.name, '不认识的开场提示', c.name); } else if (late > wait) { said.add(c); if (c.name === 'hall_enter') inHall(); } else if (on() && buf.has('gate_open.mp3')) { said.add(c); CUE[c.name](); } } // 刚点下去那几十毫秒声音还没醒：等一下再放，不漏掉开门声
  }

  async function music(url, vol = .5) {
    tune = url ? { url, vol } : null; if (!ctx) return; const t = ctx.currentTime;
    if (song && (!url || song.url !== url)) { const o = song; song = null; o.a.gain.cancelScheduledValues(t); o.a.gain.setTargetAtTime(0, t, .4); if (o.n) o.n.stop(t + 2); } if (!url) return; if (song) { song.a.gain.setTargetAtTime(vol, t, .3); return; }
    const me = song = { url, a: ctx.createGain(), n: null }; me.a.gain.value = 0; me.a.connect(bed);
    try { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); const b = await decode(await r.arrayBuffer()); if (song !== me) return; const n = me.n = ctx.createBufferSource(); n.buffer = b; n.loop = true; n.connect(me.a); n.start(); me.a.gain.setTargetAtTime(vol, ctx.currentTime, .5); } catch (e) { if (song === me) song = null; console.warn('[audio] 配乐没加载到', e.message); }
  }
  function mute(b = true) { muted = !!b; if (ctx) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .03); }
  return { unlock, preload, setListener, play, loop, event, frame, intro, music, mute, get voices() { return voices; }, get state() { return ctx ? ctx.state : 'none'; }, get missing() { return files().filter(f => !buf.has(f)); } };
}

let packP = null; // 所有声音在一个文件里，下一次就够
function fromPack(base, f) { packP ??= fetch(base + 'pack.bin').then(r => { if (!r.ok) throw new Error(r.status + ' pack.bin'); return r.arrayBuffer(); }).then(b => { const n = new DataView(b).getUint32(0, true); return { b, o: 4 + n, idx: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) }; }).catch(e => { packP = null; throw e; }); return packP.then(({ b, o, idx }) => { const e = idx[f]; if (!e) throw new Error('404 ' + f); return b.slice(o + e[0], o + e[0] + e[1]); }); }
