// 远近分级（菜和碗碟共用）。一份几何的面清单里依次放近、中、远三段，画每件东西以前，按「一件占画面高的几成」只画其中一段（drawRange），当场换，不慢一帧。
// 算影子、烘高度图不经过这里，永远用近的那段，所以影子不会因为离得远就变粗。
import * as THREE from 'three';
export const LOD = { on: true, coarse: 1 }; // on = false 全用近的（出大图）；coarse 大于 1 更早换成粗的（电脑慢的时候）
const at = new WeakMap(), now = new WeakMap(), C = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Matrix4(), empty = THREE.Object3D.prototype.onAfterRender;
// counts：三段各有几个序号；size：几何本身多大（最长边）；seen：占画面高多少以下换中、换远
export function setLevels(geo, counts, size, seen) { let s = 0; const r = counts.map(c => [s, (s += c, c)]); geo.userData.lod = { r, size, seen }; geo.setDrawRange(0, r[0][1]); return geo; }
// 每一件的位置和大小只算一次（摆好就不动）；不是一批的每次现算
function spots(o) { let a = at.get(o); if (a && a.v === o.instanceMatrix.version) return a; a = new Float32Array(o.count * 4); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, Q); V.setFromMatrixPosition(Q); a.set([V.x, V.y, V.z, Q.getMaxScaleOnAxis()], i * 4); } a.v = o.instanceMatrix.version; at.set(o, a); return a; }
// 从月洞门飞近长桌时，桌裙的实心前沿挡住了一批菜。取褶边内缩一圈的矩形，
// 只有整批菜的包围盒投到这个矩形内才跳过。阴影、近景和游戏机位不走这条路。
const meal = new THREE.Box3();
function behindSkirt(o, box) {
  if (!box) return false;
  for (let i = 0, n = o.isInstancedMesh ? o.count : 1; i < n; i++) {
    if (o.isInstancedMesh) { o.getMatrixAt(i, Q); Q.premultiply(o.matrixWorld); }
    const { min, max } = meal.copy(box).applyMatrix4(o.isInstancedMesh ? Q : o.matrixWorld);
    if (max.z >= 39.8) return false;
    // 包围盒最靠镜头的一端投影最大，直线再往镜头方向收进矩形里。
    const k = (C.z - 39.8) / (C.z - max.z), far = (C.z - 41) / (C.z - min.z);
    if (C.x + (min.x - C.x) * k < -6 || C.x + (max.x - C.x) * k > 6 ||
        C.y + (min.y - C.y) * (min.y < C.y ? k : far) < -3.8 || C.y + (max.y - C.y) * k > -.26) return false;
  }
  return true;
}
export function pick(cam, geo, o) {
  const L = geo.userData.lod; if (!L) return; let l = 0;
  if (LOD.on && cam.isPerspectiveCamera) {
    // 叼菜特写开着时，先让远处碗碟换一档，给猫头预留面数。
    const e = cam.projectionMatrix.elements[5] / (cam.userData.tasting ? 2.34 : 2), s = L.size; let big = 0; C.setFromMatrixPosition(cam.matrixWorld);
    if (L.low && C.z > 55 && C.z < 170 && C.y < -1 && Math.abs(C.x) < 6 && behindSkirt(o, geo.boundingBox)) {
      geo.setDrawRange(0, 0); if (o.onAfterRender === empty) o.onAfterRender = back; return;
    }
    if (o.isInstancedMesh) { const a = spots(o), k = o.matrixWorld.getMaxScaleOnAxis(); C.applyMatrix4(Q.copy(o.matrixWorld).invert()); for (let i = 0; i < a.length; i += 4) { const w = a[i + 3] * s; big = Math.max(big, w * e / Math.max(0.05 / k, Math.hypot(a[i] - C.x, a[i + 1] - C.y, a[i + 2] - C.z) - w * 0.5)); } }
    else { const w = o.matrixWorld.getMaxScaleOnAxis() * s; big = w * e / Math.max(0.05, V.setFromMatrixPosition(o.matrixWorld).distanceTo(C) - w * 0.5); }
    const was = now.get(o) || 0; while (l < L.r.length - 1 && big < L.seen[l] * LOD.coarse * (was <= l ? 0.88 : 1)) l++; now.set(o, l);
  }
  geo.setDrawRange(L.r[l][0], L.r[l][1]); if (o.onAfterRender === empty) o.onAfterRender = back;
}
function back(r, s, c, geo) { const L = geo.userData.lod; if (L) geo.setDrawRange(0, L.r[0][1]); } // 画完放回近的那段
export const hookMesh = m => { m.onBeforeRender = (r, s, cam, geo) => pick(cam, geo, m); return m; };
export function hookMat(m, cells) { if (m.lodHook) return m; m.lodHook = true; m.onBeforeRender = (r, s, cam, geo, o) => { if (geo.userData.lod === undefined) thin(geo, cells); pick(cam, geo, o); }; const c = m.clone; m.clone = function () { return hookMat(c.call(this), cells); }; return m; }
// 没有自带三段面、面又多的东西（烛台这类别处拼好的）：把挨得很近的点并成一个，现做中、远、更远三段。只借原来的点，不加新点
export function thin(geo, cells = [90, 34, 15], seen = [0.22, 0.08, 0.035]) {
  const P = geo.attributes.position, n = P.count, ix = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i); geo.userData.lod = 0; if (ix.length < 1800) return; geo.computeBoundingBox(); const b = geo.boundingBox, d = b.getSize(new THREE.Vector3()), size = Math.max(d.x, d.y, d.z), N = geo.attributes.normal, all = [...ix], counts = [ix.length];
  for (const c of cells) { const h = size / c, G = new Map(), to = new Uint32Array(n); for (let i = 0; i < n; i++) { const k = `${Math.floor((P.getX(i) - b.min.x) / h)},${Math.floor((P.getY(i) - b.min.y) / h)},${Math.floor((P.getZ(i) - b.min.z) / h)},${N.getX(i) > 0 ? 1 : 0}${N.getZ(i) > 0 ? 1 : 0}`; const q = G.get(k); if (q === undefined) G.set(k, i), to[i] = i; else to[i] = q; }
    const seenT = new Set(), key = i => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`; let m = 0; for (let t = 0; t < ix.length; t += 3) { const q = [to[ix[t]], to[ix[t + 1]], to[ix[t + 2]]], w = q.map(key); if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue; const u = [...w].sort().join('|'); if (seenT.has(u)) continue; seenT.add(u); all.push(...q); m += 3; } counts.push(m); }
  if (counts[2] > counts[0] * 0.8) return; geo.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1)); setLevels(geo, counts, size, seen);
}
