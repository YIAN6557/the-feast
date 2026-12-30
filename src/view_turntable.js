// 转盘局部的 y=0 是漆面。菜、足下的影和金线都随轴动，角度和停转预告直接读规则。
import * as THREE from 'three';
import { TRAY, DISHES } from './turntable.js';
import { canvas, shouTex } from './vessels.js';
import { rng } from './rng.js';
import { LOD } from './lod.js';

const TAU = Math.PI * 2;
const { r: R, y: H } = TRAY;

// 保留原绣纹的团寿和外圈回纹，中间让出一圈红漆摆菜。外圈单独做发光图。
function lacquer(low) {
  const n = low ? 768 : 1536, [shou, bump] = shouTex(n), rnd = rng(76);
  const border = canvas(n, n, c => {
    c.drawImage(shou.image, 0, 0);
    c.translate(n / 2, n / 2);
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.arc(0, 0, .38 * n, 0, TAU); c.fill();
  });
  const map = canvas(n, n, c => {
    c.translate(n / 2, n / 2);
    c.scale(n / (2 * R), n / (2 * R));
    const bg = c.createRadialGradient(0, 0, 0, 0, 0, R);
    for (const [d, color] of [[0, '#692018'], [.34, '#8b2517'], [.69, '#a9331d'], [.78, '#8c2013'], [.8, '#421613'], [1, '#68150c']]) bg.addColorStop(d, color);
    c.fillStyle = bg; c.fillRect(-R, -R, R * 2, R * 2);
    for (let i = 0; i < 520; i++) {
      const z = R * (rnd() * 2 - 1), d = .042 * Math.sin(z * 4);
      c.strokeStyle = i % 3 ? 'rgba(52,3,0,.08)' : 'rgba(255,150,70,.10)';
      c.lineWidth = .003 + rnd() ** 4 * .027;
      c.beginPath(); c.moveTo(-R, z); c.bezierCurveTo(-1, z - d, .85, z + d * 2, R, z + .05); c.stroke();
    }
    c.drawImage(shou.image, -1, -1, 2, 2);
    c.drawImage(border.image, -R, -R, 2 * R, 2 * R);
    // 两个方向都会转，成对的菱花给眼睛一个能跟住的标记。
    for (let i = 0; i < 8; i++) {
      c.rotate(TAU / 8); c.fillStyle = '#dc9c42';
      for (const side of [-1, 1]) {
        c.beginPath(); c.moveTo(side * .045, -2.42); c.lineTo(side * .19, -2.50);
        c.lineTo(side * .52, -2.38); c.lineTo(side * .19, -2.34); c.closePath(); c.fill();
      }
    }
    // 深色脚印贴着器底，盘沿和杯壁留下较宽的半影。不能进静态光照贴图。
    for (const { kind, x, z, r } of DISHES) {
      const d = kind === 'steamer' ? .96 : .53, g = c.createRadialGradient(x, z, 0, x, z, 1.34 * r);
      for (const [q, a] of [[0, .96], [d, .88], [d + .12, .4], [1.34, 0]]) g.addColorStop(q / 1.34, 'rgba(20,1,0,' + a + ')');
      c.fillStyle = g; c.fillRect(x - 1.4 * r, z - 1.4 * r, 2.8 * r, 2.8 * r);
    }
  });
  shou.dispose(); bump.dispose();
  return new THREE.MeshStandardMaterial({ map, roughness: .38, metalness: .13, emissiveMap: border, emissive: 0xffb653, emissiveIntensity: .04 });
}

