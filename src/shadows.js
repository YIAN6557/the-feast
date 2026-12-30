// 影子分两张：静止的菜只算一次，会动的（老鼠、爪子、包子、旗子）每帧单独算一张小的、跟着老鼠走。
// 另外让所有材质都认得「头顶有一片爪子的影子」。做法是改 three 自带的灯光代码，所以必须在第一次渲染之前调用。
// 还有猫的眼光（GAZE）：不贴片，写进同一段灯光代码里，桌布、盘子、米饭、老鼠都照得到。谁挡住谁，用的就是猫算「看不看得见」的那张高度图。
import * as THREE from 'three';
import { patchOut } from './post.js';
import { AREA, FA } from './world.js';
import { SPOT_R } from './cats.js';
let done = false;
// 麻球的球心。只交给桌布、米山和米粒，别的材质不用算。
export const ballCenter = { value: new THREE.Vector3(0, -10, 0) };
// 倒扣杯沿。动影只跟着鼠走，远看还得有一圈贴着布的暗部。
export const cupFoot = { value: new THREE.Vector3(0, 10, 0) };

// ———— 猫的眼光 ————
// U：两只猫各 3 组数：[眼睛 x,y,z, 多亮] [光斑中心 x,z, 半径, 是否锁定] [颜色 r,g,b, 中间最亮那一圈多大]；P：老鼠在哪（它自己也有影子）
// 值用 Float32Array、贴图去掉 isTexture 标记：three 复制材质参数时就不会另存一份，改一处全场都变
export const GAZE = { U: new Float32Array(24), P: new Float32Array(4), S: SPOT_R + 0.45, R: SPOT_R, rt: new THREE.WebGLRenderTarget(192, 96, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }) }; GAZE.rt.texture.isTexture = false;
const F = v => (+v).toFixed(4);
const GLSL_GAZE = `
#if ! defined( NO_HALL_SUN ) && ! defined( NO_GAZE ) && ! defined( GAZE_PARS )
#define GAZE_PARS
#define HAS_GAZE
// 两只猫，每只查九个位置。数目常驻，避免驱动展开同一段采样。
uniform int uNCats;
uniform vec4 gazeU[ 6 ], gazeP; uniform highp sampler2D gazeM; float gazeDim = 1., gazeRim = 0.;
float gazeSee( vec4 m, float y ) { return smoothstep( -.05, .07, y - m.r ) * ( 1. - smoothstep( m.g - .05, m.g + .05, y ) * ( 1. - smoothstep( m.b - .05, m.b + .05, y ) ) ); }
// 返回：xyz 往哪边是光来的方向，w 照得多亮；dim：在光圈里、但是被东西挡住的地方有多实；glint：锁定时圈心的金光
vec4 gazeLit( int i, vec3 p, vec3 n, out float dim, out float glint ) {
  dim = 0.; glint = 0.; vec4 a = i == 0 ? gazeU[ 0 ] : gazeU[ 3 ], b = i == 0 ? gazeU[ 1 ] : gazeU[ 4 ], c = i == 0 ? gazeU[ 2 ] : gazeU[ 5 ]; if ( a.w < .002 ) return vec4( 0. );
  vec2 q = p.xz - b.xy; float d = length( q ); if ( d > b.z || p.y < -.1 || abs( p.x ) > 7.02 ) return vec4( 0. );
  float up = smoothstep( .45, .75, n.y ), sp = 0.; vec2 o = p.xz + n.xz * .12 * ( 1. - up ) - b.xy; // 平的面：问「老鼠站在这里，猫看不看得见」，和 cats.js 一样看身子、看头两条线；竖的面：就看它自己
  vec2 g0 = o / ${F(2 * (SPOT_R + 0.45))}, hf = vec2( .5, 1. ), sh = vec2( float( i ) * .5, 0. ); float w = ( .045 + .03 * min( textureLod( gazeM, clamp( g0 + .5, .008, .992 ) * hf + sh, 0. ).a, 4. ) ) / ${F(2 * (SPOT_R + 0.45))}; // 影子离挡着的东西越远，边越虚
  for ( int k = 0; k < 9; k ++ ) { float an = float( k ) * 2.39996, rr = sqrt( ( float( k ) + .3 ) / 9. ); vec4 m = textureLod( gazeM, clamp( g0 + vec2( cos( an ), sin( an ) ) * rr * w + .5, .008, .992 ) * hf + sh, 0. ); sp += mix( gazeSee( m, p.y + .06 ), .5 * ( gazeSee( m, p.y + .26 ) + gazeSee( m, p.y + .5 ) ), up ); } sp /= 9.;
  { vec3 m0 = gazeP.xyz + vec3( 0., .1, 0. ) - p, l = normalize( a.xyz - p ); float own = length( m0.xz ), self = smoothstep( gazeP.y + .02, gazeP.y + .07, p.y ) * smoothstep( .46, .34, own ); if ( gazeP.w > .5 && own < 4. ) { float bx = 9.; for ( int k = 0; k < 4; k ++ ) { vec3 h = m0 + vec3( 0., .13 * float( k ), 0. ); bx = min( bx, length( h - l * max( 0., dot( h, l ) ) ) - ( k == 3 ? .15 : .13 ) ); } sp *= mix( 1., smoothstep( -.05, .05 + .03 * own, bx ), .9 * ( 1. - self ) ); } } // 老鼠自己的影子
  if ( b.w > .5 ) { // 朱红只沿受光面勾一圈，随猫眼收紧，沿用光斑和鼠身的遮挡。
    float rim = 1. - smoothstep( .004, .025, abs( d / b.z - .89 ) );
    #ifdef HALL_RICE
    if ( !HALL_RICE )
    #endif
      rim *= smoothstep( .22, .76, n.y ) * ( 1. - smoothstep( .18, .84, p.y - gazeP.y ) ); // 麻球和高盘的侧面不挂红线
    gazeRim = max( gazeRim, rim * sp * smoothstep( -.3, .42, n.y ) );
  }
  float e = 1. - smoothstep( .62, 1.02, d / b.z ), core = exp( -d * d / ( c.w * c.w ) ); dim = e * ( 1. - sp );
  glint = b.w * core * e * sp * a.w;
  return vec4( normalize( normalize( a.xyz - p ) + vec3( 0., .75, 0. ) ), a.w * e * mix( .5, 1.35, core ) * sp ); }
#endif`;
const GLSL_GAZE_USE = `
#if defined( HAS_GAZE ) && ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
if ( gazeU[ 0 ].w + gazeU[ 3 ].w > .002 ) { vec3 gq = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ), gn = normalize( geometryNormal * mat3( viewMatrix ) );
  for ( int i = 0; i < uNCats; i ++ ) {
    float gd, glint; vec4 gl = gazeLit( i, gq, gn, gd, glint );
    gazeDim *= 1. - .26 * gd * saturate( ( i == 0 ? gazeU[ 0 ].w : gazeU[ 3 ].w ) * .5 );
    if ( gl.w > .002 ) {
      directLight.direction = normalize( ( viewMatrix * vec4( gl.xyz, 0. ) ).xyz );
      directLight.color = ( i == 0 ? gazeU[ 2 ].rgb : gazeU[ 5 ].rgb ) * gl.w;
      directLight.visible = true;
      vec3 gc = material.diffuseColor; float lock = i == 0 ? gazeU[ 1 ].w : gazeU[ 4 ].w;
      // 锁住时保留白米的冷色，金光落在绒布上还看得见青色经纬。
      float white = smoothstep( .18, .6, gc.g );
      directLight.color *= mix( vec3( 1. ), mix( vec3( 1.7, 1.12, .48 ), vec3( .82, 1., 1.46 ), lock ), white );
      material.diffuseColor = mix( gc, dot( gc, vec3( .25, .65, .10 ) ) * vec3( 1.9, 1.15, .55 ), mix( .26, .35 - .30 * white, lock ) );
      vec3 d0 = reflectedLight.directDiffuse, s0 = reflectedLight.directSpecular;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
      material.diffuseColor = gc;
      vec3 d1 = reflectedLight.directDiffuse - d0;
      reflectedLight.directDiffuse = d0 + d1 * 1.12 / ( 1. + 1.7 * max( d1.r, d1.g ) );
      reflectedLight.directSpecular = s0 + ( reflectedLight.directSpecular - s0 ) * .45;
      if ( lock > .5 ) {
        // 闪光只聚在圈心，青布最明显，盘碗、鼠毛只接到一层薄金。
        float gold = glint * mix( .1, 1., smoothstep( 0., .05, gc.g - gc.r ) ) * smoothstep( .2, .85, gn.y );
        #ifdef HAS_PAWS
          gold *= 1. - pawS;
        #endif
        reflectedLight.directDiffuse += vec3( .128, .054, .003 ) * gold;
      }
    }
  }
}
#endif
`;
// 每一帧、每只在看的猫，算一张小图：站在光圈里这一点，多高才露得出来（r）；悬空的东西（树冠、支着的盖子）挡住的是哪一段高度（g..b）
class GazeMap {
  constructor(bake, N = 160) {
    this.N = N; const nx = AREA.nx >> 1, nz = AREA.nz >> 1, D = new Uint16Array(nx * nz * 4), T = new Uint16Array(12289); for (let i = 0; i <= 12288; i++) T[i] = THREE.DataUtils.toHalfFloat(i / 1024); const hf = v => T[v <= 0 ? 0 : v >= 12 ? 12288 : Math.round(v * 1024)], LOW = 0.26; // 离桌面 0.26 以上才算悬空：老鼠的身子从底下露得出来
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let g = 0, lo = 99, hi = 0; for (let e = 0; e < 4; e++) { const k = (j * 2 + (e >> 1)) * AREA.nx + i * 2 + (e & 1), t = bake.top[k]; if (t < 0) continue; if (bake.bot[k] < LOW) g = Math.max(g, t); else { lo = Math.min(lo, bake.bot[k]); hi = Math.max(hi, t); } }
      const x = AREA.x0 + (i + 0.5) * 0.04, z = AREA.z0 + (j + 0.5) * 0.04; if (x > FA.x0 && x < FA.x1 && z > FA.z0 && z < FA.z1) { const f = Math.floor((z - FA.z0) / 0.02) * FA.nx + Math.floor((x - FA.x0) / 0.02); if (bake.ftop[f] >= 0) { lo = Math.min(lo, bake.fbot[f]); hi = Math.max(hi, bake.ftop[f]); } }
      const q = (j * nx + i) * 4; D[q] = hf(g); D[q + 1] = hf(hi ? lo : 0); D[q + 2] = hf(hi); }
    const t = this.H = new THREE.DataTexture(D, nx, nz, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.rt = GAZE.rt; this.rt.setSize(N * 2, N); this.sol = [...Array(4)].map(() => new THREE.Vector4());
    this.m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { H: { value: t }, E: { value: new THREE.Vector3() }, G: { value: new THREE.Vector2() }, C: { value: this.sol } }, vertexShader: 'in vec3 position; out vec2 v; void main(){ v = position.xy; gl_Position = vec4( position.xy, 0., 1. ); }',
      fragmentShader: `precision highp float; precision highp sampler2D; uniform sampler2D H; uniform vec3 E; uniform vec2 G; uniform vec4 C[ 4 ]; in vec2 v; out vec4 o;
vec3 at( vec2 p ) { ivec2 i = ivec2( floor( ( p - vec2( ${F(AREA.x0)}, ${F(AREA.z0)} ) ) / .04 ) ); if ( i.x < 0 || i.y < 0 || i.x >= ${nx} || i.y >= ${nz} ) return vec3( 0. ); return texture( H, ( p - vec2( ${F(AREA.x0)}, ${F(AREA.z0)} ) ) / vec2( ${F(nx*0.04)}, ${F(nz*0.04)} ) ).rgb; }
void main(){ vec2 p = G + v * ${F(GAZE.S)}, d = E.xz - p; float L = length( d ), g = at( p ).r, L3 = length( vec3( d, E.y - g - .38 ) ), n = ceil( min( L / .05, 240. ) ), r = -9., lo = 99., hi = -99., far = 0.;
  for ( float i = 1.; i < n; i ++ ) { float t = i / n; if ( t * L3 < .2 ) continue; if ( t > .985 ) break; vec2 q = p + d * t; vec3 h = at( q ); for ( int k = 0; k < 4; k ++ ) if ( C[ k ].z > 0. && length( q - C[ k ].xy ) < C[ k ].z ) h.r = max( h.r, C[ k ].w ); float a = t * E.y, b = 1. / ( 1. - t );
    if ( h.r > .01 ) { float u = ( h.r - a ) * b; if ( u > r ) { r = u; if ( u > g + .1 ) far = t * L; } } if ( h.b > 0. ) { float u = ( h.g - a ) * b, w = ( h.b - a ) * b; if ( w > g && u < g + .75 ) { if ( w < lo - .02 || u > hi + .02 ) { /* 不相连的两段不并，留靠近老鼠身子高度的那段 */ float c = g + .38; if ( max( u - c, c - w ) < max( lo - c, c - hi ) ) { lo = u; hi = w; far = max( far, t * L ); } } else { lo = min( lo, u ); hi = max( hi, w ); far = max( far, t * L ); } } } }
  o = vec4( clamp( r, -9., 99. ), clamp( lo, -99., 99. ), hi, far ); }` });
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.o = new THREE.Mesh(tri, this.m); this.o.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.o); this.c = new THREE.Camera();
  }
  draw(r, solids) {
    const U = GAZE.U; if (U[0 + 3] < 0.002 && U[12 + 3] < 0.002) return; const rt0 = r.getRenderTarget(), ac = r.autoClear, ai = r.info.autoReset; r.autoClear = false; r.info.autoReset = false; this.sol.forEach((c, i) => { const s = solids?.[i]; s ? c.set(s.x, s.z, s.r, s.y1) : c.set(0, 0, 0, 0); });
    for (const i of [0, 1]) { const k = i * 12; if (U[k + 3] < 0.002) continue; this.rt.viewport.set(i * this.N, 0, this.N, this.N); this.m.uniforms.E.value.fromArray(U, k); this.m.uniforms.G.value.set(U[k + 4], U[k + 5]); r.setRenderTarget(this.rt); r.render(this.s, this.c); }
    this.rt.viewport.set(0, 0, this.N * 2, this.N); r.setRenderTarget(rt0); r.autoClear = ac; r.info.autoReset = ai;
  }
}
export function patchLights() {
  if (done) return; done = true; patchOut(); const C = THREE.ShaderChunk; let s = C.lights_fragment_begin;
  // 第 2 盏平行灯（dyn）不发光：它的影子图乘到太阳上，它的颜色拿来装爪影的位置（r=x, g=z, b=深浅；右边的黑猫伸过来的 b 加 2）
  s = s.replace('IncidentLight directLight;', `IncidentLight directLight;
#define HAS_PAWS
float pawS = 0.;
// 预警影子投给桌面和菜。虚拟的垂直投影不能再落回伸出来的那只爪子。
#if NUM_DIR_LIGHTS > 1 && ! defined( NO_PAW_PRINT )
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
  // 猫的眼光：插在算环境光以前。大厅自己的光（hall.js）会再插在它后面，两边各找各的记号，互不影响
  { const t = '#if defined( RE_IndirectDiffuse )\n\tvec3 iblIrradiance'; if (!s.includes(t)) throw new Error('shadows.js：three 的灯光代码变了，猫的眼光插不进去'); s = s.replace(t, GLSL_GAZE_USE + t); C.lights_pars_begin += GLSL_GAZE; for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) Object.assign(THREE.ShaderLib[k].uniforms, { uNCats: { value: 2 }, gazeU: { value: GAZE.U }, gazeP: { value: GAZE.P }, gazeM: { value: GAZE.rt.texture } }); }
  C.lights_fragment_begin = s;
  C.aomap_fragment += `
#ifdef HAS_PAWS
\treflectedLight.indirectDiffuse *= 1. - .62 * pawS; reflectedLight.indirectSpecular *= 1. - .6 * pawS;
  #ifdef HAS_GAZE
    // 猫眼探照和桌边烛光也会被蓄力的前爪挡住。
    reflectedLight.directDiffuse *= 1. - .73 * pawS;
    reflectedLight.directSpecular *= 1. - .69 * pawS;
    gazeRim *= 1. - .88 * pawS;
    if ( pawS > .0 ) {
      float teal = smoothstep( .0, .045, diffuseColor.g - diffuseColor.r );
      vec3 shadow = mix( vec3( 1. ), vec3( .23, .78, 1.52 ), teal * pawS );
      reflectedLight.directDiffuse *= shadow;
      reflectedLight.directSpecular *= shadow;
    }
  #endif
#endif
#ifdef HAS_GAZE
\treflectedLight.directDiffuse *= gazeDim; reflectedLight.directSpecular *= gazeDim; reflectedLight.indirectDiffuse *= gazeDim;
  if ( gazeRim > .001 ) {
    reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse, vec3( 1.28, .022, .006 ), gazeRim );
    reflectedLight.directSpecular *= 1. - gazeRim;
    reflectedLight.indirectDiffuse *= 1. - gazeRim * .8;
  }
#endif`;
}

