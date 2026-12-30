// 篮口为原点，局部 +Z 朝桌面。两只篮子相隔 28 格，同一时间只用一副篮子和骨架。
import * as T from 'three';
import { MENU } from './snacks.js';
import { END, ferry } from './escape_end.js';
import { TABLE } from './layout.js';

const { smoothstep: smooth, clamp } = T.MathUtils;
const { PI, cos, sin } = Math, V = T.Vector3;
const up = new V(0, 1, 0), v = new V(), q = new T.Quaternion();
const arc = t => t <= 0 || t >= 1 ? 0 : sin(PI * t);

// 经篾一隔一挑起，半圈明、半圈暗。把缝里的暗色和竹丝画在同一张小图上。
function weave() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const p = c.getContext('2d');
  p.fillStyle = '#5c2b11'; p.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 32; x++) for (let y = 0; y < 8; y++) {
    p.save();
    p.translate(x * 16 + 8, y * 16 + 8);
    if ((x + y) % 2) p.rotate(PI / 2);
    const a = p.createLinearGradient(-8, 0, 8, 0);
    a.addColorStop(0, '#743113'); a.addColorStop(.35, '#f4af54');
    a.addColorStop(.66, '#ffd47d'); a.addColorStop(1, '#ae5420');
    p.fillStyle = a; p.fillRect(-8, -7, 16, 14);
    p.fillStyle = '#ffedae'; p.fillRect(-5, -7, 10, 1);
    p.fillStyle = '#772a1733'; p.fillRect(-8, (x * 7 + y * 3) % 11 - 5, 16, 1);
    p.restore();
  }
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace;
  return map;
}

function hamper(root, low, rescue = false) {
  const N = low ? 24 : 26;
  // 一张竹编贴图，内侧暗些。篮沿和提梁等小件合批，用顶点颜色描边。
  const side = new T.CylinderGeometry(.454, .347, .51, N, 1, true);
  const wall = new T.Mesh(side, new T.MeshStandardMaterial({ map: weave(), roughness: .8,
    emissive: 0x48210a, color: new T.Color(1.37, 1.32, 1.23) }));
  wall.position.y = -.27;
  root.add(wall);
  const P = [], C = [], I = [], A = [];
  const part = (geo, color) => {
    const { position, normal } = geo.attributes, i = P.length / 3;
    const co = new T.Color(color);
    for (let j = 0; j < position.count; j++) {
      P.push(position.getX(j), position.getY(j), position.getZ(j));
      A.push(normal.getX(j), normal.getY(j), normal.getZ(j));
      C.push(co.r, co.g, co.b);
    }
    for (const k of geo.index.array) I.push(i + k);
  };
  const lathe = (pts, color, n = N, x = 0, z = 0) =>
    part(new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), n).translate(x, 0, z), color);
  const red = 0xf12129, gold = 0xffbd44;
  const band = (r, y, w, color) => part(new T.TorusGeometry(r, w, 4, N).rotateX(PI / 2).translate(0, y, 0), color);
  lathe([[0,-.53],[.345,-.53],[.35,-.505]], 0x6b240e);
  lathe([[.43,0],[.326,-.51],[0,-.51]], 0x84411b);
  lathe([[.446,-.102],[.461,-.038]], red);
  band(.445, -.019, .039, gold);
  band(.445, -.103, .01, 0xffe397);
  band(.35, -.504, .019, 0xa94517);
  // 提梁偏在外侧，留出正面接菜的地方。
  const bow = Array.from({ length: 15 }, (_, i) => new V(.413 * cos(PI * i / 14), .57 * sin(PI * i / 14) - .035, -.192));
  if (!rescue) part(new T.TubeGeometry(new T.CatmullRomCurve3(bow), low ? 14 : 24, .026, 6), 0xe7872d);
  for (const d of [-1, 1]) {
    const x = .43 * d, z = -.20;
    lathe([[.028,-.24],[.012,-.12],[.04,-.065],[.021,.035]], red, 7, x, z);
    lathe([[.02,-.16],[.023,-.132]], gold, 7, x, z);
    part(new T.SphereGeometry(.045, 7, 4).translate(x, .016, z), 0x57e2ae);
    // 接人时打结在篮口正面。上面留空，让桃子一起进来。
    part(new T.TorusGeometry(.051,.018,5,10).rotateY(.24 * d).translate(d*.062,rescue ? -.076 : .56, rescue ? .46 : -.19),red);
  }
  part(new T.SphereGeometry(.043, 8, 5).translate(0,rescue ? -.085 : .55, rescue ? .48 : -.175), gold);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(A, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  geo.setIndex(I);
  root.add(new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .57, emissive: 0x381008 })));
  // 衬布向中间收拢，小鼠和点心落在褶里。
  const cloth = new T.RingGeometry(.001, .428, N, 4), pos = cloth.attributes.position, shades = [];
  cloth.rotateX(-PI / 2);
  for (let i=0; i<pos.count; i++) {
    const x=pos.getX(i), z=pos.getZ(i), r=Math.hypot(x,z), a=Math.atan2(z,x);
    const fold = .55 + .31*sin(10*a+1.5*r)+.13*sin(14*a-.3);
    pos.setY(i, .054*r*fold + .023*smooth(r,.34,.42));
    const k = (.12 + .88*smooth(Math.hypot(x,z+.115), .09,.3)) * (.45 + .68*fold);
    shades.push(k,.016*k,.036*k);
  }
  cloth.setAttribute('color', new T.Float32BufferAttribute(shades,3)); cloth.computeVertexNormals();
  const lining = new T.Mesh(cloth, new T.MeshStandardMaterial({ vertexColors:true, roughness: .95 }));
  root.add(lining);
  return lining;
}

