// 开场的城堡外景（任务单 33，代号 OUT）。光和颜色都在 Blender 里烘好了，网页只补「会变的」：看角度变的高光、积水倒影、火光灯光闪、云在走、灯笼晃、门能开。
//   const O = await makeOutside(scene, renderer, tier, { step, load })
//     → { out, sky, doors: [左, 右], seam: true, update(T, cam, off, open, flash), loadNear(), dispose(), info }
//   update：T 开场第几秒；cam 镜头；off 推门前等了几秒（火和灯接着晃）；open 门开了多少，0 虚掩（11 度）→ 1 全开（89 度）
// 坐标和游戏一样：x 右、y 上、z 朝镜头，1 = 10 厘米；大门在 z=200，地面 y=-7.5。
// 数据在 assets/outside：mesh.档.bin 网格；*_c 烘好的光和颜色（三次方根存的）；*_n 朝向和粗糙；*_g 灯笼、火、门缝各占多少光；near* 门板下半截近看；env 倒影用的环境；detail 石头近看的细节。
// 两段：大门这一片（mesh.档.bin）走近了要经得起看，高光现算；别的（meshF.档.bin：楼、城墙、山、整条桥）是从第一眼、半路两个机位把画面直接拍成贴图，网页里照原样投回去，不算光。
// 先下后下：makeOutside 只下第一眼用得到的（精细档先拿大门的流畅版顶着）；loadNear() 再下大门精细的、门板近看的、半路机位的，镜头过桥以前（开场第 1.4 秒前最好，最晚 3 秒）调一次。
// 一共 7 种着色器：石头木头铜（BASE）、门板（BASE+LEAF）、湿地面（BASE+FLOOR）、发光的小片（GLOW）、远处的（FAR）、透明的大片（SHEET：云、最远的山、松树）、天（SKY）；火苗借 hall.js 的那种。没有加灯。
import * as THREE from 'three'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'; import { flameMesh } from './hall.js';

const Y0 = -7.5, DIR = new URL('../assets/outside/', import.meta.url).href, V3 = (x, y, z) => new THREE.Vector3(x, y, z), V4 = (x, y, z, w) => new THREE.Vector4(x, y, z, w);
export const HINGE = { x: 18.4, y: Y0 + .15, z: 197.9, a0: 11, a1: 78 };
const LAMP = [[18.5, 52.2, 219], [-18.5, 52.2, 219]]; // 门前两只灯笼的挂点
// 高光用的灯，数值照 Blender 里那几盏算的：在哪、多大、归哪一组（0 灯笼 1 火 2 别的）、颜色乘亮度。流畅档只算前 7 盏
const LIGHTS = [[-18.5, 43.8, 219, 4.5, 0, 68, 37, 16], [18.5, 43.8, 219, 4.5, 0, 68, 37, 16], [0, 46, 246, 3.6, 2, 32, 22, 13], [0, 4, 268, 14, 2, 3.2, 2.3, 1.5], [-567, 697, 663, 123, 2, 10, 12.5, 14], [-57, 8.6, 217, 1.5, 1, 134, 75, 33], [57, 8.6, 217, 1.5, 1, 134, 75, 33], [-38, 30, 203.6, .7, 1, 120, 67, 30], [38, 30, 203.6, .7, 1, 120, 67, 30], [-21, 10.6, 247, .8, 1, 306, 171, 76], [21, 10.6, 247, .8, 1, 306, 171, 76]];
const FIRES = [[-57, 4.6, 217, 5.2], [57, 4.6, 217, 5.2], [-38, 28.1, 203.6, 3], [38, 28.1, 203.6, 3], ...[-98, 34.5, 170, 3.5, -170, 27.7, 205, 4.2, 106, 48.5, 164.2, 3.5, 186, 25.7, 187.2, 4.2].reduce((L, v, i) => (i % 4 ? L[L.length - 1].push(v) : L.push([v]), L), []), ...[247, 299, 338, 403, 442, 507, 572, 624, 689, 754].map(z => [-21, 8.4, z, z === 754 ? 3.8 : 3.4]), ...[247, 286, 351, 403, 468, 520, 598].map(z => [21, 8.4, z, 3.4])]; // 门前、城墙上、桥两边的火盆

const VS = `
attribute vec4 pos; attribute vec2 st; uniform vec4 uQ; uniform vec3 uFT[ NF ]; uniform vec3 uFB[ NF ];
varying vec2 vUv; varying vec3 vW; flat varying vec3 vT; flat varying vec3 vB; flat varying float vM; flat varying float vN; uniform float uPlain; varying vec3 vL;
void main() {
  float id = max( 0., floor( pos.w * .25 + .001 ) ); vM = pos.w - id * 4.; int k = int( id ); vN = abs( id - uPlain ) < .5 ? 1. : 0.; vec3 p = pos.xyz * uQ.w + uQ.xyz; vL = p; mat3 m = mat3( modelMatrix ); vT = m * uFT[ k ]; vB = m * uFB[ k ];
  vec4 w = modelMatrix * vec4( p, 1. ); vW = w.xyz; vUv = ( st + 32768. ) / 65535.; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = `
