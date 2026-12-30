// 界面：加载、跳过开场、开始页、操作提示、段落名、声音条、输、赢、暂停。样式在 ui.css。
// makeUI(root) → { load(p), gate(cb, { returning }), title(on), skip(on), playReady(), cinematic(on), hint(kind), section(i), feast(g, mask, dt), lives(n), noise(v, ringing), alert(level, side, state, cause, screenSide, sniffing), keepsake(data), fail(kind, n, best, left, side), over(data), tip(o), win(data), pause(on), set({muted, tier}), on(event, fn) }
// alert：level 从 0 到 1，依次闭眼、睁眼、变黄、发抖。screenSide 是猫在画面哪侧（左 -1，右 1）。画外时 side 也非零，黄光更亮。sniffing：近处闻到你、正转过来看。
// gate(cb, {returning})：首玩点任意处，回访可直接开始或重看开场。会自己收掉加载页。cb 就在那一下点击里马上调，所以里面可以直接开声音；字自己淡掉。gate(null) 收掉，不调 cb。Esc、Tab、F1–F12、Ctrl/Cmd 这些键不算（Esc 开不了声音）
// lives(n)：左上角三个小老鼠头还剩几个；少一个就碎一个
// fail(kind, n, best, left, side)：红印只说发生了什么，不说原因。left 大于 0：底下再写还剩几条命，最后一条变红；0 是三条都用完了，只有红印。n 不显示
// over({ zh, en, best })：三条命用完的牌子：一条小提示、最远到哪、「再来一次」「留图」。停着等人，over(null) 收
// tip({ k, by, ok, seen, here, x, y, turn })：教人玩的一句话，跟着世界里的那个地方走。x、y 是像素；turn：箭头转多少度（在画面外面时指过去），null 不要箭头。可以每帧调；tip(null) 收
// keepsake({capture, tier, win, kind, n, time, left, x, z, sec, cat})：留图键。只在点击时取一张；传 null 隐藏。
// 事件：start resume restart mute quality skip again sharing pause；另外每点一下按钮都会发一次 ui_click（给声音用）
import { makeFeast } from './feast_ui.js';
import { makeAlbum } from './share.js';
import { SECTIONS } from './layout.js';
const HEAD = '<svg viewBox="0 0 32 32"><circle cx="8.6" cy="9.6" r="6" fill="#d9c3a2" stroke="#2a1712" stroke-width="1.5"/><circle cx="23.4" cy="9.6" r="6" fill="#d9c3a2" stroke="#2a1712" stroke-width="1.5"/><circle cx="8.6" cy="9.9" r="3.3" fill="#e98f7e"/><circle cx="23.4" cy="9.9" r="3.3" fill="#e98f7e"/><path d="M16 8.4c6.4 0 9.8 4.4 9.8 9.4 0 5.3-4.4 9.6-9.8 10.4-5.4-.8-9.8-5.1-9.8-10.4 0-5 3.4-9.4 9.8-9.4Z" fill="#fbf1dc" stroke="#2a1712" stroke-width="1.5"/><circle cx="12.1" cy="17.4" r="1.9" fill="#2a1712"/><circle cx="19.9" cy="17.4" r="1.9" fill="#2a1712"/><circle cx="12.7" cy="16.7" r=".6" fill="#fff"/><circle cx="20.5" cy="16.7" r=".6" fill="#fff"/><ellipse cx="16" cy="23.3" rx="1.9" ry="1.4" fill="#c42a1e"/></svg>';
const css = globalThis.feastLoad?.css || new URL('./ui.css', import.meta.url).href;
const NUM = ['一', '二', '三', '四', '五'], SEC = SECTIONS.map(s => [s.zh, s.en]);
const FAIL = { swatted: ['被拍到了', 'Swatted'], cat: ['被发现了', 'Spotted'], trap: ['夹住了', 'Snapped'], basket: ['扣住了', 'Steamed'], soup: ['煮熟了', 'Boiled'], ball: ['粘上了', 'Rolled over'], fall: ['掉下去了', 'Overboard'] };
// 教人玩的话。hide 按挡着的是什么说
const TIP = { hide: ['躲到这后面', 'Hide back here'], bowl: ['躲到碗后面', 'Hide behind the bowl'], wood: ['躲到蒸笼后面', 'Hide behind the steamer'], food: ['躲到菜后面', 'Hide behind the food'], stay: ['就躲在这儿，别动', 'Stay right here'], seen: ['被光照到了', 'It sees you'], away: ['离猫远一点', 'Get away from the cat'], low: ['按住 C 躲', 'Hold C to hide'], ok: ['躲好了', 'Hidden'], cup: ['前面没处躲，顶上茶杯', 'Wear the cup for cover'], freeze: ['上盘后松手，搭一程', 'On the tray, let go and ride'], pull: ['趁现在，去扯布', 'Now, pull the cloth'] }, BY = { 1: 'bowl', 3: 'wood', 4: 'food' };
const kb = (k, zh, en) => `<span>${k.split('+').map(q => `<kbd>${q}</kbd>`).join('')}${zh} <i class="en">${en}</i></span>`, tc = (c, k, zh, en) => `<span><i class="tch ${c}">${k}</i>${zh} <i class="en">${en}</i></span>`;
const HINT = {
  move: [kb('W+A+S+D', '走', 'Move') + kb('Shift', '跑', 'Run') + kb('空格', '跳', 'Jump') + kb('C', '躲', 'Hide') + kb('E', '拿', 'Grab'),
    tc('st', '', '轻推走，推到底跑', 'Move / Run')],
  steal: [kb('E', '偷走', 'Steal'), tc('tap', '', '偷走', 'Steal')],
  throw: [kb('E', '扔出去', 'Throw'), tc('tap', '', '扔出去', 'Throw')],
  bank: [kb('E', '放进去', 'Drop'), tc('tap', '', '放进去', 'Drop')],
  duck: [kb('C', '按住躲', 'Hold to hide'), tc('zi', '躲', '按住', 'Hold to hide')],
  cup: [kb('E', '顶上茶杯', 'Wear the cup'), tc('zi', '顶', '顶上茶杯', 'Wear the cup')],
  ribbon: [kb('E', '扯布', 'Pull the cloth'), tc('zi', '扯', '扯布', 'Pull the cloth')],
  hide: ['<span>躲到碗后面，猫就看不见 <i class="en">Hide behind the bowls</i></span>', 0]
};
const time = s => { const t = Math.round(s * 10); return t < 600 ? (t / 10).toFixed(1) : `${Math.floor(t / 600)}:${((t % 600) / 10).toFixed(1).padStart(4, '0')}`; };

