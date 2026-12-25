// 手机操作：左手摇杆（手指按哪，摇杆就在哪出现），右手「跳」「拿」两个按钮，右半边空处拖动转视角。
//   const touch = makeTouch(document.getElementById('ui'))
//   touch.read() → { k, dx, dy }   每一步读一次。k 和键盘同一种按键位（mouse.js 的 KEY）；dx、dy 是上次读到现在，转视角的手指走了多少像素
//   touch.dispose()
// 只在有人 read() 的时候出现：0.35 秒没人读（暂停、开始页、输了的画面），就自己收起来、放开所有按键，不挡菜单。
// 没有触屏的电脑上一直不出现；触屏笔记本，第一次用手指点的时候出现。
import { KEY } from './mouse.js';
const CSS = `
#tch{position:absolute;inset:0;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .2s;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font-family:"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",serif}
#tch.on{opacity:1;visibility:visible;pointer-events:auto}
#tch .j{position:absolute;left:0;top:0;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;background:radial-gradient(circle,rgba(28,11,6,.12) 40%,rgba(28,11,6,.42) 100%);box-shadow:0 0 0 2px rgba(240,200,120,.6) inset;opacity:.42;transition:opacity .15s}
#tch .j.act{opacity:1}
#tch .j::before{content:"";position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 4px #e9bf6c inset;opacity:0;transition:opacity .12s}
#tch .j.run::before{opacity:1}
#tch .j i{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:radial-gradient(circle at 40% 34%,#fff6e2,#e2c793);box-shadow:0 2px 0 #9c7a45,0 5px 14px rgba(20,6,0,.45)}
#tch b{position:absolute;display:grid;place-items:center;border-radius:50%;color:#fbf1dc;font-weight:700;background:radial-gradient(circle at 42% 34%,rgba(214,56,42,.94),rgba(150,24,17,.94));box-shadow:0 0 0 2px rgba(240,200,120,.85) inset,0 4px 0 rgba(90,14,8,.9),0 8px 18px rgba(20,6,0,.4);transition:transform .06s,box-shadow .06s}
#tch b.dn{transform:translateY(3px) scale(.96);box-shadow:0 0 0 3px #ffe2a0 inset,0 1px 0 rgba(90,14,8,.9),0 3px 8px rgba(20,6,0,.4)}
#tch .jump{width:86px;height:86px;font-size:33px;right:calc(max(22px,env(safe-area-inset-right)) + 4px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 8px)}
#tch .grab{width:68px;height:68px;font-size:26px;right:calc(max(22px,env(safe-area-inset-right)) + 102px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 52px)}
@media (orientation:portrait){#tch .jump{bottom:calc(max(20px,env(safe-area-inset-bottom)) + 34px)}#tch .grab{right:calc(max(22px,env(safe-area-inset-right)) + 60px);bottom:calc(max(20px,env(safe-area-inset-bottom)) + 134px)}}`;
const R = 52, DEAD = 0.2, RUN_ON = 0.82, RUN_OFF = 0.7, DIRS = [KEY.fwd, KEY.fwd | KEY.right, KEY.right, KEY.back | KEY.right, KEY.back, KEY.back | KEY.left, KEY.left, KEY.fwd | KEY.left], IDLE = 350;