// 复用玩家身上的 Tripo 模型、贴图和着色器。独立骨架，只画红布衬垫上方的部分。
function helper(mv, rescue = false) {
  const src = mv.mesh, rig = src.skeleton, mat = src.material.clone();
  mat.onBeforeCompile = (s, r) => {
    src.material.onBeforeCompile(s, r);
    Object.assign(s.uniforms, { uHot: { value: new T.Color(1.52,2.18,3.05) },
      uGlow: { value: .56 }, uChestnut: { value: 0 }, uEar: { value: 0 }, uFloor: { value: -99 } });
  };
  mat.customProgramCacheKey = src.material.customProgramCacheKey;
  mat.emissiveIntensity = .26;
  const model = new T.Group(), base = new T.Group();
  base.position.copy(mv.m.position);
  const arm = new T.Group();
  arm.matrix.copy(mv.m.children[0].matrix); arm.matrixAutoUpdate = false;
  model.add(base); base.add(arm);
  const bones = {}, list = rig.bones.map(b => bones[b.name] = new T.Bone());
  for (const src of rig.bones) {
    const name = src.name, b = bones[name];
    b.name = name;
    b.position.copy(mv.rp[name]); b.quaternion.copy(mv.rest[name]);
    (bones[src.parent.name] || arm).add(b);
  }
  function top(g) {
    const a = new T.BufferGeometry(), { position, skinIndex } = g.attributes;
    for (const [key, attr] of Object.entries(g.attributes)) a.setAttribute(key, attr);
    const idx = g.index.array, out = [], skip = rig.bones.map(b => b.name.endsWith('ElbowShareBone'));
    for (let i = 0; i < idx.length; i += 3) {
      const j = idx[i], k = idx[i + 1], l = idx[i + 2];
      if (skip[skinIndex.getX(j)] || Math.max(position.getY(j),position.getY(k),position.getY(l)) < (rescue ? .16 : .29)) continue;
      out.push(j,k,l);
    }
    a.setIndex(out); return a;
  }
  let source = src.geometry;
  const body = new T.SkinnedMesh(top(source), mat);
  body.bind(new T.Skeleton(list, rig.boneInverses), src.bindMatrix);
  body.frustumCulled = false;
  arm.add(body);
  const axis = new T.Euler();
  function turn(name, x, y, z) {
    const b = bones[name], basis = mv.bq[name];
    q.setFromEuler(axis.set(x,y,z,'YXZ'));
    b.quaternion.copy(basis).invert().multiply(q).multiply(basis).premultiply(mv.rest[name]);
  }
  bones.Head.scale.setScalar(1.12);
  for (const d of ['L','R']) bones[d+'_Eye'].scale.setScalar(1.13);
  model.scale.setScalar(.87);
  return { model, pose(t, look, lift, reach, tuck, kick, waveHand = -1, hug = 0) {
    if (source !== src.geometry) { body.geometry.dispose(); source = src.geometry; body.geometry = top(source); } // 中途降档
    model.position.set(0, -.296 + lift - .34*tuck, -.15 + .016*reach);
    model.rotation.y = look;
    turn('Head', -.26 + .064*sin(4*t) - lift + .38*kick, .07*sin(t*2.1), .088*sin(3*t) - .3*reach);
    for (const d of [-1,1]) {
      const s = d > 0 ? 'L_' : 'R_';
      // 空手时一只手招呼，另一只扶着篮子。接菜前向前伸，手指朝里捧住。
      // 收绳后内侧小手搭在同伴背后，外侧继续招手。
      const arm = d!==waveHand ? hug : 0;
      const wave = d!==waveHand ? -1 + 1.15*arm : .72 + .42*sin(8*t);
      turn(s+'Upperarm', -.28*reach, -d*(.14 + .86*reach - .43*arm), d*wave*(1-reach));
      turn(s+'Forearm', 0, -d*(.52 + .42*reach - .63*arm), d*(.63*sin(7*t)+.37)*(1-reach)*(1-arm));
      bones[s+'Forearm'].position.copy(mv.rp[s+'Forearm']).multiplyScalar(1 + .87*reach);
      bones[s+'Hand'].position.copy(mv.rp[s+'Hand']).multiplyScalar(1 + .81*reach);
      turn(s+'Ear0', .15*sin(5*t) - kick, .15*d, d*(.16 + .14*sin(6*t) + .75*kick));
    }
  }};
}

