// 固定步里读落点和脚印，只动显示。碰撞、噪声、浮块下沉仍由规则管。
import * as THREE from 'three';
import { LAYOUT, RICE, riceY } from './layout.js';
import { BODY, SURF, CELL } from './world.js';

const R = 2.8, SPEED = 16, TAU = 2 * Math.PI;
const key = (x, z) => Math.round(x * 1000) + '/' + Math.round(z * 1000);
const distance = (a, x, z) => Math.hypot(a.x - x, a.z - z);
const ring = Array.from({ length: 24 }, (_, i) => {
  const a = TAU * i / 24, r = BODY.r + CELL;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

// 脚印贴着饭山起伏。只做一张小图，四或八个落脚位置交替使用。
function pawMarks(root, low) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const ctx = c.getContext('2d');
  function pad(x, y, w, h, angle) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, -.1, .1, 0, 0, 1);
    g.addColorStop(0, '#673215'); g.addColorStop(.62, '#76380edb'); g.addColorStop(.81, '#ae642969'); g.addColorStop(1, '#c8844500');
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }
  pad(48, 58, 25, 25, 0); pad(48, 72, 14, 17, 0);
  for (let i = -2; i <= 2; i++) pad(48 + 14 * i, 19 + 4 * i * i, 7.8, 11, i * .22);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const pool = Array.from({ length: low ? 4 : 8 }, () => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 5, 6),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    o.name = 'riceprint'; o.visible = o.frustumCulled = false; o.renderOrder = 3; root.add(o);
    return o;
  });
  let next = 0;
  return {
    stamp(f, w, low) {
      if (w.idAt(f.x, f.z) !== SURF.rice) return;
      const mountain = distance(RICE, f.x, f.z) < RICE.mr;
      const o = pool[next++ % (low ? 4 : pool.length)], { position: p, uv } = o.geometry.attributes;
      const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
      for (let i = 0; i < p.count; i++) {
        const u = (uv.getX(i) - .5) * .164, v = (uv.getY(i) - .5) * .205;
        const x = f.x + u * cs + v * sn, z = f.z - u * sn + v * cs;
        const y = mountain ? RICE.base + riceY(x - RICE.x, z - RICE.z) : w.smoothTop(x, z);
        p.setXYZ(i, x - f.x, y - f.y + .022, z - f.z);
      }
      p.needsUpdate = true; o.position.set(f.x, f.y, f.z);
      o.visible = true; o.userData.age = 0; o.material.opacity = .65;
    },
    step(dt) { for (const o of pool) if (o.visible) {
      const t = o.userData.age += dt;
      o.material.opacity = .65 * Math.min(1, Math.max(0, (2.3 - t) / .8));
      if (t >= 2.3) o.visible = false;
    } },
    clear() { for (const o of pool) o.visible = false; next = 0; }
  };
}

// 杯与茶、碗与菜、蜡与灯座各用一个支点。原矩阵保留，换档重新取引用。
function collect(stage) {
  const places = new Map(), all = [], trees = [], sprouts = [], bowls = [], candles = [];
  const group = (kind, x, y, z, r) => ({ kind, x, y, z, r, parts: [] });
  for (const v of LAYOUT.vessels) {
    const bowl = v.t === 'bowl' || v.t === 'ricebowl';
    if (!bowl && v.t !== 'cup' && v.t !== 'dip') continue;
    const a = group(bowl ? 'bowl' : v.t, v.x, v.y, v.z, v.r);
    a.h = v.h; places.set(key(v.x, v.z), a); all.push(a);
    if (bowl) bowls.push(a);
  }
  for (const { x, z, mesh } of stage.riceTops) places.get(key(x, z)).rice = mesh;
  for (const part of stage.parts) {
    const { name, base } = part, e = base.elements, x = e[12], y = e[13], z = e[14];
    const k = key(x, z);
    let a = places.get(k);
    if (name === 'candle' && !a) {
      a = group('candle', x, y, z, 0); a.o = new THREE.Object3D(); a.o.position.set(x, y, z); a.o.updateMatrix();
      candles.push(a); all.push(a); places.set(k, a);
    } else if (name === 'broccoli') {
      a = group('tree', x, y, z, base.getMaxScaleOnAxis());
      (part.mesh.parent === stage.trees ? trees : sprouts).push(a);
    } else if (!a) {
      if (['steamerbase', 'steamertop', 'teapot', 'plate'].includes(name) || y >= 1.4) continue;
      a = bowls.find(q => distance(q, x, z) < q.r);
      if (!a) {
        const r = base.getMaxScaleOnAxis();
        if (r > 1.4) continue;
        a = group('food', x, y, z, r); all.push(a);
      }
    }
    a.parts.push(part);
  }
  return { all, bowls, trees, sprouts, candles };
}