// 鸭、虾在白瓷上的接触影贴着盘沿上弯，和转盘底下的暗缝合为一批。
function contact(plates, n) {
  const P = [], C = [], I = [];
  const ring = (count, shape, vertex) => {
    const start = P.length / 3;
    for (const [j, [r, h]] of shape.entries()) for (let i = 0; i < count; i++) {
      const a = i * TAU / count, [x, y, z, alpha] = vertex(r * Math.cos(a), r * Math.sin(a), h);
      P.push(x, y, z); C.push(.026, .008, .001, alpha);
      if (!j) continue;
      const b = start + (j - 1) * count, k = b + i, l = b + (i + 1) % count;
      I.push(k, l, k + count, l, l + count, k + count);
    }
  };
  ring(n, [[R - .08, .78], [R + .015, .49], [R + .08, .12], [R + .18, 0]], (x, z, a) => [x, .002 - H, z, a]);
  for (const m of plates) {
    const q = new THREE.Vector3();
    ring(24, [[.001, .055], [.25, .057], [.45, .058], [.6, .049], [.68, .068], [.76, .12], [.85, .232], [.94, .30]], (x, z, h) => {
      q.set(x, h, z).applyMatrix4(m);
      const d = x * x * 1.14 + z * z * 2.9;
      return [q.x, q.y + .009, q.z, .78 * (1 - THREE.MathUtils.smoothstep(d, .01, .92))];
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); geo.setIndex(I);
  return geo;
}

export function makeTurntable(S, A, mat4) {
  const { M, G } = S, root = new THREE.Group(), n = G.low ? 72 : 120;
  root.name = 'turntable'; root.position.set(TRAY.x, H, TRAY.z); S.root.add(root);
  const add = (geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true; root.add(mesh); return mesh;
  };
  const top = lacquer(G.low);
  add(new THREE.CircleGeometry(R - .025, n).rotateX(-Math.PI / 2), top);
  // 下沿收进一圈暗缝，上沿倒圆，迎光时有一条细亮边。
  const lip = [[R - .05, -H], [R - .05, -.067], [R - .008, -.058], [R, -.042], [R, -.018], [R - .014, -.003], [R - .027, 0]];
  add(new THREE.LatheGeometry(lip.map(p => new THREE.Vector2(...p)), n), M.gold);
  const batches = new Map(), dishes = [];
  function put(name, m) {
    if (!batches.has(name)) batches.set(name, []);
    batches.get(name).push(m);
  }
  for (const { kind, x, z, r, h, yaw } of DISHES) {
    if (kind === 'cup') {
      put('teacup', mat4(x, 0, z, r, h / A.infoOf('teacup').hr, r, yaw));
      put('tea', mat4(x, h * .78, z, r * .855, 1, r * .855));
    } else if (kind === 'steamer') {
      const lid = .75 * r, level = (h - lid * A.infoOf('steamertop').hr) / 2;
      for (let i = 0; i < 2; i++) put('steamerbase', mat4(x, level * i, z, r, level / A.infoOf('steamerbase').hr, r, yaw + i * 2.1));
      put('steamertop', mat4(x, level * 2, z, r, lid, r, yaw + 1));
    } else {
      // 青花盘下加圈足，龙虾薄，足略高。按实际模型高度把菜顶对到规则的 h。
      const duck = kind === 'duck', y = duck ? .145 : .202, s = r * (duck ? 1.67 : 1.55), bottom = y + .044 * r;
      put('dipdish', mat4(x, y, z, r * .53, y / A.infoOf('dipdish').hr, r * .53, yaw, Math.PI));
      put('plate', mat4(x, y, z, r, .53 * r, r, yaw));
      put(kind, mat4(x, bottom, z, s, (h - bottom) / A.sizeOf(kind).y, s, yaw + (duck ? Math.PI / 2 : 0)));
    }
  }
  const shadows = add(contact(batches.get('plate'), n), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  shadows.renderOrder = 2;
  for (const [name, list] of batches) {
    if (name === 'tea') {
      const tea = new THREE.InstancedMesh(G.disc, M.soup.tea, list.length);
      dishes.push([tea,list]);
      list.forEach((m, i) => tea.setMatrixAt(i, m)); tea.receiveShadow = true; root.add(tea);
      continue;
    }
    const group = A.getInstanced(name, list);
    root.add(group);
    for (const m of group.children) {
      dishes.push([m,list,name.startsWith('steamer')]);
      m.castShadow = false;
      if (name === 'teacup') m.material = S.ivory;
      if (name === 'steamerbase' || name === 'steamertop') {
        const tint = name === 'steamerbase' ? new THREE.Color(2.15, 2.75, 2.35) : new THREE.Color(1.75, 1.75, 1.75);
        for (let i = 0; i < m.count; i++) m.setColorAt(i, tint);
      }
      // 同一盘小菜比原来小一半，精细档最多用中景网格。原来的 LOD 回调画完会复原。
      if (!G.low && (name === 'duck' || name === 'lobster')) {
        const before = m.onBeforeRender;
        m.onBeforeRender = (r, scene, cam, geo) => {
          before(r, scene, cam, geo);
          if (LOD.on && A.tierNow() !== 'low' && !geo.drawRange.start) geo.setDrawRange(...geo.userData.lod.r[1]);
        };
      }
    }
  }
  // 杯、汤和托碟用同一位移。用初始变换重算，重开时丝毫不漂。
  const P=shadows.geometry.attributes.position, origin=P.array.slice(), temp=new THREE.Matrix4();
  let last=0, axis=-1;
  function slide(k,swap){
    if(last===k && (!k || swap===axis))return;
    last=k;axis=swap;
    const dist=(v,x)=>(Math.sign(v)*((swap===x)?2.18:1.14)-v)*k;
    for(const [m,list,basket] of dishes){
      for(let i=0;i<list.length;i++){
        const M=temp.copy(list[i]), a=M.elements;
        a[12]+=dist(a[12],true);a[14]+=dist(a[14],false);
        if(basket){
          const size=1-.16*k;
          for(let j=0;j<12;j++)a[j]*=size;
          a[13]*=size;
        }
        m.setMatrixAt(i,M);
      }
      m.instanceMatrix.needsUpdate=true;
      m.boundingSphere=null;
    }
    // 圆盘接缝后面是每只托碟各 8 圈 24 点的接触影。
    let j=n*4;
    for(const mat of batches.get('plate')){
      const dx=dist(mat.elements[12],true),dz=dist(mat.elements[14],false);
      for(let i=0;i<192;i++,j++)P.setXYZ(j,origin[j*3]+dx,origin[j*3+1],origin[j*3+2]+dz);
    }
    P.needsUpdate=true;
  }
  return {
    root,
    near(cam) { root.visible = !cam || cam.position.z < TRAY.z + 21; },
    pose(tray) {
      root.rotation.y = tray.angle;
      slide(tray.clearance||0,!!(tray.quarter%2));
      top.emissiveIntensity = .04 + tray.warn * 3.5;
    }
  };
}