uniform sampler2D tC, tN, tG, tE, tD, tK; uniform float uS, uGain, uRefl, uOpen, uEnv; uniform vec3 uFl; uniform vec4 uP[ NL ]; uniform vec3 uK[ NL ]; uniform vec3 uGold; uniform float uSlit;
varying vec2 vUv; varying vec3 vW; flat varying vec3 vT; flat varying vec3 vB; flat varying float vM; flat varying float vN; varying vec3 vL;
#ifdef LEAF
uniform sampler2D tNC, tNN; uniform vec4 uNear; uniform float uNearK;
#endif
#ifdef FLOOR
uniform sampler2D tR, tO, tF; uniform vec4 uOB; uniform vec3 uRes; uniform float uWet;
vec3 dec( vec3 c, float s );
// 离得远时不另画一遍倒影：把城堡正面当成立在 z=200 的一张画，反射的视线打到哪就取哪
vec3 front( vec3 p, vec3 R, float lod ) { vec2 h = p.xy + R.xy * ( 200. - p.z ) / min( R.z, -1e-3 ), q = vec2( ( h.x + 128. ) / 256., ( 184. - h.y ) / 192. ); float tx = ( sign( R.x ) * 20.5 - p.x ) / ( abs( R.x ) < 1e-3 ? 1e-3 : R.x ), tz = ( 200. - p.z ) / min( R.z, -1e-3 ), y = p.y + R.y * tx, rl = smoothstep( 3.6, 2.2, y ) * step( 0., tx ) * step( tx, tz ); /* 两边的桥栏也映在水里：左边背光，右边有月光 */ return mix( mix( vec3( .010, .016, .026 ), dec( textureLod( tF, clamp( q, .004, .996 ), lod ).rgb, 24. ), smoothstep( 0., .06, min( q.x, 1. - q.x ) ) * smoothstep( 0., .05, q.y ) ), R.x < 0. ? vec3( .012, .009, .007 ) : vec3( .040, .046, .054 ), rl ); }
#endif
#ifdef LEAF
#define SKYT vec3( .80, .72, .60 )
#else
#define SKYT vec3( 1. )
#endif
const vec3 LUM = vec3( .2126, .7152, .0722 );
vec3 dec( vec3 c, float s ) { return c * c * c * s; }
// 环境：五层叠在一张里，第一层清楚、往下越来越糊
vec3 envAt( vec3 d, float r ) {
  vec2 u = vec2( atan( d.x, -d.z ) / 6.2831853 + .5, acos( clamp( d.y, -1., 1. ) ) / 3.14159265 ); u.x = clamp( u.x, .002, .998 ); float l = clamp( r * 4.8 - .55, 0., 4. ); float a = floor( min( l, 3.999 ) ), f = l - a; float v = clamp( u.y, .02, .98 );
  vec2 A = a < .5 ? vec2( u.x, v * .5 ) : vec2( u.x, .5 + ( a - 1. + v ) * .125 ), B = vec2( u.x, .5 + ( a + v ) * .125 );
  return mix( dec( textureLod( tE, A, 0. ).rgb, 24. ), dec( textureLod( tE, B, 0. ).rgb, 24. ), f );
}
vec3 brdf( vec3 F0, float r, float nv ) { vec4 q = r * vec4( -1., -.0275, -.572, .022 ) + vec4( 1., .0425, 1.04, -.04 ); float a = min( q.x * q.x, exp2( -9.28 * nv ) ) * q.x + q.y; vec2 b = vec2( -1.04, 1.04 ) * a + q.zw; return F0 * b.x + b.y; }
void main() {
  #if !defined(FLOOR) && !defined(LEAF)
  if ( vM < -.5 ) {
    // 贴身飞过的铸铁火盆。用局部半径取整圈光，不再拼接朝里和朝外两张照片。
    vec2 xz = ( vUv - .5 ) * 6.5535;
    float radius = length( xz ), h = vW.y - 6.97;
    vec2 n = xz / max( radius, .001 );
    // 锤痕贴着盆身走。下半截接石柱的暗，磨亮的上唇只吃盆心的火。
    vec2 uv = vW.xz * .165 + h * vec2( .032, .147 );
    vec3 patina = texture2D( tD, uv * .55 ).rgb;
    float grain = texture2D( tD, uv * 2.6 ).b;
    vec2 marks = sin( xz * 17. + vec2( h * 14., -h * 11. ) + patina.rg * 5. );
    float wear = clamp( ( patina.r + grain - .82 ) * 1.7 + .16 * marks.x * marks.y, 0., 1. );
    float sky = pow( max( 0., dot( n, vec2( -.95, .31 ) ) ), 4. );
    vec3 view = normalize( cameraPosition - vW );
    float edge = pow( 1. - clamp( dot( view, normalize( vec3( n.x, -.64, n.y ) ) ), 0., 1. ), 3. );
    float bevel = smoothstep( 1.74, 1.91, h );
    float band = 1. - smoothstep( .023, .075 + fwidth( h ), abs( h - 1.56 ) );
    vec3 iron = mix( vec3( .012,.008,.006 ), vec3( .09,.036,.011 ), wear );
    iron *= ( .38 + .83 * smoothstep( -.25, 1.85, h ) ) * ( .56 + .65 * sky + .18 * marks.x * marks.y );
    iron += vec3( .05,.09,.155 ) * edge * ( .28 + .88 * sky );
    float fire = .042 * exp( 1.75 * ( h - 1.75 ) ) + .36 * bevel + .094 * band;
    fire += .38 * ( 1. - smoothstep( 1.62, 1.98, radius ) ) * smoothstep( .9, 1.3, h );
    iron += vec3( 1., .406, .083 ) * ( 1. + uFl.y ) * fire * ( .75 + .50 * wear );
    gl_FragColor = vec4( iron * uGain, 1. );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  #endif
  vec3 c = dec( texture2D( tC, vUv ).rgb, uS ), g = texture2D( tG, vUv ).rgb; vec3 nr = texture2D( tN, vUv ).rgb;
  #ifdef FLOOR
  { float up = smoothstep( .40, .80, abs( normalize( cross( dFdx( vW ), dFdy( vW ) ) ).y ) ); if ( up < 1. ) { vec3 q = dec( textureLod( tC, vUv, 4. ).rgb, uS ) * ( .35 + 1.1 * texture2D( tD, vec2( vW.x + vW.z, vW.y ) * .17 ).b ); c = mix( q, c, up ); nr = mix( vec3( .5, .5, .85 ), nr, up ); } } // 石板的侧面：贴图是从上往下拍的，侧面会拉成一条条，换成糊开的底色加石头纹
  #endif
  #ifdef LEAF
  { vec2 q = ( vL.xy - uNear.xy ) * uNear.zw; float k = uNearK * vN * smoothstep( 1., .94, q.y ); if ( k > .001 && q.y < 1. ) { q.y = 1. - q.y; c = mix( c, dec( texture2D( tNC, q ).rgb, 4. ), k ); nr = mix( nr, texture2D( tNN, q ).rgb, k ); } }
  #endif
  vec3 V = cameraPosition - vW; float dist = length( V ); V /= dist; float rough = clamp( nr.b * ( vM > .5 ? .95 : 1. ), .05, 1. );
  float near = smoothstep( 60., 8., dist ), metal = step( .5, vM );
  vec2 n2 = nr.xy * 2. - 1.;
  #ifdef FLOOR
  float wet = smoothstep( .20, .07, rough ) * uWet; vec2 dq = vW.xz * .115; vec3 dt = texture2D( tD, dq ).rgb, dt2 = texture2D( tD, dq * 4.3 + .37 ).rgb; float top = smoothstep( .62, .92, sqrt( max( 0., 1. - dot( n2, n2 ) ) ) ), dk = ( 1. - wet ) * smoothstep( 90., 10., dist ) * top;
  n2 += ( ( dt.xy - .5 ) * 1.1 + ( dt2.xy - .5 ) * .7 * near ) * dk; c *= 1. + ( ( dt.b - .5 ) * 1.3 + ( dt2.b - .5 ) * .9 * near ) * dk * .8;
  #else
  #ifdef LEAF
  vec2 sq = vL.xy;
  #else
  vec2 sq = vec2( dot( vW, vT ), dot( vW, vB ) );
  #endif
  { // 旧漆的细裂纹：只画在红漆上，一片有一片没有
    float red = smoothstep( .70, .86, 1. - max( c.g, c.b ) / max( c.r, 1e-4 ) ) * ( 1. - metal ) * smoothstep( .80, .62, rough ); float ck = texture2D( tK, sq * vec2( .125, .0625 ) ).r * smoothstep( .44, .56, texture2D( tD, sq * .013 + .21 ).b ) * red; c *= 1. - .54 * ck; rough = mix( rough, .85, ck ); }
  { vec2 dq = sq * .16; vec3 dt = texture2D( tD, dq ).rgb; float dk = ( 1. - .75 * metal ) * smoothstep( .1, .45, rough ) * smoothstep( 110., 12., dist ); n2 += ( dt.xy - .5 ) * .9 * dk; c *= 1. + ( dt.b - .5 ) * 1.1 * dk;
    #ifdef LEAF
    // 旧铜表面各处磨损不同。用原有的细纹打散门缝映在铜钉上的整条亮带。
    rough = mix( rough, clamp( rough + .080 + .32 * ( dt.b - .5 ), .38, .75 ), near * metal );
    #endif
  }
  #endif
  float nz = sqrt( max( .02, 1. - dot( n2, n2 ) ) ); vec3 N = normalize( vT * n2.x + vB * n2.y + cross( vT, vB ) * nz ); float NV = clamp( dot( N, V ), .02, 1. );
  float occ = clamp( max( c.r, max( c.g, c.b ) ) * 7., 0., 1. ); if ( metal > .5 ) occ = clamp( max( c.r, c.g ) * 3.2 - .06, 0., 1. ); vec3 base = c; c *= 1. + dot( g, uFl );
  vec3 F0 = metal < .5 ? vec3( .04 ) : ( vM < 2.5 ? vec3( .36, .155, .019 ) : vec3( .34, .31, .28 ) ) * ( vM > 2.5 ? 1. : mix( .08, 1., smoothstep( .80, .42, rough ) ) );
  vec3 F = brdf( F0, rough, NV ), R = reflect( -V, N ), S = vec3( 0. );
  #ifdef LEAF
  { vec3 gl = vec3( 0., 14., 168. ) - vW; float d2 = dot( gl, gl ); float ndl = max( 0., dot( N, gl ) / sqrt( d2 ) ); c = c * ( 1. - .45 * uOpen ) + base * mix( vec3( 1. ), uGold, .5 ) * uOpen * min( 1.1, ndl * 170. / ( d2 + 120. ) ); }
  #endif
  #ifdef FLOOR
  { // 积水和湿石头：把上面的东西倒着画一遍，按粗糙度糊开，竖着拉长
    vec2 q = ( vW.xz - uOB.xy ) * uOB.zw; if ( uOpen > .001 && q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1. ) c += dec( texture2D( tO, q ).rgb, 4. ) * uOpen * ( .7 + .3 * dt.b * 2. );
    { vec2 s = gl_FragCoord.xy / max( uRes.xy, vec2( 1. ) ); float rr = mix( .40, .02, wet ); vec2 off = N.xz * vec2( .10, .16 ) * mix( .55, .12, wet ) * smoothstep( 0., 30., dist + 6. ); s += off * vec2( 1., -1. );
      // 水面不作平镜。微波和石纹错开倒影的边，推门时亮线跟着退。
      s += vec2( .004, .010 ) * wet * ( dt.xy + .55 * dt2.yx - .775 );
      float st = mix( .20, .004, wet ), lod = mix( log2( uRes.y / 1080. ) + 4.6, 1.65, wet ); rough = mix( max( rough, .34 ), rough, wet ); vec3 Rm = reflect( - V, normalize( mix( vec3( 0., 1., 0. ), N, mix( .5, .25, wet ) ) ) ), r = vec3( 0. );
      // 镜面里没有门板的像素只能看到门洞之后。沿反射光线求巷口、第一排灯和圆门的位置。
      float openSky = 0.;
      vec3 alley = vec3( .019, .015, .017 );
      if ( uOpen > .001 ) {
        vec2 slope = Rm.xy / max( .04, -Rm.z );
        vec2 a = vW.xy + slope * ( vW.z - 194.56 );
        openSky = smoothstep( .001, .021, uOpen ) * ( 1. - smoothstep( 16.5, 19.8, abs( a.x ) ) ) * ( 1. - smoothstep( 50., 55., a.y ) );
        vec2 moon = vW.xy + slope * ( vW.z - 89.5 ) - vec2( 0., 5. );
        vec2 light = vW.xy + slope * ( vW.z - 169. );
        light = vec2( abs( light.x ) - 12., light.y - 13. );
        alley += vec3( .61, .235, .036 ) * exp( -.0008 * dot( moon, moon ) );
        alley += vec3( .16, .063, .012 ) * exp( -.08 * a.x * a.x ) * smoothstep( .015, .15, uOpen );
        alley += vec3( 1., .26, .047 ) * smoothstep( .11, .23, uOpen ) * exp( -.036 * dot( light, light ) );
      }
      float w = 0.; for ( int i = - TAP; i <= TAP; i ++ ) { float t = float( i ) / float( TAP ), k = 1. - .7 * t * t; vec3 e = front( vW, Rm + vec3( 0., ( 1. - wet ) * t * .30, 0. ), mix( 3.2, .4, wet ) ); e = mix( e, alley, openSky ); if ( uRes.z > .01 ) { vec4 q4 = textureLod( tR, clamp( s + vec2( 0., t * st ), .002, .998 ), lod ); e = mix( e, q4.rgb + e * clamp( 1. - q4.a, 0., 1. ), uRes.z ); } r += e * min( 1., mix( 1.7, 40., wet ) / max( e.r, 1e-3 ) ) * k; w += k; } r /= w;
      float fr = brdf( vec3( mix( .04, .025, wet ) ), rr, max( .02, V.y + ( N.y - 1. ) * .4 ) ).x * mix( .80, 1., wet ); c = c * ( 1. - fr ) + r * fr;
      // 桥心漏光的反射，沿石缝细碎地拉向镜头。
      float path = 1. - smoothstep( 5., 17., abs( vW.x ) );
      c += vec3( .080, .033, .009 ) * path * smoothstep( 295., 420., vW.z ) * ( 1. - smoothstep( 450., 665., vW.z ) ) * (.23 + .77 * wet) * dt.b;
      vec3 Rr = reflect( - V, normalize( mix( vec3( 0., 1., 0. ), N, .55 ) ) ); float zd = max( .5, vW.z - 198. ), xh = vW.x + Rr.x / max( .05, - Rr.z ) * zd, wd = .9 + .15 * zd; c += vec3( 1.9, 1.12, .34 ) * uSlit * ( 1. - wet ) * exp( - xh * xh / ( wd * wd ) ) * 1.6 / wd * mix( .12, 1., smoothstep( 198.4, 200., vW.z ) ) * min( 1., fr * 4. ) * top * smoothstep( .55, .92, abs( normalize( cross( dFdx( vW ), dFdy( vW ) ) ).y ) ) * mix( .3, 1., smoothstep( 6., 26., zd ) ) * ( .55 + .9 * dt.b ); } // 门缝是一条竖着的亮线，糙石头把它摊成一片金光
  }
  #else
  S += envAt( R, rough ) * F * uEnv * mix( .12, 1., occ ) * ( metal > .5 ? vec3( 1. ) : SKYT );
  #endif
  for ( int i = 0; i < NL; i ++ ) { // 灯和火的亮斑：当成一个个小球
    vec3 L = uP[ i ].xyz - vW; float d = length( L ); L /= d; float NL_ = dot( N, L ); if ( NL_ <= 0. ) continue; vec3 H = normalize( L + V ); float a = max( rough * rough, .004 ), a1 = clamp( a + uP[ i ].w / ( 2. * d ), 0., 1. ), a2 = a1 * a1, NH = max( dot( N, H ), 0. ), t = NH * NH * ( a2 - 1. ) + 1.;
    float D = a2 / ( 3.14159 * t * t ) , k = ( rough + 1. ) * ( rough + 1. ) / 8., G = .25 / ( ( NL_ * ( 1. - k ) + k ) * ( NV * ( 1. - k ) + k ) ), vis = clamp( ( i < 2 ? g.x : i < 5 ? .5 : g.y ) * 2.4 + .05, 0., 1. ) * occ; if ( i == 4 ) { float q = max( 0., 59. - vW.y ) / .697; vec2 e = vW.xz + vec2( -.567, .443 ) * q; if ( vW.y < 59. ) vis *= 1. - smoothstep( 46., 42., abs( e.x ) ) * smoothstep( 227., 223., e.y ) * smoothstep( 190., 194., e.y ); } vec3 f = F0 + ( 1. - F0 ) * pow( 1. - max( dot( V, H ), 0. ), 5. );
    #ifdef LEAF
    if ( i < 2 ) vis *= mix( 1., .24, metal * step( vW.x * uP[ i ].x, 0. ) );
    #endif
    S += min( uK[ i ] * f * ( D * G * NL_ * vis * 3.14159 * uP[ i ].w * uP[ i ].w / ( d * d ) ), vec3( 7. ) ); }
  #ifndef FLOOR
  if ( uSlit > .01 && vW.z > 194. && vW.z < 213. && abs( vW.x ) < 24. ) { // 门缝是一条竖着的灯：朝它那一侧被染上一点暖色
    float yy = clamp( vW.y, -7., 50. ), up = smoothstep( 56., 20., vW.y ); vec2 l = vec2( 0., 199.7 ) - vW.xz; float d = length( l ) + .02; vec3 L = vec3( l.x / d, 0., l.y / d ); float nd = max( 0., dot( N, L ) * .85 + .15 );
    c += base / ( dot( base, LUM ) + .05 ) * vec3( 1., .52, .15 ) * ( .055 * uSlit * up * nd / ( .10 + d * .32 ) );
    vec3 q = vec3( 0., clamp( vW.y + R.y / max( .1, length( R.xz ) ) * d, -7., 50. ), 199.7 ) - vW; float qd = length( q ); vec3 H = normalize( q / qd + V ); float a = clamp( rough * rough + .22 / qd, .02, 1. ), a2 = a * a, nh = max( 0., dot( N, H ) ), t = nh * nh * ( a2 - 1. ) + 1.; float line = a2 / ( t * t ) * nd * .14 / ( .25 + d * .22 ); // 门钉在缝的外侧，只收到柔光。直接反射整条线会在每一颗上重复一个 S。
    #ifdef LEAF
    line = mix( line, nd * .094 / ( .32 + .25 * d ), metal );
    #endif
    S += F0 * vec3( 1.5, .80, .24 ) * uSlit * up * line / ( 1. + .48 * line ) * mix( .5, 1., occ ); }
  #endif
  #ifdef LEAF
  S *= mix( 1., mix( .30, .16, metal ) + .10 * smoothstep( .10, .5, NV ), smoothstep( .15, .8, uOpen ) ); // 门开了以后，门板对着的是暗的门洞，不再映着外面的天和火
  // 暗处留住朱漆，铜钉和门环只让受光的一侧发亮。
  c = c * mix( .66, .055, metal ) + S * mix( .56, .87, metal );
  #else
  c = c * mix( .92, .07, metal ) + S;
  #endif
  if ( uRefl > .5 ) { gl_FragColor = vec4( c, 1. ); return; }
  gl_FragColor = vec4( c * uGain, 1. );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// 发光的小片：灯笼和火周围的光晕（kind 0）、门缝里的金光（kind 1）
const GV = `uniform float uGapW; attribute vec4 a; attribute vec4 b; attribute vec3 k; varying vec2 v; varying vec4 vB; varying vec3 vK; 
void main() { v = position.xy; vB = b; vK = k;
  if ( b.y > .5 ) { gl_Position = projectionMatrix * viewMatrix * vec4( a.xyz + vec3( position.x * a.w * ( b.x > 2.5 ? 1. : uGapW ), position.y * b.w, 0. ), 1. ); return; }
  vec4 p = viewMatrix * vec4( a.xyz, 1. );
  if ( b.x > .5 ) {
    float q = min( 1., 80. / max( 1., -p.z ) ); vK *= q * sqrt( q );
    // 贴着盆心立起来，不能把圆晕平移到盆壁前面。
    vec3 side = normalize( vec3( cameraPosition.z - a.z, 0., a.x - cameraPosition.x ) );
    p = viewMatrix * vec4( a.xyz + ( side * position.x + vec3( 0., position.y, 0. ) ) * a.w, 1. );
  } else { p.xy += position.xy * a.w; p.z += b.w; }
  gl_Position = projectionMatrix * p;
}`;
// 只改城堡的火焰顶点。大厅的火苗会向相机挪一截，在桥上斜着贴近时会穿出铁盆。
const FIREV = `
uniform float T;
attribute vec4 a;
attribute vec2 b;
attribute float vis;
varying vec2 vP;
varying float vL, vS, vG, vF, vD, vH;
void main() {
  vec3 eye = cameraPosition - a.xyz, side = normalize( vec3( eye.z, 0., -eye.x ) );
  float radius = max( b.x * ( 1. + .0004 * max( 0., length( eye ) - 6. ) ), a.w * .6 );
  vP = position.xy * radius / a.w;
  vL = radius / a.w;
  vS = fract( sin( dot( a.xz, vec2( 12.98, 78.2 ) ) ) * 4375.5 );
  vF = 1. + .16 * sin( T * ( 9. + 3. * vS ) + vS * 50. ) * sin( T * 5.3 + vS * 20. );
  vH = vis;
  vG = b.y * vis;
  vD = -( viewMatrix * vec4( a.xyz, 1. ) ).z;
  vec3 w = a.xyz + ( side * position.x + vec3( 0., position.y, 0. ) ) * radius;
  gl_Position = projectionMatrix * viewMatrix * vec4( w, 1. );
}`;
const GF = `uniform vec3 uFl; uniform float uGain, uRefl, uSlit, uGapW; uniform vec4 uSeam; varying vec2 v; varying vec4 vB; varying vec3 vK;
void main() { vec3 c; float al = 0.;
  if ( vB.y > .5 ) {
    // 门后漏光和门前光晕都投回内沿。斜着从右肩看过去，两层光也对齐。
    bool halo = vB.x > 2.5;
    vec3 plane = halo ? vec3( 6., 22., 199.4 ) : vec3( 2.10 * uGapW, 23., 192.2 );
    vec2 xy = vec2( v.x * plane.x, v.y * vB.w + plane.y );
    vec2 p = mix( cameraPosition.xy, xy, ( cameraPosition.z - 194.56 ) / max( .01, cameraPosition.z - plane.z ) );
    float f = uSeam.x, kick = uSeam.y, y = p.y, h = 1. - smoothstep( 10., 34., abs( y - 22. ) );
    float wave = sin( y * .91 + .46 ) + .48 * sin( 2.8 * y + sin( .72 * y ) );
    float x = p.x - ( .026 * wave * f + .079 * kick );
    if ( halo ) {
      c = vK * uSlit * ( .36 + .64 * h ) * exp( -abs( x ) * mix( 2.9, 1.18, f ) );
    } else {
      // 门板的毛边遮住几段光芯。远处小于一像素时保留一线暗金。
      float chip = smoothstep( .46, .95, sin( y * 5.7 + 1.9 * wave ) ) * smoothstep( .1, .8, sin( y * 1.32 + .72 ) );
      float w = mix( .106, .275, f ) * ( 1. + .145 * wave - .30 * chip + .2 * kick + .16 * uSeam.w );
      float edge = min( .42, .065 + .6 * fwidth( p.x ) );
      float core = 1. - smoothstep( w - edge, w + edge, abs( x ) );
      float light = ( .32 + .26 * h ) * ( 1. - .21 * chip ) * ( .94 + .06 * sin( 1.63 * y ) );
      vec3 side = vec3( .20, .094, .045 ) * exp( -abs( x ) * 2.1 );
      c = vK * mix( side, vec3( 1., .97, .84 ) * light, core ) * uSlit;
      al = uSeam.z;
    }
  }
  else { float r = length( v ), f = max( 0., 1. - r ); c = vK * f * f * ( .25 + .75 * f * f ) * ( 1. + ( vB.x < .5 ? uFl.x : uFl.y ) ); }
  if ( uRefl > .5 ) { gl_FragColor = vec4( vB.y > .5 && vB.y < 1.5 && vB.x < 2.5 ? c * 2.6 : c, al ); return; } // 门缝后面那片金光在 Blender 里亮得多，倒影里按真的算
  gl_FragColor = vec4( c * uGain, 1. );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = al;
}`;

// ───────── 远处的（楼、城墙、山、半路和近处的桥栏）：颜色和光整个是拍好的，按当时的机位投回去；加一层会动的云影和按高低积起来的雾
const FOGG = `
uniform vec3 uMz;
// 和 Blender 那边一样的雾：贴着云海最厚，越高越薄；靠月亮那边亮。返回 (颜色, 多浓)
vec4 fogAt( vec3 p ) { vec3 d = p - cameraPosition; float L = length( d ); d /= L; const float hs = 150., yb = -70.; float a = exp( -clamp( ( cameraPosition.y - yb ) / hs, -1.2, 12. ) ), b = exp( -clamp( ( p.y - yb ) / hs, -1.2, 12. ) ), dy = p.y - cameraPosition.y, m = abs( dy ) > 1. ? ( a - b ) * hs / dy : a, s = max( 0., L - 420. ), tau = pow( s / 1500., 1.35 ) + s * m * 2.6e-4;
  float w = clamp( dot( normalize( vec3( d.x, 0., d.z ) ), uMz ) * .5 + .5, 0., 1. ); w *= w * w * w * w; return vec4( mix( FC0, FC1, w ) * ( .55 + .55 * smoothstep( 260., -160., p.y ) ), 1. - exp( -tau ) ); }`;
const CLOUD = `
// 云慢慢往右流：同一张图错开半拍取两次，轮流淡入淡出，看不出从哪接上。wp：贴图里给竖屏左下角那一块（离镜头最近）多留了像素，横竖各折两下
float wp( float x, vec4 k ) { return x < k.x ? x * k.z / k.x : x < k.y ? k.z + ( x - k.x ) * ( k.w - k.z ) / ( k.y - k.x ) : k.w + ( x - k.y ) * ( 1. - k.w ) / ( 1. - k.y ); }
vec4 ct( sampler2D t, vec2 u ) { return texture2D( t, vec2( wp( u.x, WRU ), wp( u.y, WRV ) ) ); }
vec4 cloud( sampler2D t, vec2 u, float T ) { float f = T * .056 + .30 * sin( u.x * 7. + u.y * 4. ) + .22 * sin( u.x * 3.1 - u.y * 9. + 1.7 ), a = fract( f ), b = fract( f + .5 ); vec2 dir = vec2( .022, .005 * sin( u.x * 11. ) ); return mix( ct( t, u - dir * ( a - .5 ) ), ct( t, u - dir * ( b - .5 ) ), abs( a * 2. - 1. ) ); }
vec3 dec( vec3 c, float s ) { return c * c * c * s; }
vec4 veil( sampler2D t, vec2 u, float T ) { vec4 k = cloud( t, u, T ); float a = ct( t, u ).a; return vec4( k.rgb, clamp( a + a * ( 1. - a ) * ( k.a - .5 ) * .9, 0., 1. ) ); }`;
const FARV = `
attribute vec4 pos; attribute vec4 ins; uniform vec4 uQ; uniform vec4 uA[ 54 ]; uniform vec3 uCP; uniform float uSway, uT; varying vec3 vT, vCl; varying vec4 vF; ${FOGG}
void main() {
  vec3 q = pos.xyz * uQ.w + uQ.xyz; int k = int( pos.w + .5 ) * 3; vec4 h = vec4( q, 1. ); vT = vec3( dot( uA[ k ], h ), dot( uA[ k + 1 ], h ), dot( uA[ k + 2 ], h ) ); vec3 p = q;
  if ( uSway > 0. ) { float g = ( .6 - q.y ) * uSway; p.x += g * ( .050 * sin( uT * .9 + ins.x * .7 ) + .018 * sin( uT * 2.1 + ins.z ) ); p.z += g * .036 * sin( uT * .7 + ins.x * .4 + 1. ); p = p * ins.w + ins.xyz; }
  vCl = vec3( p.xy - uCP.xy, uCP.z - p.z ); vF = fogAt( p ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. );
}`;
const FARF = `
uniform sampler2D tC, tG, tCl, tD, tMist; uniform float uS, uGain, uCl, uT, uFogK, uDet; uniform vec3 uCP; uniform vec3 uFl; uniform vec4 uCR; varying vec3 vT, vCl; varying vec4 vF; ${CLOUD}
void main() {
  vec2 u = vT.xy / vT.z; vec3 c = dec( texture2D( tC, u ).rgb, uS ) * ( 1. + dot( texture2D( tG, u ).rgb, uFl ) ); c = mix( c, vF.rgb, vF.a * uFogK );
  if ( uDet > 0. ) {
    vec3 p = vec3( vCl.xy + uCP.xy, uCP.z - vCl.z );
    float d = distance( p, cameraPosition ), k = 1. - smoothstep( 14., 90., d );
    c *= 1. - .45 * smoothstep( 7., 19., -p.y );
    // 从桥内看，左栏面吃到对面火盆的一点反光。脚底不该漏出外侧的月光。
    float inside = 1. - smoothstep( 18., 22., abs( cameraPosition.x ) );
    float warm = inside * ( 1. - smoothstep( -17., 0., p.x ) ) * smoothstep( -7.5, -6.4, p.y );
    c += vec3( .20, .146, .106 ) * sqrt( max( c, vec3( 0. ) ) ) * warm;
    float foot = inside * ( 1. - smoothstep( 24., 26., abs( p.x ) ) ) * smoothstep( 6.96, 7.23, -p.y );
    c = mix( c, min( c, vec3( .0025 ) ), foot );
    if ( ! gl_FrontFacing ) c *= .12;
    if ( k > .001 ) {
      vec2 q = vec2( p.x + p.z, p.y + p.z * .13 );
      c *= max( .2, 1. + k * ( ( texture2D( tD, q * .11 ).b - .5 ) * 1.3 + ( texture2D( tD, q * .43 + .37 ).b - .5 ) * 1.1 ) );
    }
  }
  // 石头先受光，再罩上云。远处的墩脚已埋在山里，和岩壁共用同一层雾。
  if ( uCl > 0. ) {
    vec2 q = ( vCl.xy / vCl.z - uCR.xy ) * uCR.zw;
    if ( q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1. ) {
      vec4 k = veil( tCl, vec2( q.x, 1. - q.y ), uT );
      float a = k.a;
      if ( uCl < .9 && vCl.z < 500. ) {
        float h = vCl.y - ( k.g - .35 ) * 94. + 12. * sin( vCl.z * .027 + 1. );
        float density = smoothstep( 45., 155., vCl.z ) * ( 1. - smoothstep( -120., -31., h ) );
        a *= mix( density, 1., smoothstep( 325., 500., vCl.z ) );
      }
      if ( uCl < .9 ) a *= 1. - smoothstep( -42., -23., vCl.y ); // 雾顶在桥面以下
      float deep = ( 1. - smoothstep( -94., -53., vCl.y ) ) * smoothstep( .77, .99, a );
      if ( deep > .01 ) {
        // 云层里看不见山的地方，直接接上更细的整张云图。
        vec4 full = cloud( tMist, vec2( q.x, 1. - q.y ), uT );
        k.rgb = mix( k.rgb, full.rgb, deep );
      }
      c = mix( c, dec( k.rgb, 1.48 ), a );
    }
  }
  gl_FragColor = vec4( c * uGain, 1. );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// ───────── 透明的大片：最远的群山（跟着镜头走，等于无穷远）、云海（按云面的远近弯成一张起伏的布）、松树（一棵一张）
const SHV = `
varying vec2 vUv; varying vec3 vCl; varying vec4 vF; uniform float uDir, uBack; uniform vec3 uCP; ${FOGG}
void main() { vec3 p = position + cameraPosition * uDir; vUv = uv; vCl = vec3( p.xy - uCP.xy, uCP.z - p.z ); vF = fogAt( p ); gl_Position = projectionMatrix * viewMatrix * vec4( p, 1. ); if ( uBack > .5 ) gl_Position.z = gl_Position.w * .99999; /* 后面那层云永远垫在实物背后，山脚插进云里没有硬边（盖在前面的那一半由 tCl 管） */ }`;
const SHF = `
uniform sampler2D tC, tCl; uniform float uS, uGain, uT, uFade, uFlow, uFogK; uniform vec4 uCR; varying vec2 vUv; varying vec3 vCl; varying vec4 vF; ${CLOUD}
void main() {
  vec4 t = uFlow > .5 ? cloud( tC, vUv, uT ) : texture2D( tC, vUv ); vec3 c = mix( dec( t.rgb, uFlow > .5 ? 1.48 : uS ), vF.rgb, vF.a * uFogK );
  if ( uFogK > .5 ) { vec2 q = ( vCl.xy / vCl.z - uCR.xy ) * uCR.zw; vec4 k = veil( tCl, vec2( q.x, 1. - q.y ), uT ); c = mix( c, dec( k.rgb, 1.48 ), k.a ); }
  gl_FragColor = vec4( c * uGain, t.a * uFade );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// ───────── 天：底色、月晕、星星、薄云怎么被月亮照亮，都按 Blender 那边的式子现算；薄云的疏密和月面各一张小图
const SKV = `varying vec3 vR; uniform mat4 uInv; void main() { vec4 q = uInv * vec4( position.xy, 1., 1. ); vR = q.xyz / q.w; gl_Position = vec4( position.xy, .999999, 1. ); }`;
const SKF = `
uniform sampler2D tSky, tMoon; uniform float uGain, uT, uPx; uniform vec3 uMz; varying vec3 vR;
float ss( float a, float b, float x ) { return smoothstep( a, b, x ); }
float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main() {
  vec3 d = normalize( vR ), M = MOON; float y = d.y, ang = 2. * asin( clamp( length( d - M ) * .5, 0., 1. ) ), w = clamp( dot( normalize( vec3( d.x, 0., d.z ) ), uMz ) * .5 + .5, 0., 1. ); w = w * w * w;
  vec3 c = mix( mix( mix( H0, H1, w ), mix( M0, M1, w ), ss( -.02, .20, y ) ), TOP, ss( .10, .62, y ) ) * .50;
  c += HA * vec3( .46, .50, .56 ) * ( .42 * exp( -max( ang - MR, 0. ) / .020 ) + .10 * exp( -ang / .055 ) ) + vec3( .22, .36, .58 ) * ( .115 * exp( -ang / .11 ) + .075 * exp( -ang / .34 ) );
  vec2 ae = vec2( atan( d.x, -d.z ), asin( clamp( y, -1., 1. ) ) ); float cl = texture2D( tSky, vec2( ( ae.x - AZ0 ) / ( AZ1 - AZ0 ) - uT * .00045, ( EL1 - ae.y ) / ( EL1 - EL0 ) ) ).r;
  { vec2 g = ae * 260., i = floor( g ), f = g - i - .5; float a = h1( i ), px = uPx * 260., r = max( .13, px * .62 ), k = .13 / r; vec2 o = vec2( h1( i + 17.3 ), h1( i + 41.7 ) ) - .5; float e = h1( i + 71.1 ), s = step( .984, a ) * exp( -dot( f - o * .6, f - o * .6 ) / ( r * r ) ) * ( .15 + 1.6 * e * e * e * e * e ) * max( k * k, .45 ); s *= 1. + .25 * sin( uT * ( 1.3 + e * 2. ) + a * 900. ); c += s * ss( .10, .30, y ) * ( 1. - cl ) * ( 1. - cl ) * ss( .07, .22, ang ) * vec3( .44, .495, .55 ); }
  vec3 r_ = normalize( cross( M, vec3( 0., 1., 0. ) ) ), u_ = cross( r_, M ); vec2 X = vec2( dot( d, r_ ), dot( d, u_ ) ) / sin( MR ); float rr = length( X ), e = max( .006, uPx / MR ), m = ss( 1. + e, 1. - e, rr ) * step( 0., dot( d, M ) ); if ( m > 0. ) { vec3 t = texture2D( tMoon, vec2( X.x, -X.y ) / 2.08 + .5 ).rgb; c = mix( c, pow( t * t * t * 4., vec3( 1.35 ) ) * .44, m ); }
  float nr = exp( -max( ang - MR, 0. ) / .050 ), lit = .45 * exp( -ang / .075 ) + .26 * exp( -ang / .22 ) + .044 + .026 * w, al = clamp( cl * .86, 0., 1. ); vec3 cc = mix( vec3( .44, .70, 1.12 ), vec3( .86, .94, 1. ), nr ) * lit * ( 1.25 - .85 * pow( cl, 1.5 ) );
  c = c * ( 1. - al * ( .50 + .12 * step( ang, MR * 1.02 ) ) ) + cc * al; gl_FragColor = vec4( c * uGain, 1. );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const lin3 = (h, k = 1) => 'vec3( ' + [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return ((v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * k).toFixed(6); }).join(', ') + ' )';

// 重复构件的顶点按通道分成高低字节，第四项是材质或机位号。
// 其余通道存相邻点的有符号差分。Int16 的回绕与打包时一致。
function readPlanes(v, n, w, src) {
  const dst = new Int16Array(v.buffer, v.byteOffset, v.byteLength / 2), stride = w / 2;
  for (let j = 0; j < stride; j++) {
    let prev = 0;
    for (let i = 0, p = 2 * j * n; i < n; i++, p++) {
      const u = src[p] | (src[p + n] << 8);
      prev = j === 3 ? u : prev + ((u >>> 1) ^ -(u & 1));
      dst[i * stride + j] = prev;
    }
  }
}

export async function makeOutside(scene, renderer, tier = 'high', { step = async () => { }, load = u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status + ' ' + u); return r.arrayBuffer(); }) } = {}) {
  const hi = tier !== 'low', T = hi ? 'high' : 'low', out = new THREE.Group(), sky = new THREE.Group(), mir = new THREE.Scene(), aniso = Math.min(hi ? 8 : 4, renderer.capabilities.getMaxAnisotropy()), all = new Set(); out.name = '外景'; sky.name = '天'; mir.matrixWorldAutoUpdate = false; let bytes = 0;
  let done = false;
  const drop = o => { all.delete(o); o.dispose(); if (o.isTexture) o.image?.close?.(); };
  const keep = o => { if (done) drop(o); else all.add(o); return o; };
  const get = async u => { const b = await load(DIR + u); bytes += b.byteLength; return b; };
  const tex = async (n, { mip = true, wrap = 0, t: q = T } = {}) => { const im = await createImageBitmap(new Blob([await get(`${n}.${q}.webp`)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(im); if (n === 'sky' || n === 'crack') t.format = THREE.RedFormat; t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = mip ? aniso : 1; if (wrap) t.wrapS = t.wrapT = wrap; t.needsUpdate = true; return keep(t); };
  // 网格：开头 4 个字节是说明有多长，后面是说明和压过的顶点、三角形
  // 几何流里有大量重复构件，外层再压一次。也能读未压缩的旧包。
  const unpack = async b => {
    if (new DataView(b).getUint16(0) === 0x1f8b)
      b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), base = 4 + n, G = {}; for (const [k, q] of Object.entries(H.geo)) { const w = q.w || 12, v = new Uint8Array(q.nv * w), i = new Uint8Array(q.ni * 4);
      const packed = new Uint8Array(b, base + q.v[0], q.v[1]);
      if (q.p) readPlanes(v, q.nv, w, packed);
      else MeshoptDecoder.decodeVertexBuffer(v, q.nv, w, packed);
      MeshoptDecoder.decodeIndexBuffer(i, q.ni, 4, new Uint8Array(b, base + q.i[0], q.i[1])); const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(new Int16Array(v.buffer), w / 2), ix = new Uint32Array(i.buffer); g.setAttribute('pos', new THREE.InterleavedBufferAttribute(ib, 4, 0)); if (w === 12) g.setAttribute('st', new THREE.InterleavedBufferAttribute(ib, 2, 4)); g.setIndex(new THREE.BufferAttribute(q.nv < 65536 ? new Uint16Array(ix) : ix, 1)); g.userData.q = q.q; G[k] = keep(g); await step(); } return [H, G]; };
  // 第一眼：大门这一片在 600 单位以外，先用流畅版的网格和贴图，精细的由 loadNear 换上
  const set = async t => { const n = k => tex(k, { t }), g = k => tex(k, { t, mip: false }), [m, gC, gN, gG, wC, wN, wG, pC, pN, pG, fC, fN, fG] = await Promise.all([get(`mesh.${t}.bin`), n('gate_c'), n('gate_n'), g('gate_g'), n('wall_c'), n('wall_n'), g('wall_g'), n('prop_c'), n('prop_n'), g('prop_g'), n('floor_c'), n('floor_n'), g('floor_g')]), [H, G] = await unpack(m); return { H, G, gate: [gC, gN, gG], wall: [wC, wN, wG], prop: [pC, pN, pG], floor: [fC, fN, fG] }; };
  await MeshoptDecoder.ready; const nomip = { mip: false }, [A, mF, aC, aG, bC, bG, cB, cF, pano, pine, tSky, tMoon, tE, tD, tK, tF] = await Promise.all([set('low'), get(`meshF.${T}.bin`), tex('farA_c'), tex('farA_g', nomip), tex('farB_c'), tex('farB_g', nomip), tex('cloudB', nomip), tex('cloudF', nomip), tex('pano'), tex('pine'), tex('sky', { wrap: THREE.MirroredRepeatWrapping }), tex('moon'), tex('env', nomip), tex('detail', { wrap: THREE.RepeatWrapping }), tex('crack', { wrap: THREE.RepeatWrapping }), tex('front')]); await step();
  const H = A.H, geo = A.G, [HF, gF] = await unpack(mF), NF = H.frames.length, FT = H.frames.map(f => V3(f[0], f[1], f[2])), FB = H.frames.map(f => V3(f[3], f[4], f[5]));
  const LT = LIGHTS.slice(0, hi ? 11 : 7), n = LT.length, P = LT.map(l => V4(l[0], l[1], l[2], l[3])), K = LT.map(() => V3()), KB = LT.map(l => V3(l[5], l[6], l[7])), one = keep(new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)), feastG = THREE.ShaderLib.basic.uniforms.feastG || { value: new Float32Array(4) }; one.needsUpdate = true;
  const Sk = HF.sky, Cr = HF.cloud.rect, U = { tE: { value: tE }, tD: { value: tD }, tK: { value: tK }, tF: { value: tF }, tO: { value: one }, uGain: { value: 1 }, uRefl: { value: 0 }, uOpen: { value: 0 }, uEnv: { value: 1 }, uFl: { value: V3() }, uP: { value: P }, uK: { value: K }, uGold: { value: V3(1.5, .72, .22) }, uFT: { value: FT }, uFB: { value: FB }, tR: { value: null }, uRes: { value: V3() }, uWet: { value: 1 }, uNearK: { value: 0 }, uSlit: { value: 1 }, uGapW: { value: 1 }, uPlain: { value: -1 }, uT: { value: 0 }, uMz: { value: V3(...Sk.maz) }, tCl: { value: cF }, tMist: { value: cB }, uCP: { value: V3(...HF.cloud.P) }, uCR: { value: V4(Cr[0], Cr[2], 1 / (Cr[1] - Cr[0]), 1 / (Cr[3] - Cr[2])) }, uInv: { value: new THREE.Matrix4() }, uPx: { value: .001 }, feastG };
  const mat = (def, u) => keep(new THREE.ShaderMaterial({ name: 'outside' + Object.keys(def).join(''), vertexShader: VS, fragmentShader: FS, defines: { NF, NL: n, TAP: hi ? 4 : 2, ...def }, uniforms: { ...U, ...u }, side: THREE.DoubleSide }));
  const S = k => ({ value: H.atlas[k].S }), q4 = g => ({ value: V4(...g.userData.q) }), TX = {}, at = k => { TX[k] ||= A[k].map(value => ({ value })); return { tC: TX[k][0], tN: TX[k][1], tG: TX[k][2], uS: S(k) }; }, put = (g, m, name = g, par = out) => { const o = new THREE.Mesh(typeof g === 'string' ? geo[g] : g, m); o.frustumCulled = false; o.name = name; par.add(o); return o; };
  const nr = H.near, box = b => ({ value: V4(b[0], b[2], 1 / (b[1] - b[0]), 1 / (b[3] - b[2])) }), one4 = { value: one };
  const leafM = i => mat({ LEAF: 1 }, { ...at('gate'), uQ: q4(geo[i ? 'leafR' : 'leafL']), tNC: { value: one }, tNN: { value: one }, uNear: box(nr.slice(i * 4, i * 4 + 4)), uPlain: { value: H.plain[i] } }), mL = leafM(0), mR = leafM(1), ob = H.open, uOB = { value: V4(ob[0], -ob[3], 1 / (ob[1] - ob[0]), 1 / (ob[3] - ob[2])) };
  const gate = put('gate', mat({}, { ...at('gate'), uQ: q4(geo.gate) })), wall = put('wall', mat({}, { ...at('wall'), uQ: q4(geo.wall) })), prop = put('prop', mat({}, { ...at('prop'), uQ: q4(geo.prop) })), rail = put('rail', mat({}, { ...at('prop'), uQ: q4(geo.rail) })), floor = put('floor', mat({ FLOOR: 1 }, { ...at('floor'), uQ: q4(geo.floor), uOB })), floorF = put(gF.floorF, mat({ FLOOR: 1 }, { ...at('floor'), uQ: q4(gF.floorF), uOB }), 'floorF');
  const leaf = [put('leafL', mL), put('leafR', mR)], ml = mat({}, { ...at('prop'), uQ: q4(geo.lamp) }), lamps = LAMP.map(() => put('lamp', ml)); leaf.forEach((o, i) => o.position.set(i ? HINGE.x : -HINGE.x, HINGE.y, HINGE.z)); lamps.forEach((o, i) => { o.position.set(...LAMP[i]); o.rotation.order = 'YXZ'; o.rotation.y = i * 1.1; });
  // 远处：A 从第一眼投的，C 从桥上半路投的（后下，没到以前先不画），B 桥栏和桥身，lampF 檐下的小灯笼
  // 兼容尚未换到局部加密云贴图的缓存，旧版的投影横竖均为线性。
  const knots = HF.wrp || [[.2, .8, .2, .8], [.2, .8, .2, .8]];
  const WR = Object.fromEntries(knots.map((k, i) => ['WR' + 'UV'[i], `vec4( ${k.map(x => x.toFixed(5)).join(', ')} )`])), views = v => { const a = v.flatMap(m => m.map(r => V4(...r))); while (a.length < 54) a.push(V4()); return { value: a }; }, far = (g, c, gg, v, o = {}) => keep(Object.assign(new THREE.ShaderMaterial({ name: 'outsideFar', vertexShader: FARV, fragmentShader: FARF, defines: { FC0: lin3('#1b2836'), FC1: lin3('#4b5f70'), ...WR }, uniforms: { ...U, tC: { value: c }, tG: { value: gg }, uS: { value: HF.S }, uQ: q4(g), uA: views(v), uCl: { value: 1 }, uSway: { value: 0 }, uFogK: { value: 1 }, uDet: { value: 0 }, ...o }, side: THREE.DoubleSide }), { defaultAttributeValues: { ins: [0, 0, 0, 1] } }));
  const farA = put(gF.farA, far(gF.farA, aC, aG, HF.views.A), 'farA'), mC = far(gF.farC, one, one, HF.views.C), farC = put(gF.farC, mC, 'farC'), mB = far(gF.farB, bC, bG, HF.views.B, { uCl: { value: .5 }, uDet: { value: 1 } }), farB = put(gF.farB, mB, 'farB'); Object.assign(mB, { transparent: true, blending: THREE.NoBlending }); farB.renderOrder = 4; farC.visible = false; // 桥在云的前面：排在云后面画
  const lg = gF.lampF, L = HF.lamps; { const g = new THREE.InstancedBufferGeometry(); g.index = lg.index; g.setAttribute('pos', lg.attributes.pos); g.setAttribute('ins', new THREE.InstancedBufferAttribute(new Float32Array(L.flat()), 4)); g.instanceCount = L.length; put(keep(g), far(lg, null, null, [[[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 1]], HF.lampV], { uS: S('prop'), uSway: { value: 1 }, tC: at('prop').tC, tG: at('prop').tG }), 'lampF'); }
  // 云海、最远的山、松树
  const sheet = (g, c, o, ro, par) => { const m = keep(new THREE.ShaderMaterial({ name: 'outsideSheet', vertexShader: SHV, fragmentShader: SHF, defines: { FC0: lin3('#1b2836'), FC1: lin3('#4b5f70'), ...WR }, uniforms: { ...U, tC: { value: c }, uS: { value: 2 }, uFade: { value: 1 }, uFlow: { value: 0 }, uFogK: { value: 0 }, uDir: { value: 0 }, uBack: { value: 0 }, ...o }, transparent: true, depthWrite: false, side: THREE.DoubleSide })), q = put(g, m, ro === 1 ? '远山' : ro === 2 ? '云海' : '松树', par); q.renderOrder = ro; return q; };
  const quads = (p, uv, ix) => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g; }, PC_ = HF.cloud.P;
  { const r = HF.pano.rect, R = 3600, p = [], uv = [], ix = []; for (let i = 0; i <= 8; i++) for (let j = 0; j < 2; j++) { const u = r[0] + (r[1] - r[0]) * i / 8, v = j ? r[2] : r[3], l = R / Math.hypot(u, v, 1); p.push(u * l, v * l, -l); uv.push(i / 8, j); if (i < 8 && !j) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); } sheet(quads(p, uv, ix), pano, { uDir: { value: 1 } }, 1, sky); }
  const cloudM = (() => { const { gw, gh, depth } = HF.cloud, p = [], uv = [], ix = []; for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const d = depth[j * gw + i], u = Cr[0] + (Cr[1] - Cr[0]) * i / (gw - 1), v = Cr[3] - (Cr[3] - Cr[2]) * j / (gh - 1); p.push(PC_[0] + u * d, PC_[1] + v * d, PC_[2] - d); uv.push(i / (gw - 1), j / (gh - 1)); if (i < gw - 1 && j < gh - 1) { const a = j * gw + i; ix.push(a, a + gw, a + 1, a + 1, a + gw, a + gw + 1); } } return sheet(quads(p, uv, ix), cB, { uFlow: { value: 1 }, uBack: { value: 1 } }, 2, sky); })();
  { const p = [], uv = [], ix = []; HF.pine.forEach(([u0, u1, v0, v1, d, x, y, w, h], i) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { p.push(PC_[0] + (u0 + (u1 - u0) * a) * d, PC_[1] + (v1 + (v0 - v1) * b) * d, PC_[2] - d); uv.push(x + w * a, y + h * b); } ix.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3); }); sheet(quads(p, uv, ix), pine, { uS: { value: HF.S }, uFogK: { value: 1 } }, 3, sky); }
  { const g = keep(new THREE.BufferGeometry()), D2 = Math.PI / 180, f = x => x.toFixed(7), v = a => `vec3( ${a.map(f).join(', ')} )`; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const o = put(g, keep(new THREE.ShaderMaterial({ name: 'outsideSky', vertexShader: SKV, fragmentShader: SKF, defines: { MOON: v(Sk.moon), MR: f(Sk.mr), AZ0: f(Sk.az[0] * D2), AZ1: f(Sk.az[1] * D2), EL0: f(Sk.el[0] * D2), EL1: f(Sk.el[1] * D2), H0: lin3('#2f4257'), H1: lin3('#647c90'), M0: lin3('#16263d'), M1: lin3('#2b4058'), TOP: lin3('#070d1a'), HA: lin3('#e6dcc4'), HB: lin3('#9fb9d0') }, uniforms: { ...U, tSky: { value: tSky }, tMoon: { value: tMoon } }, depthWrite: false })), 'sky', sky); o.renderOrder = 1; }
  // 发光的小片
  const pl = new THREE.PlaneGeometry(2, 2), GL = [[0, 23, 192.2, 2.10, 2, 1, 0, 32.8, 2.9, 1.36, .30], [0, 22, 199.4, 6, 3, 1, 0, 31, ...(hi ? [.13, .068, .018] : [.17, .100, .034])], ...LAMP.map(l => [l[0], l[1] - 8.4, l[2], 21, 0, 0, 0, 5, .30, .105, .026]), ...FIRES.map(f => { const k = f[2] < 210 ? .5 : 1, r = f[2] > 350 ? 2.2 : 3.6, q = f[2] > 350 ? .5 : .8; return [f[0], f[1] + f[3] * .62, f[2], f[3] * r, 1, 0, 0, 1, .19 * k * q, .078 * k * q, .016 * k * q]; }), ...L.map(l => [l[0], l[1], l[2], 13, 0, 0, 0, 6, .075, .023, .005])], gg = keep(new THREE.InstancedBufferGeometry()); gg.index = pl.index; gg.setAttribute('position', pl.attributes.position); const ga = (nm, a, b) => gg.setAttribute(nm, new THREE.InstancedBufferAttribute(new Float32Array(GL.flatMap(r => r.slice(a, b))), b - a)); ga('a', 0, 4); ga('b', 4, 8); ga('k', 8, 11); gg.instanceCount = GL.length;
  const seam = V4();
  const gm = keep(new THREE.ShaderMaterial({ name: 'outsideGlow', vertexShader: GV, fragmentShader: GF, uniforms: { uFl: U.uFl, uGain: U.uGain, uRefl: U.uRefl, uSeam: { value: seam }, uSlit: U.uSlit, uGapW: U.uGapW, feastG }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })), glow = put(gg, gm, 'glow'); glow.renderOrder = 6;
  const flames = flameMesh(FIRES.map(([x, y, z, h], i) => { const w = h * (z > 210 ? 1.32 : 1); return [x, y + w * .40, z, w, ...(z > 240 ? [6, .05] : [11, .20])]; }), U.uT, [1500, 900], .0004); flames.material.vertexShader = FIREV; out.add(flames); keep(flames.geometry); keep(flames.material); scene.add(out, sky);
  // 倒影：只在走近大门那一段画，只画大门、灯笼、火光；没画到的地方露出那张小正面图
  const twin = [gate, ...leaf, ...lamps, glow].map(o => { const m = new THREE.Mesh(o.geometry, o.material); m.frustumCulled = false; m.renderOrder = o.renderOrder; m.matrixAutoUpdate = false; m.matrixWorld = o.matrixWorld; m.userData.of = o; mir.add(m); return m; }), rc = new THREE.PerspectiveCamera(), F = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * Y0, 0, 0, 1, 0, 0, 0, 0, 1); rc.matrixAutoUpdate = rc.matrixWorldAutoUpdate = false;
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace; U.tR.value = rt.texture; const sz = new THREE.Vector2(), cc = new THREE.Color();
  function reflect(cam) {
    // 4K 和高像素比设备也只给湿石板分配一张够用的倒影。
    const k = Math.min(hi ? .5 : .4, Math.sqrt((hi ? 1024000 : 320000) / Math.max(1, sz.x * sz.y))), w = Math.max(64, Math.round(sz.x * k)), h = Math.max(64, Math.round(sz.y * k)); if (rt.width !== w || rt.height !== h) rt.setSize(w, h); cam.updateMatrixWorld(); rc.projectionMatrix.copy(cam.projectionMatrix); rc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); rc.matrixWorld.multiplyMatrices(F, cam.matrixWorld); rc.matrixWorldInverse.copy(rc.matrixWorld).invert();
    const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.getClearColor(cc); const ca = renderer.getClearAlpha(); renderer.setClearColor(0, 0); renderer.autoClear = true; U.uRefl.value = 1; renderer.setRenderTarget(rt); renderer.render(mir, rc); renderer.setRenderTarget(old); U.uRefl.value = 0; renderer.autoClear = ac; renderer.setClearColor(cc, ca);
  }
  const noise = (t, s) => { const h = x => { const v = Math.sin(x * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }, i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; }, sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  let near = null, past = 0;
  const O = { out, sky, doors: leaf, seam: true, U, info: H, get bytes() { return bytes; }, mirror: true,
    // 走近了才用得到的：桥上半路那个机位的贴图、大门精细的网格和贴图、门板近看、门开以后地上的光。一样样传给显卡，中间让一让
    loadNear() { return near ||= (async () => {
      if (done) return;
      const up = async (...L) => { for (const t of L) { if (done) return; renderer.initTexture(t); await step(); } }, [cC, cG, fO] = await Promise.all([tex('farC_c'), tex('farC_g', nomip), tex('floor_o', nomip)]); await up(cC, cG, fO); if (done) return; mC.uniforms.tC.value = cC; mC.uniforms.tG.value = cG; farC.visible = true; U.tO.value = fO;
      if (hi && !done) {
        const B = await set('high');
        for (const k of ['gate', 'wall', 'prop', 'floor']) {
          await up(...B[k]); if (done) return;
          TX[k].forEach((u, i) => { const o = u.value; u.value = B[k][i]; drop(o); });
        }
        // 几盏灯共用一套顶点和解码参数，必须在同一帧换完。
        for (const group of [[gate], [wall], [prop], [rail], [floor], ...leaf.map(o => [o]), lamps]) {
          if (done) return;
          const w = group[0].geometry, g = B.G[group[0].name];
          for (const o of group) {
            o.geometry = g;
            o.material.uniforms.uQ.value.set(...g.userData.q);
            for (const m of twin) if (m.userData.of === o) m.geometry = g;
          }
          drop(w); await step();
        }
      }
      if (done) return;
      const [a, b, c, d] = await Promise.all([tex('nearL_c'), tex('nearL_n'), tex('nearR_c'), tex('nearR_n')]); await up(a, b, c, d); if (done) return; mL.uniforms.tNC.value = a; mL.uniforms.tNN.value = b; mR.uniforms.tNC.value = c; mR.uniforms.tNN.value = d; U.uNearK.value = 1; })(); },
    update(t, cam, off = 0, open = 0, flash = 0) {
      if (done) return; const T = t + off, a = (HINGE.a0 + HINGE.a1 * open) * Math.PI / 180, c = cam.position, z = c.z, tan = Math.tan(cam.fov * Math.PI / 360);
      const eye = () => { renderer.getDrawingBufferSize(sz); U.uPx.value = 2 * tan / Math.max(1, sz.y); cam.updateMatrixWorld(); U.uInv.value.copy(cam.matrixWorld).setPosition(0, 0, 0).multiply(cam.projectionMatrixInverse); U.uGain.value = (.86 - .065 * sm(440, 760, z)) / (renderer.toneMappingExposure || 1); };
      if (z < 170) { U.uT.value = T; out.visible = false; sky.visible = z > 84; for (const o of sky.children) o.visible = o.name === 'sky'; eye(); if (++past === 45) { all.forEach(o => { if (o.isTexture && o !== tSky && o !== tMoon) o.dispose(); }); rt.dispose(); } return; } past = 0; out.visible = sky.visible = true; // 进了巷子，外面看不见了，只剩头顶那片天：大贴图从显卡里拿掉（万一又要看，three 会自己再传一遍）
      // 用入场那一路传来的撞门包络，门板轻弹，漏光随之回摆两下。等在门前多久都对拍。
      const approach = .42 * (1 - sm(260, 740, z)) + .58 * (1 - sm(215, 370, z));
      const shut = Math.max(0, 1 - open * 5);
      const kick = Math.cos(t * 48) * sm(.14, 1.1, flash) * (1 - sm(.026, .063, open));
      seam.set(approach, kick, shut, flash);
      U.uT.value = T; leaf[0].rotation.y = a + .004 * kick; leaf[1].rotation.y = -a + .004 * kick; lamps.forEach((o, i) => { o.rotation.z = .030 * Math.sin(T * .9 + i * 2.1) + .012 * Math.sin(T * 2.3 + i); o.rotation.x = .022 * Math.sin(T * .7 + i * 1.3 + 1); });
      const fire = (noise(T * 7.5, 1) - .5) * .30 + (noise(T * 17, 2) - .5) * .16, lan = (noise(T * 2.2, 3) - .5) * .08; U.uFl.value.set(lan, fire, (noise(T * 1.4, 4) - .5) * .14 - .85 * Math.min(1, open * 1.6)); U.uOpen.value = open; U.uGapW.value = Math.max(1, (HINGE.x * (1 - Math.cos(a)) + .9) / 1.25); // 铜环撞门时的光跟爪子、巷口石板共用一拍。滑开的角度达到门宽以后，余光交给门内。
      U.uSlit.value = shut * (.215 + .785 * approach) * (1 + .94 * flash + (noise(T * 1.7, 5) - .5) * .12);
      LT.forEach((l, i) => K[i].copy(KB[i]).multiplyScalar(1 + (l[4] === 1 ? (noise(T * 7.5 + i * 9.1, i) - .5) * .5 : l[4] ? 0 : lan))); eye();
      // 看不见的不画：走到门跟前以后，楼、山、天都在画面外；过了的桥栏也不画
      const deep = z < 262 && Math.max(tan * cam.aspect, tan) * (z - 196) < 60; for (const o of sky.children) o.visible = o.name === 'sky' || !deep; gg.instanceCount = GL.length - (deep ? L.length : 0); for (const o of out.children) if (o.name === 'farA' || o.name === 'lampF') o.visible = !deep; farC.visible = !deep && !!mC.uniforms.tC.value && mC.uniforms.tC.value !== one; farB.visible = floorF.visible = z > 338; cloudM.material.uniforms.uFade.value = 1 - sm(60, 170, Math.hypot(c.x - PC_[0], c.y - PC_[1], z - PC_[2])); cloudM.visible = !deep && cloudM.material.uniforms.uFade.value > .003;
      out.updateMatrixWorld(true);
      // 用画面下沿与地面的交点判定水洼是否还在画面里，不能只看相机高度。
      const pitch = Math.asin(THREE.MathUtils.clamp(cam.matrixWorld.elements[9], -1, 1));
      const ground = z - (c.y - Y0) / Math.max(.01, Math.tan(pitch + Math.atan(tan)));
      const k = O.mirror && z < 330 && z > 201 && c.y > Y0 ? sm(330, 300, z) * sm(197, 200, ground) : 0;
      if (k > 0) reflect(cam);
      U.uRes.value.set(sz.x, sz.y, k);
    },
    dispose() { if (done) return; done = true; out.removeFromParent(); sky.removeFromParent(); all.forEach(drop); rt.dispose(); mir.clear(); } };
  return O;
}