export function makeTouch(root) {
  const st = document.createElement('style'); st.textContent = CSS; const el = document.createElement('div'); el.id = 'tch'; el.innerHTML = '<div class="j"><i></i></div><b class="jump" aria-label="跳 Jump">跳</b><b class="grab" aria-label="拿 Grab">拿</b>';
  root.prepend(st, el); // 放在最底下，暂停按钮和菜单都盖在它上面
  const J = el.querySelector('.j'), K = J.firstChild, btn = [[el.querySelector('.jump'), KEY.jump], [el.querySelector('.grab'), KEY.grab]], own = new Map(); // 哪根手指在管什么
  let can = matchMedia('(pointer: coarse)').matches || matchMedia('(any-pointer: coarse)').matches && navigator.maxTouchPoints > 0, on = false, seen = -1e9, dir = -1, run = false, jx = 0, jy = 0, held = 0, tap = 0, dx = 0, dy = 0;
  const home = () => { const p = innerHeight > innerWidth; J.style.transform = `translate(${p ? 92 : Math.max(108, innerWidth * 0.13)}px,${innerHeight - (p ? 120 : 98)}px)`; K.style.transform = ''; J.className = 'j'; };
  const free = () => { own.clear(); dir = -1; run = false; held = tap = 0; dx = dy = 0; for (const [b] of btn) b.classList.remove('dn'); home(); };
  const show = v => { if (v === on) return; on = v; free(); el.classList.toggle('on', v); };
  const stick = (x, y) => { let ax = x - jx, ay = y - jy, d = Math.hypot(ax, ay); if (d > R * 1.5) { const m = d - R * 1.5; jx += ax / d * m; jy += ay / d * m; ax = x - jx; ay = y - jy; d = R * 1.5; J.style.transform = `translate(${jx}px,${jy}px)`; } // 手指走远了，摇杆跟过去，回头不用走冤枉路
    const f = Math.min(1, d / R); K.style.transform = d > 0 ? `translate(${ax / d * f * R}px,${ay / d * f * R}px)` : ''; if (f < DEAD) { dir = -1; run = false; }
    else { const a = Math.atan2(ax, -ay) / (Math.PI / 4), n = ((Math.round(a) % 8) + 8) % 8; if (dir < 0) dir = n; else { let e = a - dir; e -= Math.round(e / 8) * 8; if (Math.abs(e) > 0.64) dir = n; } run = f > (run ? RUN_OFF : RUN_ON); } J.classList.toggle('run', run); }; // 在两个方向交界处不来回跳
  const hit = (x, y) => { let r = null, m = 1; for (const b of btn) { const q = b[0].getBoundingClientRect(), d = Math.hypot(x - q.left - q.width / 2, y - q.top - q.height / 2) / (q.width / 2 + 13); if (d < m) { m = d; r = b; } } return r; }; // 按钮比看见的大一圈，手指偏一点也算
  const dn = e => { if (e.pointerType === 'mouse' && !can) return; e.preventDefault(); const x = e.clientX, y = e.clientY, b = hit(x, y); try { el.setPointerCapture(e.pointerId); } catch { }
    if (b) { own.set(e.pointerId, { b }); held |= b[1]; tap |= b[1]; b[0].classList.add('dn'); return; } const busy = [...own.values()].some(o => o.j);
    if (x < innerWidth * 0.45 && !busy) { own.set(e.pointerId, { j: 1 }); jx = x; jy = y; J.className = 'j act'; J.style.transform = `translate(${x}px,${y}px)`; K.style.transform = ''; } else own.set(e.pointerId, { x, y }); };
  const mv = e => { const o = own.get(e.pointerId); if (!o) return; e.preventDefault(); if (o.j) stick(e.clientX, e.clientY); else if (!o.b) { dx += e.clientX - o.x; dy += e.clientY - o.y; o.x = e.clientX; o.y = e.clientY; } };
  const up = e => { const o = own.get(e.pointerId); if (!o) return; own.delete(e.pointerId); if (o.j) { dir = -1; run = false; home(); } else if (o.b && ![...own.values()].some(q => q.b === o.b)) { held &= ~o.b[1]; o.b[0].classList.remove('dn'); } };
  const no = e => e.preventDefault(), first = e => { if (e.pointerType === 'touch') can = true; };
  el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(k, up); for (const k of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) el.addEventListener(k, no, { passive: false });
  addEventListener('pointerdown', first, true); addEventListener('resize', home); addEventListener('blur', free); home(); const iv = setInterval(() => { if (on && performance.now() - seen > IDLE) show(false); }, 120);
  return {
    read() { seen = performance.now(); if (can) show(true); const k = (dir >= 0 ? DIRS[dir] | (run ? KEY.run : 0) : 0) | held | tap, o = { k, dx, dy }; tap = 0; dx = dy = 0; return o; }, // 点得再快，也至少算按了一步
    get on() { return on; }, dispose() { clearInterval(iv); removeEventListener('pointerdown', first, true); removeEventListener('resize', home); removeEventListener('blur', free); el.remove(); st.remove(); }
  };
}
