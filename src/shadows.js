// 影子分两张：静止的菜只算一次，会动的（老鼠、爪子、包子、旗子）每帧单独算一张小的、跟着老鼠走。
// 另外让所有材质都认得「头顶有一片爪子的影子」。做法是改 three 自带的灯光代码，所以必须在第一次渲染之前调用。
import * as THREE from 'three';
let done = false;
export function patchLights() {
  if (done) return; done = true; const C = THREE.ShaderChunk; let s = C.lights_fragment_begin;
  // 第 2 盏平行灯（dyn）不发光：它的影子图乘到太阳上，它的颜色拿来装爪影的位置（r=x, g=z, b=深浅；右边的黑猫伸过来的 b 加 2）
  s = s.replace('IncidentLight directLight;', `IncidentLight directLight;
#define HAS_PAWS
float pawS = 0.;
#if NUM_DIR_LIGHTS > 1
{ vec3 pc = directionalLights[ 1 ].color; if ( pc.b > 0.001 ) {
  vec3 pw = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ); vec2 q = pw.xz - pc.rg, f = pc.b > 1.5 ? vec2( -1., 0. ) : vec2( 1., 0. ); if ( pc.b > 1.5 ) pc.b -= 2.; q = vec2( dot( q, vec2( -f.y, f.x ) ), dot( q, f ) );
  float sf = mix( .55, .1, pc.b ), g = mix( 1.5, 1., pc.b ); q /= g; float d = length( q * vec2( .92, 1. ) - vec2( 0., -.08 ) ) - .46;
  d = min( d, length( q - vec2( -.36, .34 ) ) - .19 ); d = min( d, length( q - vec2( -.13, .47 ) ) - .2 ); d = min( d, length( q - vec2( .13, .47 ) ) - .2 ); d = min( d, length( q - vec2( .36, .34 ) ) - .19 );
  d = min( d, max( abs( q.x ) - .38, max( q.y, -q.y - 2.6 ) ) ); pawS = smoothstep( sf, -sf, d ) * min( 1., pc.b * 1.3 ); } }
#endif`);
  s = s.replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;', m => m + `
\t\t#if UNROLLED_LOOP_INDEX == 0 && NUM_DIR_LIGHT_SHADOWS > 1
\t\tdirectLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1., directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
\t\tdirectLight.color *= 1. - .93 * pawS;
\t\t#endif`);
  const k = s.lastIndexOf('RE_Direct( directLight, geometryPosition'), e = s.indexOf(';', k) + 1; s = s.slice(0, k) + '\n\t\t#if UNROLLED_LOOP_INDEX != 1\n\t\t' + s.slice(k, e) + '\n\t\t#endif\n' + s.slice(e);
  C.lights_fragment_begin = s;
  C.aomap_fragment += `
#ifdef HAS_PAWS
\treflectedLight.indirectDiffuse *= 1. - .62 * pawS; reflectedLight.indirectSpecular *= 1. - .6 * pawS;
#endif`;
}

export class Lights {
  constructor(scene, sun, r, N = 2048) {
    this.sun = sun; this.r = r; const d = this.dyn = new THREE.DirectionalLight('#ffffff', 1); d.color.setRGB(0, 0, 0); d.castShadow = true; d.shadow.mapSize.set(N, N); d.shadow.radius = 3.2; d.shadow.bias = -0.0006; d.shadow.normalBias = 0.01;
    Object.assign(d.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 40 }); d.shadow.camera.updateProjectionMatrix(); scene.add(d, d.target); this.off = sun.position.clone().sub(sun.target.position).normalize().multiplyScalar(20);
    this.stat = []; this.dynM = []; scene.traverse(o => { if (o.isMesh && o.castShadow) this.stat.push(o); }); this.dirty = true;
  }
  add(o) { o.traverse(m => { if (m.isMesh && m.castShadow) this.dynM.push(m); }); return o; } // 会动的东西
  // 麻球追来的时候，会动的东西的影子朝老鼠跑的方向倒，球影盖到老鼠身上。h 从老鼠看球在哪边，k 倒多少（0..1）
  lean(h, k) { const o = this.off0 ||= this.off.clone(); this.off.copy(o); if (k > 0.001) { const c = Math.cos(0.5) * 20; this.off.lerp(new THREE.Vector3(Math.sin(h) * c, Math.sin(0.5) * 20, Math.cos(h) * c), k).setLength(20); } }
  follow(x, y, z) { const d = this.dyn, q = 0.02; d.target.position.set(Math.round(x / q) * q, Math.round(y / q) * q, Math.round(z / q) * q); d.position.copy(d.target.position).add(this.off); }
  // 会动的影子框多大（半宽）。平时只框老鼠身边；赢了以后两只猫从两边跳进来，要放大，不然猫影子被切出一条直边
  wide(s = 3.2) { const c = this.dyn.shadow.camera; if (Math.abs(c.right - s) < 1e-3) return; c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); }
  paw(x, z, k, side) { this.dyn.color.setRGB(x, z, k > 0.002 ? k + (side > 0 ? 2 : 0) : 0); }
  // 渲染以前调一次。静止的影子只在 dirty 时重算
  before(scene, cam) {
    const S = this.sun.shadow, D = this.dyn.shadow; S.autoUpdate = D.autoUpdate = false;
    if (this.dirty) { this.dirty = false; for (const m of this.stat) m.castShadow = true; for (const m of this.dynM) m.castShadow = false; S.needsUpdate = true; const v = this.r.getRenderTarget(); if (!this.tiny) { this.tiny = new THREE.WebGLRenderTarget(8, 8); this.eye = new THREE.PerspectiveCamera(0.02, 1, 0.01, 0.02); } this.eye.position.copy(cam.position); this.eye.rotation.set(Math.PI / 2, 0, 0); this.eye.updateMatrixWorld(true); /* 只要影子：用一只几乎看不见东西的镜头，不然所有材质要多编译一遍 */ this.r.setRenderTarget(this.tiny); const om = scene.overrideMaterial; scene.overrideMaterial = this.plain ||= new THREE.MeshBasicMaterial(); this.r.render(scene, this.eye); scene.overrideMaterial = om; this.r.setRenderTarget(v); for (const m of this.stat) m.castShadow = false; for (const m of this.dynM) m.castShadow = true; }
    D.needsUpdate = true;
  }
}
