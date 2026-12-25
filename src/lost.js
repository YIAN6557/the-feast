// 掉线保险：显卡把画面丢了（webglcontextlost）时不黑屏。第一次自己重新载入，回到开始页；刚接上又掉，就盖一句话，点一下再来。
// 用法（main.js，在 new THREE.WebGLRenderer 前面加一行）：import { guard } from './lost.js'; … guard(canvas);
// 接上以后好好跑满 3 分钟，就不算「又掉」，下次还会自己接。拍图的工具（网址里有 still）不自动重来，免得掉过线却当成功。
const KEY = 'feast.lost', CALM = 180000;
const get = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || 0; } catch { return 0; } }, set = v => { try { sessionStorage.setItem(KEY, JSON.stringify(v)); return get() === v; } catch { return false; } };
const cover = text => { let d = document.getElementById('lost'); if (!d) { d = document.createElement('div'); d.id = 'lost'; d.style.cssText = 'position:fixed;inset:0;z-index:99;background:#1c1410;color:#f0d9a8;display:flex;align-items:center;justify-content:center;text-align:center;font:500 20px/1.9 "Songti SC","Noto Serif SC",serif;letter-spacing:.06em;cursor:pointer;padding:0 24px;touch-action:manipulation'; document.body.append(d); } d.innerHTML = text; return d; };
export function guard(canvas, stop) {
  let gone = false, timer = setTimeout(() => set(0), CALM);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (gone) return; gone = true; clearTimeout(timer); console.error('webglcontextlost 画面掉线，第 ' + (get() + 1) + ' 次'); try { stop?.(); } catch { }
    if (new URLSearchParams(location.search).has('still')) return; const n = get();
    if (n < 1 && set(n + 1)) { cover(''); const go = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', go); location.reload(); }; document.addEventListener('visibilitychange', go); setTimeout(go, 300); return; } // 手机切到后台时掉的，等切回来再载入
    cover('<div>画面断了，点一下重来<br><span style="font-size:.8em;opacity:.8">The picture dropped. Tap to restart</span></div>').addEventListener('pointerup', () => { set(0); location.reload(); }, { once: true }); });
}
