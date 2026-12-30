// 把所有东西串起来。网址参数：tier=high|low 画质；seed=数字；skip=1 不放开场和开始页，直接玩；still=1 不自己走（给检查脚本用）；w、h 固定画布；bot=clean 自动玩；ui=0 不出字；manual=1 时间不自己走，由检查脚本叫 S.adv(秒)；real=hall,cats… 换上真的模块
import * as THREE from 'three';
import { real } from './config.js';
import { patchLights, Lights, GAZE } from './shadows.js';
import { buildStage, stageDuringIntro } from './stage.js';
import { inflate, unpack } from './world.js';
import { titleCam } from './title_pose.js';
import { failBoot, dismissBoot, fetchBytes, pausePrime } from './pre.js';
import { makeLoot } from './loot.js';
import { makeHop } from './reactions.js';
import { LAYOUT_KEY, TITLE_CAT, START, RICE, GOAL } from './layout.js'; import { Banner, SHOW, Coach } from './banner.js'; import { makeSee } from './seethru.js'; import { alertOf } from './cats.js'; import { pick as hintOf } from './hints.js';
import { Game, DT, SPARE_T, WIN, helpOf } from './game.js';
import { KEY } from './mouse.js';
import { MouseView } from './view_mouse.js';
import { TrapsView } from './view_traps.js';
import { Cam, tight, seen } from './cam.js';
import { makeReturnHUD } from './escape_hud.js';
import { finishCam } from './view_baskets.js';
const q = new URLSearchParams(location.search), num = (k, d) => q.has(k) ? +q.get(k) : d, r4 = v => Math.round(v * 1e4) / 1e4, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ease = t => { t = clamp(t); return t * t * (3 - 2 * t); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const roundTrip=!q.has('escape'), escapeRun=true;
const directEscape=escapeRun && !roundTrip;
const prefix=roundTrip?'feast.trip.':directEscape?'feast.escape.':'feast.';
const still = q.has('still'), store = { get(k, d) { try { return JSON.parse(localStorage.getItem(prefix + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(prefix + k, JSON.stringify(v)); } catch { } } };


// ———— 教人玩：世界里亮一圈。桌布上一个金圈往外荡，上面一截淡淡的光柱，隔着碗也隐约看得见 ————
function makeRing(scene) {
  const U = { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Color(1, 0.72, 0.28) } }, V = 'varying vec2 u; varying float f; void main(){ u = uv; vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(dot(normalize(normalMatrix * normal), normalize(p.xyz))); gl_Position = projectionMatrix * p; }' /* f：光柱两边淡掉，不像一只箱子 */, end = '\n#include <colorspace_fragment>\n}';
  const flat = 'uniform float t, k; uniform vec3 c; varying vec2 u; void main(){ float d = length(u - .5) * 2., p = fract(t * .85), r = smoothstep(.03, 0., abs(d - .56) - .012), a = r * .95 + .6 * (1. - p) * smoothstep(.05, 0., abs(d - .56 - p * .4)) + .16 * smoothstep(.2, .56, d) * step(d, .56); gl_FragColor = vec4(mix(c, vec3(1., .93, .72), r * .35), min(a, 1.) * k);', tall = 'uniform float t, k; uniform vec3 c; varying vec2 u; varying float f; void main(){ float a = pow(1. - u.y, 2.) * f * f * (.34 + .06 * sin(t * 5.)); gl_FragColor = vec4(c, a * k);';
  const mat = (f, o, x = {}) => new THREE.ShaderMaterial({ uniforms: { ...U, ...x }, vertexShader: V, fragmentShader: f + end, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o }), g = new THREE.Group(), disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), k2 = { value: 0 };
  for (const [geo, m, y, n] of [[disc, mat(flat, {}), 0.03, 6], [disc, mat(flat, { depthTest: false }, { k: k2 }), 0.03, 5], [new THREE.CylinderGeometry(0.6, 0.56, 1.3, 40, 1, true), mat(tall, { blending: THREE.AdditiveBlending }), 0.66, 6]]) { const o = new THREE.Mesh(geo, m); o.position.y = y; o.renderOrder = n; o.name = 'ring'; g.add(o); } g.visible = false; scene.add(g);
  return { g, step(dt, at, color) { U.t.value += dt; U.k.value += ((at ? 1 : 0) - U.k.value) * (1 - Math.exp(-dt * (at ? 9 : 6))); k2.value = U.k.value * 0.3; if (at) { g.position.set(...at); U.c.value.setRGB(...color); } g.visible = U.k.value > 0.01; } };
}
// 新事件的声音（audio.js 的写法）：都用现成的声音换个调、放轻
const SAY = {
  steal: () => [['flag', { vol: .54, rate: 1.46 }]], throw: () => [['whoosh', { vol: .77, rate: 1.42 }]],
  bank: () => [['step_wood', { vol: 1 }], ['flag', { vol: .85, delay: .13 }]],
  heal: () => [['squeak', { vol: .9, delay: .25 }], ['flag', { vol: .8, rate: 1.5, delay: .36 }]],
  spill: () => [['step_food', {vol: 1.1, delay: .3}]], munch: () => [
    ['step_food', {key:'bite', here:false, vol:1.13, rate:1.12, len:.12}],
    ['bubble', {key:'lip', here:false, vol:.85, rate:1.42, len:.13, delay:.06}],
    ['step_food', {key:'chew', here:false, vol:1.05, rate:.77, len:.18, delay:.21}],
    ['gulp', {here:false, vol:.58, rate:1.33, len:.36, delay:.37}]
  ],
  tip_ok: () => [['flag', { vol: .5, rate: 1.25, here: false }]], // 躲成了：轻轻「叮」一声
  close: () => [['whoosh', { vol: .8, rate: 1.55, here: false }], ['squeak', { vol: 1.3, rate: 1.2, delay: .05, here: false }]], // 擦着边躲过
  warn: e => [['!duck', { to: .3, hold: .5, back: .8 }], ['eye_open', { vol: .8 }], ['meow', { vol: .8, delay: .12, len: .3, rate: e.x > 0 ? 1.3 : 1.12 }]], // 第一次只瞪你一眼
  duck: () => [['squeak', { vol: .45, rate: .8 }]], // 蹲下：很轻一声
  hurt: e => e.y < -.5 ? [['fall', { len: .47 }], ['cup_off', { delay: .6, vol: .8, rate: .8 }]] : [['squeak', { vol: 1.5, rate: .85, delay: .1, here: false }], ['cup_off', { delay: .12, vol: .8, rate: .8, here: false }]], // 掉一条命：小鼠头碎了，不放「输了」那一声
  back: () => [['cup_on', { vol: .7, rate: 1.5, here: false }], ['squeak', { vol: .9, rate: 1.2, delay: .22 }]], // 接着跑
  trap_click: () => [['cup_off', { vol: .7, rate: 1.9 }]], skid: () => [['slide', { vol: .5, rate: 1.5, len: .24 }]], runstart: () => [], ledge: () => [['land', { vol: .6, rate: 1.3 }], ['squeak', { vol: .8 }]], teeter: () => [['squeak', { vol: 1.1, rate: 1.3 }]],
};
// 只存收场的姿态。模型、贴图、灯光都借现场那一份，不留像素、输入记录或上一局的 Game。
// 取图和复原用同一套读写，不跑任何一步动画或规则。猫的骨头不在场景树里，要单独记世界矩阵。
function savePose({ scene, mv, cv, tv, fx, lights, post, stage, cam, g }) {
  const ops = [], seen = new Set();
  const copy = v => { const a = v.clone(); ops.push(() => v.copy(a)); };
  const value = (o, k) => { const a = o[k]; ops.push(() => { o[k] = a; }); };
  const array = (a, attr) => {
    if (seen.has(a)) return;
    seen.add(a);
    const b = a.slice();
    ops.push(() => { a.set(b); if (attr) { attr.clearUpdateRanges(); attr.needsUpdate = true; } });
  };
  const uniforms = U => {
    for (const [k, u] of Object.entries(U || {})) {
      if (seen.has(u) || k === 'uLow') continue;
      seen.add(u);
      const v = u.value;
      if (typeof v === 'number') value(u, 'value');
      else if (v?.isVector2 || v?.isVector3 || v?.isVector4 || v?.isColor || v?.isMatrix3 || v?.isMatrix4) copy(v);
    }
  };
  function visit(o) {
    if (!o || o === tv.flags || o === tv.bestO) return;
    if (o.name !== 'cat_fur') value(o, 'visible'); // 取图前可能已降档，别把收掉的毛层放回来
    value(o, 'matrixAutoUpdate');
    if (o.matrixAutoUpdate) { copy(o.position); copy(o.quaternion); copy(o.scale); }
    else copy(o.matrix);
    if (o.instanceMatrix) array(o.instanceMatrix.array, o.instanceMatrix);
    for (const a of Object.values(o.geometry?.attributes || {})) {
      if (a.usage === THREE.DynamicDrawUsage || o === tv.rib || o === tv.embers || o === mv.wisp) array(a.array, a);
    }
    if (o.isSprite) value(o.material, 'opacity');
    uniforms(o.material?.uniforms);
    if (o === tv.rib) { value(o.geometry.drawRange, 'start'); value(o.geometry.drawRange, 'count'); }
    for (const c of o.children) visit(c);
  }
  visit(mv.o); visit(mv.wisp); visit(tv.root);
  copy(mv.mesh.material.emissive); value(mv.mesh.material, 'emissiveIntensity'); uniforms(mv.U);
  for (const v of Object.values(cv.cats)) {
    visit(v.g); copy(v.hm); value(v.arm3.paw, 'receiveShadow');
    for (const b of v.rig.b) copy(b.matrixWorld);
    for (const U of [v.F, v.MO.U, v.whisk.U, v.arm3.U, ...v.eyes.map(e => e.U)]) uniforms(U);
  }
  for (const o of [cv.stars, scene.getObjectByName('cat_seat_shade'), ...Object.values(cv.spots), ...Object.values(cv.shades), fx.air, fx.bits, fx.dots]) visit(o);
  if (stage.grains) value(stage.grains, 'visible');
  array(GAZE.U); array(GAZE.P);
  const d = lights.dyn, width = d.shadow.camera.right, time = g.t, camera = cam.clone();
  copy(d.position); copy(d.target.position); copy(d.color); value(post, 'mouse');
  return { camera, apply() {
    for (const f of ops) f();
    lights.wide(width); stage.sway?.(time, camera); stage.soup?.pose(time, camera);
  } };
}

// 失手机位跟着实际模型走。夹尾拍侧面，落盖从露脚的一边取，汤花和麻球把落点留在画面里。
// 不移动桌上的东西。仍然用游戏自己的镜头碰撞和视线检查，逼仄处换一边或抬高。
function frameLoss(camera, { g, mv, tv, cv }) {
  const o = g.over, kind = o.kind, p = mv.o.position, aim = p.clone(), lens = camera.position;
  const portrait = camera.aspect < 1, yaw = Math.atan2(lens.x - p.x, lens.z - p.z);
  let span, angle = yaw, pitch = .30, dist = 2.1;
  if (kind === 'fall') {
    span = o.cat ? 3.12 : 1.75;
    aim.y += o.cat ? .20 : .19;
  } else {
    if (kind === 'trap') {
      angle = (o.trap.yaw || 0) + 1.98; pitch = .40; dist = 1.73; span = 1.42;
      aim.lerp(new THREE.Vector3(o.trap.x, .12, o.trap.z), .38); aim.y += .20;
    } else if (kind === 'basket') {
      angle = Math.atan2(p.x - o.lid.x, p.z - o.lid.z) + .69; span = 1.38; dist = 1.67; pitch = .54;
      aim.lerp(new THREE.Vector3(o.lid.x, .40, o.lid.z), .24);
    } else if (kind === 'soup') {
      angle = mv.o.rotation.y; pitch = .34; span = 1.34; aim.y += .36;
    } else if (kind === 'ball') {
      aim.lerp(tv.ball.position, .64); angle = .28; dist = 2.65; pitch = .15; span = 2.28;
    } else {
      // 从桌内侧拍爪子刚抬起的这一刻，留出下沿给压扁的小鼠。
      const paw = cv.cats[o.cat]?.pawW, cat = g.cats.find(c => c.id === o.cat);
      if (paw) aim.lerp(paw, .24);
      aim.y = p.y + (portrait ? .28 : .36); pitch = .51; span = portrait ? 1.77 : 2.08; dist = portrait ? 2.65 : 3.35;
      if (cat) angle = -cat.side * 1.75;
    }
    const steps = kind === 'trap' ? [0, 2.32, .52, 1.8, -.44, 2.75, 1.05] : [0, -.50, .5, -1, 1, -1.5, 1.5];
    const test = new THREE.Vector3();
    search: for (const up of [pitch, .75, 1.1]) for (const step of steps) {
      const a = angle + step, c = Math.cos(up);
      test.set(Math.sin(a) * c, Math.sin(up), Math.cos(a) * c).multiplyScalar(dist).add(aim);
      const { x, y, z } = test;
      if (!tight(g, x, y, z, .19) && seen(g, x, y, z, p.x, p.y, p.z) >= .72 &&
          g.world.see(x, y, z, mv.face.x, mv.face.y, mv.face.z, .25)) {
        lens.copy(test); break search;
      }
    }
  }
  const distance = lens.distanceTo(aim);
  const height = portrait ? span * .88 / camera.aspect : span;
  camera.fov = 360 / Math.PI * Math.atan(.5 * height / distance);
  camera.up.set(0, 1, 0); camera.lookAt(aim); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  return distance;
}

// 先把现场另记一下，重画照片后立即恢复。用结局当时的宽高比，旋转手机后取图也不拉伸。
function capturePose(S, shot, tier, guide) {
  const { r, scene, lights, mv, tv } = S, c = r.domElement, w = c.width, h = c.height;
  const img = document.createElement('canvas'), a = shot.camera.aspect, size = tier === 'low' ? 960 : 1920;
  img.width = Math.round(size * Math.min(1, a)); img.height = Math.round(size * Math.min(1, 1 / a));
  const resize = w !== img.width || h !== img.height;
  const live = savePose(S), hide = [guide, tv.flags, tv.bestO, mv.wisp].filter(Boolean).map(o => [o, o.visible]);
  try {
    if (resize) r.setSize(img.width, img.height, false);
    for (const [o] of hide) o.visible = false;
    shot.apply();
    // 成片去掉抢镜的倒扣杯（接触影跟随杯的位置）和警报红光，游戏里的摆设和提示照旧。
    if (shot.kind === 'win') {
      tv.cup.visible = false; tv.cup.position.set(0, 10, 0);
    } else if (shot.kind === 'cat') {
      GAZE.U[3] = GAZE.U[15] = 0;
      lights.paw(0, 0, 0);
      for (const o of [...Object.values(S.cv.spots), ...Object.values(S.cv.shades)]) o.visible = false;
    }
    if (shot.distance) S.post.near(shot.distance);
    lights.before(scene, shot.camera); r.render(scene, shot.camera);
    img.getContext('2d').drawImage(c, 0, 0);
    return img;
  } finally {
    if (resize) r.setSize(w, h, false);
    live.apply();
    for (const [o, visible] of hide) o.visible = visible;
    lights.before(scene, S.cam); r.render(scene, S.cam);
  }
}

const M = window.__M = [], mark = n => M.push([n, Math.round(performance.now())]); // 加载每一步到几毫秒（检查用）
async function boot() {
  mark('开始');
  const phone = matchMedia('(pointer:coarse)').matches, perfOn = real('perf') && !still, { startTier, measure, pick, makePerf } = await import('./perf.js'); let tier = q.get('tier') || startTier({ phone }), scale = 1; const canvas = document.getElementById('c'), cut = document.getElementById('cut');
  const { makeUI } = await import('./ui.js'), ui = makeUI(document.getElementById('ui')); if (num('ui', 1) === 0) document.getElementById('ui').style.display = 'none';
  // 进度条：每一段给一个终点和一个「最多先走到哪」。没有新消息时也慢慢往前爬，不会停在一个数上
  let front = null; /* 28-M：大门先开，大厅在后面接着搭，见 pre.js */ const bar = (() => { let v = 0, to = 0, cap = 0.1, last = performance.now(); const go = () => { const n = performance.now(), dt = Math.max(0, Math.min(0.5, (n - last) / 1000)); last = n; v = Math.min(0.995, Math.max(v, Math.min(cap, Math.max(v + (to - v) * (1 - Math.exp(-dt * 5)), v + 0.03 * dt * (1 + 3 * Math.max(0, cap - v)))))); ui.load(v); }, id = setInterval(go, 40); go(); return { to(p, c = p + 0.1) { to = Math.max(to, p); cap = Math.max(cap, c); go(); }, end() { clearInterval(id); ui.load(1); if (!front) dismissBoot(); } }; })(), rest = ms => front && !ms ? front.rest() : new Promise(f => setTimeout(f, ms || 0));
  if (q.has('cold')) { const k = globalThis.__COLD ||= Math.random().toFixed(6), C = THREE.ShaderChunk; C.opaque_fragment += `\ngl_FragColor.r += 1e-8 * ${k};`; C.project_vertex += `\ngl_Position.x += 1e-9 * ${k};`; } // 检查用：让显卡认不出编译过的着色器，量「第一次打开」要多久
  if (!q.has('nouber')) (await import('./uber.js')).uber({ cc: tier !== 'low' }); /* 着色器合成几种，见 uber.js；?nouber=1 不合，检查画面有没有变时用 */ patchLights(); const fixed = q.has('w'), dpr = Math.min(devicePixelRatio, tier === 'low' ? 1.25 : 1.5), size = () => fixed ? [num('w'), num('h', 720)] : [Math.round(innerWidth * dpr * scale), Math.round(innerHeight * dpr * scale)];
  const format = { antialias: tier === 'low', preserveDrawingBuffer: still, powerPreference: 'high-performance' };
  const { guard, awaitDisplay } = await import('./lost.js');
  await awaitDisplay(canvas, format);
  guard(canvas);
  // 首次查询设备能力和生成反光图有同步读回。避开后台的首次绘制。
  const resumePrime = await pausePrime();
  const r = new THREE.WebGLRenderer({ canvas, ...format }); r.setPixelRatio(1); r.setSize(...size(), false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
  if (!directEscape && real('intro') && !still && ui.gate && !['skip', 'auto', 'bot'].some(k => q.has(k))) front = await (await import('./pre.js')).front({ r, tier, ui, bar, size, speed: num('introspeed', 1), sound: real('audio') });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, size()[0] / size()[1], 0.08, 260), A = await import('./assets.js'), bakeP = fetchBytes(new URL('../data/world.bin', import.meta.url)).then(inflate).then(unpack);
  bakeP.catch(failBoot); // 并行等模型时先接住高度图错误，下面仍等同一个结果
  const hallKit = await import('./hall.js');
  const reflections = front ? hallKit.hallReflections(r) : null;
  if (reflections) front.reflections(reflections.texture);
  resumePrime?.();
  // 猫毛的三维噪声两只共用，趁桌面模型还在传输时就算好，不挤进搭猫的那一帧。
  if (front) (await import('./view_cats_arm.js')).furTex();
  await A.loadAssets(tier, p => bar.to(p * 0.25, 0.3), ['food', 'table']); const bake = await bakeP; if (bake.key !== LAYOUT_KEY) throw new Error('高度图过期了，重跑 tools/bake.mjs'); mark('菜');
  const hall = await hallKit.makeHall(scene, r, tier, { bake, reflections }); bar.to(0.36, 0.42); await rest(); mark('大厅'); const stage = front ? await stageDuringIntro(rest, scene, A, tier, bake) : buildStage(scene, A, tier, bake); bar.to(0.4, 0.45); await rest(); const lights = new Lights(scene, hall.sun, r, tier === 'low' ? 1024 : 2048), late = async f => { const had = new Set(scene.children), v = await f(); for (const o of scene.children) if (!had.has(o)) lights.add(o); return v; }; bar.to(0.42, 0.5); front?.early(scene, cam); await rest(); mark('大厅和桌子');
  const mv = await late(async () => new MouseView(scene, await A.loadMouse(tier))), _1 = await rest(), tv = await late(async () => new TrapsView(scene, A, stage, lights)), _2 = await rest(), cv = await late(async () => (await import('./view_cats.js')).makeCatsView(scene, tier, {escape:escapeRun})); lights.dynM = [...new Set(lights.dynM)]; const ring = makeRing(scene), hop = makeHop(stage, cv.fire, tier); bar.to(0.48, 0.55); await rest(); mark('老鼠和猫');
  const loot = makeLoot({scene, assets:A, stage, tier, mv, cam, cv, r, ui, escape:escapeRun});
  // 猫绕到镜头后方时，投影的左右会颠倒。等它重新进入画面再换边。
  const mealEdge = new WeakMap();
  let album = store.get('menu',0) & 4095;
  let counted = false, kept = false, sharing = false;
  let checkpoint=null;
  let g, cc, seed = num('seed', escapeRun ? (Math.random()*1e9)|0 : 1), lives = store.get('lives', 0) /* 一共掉过几条命：小旗上写的数 */, runs = Math.max(0, Math.floor(+store.get('runs', lives)) || 0) /* 已动过的局数。老存档沿用原来的 runs，更早的只有 lives */, best = store.get('best', 0), far = store.get('far', null), flags = store.get('flags', []), sec = -1, lost = store.get('lost', 0) /* 连着输了几次：猫暗中放慢（game.js 的 helpOf），赢了清零 */, mem = store.get('taught', {}), told = store.get('hints', []) /* 最近三局的小提示 */, coach = new Coach(mem);
  // 猫拍下来的胳膊、探进来的头现在在哪：几节粗棍子，镜头要躲开
  const pa = new THREE.Vector3(), armsNow = () => { const L = []; for (const c of g.cats) { const v = cv.cats[c.id], a = v.arm3; if (!a?.o.visible) continue; v.g.updateWorldMatrix(true, false); const M = v.g.matrixWorld, k = M.getMaxScaleOnAxis(), n = a.C.length, P = i => pa.copy(a.C[i].p).applyMatrix4(M).toArray(); let p = P(0); for (let i = 1; i <= 6; i++) { const j = Math.round(i / 6 * (n - 1)), q = P(j); L.push([p, q, Math.max(a.C[j].r, a.C[Math.round((i - 1) / 6 * (n - 1))].r) * k + 0.2]); p = q; } const o = pa.setFromMatrixPosition(a.paw.matrix).applyMatrix4(M).toArray(); L.push([p, o, a.C[n - 1].r * k * 1.5 + 0.15]); const e = v.eyeMid(pa).applyMatrix4(M).toArray(), N = [c.side * 7.4, 1.6, c.z + c.dir], d = Math.hypot(N[0] - e[0], N[2] - e[2]) || 1, u = Math.min(1, 0.6 / d); L.push([e.map((x, i) => x + (N[i] - x) * u), N, c.id === 'orange' ? 1.75 : 1.3]); } return L; };
  // 收爪时肩颈仍会挡镜头。跟着两副骨架取世界坐标，不参与游戏碰撞。
  const catBodies = Object.values(cv.cats).map(v => ({ id: v.id, head: [], neck: [], left: [], right: [], tail: [[], [], [], []] }));
  const bodyPoints = [['head', 'head'], ['neck', 'nk1'], ['left', 'pawL'], ['right', 'pawR']], tailBones = { orange: ['tail0', 'tail2', 'tail4', 'tail6'], black: ['tail0', 'tail1', 'tail3', 'tail4'] };
  const bodiesNow = () => {
    for (const b of catBodies) {
      const v = cv.cats[b.id];
      v.g.updateWorldMatrix(true, false);
      for (const [key, bone] of bodyPoints) pa.copy(v.rig.p[v.rig.i(bone)]).applyMatrix4(v.g.matrixWorld).toArray(b[key]);
      tailBones[b.id].forEach((bone, i) => pa.copy(v.rig.p[v.rig.i(bone)]).applyMatrix4(v.g.matrixWorld).toArray(b.tail[i]));
    }
    return catBodies;
  };
  const see = makeSee(r, mv); stage.slims?.push(() => mv.slim(A.loadMouse)); // 玩到一半降到低档：老鼠连毛也换
  const S = window.S = { taste:loot.taste.info, THREE, r, scene, cam, stage, lights, mv, tv, cv, ui, bake, hall, tier, free: null,
    // 猫画在哪：平时照规则来；从开始页切进游戏那一下，从趴着的地方缩下去、跑回去，不会凭空消失
    seenCats() { const F = S.from; if (!F) return g.cats; const k = ease(F.t / 1.1); return g.cats.map((c, i) => { const f = F.c[i], o = Object.create(c); o.z = f.z + (c.z - f.z) * k; o.look = f.look * (1 - ease(F.t / 0.35)); o.dir = Math.abs(c.z - f.z) > 1 && k < 0.98 ? Math.sign(c.z - f.z) : c.dir; o.v = k < 0.98 ? (c.z - f.z) * 1.4 : c.v; o.st = o.look > 0.02 ? 'down' : 'walk'; return o; }); },
    reset(s, help = 0) { counted = kept = false; hop.clear(); S.backs = S.idleT = 0; S.hopE = 0; g = S.g = new Game(bake, s, { help, turn:!checkpoint && !directEscape && q.get('turn')==='1', escape:directEscape || !!checkpoint, trip:roundTrip && !checkpoint, bag:num('bag',0), ...checkpoint }); cc = S.cc = new Cam(g, cam.aspect); S.last = { k: 0, yaw: START.yaw, pitch: 0 }; tv.bindPlats(g.world); sec = -1; mv.step(g, DT); tv.step(g, DT); cc.step(g, START.yaw, 0, DT); return g; },
    step(inp) { if (Array.isArray(inp)) inp = { k: inp[0], yaw: inp[1], pitch: inp[2] || 0 }; g.step(inp);
      // 开门、转镜头、空按 E 或 Shift 都不算。带上第一次按键直接入场也只记一局，复活不清。
      if (!counted && S.mode === 'play' && inp.k && (g.m.speed || g.m.duck || g.m.air || g.m.cup || g.win)) {
        counted = true; runs++; store.set('runs', runs);
      }
      mv.step(g, DT); tv.step(g, DT);
      hop.step(DT, g, mv.contacts);
      cv.update(S.seenCats(), DT, cam, g, cc.desk);
      for (const p of cv.landings || []) hop.hit(p.x, p.z, 0.75, p.step ?? g.n);
      if (S.mode === 'play') S.audio?.contacts?.(g, mv, tv, cv);
      cc.fruit = g.win ? tv.center : null; cc.silkSide = tv.silkSide;
      cc.arms = armsNow(); cc.catBodies = bodiesNow(); cc.at = g.over ? mv.o.position : null; if (S.backs !== g.backs) { S.backs = g.backs; if (g.backs) S.recam(inp.yaw, inp.pitch || 0); } cc.step(g, inp.yaw, inp.pitch || 0, DT); if (S.from && (S.from.t += DT) > 1.1) S.from = null; for (; S.hopE < g.events.length; S.hopE++) { const e = g.events[S.hopE]; if (e.name === 'warn' || e.name === 'back') { const w = e.name === 'warn', P = [g.m.x, g.m.y, g.m.z]; S.fx?.emit('ring', P, w ? { r0: 1.3, r1: 0.35, life: 0.45, c: [1.5, 0.95, 0.3], a: 0.6 } : { r0: 0.15, r1: 0.9, life: 0.5, c: [1.2, 1.1, 0.8], a: 0.5 }); if (w) S.fx?.emit('ring', P, { r0: 1.3, r1: 0.35, life: 0.45, c: [1.5, 0.95, 0.3], a: 0.5, wait: 0.18 }); } /* 第一次只瞪你一眼：两圈金光往老鼠身上收 */ hop.event(e, g);
      }
      hall.update(DT); S.last = inp; },
    // 三条命用完，牌子停着等人：规则一步不走，烛火、热气、汤和猫的呼吸接着动。正在走的猫顺势站住
    idle() { S.idleT += DT; const u = Math.exp(-S.idleT / 0.22), L = S.last; cv.update(g.cats.map(c => { const o = Object.create(c); o.z = c.z + c.v * 0.22 * (1 - u); o.v = c.v * u; return o; }), DT, cam, g);
      mv.step(g, DT); hop.step(DT, g, mv.contacts); cc.step(g, L.yaw, L.pitch || 0, DT); S.fx?.step(g, DT); hall.update(DT); },
    pose() { stage.tray?.pose(g.tray); if (S.free) { if (cam.view?.enabled) cam.clearViewOffset(); const f = S.free; cam.position.set(...f.p); cam.up.set(0, 1, 0); cam.lookAt(...f.l); if (f.fov) cam.fov = f.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); } else { cc.shakeOff=ui.shakeOff; cc.apply(cam); if(g.finish)finishCam(g,cam,ui.shakeOff); } const m = g.m; lights.lean(cc.cq?.h ?? 0, g.win ? 0 : Math.min(1, cc.chase * 1.05)); lights.follow(m.x, Math.max(0, m.y), m.z); lights.wide(g.win ? 3.2 + 5.3 * ease(Math.min(1, g.win.t / 0.9)) : 3.2); let k = 0, c0 = null; for (const c of g.cats) { const power = cv.pawPower?.(c, g.over) ?? c.aimK; if (power > k) { k = power; c0 = c; } } lights.paw(c0 ? (c0.swipe || c0.hit).x : 0, c0 ? (c0.swipe || c0.hit).z : 0, k, c0 ? c0.side : 0); tv.pose(g, g.t + S.idleT, cam); loot.pose(g,S.mode,still); },
    // 开场里：镜头归 intro.js 管，老鼠、猫、影子照常摆
    pose3() { const m = g.m; lights.follow(m.x, Math.max(0, m.y), m.z); tv.pose(g, g.t, cam); lights.before(scene, cam); },
    // 接着跑：镜头直接到新地方的老鼠背后，不从远处甩过来
    recam(yaw, pitch) { if (g.haul) cv.settle(S.seenCats(), cam, g); cc = S.cc = new Cam(g, cam.aspect); if (g.haul) cc.arms = armsNow(); cc.catBodies = bodiesNow(); cc.ns = g.shakes.length; cc.yaw = yaw; for (let i = 0; i < 4; i++) { cc.n = 0; cc.step(g, yaw, pitch, DT); [cc.pit, cc.d, cc.off] = cc.want; cc.sv = {}; cc.pull = 0; } cc.step(g, yaw, pitch, DT); },
    draw() { S.pose(); if (stage.grains) stage.grains.visible = Math.hypot(cam.position.x - RICE.x, cam.position.z - RICE.z) < 11; lights.before(scene, cam); see.pre(!S.free && cc.hid > 0.6); /* 要在影子后面：重画静止影子用的是一只朝天的小镜头，会把「老鼠露没露」问错 */ r.render(scene, cam); see.post(cam, !S.free && !g.over && !g.win && !g.m.cup && g.m.mode === 'play'); if (!S.free) loot.taste.draw(g); }, // 老鼠整个被挡住：画一圈细边
    see,
    // 加载时把每一种材质都先画一次：显卡第一次见到一种材质要现编译，分成小批，进度条才会动；画面外的、还没露面的也在这时候编好，玩到一半就不卡
    async warm(on = () => { }) {
      await loot.taste.ready(); S.pose(); scene.updateMatrixWorld(true); const gl = r.getContext(), px = new Uint8Array(4), all = [], hid = [], by = new Map();
      scene.traverse(o => {
        if (!o.visible) { hid.push(o); o.visible = true; }
        if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine) || !o.material) return;
        all.push([o, o.layers.mask, o.frustumCulled]);
        // 菜盘和西兰花林共用材质，只有林子给每株单独着色。两种着色器都要提前画过。
        const k = [].concat(o.material).map(m => m.uuid).join() + (o.isInstancedMesh ? 'i' : '') +
          (o.instanceColor ? 'c' : '') + (o.isSkinnedMesh ? 's' : '') + (o.receiveShadow ? 'r' : '');
        if (!by.has(k)) by.set(k, o);
      });
      // 冷开时编译线程还在占显卡。别一边画巷子，一边又同步等两套阴影。
      if (front) await front.primed();
      const stagger = front && !front.direct;
      const breathe = async () => {
        if (!stagger) return rest();
        const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        await rest();
        while (f && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED) await rest();
        if (f) gl.deleteSync(f);
      };
      const shadowSamples = new Set();
      {
        const kinds = new Set(), stat = new Set(lights.stat), dyn = new Set(lights.dynM);
        for (const [o] of all) {
          if (!stat.has(o) && !dyn.has(o) && !o.castShadow) continue;
          const m = Array.isArray(o.material) ? o.material[0] : o.material;
          // 同一个材质，顶点的存法不同，显卡也会分开编。
          const layout = ['position', 'uv'].map(n => {
            const a = o.geometry.attributes[n];
            return a ? [a.array.constructor.name, a.itemSize, a.normalized, a.data?.stride || 0].join('/') : '';
          });
          const key = [stat.has(o), !!o.isInstancedMesh, !!o.isSkinnedMesh, !!m.map, m.side, ...layout].join('|');
          if (kinds.has(key)) continue;
          kinds.add(key);
          shadowSamples.add(o);
        }
        try {
          for (const [o] of all) o.layers.mask = 0;
          for (const o of shadowSamples) {
            o.layers.mask = 1;
            o.frustumCulled = false;
            lights.dirty = true;
            lights.before(scene, cam);
            lights.flush(scene, cam);
            o.layers.mask = 0;
            await breathe();
          }
        } finally {
          for (const [o, mask, cull] of all) {
            o.layers.mask = mask;
            o.frustumCulled = cull;
          }
        }
        lights.before(scene, cam);
        on(0.02);
        await rest();
        M.push(['影子', Math.round(performance.now())]);
      }
      try { { const L = [...by.values()], n0 = L.length; let t0 = performance.now(), ok = 0; const P = []; for (const o of L) { P.push(r.compileAsync(o, cam, scene).then(() => on(0.39 * ++ok / n0))); if (performance.now() - t0 > (stagger ? 4 : 40)) { await rest(); t0 = performance.now(); } } await Promise.all(P); }
        // 圆窗沿用主画面格式，只需准备合成层。
        await loot.taste.warm(g, front && front.mode !== 'load' ? rest : null);
        if (stagger) await breathe(); else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        M.push(['并行编译', Math.round(performance.now()), r.info.programs.length]); await front?.primed();
        // 并行编译和圆窗都已就绪。先把时机让给大门，避免首批绘制挡住按钮。
        // 推门以后，每批只留约 6 毫秒，给开场镜头留足时间。
        if (front?.quick && front.mode === 'load') { on(0.45); await rest(); }
        for (const [o] of all) o.layers.mask = 0;
        if (stagger) {
          let stamp = performance.now();
          for (const p of r.info.programs) {
            p.getUniforms(); p.getAttributes();
            if (performance.now() - stamp > 4) { await rest(); stamp = performance.now(); }
          }
        }
        // 同一批瓷器能带九张大贴图。先逐张交给显卡，保留纹理原有的像素和采样。
        if (stagger && tier === 'high') {
          const seen = new Set();
          let start = performance.now(), area = 0;
          for (const o of by.values()) for (const m of [].concat(o.material)) {
            for (const t of [m.map, m.normalMap, m.roughnessMap]) {
              if (!t?.image || seen.has(t) || t.isRenderTargetTexture || t.isCubeTexture) continue;
              const pixels = t.image.width * t.image.height;
              if (!(pixels >= 512 * 512)) continue;
              seen.add(t);
              r.initTexture(t);
              area += pixels;
              if (performance.now() - start > 5 || area >= 2 * 1024 * 1024) {
                await breathe(); start = performance.now(); area = 0;
              }
            }
          }
        }
        const batch = stagger ? 3 : 6;
        const vp = new THREE.Vector4();
        const L = [...by.values()]; let t0 = performance.now(); for (let n = 0; n < L.length; n++) { const o = L[n], t1 = performance.now(); o.layers.mask = 1; o.frustumCulled = false; if (front?.quick && n % batch < batch - 1 && n < L.length - 1) continue; /* 最重的都先编过了（prime.js）：六样一起画，省得整个场景走一百多遍 */ lights.before(scene, cam);
          if (stagger) { r.getViewport(vp); r.setViewport(0, 0, 32, 18); }
          try { r.render(scene, cam); } finally { if (stagger) r.setViewport(vp); }
          if (!front?.quick) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = Math.max(0, n - batch + 1); i <= n; i++) L[i].layers.mask = 0; window.__SLOW?.push([(o.name || o.parent?.name || o.parent?.parent?.name || '?') + ' ' + [].concat(o.material)[0].type.replace('Mesh', '').replace('Material', '') + ' ' + ([].concat(o.material)[0].customProgramCacheKey().slice(-60).replace(/\s+/g, ' ')), performance.now() - t1]); if (stagger || performance.now() - t0 > (front?.go ? 6 : 60)) { on(0.45 + 0.55 * (n + 1) / L.length); await rest(); t0 = performance.now(); } }
        // 正面、背面和双面都试一次。复用上面按顶点格式、材质和投影类型挑过的网格。
        // 不动共享几何的 drawRange，LOD 会重写它。真正的静态阴影等恢复显示表后只画一次。
        const states = [...new Set([...shadowSamples].flatMap(o => o.material))].map(m => [m, m.shadowSide]);
        for (const [o] of all) {
          o.layers.mask = shadowSamples.has(o) ? 1 : 0;
          if (o.layers.mask) o.frustumCulled = false;
        }
        try {
          for (const side of [0, 1, 2]) {
            for (const [m] of states) m.shadowSide = side;
            lights.dirty = true;
            lights.before(scene, cam);
            lights.flush(scene, cam);
            await rest();
          }
        } finally {
          for (const [m, side] of states) m.shadowSide = side;
          lights.dirty = true;
        }
        M.push(['一种一种编译', Math.round(performance.now()), r.info.programs.length]); }
      finally { for (const [o, m, c] of all) { o.layers.mask = m; o.frustumCulled = c; } for (const o of hid) o.visible = false; }
      for (let i = 0; i < 3; i++) { S.draw(); if (!i) see.warm(cam);
        if (stagger) await breathe(); else { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); await rest(); } } const bad = r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); if (bad.length) throw new Error('着色器没编译过：' + bad.map(p => p.name + ' ' + (p.diagnostics.fragmentShader?.log || '') + (p.diagnostics.vertexShader?.log || '')).join('\n').slice(0, 1500)); },
    get tierNow() { return tier; }, get coach() { return coach; }, info: () => ({ tris: r.info.render.triangles, calls: r.info.render.calls, all: stage.tris(), tex: r.info.memory.textures, geo: r.info.memory.geometries }) };
  await (await import('./fx.js')).wire(S, { still }); /* 后期、热气、猫的眼光、溅起来的东西 */ hop.scan(); S.reset(seed); /* 第一次来的人桌上还没有小旗和金线：先放一份假的一起编译，不然第一次被抓那一下现编译，手机上要卡 0.2 秒。编好以后拿走，材质留着（一丢，编好的也跟着没了） */ const b1 = best > 3 && best < 100; tv.setFlags([...flags, { x: 0, y: 0, z: START.z, n: 0 }], b1 ? best : 50, far); await S.warm(p => bar.to(0.5 + p * 0.45, 0.56 + p * 0.42)); tv.flagT.delete(0); if (!b1 && tv.bestO) { tv.root.remove(tv.bestO); tv.bestO = null; } tv.setFlags(flags, best, far); mark('着色器');
  // 换档：菜换成另一档；画面再小一点就缩画布。大厅这一局先不换，下次打开直接用低档的
  const ready = async (n, L) => { const nf = () => new Promise(requestAnimationFrame); for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (n.mat[k]) { r.initTexture(n.mat[k]); await nf(); } const seen = new Set(); for (const m of L) { const k = !!m.isInstancedMesh + ',' + !!m.instanceColor + ',' + m.receiveShadow; if (seen.has(k)) continue; seen.add(k); const t = m.isInstancedMesh ? new THREE.InstancedMesh(n.geo, n.mat, 1) : new THREE.Mesh(n.geo, n.mat); t.receiveShadow = m.receiveShadow; if (m.instanceColor) t.setColorAt(0, new THREE.Color(1, 1, 1)); await r.compileAsync(t, cam, scene); } }; // 玩到一半换档：先备好再换
  const apply = S.apply = async (o, why) => { if (why) console.info('画质降到', o.tier, o.scale, why); if (o.tier !== tier) { hop.clear(); tier = o.tier;
      if (A.retier) await A.retier(tier, undefined, stage.onMaterial, S.mode && ready);
      hop.scan(tier); ui.set?.({ tier }); if (tier === 'low') stage.grains && (stage.grains.visible = false, stage.grains = null); } if (o.scale !== scale) { scale = o.scale; if (!fixed) fit(); } };
  const perf = S.perf = perfOn ? makePerf({ tier, apply, keep: !q.has('tier') }) : null; if (perfOn && !q.has('tier')) { bar.to(0.96, 0.99); let m = await measure(r, S.draw, front ? 350 : 700); for (let k = 0; k < 2 && pick(tier, m) !== tier; k++) { await new Promise(f => setTimeout(f, 600)); const b = await measure(r, S.draw, 700); if (b.fps > m.fps) m = b; } /* 慢就再量两次，取最好的 */ S.speed = m; const t = pick(tier, m); if (!phone && (tier === 'high' ? t === tier : m.fps > 150)) perf.forget(); /* 这次不慢：上次记的作废，下次来用精细的 */ if (t !== tier) { await perf.drop(`开头量到 ${m.fps.toFixed(0)} 帧`); } } ui.set?.({ tier }); const IN = real('intro') && !still && !q.has('skip') ? await import('./intro.js') : null; bar.end(); mark('量速度');

  // ———— 下面是真人玩的时候 ————
  const down = new Set(), map = { KeyW: KEY.fwd, ArrowUp: KEY.fwd, KeyS: KEY.back, ArrowDown: KEY.back, KeyA: KEY.left, ArrowLeft: KEY.left, KeyD: KEY.right, ArrowRight: KEY.right, ShiftLeft: KEY.run, ShiftRight: KEY.run, Space: KEY.jump, KeyE: KEY.grab, KeyC: KEY.duck }; let yaw = 0, pitch = 0, drag = null, free = 0, mode = 'load', mt = 0, bot = null, touch = null, tried = 0, hintT = 0; const VC = titleCam(cam.aspect);
  // 短按也交给下一步，长按仍由 Mouse 的 held 判边沿。
  let taps = 0;
  // 按键的实际状态独立于演出和暂停。只接回仍按着的移动、跑、蹲，菜单上的空格不能变成跳。
  const physical = new Set();
  const restoreMove = () => { for (const c of physical) if (map[c] & (WALK | KEY.run | KEY.duck)) down.add(c); };
  const clearInput = () => { taps = 0; down.clear(); drag = null; free = 0; touch?.reset?.(); };
  const setMode = m => {
    if (mode === 'pause' || m === 'pause') S.audio?.pause?.(m === 'pause' || sharing);
    mode = m; mt = 0; S.mode = m;
    if (m === 'play') ui.playReady?.();
    if (m === 'go' || m === 'play') restoreMove();
    if (m !== 'pause') touch?.show?.((m === 'go' || m === 'play') && !g.win);
  }; S.modeOf = () => mode;
  // 开始页的戏。at：老鼠从茶杯后面探头以后过了几秒（没放开场就直接站好）
  const act = { t: 0, at: 99 }, HIDE = [-4.52, 36.12], PEEK = [-3.86, 36.22]; S.act = act;
  const title = () => {
    const m = g.m, o = g.cats[0]; m.mode = 'script'; act.t += DT; act.at += DT; const t = act.t;
    if (o.step !== act.cat) { act.cat = function () { }; o.step = act.cat; } o.st = 'look'; o.t = 1; o.sus = 0; o.v = 0; o.dir = 1; o.z = TITLE_CAT.z; o.look = TITLE_CAT.look + 0.05 * Math.sin(t * 0.9) - 0.1 * ease((Math.sin(t * 0.37 + 0.5) - 0.86) * 9); const s = Math.sin(t * 0.55); o.gaze.x += (-3.2 + 1.5 * s - o.gaze.x) * Math.min(1, DT * 2); o.gaze.z += (35.2 + 1.2 * Math.cos(t * 0.41) - o.gaze.z) * Math.min(1, DT * 2);
    { const w = act.walk; if (w) { o.z = w.z; o.v = w.v; o.st = w.walk ? 'walk' : 'look'; o.look += w.look - TITLE_CAT.look; } } /* 开场里橘猫从桌边走过来 */
    const a = act.at, P = (A, B, u, sp) => { m.x = A[0] + (B[0] - A[0]) * u; m.z = A[1] + (B[1] - A[1]) * u; m.yaw = Math.atan2(-(B[0] - A[0]), -(B[1] - A[1])); m.vx = -Math.sin(m.yaw) * sp; m.vz = -Math.cos(m.yaw) * sp; m.phase += sp * DT / 0.56; }, E = [START.x, START.z];
    if (a < 0.4) P(HIDE, PEEK, ease(a / 0.4), a > 0 ? 1.6 : 0); else if (a < 0.95) { P(HIDE, PEEK, 1, 0); m.yaw += 0.5 * Math.sin((a - 0.4) * 9); } else if (a < 1.85) P(PEEK, E, (a - 0.95) / 0.9, 1.05); else { m.x = E[0]; m.z = E[1]; m.vx = m.vz = 0; const y0 = Math.atan2(PEEK[0] - E[0], PEEK[1] - E[1]); m.yaw = y0 + wrap(START.yaw - y0) * ease((a - 1.85) / 0.45); } m.y = Math.max(0, g.world.ground(m.x, m.z, 0.3, 0.1).h);
  };
  let followIn = false;
  const homeBot=escapeRun && q.has('bot') ? await import('./escape_bot.js') : null;
  const chaseBot=()=>new homeBot.EscapeBot(g,{kind:roundTrip ? q.get('back') || 'clean' : q.get('bot'),attempt:lost});
  const life = async () => {
    followIn = false;
    clearInput(); hintT = 0; ui.hint('', true); touch?.action?.(null);
    const B = q.has('bot') && (!escapeRun || roundTrip && !checkpoint) ? await import('./bot.js') : null; S.reset(seed = S.nextSeed || (escapeRun && seed) || num('seed', 0) || (Math.random() * 1e9) | 0, helpOf(lost)); ban = new Banner(); coach = new Coach(mem); tipSeen = -9; stop = slow = softT = 0; ui.lives?.(3); ui.tip?.(null); ui.alert?.(0, 0); yaw = START.yaw; pitch = 0;
    if(escapeRun){ui.cinematic(false);ui.alert?.(0,0);S.from=null;tv.setFlags([],0,null);}
    else tv.setFlags(flags, best, far);
    if (g.escape && homeBot) bot=chaseBot();
    else if (B) bot = new B.Bot(g, { kind: q.get('bot'), mem, coach });
  };
  const start = async () => { const F = g.cats.map(c => ({ z: c.z, look: c.look })); await life(); S.from = { t: 0, c: F }; held = false; ui.title(false); setMode('go'); ui.fail(null); ui.win(null); }, again = async () => {
    // 输了从桃塔重试。完整连跑赢了再来，回到长桌起点。
    if(g.escaped || S.nextSeed && S.nextSeed!==g.seed) checkpoint=null;
    ui.win(null); ui.fail(null); ui.over?.(null); if (mode === 'over') { dark(1, 0); requestAnimationFrame(() => dark(0, 0.22)); } await life(); setMode('play'); }; S.again = (s, l = lost) => { S.nextSeed = s; lost = l; return again(); }; // 给检查脚本：指定种子、连输了几次，重开一局
  // 牌子出来 READ 秒以后，新按下的方向键、空格、回车才重开。一直按着没松的键只有重复事件，不算
  const READ = 0.7, WALK = KEY.fwd | KEY.back | KEY.left | KEY.right;
  const retry = e => {
    const k = map[e.code], key = /^(Space|Enter|NumpadEnter)$/.test(e.code);
    if (e.ctrlKey || e.metaKey || e.altKey || !key && !(k & WALK) || key && e.target?.closest?.('button')) return; // 焦点在按钮上：交给按钮自己
    e.preventDefault(); if (mt < READ) return;
    again(); if (!key) down.add(e.code); // 按着方向键重开，直接就走
  };
  // 暂停。镜头还在往里推的时候按了也算：记下来，推完马上停；再按一次就取消
  let held = false;
  const hold = (on = mode === 'play' || mode === 'over' || mode === 'go' && !held) => {
    if (mode === 'go') { held = on; return; }
    if (g.finish || g.win || mode !== 'play' && mode !== 'over' && mode !== 'pause') return;
    // 暂停层拦住新触摸，原来的指针仍能收到松手，恢复时不用重新推杆。
    taps = 0; down.clear(); drag = null; free = 0;
    touch?.flush();
    if (on && g.over && !g.over.spare) remember(true);
    ui.pause(on); setMode(on ? 'pause' : g.done ? 'over' : 'play');
  };
  ui.on('sharing', on => {
    sharing = on; physical.clear(); clearInput();
    S.audio?.pause?.(sharing || mode === 'pause');
  });
  ui.on('start', start); ui.on('again', () => { if (mode !== 'over' || mt >= READ) again(); }); ui.on('resume', () => hold(false)); ui.on('restart', () => { ui.pause(false); again(); }); ui.on('quality', t => { store.set('tier', t || (tier === 'high' ? 'low' : 'high')); });
  addEventListener('keydown', e => { if (sharing || e.repeat) return;
    if (map[e.code] && !e.metaKey && !e.ctrlKey && !e.altKey) physical.add(e.code);
    if (mode === 'over') retry(e);
    if (g.escaped && e.code === 'Enter' && !e.repeat && !e.target?.closest?.('button')) { e.preventDefault(); again(); return; }
    if (map[e.code] && (mode === 'play' || mode === 'go') && (!g.win || g.escape) && !g.finish) {
      if (!down.has(e.code)) taps |= map[e.code] & (KEY.jump | KEY.grab);
      down.add(e.code); e.preventDefault();
    }
    if (e.code === 'Escape') hold(); if (e.code === 'Enter' && (mode === 'title' || mode === 'won') && !e.target?.closest?.('button')) {
      e.preventDefault(); if (mode === 'title') start(); else again();
    } if (e.code === 'F9') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(g.log)], { type: 'application/json' })); a.download = `log_${g.seed}.json`; a.click(); } });
  addEventListener('keyup', e => { physical.delete(e.code); down.delete(e.code); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { physical.clear(); clearInput(); } });
  addEventListener('blur', () => { physical.clear(); clearInput(); if (!sharing && (mode === 'play' || mode === 'go') && !still && !q.has('bot')) hold(true); });
  canvas.addEventListener('pointerdown', e => { if (!sharing && mode !== 'pause' && e.pointerType !== 'touch') drag = e.pointerId; }); addEventListener('pointerup', () => drag = null); addEventListener('pointermove', e => { if (drag === null) return; yaw -= e.movementX * 0.005; pitch = clamp(pitch + e.movementY * 0.004, -0.25, 0.8); free = 0; });
  let landscape = innerWidth > innerHeight;
  const fit = () => { const [w, h] = size();
    if (landscape !== (innerWidth > innerHeight)) { clearInput(); landscape = !landscape; } r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); Object.assign(VC, titleCam(cam.aspect)); }; if (!fixed) { addEventListener('resize', fit); const [w, h] = size(); if (canvas.width !== w || canvas.height !== h) fit(); /* 前面加载时窗口已经变过大小 */ }
  if (real('touch')) touch = (await import('./touch.js')).makeTouch?.(document.getElementById('ui'));
  // 镜头自己慢慢转到老鼠背后：没人拖的时候，跟着跑的方向走
  // 镜头不追着老鼠背后转（那样一直按「右」会兜圈）：手松开以后，慢慢回到朝着桃子那头，斜着走时只偏一点
  const input = () => { let k = taps; taps = 0; for (const c of down) k |= map[c]; if (touch) { const t = touch.read(); k |= t.k; if (t.dx || t.dy) { yaw -= t.dx * 0.006; pitch = clamp(pitch + t.dy * 0.005, -0.25, 0.8); free = 0; } } free += DT; const m = g.m, v = m.speed; if (drag !== null) free = 0; if (free > 1.6 && v > 0.8 && !m.air) { const front = g.haul ? Math.PI : START.yaw, h = wrap(m.yaw - front), ah = Math.abs(h), d = wrap(front + h * 0.3 * clamp((1.7 - ah) / 0.5) - yaw); yaw = wrap(yaw + clamp(d * 1.3, -1.2, 1.2) * DT * Math.min(1, v / 1.6)); if (free > 2.5) pitch *= 1 - DT * 0.5; } return { k, yaw: r4(yaw), pitch: r4(pitch) }; };
  // 关卡大字：什么时候出、什么时候收由 banner.js 定，一共 1.3 秒
  let ban = new Banner(); const V3 = new THREE.Vector3(), big = ui.el?.querySelector?.('.big'), bigGo = () => { if (!big) return; big.style.animationDuration = SHOW + 's'; big.classList.remove('go'); void big.offsetWidth; big.classList.add('go'); }, bigCut = () => { if (!big?.classList.contains('go')) return; const o = getComputedStyle(big).opacity; big.classList.remove('go'); big.animate?.([{ opacity: o }, { opacity: 0 }], 150); };
  // 打击感：打中的那一下整个停住 0.08 秒；擦着边躲过，慢 0.15 秒。只改时间走多快，规则一步都不变，所以重放还是一模一样
  let stop = 0, slow = 0, tipSeen = -9, softT = 0; const dark = (o, s) => { cut.style.transition = s ? `opacity ${s}s` : 'none'; cut.style.opacity = o; }; const HIT = { cat: 0.08, trap: 0.08, basket: 0.07, ball: 0.07 };
  // 教人玩的那句话跟着世界里的地方走：投到画面上；在画面外面就贴着边，箭头指过去
  const touchOn = matchMedia('(pointer: coarse)').matches, tipV = new THREE.Vector3(), TALL = { hide: 1.05, cup: 1.05 }, tipNow = dt => {
    const c = !g.escape && mode === 'play' && !g.over && !g.win && !g.m.load && softT <= 0 /* 「还有几条命」的牌子收起来以后再教，两块字不叠在一起 */ ? coach.cur : null, at = c && c.x !== undefined; // 快碰到教学物时立即撤圈，避免透过小鼠。
    const near = at && Math.hypot(g.m.x - c.x, g.m.z - c.z) < 1.18;
    ring.step(dt, at && !near && c.k !== 'pull' ? [c.x, Math.max(0, g.world.ground(c.x, c.z, 0.3, 0.3).h), c.z] : null, c?.ok ? [0.72, 1, 0.34] : [1, 0.72, 0.28]); if (near || !c) ring.g.visible = false;
    if (!c) { ui.tip?.(null); return; }
    const W = canvas.clientWidth, H = canvas.clientHeight; let x = W / 2, y = H * 0.3, turn = null; if (at) { tipV.set(c.x, c.k === 'hide' && c.z > g.m.z - 0.3 && !c.ok ? 0.2 : TALL[c.k], c.z).project(cam); /* 藏身处在老鼠身后，话写低一点，别盖住老鼠 */ const back = tipV.z > 1, X = back ? -tipV.x : tipV.x, Y = back ? -1 : tipV.y, low = touchOn ? 0.62 : 0.9, off = back || Math.abs(X) > 0.94 || Y < 1 - 2 * low || Y > 0.72; x = (X * 0.5 + 0.5) * W; y = (0.5 - Y * 0.5) * H; const x1 = clamp(x, W * 0.06, W * 0.94), y1 = clamp(y, H * 0.24, H * low); turn = off ? Math.atan2(x - x1, y - y1 || (back ? 1 : 0.001)) * -180 / Math.PI : 0; x = x1; y = y1; }
    // 「趁现在」写在桃塔的盘沿上，箭头指着布，不挡杯子、猫和布；布在画面外就贴着边指过去
    if (c.k === 'pull') { tipV.set(GOAL.x, GOAL.h + .1, GOAL.z + GOAL.dish * .6).project(cam); if (tipV.z < 1 && Math.abs(tipV.x) < .8) { x = (tipV.x * .5 + .5) * W; y = clamp((.5 - tipV.y * .5) * H, H * .1, H * .5); turn = 0; } ui.tip?.({ k: 'pull', x, y, turn }); return; }
    const M = mv.o.position; tipV.set(M.x, M.y + 0.66, M.z).project(cam); const mt0 = tipV.y, mx = tipV.x; tipV.set(M.x, M.y, M.z).project(cam); const h2 = (mt0 - tipV.y) * H * 0.23, X0 = (mx * 0.5 + 0.5) * W; if (c.low || c.k === 'away') { x = X0; y = (0.5 - mt0 * 0.5) * H - 6; } // 老鼠在画面里占哪一块：话别盖住它
    ui.tip?.({ m: [X0 - h2, X0 + h2, (0.5 - mt0 * 0.5) * H, (0.5 - tipV.y * 0.5) * H], k: c.low ? 'low' : c.k, by: c.by, ok: c.ok, seen: c.k === 'hide' && g.t - tipSeen < 1.3, here: at && Math.hypot(c.x - g.m.x, c.z - g.m.z) < 0.45, x, y, turn });
  };
  const dash=escapeRun && makeReturnHUD(() => !!touch?.on);
  const tick1 = () => {
    if(g.escaped)return;
    mt += DT; if (mode === 'pause') return;
    if (mode === 'over') { S.idle(); if (bot && mt > 2.5) { mt = -9; again(); } return; } // 检查脚本的机器人不会按键：停 2.5 秒自己重开，只叫一次
    if (mode === 'title') { title(); S.step({ k: 0, yaw: 0, pitch: 0 }); return; }
    // 标题镜头仍用 1.2 秒落到鼠背。已按下的键或摇杆当步交给游戏，不在镜头里吞掉。
    let firstMove;
    if (mode === 'go') {
      if (!held && !bot) firstMove = input();
      if (!firstMove?.k) {
        S.step({ k: 0, yaw: r4(yaw), pitch: 0 });
        if (mt < 1.2) return;
      }
      followIn = !!firstMove?.k; setMode('play'); hintT = 4; ui.hint('move');
      if (held) { held = false; hold(true); }
      if (!followIn) return;
    }
    if (followIn && g.n >= 72) followIn = false;
    const was = g.over, wasFinish=g.finish, w0 = g.win, b0 = g.backs, e0 = g.events.length; const move = bot ? bot.step() : (firstMove || input()); cc.hand = !bot && free <= DT; S.step(move); { coach.cam = cc; const c = !g.escape && coach.step(g, DT); if (c) { store.set('taught', mem); if (c === 'ok') audio?.event('tip_ok', 1); } for (let i = e0; i < g.events.length; i++) { const n = g.events[i].name; if (n === 'close') slow = g.haul ? .065 : .15; else if (n === 'warn') tipSeen = g.t; else if (n === 'sniff' && g.haul?.hunt.close?.k === 4) slow = .3; } if (g.over && !was) stop = HIT[g.over.kind] || 0; } if (hintT > 0 && (hintT -= DT) <= 0) ui.hint('');
    const found = g.snacks.mask & ~album;
    if (found && !bot && !still) { album |= found; store.set('menu',album); }
    for(let i=e0;i<g.events.length;i++) if(g.events[i].name==='heal') ui.lives?.(g.left);
    if(!g.escape)loot.hud(g,roundTrip?g.snacks.mask:album | g.snacks.mask,DT);
    if (g.escape && g.win) {
      touch?.prepare(g.win.t >= WIN.stop-.85);
      touch?.action?.(g.snacks.bag.length ? 'throw' : null);
    } else touch?.action?.(g.action);
    if (g.escape || g.over || g.win || softT > 0 || coach.cur && coach.cur.k !== 'pull') { hintT = 0; ui.hint('', true); }
    else if (g.near || coach.duck || hintT <= 0) { hintT = 0; ui.hint(g.near || (coach.duck && !g.m.load ? 'duck' : '')); }
    { const b = ban.step(g, DT); if (ban.sec !== sec) { const first = sec < 0 && tried > 0; sec = ban.sec; ui.section(sec); if (first) ban.want = 0; big?.classList.remove('go'); } if (b === 'show' && !g.escape) bigGo(); else if (b === 'hide') bigCut(); } ui.noise(Math.max(g.loud, g.dash > 0.25 && !g.over ? 0.12 : 0), g.loud > 0); /* 一直跑，格子先亮一格：再跑就要出声了 */
    {
      const a = cv.alert?.(g) ?? alertOf(g), c = a.cat;
      let side = 0, screenSide = 0;
      if (c) {
        const v = cv.cats[c.id];
        v.eyeMid(V3).applyMatrix4(v.g.matrix).applyMatrix4(cam.matrixWorldInverse);
        const w = -V3.z * Math.tan(cam.fov * Math.PI / 360) * cam.aspect;
        screenSide = Math.sign(V3.x) || c.side;
        if (V3.z >= 0 || Math.abs(V3.x) >= w * .94) side = screenSide;
      }
      // 猫转去追饵后不再发警报。若另一只还在盯，优先留它的警示。
      let leftMeal = 0, rightMeal = 0;
      for (const cat of g.cats) {
        if (!cat.bait || g.win || g.over || (S.taste.on && S.taste.cat === cat.id)) continue;
        const v = cv.cats[cat.id];
        v.eyeMid(V3).applyMatrix4(v.g.matrix).applyMatrix4(cam.matrixWorldInverse);
        const h = -V3.z * Math.tan(cam.fov * Math.PI / 360);
        if (h > 0 && Math.abs(V3.x) < h * cam.aspect * .92 && Math.abs(V3.y) < h * .92) {
          mealEdge.delete(cat.bait);
          continue;
        }
        if (!mealEdge.has(cat.bait)) mealEdge.set(cat.bait, h > 0 ? Math.sign(V3.x) || cat.side : cat.side);
        // 同步肉垫碰菜、送到嘴边和最后一舔。没有猫认领的远饵不亮图标。
        const t = cat.biteAt ? cat.t - cat.biteAt : -1;
        const phase = t < .12 ? 1 : t < .66 ? 2 : t < .6 + cat.meal - .3 ? 3 : 4;
        const icon = phase + (cat.id === 'black' ? 8 : 0);
        if (mealEdge.get(cat.bait) < 0) leftMeal = icon; else rightMeal = icon;
      }
      ui.alert?.(a.level, side, c?.lamp && c.lamp.k !== 'on' && !c.cupPush ? 'stop' : c?.st, c?.lamp ? 'cup' : c?.cause, /* 耳朵动了是「听」，目光落上杯子才是「看」 */ screenSide, !!c?.sniffing, leftMeal | (rightMeal << 4));
    }
    if(g.escape && g.finish){
      if(!wasFinish){clearInput();ui.cinematic?.(true);touch?.show?.(false);bigCut();}
      if(g.escaped){
        lost=0; setMode('won');
        ui.win({home:true,time:g.receipt.time+g.escaped,n:runs,menu:g.receipt});
      }
      return;
    }
    if(g.escape && g.over && !was){
      const left=g.left;
      if(!left){lost++;tried++;}
      // 反打已选好，画布还没画。用镜头右轴投影两眼中点，只在命中时选一次空侧。
      const swat = g.over.kind === 'cat', cat = swat && cv.cats[g.over.cat];
      let side;
      if (cat) {
        const eye = cat.eyeMid(pa).applyMatrix4(cat.g.matrixWorld), { p, l } = cc;
        const x = (eye.x - l[0]) * (p[2] - l[2]) - (eye.z - l[2]) * (p[0] - l[0]);
        side = x < 0 ? 'right' : 'left';
      }
      ui.lives?.(left); softT = 0;
      ui.fail(swat ? 'swatted' : g.over.kind, ++lives, Math.round(g.progress * 100), left, side);
    } else if (g.over && !was) { lives++; const left = g.over.spare ? g.left : 0; if (!left) { tried++; lost++; store.set('lost', lost); ui.keepsake?.(null); } ui.lives?.(left); softT = 0; coach.lost(g.over.kind, g.over.why); store.set('taught', mem); { const p = Math.round(g.progress * 100); if (p > best) { best = p; far = g.far.map(r4); store.set('far', far); } } flags.push({ x: r4(clamp(g.over.x, -6.7, 6.7)), y: r4(Math.max(0, g.world.topAt(g.over.x, g.over.z))), z: r4(g.over.z), n: lives, k: g.over.kind }); flags = flags.slice(-30); store.set('lives', lives); store.set('best', best); store.set('flags', flags); ui.fail(g.over.kind, lives, best, left); if (left) tv.setFlags(flags, best, far); }
    // 掉一条命：最后 0.1 秒暗一下，放回去再亮起来；红印多留 1 秒，边跑边看得完
    if (g.over?.spare && was && g.over.t > SPARE_T - 0.12 && was.t - DT <= SPARE_T - 0.12) dark(1, 0.1); if (g.backs !== b0) { dark(1, 0); requestAnimationFrame(() => dark(0, 0.26)); softT = 1; ban = Object.assign(new Banner(), { sec: ban.sec }); } if (softT > 0 && (softT -= DT) <= 0) ui.fail(null);
    if(g.escape && g.over && g.done){
      clearInput();ui.over?.({zh:'再扯一次布，接着逃',en:'Pull the cloth to try again',best:Math.round(g.progress*100)});
      setMode('over');
    } else if (g.over && g.done) { const h = hintOf(g.deaths, told); told = [...told, h.id].slice(-3); store.set('hints', told); clearInput(); ui.over?.({ ...h, best }); setMode('over'); } // 死的那一下播完：弹牌子，停住等人
    if (w0 && g.haul && !g.win) {
      yaw=Math.PI; pitch=.12; free=0; S.recam(yaw,pitch); ui.cinematic?.(false); touch?.show?.(true);
    }
    if (g.escape && g.win && !w0) {
      if(g.cargo) { checkpoint={cargo:g.cargo,receipt:g.receipt}; if(homeBot)bot=chaseBot(); ui.lives?.(3); ui.fail(null); ui.hint(''); tv.setFlags([],0,null); }
      ui.cinematic?.(true); bigCut(); }
    if (g.escape) return;
    if (g.win && !w0) { ui.keepsake?.(null); clearInput(); touch?.show?.(false); ui.cinematic?.(true); bigCut(); lost = 0; store.set('lost', 0); best = 100; store.set('best', best); ui.hint(''); } if (g.win && g.done && mode === 'play') { setMode('won'); ui.win({ time: g.win.time, n: runs, best }); }
  };
  // 只在末命或赢的定格记一次。取画好的这一拍的姿态，避免补跑几步时夹子、猫嘴和鼠不同步。
  const photoAt = { cat: 17 / 60, trap: .80, basket: .70, soup: .66, ball: .68, fall: .40 };
  const readyPhoto = o => o.t + 1e-6 >= photoAt[o.kind];
  // 刚掉完最后一条命就暂停重开，也能先留住眼前这格。接着看完会换成完整的动作。
  function remember(early = false) {
    const o = g.over;
    if (g.escape || kept || !ui.keepsake || !(g.win && g.done || o && !o.spare && (early || readyPhoto(o)))) return;
    const shot = savePose(S), { x, y, z } = o || g.m;
    shot.kind = o?.kind || 'win';
    if (o) shot.distance = frameLoss(shot.camera, S);
    kept = !early;
    ui.keepsake({
      kind: shot.kind, win: !!g.win, n: runs, left: g.left, time: g.win?.time ?? g.t - o.t,
      x, y, z, sec: g.section, why: o?.why, cat: o?.cat,
      get tier() { return tier; }, capture: () => capturePose(S, shot, tier, ring.g)
    });
  }
  const view = () => { if (mode === 'title' || mode === 'go' || followIn) { const k = followIn ? ease(Math.min(1, g.n / 72)) : mode === 'go' ? ease(mt / 1.2) : 0, c = cc; S.free = { p: VC.p.map((v, i) => v + (c.p[i] - v) * k), l: VC.l.map((v, i) => v + (c.l[i] - v) * k), fov: VC.fov + (c.fov - VC.fov) * k }; if (k >= 1) S.free = null; } else S.free = null; if(dash)dash(g,mode);tipNow(Math.min(0.05, viewT)); viewT = 0; S.draw(); audio?.frame(g, cam, { tier, mode }); remember(); }; let viewT = 0;
  const audio = S.audio = real('audio') && !still ? await (async A => { Object.assign(A.EVENTS, SAY); return A.createAudio; })(await import('./audio.js')).then(f => front?.audio || f(undefined, { tail: tier === 'low' ? 1.4 : 2.4 })) : null;
  if (audio) { audio.preload(); audio.mute(ui.muted); ui.on('mute', b => audio.mute(b)); ui.on('ui_click', () => audio.play('ui_click')); }
  if (!still) { if (q.has('skip') || directEscape) { await life(); ui.title(false); setMode('play'); if(!g.escape){ui.hint('move'); hintT = 4;} } else if (IN) { // 开场一镜到底，最后一格正好是开始页的机位；老鼠在 mouse_peek 那一刻从茶杯后面探头
      ui.title(false); act.at = -99; title(); S.step({ k: 0, yaw: 0, pitch: 0 }); audio?.unlock(); /* 打开声音设备要卡 0.1 秒多：趁加载条还在先开好，推门那一下只是让它出声 */ const I = front ? await front.join({ scene, cam, draw() { S.pose3(); r.render(scene, cam); } }) : await IN.makeIntro(scene, r, tier, { speed: num('introspeed', 1), cam: VC }); S.intro = I;
      if (front) await front.pushed; else if (ui.gate && I.idle && !q.has('auto') && !q.has('bot')) await new Promise(ok => { let on = true; const t0 = performance.now(), f = n => { if (!on) return; requestAnimationFrame(f); I.idle(Math.max(0, n - t0) / 1000, cam); S.pose3(); r.render(scene, cam); }; requestAnimationFrame(f); ui.gate(() => { on = false; audio?.preload(); audio?.unlock(); /* preload：前面没下到的声音再试一次 */ ok(); }); });
      let t = front?.t || 0, skip = !!front?.skipped;
      const skipKey = e => { if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) skip = true; };
      ui.on('skip', () => skip = true); addEventListener('keydown', skipKey); const peek = I.cues.find(c => c.name === 'mouse_peek')?.t ?? I.dur, wake = I.cues.find(c => c.name === 'moon_open')?.t ?? 0;
      await new Promise(done => { let l = performance.now(), acc = 0; const f = n => { const d = Math.max(0, Math.min(0.05, (n - l) / 1000)); t += d; l = n; if (t > wake) { acc += d; act.at = Math.max(act.at, t - peek - acc); act.walk = I.cat?.(t); while (acc >= DT) { acc -= DT; title(); S.step({ k: 0, yaw: 0, pitch: 0 }); } } if (skip || t >= I.dur) { I.update(I.dur, cam); done(); return; } I.update(t, cam); audio?.intro(t, I.cues, cam); S.pose3(); r.render(scene, cam); requestAnimationFrame(f); }; requestAnimationFrame(f); });
      removeEventListener('keydown', skipKey); ui.skip?.(false);
      act.walk = null; if (skip) act.at = Math.max(act.at, 99);
      I.dispose(); S.intro = null;
      if (front?.direct) await start();
      else { ui.title(true); setMode('title'); } } else { ui.title(true); setMode('title'); }
    let last = performance.now(), acc = 0, fr = 0, ft = last;
    const adv = S.adv = d => {
      if (sharing) return 0;
      viewT += d;
      if (stop > 0) { stop -= d; acc = 0; }
      else { if (slow > 0) { slow -= d; d *= .35; } acc += d; }
      let i = 0;
      while (acc >= DT - 1e-9 && i < 5 && stop <= 0) {
        acc -= DT; i++; S.cc.hurry = i > 1; tick1();
        // 掉到牙尖和被吞只隔一步。慢机补帧时先显示这一拍，余下的步留到下次，不丢输入。
        if (!g.escape && !kept && ui.keepsake && g.over && !g.over.spare && readyPhoto(g.over)) break;
      }
      if (i) view();
      return i;
    };
    const loop = now => { requestAnimationFrame(loop); perf?.tick(now); adv(Math.max(0, Math.min(0.1, (now - last) / 1000))); last = now; fr++; if (now - ft > 1000) { window.FPS = fr * 1000 / (now - ft); fr = 0; ft = now; } }; if (!q.has('manual')) requestAnimationFrame(loop); }
  else ui.title(false);
}
boot().catch(e => { window.ERR = String(e.stack || e); console.error(window.ERR); failBoot(e); }).finally(() => { window.READY = true; });