export class Lights {
  constructor(scene, sun, r, N = 2048) {
    this.sun = sun; this.r = r; const d = this.dyn = new THREE.DirectionalLight('#ffffff', 1); d.color.setRGB(0, 0, 0); d.castShadow = true; d.shadow.mapSize.set(N, N); d.shadow.radius = 3.2; d.shadow.bias = -0.0006; d.shadow.normalBias = 0.01;
    Object.assign(d.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 1, far: 40 }); d.shadow.camera.updateProjectionMatrix(); scene.add(d, d.target); this.off = sun.position.clone().sub(sun.target.position).normalize().multiplyScalar(20);
    this.stat = []; this.dynM = []; scene.traverse(o => { if (o.isMesh && o.castShadow) this.stat.push(o); }); this.dirty = true;
  }
  // 猫的眼光要用高度图。world：拿现在这一局的 world（扣下来的盖子、卡住的麻球也挡光）
  see(bake, world, N) { this.gaze = new GazeMap(bake, N); this.world = world; }
  add(o) { o.traverse(m => { if (m.isMesh && m.castShadow) this.dynM.push(m); }); return o; } // 会动的东西
  // 麻球追来的时候，会动的东西的影子朝老鼠跑的方向倒，球影盖到老鼠身上。h 从老鼠看球在哪边，k 倒多少（0..1）
  lean(h, k) { const o = this.off0 ||= this.off.clone(); this.off.copy(o); if (k > 0.001) { const c = Math.cos(0.5) * 20; this.off.lerp(new THREE.Vector3(Math.sin(h) * c, Math.sin(0.5) * 20, Math.cos(h) * c), k).setLength(20); } }
  follow(x, y, z) { GAZE.P[0] = x; GAZE.P[1] = y; GAZE.P[2] = z; GAZE.P[3] = 1; const d = this.dyn, q = 0.02; d.target.position.set(Math.round(x / q) * q, Math.round(y / q) * q, Math.round(z / q) * q); d.position.copy(d.target.position).add(this.off); }
  // 会动的影子框多大（半宽）。平时只框老鼠身边；赢了以后两只猫从两边跳进来，要放大，不然猫影子被切出一条直边
  wide(s = 3.2) { const c = this.dyn.shadow.camera; if (Math.abs(c.right - s) < 1e-3) return; c.left = c.bottom = -s; c.right = c.top = s; c.updateProjectionMatrix(); }
  paw(x, z, k, side) { this.dyn.color.setRGB(x, z, k > 0.002 ? k + (side > 0 ? 2 : 0) : 0); }
  // 只画影子，不画画面：用一只几乎看不见东西的镜头，不然所有材质要多编译一遍
  flush(scene, cam) { const v = this.r.getRenderTarget(); if (!this.tiny) { this.tiny = new THREE.WebGLRenderTarget(8, 8); this.eye = new THREE.PerspectiveCamera(0.02, 1, 0.01, 0.02); } this.eye.position.copy(cam.position); this.eye.rotation.set(Math.PI / 2, 0, 0); this.eye.updateMatrixWorld(true); this.r.setRenderTarget(this.tiny); const om = scene.overrideMaterial; scene.overrideMaterial = this.plain ||= new THREE.MeshBasicMaterial(); this.r.render(scene, this.eye); scene.overrideMaterial = om; this.r.setRenderTarget(v); }
  // 渲染以前调一次。静止的影子只在 dirty 时重算
  before(scene, cam) {
    if (this.ball) ballCenter.value.copy(this.ball.position);
    if (this.cup) cupFoot.value.copy(this.cup.position);
    const S = this.sun.shadow, D = this.dyn.shadow; S.autoUpdate = D.autoUpdate = false;
    if (this.dirty) { this.dirty = false; for (const m of this.stat) m.castShadow = true; for (const m of this.dynM) m.castShadow = false; S.needsUpdate = true; this.flush(scene, cam); for (const m of this.stat) m.castShadow = false; for (const m of this.dynM) m.castShadow = true; }
    D.needsUpdate = true; this.gaze?.draw(this.r, this.world?.()?.solids);
  }
}