const flightTime = i => .35 + i * .09;
function receive(ctx, b, g, stash, basket, lift, tuck, cat) {
  const first = stash.event !== b.ids;
  if (first) {
    stash.event = b.ids;
    // 按下 E 就定好整摞的路线，途中猫转头也不能让点心跳位。
    // 猫追诱饵最快每秒 8.5 格，给最后一件留出飞行时间。
    const dz = b.z - cat.z, chasing = cat.st === 'bait' && (cat.tz-cat.z)*dz > 0;
    const approach = chasing ? 8.5 : Math.max(0, Math.sign(dz)*cat.v);
    stash.inside = Math.abs(dz) - approach*flightTime(b.ids.length-1) < 4.35;
  }
  let height = lift - .03;
  for (let i = 0; i < b.ids.length; i++) {
    const id = b.ids[i], obj = ctx.snackFood[id], p = g.snacks.items[id];
    const size = ctx.assets.sizeOf(MENU[p.kind].key);
    if (first) {
      const start = stash.from[i];
      start.position.copy(obj.position); start.quaternion.copy(obj.quaternion); start.scale.copy(obj.scale);
      if (g.m.cup || start.position.distanceTo(ctx.mv.o.position) > 3) {
        start.position.copy(ctx.mv.o.position); start.position.y += .77 + i * .25;
        start.scale.setScalar(.46); start.quaternion.identity();
      }
    }
    const a = stash.from[i], f = clamp(b.t / flightTime(i), 0, 1), h = smooth(f,.18,1);
    const scale = .285 - .024*i;
    if (stash.inside) {
      // 小鼠已经躲到桌下。沿桌面内侧低抛，收进红绸的篮纹，避开桌外的猫胸和两只爪。
      const s = Math.sign(b.x);
      obj.position.lerpVectors(a.position, v.set(b.x-.79*s, .018, b.z), f);
      obj.position.x -= s*.32*arc(f);
      obj.position.y += (1.68+i*.43)*f*(1-f);
      obj.scale.lerpVectors(a.scale, v.setScalar(scale), h).multiplyScalar(1-smooth(f,.7,1));
    } else {
      const r = scale*(1 - .58*tuck);
      basket.localToWorld(v.set(-.032*i, height - .345*tuck, .112));
      obj.position.lerpVectors(a.position, v, f*f*(2-f));
      obj.position.y = a.position.y*(1-f) + v.y*f + (2.28+i*.63)*f*(1-f);
      obj.scale.lerpVectors(a.scale,v.setScalar(r),h);
      height += size.y*r+.008;
    }
    obj.quaternion.copy(a.quaternion).slerp(q.setFromAxisAngle(up, basket.rotation.y + (size.z>size.x ? PI/2 : 0) - i*.26), h);
    obj.visible = !stash.inside || f<1;
  }
}

