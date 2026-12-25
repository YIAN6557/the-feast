// 自动选画质。画质分四级，只往下走，不往回跳：精细 → 流畅 → 流畅、画面小一点 → 流畅、画面再小一点。
//   startTier({ phone })                       开始时下载哪一档：玩家自己选过的 > 上次自动降过的 > 手机 low、电脑 high
//   await measure(r, draw, ms = 1000)          → { fps, ms }  连着画 1 秒，等显卡真的画完再量（不受屏幕刷新率限制）
//   pick(tier, m)                              量完该用哪一档
//   const perf = makePerf({ tier, apply })     之后每一帧 perf.tick(now)；连着 2 秒低于 28 帧就降一级，调 await apply({ tier, scale }, 原因)
const KEY = 'feast.auto', LOW = 28, OK = 45, get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const fresh = a => a && Date.now() - a.t < 14 * 864e5;
export const LEVELS = [{ tier: 'high', scale: 1 }, { tier: 'low', scale: 1 }, { tier: 'low', scale: 0.8 }, { tier: 'low', scale: 0.65 }];
export function startTier({ phone = matchMedia('(pointer: coarse)').matches } = {}) { const mine = get('feast.tier'), a = get(KEY); if (mine === 'high' || mine === 'low') return mine; if (fresh(a) && a.n > 1) return LEVELS[a.i]?.tier || 'low'; /* 连着两次来都慢才算数：只慢一次，多半是那会儿别的程序在抢显卡 */ return phone ? 'low' : 'high'; }

export async function measure(r, draw, ms = 1000) {
  const gl = r.getContext(), px = new Uint8Array(4), one = () => { draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, T = []; for (let i = 0; i < 3; i++) { one(); await new Promise(f => setTimeout(f)); } // 头几帧在编译、传贴图，不算
  const t0 = performance.now(); while (performance.now() - t0 < ms || T.length < 5) { const a = performance.now(); one(); T.push(performance.now() - a); if (gl.isContextLost()) throw new Error('显卡掉线了'); if (performance.now() - t0 > ms * 4) break; await new Promise(f => setTimeout(f)); }
  T.sort((a, b) => a - b); const m = T[T.length >> 1]; return { fps: 1000 / Math.max(m, 0.1), ms: m };
}
export const pick = (tier, m) => tier === 'high' && m.fps < OK ? 'low' : tier; // 只往下选：手机上不自动升，免得多下载一遍

export function makePerf({ tier = 'high', apply = () => { }, floor = LOW, win = 1000, keep = true } = {}) {
  let i = tier === 'high' ? 0 : 1, last = 0, n = 0, t = 0, bad = 0, wait = 1500, busy = false; const old = get(KEY); const s = { fps: 0, get level() { return i; }, get state() { return { ...LEVELS[i] }; }, log: [] };
  const drop = async why => { if (i >= LEVELS.length - 1) return false; i++; busy = true; bad = 0; s.log.push({ i, why }); if (keep) try { localStorage.setItem(KEY, JSON.stringify({ i, t: Date.now(), n: (fresh(old) && old.n || 0) + 1 })); } catch { } try { await apply({ ...LEVELS[i] }, why); } finally { busy = false; wait = 2500; last = n = t = 0; } return true; };
  s.forget = () => { try { localStorage.removeItem(KEY); } catch { } }; s.drop = drop; s.tick = now => { const d = last ? now - last : 0; last = now; if (busy || !d) return; if (d > 400) { n = t = bad = 0; return; } // 切到后台、弹窗回来的那一下不算
    if (wait > 0) { wait -= d; return; } n++; t += d; if (t < win) return; s.fps = n * 1000 / t; n = t = 0; bad = s.fps < floor ? bad + 1 : 0; if (bad >= 2) drop(`${s.fps.toFixed(0)} 帧`); };
  return s;
}
