// 着色器先编（任务单 28-M）。在另一个线程里跑，用自己的小画布，不碰游戏那张画布，也不占主线程。
// 网页一开、模型还在下的时候，显卡是闲着的：把最重的几十种着色器先编掉。显卡程序认得一模一样的源码，正式用时直接拿现成的（约 100 毫秒 → 十几毫秒）。
// 源码在 data/prime_high.json / prime_low.json，由 tools/m_prime.mjs 从真页面里抄出来。改了着色器以后要重抄；忘了重抄也只是慢一点，画面不会错。
// 文件格式：lines 是不重复的行；list 里每种 { v, f }（顶点、片元：[起始行, 几行, …]），b 混合方式，m 颜色遮罩，d 写不写深度，c 画布（0 = 屏幕，1 = 后期那张 4 倍抗锯齿的半浮点图）
const birth = performance.timeOrigin;
const cv = new OffscreenCanvas(8, 8);
let hold = false, wake = null, drawing = false, reply = false;
function acknowledge() {
  if (!reply || drawing) return;
  reply = false;
  postMessage({ safe: 1 });
}
onmessage = ({ data }) => {
  if (data.hold !== undefined) {
    hold = data.hold;
    reply = hold && data.reply;
    if (!hold) wake?.();
    else acknowledge();
  } else if (data.buf) go(data).catch(x => {
    postMessage({ end: 1, n: 0, err: String(x?.message || x) });
    close();
  });
};
const SAM = new Set([0x8B5E, 0x8B5F, 0x8B60, 0x8B62, 0x8DC1, 0x8DC4, 0x8DC5, 0x8DCA, 0x8DCB, 0x8DCC, 0x8DCF, 0x8DD2, 0x8DD3, 0x8DD4, 0x8DD7]); // 各种贴图类型
async function go({ buf, cold, low, zero }) {
  postMessage({timing:'收到清单'});
  const J = JSON.parse(new TextDecoder().decode(buf)), gl = cv.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: low, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('没有画布'); const par = gl.getExtension('KHR_parallel_shader_compile'); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
  postMessage({timing:'开始'});
  const text = r => { let s = ''; for (let i = 0; i < r.length; i += 2) for (let k = r[i], e = k + r[i + 1]; k < e; k++) { const l = J.lines[k]; if (l.includes('KKKK')) { if (cold) s += l.replace('KKKK', cold) + '\n'; } else s += l + '\n'; } return s.slice(0, -1); };
  // 门口和巷子按镜头顺序。其余按代价，最后扫一遍小程序。
  const ready = J.list.findIndex(p => p.n === 'mouse') + 2;
  const start = J.list.splice(0, Math.max(0, ready));
  const rest = J.list;
  // 巷子第一次绘制紧接桥头。生成清单时如果驱动刚缓存了砖墙，测到的耗时会低到 1 ms。
  const door = J.lines.findIndex(l => l.includes('uniform') && l.includes('uDoor'));
  const alley = p => p.f.some((k, i) => !(i & 1) && k <= door && door < k + p.f[i + 1]);
  // 低档冷开，猫毛与带法线贴图的釉面会比抄表那次多用三四十毫秒。
  // 让它们在等候时先画，桥上只剩较轻的几笔。
  const heavy = new Set();
  if (low) for (const p of rest) if (p.t >= 80) {
    const f = text(p.f);
    const header = f.slice(0, f.indexOf('#define USE_SHADOWMAP'));
    if (/uPawLo|uEar, uWarm|uThinSurface|uRim/.test(f) ||
        header.includes('MeshPhysicalMaterial') && header.includes('#define USE_NORMALMAP')) heavy.add(p);
  }
  const weight = p => alley(p) ? 1000 : heavy.has(p) ? p.t + 40 : p.t >= 40 ? p.t : 0;
  rest.sort((a,b) => weight(b) - weight(a));
  J.list = [...start, ...rest].filter(p => alley(p) || p.shadow || p.t >= 14 || p.n === 'mouse');
  // 不在第一笔之前一次性把整份清单塞进驱动。每次只让后面几种排队。
  const make = p => { const g = gl.createProgram(), src = [text(p.v), text(p.f)], S = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((t, i) => { const s = gl.createShader(t); gl.shaderSource(s, src[i]); gl.compileShader(s); gl.attachShader(g, s); return s; }); return { p, g, S }; };
  const P = [];
  // 一笔完成后留机会接收暂停消息，不累计定时器的最短等待。
  const tick = new MessageChannel();
  const yieldWorker = () => new Promise(ok => {
    tick.port1.onmessage = () => ok();
    tick.port2.postMessage(null);
  });
  const link = to => {
    while (P.length < Math.min(J.list.length, to)) {
      const row = make(J.list[P.length]);
      gl.linkProgram(row.g);
      P.push(row);
    }
  };
  // 后期那张图：和 post.js 一样的格式
  const fb = gl.createFramebuffer(); if (!low) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); for (const [f, a] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, 8, 8); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, b); } }
  // 阴影图和桥面倒影都不做多重采样，颜色附件各用各的格式。
  function target(color) {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (const [format, attachment] of [[color, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, 8, 8);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, rb);
    }
    return f;
  }
  const inset = target(gl.RGBA8), mirror = target(gl.RGBA16F);
  gl.viewport(0, 0, 8, 8); gl.enable(gl.DEPTH_TEST); const T = []; let n = 0;
  for (let i = 0; i < J.list.length; i++) {
    if (low && i === 21) postMessage({ heavy: true });
    const t0 = performance.now();
    // 第一轮先送到第一份餐具程序。让它在鼠和门口准备时并行链接。
    link(Math.max(10, i + 4));
    const { p, g, S } = P[i];
    if (par) while (!gl.getProgramParameter(g, par.COMPLETION_STATUS_KHR)) {
      if (gl.isContextLost()) throw new Error('预热失去画布');
      await new Promise(f => setTimeout(f, 3));
    }
    await yieldWorker();
    while (hold) await new Promise(f => wake = f);
    if (!gl.getProgramParameter(g, gl.LINK_STATUS)) { T.push([p.n, -1]); continue; }
    gl.useProgram(g); // 不同种的贴图不能指着同一个槽，不然这一笔画不出来
    const kind = new Map(); for (let i = 0, k = gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS); i < k; i++) { const a = gl.getActiveUniform(g, i); if (!SAM.has(a.type)) continue; if (!kind.has(a.type)) kind.set(a.type, kind.size); gl.uniform1iv(gl.getUniformLocation(g, a.name), new Int32Array(a.size).fill(kind.get(a.type))); }
    if (p.b) { gl.enable(gl.BLEND); gl.blendFuncSeparate(p.b[0], p.b[1], p.b[2], p.b[3]); gl.blendEquation(p.b[4]); } else gl.disable(gl.BLEND); gl.colorMask(...p.m); gl.depthMask(!!p.d); gl.bindFramebuffer(gl.FRAMEBUFFER, p.别的画布 === 'T36064' ? (String(p.n).startsWith('outside') ? mirror : inset) : p.c && !low ? fb : null);
    drawing = true;
    const t1 = performance.now(); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 只等这笔命令走完，不读回像素，给同进程的开场画面留时间。
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) throw new Error('预热中断');
    gl.flush();
    await yieldWorker();
    for (;;) {
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('预热中断');
      if (status !== gl.TIMEOUT_EXPIRED) break;
      await new Promise(f => setTimeout(f, 3));
    }
    gl.deleteSync(fence);
    drawing = false;
    acknowledge();
    const er = gl.getError(); n++; T.push([p.n, Math.round(performance.now() - t1), Math.round(t1 - t0), er, Math.round(performance.timeOrigin + t1 - zero)]); S.forEach(s => gl.deleteShader(s));
    // 低档靠近推门时，每次大程序画完留约两帧，把积压的桥面画面送出去。
    if (low && p.t >= 80 && performance.timeOrigin + t1 - zero > 2800) {
      await new Promise(ok => setTimeout(ok, 32));
    }
  }
  postMessage({ end: 1, n, T, start: birth - zero }); await new Promise(f => setTimeout(f, 20000)); gl.getExtension('WEBGL_lose_context')?.loseContext(); close(); // 过一会儿再丢：正式的那份还没拿到手，别让显卡先清掉
}