export function makeUI(root) {
  if (!document.querySelector(`link[href="${css}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = css; document.head.append(l); }
  const el = document.createElement('div'), on = {}, touch = matchMedia('(pointer: coarse)').matches; el.id = 'fui'; if (touch) el.className = 'touch'; el.style.visibility = 'hidden'; el.lang = 'zh';
  const mealIcon = `<svg class="eating" aria-hidden="true" viewBox="0 0 48 48" stroke-linecap="round" stroke-linejoin="round">
    <path fill="currentColor" stroke="#ffdc86" stroke-width="2" d="M6 20 5 4 17 11Q24 9 31 11L43 4 42 20Q48 38 24 38T6 20Z"/>
    <path fill="#f69781" d="M9 10 15 14 10 17M39 10 33 14 38 17"/>
    <path fill="#ffe8c6" d="M24 24C4 17 10 36 24 34 38 36 44 17 24 24"/>
    <path stroke="#fff0b4" stroke-width="2" d="M2 26 12 27M36 27 46 26"/>
    <g fill="#ffdc87" class="watch"><circle cx="15" cy="21" r="4"/><circle cx="33" cy="21" r="4"/><path stroke="#341b17" stroke-width="3" d="M16 21v2M32 21v2"/></g>
    <path class="yum" d="M11 21q4-6 8 0m10 0q4-6 8 0" fill="none" stroke="#ffdc87" stroke-width="2.5"/>
    <path fill="#612421" d="M20 24h8l-4 4zM18 30q6 8 12 0"/>
    <path class="lick" fill="#ff807d" d="M23 31C34 12 39 24 26 32Z"/>
    <g class="bun"><path d="M13 40Q13 35 19 33L24 30 29 33Q35 35 35 40 24 48 13 40Z" fill="#fff1cf" stroke="#9f5328" stroke-width="1.6"/><path d="M19 38 24 31 29 38" fill="none" stroke="#d59a53" stroke-width="2"/></g>
  </svg>`;
  el.innerHTML = `
<div class="scr play"><div class="edge l">${mealIcon}</div><div class="edge r">${mealIcon}</div><div class="sec"><b></b><span></span><i class="en"></i></div><div class="lives" role="img" aria-label="还有 3 条命 3 lives left">${[0, 1, 2].map(() => `<i>${HEAD}<u class="a">${HEAD}</u><u class="b">${HEAD}</u></i>`).join('')}</div><div class="big"><div><b></b><i class="en"></i></div></div>
 <div class="noise" role="img" aria-label="响声 Noise"><svg viewBox="0 0 32 32"><g class="ear"><path class="hd" d="M6 27 9 6.5 16 13.5 23 6.5 26 27Z" fill="#fbf1dc" stroke="#2a1712" stroke-width="1.6" stroke-linejoin="round"/><path d="M10.6 11.4 11 17 14.4 14.8ZM21.4 11.4 21 17 17.6 14.8Z" fill="#c42a1e"/><path class="sh" d="M10 21.2q2 1.7 4 0M18 21.2q2 1.7 4 0" fill="none" stroke="#2a1712" stroke-width="1.8" stroke-linecap="round"/><g class="op"><ellipse cx="12" cy="20.8" rx="3" ry="3.1" fill="#ffc62e" stroke="#2a1712" stroke-width="1.2"/><ellipse cx="20" cy="20.8" rx="3" ry="3.1" fill="#ffc62e" stroke="#2a1712" stroke-width="1.2"/><ellipse cx="12" cy="20.8" rx=".95" ry="2.3" fill="#2a1712"/><ellipse cx="20" cy="20.8" rx=".95" ry="2.3" fill="#2a1712"/></g></g></svg><div class="bar">${[34, 46, 58, 72, 86, 100].map((h, i) => `<i class="${i > 3 ? 'h' : i > 1 ? 'm' : ''}" style="height:${h}%"></i>`).join('')}</div></div>
 <div class="tip" role="status"><div class="t"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.8 9.6 18.4 20 6.6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" pathLength="1"/></svg><b></b><i class="en"></i></div><i class="ar"></i></div>
 <div class="top-actions"><button class="pbtn" data-e="pause" aria-label="暂停 Pause"><i></i></button></div>
 <div class="hint"></div><div class="fail" role="status"><div class="stamp"><b></b><i class="en"></i></div><div class="left"></div></div></div>
<div class="scr fin"><div class="card"><div class="face" aria-hidden="true">${HEAD}</div><div class="cap">小提示 <i class="en">Tip</i></div><p role="status"><b></b><i class="en"></i></p>
 <div class="road"><span></span><div class="ln"><i></i><svg viewBox="0 0 40 40"><path d="M20 11C13 5 5 11 6 20c1 8 9 13 14 14 5-1 13-6 14-14 1-9-7-15-14-9Z" fill="#ff9d86"/><path d="M20 11c1-6 7-8 12-7-1 5-6 8-12 7Z" fill="#8fc98a"/></svg></div></div>
 <div class="col"><button class="btn" data-e="again">再来一次 <i class="en">Again</i></button><button class="btn alt" data-e="share" hidden>留图 <i class="en">Keep photo</i></button></div></div></div>
<div class="scr title"><div class="box"><div class="name"><div class="zh"><span>满</span><span>汉</span><span>全</span><span>席</span></div><div class="seal" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M20 11C13 5 5 11 6 20c1 8 9 13 14 14 5-1 13-6 14-14 1-9-7-15-14-9Z" fill="#ffeccb"/><path d="M20 11c-2 7-1 14 2 20" fill="none" stroke="#b3221a" stroke-width="1.8" stroke-linecap="round"/><path d="M20 11c1-6 7-8 12-7-1 5-6 8-12 7Z" fill="#ffeccb"/></svg></div></div><div class="sub en">The Feast</div><button class="btn" data-e="start">开始游戏 <i class="en">Start</i></button><div class="rec"></div><div class="turn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9.5" width="18" height="10.5" rx="2"/><path d="M8 5.5h7.5a3 3 0 0 1 3 1.2M18.8 3.6l-.2 3.2-3.1-.6"/></svg>横过来玩更好 <i class="en">Better sideways</i></div></div></div>
<div class="scr win"><div class="card"><div class="got"><h2>偷到了！</h2><div class="s en">Got the peach</div></div><div class="time"></div><dl><div><dt>得分 <i class="en">Score</i></dt><dd class="score"></dd></div><div><dt>尝试 <i class="en">Try</i></dt><dd class="n"></dd></div><div><dt>最快 <i class="en">Best</i></dt><dd class="b"></dd></div></dl><div class="col"><button class="btn" data-e="again">再来一次 <i class="en">Again</i></button><button class="btn alt sm" data-e="share">留图 <i class="en">Keep photo</i></button></div></div></div>
<div class="scr veil pause"><div class="card"><h2>歇一下 <i class="en">Paused</i></h2><div class="col"><button class="btn" data-e="resume">继续 <i class="en">Resume</i></button><button class="btn alt" data-e="restart">重来 <i class="en">Restart</i></button></div><button class="btn sm alt previous" data-e="share" hidden>上局留图 <i class="en">Last photo</i></button><div class="set"><button data-e="mute">声音 Sound<b class="mu"></b></button><button data-e="quality">画质 Quality<b class="ql"></b></button></div><div class="quality-note">画质下次打开生效 <i class="en">Quality changes on next load</i></div></div></div>
<div class="scr gate">
 <button class="btn" data-choice="open">推开大门 <i class="en">Open the gate</i></button>
 <button class="btn" data-choice="direct">直接开始 <i class="en">Play now</i></button>
 <button class="btn alt" data-choice="replay">重看开场 <i class="en">Watch intro</i></button>
</div>
<button class="skip" data-e="skip">${touch ? '轻触跳过 <i class="en">Tap to skip</i>' : '按任意键跳过 <i class="en">Press any key to skip</i>'}</button>
<div class="scr load on"><div class="w">上菜中<i class="en">Serving…</i></div><div class="stick"><i class="bg"></i><i class="fg"></i></div></div>`;
  root.append(el); const $ = s => el.querySelector(s), tog = (s, v) => $(s).classList.toggle('on', !!v), emit = (e, v) => (on[e] || []).forEach(f => f(v)), show = () => { el.style.visibility = ''; }, link = document.querySelector(`link[href="${css}"]`); if (link.sheet) show(); else { link.addEventListener('load', show, { once: true }); setTimeout(show, 1500); }
  const st = { muted: false, tier: null, best: 0, fast: 0, last: null, sec: -1, n: -1 }; try { st.muted = JSON.parse(localStorage.getItem('feast.muted') ?? 'false'); st.fast = +localStorage.getItem('feast.fast') || 0; st.tier = JSON.parse(localStorage.getItem('feast.tier') ?? 'null'); st.best = +localStorage.getItem('feast.best') || 0; } catch { }
  const keep = (k, v) => { try { localStorage.setItem('feast.' + k, JSON.stringify(v)); } catch { } };
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let noShake;
  try { noShake=JSON.parse(localStorage.getItem('feast.noShake')); } catch {}
  const shakeButton=document.createElement('button');
  shakeButton.innerHTML='晃动 Shake<b></b>';
  $('.pause .set').append(shakeButton);
  const updateShake=()=>{
    const off=noShake ?? reduced.matches;
    shakeButton.lastChild.textContent=off?'关 Off':'开 On';
    shakeButton.setAttribute('aria-pressed',String(!off));
  };
  shakeButton.onclick=()=>{noShake=!(noShake ?? reduced.matches); keep('noShake',noShake);updateShake();};
  reduced.addEventListener('change',updateShake);
  updateShake();
  // 本局降档只改实际画质。菜单一直显示下次打开时的选择。
  let nextTier = st.tier;
  const selected = () => nextTier || st.tier || window.S?.tierNow || (touch ? 'low' : 'high');
  const sets = () => {
    $('.mu').textContent = st.muted ? '关 Off' : '开 On';
    $('.ql').textContent = selected() === 'low' ? '流畅 Low' : '精细 High';
  };
  sets();
  const album = makeAlbum(el, emit);
  const shot = b => {
    // 较旧的主程序只有成绩，不提供画面。
    // 牌子上看完图，焦点落在「再来一次」：接着按空格、回车就是重开。
    if (st.photo) album(st.photo, b.closest('.fin') ? $('.fin .btn') : b);
    else if (st.last) album({ ...st.last, kind: 'win', win: true, left: st.lives }, b);
  };
  el.addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (!b) return; const k = b.dataset.e; emit('ui_click'); if (k === 'mute') { st.muted = !st.muted; keep('muted', st.muted); sets(); emit('mute', st.muted); } else if (k === 'quality') { nextTier = selected() === 'low' ? 'high' : 'low'; sets(); emit('quality', nextTier); } else if (k === 'share') { shot(b); } else if (k === 'pause') { if (on.pause) emit('pause'); else dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })); } else emit(k); b.blur(); });
  // 开头那条「走、跑、跳、拿」：老鼠动起来 4 秒后淡掉，一直站着最多留 10 秒；暂停、切走时不算时间。main.js 每一格叫的 hint('') 收不掉它，要换成别的提示就马上让开
  let first = 0; const firstOff = () => { clearInterval(first); first = 0; }, firstOn = () => { firstOff(); let all = 0, go = 0, l = performance.now(); first = setInterval(() => { const n = performance.now(), d = Math.min(.5, (n - l) / 1000); l = n; if (document.hidden || el.classList.contains('halt')) return; all += d; if (go || (window.S?.g?.m?.speed || 0) > .4) go += d; if (all >= 10 || go >= 4) { firstOff(); tog('.hint', false); } }, 100); };
  let shut = null, ready = false;
  addEventListener('resize', () => { st.tw = 0; });
  const lift = () => {
    $('.win.prime')?.remove();
    $('.load').style.setProperty('--p', '1'); tog('.load', false);
  };
  const cut = () => { if (el.dataset.film) api.skip(false); else if ($('.load').classList.contains('on')) lift(); };
  document.addEventListener('feast:intro', e => {
    if (e.detail === 'go' && !shut && !st.seen && !st.direct) api.skip(true, true); else if (e.detail === 'late' && el.dataset.film) tog('.skip', true); // 头一秒半老鼠从右下角跑过去，按钮晚一点再出来；按键跳过一直管用
    else if (e.detail === 'prep' && ready && !st.seen) { tog('.load', true); }
  });
  const pad = s => touch ? s.replace(/按住 C ?躲?/, '按住「躲」').replace('Hold C to hide', 'Hold Hide').replace('Hold C', 'Hold Hide') : s;
  const feast = makeFeast(el, keep, k => {
    if (k) $('.big').classList.remove('go');
    api.tip(null);
    api.hint(k, true);
  });
  // 趁首屏还盖着大厅，让浏览器先画过金星、深浅菜碟和印章。
  // 首次合成这些图层，部分显卡会在弹牌时顿几百毫秒。
  if (document.querySelector('#opening:not(.out):not([hidden])')) {
    const sample = $('.win').cloneNode(true);
    sample.inert = true;
    sample.classList.add('prime');
    sample.querySelector('.time').textContent = '1:31.2';
    sample.querySelectorAll('.stars svg').forEach((s, i) => s.classList.toggle('lit', i < 2));
    sample.querySelectorAll('.dishes button').forEach((b, i) => {
      b.disabled = i % 3 === 0;
      b.classList.toggle('gold', i % 3 === 1);
    });
    el.append(sample);
  }
  const api = {
    feast: feast.step,
    load(p) {
      if (st.seen) return;
      $('.load').style.setProperty('--p', Math.min(1, Math.max(0, p)).toFixed(3));
      if (p < 1) { tog('.load', true); }
      else { ready = true; lift(); }
    },
    serving(p) {
      const panel = $('.load');
      panel.classList.toggle('at-gate', p < 1);
      panel.style.setProperty('--p', p.toFixed(3));
      tog('.load', p < 1);
    },
    gate(cb, { returning = false } = {}) {
      shut?.(); if (!cb) return;
      lift(); for (const s of ['.title', '.play', '.skip']) tog(s, false);
      el.dataset.film = '1'; $('.gate').classList.toggle('returning', returning); tog('.gate', true);
      const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
      const go = choice => {
        if (!shut) return;
        shut(); st.direct = returning && choice !== 'replay';
        cb(st.direct ? 'direct' : 'replay'); emit('ui_click');
      };
      const click = e => {
        if (!e.target.closest('.gate')) return;
        eat(e); const b = e.target.closest('[data-choice]');
        if (b || !returning) go(b?.dataset.choice);
      };
      // 推门键按住时，挡住同键的重复事件，直到松键或切出页面。
      const key = e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(Escape|Tab|Shift|Control|Alt|Meta|CapsLock|F\d+)$/.test(e.key)) return;
        eat(e);
        const held = x => { if (x.code === e.code && x.repeat) eat(x); };
        const up = x => {
          if (x.type !== 'blur' && x.code !== e.code) return;
          removeEventListener('keydown', held, true); removeEventListener('keyup', up, true); removeEventListener('blur', up);
        };
        addEventListener('keydown', held, true); addEventListener('keyup', up, true); addEventListener('blur', up);
        go(document.activeElement?.dataset.choice);
      };
      shut = () => { shut = null; tog('.gate', false); el.removeEventListener('click', click, true); removeEventListener('keydown', key, true); };
      el.addEventListener('click', click, true); addEventListener('keydown', key, true);
    },
    title(v) {
      if (v) {
        st.seen = true; cut();
        $('.rec').innerHTML = st.best > 0 && st.best < 100 ? `最远 <i class="en">Farthest</i> ${st.best}%` : st.fast ? `最快 <i class="en">Best</i> ${time(st.fast)}${Math.round(st.fast * 10) < 600 ? ' 秒' : ''}` : '';
      }
      tog('.title', v); tog('.play', !v && !el.dataset.film && st.seen);
    },
    skip(v, wait) { // wait：先不亮按钮，等开场说 late
      lift(); tog('.skip', v && !wait); el.dataset.film = v ? '1' : '';
      tog('.play', !v && st.seen && !$('.title').classList.contains('on'));
    },
    playReady() {
      shut?.(); st.seen = true; api.skip(false); tog('.title', false); tog('.play', true);
    },
    cinematic(v) {
      if (v) { api.tip(null); api.hint('', true); $('.big').classList.remove('go'); }
      el.classList.toggle('cinematic', !!v);
    },
    hint(k, force = false) {
      if (feast.active && k !== feast.active) return;
      if (!k && first && !force) return;
      if (k && (st.tip && (touch || st.tip !== 'pull') || el.classList.contains('lost') || el.classList.contains('cinematic'))) return;
      if (k === st.hk && k !== 'move' && !first) return;
      if (k === 'move') { if (!st.seen && !shut) api.playReady(); firstOn(); }
      else firstOff();
      st.hk = k;
      $('.hint').classList.toggle('snack', !!feast.active);
      const h = HINT[k];
      if (h) { cut(); $('.hint').innerHTML = (touch && h[1]) || h[0]; }
      tog('.hint', !!h);
    },
    section(i) { if (i < 0 || i > 4) return; cut(); const [z, e] = SEC[i]; $('.sec b').textContent = NUM[i]; $('.sec span').textContent = z; $('.sec .en').textContent = e; tog('.sec', true); if (i !== st.sec) { const b = $('.big'); b.querySelector('b').textContent = z; b.querySelector('.en').textContent = e; b.classList.remove('go'); if (i > 0 || st.sec < 0) { void b.offsetWidth; b.classList.add('go'); } st.sec = i; } },
    keepsake(data) {
      st.photo = data;
      for (const b of el.querySelectorAll('[data-e="share"]')) b.hidden = !data;
    },
    noise(v, ringing = v > .12) {
      // 还在攒脚步声时，只有一个空格。真的响了才跳成实格，轻响至少亮两格。
      const n = ringing ? Math.max(2, Math.min(6, 1 + Math.ceil(v * 5))) : v > 0 ? 1 : 0;
      if (n === st.n) return;
      st.n = n;
      const panel = $('.noise');
      panel.classList.toggle('soon', n === 1);
      panel.classList.toggle('hot', n > 1);
      panel.setAttribute('aria-label', n > 1 ? '响了 Noise' : n ? '快出声了 Getting loud' : '安静 Quiet');
      [...$('.bar').children].forEach((c, i) => c.classList.toggle('on', i < n && n > 1));
      $('.ear').style.transform = n > 4 ? 'rotate(-9deg) scale(1.16)' : n > 1 ? 'rotate(5deg) scale(1.06)' : '';
    },
    alert(v, side = 0, state, cause, screenSide, sniffing = false, meal = 0) {
      const a = Math.round(Math.max(0, Math.min(1, v || 0)) * 20) / 20;
      const s = a > 0 ? Math.sign(side || screenSide || 0) : 0;
      if (meal !== st.meal) {
        st.meal = meal;
        for (const [selector, icon] of [['.edge.l',meal & 15], ['.edge.r',meal >> 4]]) {
          const edge = $(selector);
          edge.dataset.meal = icon & 7;
          edge.classList.toggle('black', !!(icon & 8));
        }
      }
      if (a === st.al && s === st.sd && state === st.state && cause === st.cause && side === st.out && sniffing === st.nose) return;
      st.al = a; st.sd = s; st.state = state; st.cause = cause; st.out = side; st.nose = sniffing;
      const n = $('.noise');
      n.style.setProperty('--o', Math.min(1, a / .3).toFixed(2));
      n.classList.toggle('see', a > 0);
      st.yel = a >= (st.yel ? .42 : .5);
      el.classList.toggle('yel', st.yel);
      const action = !a ? '' : a === 1 ? '瞄 Aim' : sniffing ? '闻 Sniff' : a >= .5 ? '盯 Seen' : state !== 'stop' ? '看 Scan'
        : cause === 'nose' || cause === 'camp' ? '闻 Sniff' : cause === 'patrol' || cause === 'bare' ? '看 Scan' : '听 Listen';
      if (st.cue !== action) {
        st.cue = action;
        $('.bar').dataset.cue = action;
      }
      if (st.edge !== s) {
        st.edge = s;
        $('.edge.l').classList.toggle('warn', s < 0);
        $('.edge.r').classList.toggle('warn', s > 0);
      }
      const light = ((side ? .48 : .16) + .52 * a).toFixed(2);
      $('.edge.l').style.setProperty('--e', s < 0 ? light : 0);
      $('.edge.r').style.setProperty('--e', s > 0 ? light : 0);
    },
    tip(o) {
      const T = $('.tip');
      if (!o || feast.active || el.classList.contains('lost') || el.classList.contains('cinematic')) {
        if (st.tip) { st.tip = ''; T.classList.remove('on'); }
        return;
      }
      if (first || st.hk && (touch || o.k !== 'pull')) api.hint('', true); // 「趁现在」和底下的「E 扯布」一起亮；手机上按钮自己写着「扯」，只留这一句
      const key = o.ok ? 'ok' : o.seen ? 'seen' : o.k === 'hide' ? o.here ? 'stay' : BY[o.by] || 'hide' : o.k;
      const fresh = key !== st.tip || !st.tw;
      if (fresh) {
        st.side = -1; $('.big').classList.remove('go');
        const [z, e] = TIP[key] || TIP.hide;
        $('.tip b').textContent = pad(z); $('.tip .en').textContent = pad(e);
        T.classList.toggle('red', key === 'seen' || key === 'away'); T.classList.toggle('ok', key === 'ok');
        st.tip = key; T.classList.add('on');
        st.tw = T.offsetWidth / 2 + 8; st.th = T.offsetHeight;
        st.W = el.clientWidth; st.H = el.clientHeight;
        const box = el.getBoundingClientRect();
        // 只在换提示、转屏时读取布局。
        st.blocks = [...root.querySelectorAll('#tch.on b, #tch.on .j, .top-actions, .lives, .tally, .noise, .sec')].map(b => {
          const r = b.getBoundingClientRect();
          return [r.left - box.left, r.right - box.left, r.top - box.top, r.bottom - box.top];
        });
      }
      const { tw, th, W, H } = st, clamp = (v, a, b) => Math.max(a, Math.min(v, b));
      const anchor = o.x ?? W / 2, x = clamp(anchor, tw, W - tw), y = o.y ?? H * .3;
      // 跟着物体走，碰到老鼠就从头顶、脚底或左右就近避开，不滑过脸。
      const candidates = (X, side) => {
        let top = th + 6, bottom = H * .97;
        for (const [l, r, t, b] of st.blocks) if (X + tw > l && X - tw < r) {
          if (t < H * .35) top = Math.max(top, b + 6 + th);
          else bottom = Math.min(bottom, t - 6);
        }
        const Y = clamp(y, top, bottom);
        const score = (Y, k) => ({ X, Y, k, d: Math.abs(Y - y) + 1.2 * Math.abs(X - x) - (st.side === k ? H * .08 : 0) });
        const m = o.m;
        if (!m || X + tw <= m[0] || X - tw >= m[1] || Y <= m[2] - 7 || Y - th >= m[3] + 7) return score(Y, side);
        const up = m[2] - 7, down = m[3] + 7 + th;
        return down <= bottom && (up < top || score(down, 3).d < score(up, 2).d) ? score(down, 3) : score(up, 2);
      };
      let best = candidates(x, -1);
      if (o.m && best.k >= 2) {
        for (const [X, side] of [[o.m[0] - tw, 0], [o.m[1] + tw, 1]]) {
          if (X < tw || X > W - tw) continue;
          const c = candidates(X, side);
          if (c.d < best.d || best.Y < th) best = c;
        }
      }
      st.side = best.k;
      T.style.transform = `translate(${best.X.toFixed(1)}px,${best.Y.toFixed(1)}px) translate(-50%,-100%)`;
      const a = $('.tip .ar');
      a.style.opacity = o.turn == null || key === 'ok' ? 0 : 1;
      a.style.left = clamp(anchor - best.X, -tw + 24, tw - 24).toFixed(1) + 'px';
      a.style.rotate = (o.turn || 0).toFixed(0) + 'deg';
    },
    lives(n) { const L = $('.lives'); if (n === st.lives) return; const less = n < st.lives; st.lives = n; [...L.children].forEach((e, i) => { const off = i >= n; if (off && !e.classList.contains('off')) { e.classList.add('off'); if (less) { e.classList.remove('brk'); void e.offsetWidth; e.classList.add('brk'); } } else if (!off) e.classList.remove('off', 'brk'); }); L.classList.toggle('one', n === 1); L.setAttribute('aria-label', `还有 ${n} 条命 ${n} ${n === 1 ? 'life' : 'lives'} left`); if (less) { L.classList.remove('hit'); void L.offsetWidth; L.classList.add('hit'); } },
    fail(k, n, best, left = 0, side) {
      const F = $('.fail'); F.classList.remove('on');
      if (k === 'swatted' && side) F.dataset.side = side;
      else delete F.dataset.side;
      if (!k) { el.classList.remove('lost'); return; }
      api.tip(null); api.hint('', true); api.alert(0); $('.big').classList.remove('go');
      el.classList.add('lost'); F.classList.toggle('soft', left > 0); F.classList.toggle('one', left === 1);
      if (best > st.best) st.best = best;
      const [z, e] = FAIL[k] || ['失手了', 'Caught']; $('.stamp b').textContent = z; $('.stamp .en').textContent = e;
      $('.left').innerHTML = left > 0 ? `还有 <em>${left}</em> 条命 <i class="en">${left} ${left === 1 ? 'life' : 'lives'} left</i>` : '';
      void F.offsetWidth; F.classList.add('on');
    },
    over(d) {
      tog('.fin', !!d); el.classList.toggle('ended', !!d);
      if (!d) return;
      feast.result(false);
      const far = Math.max(0, Math.min(100, Math.round(d.best)));
      // 逗号两边各是一截，窄屏上只在逗号那里换行
      $('.fin b').innerHTML = d.zh.split('，').map(x => `<span>${x}</span>`).join('<i>，</i>'); $('.fin p .en').textContent = d.en;
      $('.road span').innerHTML = `最远 <em>${far}%</em> <i class="en">Farthest</i>`; $('.road .ln i').style.width = far + '%';
    },
    win(d) { api.cinematic(!!d); tog('.win', !!d); tog('.play', !d && !$('.title').classList.contains('on')); if (!d) return; feast.result(true,d.menu); st.last = d; if (d.home) { $('.win .got h2').textContent='到家了！'; $('.win .got .s').textContent='Safe at last'; } if (!d.home && (!st.fast || d.time < st.fast)) { st.fast = d.time; keep('fast', d.time); } $('.win .time').innerHTML = Math.round(d.time * 10) < 600 ? `${time(d.time)}<small>秒 sec</small>` : time(d.time); $('.win .n').textContent = d.n; $('.win .b').textContent = time(st.fast); },
    pause(v) { sets(); el.classList.toggle('halt', !!v); tog('.pause', v); if (v) $('.big').classList.remove('go'); if (v) $('.pause .btn').focus({ preventScroll: true }); }, set(o) { Object.assign(st, o); sets(); }, get muted() { return st.muted; }, get shakeOff() { return noShake ?? reduced.matches; }, on(e, f) { (on[e] ||= []).push(f); return api; }, el };
  return api;
}
