// 自动选画质。只往下走，不往回跳：精细 → 关接触阴影 → 再关景深 → 再关泛光 → 流畅 → 流畅、画面小一点 → 流畅、画面再小一点。
//   startTier({ phone })                       开始时下载哪一档：玩家自己选过的 > 上次自动降过的 > 手机 low、电脑 high
//   await measure(r, draw, ms = 1000)          → { fps, ms }  连着画 1 秒，等显卡真的画完再量（不受屏幕刷新率限制）
//   pick(tier, m)                              量完该用哪一档
//   const perf = makePerf({ tier, apply })     之后每一帧 perf.tick(now)；连着 2 秒低于 28 帧就降一级，调 await apply({ tier, scale }, 原因)；还在精细档的，低于 40 帧就先关一样后期
//   onLevel(f)                                 换级的时候叫 f({ tier, scale, fx:{ ao, dof, bloom }, now })，post.js 用它开关后期；now：还在加载页，不用慢慢淡
const KEY = 'feast.auto2', LOW = 28, FINE = 40, OK = 45, get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const fresh = a => a && Date.now() - a.t < 14 * 864e5;
const F = (ao, dof, bloom) => ({ ao, dof, bloom }); export const LEVELS = [{ tier: 'high', scale: 1, fx: F(1, 1, 1) }, { tier: 'high', scale: 1, fx: F(0, 1, 1) }, { tier: 'high', scale: 1, fx: F(0, 0, 1) }, { tier: 'high', scale: 1, fx: F(0, 0, 0) }, { tier: 'low', scale: 1, fx: F(0, 0, 0) }, { tier: 'low', scale: 0.8, fx: F(0, 0, 0) }, { tier: 'low', scale: 0.65, fx: F(0, 0, 0) }], LOW0 = LEVELS.findIndex(l => l.tier === 'low');
const hooks = []; export const onLevel = f => { hooks.push(f); }; let how = null; // how：上一次 measure 用的渲染器和画一帧的函数，降级以后接着量
export function startTier({ phone = matchMedia('(pointer: coarse)').matches } = {}) { const mine = get('feast.tier'), a = get(KEY); if (mine === 'high' || mine === 'low') return mine; if (fresh(a) && a.n > 1) return LEVELS[a.i]?.tier || 'low'; /* 连着两次来都慢才算数：只慢一次，多半是那会儿别的程序在抢显卡 */ return phone ? 'low' : 'high'; }

export async function measure(r, draw, ms = 1000) {
  how = { r, draw };
  const gl = r.getContext(), px = new Uint8Array(4), one = () => { draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, T = []; for (let i = 0; i < 3; i++) { one(); await new Promise(f => setTimeout(f)); } // 头几帧在编译、传贴图，不算
  const t0 = performance.now(); while (performance.now() - t0 < ms || T.length < 5) { const a = performance.now(); one(); T.push(performance.now() - a); if (gl.isContextLost()) throw new Error('显卡掉线了'); if (performance.now() - t0 > ms * 4) break; await new Promise(f => setTimeout(f)); }
  T.sort((a, b) => a - b); const m = T[T.length >> 1]; return { fps: 1000 / Math.max(m, 0.1), ms: m };
}
export const pick = (tier, m) => tier === 'high' && m.fps < OK ? 'low' : tier; // 只往下选：手机上不自动升，免得多下载一遍

export function makePerf({ tier = 'high', apply = () => { }, floor = LOW, win = 1000, keep = true } = {}) {
  const old = get(KEY), i0 = fresh(old) && old.n > 1 && LEVELS[old.i]?.tier === 'high' && keep ? old.i : 0; let i = tier === 'high' ? i0 : LOW0, last = 0, n = 0, t = 0, bad = 0, wait = 1500, busy = false, began = false; const s = { fps: 0, get level() { return i; }, get state() { return { ...LEVELS[i] }; }, log: [] }; // i0：上两次都在精细档里关过几样，这次一开始就关着
  const tell = now => { for (const f of hooks) f({ ...LEVELS[i], now }); }, save = () => { if (keep) try { localStorage.setItem(KEY, JSON.stringify({ i, t: Date.now(), n: (fresh(old) && old.n || 0) + 1 })); } catch { } };
  const one = async why => { if (i >= LEVELS.length - 1) return false; const was = LEVELS[i].tier; i++; bad = 0; s.log.push({ i, why }); tell(!began); if (LEVELS[i].tier !== was || LEVELS[i].tier === 'low') await apply({ ...LEVELS[i] }, why); else console.info('后期关一样', JSON.stringify(LEVELS[i].fx), why); return true; };
  // 还在加载页（一帧都没 tick 过）：关一样、量一下，够快就停；全关了还慢才换流畅档
  const drop = async why => { if (busy || i >= LEVELS.length - 1) return false; busy = true; try { await one(why); if (!began && how) while (LEVELS[i].tier === 'high') { const m = await measure(how.r, how.draw, 350); if (m.fps >= OK) break; await one(`${m.fps.toFixed(0)} 帧`); } save(); } finally { busy = false; wait = 2500; last = n = t = 0; } return true; };
  // 30–40 帧可能只是屏幕、省电模式把帧数锁住了：真画一帧看要多少毫秒，显卡确实吃力才算
  const heavy = () => { if (!how) return true; const gl = how.r.getContext(), px = new Uint8Array(4), a = performance.now(); how.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a > 21; };
  s.forget = () => { if (i) return; try { localStorage.removeItem(KEY); } catch { } }; s.drop = drop; s.tick = now => {
    began = true;
    // 系统可能给失焦的窗口限帧。恢复后一秒重新采样，保留前台弱机原有的降档速度。
    if (typeof document !== 'undefined' && (document.hidden || document.hasFocus?.() === false)) {
      last = n = t = bad = 0;
      wait = Math.max(wait, 1000);
      return;
    }
    const d = last ? now - last : 0; last = now; if (busy || !d) return; if (d > 400) { n = t = bad = 0; return; } // 切到后台、弹窗回来的那一下不算
    if (wait > 0) { wait -= d; return; } n++; t += d; if (t < win) return; s.fps = n * 1000 / t; n = t = 0; bad = s.fps < floor || LEVELS[i].tier === 'high' && i < LOW0 - 1 && s.fps < FINE && heavy() ? bad + 1 : 0; if (bad >= 2) drop(`${s.fps.toFixed(0)} 帧`); };
  if (i) tell(true); return s;
}
