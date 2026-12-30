// 后期：接触阴影、浅景深、泛光、调色、暗角。
//   patchOut()                     改 three 最后出颜色的那两小段，由 shadows.js 的 patchLights 一起调（要在第一次渲染以前）
//   const post = makePost(r, { scene, tier })   之后照旧 r.render(scene, cam)：画的是主场景、又没指定别的目标时，自动走后期。别人的文件不用改
//   post.set({ ao, dof, bloom }, now)           开关哪几样；慢慢淡掉再停，不会闪一下。now=true 马上关（开头测速用）
//   post.near(米)                  镜头离老鼠多远，贴着镜头的虚化不会虚到老鼠
// 色调映射只做一次：还是每样东西自己画的时候做（和以前一模一样，开场、大门页的曝光照旧管用），画到一张带 4 倍抗锯齿的半浮点图上。
// 火苗这些特别亮的，超出 1 的部分留在图里，泛光只认这一部分，所以白米饭、白盘子不会跟着发光。
// low 档不多画一趟：调色和暗角直接写在每样东西的最后一步里（feastG.x = 1 时生效）。
import * as THREE from 'three';

export const OUT = new Float32Array(4); // x：颜色在材质里调（low）还是在合成里调（high）；y、z：1/画面宽高；w：暗角多重
const GRADE = `
vec3 feastGrade( vec3 c, vec2 q, float vk ) { // 暗处提一点、偏冷；很浓的颜色（尤其绿）收一点；白瓷、米饭、包子少染黄；烛光偏金；四角压暗一点点
  const vec3 Y = vec3( .2126, .7152, .0722 ); c = clamp( c, 0., 1. ); float l = dot( c, Y ); c *= 1. + .5 * ( 1. - smoothstep( .0, .27, l ) ); l = dot( c, Y ); float s = max( c.r, max( c.g, c.b ) ) - min( c.r, min( c.g, c.b ) );
  c = mix( vec3( l ), c, 1. - .13 * smoothstep( .2, .6, s ) - .10 * smoothstep( .05, .25, c.g - max( c.r, c.b ) ) - .22 * smoothstep( .36, .68, l ) * ( 1. - smoothstep( .24, .5, s ) ) );
  c += vec3( -.006, .002, .018 ) * ( 1. - smoothstep( .06, .36, l ) ) * smoothstep( .0, .05, l ) * ( 1. - .7 * smoothstep( .06, .25, s ) );
  c *= mix( vec3( 1. ), vec3( 1.03, 1.005, .96 ), smoothstep( .4, .85, l ) * smoothstep( .2, .42, c.r - c.b ) );
  q = ( q - .5 ) * vec2( 1.12, 1. ); return c * ( 1. - vk * smoothstep( .30, .92, length( q ) * 1.28 ) ); }`;
export function patchOut() {
  const C = THREE.ShaderChunk, a = 'gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );'; if (!C.tonemapping_fragment.includes(a) || !C.colorspace_fragment.includes('linearToOutputTexel')) throw new Error('post.js：three 出颜色的那一段变了');
  C.colorspace_pars_fragment += `\nuniform vec4 feastG; vec3 feastHot = vec3( 0. );${GRADE}`;
  C.tonemapping_fragment = C.tonemapping_fragment.replace(a, `{ vec3 fh = gl_FragColor.rgb * toneMappingExposure; float fm = max( fh.r, max( fh.g, fh.b ) ); feastHot = fh / max( fm, 1e-4 ) * min( .9, max( 0., fm - 2.6 ) * .16 ) * smoothstep( .6, .2, gl_FragCoord.w ); /* 贴着镜头的火苗不再加亮，不然糊成一团白 */ }\n\t` + a);
  C.colorspace_fragment += `\n#if defined( TONE_MAPPING )\ngl_FragColor.rgb += feastHot; if ( feastG.x > 0. ) gl_FragColor.rgb = feastGrade( gl_FragColor.rgb, gl_FragCoord.xy * feastG.yz, feastG.w );\n#endif`;
  for (const k in THREE.ShaderLib) if (THREE.ShaderLib[k].fragmentShader.includes('<colorspace_fragment>')) THREE.ShaderLib[k].uniforms.feastG = { value: OUT };
}

