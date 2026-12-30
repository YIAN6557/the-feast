import * as THREE from 'three';
import { CUP } from './layout.js';

const smooth = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
const peak = (x, h, w) => smooth(1 - Math.abs(x - h) / w);

// 近侧肩先沉下去，手腕从杯后绕过去，肉垫抵住杯的右肩。离杯后让杯继续滑一小截。
export function pushPaw(c, paws, yaw, ez, D) {
  const p = c.cupPush, P = paws[1];
  if (!P || !p.reach) return;
  const { q, touch, reach } = p;
  const angle = yaw + P.yaw, toe = D.pawC * D.S;
  const o = P.p.clone();
  o.x += Math.cos(angle) * toe; o.y -= D.pawY; o.z -= Math.sin(angle) * toe;
  const slide = Math.min(.34, p.from - p.x);
  const x = p.from + .37 - slide + .12 * (1 - touch);
  const z = p.z - .41 - .36 * (1 - touch);
  o.x += (x - o.x) * reach;
  o.z += (z - o.z) * reach;
  o.y += (p.y + .71 + .19 * (1 - touch) - o.y) * reach + .27 * Math.sin(Math.PI * reach);
  const twist = (-.29 - angle) * reach;
  P.hero = { o, lower: .68 * reach, pole: P.p.clone().set(-.25, -.98, .28), b: D.paw0 - .023 * reach, yaw: P.yaw + twist,
    pit: -.91 * reach - .54 * touch, roll: .52 * reach - .16 * touch,
    sq: .12 * peak(q, .03, .085), sp: .11 * touch, fat: .90 };
  P.p.copy(o);
}

export function pushFace(p) {
  const { q, reach, away, touch, fall = 0 } = p;
  // 肩膀先出，肉垫随后。杯子越靠近桌沿，探出去的量越小。
  const distance = Math.max(0, Math.min(1.28, (p.from + 6.48) / 3.57));
  const weight = reach * (1.45 - .45 * reach);
  const snap = Math.max(smooth(fall * 8), peak(q, .21, .27));
  return {
    press: weight * (.28 + .72 * distance), shift: weight * (2.45 * distance + .16),
    y: p.y + .39 + away * 2.84 - fall * 1.8,
    lean: .53 * reach * (1 - snap) + .32 * away, cock: .56 * reach, snap,
    roll: -.28 * reach + .33 * snap + .16 * away,
    blink: peak(q, .55, .12) + peak(q, 1.08, .10), flick: Math.max(touch, peak(q, -.56, .12)),
    focus: (.43 + .21 * reach) * (1 - away)
  };
}

// 桌布上两道金色箭羽。最后一推在桌沿外仍能看见，方向一直指向杯子将去的那一侧。
const marks = new WeakMap();
function mark(o) {
  const positions = [], colors = [];
  for (const x of [0, .29]) for (const edge of [true, false]) {
    const w = edge ? .055 : 0, d = .25 + w;
    const tint = new THREE.Color(edge ? 0x6b2107 : 0xffdf72);
    for (const z of [-d, d]) {
      const a = [-.22 - w, 0], b = [.01 - w, z], c = [.155 + w, z], f = [-.075 + w, 0];
      for (const pt of [a, b, c, c, f, a]) {
        positions.push(x + pt[0], edge ? 0 : .004, pt[1]);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  mat.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'cup_direction';
  mesh.renderOrder = 4;
  o.parent.add(mesh);
  marks.set(o, mesh);
  return mesh;
}

export function pushCover(g, o) {
  const p = g.tray?.push, swallowed = g.over?.cupFall;
  const cue = marks.get(o) || mark(o);
  cue.visible = false;
  o.visible = !swallowed || !g.over.eaten;
  if (!p && !swallowed) return;
  if (p?.warn && !p.fall) {
    const x = p.x - 1.07 - .07 * Math.sin(p.q * 13);
    cue.visible = true; cue.material.opacity = p.warn;
    cue.position.set(x, .035 + g.tray.height(x + .4, p.z), p.z);
    cue.scale.setScalar(.83 + .17 * p.warn);
  }
  const t = swallowed ? .4 + g.over.t : p.fall;
  if (t) {
    o.rotation.set(0, g.m.yaw, .11 + 3.8 * t, 'ZYX');
    o.position.y += CUP.h * .45 * (1 - Math.cos(o.rotation.z));
  } else if (p.q > 0) {
    const rock = (.14 + .022 * p.i) * Math.sin(p.q * 31) * Math.exp(-p.q * 7.8);
    o.rotation.set(0, g.m.yaw, rock, 'ZYX');
    o.position.y += CUP.r * Math.abs(Math.sin(rock));
  }
}