export function makeHop(stage, fire, tier) {
  let low = tier === 'low', groups, touching = null, tofu = null;
  const active = new Map(), marks = pawMarks(stage.root, low);
  const pivot = new THREE.Matrix4(), out = new THREE.Matrix4(), axis = new THREE.Vector3(), anchor = new THREE.Vector3();
  const waves = [stage.wave, stage.wave2];
  function pose(a, lift, tilt, slosh, dx, dz) {
    pivot.makeRotationAxis(axis.set(dz, 0, -dx), tilt);
    if (a.o) a.o.matrix.copy(pivot).setPosition(a.x, a.y + lift, a.z);
    const p = anchor.set(a.x, a.y, a.z).applyMatrix4(pivot);
    pivot.setPosition(a.x - p.x, a.y + lift - p.y, a.z - p.z);
    if (a.rice) {
      a.rice.matrixAutoUpdate = false; a.rice.matrix.copy(pivot); a.rice.matrixWorldNeedsUpdate = true;
    }
    for (const { name, mesh, base, i } of a.parts) {
      if (slosh && name.startsWith('soup:')) {
        // 液面绕自己的中心反向荡，不把茶面移出杯口。
        anchor.setFromMatrixPosition(base).applyMatrix4(pivot);
        out.makeRotationAxis(axis, slosh).multiply(base).setPosition(anchor);
      } else out.multiplyMatrices(pivot, base);
      mesh.setMatrixAt(i, out); mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function settle(a) { pose(a, 0, 0, 0, 1, 0); active.delete(a); }
  function start(a, x, z, k, delay, type, n) {
    const d = distance(a, x, z);
    const previous = active.get(a);
    if (previous && previous.n === n && previous.k >= k) return;
    active.set(a, { t: -delay, dx: d ? (a.x - x) / d : 1, dz: d ? (a.z - z) / d : 0, k, type, n });
  }
  function hit(x, z, k = 1, n) {
    let nearest = null, best = R;
    for (const a of groups.all) {
      if (Math.abs(a.z - z) >= R) continue;
      const d = distance(a, x, z);
      if (d >= R) continue;
      if (!low) start(a, x, z, k * (1 - d / R) ** .7, d / SPEED, 'hit', n);
      else if (d < best) { nearest = a; best = d; }
    }
    if (low) {
      // 两猫同一步落座时，低档只响应离桌上小件更近的那一处。
      for (const [a, h] of active) if (h.type === 'hit') {
        if (h.n === n && -h.t <= best / SPEED) return;
        settle(a);
      }
      if (nearest) start(nearest, x, z, k * (1 - best / R) ** .7, best / SPEED, 'hit', n);
    }
    const useSecond = !low && waves[0].w && (!waves[1].w || waves[1].z > waves[0].z);
    const v = waves[useSecond ? 1 : 0];
    v.set(x, z, 0, k);
  }
  function touchPlant(m, w) {
    // 小朵和其他菜共用一层高度图。先看尺寸，再确认鼠身碰到菜的实处。
    for (const a of groups.sprouts) {
      if (Math.abs(a.z - m.z) > .65 || m.y >= a.y + a.r || distance(a, m.x, m.z) > a.r * .5 + BODY.r + CELL) continue;
      for (const [dx, dz] of ring) {
        const x = m.x + dx, z = m.z + dz;
        if (distance(a, x, z) <= a.r * .5 && w.idAt(x, z) === SURF.food && w.topAt(x, z) > m.y) return a;
      }
    }
    // 林中的西兰花有独立的上下表面。身子穿过树冠下面的空处，不会碰到花。
    if (w.fcell(m.x, m.z) < 0) return null;
    let near = null;
    for (const [dx, dz] of ring) {
      const x = m.x + dx, z = m.z + dz, i = w.fcell(x, z);
      if (i < 0 || w.fbot[i] >= m.y + .36 || w.ftop[i] <= m.y) continue;
      let d = Infinity;
      for (const a of groups.trees) {
        const q = distance(a, x, z) / a.r;
        if (q < d) { near = a; d = q; }
      }
      break;
    }
    return near;
  }
  function brush(g) {
    const m = g.m;
    const near = m.air || g.win || g.over ? null : touchPlant(m, g.world);
    if (near && near !== touching && !active.has(near) && (m.speed > .08 || m.wish)) start(near, m.x, m.z, .55 + .45 * Math.min(1, m.speed / 3), 0, 'brush', g.n);
    touching = near;
  }
  function bump(e, g) {
    let bowl, best = Infinity;
    for (const a of groups.bowls) {
      const d = distance(a, e.x, e.z);
      if (d > a.r + BODY.r + .08 || e.y > a.y + a.h || d < a.r * .38) continue;
      // 事件坐标是移动前的鼠心。只认这一步可触及的瓷壁，排除邻盘、铜锅和茶杯。
      const s = Math.min(1, (BODY.r + .08) / d);
      if (g.world.idAt(e.x + (a.x - e.x) * s, e.z + (a.z - e.z) * s) !== SURF.china) continue;
      if (Math.abs(d - a.r) < best) { bowl = a; best = Math.abs(d - a.r); }
    }
    if (bowl) start(bowl, e.x, e.z, .55 + .45 * e.vol, 0, 'bump', e.n);
  }
  function event(e, g) {
    if (e.name === 'back') clear();
    else if (e.name === 'slap') hit(e.x, e.z, 1, e.n);
    else if (e.name === 'trap_snap' || e.name === 'basket_fall') hit(e.x, e.z, .45, e.n);
    else if (e.name === 'clink' && e.source === 'bump') bump(e, g);
    else if (e.name === 'land' && !g.over && !g.win && !g.m.air && g.m.plat >= 0) {
      const i = g.m.plat, p = g.world.plats[i];
      if (p.k === 'tofu') {
        if (tofu) tofu.o.rotation.x = tofu.o.rotation.z = 0;
        tofu = { o: stage.plats[i], x: e.x - p.x, z: e.z - p.z, k: e.vol, t: 0 };
      }
    }
  }
  function step(dt, g, contacts) {
    for (const w of waves) if (w.w && (w.z += dt) >= .8) w.set(0, 0, 0, 0);
    for (const [a, h] of active) {
      const t = h.t += dt;
      if (t <= 0) continue;
      const u = t / .56;
      if (u >= 1) { settle(a); continue; }
      const k = h.k, swing = k * Math.sin(TAU * 2 * u) * (1 - u) ** 1.65;
      const hop = t / .34, jump = hop < 1 ? Math.sin(Math.PI * hop) : .22 * Math.sin(Math.PI * Math.min(1, (hop - 1) / .6));
      const planted = a.kind === 'candle' || a.kind === 'tree';
      const tilt = swing * (h.type === 'bump' ? .103 : a.kind === 'tree' && a.r < 1 ? .24 : planted ? .085 : a.kind === 'food' ? .23 : .063);
      const lift = planted ? 0 : h.type === 'bump' ? Math.abs(tilt) * a.r * .41 : jump * k * (a.kind === 'food' ? .21 : .11);
      const slosh = -k * .14 * Math.sin(TAU * 1.7 * u) * (1 - u) ** 1.35;
      pose(a, lift, tilt, slosh, h.dx, h.dz);
    }
    if (tofu) {
      const u = (tofu.t += dt) / .38, a = u < 1 ? Math.sin(TAU * 2 * u) * (1 - u) ** 2 * tofu.k * .12 : 0;
      tofu.o.rotation.x = (.32 + tofu.z) * a; tofu.o.rotation.z = (.25 - tofu.x) * a;
      if (u >= 1) tofu = null;
    }
    brush(g);
    marks.step(dt);
    if (!g.over && !g.win && !g.m.air && g.m.surf === SURF.rice) {
      for (const f of contacts) if (f.step === g.n) marks.stamp(f, g.world, low);
    }
  }
  function clear() {
    for (const a of active.keys()) settle(a);
    if (tofu) tofu.o.rotation.x = tofu.o.rotation.z = 0;
    touching = tofu = null;
    for (const w of waves) w.set(0, 0, 0, 0);
    marks.clear(); fire?.reset();
  }
  function scan(next = tier) {
    clear(); low = next === 'low'; groups = collect(stage); fire?.bind(groups.candles);
  }
  return { scan, hit, step, event, clear };
}
