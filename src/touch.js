// 手机操作：左手摇杆（手指按哪，摇杆就在哪出现），右手「跳」「拿」「躲」三个按钮（「躲」按住才蹲），右半边空处拖动转视角。
//   const touch = makeTouch(document.getElementById('ui'))
//   touch.read() → { k, dx, dy }   每一步读一次。k 和键盘同一种按键位（mouse.js 的 KEY）；dx、dy 是上次读到现在，转视角的手指走了多少像素
//   touch.dispose()
// show(true/false) 切换操作层。reset() 放开所有手指。action(cup/drop/ribbon/steal/throw/bank) 改右手按钮。
// 没有触屏的电脑上一直不出现；触屏笔记本，第一次用手指点的时候出现。
import { KEY } from './mouse.js';
const CSS = `
#tch{position:absolute;inset:0;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .2s;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font-family:"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif}
#tch.on{opacity:1;visibility:visible;pointer-events:auto}
/* 返程还在撞头时也能提前推杆，手指松开则取消。先保留机位，快交还操作才显出按钮。 */
#ui #tch.on.prep{opacity:0;visibility:visible!important}
#ui #tch.on.prep.soon{opacity:.58}
#tch .j{position:absolute;left:0;top:0;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;background:radial-gradient(circle,rgba(28,11,6,.12) 40%,rgba(28,11,6,.42) 100%);box-shadow:0 0 0 2px rgba(240,200,120,.6) inset;opacity:.42;transition:opacity .15s}
#tch .j.act{opacity:1}
#tch .j::before{content:"";position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 4px #e9bf6c inset;opacity:0;transition:opacity .12s}
#tch .j.run::before{opacity:1}
#tch .j i{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:radial-gradient(circle at 40% 34%,#fff6e2,#e2c793);box-shadow:0 2px 0 #9c7a45,0 5px 14px rgba(20,6,0,.45)}
#tch b{position:absolute;display:grid;place-content:center;justify-items:center;line-height:1;border-radius:50%;color:#fbf1dc;font-weight:700;background:radial-gradient(circle at 42% 34%,rgba(214,56,42,.94),rgba(150,24,17,.94));box-shadow:0 0 0 2px rgba(240,200,120,.85) inset,0 4px 0 rgba(90,14,8,.9),0 8px 18px rgba(20,6,0,.4);transition:transform .06s,box-shadow .06s}
#tch b em{font:italic 400 .44em/1 "Hoefler Text","Baskerville","Palatino","Georgia",serif;letter-spacing:.02em;margin-top:.18em;opacity:.95}
#tch .grab.ready:not(.dn){background:radial-gradient(circle at 40% 26%,#fff1be,#e8a336);color:#571d0a;box-shadow:0 0 0 2px #fff1ba inset,0 4px #8b4214,0 0 14px #edab4577}
#tch b.dn{transform:translateY(3px) scale(.96);box-shadow:0 0 0 3px #ffe2a0 inset,0 1px 0 rgba(90,14,8,.9),0 3px 8px rgba(20,6,0,.4)}
#tch .jump{width:86px;height:86px;font-size:33px;right:calc(max(22px,env(safe-area-inset-right)) + 4px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 8px)}
#tch .grab{width:68px;height:68px;font-size:26px;right:calc(max(22px,env(safe-area-inset-right)) + 102px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 52px)}
#tch .duck{width:68px;height:68px;font-size:26px;right:calc(max(22px,env(safe-area-inset-right)) + 13px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 108px)}
/* 竖屏三键只放在右侧。320 宽时，躲键左边仍在 160 以右。 */
@media (orientation:portrait){
 #tch{--pad:max(10px,env(safe-area-inset-right));--foot:max(16px,env(safe-area-inset-bottom));--side:clamp(56px,17vw,68px);--big:clamp(72px,21vw,86px)}
 #tch .j{width:112px;height:112px;margin:-56px 0 0 -56px}
 #tch .jump{width:var(--big);height:var(--big);right:var(--pad);bottom:calc(var(--foot) + 22px);font-size:clamp(27px,8vw,33px)}
 #tch .grab,#tch .duck{width:var(--side);height:var(--side);font-size:clamp(22px,6.5vw,26px)}
 #tch .duck{right:calc(var(--pad) + var(--big) + 10px);bottom:calc(var(--foot) + 24px)}
 #tch .grab{right:calc(var(--pad) + var(--big) * .54);bottom:calc(var(--foot) + var(--big) + 30px)}
}
@media (orientation:landscape) and (max-height:430px){
 #tch{--pad:max(15px,env(safe-area-inset-right));--foot:max(13px,env(safe-area-inset-bottom))}
 #tch .j{width:108px;height:108px;margin:-54px 0 0 -54px}
 #tch .jump{width:74px;height:74px;right:var(--pad);bottom:var(--foot);font-size:28px}
 #tch .grab,#tch .duck{width:58px;height:58px;font-size:23px}
 #tch .grab{right:calc(var(--pad) + 85px);bottom:calc(var(--foot) + 30px)}
 #tch .duck{right:calc(var(--pad) + 7px);bottom:calc(var(--foot) + 86px)}
}`;
const R = 52, DEAD = 0.2, RUN_ON = 0.82, RUN_OFF = 0.7, DIRS = [KEY.fwd, KEY.fwd | KEY.right, KEY.right, KEY.back | KEY.right, KEY.back, KEY.back | KEY.left, KEY.left, KEY.fwd | KEY.left], IDLE = 350;

