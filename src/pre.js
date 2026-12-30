// 打开快一点（任务单 28-M）。两件事：
//   start()             index.html 一打开就调：要用的模型一开始就同时下，古堡（大门）的排最前。别的文件要用时拿 early(网址)，同一个文件不会下两遍
//   early(网址)          → Promise<ArrayBuffer | null>，没有提前下、或者没下成就是 null / undefined，自己再下
//   await front({...})   main.js 调：古堡先放在自己的小场景里搭好、编好，大门先能看、能推；大厅和菜在后面接着搭、接着编着色器
//     → { rest(), join({ scene, cam, draw }), pushed, t, skipped, direct, audio }
//       rest()   后面干活的每一小步之间调：大门开着时，等它画完一格再接着干，门口的画面不停
//       join()   大厅全好了调：把古堡搬进大厅那个场景（灯的数目一样，着色器不用重编），从这里起和原来的开场一样，还 I（makeIntro 的那一套）
//       direct   回访玩家选了直接开始，跳过开场和标题，也不放开门声
//       pushed   推了门、大厅也好了，才往下走；t 是开场已经走到第几秒（大厅没好就推了门，开场先慢慢走着，不停、不黑）
// 这个文件最外层不能引用 three：它要在 three 下好以前就开始干活。
import { startTier } from './perf.js';
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), here = u => new URL('../' + u, import.meta.url).href, got = new Map(), P = { all: 0, done: 0, first: 0, firstDone: 0, files: 0, left: 0 }; let begun = null;
// 首屏属于 HTML。就算三维场景只装了一半，也能显示重试按钮。
let abortFront = null, failure = null;
export function dismissBoot() {
  if (failure) return;
  const el = document.getElementById('opening');
  if (!el) return;
  if (q.has('skip') || q.has('still')) el.hidden = true;
  else el.classList.add('out');
}
export function failBoot(error) {
  if (failure) return;
  failure = error || new Error('开场加载失败');
  globalThis.ERR = String(failure.stack || failure);
  document.dispatchEvent(new Event('feast:failed'));
  abortFront?.();
}
const returning = () => {
  try { return ['opened', 'runs', 'lives', 'fast'].some(k => Number(localStorage.getItem('feast.' + k)) > 0); }
  catch { return false; }
};
// 大门、城墙、巷子要的模型，和大约多少 KB（精细、流畅）。真的大小等文件头到了再换上
const GATE = { winejar:[206,104], brazier2:[141,68], lantern2:[160,71] };
// 只提前取外景用得着的远景网格、门口的远看版和贴图。近看版在门出来后取。
function exterior(tier) {
  const files = ['mesh.low.bin', 'meshF.' + tier + '.bin'];
  for (const part of ['gate','wall','prop','floor'])
    for (const layer of ['c','n','g']) files.push(part + '_' + layer + '.low.webp');
  for (const key of ['farA_c','farA_g','farB_c','farB_g','cloudB','cloudF','pano','pine','sky','moon','env','detail','crack','front'])
    files.push(key + '.' + tier + '.webp');
  for (const file of files) ask(here('assets/outside/' + file), 115, { first:true });
}
export const tierOf = () => q.get('tier') || startTier({ phone: matchMedia('(pointer:coarse)').matches });
let hold = null; // 古堡还在搭的时候，大厅和菜的模型先别拆包：一件件拆会占着主线程，大门就慢了
export const early = u => { const e = got.get(u); if (!e) return undefined; if (--e.n <= 0) got.delete(u); return e.first || !hold ? e.p : hold.then(() => e.p); };
// 大门要用的文件一起交给浏览器排队。创建显卡上下文即使阻塞主线程，也不耽误桥和鼠的下载。
const want = [];
function pump() {
  while (want.length && (P.left < 12 || want[0].first)) {
    const e = want.shift();
    P.left++;
    get(e).then(e.ok, e.no).finally(() => { P.left--; pump(); });
  }
}
// 连接停住或只送到半截，不让这个文件永远占着下载队列。慢但一直在下则继续等。
export async function fetchBytes(url, options, e) {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController(), idle = 18000;
    let last = performance.now(), n = 0, timer, permanent = false;
    const tick = () => {
      const left = last + idle - performance.now();
      if (left > 0) timer = setTimeout(tick, left); else ctrl.abort();
    };
    timer = setTimeout(tick, idle);
    try {
      const r = await fetch(url, { ...options, signal: ctrl.signal });
      if (!r.ok) { permanent = r.status < 500; throw new Error(r.status + ' ' + url); }
      const len = +r.headers.get('content-length');
      if (e && len && !r.headers.get('content-encoding')) size(e, len);
      last = performance.now();
      if (!r.body) {
        const b = await r.arrayBuffer();
        if (e) { size(e, b.byteLength); add(e, b.byteLength); }
        return b;
      }
      const rd = r.body.getReader(), chunks = [];
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        chunks.push(value); n += value.length; if (e) add(e, value.length); last = performance.now();
      }
      if (e) size(e, n);
      const out = new Uint8Array(n);
      let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; }
      return out.buffer;
    } catch (error) {
      if (n && e) add(e, -n);
      if (permanent || attempt) throw error;
      console.warn('下载中断，重试一次', String(url), error.message);
    } finally { clearTimeout(timer); }
  }
}
const get = e => fetchBytes(e.u, { priority: e.first ? 'high' : 'low', ...e.o }, e);
const size = (e, b) => { P.all += b - e.b; if (e.first) P.first += b - e.b; e.b = b; }, add = (e, n) => { P.done += n; if (e.first) P.firstDone += n; P.t1 = performance.now(); };
// uses：会被拿几次；keep=false：只是先下进浏览器的缓存，用的人照常自己取（贴图、猫）
function ask(u, kb, { first = false, uses = 1, keep = true, now = false, o } = {}) {
  if (got.has(u)) return;
  const e = { u, first, o, b: 0 };
  size(e, kb * 1024);
  P.files++;
  const p = new Promise((ok, no) => { e.ok = ok; e.no = no; }).catch(x => {
    console.warn('先下没成，用到时再下一次', x.message);
    return null;
  });
  if (keep) got.set(u, { p, n: uses, first });
  if (now) get(e).then(e.ok, e.no);
  else if (first && u.includes('/mouse.glb')) want.unshift(e);
  else want.push(e);
  return p;
}
export function start() {
  if (begun) return begun; const tier = tierOf() === 'low' ? 'low' : 'high', hi = tier === 'high', film = !q.has('skip') && !q.has('still'); P.t0 = performance.now();
  prime(tier);
  // 清单只读一次。提前知道鼠的版本号，和大门一起交给浏览器，模型本身仍等入口代码。
  const manifest = ask(here('assets/manifest.json'), 12, { first: true, now: true, o: { cache: 'no-cache' } });
  if (film) exterior(tier);
  for (const [k, b] of [['wall_c', hi ? 54 : 14], ['wall_n', hi ? 19 : 9]]) ask(here(`assets/place/${tier}/${k}.webp`), b, { first: true, keep: false });
  // 程序文件（index.html 里提前下的那些）没到齐以前先别下模型：抢了路，整个页面都要晚开工。最多等 0.94 秒
  const code = [...document.querySelectorAll('link[rel=modulepreload]')].filter(l => !performance.getEntriesByName(l.href).length).map(l => new Promise(f => { l.addEventListener('load', f); l.addEventListener('error', f); })), clear = Promise.race([Promise.all(code), new Promise(f => setTimeout(f, 940))]);
  return begun = (async () => { await clear; // 清单到了才知道有哪些菜：大厅的柱子、老鼠、猫、菜，大的在前
    const b = await manifest;
    if (!b) { pump(); return; }
    const M = JSON.parse(new TextDecoder().decode(b)), v = `?v=${M.v || 0}`; ask(here(`assets/${tier}/mouse.glb${v}`), M.mouse[tier].b / 1024, { first: true, uses: 2 }); /* 老鼠在大门口就要出场：开场一只，桌上一只 */ ask(here(`assets/place/${tier}/dragonpillar2.glb`), hi ? 424 : 170); if (hi) ask(here('assets/place/high/dragonpillar2_lod.bin'), 21); for (const k of film ? Object.keys(GATE) : ['brazier2','lantern2']) ask(here(`assets/place/${tier}/${k}.glb`), GATE[k][hi ? 0 : 1], { uses:film && k!=='winejar' ? 2 : 1 });
    for (const [k, e] of Object.entries(M.items).filter(([, e]) => ['food', 'table'].includes(e.set || 'food')).sort((a, b) => b[1][tier].b - a[1][tier].b)) ask(here(`assets/${tier}/${k}.glb${v}`), e[tier].b / 1024); for (const [id, b] of [['orange', hi ? 380 : 311], ['black', hi ? 351 : 317]]) ask(here(`assets/cats/${id}_${tier}.glb`), b, { keep: false }); pump();
  })();
}
const sleep = ms => new Promise(f => setTimeout(f, ms || 0)), clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export { P as progress };
// 显卡在下模型的时候闲着：另开一个线程把最重的几十种着色器先编掉（prime.js）。hold(true) 让它先停一停，done 是全编完
let PW = null; const hush = on => PW?.w.postMessage({ hold: on });
export async function pausePrime() {
  const pw = PW;
  if (!pw || pw.end) return;
  // 收到应答时，后台上一笔已经画完。只发暂停消息会撞上仍在执行的绘制命令。
  const quiet = new Promise(ok => { pw.safe = ok; });
  pw.w.postMessage({ hold: true, reply: true });
  await Promise.race([quiet, pw.done, sleep(900)]);
  pw.safe = null;
  return () => hush(false);
}
async function prime(tier) {
  if (q.has('noprime') || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
  const cold = q.has('cold') ? globalThis.__COLD ||= Math.random().toFixed(6) : '';
  try {
    const source = fetch(here(`data/prime_${tier}.json`), { priority: 'high' }).then(r => {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    });
    source.catch(() => {});
    const w = await globalThis.__workerCode || new Worker(new URL('./prime.js', import.meta.url));
    delete globalThis.__workerCode;
    let resolve;
    const done = new Promise(ok => { resolve = ok; });
    const task = PW = { w, end: false, done };
    const finish = (label, ok = false) => {
      if (task.end) return;
      clearTimeout(timeout);
      task.end = true;
      performance.mark('大门 先编的 ' + label);
      if (!ok) {
        // 预热失败只关掉本页自己的工作线程，交给主场景按原顺序编译。
        w.terminate();
        PW = null;
      }
      resolve();
    };
    const timeout = setTimeout(() => finish('太慢，改由前台预热'), 15000);
    w.onmessage = ({ data }) => {
      if (task.end) return;
      if (data.timing) { performance.mark('预编 ' + data.timing); return; }
      if (data.safe) return task.safe?.();
      if (data.end) {
        globalThis.__PRIME = data;
        finish(data.n + ' 种', data.n > 0);
      }
    };
    w.onerror = e => finish('没开成 ' + e.message);
    source.then(buf => {
      if (!task.end) w.postMessage({ buf, cold, low: tier === 'low', zero: performance.timeOrigin }, [buf]);
    }).catch(e => finish('没下成 ' + e.message));
  } catch (e) {
    console.warn('着色器没有先编', e.message);
    PW = null;
  }
}

export async function front({ r, tier, ui, bar, size, cold = 0, speed = 1, sound = true }) {
  if (failure) throw failure;
  const [THREE, IN, { titleCam }, { makePost }] = await Promise.all([import('three'), import('./intro.js'), import('./title_pose.js'), import('./post.js')]); const asp = () => { const [w, h] = size(); return w / h; };
  // 小场景：只有古堡。灯不亮（古堡的光都在自己的着色器里），只是数目和大厅一样，搬过去时着色器才认得
  const F = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, asp(), 0.08, 260); for (let i = 0; i < 2; i++) { const l = new THREE.DirectionalLight(0xffffff, 0); l.castShadow = true; l.shadow.autoUpdate = l.shadow.needsUpdate = false; F.add(l); }
  let free = null; hold = new Promise(f => free = () => { hold = free = null; f(); }); const gl = r.getContext(), fence = () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return { done() { if (!f || !gl.isSync(f)) return true; const k = gl.clientWaitSync(f, 0, 0); if (k === gl.TIMEOUT_EXPIRED) return false; gl.deleteSync(f); return true; } }; };
  F.fog = new THREE.Fog('#0a0f1c', 45, 260); /* 古堡不吃雾；可是大厅有雾，这里没有，搬过去时着色器会当成另一种，全部重编一遍（卡 0.3 秒） */ F.background = new THREE.Color('#05070c'); let post = makePost(r, { scene: F, tier }), I = null, mode = 'load', t = 0, t0 = 0, rate = .75, last = 0, draw = () => r.render(F, cam), eye = cam, live = true, ended = null, w = 0, mainP = 0, step = 0, warmed = 0, more = null; const wait = [], px = new Uint8Array(4);
  const api = { primed: () => PW?.done, get quick() { return !!PW?.end && !!globalThis.__PRIME?.n; }, audio: null, direct: false, skipped: false, get t() { return t; }, get mode() { return mode; }, log: [] }, log = k => { api.log.push([k, Math.round(performance.now())]); performance.mark('大门 ' + k); };
  // 进度条：一半看真的下了多少字节，剩下的看古堡搭到哪、大厅搭到哪、着色器编了几成
  const to = bar.to; bar.to = p => { mainP = Math.max(mainP, p); if (p > 0.5) { w = clamp((p - 0.5) / 0.45); } if (mode === 'load') show(); }; const show = () => { const b = P.all ? clamp(P.done / P.all) : 0, v = 0.5 * b + 0.15 * step + 0.15 * clamp(mainP / 0.5) + 0.2 * Math.max(w, warmed); to(v, Math.min(0.985, v + 0.05)); }, id = setInterval(show, 80);
  const loop = n => {
    if (!live) return; requestAnimationFrame(loop); const d = clamp((n - last) / 1000, 0, 0.05); last = n;
    if (api.direct || mode === 'gate' || mode === 'joined' && !api.go) I.idle((n - t0) / 1000, eye); else {
      // 门后搭好就能穿过去。大厅万一没好，让老鼠在酒坛后面多躲一会儿，别让它一直推门。
      rate += ((earlyDoor || mode === 'joined' ? 1 : .75) - rate) * Math.min(1, d * 6); if (mode !== 'joined') { const t1 = Math.min(alleyReady ? I.still : I.hold, t + d * rate); I.wait(d * rate - (t1 - t)); t = t1; } else t += d * rate;
      I.update(t, eye); api.audio?.intro(t, I.cues, eye); }
    draw(); if (mainP > 0.955 && mode !== 'joined') gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); /* 大厅正在量速度：古堡这格先画完，别算进去 */ if (wait.length) setTimeout(wait.shift()); /* 一格只放一件活：编两种就要停两下。用 setTimeout：等这一格显示出来再接着干，接在同一格里大厅会闪出来一下 */ if (mode === 'joined' && api.go) {
      live = false; removeEventListener('keydown', skipKey);
      try { localStorage.setItem('feast.opened', '1'); } catch { /* 无存储时仍能进门 */ }
      ended();
    }
  };
  api.rest = () => failure || mode === 'load' ? sleep() : new Promise(f => { wait.push(f); setTimeout(f, 400); }); // 标签页切到后台时没有画面，别卡死
  api.pushed = new Promise(f => ended = f); const onSize = () => { if (mode === 'joined') return; const [w1, h1] = size(); r.setSize(w1, h1, false); cam.aspect = w1 / h1; cam.updateProjectionMatrix(); }; addEventListener('resize', onSize);
  // 大厅还没好就按了跳过：加载页接回来，进度照真的走，好了直接到开始页
  let sid = 0;
  const skip = () => {
    if (api.skipped || !api.go || !live) return;
    api.skipped = true;
    if (mode === 'joined') return;
    const update = () => ui.load(Math.min(0.99, 0.5 * clamp(mainP / 0.5) + 0.5 * w));
    update(); sid = setInterval(update, 80);
  };
  const skipKey = e => { if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) skip(); };
  // 古堡和主场景并行。哪一边失败都要放开拆包、渲染间隙和推门的等待。
  abortFront = () => {
    live = false; mode = 'failed'; globalThis.__GATE = 0;
    clearInterval(id); clearInterval(sid); free?.(); hush(false);
    removeEventListener('resize', onSize); removeEventListener('keydown', skipKey);
    for (const resume of wait.splice(0)) resume();
    bar.end(); ui.gate(null); ended();
  };
  // 巷子两次绘制共用大厅的反光图。换场景时不要换着色器，也别突然改变鼠毛的亮度。
  api.reflections = map => { F.environment = map; F.environmentIntensity = .44; };
  let earlyDoor = false, alleyReady = false;
  // 随首景预取风铃、跳跃和湿脚步。远处大厅的声音留到第一眼之后。
  const audio = sound && import('./audio.js').then(({ createAudio }) => {
    const a = api.audio = createAudio(undefined, { opening: true, tail: tier === 'low' ? 1.4 : 2.4 });
    a.mute(ui.muted); a.preload(true);
    return a;
  }).catch(e => console.warn('声音没打开', e.message));
  const ready = (async () => {
    I = await IN.makeIntro(F, r, tier, { speed, cam: { ...titleCam(asp()) }, solo: true, load: async u => (await early(u)) || fetchBytes(u, {priority:'high'}), step: k => { step = k; if (k >= 0.30) hush(true); /* 古堡自己要用显卡了：先编的那边让一让 */ if (k >= 0.3) free?.(); show(); } });
    if (failure) throw failure;
    free?.(); log('古堡好了'); hush(false); step = 1; show();
    if (audio) try { const a = await audio; a?.preload(); a?.unlock(); } catch (e) { console.warn('声音没打开', e.message); }
    earlyDoor = true; rate = 1;
    clearInterval(id); bar.end(); mode = 'gate'; t0 = last = performance.now(); globalThis.__GATE = 1; requestAnimationFrame(loop); await new Promise(f => wait.unshift(f)); log('外景出画');
    if (failure) throw failure;
    dismissBoot();
    more = I.more(api.rest, pausePrime).finally(() => hush(false)).then(() => { alleyReady = true; log('巷子编好了'); });
    more.catch(failBoot);
    const again = returning();
    if (!again) {
      // 用门口等候的时间编译和上传。热缓存不必等满。开始时间按本次导航算。
      const limit = tier === 'low' ? 3160 : 5040;
      const since = performance.now();
      if (since < limit) {
        ui.serving(0);
        await new Promise(resolve => {
          const advance = () => {
            const p = (performance.now() - since) / (limit - since);
            if (p >= 1 || failure || alleyReady && (!PW || PW.end)) return resolve();
            ui.serving(Math.min(.99, p));
            requestAnimationFrame(advance);
          };
          advance();
        });
        ui.serving(1);
      }
    }
    if (failure) throw failure;
    log('能推门');
    ui.gate(choice => {
      if (api.go || failure) return;
      api.audio?.preload(); api.audio?.unlock();
      api.go = true; api.direct = choice === 'direct';
      if (mode === 'gate') mode = 'go';
      log('推门');
      if (api.direct) skip();
      else { ui.skip?.(true, true); addEventListener('keydown', skipKey); }
    }, { returning: again });
    ui.on('skip', skip);
  })();
  ready.catch(failBoot);
  // 大厅的架子一搭好就调：显卡这时候闲着，趁加载条还在，一样一样先编起来（主线程照常往下搭）。和 post.js 画主场景用一样的画布格式，编好的才认得
  const E = { by: new Set(), L: [], ok: new Set(), i: 0, k: 0, on: false }; // 可以调几次：后来搭好的（老鼠、猫）接在后面排
  api.early = async (scene, cam0) => {
    if (PW) return; /* 有先编的那条线程，就不用在这里排队 */ const c = cam0.clone(), { by, L, ok } = E, Q = []; c.layers.set(31); scene.traverse(o => { if (o.isLight) o.layers.enable(31); /* 灯也要在这一层，不然编出来的是没有灯的 */ if (!(o.isMesh || o.isPoints || o.isSprite) || !o.material || !o.visible) return; const k = [].concat(o.material).map(m => m.uuid).join() + (o.isInstancedMesh ? 'i' : '') + (o.isSkinnedMesh ? 's' : '') + (o.receiveShadow ? 'r' : '') + (o.instanceColor ? 'c' : ''); if (!by.has(k)) { by.add(k); L.push(o); } }); if (E.on) return; E.on = true; let tb = performance.now();
    while (mode === 'load' && E.k < L.length) {
      while (E.i < L.length && E.i - E.k < 40) { const o = L[E.i++]; r.compileAsync(o, c, scene).then(() => ok.add(o), () => ok.add(o)); if (performance.now() - tb > 14) { await sleep(); tb = performance.now(); } } while (Q.length && Q[0].done()) Q.shift();
      const o = L[E.k]; if (!ok.has(o) || Q.length > 24 || !step || step < 1) { await sleep(6); tb = performance.now(); continue; } E.k++; const T = post?.T()?.main || null, cull = o.frustumCulled, au = r.shadowMap.autoUpdate, tgt = r.getRenderTarget(); o.layers.enable(31); o.frustumCulled = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(T); r.render(scene, c); r.setRenderTarget(tgt); r.shadowMap.autoUpdate = au; o.frustumCulled = cull; o.layers.disable(31); Q.push(fence()); warmed = 0.8 * E.k / L.length; if (performance.now() - tb > 14) { await sleep(); tb = performance.now(); }
    }
    E.on = false; log('先编了 ' + E.k + ' / ' + L.length);
  };
  api.join = async o => {
    mainP = 1; // 大厅全好了：不量速度的时候（网址里写了 tier）进度到不了头，别让大门白等
    await ready; await more; if (failure) throw failure; I.join(o.scene, o.cam); eye = o.cam; for (const x of post.T() ? Object.values(post.T()).flat() : []) { x.depthTexture?.dispose(); x.dispose(); } post.off = true; post = null; removeEventListener('resize', onSize); draw = o.draw; mode = 'joined'; clearInterval(sid); if (sid) ui.load(1); globalThis.__GATE = 0; log('大厅好了'); return I;
  };
  return api;
}