const VS = 'in vec3 position; out vec2 v; void main(){ v = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }', HEAD = 'precision highp float; precision highp sampler2D; in vec2 v; out vec4 o;\n';
const DEPTH = `uniform sampler2D tD; uniform vec4 uC; uniform vec2 uN; // uC：投影矩阵的 x、y 缩放和偏移；uN：近、远
float vz( vec2 q ) { float d = textureLod( tD, q, 0. ).r * 2. - 1.; return 2. * uN.x * uN.y / ( uN.y + uN.x - d * ( uN.y - uN.x ) ); }
vec3 vp( vec2 q, float z ) { return vec3( z * ( q * 2. - 1. + uC.zw ) / uC.xy, -z ); }
vec3 vp( vec2 q ) { return vp( q, vz( q ) ); }`;
const AO_R = 0.62; // 接触阴影最远看多远（世界单位，一只老鼠差不多 0.6 高）

const samples = new WeakMap();
export function postSamples(gl) {
  // 大门和大厅共用一个上下文，第二次不再等显卡同步查询。
  if (!samples.has(gl)) {
    const values = gl.getExtension('EXT_color_buffer_float') && gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    samples.set(gl, values?.length ? Math.min(4, Math.max(...values)) : 0);
  }
  return samples.get(gl);
}
export function makePost(r, { scene, tier = 'high', still = false } = {}) {
  const gl = r.getContext(), raw = r.render.bind(r), aa = gl.getContextAttributes().antialias, sz = new THREE.Vector2(), vpt = new THREE.Vector4(), want = { ao: 1, dof: 1, bloom: 1 }, on = { ao: 1, dof: 1, bloom: 1 };
  const P = { want, on, off: false, quick: false, mouse: 4, scene, tier, vig: 0.17, out: 1, ms: {} }; let W = 0, H = 0, last = 0, main = null, T = null, soft = 1;
  const N = postSamples(gl), ok = N > 0;
  const direct = () => P.off || !ok || P.tier === 'low' && aa; // low 档、画布自己带抗锯齿：直接画上去，不多花一趟
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const qs = new THREE.Scene(), qc = new THREE.Camera(), qo = new THREE.Mesh(tri); qo.frustumCulled = false; qs.add(qo); qs.matrixWorldAutoUpdate = false;
  const mat = (name, fs, u) => { const m = new THREE.RawShaderMaterial({ name: 'post_' + name, glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: HEAD + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false }); return m; };
  const V2 = () => ({ value: new THREE.Vector2() }), cam = { tD: { value: null }, uC: { value: new THREE.Vector4() }, uN: V2() };
  const M = {
    // 半分辨率的小图：颜色缩一半，顺便算每一点该虚多少（a：负的是贴着镜头，正的是远处的大厅）
    half: mat('half', `uniform sampler2D tC; ${DEPTH} uniform mat4 uW; uniform vec3 uF; void main(){ vec3 c = textureLod( tC, v, 0. ).rgb; float z = vz( v ); vec3 p = ( uW * vec4( vp( v, z ), 1. ) ).xyz;
  float n = 1. - smoothstep( uF.x * .45, uF.x, z ), far = max( smoothstep( 11.5, 18., abs( p.x ) ), max( smoothstep( -42., -52., p.z ), max( smoothstep( 8.5, 11.5, p.y ), smoothstep( -5.5, -7., p.y ) ) ) ) * smoothstep( 10., 38., z ); o = vec4( c, n > .003 ? -n : far * uF.y ); }`, { tC: { value: null }, ...cam, uW: { value: new THREE.Matrix4() }, uF: { value: new THREE.Vector3(1.6, 1, 0) } }),
    ao: mat('ao', `${DEPTH} uniform vec3 uA; uniform vec2 uP; // uA：半径、每单位多少屏高、画面高；uP：一个像素多大
vec3 nor( vec2 q, vec3 p, float k ) { vec2 e = uP * k; vec3 l = vp( q - vec2( e.x, 0. ) ), r = vp( q + vec2( e.x, 0. ) ), d = vp( q - vec2( 0., e.y ) ), u = vp( q + vec2( 0., e.y ) ); vec3 x = abs( l.z - p.z ) < abs( r.z - p.z ) ? p - l : r - p, y = abs( d.z - p.z ) < abs( u.z - p.z ) ? p - d : u - p; return normalize( cross( x, y ) ); }
void main(){ vec2 q0 = ( floor( gl_FragCoord.xy ) * 2. + .5 ) * uP; vec3 p = vp( q0 ); float z = -p.z, vis = 0.; vec2 pk = vec2( floor( min( z / 64., .999 ) * 255. ) / 255., fract( min( z / 64., .999 ) * 255. ) );
  float R = uA.x * mix( 1., 1.9, smoothstep( 8., 30., z ) ), rp = min( R * uA.y / z, .16 ), fade = smoothstep( 58., 34., z ); if ( fade <= 0. || rp * uA.z < 1.5 ) { o = vec4( 1., pk, 1. ); return; }
  vec3 n = normalize( nor( q0, p, 1. ) + 1.6 * nor( q0, p, 5. ) ), // 近处一小步、远一点一大步的朝向掺着用：米粒、芝麻这种碎的面不会一块明一块暗
  w = normalize( -p ); vec2 g = floor( gl_FragCoord.xy ); float nz = fract( 52.9829189 * fract( dot( g, vec2( .06711056, .00583715 ) ) ) ), n2 = fract( nz * 7.37 + .5 * mod( g.x + g.y, 2. ) ); p += n * z * .0012;
  for ( int s = 0; s < 3; s ++ ) { float a = ( float( s ) + nz ) * 1.0471976; vec2 d2 = vec2( cos( a ), sin( a ) ); vec3 dv = vec3( d2, 0. ), od = dv - dot( dv, w ) * w, ax = normalize( cross( od, w ) ), pn = n - ax * dot( n, ax ); float pl = length( pn ), cn = clamp( dot( pn, w ) / max( pl, 1e-4 ), 0., 1. ), nn = sign( dot( od, pn ) ) * acos( cn );
    for ( int k = 0; k < 2; k ++ ) { float sg = k == 0 ? -1. : 1., hc = cos( nn + sg * 1.5707963 ); for ( int j = 0; j < 4; j ++ ) { float u = ( float( j ) + n2 ) * .25; u = u * u + .012; vec3 e = vp( q0 + sg * d2 * vec2( uP.x / uP.y, 1. ) * u * rp ) - p; float L = length( e ), c = dot( e, w ) / max( L, 1e-4 ); c = mix( c, hc, clamp( L / R * 1.35 - .35, 0., 1. ) ); hc = max( hc, c ); }
      float h = nn + clamp( sg * acos( clamp( hc, -1., 1. ) ) - nn, -1.5707963, 1.5707963 ); vis += pl * .25 * ( cn + 2. * h * sin( nn ) - cos( 2. * h - nn ) ); } }
  o = vec4( mix( 1., clamp( vis / 3. * 1.13, 0., 1. ), fade ), pk, 1. ); }`, { ...cam, uA: { value: new THREE.Vector3() }, uP: V2() }),
    // 接触阴影抹匀，只和差不多远的点混，边不会渗出去
    blur: mat('blur', `uniform sampler2D tA; uniform vec2 uD; float dz( vec4 t ) { return ( t.g + t.b / 255. ) * 64.; } void main(){ vec4 c = textureLod( tA, v, 0. ); float z = dz( c ), s = c.r * .24, w = .24; for ( int i = 1; i < 5; i ++ ) for ( int k = 0; k < 2; k ++ ) { vec4 t = textureLod( tA, v + uD * float( i ) * ( k == 0 ? 1. : -1. ), 0. ); float g = ( i == 1 ? .2 : i == 2 ? .14 : i == 3 ? .08 : .04 ) * exp( -abs( dz( t ) - z ) * 9. / ( .25 + z * .12 ) ); s += t.r * g; w += g; } o = vec4( s / w, c.gb, 1. ); }`, { tA: { value: null }, uD: V2() }),
    // 景深：远处的小圆片只在自己的圈里取，贴着镜头的能化到旁边清楚的东西上面去
    dof: mat('dof', `uniform sampler2D tH; uniform vec2 uP; uniform vec2 uR; void main(){ vec4 c = textureLod( tH, v, 0. ); float me = max( 0., c.a ), t = 1., nt = .001, na = 0.; vec3 s = c.rgb, ns = vec3( 0. ); float j = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ) * 6.2832;
  if ( me > .02 ) for ( int i = 0; i < 12; i ++ ) { float a = float( i ) * 2.39996 + j, r = sqrt( ( float( i ) + .6 ) / 12. ) * me * uR.x; vec4 e = textureLod( tH, v + vec2( cos( a ), sin( a ) ) * r * uP, 0. ); float w = smoothstep( .0, .25, e.a ); s += e.rgb * w; t += w; }
  for ( int i = 0; i < 16; i ++ ) { float a = float( i ) * 2.39996 + j, r = sqrt( ( float( i ) + .5 ) / 16. ) * uR.y; vec4 e = textureLod( tH, v + vec2( cos( a ), sin( a ) ) * r * uP, 0. ); float k = max( 0., -e.a ), w = smoothstep( r - 1.5, r + 1.5, k * uR.y ) * step( .003, k ); ns += e.rgb * w; nt += w; na += w; }
  na = clamp( na / 16. * 1.8, 0., 1. ); o = vec4( mix( s / t, ns / nt, na ), max( na, smoothstep( .03, .35, me ) ) ); }`, { tH: { value: null }, uP: V2(), uR: V2() }),
    // 泛光：只取亮过 1 的部分，一级一级缩小，再一级一级放大叠回来
    hot: mat('hot', `uniform sampler2D tC; uniform vec2 uP; vec3 f( vec2 q ) { vec3 c = min( textureLod( tC, q, 0. ).rgb, 4. ); float m = max( c.r, max( c.g, c.b ) ); return c * smoothstep( .92, 1.5, m ); } void main(){ vec3 a = f( v + uP * vec2( .5, .5 ) ), b = f( v + uP * vec2( -.5, .5 ) ), c = f( v + uP * vec2( .5, -.5 ) ), d = f( v - uP * .5 ); float x = 1. / ( 1. + max( a.r, a.g ) ), y = 1. / ( 1. + max( b.r, b.g ) ), z = 1. / ( 1. + max( c.r, c.g ) ), w = 1. / ( 1. + max( d.r, d.g ) ); o = vec4( ( a * x + b * y + c * z + d * w ) / ( x + y + z + w ), 1. ); }`, { tC: { value: null }, uP: V2() }),
    down: mat('down', `uniform sampler2D tC; uniform vec2 uP; vec3 t( float x, float y ) { return textureLod( tC, v + vec2( x, y ) * uP, 0. ).rgb; } void main(){ o = vec4( t( 0., 0. ) * .25 + ( t( -1.5, -1.5 ) + t( 1.5, -1.5 ) + t( -1.5, 1.5 ) + t( 1.5, 1.5 ) ) * .125 + ( t( 0., 2. ) + t( 2., 0. ) + t( 0., -2. ) + t( -2., 0. ) ) * .0625, 1. ); }`, { tC: { value: null }, uP: V2() }),
    up: mat('up', `uniform sampler2D tC, tB; uniform vec2 uP; uniform float uK; vec3 t( float x, float y ) { return textureLod( tC, v + vec2( x, y ) * uP, 0. ).rgb; } void main(){ vec3 c = t( 0., 0. ) * 4. + ( t( 1., 0. ) + t( -1., 0. ) + t( 0., 1. ) + t( 0., -1. ) ) * 2. + t( 1., 1. ) + t( -1., 1. ) + t( 1., -1. ) + t( -1., -1. ); o = vec4( textureLod( tB, v, 0. ).rgb + c / 16. * uK, 1. ); }`, { tC: { value: null }, tB: { value: null }, uP: V2(), uK: { value: 0.85 } }),
    // 合成
    out: mat('out', `uniform sampler2D tC, tA, tF, tB; ${DEPTH} uniform vec2 uP, uH; uniform vec4 uK; uniform float uT; ${GRADE}
float dz( vec4 t ) { return ( t.g + t.b / 255. ) * 64.; }
float aoUp( float z ) { vec2 q = v * uH - .5, f = fract( q ), b = ( floor( q ) + .5 ) / uH, e = 1. / uH; float s = 0., w = 1e-4; for ( int i = 0; i < 4; i ++ ) { vec2 k = vec2( float( i & 1 ), float( i >> 1 ) ); vec4 t = textureLod( tA, b + k * e, 0. ); float g = ( k.x > .5 ? f.x : 1. - f.x ) * ( k.y > .5 ? f.y : 1. - f.y ); g = ( g + .02 ) / ( .015 + abs( dz( t ) - z ) / ( .2 + z * .1 ) ); s += t.r * g; w += g; } return s / w; }
void main(){ vec3 c = textureLod( tC, v, 0. ).rgb; float l = max( c.r, max( c.g, c.b ) );
  if ( uK.x > 0. ) { float a = aoUp( min( vz( v ), 63.9 ) ); a = pow( a, 1.3 ); { float b = clamp( ( c.r + c.g + c.b ) / 3., 0., 1. ); a = max( a, ( ( a * ( 2.0404 * b - .3324 ) + .6417 - 4.7951 * b ) * a + 2.7552 * b + .6903 ) * a ); } /* 浅色的东西光会弹来弹去，缝里不会全黑：包子褶子、米粒、白盘子 */ a = mix( 1., a, uK.x * ( 1. - smoothstep( .85, 1.25, l ) ) ); c *= pow( vec3( a ), vec3( .92, 1., 1.02 ) ); }
  if ( uK.y > 0. ) { vec4 d = textureLod( tF, v, 0. ); c = mix( c, d.rgb, d.a * uK.y ); }
  c = min( c, 1. ); if ( uK.z > 0. ) { vec3 b = textureLod( tB, v, 0. ).rgb * uK.z; b = b / ( 1. + b * 2.2 ); /* 大片的光压住：蜡烛贴到镜头前也只是一圈，不糊成一团 */ c = c + b * ( 1. - c * .75 ); }
  c = feastGrade( c, v, uK.w ); float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); o = vec4( c + ( n - .5 ) / 255., 1. ); }`, { tC: { value: null }, tA: { value: null }, tF: { value: null }, tB: { value: null }, ...cam, uP: V2(), uH: V2(), uK: { value: new THREE.Vector4() }, uT: { value: 0 } }),
  };
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, ...o });
  const free = () => { if (!T) return; for (const t of Object.values(T).flat()) { t.depthTexture?.dispose(); t.dispose(); } T = null; };
  const build = () => { // 画布大小变了就重配
    free(); const w = W >> 1, h = H >> 1, d = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); T = { main: rt(W, H, { samples: N, depthBuffer: true, depthTexture: d }), half: rt(w, h), a0: rt(w, h, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), a1: rt(w, h, { type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), dof: rt(w, h), dn: [], up: [] };
    T.main.isXRRenderTarget = true; T.main.texture.colorSpace = THREE.SRGBColorSpace; // 告诉 three：这张图当屏幕用。色调映射、转 sRGB 照旧在每样东西画的时候做，用的着色器和直接上屏一模一样，不用多编译一遍
    for (let i = 0, a = w >> 1, b = h >> 1; i < 5; i++, a >>= 1, b >>= 1) { T.dn.push(rt(a, b)); if (i < 4) T.up.push(rt(a, b)); }
  };
  const pass = (m, to) => { qo.material = m; r.setRenderTarget(to); raw(qs, qc); }, px = (u, t) => u.value.set(1 / t.width, 1 / t.height);
  const fit = () => { r.getDrawingBufferSize(sz); if (sz.x !== W || sz.y !== H) { W = sz.x; H = sz.y; if (T) free(); } };
  // 画完主场景以后的那几趟
  const after = c => {
    const pj = c.projectionMatrix.elements, ai = r.info.autoReset, tm = r.toneMapping; r.info.autoReset = false; cam.tD.value = T.main.depthTexture; cam.uC.value.set(pj[0], pj[5], pj[8], pj[9]); cam.uN.value.set(c.near, c.far);
    // 在城外、巷子里（开场）：尺寸差太多，接触阴影和景深都不做，进了大厅再慢慢出来
    const room = c.near > 0.3 ? 0 : THREE.MathUtils.clamp((74 - c.position.z) / 18, 0, 1), kA = on.ao * room, kD = on.dof * room, kB = on.bloom, U = M.out.uniforms; P.live = { ao: kA, dof: kD, bloom: kB };
    const C = T.main.texture;
    if (kA > 0) { const u = M.ao.uniforms; u.uA.value.set(AO_R, pj[5] * 0.5, H); u.uP.value.set(1 / W, 1 / H); pass(M.ao, T.a0); M.blur.uniforms.tA.value = T.a0.texture; M.blur.uniforms.uD.value.set(2 / W, 0); pass(M.blur, T.a1); M.blur.uniforms.tA.value = T.a1.texture; M.blur.uniforms.uD.value.set(0, 2 / H); pass(M.blur, T.a0); }
    if (kD > 0) { const u = M.half.uniforms; u.tC.value = C; u.uW.value.copy(c.matrixWorld); u.uF.value.set(Math.min(1.35, P.mouse * 0.42), 1, 0); pass(M.half, T.half); const d = M.dof.uniforms; d.tH.value = T.half.texture; px(d.uP, T.half); d.uR.value.set(H * 0.0019, H * 0.0075); pass(M.dof, T.dof); }
    if (kB > 0) { const h = M.hot.uniforms; h.tC.value = C; h.uP.value.set(2 / W, 2 / H); pass(M.hot, T.dn[0]); for (let i = 1; i < 5; i++) { M.down.uniforms.tC.value = T.dn[i - 1].texture; px(M.down.uniforms.uP, T.dn[i - 1]); pass(M.down, T.dn[i]); } let b = T.dn[4]; for (let i = 3; i >= 0; i--) { M.up.uniforms.tC.value = b.texture; px(M.up.uniforms.uP, b); M.up.uniforms.tB.value = T.dn[i].texture; pass(M.up, T.up[i]); b = T.up[i]; } }
    U.tC.value = C; U.tA.value = T.a0.texture; U.tF.value = T.dof.texture; U.tB.value = T.up[0].texture; U.uP.value.set(1 / W, 1 / H); U.uH.value.set(T.a0.width, T.a0.height); U.uK.value.set(kA * P.kA, kD, kB * P.kB, P.vig); pass(M.out, null); r.info.autoReset = ai; r.toneMapping = tm;
  };
  P.kA = 0.85; P.kB = 0.62;
  P.set = (f, now = false) => { for (const k in want) if (f?.[k] !== undefined) { want[k] = +f[k]; if (now) on[k] = want[k]; } };
  P.near = d => { P.mouse = d; };
  const ease = () => { const n = performance.now(), d = Math.min(0.1, (n - last) / 1000); last = n; for (const k in want) if (on[k] !== want[k]) on[k] = still ? want[k] : THREE.MathUtils.clamp(on[k] + Math.sign(want[k] - on[k]) * d / 0.6, 0, 1); };
  r.render = (s, c) => {
    if (s !== scene || r.getRenderTarget() !== null || !c.isPerspectiveCamera) return raw(s, c); fit(); ease(); OUT[1] = 1 / W; OUT[2] = 1 / H; OUT[3] = P.vig;
    if (direct()) { OUT[0] = 1; return raw(s, c); }
    OUT[0] = 0; if (!T) build(); r.getViewport(vpt); const small = vpt.z < W - 1 || vpt.w < H - 1; // 加载时一小块一小块先画一遍的那种：画在同一张图的小角上，不走后期
    if (small) T.main.viewport.copy(vpt); r.setRenderTarget(T.main); raw(s, c); if (small || P.quick) { T.main.viewport.set(0, 0, W, H); r.setRenderTarget(null); return; } after(c); r.setRenderTarget(null);
  };
  // 几个后期着色器先编好
  P.ready = ok ? Promise.all(Object.values(M).map(m => { const o = new THREE.Mesh(tri, m), s = new THREE.Scene(); s.add(o); return r.compileAsync(s, qc); })).catch(() => { }) : Promise.resolve();
  P.T = () => T; P.M = M; P.ok = ok; P.aa = aa; P.samples = N; return P;
}