export function makeTouch(root) {
  const st = document.createElement('style'); st.textContent = CSS; const el = document.createElement('div'); el.id = 'tch'; el.innerHTML = '<div class="j"><i></i></div><b class="jump" aria-label="跳 Jump">跳<em>Jump</em></b><b class="grab" aria-label="拿 Grab">拿<em>Grab</em></b><b class="duck" aria-label="躲 Hide">躲<em>Hide</em></b>';
  root.prepend(st, el); // 放在最底下，暂停按钮和菜单都盖在它上面
  const J = el.querySelector('.j'), K = J.firstChild, btn = [[el.querySelector('.jump'), KEY.jump], [el.querySelector('.grab'), KEY.grab], [el.querySelector('.duck'), KEY.duck]], own = new Map(); // 哪根手指在管什么
  let can = matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches && navigator.maxTouchPoints > 0, on = false, wanted = null, label = '', seen = -1e9, dir = -1, run = false, jx = 0, jy = 0, held = 0, tap = 0, dx = 0, dy = 0;
  const home = () => { const p = innerHeight > innerWidth; J.style.transform = `translate(${p ? Math.min(92, innerWidth * .235) : Math.max(88, innerWidth * .13)}px,${innerHeight - (p ? Math.min(120, innerHeight * .17) : Math.min(98, innerHeight * .25))}px)`; K.style.transform = ''; J.className = 'j'; };
  const free = () => { for (const id of own.keys()) if (el.hasPointerCapture(id)) el.releasePointerCapture(id); own.clear(); dir = -1; run = false; held = tap = 0; dx = dy = 0; for (const [b] of btn) b.classList.remove('dn'); home(); };
  const display = v => { if (v === on) return; on = v; free(); el.classList.toggle('on', v); };
  const show = v => { el.classList.remove('prep','soon'); wanted = !!v; display(can && wanted); };
  const prepare = soon => { el.classList.add('prep'); el.classList.toggle('soon',soon); };
  const flush = () => { tap = dx = dy = 0; };
  const actions = { cup: ['顶', 'Wear'], drop: ['放', 'Drop'], ribbon: ['扯', 'Pull'], steal: ['偷', 'Steal'], throw: ['扔', 'Throw'], bank: ['存', 'Drop'] };
  const action = k => {
    if (k === label) return;
    label = k;
    const [zh, en] = actions[k] || ['拿', 'Grab'], b = btn[1][0];
    b.classList.toggle('ready', k === 'steal' || k === 'bank');
    b.firstChild.nodeValue = zh; b.lastChild.textContent = en;
    b.setAttribute('aria-label', zh + ' ' + en);
  };
  const stick = (x, y) => { let ax = x - jx, ay = y - jy, d = Math.hypot(ax, ay); if (d > R * 1.5) { const m = d - R * 1.5; jx += ax / d * m; jy += ay / d * m; ax = x - jx; ay = y - jy; d = R * 1.5; J.style.transform = `translate(${jx}px,${jy}px)`; } // 手指走远了，摇杆跟过去，回头不用走冤枉路
    const f = Math.min(1, d / R); K.style.transform = d > 0 ? `translate(${ax / d * f * R}px,${ay / d * f * R}px)` : ''; if (f < DEAD) { dir = -1; run = false; }
    else { const a = Math.atan2(ax, -ay) / (Math.PI / 4), n = ((Math.round(a) % 8) + 8) % 8; if (dir < 0) dir = n; else { let e = a - dir; e -= Math.round(e / 8) * 8; if (Math.abs(e) > 0.64) dir = n; } run = f > (run ? RUN_OFF : RUN_ON); } J.classList.toggle('run', run); }; // 在两个方向交界处不来回跳
  const hit = (x, y) => { let r = null, m = 1; for (const b of btn) { const q = b[0].getBoundingClientRect(), d = Math.hypot(x - q.left - q.width / 2, y - q.top - q.height / 2) / (q.width / 2 + 13); if (d < m) { m = d; r = b; } } return r; }; // 按钮比看见的大一圈，手指偏一点也算
  const dn = e => {
    if (!on || (e.pointerType === 'mouse' && !can)) return;
    e.preventDefault();
    const x = e.clientX, y = e.clientY;
    try { el.setPointerCapture(e.pointerId); } catch { }
    // 先分手，再扩大按钮热区。左侧第二指也不能误触跳、拿或转镜头。
    if (x < innerWidth * .45) {
      if ([...own.values()].some(o => o.j)) return;
      own.set(e.pointerId, { j: 1 }); jx = x; jy = y;
      J.className = 'j act'; J.style.transform = `translate(${x}px,${y}px)`; K.style.transform = '';
      return;
    }
    const b = hit(x, y);
    if (b) { own.set(e.pointerId, { b }); held |= b[1]; tap |= b[1]; b[0].classList.add('dn'); }
    else own.set(e.pointerId, { x, y });
  };
  const mv = e => { const o = own.get(e.pointerId); if (!o) return; e.preventDefault(); if (o.j) stick(e.clientX, e.clientY); else if (!o.b) { dx += e.clientX - o.x; dy += e.clientY - o.y; o.x = e.clientX; o.y = e.clientY; } };
  const up = e => { const o = own.get(e.pointerId); if (!o) return; own.delete(e.pointerId); if (o.j) { dir = -1; run = false; home(); } else if (o.b && ![...own.values()].some(q => q.b === o.b)) { held &= ~o.b[1]; if (e.type !== 'pointerup') tap &= ~o.b[1]; o.b[0].classList.remove('dn'); } };
  const no = e => e.preventDefault(), first = e => { if (e.pointerType === 'touch') { can = true; if (wanted) display(true); } };
  el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(k, up); for (const k of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) el.addEventListener(k, no, { passive: false });
  addEventListener('pointerdown', first, true); addEventListener('resize', free); addEventListener('blur', free); document.addEventListener('visibilitychange', free); home(); const iv = setInterval(() => { if (wanted === null && on && performance.now() - seen > IDLE) display(false); }, 120);
  return {
    reset: free, show, action, prepare, flush,
    read() { if (wanted === null && can) { seen = performance.now(); display(true); } const k = (dir >= 0 ? DIRS[dir] | (run ? KEY.run : 0) : 0) | held | tap, o = { k, dx, dy }; tap = 0; dx = dy = 0; return o; }, // 点得再快，也至少算按了一步
    get on() { return on; }, dispose() { clearInterval(iv); removeEventListener('pointerdown', first, true); removeEventListener('resize', free); removeEventListener('blur', free); document.removeEventListener('visibilitychange', free); free(); el.remove(); st.remove(); }
  };
}