// 交菜点绣一块篮纹红绸。屏幕竖着、或者猫把篮子挡住时，仍能看见交菜的位置。
function marker(root) {
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  const p = c.getContext('2d'), gold = '#ffdb7a';
  p.fillStyle = '#691123'; p.fillRect(0,0,192,192);
  const silk = p.createLinearGradient(0,0,192,0);
  for (const [t,k] of [[0,'#af1026'],[.24,'#de2038'],[.58,'#a50920'],[.89,'#d91b2e'],[1,'#8b0716']]) silk.addColorStop(t,k);
  p.fillStyle = silk; p.fillRect(3,3,186,186);
  p.strokeStyle = gold; p.lineWidth = 3;
  p.strokeRect(9,9,174,174);
  p.setLineDash([4,4]); p.lineWidth=1; p.strokeRect(15,15,162,162); p.setLineDash([]);
  p.translate(96,97); p.lineCap='round'; p.lineJoin='round';
  p.lineWidth=3; p.beginPath(); p.arc(0,0,64,0,2*PI); p.stroke();
  p.lineWidth=7; p.beginPath(); p.arc(0,-3,35,PI,2*PI);
  p.moveTo(-44,-3); p.lineTo(44,-3);
  p.moveTo(-37,0); p.lineTo(-29,32); p.lineTo(29,32); p.lineTo(37,0);
  p.stroke();
  p.lineWidth=5; p.beginPath();
  for(const d of [-17,0,17]) { p.moveTo(d,1); p.lineTo(d*.82,31); }
  p.moveTo(-32,15); p.lineTo(32,15); p.stroke();
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace;
  const geo = new T.PlaneGeometry(.94,.94).rotateX(-PI/2);
  const cloth = new T.Mesh(geo,new T.MeshStandardMaterial({map,roughness:.91,emissiveMap:map,
    polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
  cloth.receiveShadow = true;
  cloth.material.emissive.setScalar(.18);
  root.add(cloth);
  return cloth;
}

// 两枚带绳扣的竹钉在桌边，吊绳长度跟着篮口变。
function ties(root, rescue = false) {
  const cord = new T.CylinderGeometry(.012,.012,1,6,1,true).translate(0,.5,0);
  const post = new T.LatheGeometry([[0,-.18],[.036,-.18],[.026,.46],[.045,.47],[.044,.507],[0,.52]]
    .map(([x,y])=>new T.Vector2(x,y)), 8);
  const ropeMat = new T.MeshStandardMaterial({ color: 0xe21715, emissive: 0x650500 });
  const pegMat = new T.MeshStandardMaterial({ color: 0xffbb49, metalness:.38, roughness: .47 });
  const lines = [-1,1].map(d=>{
    const rope = new T.Mesh(cord,ropeMat), peg = new T.Mesh(post,pegMat);
    root.add(peg,rope);
    return {d,rope,peg};
  });
  return (b,s,y,offset,hidden)=>{
    for(const {d,rope,peg} of lines) {
      if (rescue) {
        peg.scale.set(1.6,2.5,1.6);
        peg.position.set(d*6.1,0,TABLE.z-.22);
        rope.scale.x=rope.scale.z=1.65;
        rope.position.copy(peg.position); rope.position.y+=1.14;
        v.set(.86*d,.02,-.31).applyMatrix4(b.matrix).sub(rope.position);
      } else {
        peg.visible = rope.visible = !hidden;
        peg.position.set(b.x+.035*s,offset,b.z+.44*d);
        rope.position.copy(peg.position); rope.position.y+=.46;
        v.set(.22*s, y-.5-offset, -.104*d);
      }
      rope.scale.y=v.length();
      rope.quaternion.setFromUnitVectors(up,v.normalize());
    }
  };
}

// 镜头绕到桌沿外的时候，篮子顺绳滑下，让开镜头到主角的视线。
function clearance(cam, m, x, z) {
  const dx = cam.x-m.x, dz = cam.z-m.z;
  const f = clamp(((x-m.x)*dx + (z-m.z)*dz) / (dx*dx + dz*dz + 1e-5), 0, 1);
  const d = Math.hypot(x-m.x-f*dx, z-m.z-f*dz);
  return (1 - smooth(d,.58,.84)) * (1 - smooth(m.y+f*(cam.y-m.y),.99,1.42));
}

export function makeBaskets(ctx) {
  const root = new T.Group(), basket = new T.Group(), low = ctx.tier === 'low';
  root.visible = false; root.name = '竹篮';
  // 先放进场景，让两只接桃小鼠和竹篮也走开局预画，别在双扑之前才编译。
  const rescue = ctx.escape ? makeRescue(ctx,low) : null;
  let enabled = false;
  const frustum = new T.Frustum(), matrix = new T.Matrix4(), bounds = new T.Sphere(new V(),1.35);
  ctx.scene.add(root); root.add(basket);
  const lining = hamper(basket,low), mouse = helper(ctx.mv), anchor = ties(root), cloth = marker(root);
  basket.add(mouse.model);
  // view_snacks 先把已存的点心设为不可见，世界变换仍停在背上那一帧。
  const stash = { event: null, from: Array.from({length:3}, () => new T.Object3D()) };
  return {
    get visible() { return enabled; },
    set visible(on) { enabled=on; if(!on) { root.visible=false; if(rescue) rescue.root.visible=false; } },
    update(g, dt) {
      if (!enabled) return;
      const {m,snacks} = g;
      if (rescue && g.haul && m.z>22) {
        root.visible=false;
        rescue.update(g);
        return;
      }
      if (rescue) rescue.root.visible=false;
      const b = !g.haul && snacks.banks.find(b => Math.abs(m.z - b.z) < 12);
      root.visible = !!b;
      if (!b) return;
      // u 是最后一碟接稳以后过了多久。随规则时间走，暂停重复绘制不会再往前跳。
      const s = Math.sign(b.x), n = b.ids.length, t = g.t, u = b.t - flightTime(n-1);
      // 猫还在长凳上走时先缩头，再放绳。按猫身算距离，原地掉头也不会突然升降。
      const c = g.cats.find(c=>c.side===s);
      const gap = Math.abs(b.z-c.z);
      const flinch = 1-smooth(gap,4.15,4.95), avoid = 1-smooth(gap,3.05,4.45);
      const x = b.x + .546*s, z = b.z;
      bounds.center.set(x,.25,z);
      if (u>.46 && !frustum.setFromProjectionMatrix(matrix.multiplyMatrices(ctx.cam.projectionMatrix,ctx.cam.matrixWorldInverse)).intersectsSphere(bounds)) {
        root.visible=false;
        return;
      }
      const pull = smooth(12-Math.abs(m.z-b.z),0,2.3);
      const clear = clearance(ctx.cam.position, m, x, z);
      const sink = smooth(u,.1,.52) - smooth(u,.85,1.36);
      const tuck = Math.max(flinch, smooth(u,.1,.49) - smooth(u,.98,1.4));
      const ready = m.load ? .44 * (1-smooth(Math.hypot(m.x-b.x,m.z-b.z),1.55,2.65)) : 0;
      const reach = Math.max(ready, .44 + .56*smooth(b.t,0,.28) - smooth(u,.63,1.18));
      const bounce = n ? arc((b.t-.33)/.19) + .5*arc((u-.04)/.2) : 0;
      const lift = .012*sin(6*t) + .048*reach + .015*arc(b.t/.34) - .028*bounce;
      const drop = Math.max((.78+.085*n)*sink, (1-pull)*1.5, clear*1.34, 1.52*avoid);
      basket.position.set(x, .38 + .016*sin(3*t) - .055*bounce - drop, z);
      basket.rotation.y = -s*PI/2;
      // 提梁和绳扣都降到桌沿下才停画，以免从斜侧看穿进猫胸。篮纹保留。
      basket.visible = avoid < 1;
      anchor(b,s,basket.position.y, -Math.max(1-pull,clear,avoid)*.8, !basket.visible);
      cloth.position.set(b.x-.605*s,.012,b.z);
      cloth.material.emissiveIntensity = snacks.dock===b.id ? 2.4+.7*sin(8*t) : 1;
      const look = clamp(Math.atan2(s*(m.z-z), s*(x-m.x)),-1.23,1.23) * (1-smooth(b.t,0,.3)+smooth(u,.84,1.2));
      mouse.pose(t,look,lift,reach,tuck,Math.max(bounce,flinch));
      lining.position.y = -.11 + lift - .32*tuck;
      lining.scale.x = lining.scale.z = .98 - .14*tuck;
      if (n && u<.46) receive(ctx,b,g,stash,basket,lift,tuck,c);
    }
  };
}

// 返程才搭这副宽篮。两只小小鼠向里让一让手，落下时护桃，撞头时一起缩脖，先后探头。
function makeRescue(ctx,low) {
  const root = new T.Group(), cradle = new T.Group(), hull = new T.Group();
  root.name = '接桃'; root.visible=false;
  ctx.scene.add(root); root.add(cradle); cradle.add(hull);
  hull.scale.set(2,1.38,1.56);
  const lining = hamper(hull,low,true), anchor = ties(root,true);
  lining.position.y = -.18;
  const crew = [-1,1].map(d=>{
    const a = helper(ctx.mv,true);
    a.model.scale.setScalar(d<0 ? .84 : .77);
    cradle.add(a.model);
    return {a,d};
  });
  return { root, update(g) {
    const t = g.finish?.t || 0, b = ferry(g), drop = t-END.land, hit = t-END.hit;
    root.visible=true;
    cradle.position.set(b.x,b.y-1.65*(1-smooth(g.m.z,22,24.6)),b.z);
    cradle.rotation.z=b.roll;
    cradle.updateMatrix();
    anchor(cradle);
    const greet = smooth(t,.16,.83), reach = smooth(t,.43,.95)-smooth(t,1.31,1.68);
    for (const {a,d} of crew) {
      const delay = d>0 ? .11 : 0, h = hit-delay, u = g.t+delay*3;
      const bow = arc((drop+.012)/.27)+.91*arc((h+.02)/.36);
      const peek = arc((h-.78)/.33)+.44*arc((h-1.38)/.37);
      const hug = smooth(h,.74,1.54);
      const lift = .017*sin(7.3*u)+.051*peek-.12*bow;
      const turn = smooth(t,.56+delay,1.15+delay), face = d * (PI-.26) * (1-turn)
        + d*turn*(.96-.79*smooth(h,.67,1.23));
      a.pose(u, -face, lift, reach, 0, .65*bow, d, hug);
      a.model.rotation.z = d*.12*hug;
      a.model.position.set(d*(.5+.07*greet-.157*hug),
        (d>0 ? -.24 : -.266)+lift-.02*greet, .041-.084*hug);
    }
    if (g.finish) ctx.mv.U.uGlow.value=smooth(hit,.68,1.39);
  }};
}

// 从桌外接这一跳。先在两只小鼠肩上看桃飞来，放绳时拉开看撞头，最后跟绳下去看三只小鼠。
export function finishCam(g,cam,shakeOff=false) {
  const f = g.finish, t = f.t, a = cam.aspect, narrow = 1-smooth(a,.49,1.18);
  const open = smooth(t,.87,1.46), close = smooth(t,2.11,3.55);
  const move = smooth(t,.04,1.36);
  const mix = (x,y,k)=>x+(y-x)*k;
  const early = f.x*(.69+.075*(1-smooth(t,.36,.79))), side = f.x>0 ? 1 : -1;
  const b = ferry(g);
  const follow = b.x * (.18+.32*narrow)*open*(1-smooth(t,1.51,1.84));
  const x = (early+side*(1.5-.95*narrow)*(1-move))*(1-open)+follow;
  const y = mix(mix(2.85,1.02,move),-.62,close)-b.lower;
  const z = TABLE.z + mix(mix(3.87+.5*narrow,6.76,open),3.12+.95*narrow,close);
  const tx = mix(early,0,open)+follow;
  const ty = .83+.68*arc(t/1.12)+.47*f.y*(1-move);
  const tz = TABLE.z - .32 + 1.2*smooth(t,.03,.98);
  const since = Math.max(0,t-END.hit), shake = shakeOff ? 0 : sin(80*since)*Math.exp(-13*since);
  cam.position.set(x,y+.075*shake,z);
  cam.up.set(.027*shake,1,0);
  cam.lookAt(tx,mix(mix(ty,1.94,open),-.675,close)-b.lower,mix(mix(tz,TABLE.z,open),TABLE.z+1.17,close));
  const frame = mix(mix(42,74,open),39,close);
  // 竖屏保留竹篮左右绳结，横屏逐渐收至三只小鼠的脸。
  const width = mix(mix(.49,.48,open),Math.min(.316,.69*a),close);
  cam.fov = Math.max(frame,360/PI*Math.atan(width/a));
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}
