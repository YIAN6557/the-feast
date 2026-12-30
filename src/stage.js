// 照 layout.js 把一桌菜摆出来。同一段桌子上同样的东西合成一批画（按 z 每 8 一段，看不见的段不画）。
import { thinSurface } from './uber.js';
import { LOD, hookMesh } from './lod.js';
import * as THREE from 'three'; import { foodKin } from './assets.js';
import { ballCenter, cupFoot } from './shadows.js';
import { TABLE, LAYOUT, POT, RICE, BALL, CUP, BRIDGE, GOAL, CANDLES, CANDLE_SHAPE, flames, riceY, FOREST, PATHS } from './layout.js';
import { shellTex, makeMats, spoonGeo, lathe, canvas, weaveTex, rollTex, borderTex, blueTex, GRAIN, riceTile, grainGeo, grainTile, fbm, dataTex, near, lite, levels, paperTex, leafTex, yuTex, tagGeo, linerGeo, paperFlap, seamFlap, leafFlap, lanternSign, bannerSign, windmillSign } from './vessels.js';
import { SURF, AREA, CELL } from './world.js';
import { rng } from './rng.js';
import { Soup } from './soup.js';
import { blueLayers } from './vessels.js';
import { FOOT, SHED, SHEDS, SWEEP, TOWER } from './escape_traps.js';
import { makeTurntable } from './view_turntable.js';
const CH = 8, chunk = z => Math.floor((z + 40) / CH), q0 = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const mat4 = (x, y, z, sx, sy, sz, yaw = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q0.setFromEuler(E.set(rx, yaw, rz)), new THREE.Vector3(sx, sy, sz));

// 复制一份材质，连着色器的改动一起带上（麻球、桃子要单独调颜色）
export function solidMat(m) { const c = m.clone(), key = m.customProgramCacheKey(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = () => key; return c; }

// 改粗糙度：竹子是哑光的，高光减半，粗糙度往上抬（笼屉、竹盖）。瓷器的青花在釉底下，不该鼓出来：压低纹样凹凸，底层粗糙度有下限，不然烛火会照出贴图压缩的小方块；釉面把环境里的方灯化开，口沿留着细亮线
const INPOT = ['tofu', 'lotus', 'mushroom'], BAMBOO = ['steamerbase', 'steamertop'], CHINA = ['bowl', 'plate', 'teacup', 'dipdish', 'teapot'], BRASS = Object.values(CANDLE_SHAPE).map(c => c.model);
function patch(m, tag, L, uni) { // L：[顶点还是片段, 接在哪一句后面, 加什么]
  const old = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, uni); for (const [k, a, b] of L) { if (!s[k].includes(a)) throw new Error('stage.js：' + tag + ' 的着色器里没有 ' + a); s[k] = s[k].replace(a, a + '\n' + b); } }; m.customProgramCacheKey = () => key + '|' + tag; return m;
}
const FS = 'fragmentShader', VS = 'vertexShader';
const dish = part => { const bit = foodKin.add(part); return m => { m.userData.kin |= bit; return m; }; }; // 登记一样小改动（菜和餐具共用一种着色器，见 assets.js 的 foodKin），用的时候在材质上记一笔
const dull = dish({ rough: 'roughnessFactor = mix( roughnessFactor, 1., .55 );' }), china = dish({
  rough: 'roughnessFactor = max( roughnessFactor, .245 );',
  ao: `{
    vec3 n = inverseTransformDirection( normal, viewMatrix );
    float down = 1. - smoothstep( -.65, .23, n.y );
    vec3 s = reflectedLight.indirectSpecular;
    reflectedLight.indirectSpecular = s / ( 1. + 3.5 * max( s.r, max( s.g, s.b ) ) );
    reflectedLight.indirectDiffuse *= 1.3;
    reflectedLight.indirectDiffuse += diffuseColor.rgb * texelRoughness.r * vec3( .008, .034, .044 ) * down;
  }`
}), matte = m => { m.specularIntensity *= 0.5; dull(m); }, glaze = m => { m.normalScale.multiplyScalar(.14); m.clearcoatRoughness = .178; china(m); }; // 瓷薄，背光的一面也透一点亮
// 小茶杯、酒杯：浅的粉青釉，只留原来贴图的深浅，不留墨绿
const fen = dish({ map: 'diffuseColor.rgb = vec3( .46, .66, .585 ) * mix( .74, 1.12, smoothstep( .03, .5, dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ) ) );' });
// 青花的蓝：夜里背光的地方会黑成一团，把蓝的地方提亮，白的不动
const cobalt = dish({ map: '{ vec3 d = diffuseColor.rgb; float b = smoothstep( .015, .14, d.b - d.r ) * smoothstep( .5, .12, d.g ); diffuseColor.rgb = d + b * ( d * .9 + vec3( .012, .035, .10 ) ); }' });
// 大茶碗：形状还是茶杯那只，釉换成象牙白，碗口一圈青花边和金线是 bowl 那张贴图绕着圈重复 6 次，和盘子、碗是一套。band：bowl 的颜色图；外壁才有花，里面是素的
// 杯肩上的灯影随法线滑，瓷口的一线青花保留原色。
const bigU = { tBand: { value: null } }, HRIM = 1.611, ivory = dish({ uni: bigU, vs: ['varying vec4 vCup;', 'vCup = vec4( position, dot( normal.xz, normalize( position.xz + 1e-5 ) ) );'], fs: 'varying vec4 vCup; uniform sampler2D tBand; float cupG;',
  map: `{ float a = atan( vCup.z, vCup.x ) / 6.2831853, b = fract( a ), v = .218 + ( ${HRIM} - vCup.y ) * .76, on = max( smoothstep( -.05, .12, vCup.w ), smoothstep( ${HRIM - 0.03}, ${HRIM - 0.01}, vCup.y ) ) * ( 1. - smoothstep( .655 - max( .018, fwidth( v ) ), .655 + max( .018, fwidth( v ) ), v ) ); vec2 dx = vec2( abs( dFdx( a ) ) < abs( dFdx( b ) ) ? dFdx( a ) : dFdx( b ), 0. ), dy = vec2( abs( dFdy( a ) ) < abs( dFdy( b ) ) ? dFdy( a ) : dFdy( b ), 0. ); dx = vec2( dx.x * 6., dFdx( v ) ); dy = vec2( dy.x * 6., dFdy( v ) );
    vec3 c = mix( vec3( .625, .625, .60 ), textureGrad( tBand, vec2( a * 6., v ), dx, dy ).rgb, on ); cupG = on * smoothstep( .12, .28, c.r - c.b ); c += vec3( .012, .04, .15 ) * smoothstep( .0, .25, c.b - c.r ); diffuseColor.rgb = c * vec3( 1.48, 1.41, 1.23 ); }`, metal: 'metalnessFactor = max( metalnessFactor, cupG * .8 ); roughnessFactor = mix( roughnessFactor, .32, cupG );',
  ao: `{
    vec3 ray = inverseTransformDirection( reflect( -normalize( vViewPosition ), normal ), viewMatrix );
    float arc = ( ray.y - .53 ) * 10.;
    float side = ( ray.x + .49 ) * 2.7;
    float shine = exp( -side * side - arc * arc ) * smoothstep( .1, .54, ray.z );
    reflectedLight.directSpecular += vec3( .48, .39, .25 ) * shine * texelRoughness.r;
  }` });

// 烛台是旧铜：头顶的烛火照不到弯臂朝镜头的那面，金属又没有漫反射，走近了就黑成剪影。补几样：周围的反光多收一点；桌布反上来一点光；火苗在上方，朝上的面和轮廓边上带一道暖的反光。只是旧铜，不发亮
const brass = dish({ rough: 'roughnessFactor = max( roughnessFactor, .38 );', ao: `{ vec3 bN = normalize( normal ), bV = normalize( vViewPosition ), bW = inverseTransformDirection( bN, viewMatrix ); float bE = pow( 1. - saturate( dot( bN, bV ) ), 2.2 ), bU = saturate( bW.y * .5 + .5 );
  vec3 bC = diffuseColor.rgb * 1.15 + vec3( .042, .021, .009 ); reflectedLight.indirectSpecular *= 2.2; reflectedLight.directSpecular += texelRoughness.r * bC * ( vec3( 1., .62, .30 ) * ( .07 + .5 * bU * bU + 1.7 * bE * ( .35 + .65 * bU ) ) + vec3( .75, .66, .36 ) * ( 1. - bU ) * ( .05 + .20 * pow( saturate( dot( bN, bV ) ), 2. ) ) + vec3( .30, .42, .62 ) * .3 * bE * ( 1. - bU ) ); }` });

// 蜡身靠近火苗的上半截透橙光：离自己那根烛芯越近越亮，棉芯不亮。wt：烛芯顶在模型里多高；v：模型竖着放大多少
const waxy = dish({ vs: ['uniform vec2 uWax; varying float vLit;', '{ float k = clamp( 1. - ( ( uWax.x > .5 && length( position.xz ) >= .16 ? .8 : 1. ) - position.y ) * uWax.y / .5, 0., 1. ); vLit = k * k * ( 1.6 - .6 * k ); }'], fs: 'varying float vLit;', emi: '{ float wax = smoothstep( .08, .3, diffuseColor.g ); totalEmissiveRadiance += diffuseColor.rgb * mix( vec3( .85, .26, .05 ), vec3( 1.2, .62, .2 ), vLit ) * vLit * wax * .8; }' });
const veg = (m, ...k) => patch(m, 'veg', [[FS, '#include <common>', 'uniform vec3 uVeg;'], [FS, '#include <normal_fragment_maps>', 'normal *= faceDirection;'], [FS, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= uVeg;']], { uVeg: { value: new THREE.Vector3(...k) } }); // 菜叶、蒜：阴影里也要亮一点，亮多少各是各的（薄片两面一样亮）
// 铜火锅的外面（任务单 31-D）。金属没有漫反射，锅身朝外朝下，照得到的只有暗桌布，原来就是一片死黑。现在：一锤一锤敲出来的坑、贴着锅沿下面一圈回纹、每根近处的蜡烛在铜面上的反光、桌布反上来的亮。
// 只按位置认出锅的外面（锅里、锅沿顶上、烟囱不动），形状不动，不加真灯。花纹在 vessels.js 的 shellTex，借用材质里空着的 emissiveMap 位子（自发光是黑的），不多占贴图位。
// shP：模型里的位置（锅半径 = 1）；shO：是不是外面；shH：是不是锅耳；shR：反光补多少
const POTS = POT.R + POT.lip, SHN = 160 /* 一圈敲多少下 */, KEYN = 100 /* 一圈多少个回纹 */;
const shellLamps = CANDLES.flatMap(c => { const f = flames(c), t = c.kind === 'tree'; return (t ? [[f.reduce((s, q) => s + q[0], 0) / f.length, f[1][1] + 0.1, f.reduce((s, q) => s + q[2], 0) / f.length, 3.2]] : f.map(q => [q[0], q[1] + 0.12, q[2], 1.25])); }).filter(l => Math.hypot(l[0] - POT.x, l[2] - POT.z) < 9.7);
// 耳座贴着锅壁的边界原本是开口的。原模型还带了四块未用的破片，
// 用它们的面数封住四个耳座。每档只改显示网格，不参与高度图或判定。
function sealEars(geo) {
  const P = geo.attributes.position, I = geo.index.array, n = P.count;
  if (geo.userData.sealed) return;
  const slots = new Uint8Array(n), weld = new Uint16Array(n), same = new Map();
  for (let i = 0; i < n; i++) {
    const y = P.getY(i); if (y < .09 || y > .194) continue;
    const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z);
    if (r < .88) continue;
    // 识别别处那几块孤立的碎片。原来在顶点着色器里把它们缩到锅底。
    const d = Math.min(Math.max(.104 + (r - .880) * .85, .135 + (r - .917) * 1.45, .151 + (r - .928) * 2.9), .185) - y;
    if (y > .12 && y < .1935 && r > .9155 && r < .95 && (r > .9442 || d > .0035) && Math.min(Math.abs(x * .00873 - z * .99996), Math.abs(x * .97237 + z * .23345)) < .0285) {
      slots[i] = 1; continue;
    }
    // 同一个点在贴图接缝处有多份。按位置合并后再数边。
    const key = (Math.round(x * 16384) * 65536 + Math.round(z * 16384)) * 65536 + Math.round(y * 16384);
    if (!same.has(key)) same.set(key, i + 1);
    weld[i] = same.get(key);
  }
  const base = n + 1;
  for (const range of geo.userData.lod.r) {
    const [start, count] = range, edges = new Map();
    let end = start;
    const pair = (a, b) => {
      if (!a || !b) return;
      const k = a < b ? a * base + b : b * base + a;
      if (edges.has(k)) edges.delete(k); else edges.set(k, [a - 1, b - 1]);
    };
    for (let j = start; j < start + count; j += 3) {
      if (slots[I[j]]) continue;
      const a = weld[I[j]], b = weld[I[j + 1]], c = weld[I[j + 2]];
      pair(a, b); pair(b, c); pair(c, a);
      I[end++] = I[j]; I[end++] = I[j + 1]; I[end++] = I[j + 2];
    }
    // 两个面共用的边已经抵消，沿剩余的单边走一圈，在耳座背面封口。
    const next = new Map();
    for (const [a, b] of edges.values()) {
      for (const [i, j] of [[a, b], [b, a]]) {
        if (!next.has(i)) next.set(i, []);
        next.get(i).push(j);
      }
    }

    while (next.size) {
      // 锚点选耳座半高处，避免扇面沿模型已有的斜边折回。
      let a, best = Infinity;
      for (const i of next.keys()) {
        const d = Math.abs(P.getY(i) - .14);
        if (d < best) { best = d; a = i; }
      }
      let b = next.get(a)[0];
      const first = edges.get((Math.min(a, b) + 1) * base + Math.max(a, b) + 1);
      const forward = first[0] === a;
      next.delete(a);
      while (next.has(b)) {
        const c = next.get(b).find(v => next.has(v));
        next.delete(b);
        if (c !== undefined) {
          if (end + 3 > start + count) throw new Error('锅耳封口超过原网格面数');
          I[end++] = a; I[end++] = forward ? c : b; I[end++] = forward ? b : c;
        }
        b = c;
      }
    }
    range[1] = end - start;
  }
  geo.setDrawRange(...geo.userData.lod.r[0]);
  geo.userData.sealed = true;
}
const shell = dish({ fs: `#ifndef USE_EMISSIVEMAP
  uniform sampler2D emissiveMap;
  #endif
  const vec4 SHL[ ${shellLamps.length} ] = vec4[ ${shellLamps.length} ]( ${shellLamps.map(l => `vec4( ${l.map(v => v.toFixed(3)).join(', ')} )`).join(', ')} );
  float shY( float r ) { return min( max( max( max( .010 + ( r - .570 ) * .24, .045 + ( r - .731 ) * .28 ), max( .062 + ( r - .790 ) * .39, .080 + ( r - .838 ) * .54 ) ), max( .104 + ( r - .880 ) * .85, max( .135 + ( r - .917 ) * 1.45, .151 + ( r - .928 ) * 2.9 ) ) ), .185 ); }`,
  emi: `vec3 shW = ( - vViewPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix ), shP = ( shW - vec3( ${POT.x.toFixed(3)}, 0., ${POT.z.toFixed(3)} ) ) / ${POTS.toFixed(3)}, shG = normalize( vNormal ), shGw = inverseTransformDirection( shG, viewMatrix ); float shQ = max( length( shP.xz ), 1e-4 ), shV = .5, shE = 0., shK = 0.; vec2 shU = shP.xz / shQ;
    float shH = max( smoothstep( .007, .013, shY( shQ ) - shP.y ) * step( .87, shQ ), smoothstep( .940, .946, shQ ) * smoothstep( .1900, .1870, shP.y ) ), shO = max( smoothstep( -.05, .15, dot( shGw, normalize( vec3( shU.x * .5, -.8, shU.y * .5 ) ) ) ), shH ) * step( .5, shQ ) * smoothstep( .206, .199, shP.y );
    if ( shO > 0. ) {
      float w = shO * ( 1. - shH ), l = ( shQ - .57 ) + shP.y * .55, a = atan( shP.z, shP.x ) / 6.2831853, da = 1. / ( 6.2831853 * shQ * shQ ); vec3 dx = dFdx( shP ), dy = dFdy( shP ); vec2 gx = vec2( ( shP.x * dx.z - shP.z * dx.x ) * da, dot( dx.xz, shU ) + dx.y * .55 ), gy = vec2( ( shP.x * dy.z - shP.z * dy.x ) * da, dot( dy.xz, shU ) + dy.y * .55 );
      vec3 T = normalize( ( viewMatrix * vec4( - shU.y, 0., shU.x, 0. ) ).xyz ), B = cross( T, shG ); vec2 h1 = vec2( ${SHN / 10}., ${(SHN / 10 / 6.2832 / 0.85).toFixed(3)} ), kv = vec2( ${KEYN}., 1. / .041 );
      vec4 t = textureGrad( emissiveMap, vec2( a, l ) * h1, gx * h1, gy * h1 ); vec2 n = ( t.rg * 2. - 1. ) * 1.55; float ru = textureGrad( emissiveMap, vec2( a, l ) * h1 * .23, gx * h1 * .23, gy * h1 * .23 ).a, b = ( l - .436 ) / .041 + .5, wide = max( length( gx.xy ), length( gy.xy ) );
      shV = ru; float bz = smoothstep( -.34, -.27, b ) * smoothstep( 1.34, 1.27, b ), ln = max( smoothstep( .055, .02, abs( b + .16 ) ), smoothstep( .055, .02, abs( b - 1.16 ) ) ), in1 = step( 0., b ) * step( b, 1. ); n *= 1. - .85 * bz;
      vec2 kuv = vec2( a * kv.x, b ), kx = gx * kv, ky = gy * kv; float e = .012, h = textureGrad( emissiveMap, kuv, kx, ky ).b * in1, hu = textureGrad( emissiveMap, kuv + vec2( e, 0. ), kx, ky ).b * in1, hv = textureGrad( emissiveMap, kuv + vec2( 0., e ), kx, ky ).b * in1, lv = smoothstep( .055, .02, abs( b + e * 2. + .16 ) ) + smoothstep( .055, .02, abs( b + e * 2. - 1.16 ) );
      n -= bz * ( vec2( hu - h, hv - h ) * ( .042 / e ) + vec2( 0., lv - ln ) * ( .03 / e ) ); shE = bz; shK = max( h, ln ); texelRoughness.r = mix( texelRoughness.r, 1., w * .7 );
      normal = normalize( mix( normal, normalize( mix( shG, normal, .25 ) + T * n.x + B * n.y ), w ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( .76, .205, .062 ), .82 ) * mix( .70, 1.20, ru ) * mix( vec3( 1. ), mix( vec3( .19, .27, .34 ), vec3( 1.25, 1.24, 1.15 ), shK ), bz ), w ); diffuseColor.rgb = mix( diffuseColor.rgb, clamp( mix( diffuseColor.rgb, vec3( .60, .19, .062 ), .45 ), vec3( .30, .10, .036 ), vec3( .72, .27, .11 ) ), shH ); roughnessFactor = mix( roughnessFactor, mix( .30, .42, ru ) + .25 * bz * ( 1. - shK ), w ); }`,
  ao: `if ( shO > 0. ) { vec3 N = normalize( normal ), V = normalize( vViewPosition ), Nw = inverseTransformDirection( N, viewMatrix ), Vw = inverseTransformDirection( V, viewMatrix ), R = reflect( - Vw, Nw ), s = vec3( 0. ); float fr = pow( 1. - saturate( dot( N, V ) ), 5. );
      for ( int i = 0; i < ${shellLamps.length}; i ++ ) { vec3 d = SHL[ i ].xyz - shW; float l2 = dot( d, d ), l = sqrt( l2 ), g = smoothstep( -.12, .3, dot( shGw, d ) / l ), c = dot( R, d ) / l; s += vec3( 1., .60, .27 ) * SHL[ i ].w * g * ( exp( ( c - 1. ) * 95. ) * 3.4 + exp( ( c - 1. ) * 17. ) * 1.7 + exp( ( c - 1. ) * 3.6 ) * .42 + saturate( dot( Nw, d ) / l ) * .10 ) * ( 5. / ( 2.4 + l2 ) ) * hallFlick( SHL[ i ].z * 3. + SHL[ i ].x ); }
      /* 往下照的那些方向看到的是桌布：顺着反光找到布上那一点，那里有多亮就反多亮（取的是离布半尺高的光，柔一点，不然碗底的黑影会在铜面上印出一块块斑） */
      vec3 D = normalize( vec3( R.x, min( R.y, -.22 ), R.z ) ), D2 = normalize( vec3( shU.x * .9, -.75, shU.y * .9 ) ); vec3 q1 = shW + D * ( shW.y / - D.y ), q2 = shW + D2 * ( shW.y / - D2.y ); float e1 = length( hallVol( vec3( q1.x, .55, q1.z ), vec3( 0. ) ).xyz ), e2 = length( hallVol( vec3( q2.x, .55, q2.z ), vec3( 0. ) ).xyz ), dn = saturate( .62 - Nw.y * .6 );
      s *= mix( 1., .36, shH ) / ( 1. + .75 * s.r ) * mix( .12, 1., smoothstep( .58, .80, shQ ) ); reflectedLight.directSpecular *= mix( .3, 1., smoothstep( .58, .74, shQ ) ); /* 锅脚缩在底下，烛光被锅挡着照不进来 */ s += ( vec3( .52, .41, .20 ) * ( min( e1, 1.4 ) * .17 + min( e2, 1.4 ) * .10 ) + vec3( .042, .030, .020 ) ) * dn * mix( .16, 1.8, smoothstep( -.95, .15, R.y ) ); s *= mix( .5, 1., smoothstep( .55, .88, shQ ) );
      reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, reflectedLight.indirectSpecular * 1.5, shO ); reflectedLight.directSpecular += shO * ( diffuseColor.rgb * 1.25 + fr * .25 ) * s * mix( .8, 1., texelRoughness.r ); }` });
// 锅里的藕片、豆腐、蘑菇摆得靠边，边角从锅壁、锅底穿出来，锅外面就多出一块块棕色的平片（玩法用的高低不受影响，只管画出来的样子）：把穿出去的那一点收回锅壁里
const tuck = dish({ vs: ['', `{ mat4 M = modelMatrix * KIN_M; vec2 o = M[ 3 ].xz - vec2( ${POT.x.toFixed(3)}, ${POT.z.toFixed(3)} ); if ( dot( o, o ) < ${(POT.R * POT.R).toFixed(3)} && abs( M[ 3 ].y - .5 ) < 1.2 ) { vec3 w = ( M * vec4( transformed, 1. ) ).xyz, p = ( w - vec3( ${POT.x.toFixed(3)}, 0., ${POT.z.toFixed(3)} ) ) / ${POTS.toFixed(3)}; p.y = max( p.y, .034 ); float r = max( length( p.xz ), 1e-4 ), y = p.y, m = min( min( .60 + ( y - .034 ) * 5.4, .785 + ( y - .066 ) * 2.6 ), min( .845 + ( y - .090 ) * 1.55, min( .893 + ( y - .125 ) * .85, .918 + ( y - .160 ) * .4 ) ) ); p.xz *= min( 1., m / r ); if ( y < .2 ) transformed = ( inverse( M ) * vec4( p * ${POTS.toFixed(3)} + vec3( ${POT.x.toFixed(3)}, 0., ${POT.z.toFixed(3)} ), 1. ) ).xyz; } }`] });
function litWax(m, kind) { waxy(m).userData.kinU = { uWax: [kind === 'tree' ? 1 : 0, +CANDLE_SHAPE[kind].v.toFixed(2)] }; }

// 接触影贴着布面和米粒算。球底越高，暗部越浅、边越宽。真正朝光源方向的投影仍由灯算。
const ballAO = `
uniform vec3 uBallCenter;
float ballTouch( vec3 offset, float radius ) {
  vec3 q = offset / radius;
  float h = max( q.y - 1., 0. ), w = 1.46 + .58 * h;
  float a = 1. - smoothstep( 0., w * w, dot( q.xz, q.xz ) );
  return 1. - a * smoothstep( -.1, .42, q.y ) * .95 / ( 1. + h * ( 1.65 + h ) );
}`;
const onRice = dish({ fs: ballAO, uni: { uBallCenter: ballCenter },
  // 远看时柔化米缝的明暗，不让细碎的暗点盖住坡面。
  rough: `float farRice = smoothstep( 4.8, 11., length( vViewPosition ) );
    texelRoughness.r = mix( texelRoughness.r, .82, farRice * .62 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .84, .88, .98 ), farRice * .36 );`,
  ao: `{
  vec3 wp = ( geometryPosition - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
  float slope = smoothstep( 1.12, 3.17, wp.y );
  // 远处米粒缩成几像素，顺坡合成冷白的暗部，向上的透光仍偏暖。
  vec3 cool = mix( vec3( .70, .83, .95 ), vec3( 1., 1., 1. ), slope );
  reflectedLight.indirectDiffuse *= cool;
  reflectedLight.directDiffuse *= mix( vec3( 1. ), cool, farRice * .7 );
  reflectedLight.directSpecular *= 1. - .55 * farRice;
  float shade = ballTouch( uBallCenter - wp, ${BALL.r} );
  ${LAYOUT.foods.filter(f => f.k === 'sesameball' && Math.hypot(f.x - RICE.x, f.z - RICE.z) < RICE.R).map(f =>
    `shade = min( shade, ballTouch( vec3( ${f.x.toFixed(3)}, ${(f.y + f.s / 2).toFixed(3)}, ${f.z.toFixed(3)} ) - wp, ${(f.s / 2).toFixed(3)} ) );`).join('\n')}
  reflectedLight.directDiffuse *= shade; reflectedLight.indirectDiffuse *= shade;
  reflectedLight.directSpecular *= shade; reflectedLight.indirectSpecular *= shade;
}` });
// 桌上的烛光：离火苗近的地方封顶，蜡的滴痕、竹丝、桌布的织纹才看得见；够不到封顶线的地方一点不变，整张桌子的明暗就不变。头顶铁烛圈照得正亮的地方，封顶线再低一点
// 火苗：以前整张片朝着镜头，低头看就从烛芯上滑下来；现在立在烛芯上，近处不再把后面的东西叠成一片白。外面那圈光晕，镜头越近收得越小
// 大厅的光和火苗的画法写在 hall.js 里，这里只接着改桌面上空这一块；那边的写法变了会报错，不会悄悄失效
function softCandles(scene) {
  const C = THREE.ShaderChunk, k = 'lights_fragment_begin', a = 'if ( he > .002 ) {'; if (!C[k].includes('hallVol(') || C[k].includes('heTop')) return; if (!C[k].includes(a)) throw new Error('stage.js：hall.js 里算烛光的那一段变了，近处封顶插不进去');
  C[k] = C[k].replace(a, `if ( ht > 0. && he > .5 ) { float heTop = mix( 1.15, .7, saturate( hallPool( hp ) * 1.2 * hn.y ) ), q = max( 0., he - heTop ); he = mix( he, min( he, heTop + q / ( 1. + q * 1.5 ) ), ht ); }\n\t` + a);
  const f = scene.getObjectByName('flames'), m = f?.material; if (!m) return; const put = (s, a, b) => { if (!m[s].includes(a)) throw new Error('stage.js：火苗的着色器里没有 ' + a); m[s] = m[s].replace(a, b); };
  put('vertexShader', 'varying vec2 vP;', 'varying float vT; varying vec2 vP;'); put('vertexShader', 'vP = position.xy * R / a.w;', 'vT = step( .3, a.w ) * step( a.w, .36 ); float dT = length( ( viewMatrix * vec4( a.xyz, 1. ) ).xyz ); R = mix( R, max( a.w * .6, min( R, dT * .3 ) ), vT ); vP = position.xy * R / a.w;');
  put('vertexShader', 'vG *= vis;', 'vG *= vis * mix( 1., mix( .35, 1., smoothstep( 1.2, 5., dT ) ) * ( b.x < 1.6 ? .72 : 1. ), vT );');
  put('vertexShader', 'm.xy += position.xy * R;', 'vec3 fU = normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ), fX = normalize( cross( normalize( m.xyz ), fU ) ); m.xyz += mix( vec3( position.xy, 0. ), fX * position.x + fU * position.y, vT ) * R;');
  put('fragmentShader', 'varying vec2 vP;', 'varying float vT; varying vec2 vP;'); put('fragmentShader', ', 1. ); }', ', vT * f * .8 ); }');
  Object.assign(m, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, needsUpdate: true }); // 桌上的火苗遮住一点后面的东西；别的火苗 alpha 是 0，和原来的叠加一样
}
// 烘焙工具仍然同步搭桌。播放过桥镜头时，每做完一组菜就检查这一帧还剩多少时间。
export function buildStage(...args) {
  const steps = stageSteps(...args);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
export async function stageDuringIntro(rest, ...args) {
  const steps = stageSteps(...args);
  let start = performance.now();
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
    if (performance.now() - start > 5) { await rest(); start = performance.now(); }
  }
}
function* stageSteps(scene, A, tier = 'high', heights = null) { // heights：data/world.bin 读出来的高度图，算贴地的暗影用；烘的时候还没有，就不画
  LOD.coarse = tier === 'low' ? 1 : 1.4; // 高画质的菜和碗碟早一点换成粗的（1080 的画面上差不到 4 个像素），同屏少十几万面
  const disc = n => new THREE.CircleGeometry(1, n).rotateX(-Math.PI / 2), M = makeMats(tier);
  yield;
  const G = { low: tier === 'low', disc: tier === 'low' ? disc(24) : lite(disc(48), () => disc(24)), spoon: spoonGeo(tier) }, riceT = riceTile(tier === 'low' ? 512 : 1024), riceM = A.foodMat(riceT, { ...RICE_MAT, tint: [0.80, 0.77, 0.80], cc: 0, ns: 0.75 }, tier), moundM = A.foodMat(riceT, { ...RICE_MAT, cc: 0, ns: 0.75 }, tier), grainG = tier === 'low' ? grainGeo(true) : lite(grainGeo(false), () => grainGeo(true)), grainM = A.foodMat(grainTile(), RICE_MAT, tier), pile = strew(grainG, grainM), root = new THREE.Group(), bake = [], batches = new Map(), foods = new Map(), S = { root, M, G, bake, trees: null, dyn: {}, slims: [] }; scene.add(root);
  yield;
  // 以实际分盘结果登记，不能按摆盘顺序推实例号。降档只换几何和材质，引用与静止矩阵保留。
  S.wave = new THREE.Vector4(0, 0, 0, 0);
  S.wave2 = new THREE.Vector4(0, 0, 0, 0);
  onRice(moundM); onRice(grainM); moundM.userData.rice = grainM.userData.rice = true;
  S.parts = []; S.riceTops = [];
  S.flames = scene.getObjectByName('flames')?.geometry.attributes.a;
  const candles = new Set(BRASS.flatMap(n => [n, A.infoOf(n).wax]));
  const parts = (o, name) => {
    for (const mesh of o.isInstancedMesh ? [o] : o.children) {
      for (let i = 0; i < mesh.count; i++) {
        const base = new THREE.Matrix4(); mesh.getMatrixAt(i, base);
        S.parts.push({ name, mesh, i, base });
      }
    }
  };
  softCandles(scene); const add = (geo, mat, surf, m, z, shadow = true) => { const k = geo.uuid + mat.uuid + chunk(z) + surf; let b = batches.get(k); if (!b) batches.set(k, b = { geo, mat, surf, list: [], shadow }); b.list.push(m); };
  // 模型做的器皿（assets.js 的 table 组，半径都是 1）：半径 r，竖着放大 v
  const models = new Map(), ovals = new Map(), ware = (name, surf, x, y, z, r, v, yaw = 0, look = name) => { const k = [name, surf, chunk(z), look].join('|'); (models.get(k) || models.set(k, []).get(k)).push(mat4(x, y, z, r, v, r, yaw)); };
  for (const v of LAYOUT.vessels) { const { t, x, y, z, r, h, yaw } = v;
    if (t === 'plate' && v.sy) { if (!heights) ware('plate', SURF.china, x, y, z, r, r * PLATE_V * v.sy, yaw + spin(x, z)); const fp = forestPlate(tier); S.garlic = fp.userData.garlic; root.add(fp); } // 西兰花的大盘子单独做；踩的高低还照原来那只
    else if (t === 'plate') ware('plate', SURF.china, x, y, z, r, r * PLATE_V * (v.sy || 1), yaw + spin(x, z));
    else if (t === 'oval') { const k = h + '|' + chunk(z); (ovals.get(k) || ovals.set(k, []).get(k)).push(mat4(x, y, z, r, r * PLATE_V, r, yaw)); }
    else if (t === 'bowl' || t === 'ricebowl') { ware('bowl', SURF.china, x, y, z, r, h / A.infoOf('bowl').hr, yaw + spin(x, z)); if (v.soup) add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.62, z, r * 0.815, 1, r * 0.815), z, false); else if (t === 'ricebowl') { add(dome(), riceM, SURF.rice, mat4(x, y + h * 0.75, z, r * 0.9, r * 0.62, r * 0.9, yaw), z); const mesh = pile(Math.round(r * r * (tier === 'low' ? 100 : 330)), domeAt(x, y + h * 0.75, z, r, yaw), x * 7 + z); root.add(mesh); S.riceTops.push({ x, z, mesh }); } }
    else if (t === 'cup') { ware('teacup', SURF.china, x, y, z, r, h / A.infoOf('teacup').hr, spin(x, z), v.v === 'blue' ? 'teacup' : 'bigcup'); if (v.soup) add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.78, z, r * 0.855, 1, r * 0.855), z, false); }
    else if (t === 'dip') { ware('dipdish', SURF.china, x, y, z, r, h / A.infoOf('dipdish').hr, spin(x, z)); add(G.disc, M.soup[v.soup], SURF.china, mat4(x, y + h * 0.66, z, r * 0.878, 1, r * 0.878), z, false); }
    else if (t === 'steamer') ware('steamerbase', SURF.wood, x, y, z, r, h / A.infoOf('steamerbase').hr, yaw + spin(x, z));
    else if (t === 'lid') ware('steamertop', SURF.wood, x, y, z, r, r, yaw + spin(x, z));
    else if (t === 'step') { // 盖着竹盖的蒸笼：盖沿的高度 = h，从桌布到盖沿直上直下，中间没有能踩着爬上去的台阶。flat：垫脚的那两只，盖子压平，站上去离锅沿还差一跳
      const { hr } = A.infoOf('steamerbase'), top = r * (v.flat ? 0.3 : 0.9), hb = h - LID_RIM * top, n = [1, 2, 3].reduce((a, i) => { const q = Math.abs(Math.log(hb / r / (hr * i))); return q < a[0] ? [q, i] : a; }, [9, 0])[1], a0 = yaw + spin(x, z);
      for (let i = 0; i < n; i++) ware('steamerbase', SURF.wood, x, y + hb * i / n, z, r * (1 - i * 0.012), hb / n / hr, a0 + i * 2.1); ware('steamertop', SURF.wood, x, y + hb, z, r, top, a0 + 1); }
    else if (t === 'teapot') { const s = h / A.infoOf('teapot').hr; ware('teapot', SURF.china, x, y, z, s, s, yaw); }
    else if (t === 'spoon') add(G.spoon, M.por, SURF.china, mat4(x, y, z, r, r, r, yaw), z);
    else throw new Error('不认识的器皿：' + t);
  }
  yield;
  dressStreet(S, root, tier);
  yield;
  // 烛台和蜡身（火苗归 hall.js）
  for (const [kind, { model, wicks }] of Object.entries(CANDLE_SHAPE)) { const e = A.infoOf(model); if (JSON.stringify(e.wicks) !== JSON.stringify(wicks)) throw new Error('layout.js 里的烛芯位置和模型清单对不上：' + model); litWax(A.get(e.wax).children[0].material, kind); }
  for (const c of CANDLES) { const { model, v, w } = CANDLE_SHAPE[c.kind]; for (const n of [model, A.infoOf(model).wax]) ware(n, SURF.copper, c.x, c.y, c.z, w, v, c.yaw); }
  S.slim = () => { const to = new Map(); scene.traverse(o => { const g = o.geometry, f = g?.userData.lite; if (!f) return; if (!to.has(g)) to.set(g, f()); o.geometry = to.get(g); if (o.userData.few) o.count = Math.ceil(o.count * o.userData.few); }); for (const g of to.keys()) g.dispose(); for (const f of S.slims) f(); }; // 玩到一半降到低档：代码做的东西也换成低档的形状，材质不动，不用重编
  yield;
  S.onMaterial = (m, old, name) => { if (old && !S.slimmed && A.tierNow() === 'low') { S.slimmed = true; S.slim(); } for (const [kind, { model }] of Object.entries(CANDLE_SHAPE)) if (A.infoOf(model).wax === name) litWax(m, kind); if (BAMBOO.includes(name)) matte(m); if (CHINA.includes(name)) glaze(m); if (name === 'bowl') { if (!m.userData.blue) { const a = m.map, t = blueTex(tier === 'low' ? 1024 : 2048, a.image); t.repeat.copy(a.repeat); t.offset.copy(a.offset); t.channel = a.channel; m.map = t; m.userData.blue = 1; } bigU.tBand.value = m.map; if (old) S.thinRim?.(); } if (name === 'teapot') cobalt(m); if (BRASS.includes(name)) brass(m); if (name === 'teacup') { const b = S.ivory || (S.ivory = solidMat(m)); if (old) Object.assign(b, { map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, clearcoat: m.clearcoat }); else ivory(b); fen(m); } if (name === 'hotpot') { if (heights) sealEars(A.get(name).children[0].geometry); m.color.setRGB(1.7, 1.6, 1.5); /* 锅里暗，铜色提一点 */ shell(m); const on = m.onBeforeCompile; m.onBeforeCompile = function (s, r) { on.call(this, s, r); s.uniforms.emissiveMap = { value: shellTex(tier === 'low') }; }; /* 只塞进参数里，不写 m.emissiveMap：写了 three 会为它另编一种着色器 */ } if (INPOT.includes(name)) tuck(m); };
  for (const n of [...BAMBOO, ...CHINA, ...BRASS, 'hotpot', ...INPOT]) {
    const m = A.get(n).children[0].material;
    if (n === 'bowl' && !m.userData.blue) yield* blueLayers(tier === 'low' ? 1024 : 2048, m.map.image);
    S.onMaterial(m, null, n);
    yield;
  } // 换档以后新的蜡也要透光，新的竹子也要哑光
  for (const [k, l] of models) { const [name, surf, , look] = k.split('|'), o = A.getInstanced(name, l); if (look === 'bigcup') for (const c of o.children) c.material = S.ivory; tintEach(o, TINT[look], BAMBOO.includes(name)); parts(o, candles.has(name) ? 'candle' : name); root.add(o); bake.push([o, +surf]); }
  for (const [k, l] of ovals) { const o = A.getOval('plate', parseFloat(k), l); root.add(o); bake.push([o, SURF.china]); }
  const liquids = new Map(Object.entries(M.soup).map(([k, mat]) => [mat, 'soup:' + k]));
  for (const b of batches.values()) { const o = new THREE.InstancedMesh(b.geo, b.mat, b.list.length); b.list.forEach((m, i) => o.setMatrixAt(i, m)); o.castShadow = b.shadow; o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); bake.push([o, b.surf]); parts(o, liquids.get(b.mat) || (b.mat === riceM ? 'dome' : 'spoon')); }
  yield;
  for (const f of LAYOUT.foods) { const k = f.k + '|' + chunk(f.z); (foods.get(k) || foods.set(k, []).get(k)).push(mat4(f.x, f.y, f.z, f.s, f.s, f.s, f.yaw, f.rx, f.rz)); }
  for (const [k, l] of foods) { const name = k.split('|')[0], o = A.getInstanced(name, l); parts(o, name); root.add(o); bake.push([o, SURF.food]); }
  S.trees = A.getInstanced('broccoli', LAYOUT.trees.map(f => mat4(f.x, f.y, f.z, f.s, f.s, f.s, f.yaw)));
  // 前排深、后排浅，给林中两侧出口留透光。只用原实例的颜色，茎和碰撞位置不动。
  S.trees.traverse(o => {
    if (!o.isInstancedMesh) return;
    const m = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      const x = m.elements[12], z = m.elements[14], d = THREE.MathUtils.smoothstep(FOREST.z - z, -1.8, 1.8), v = .90 + .18 * rnd1(x, z, 17);
      o.setColorAt(i, col.setRGB(.64 + d * 1.43, .81 + d * .77, 1.20 - .57 * d).multiplyScalar(v));
    }
  });
  root.add(S.trees); parts(S.trees, 'broccoli');
  yield;
  { // 西兰花的茎和盘面相接的地方：一圈暗，跟着盘面的高低贴（盘子中间平、边上翘）
    const { x: X, z: Z, R, flat } = FOREST, PR = [[0, 0.0549], [0.42, 0.0583], [0.6, 0.0432], [0.68, 0.0629], [0.76, 0.1139], [0.85, 0.2286], [0.98, 0.3106], [1.1, 0.3106]], hAt = r => { r = Math.min(1.09, r / R); let i = 1; while (PR[i][0] < r) i++; const [a, b] = [PR[i - 1], PR[i]]; return (a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0])) * R * flat * PLATE_V; };
    const P = [], C = [], I = [], n = 18, ring = [[0, 0.62], [0.40, 0.62], [0.50, 0.36], [0.64, 0.13], [0.86, 0]]; for (const f of LAYOUT.trees) { const b = P.length / 3, k = f.s * 0.37; for (const [q, a] of ring) for (let i = 0; i < n; i++) { const g = i / n * Math.PI * 2, x = f.x + Math.cos(g) * q * k, z = f.z + Math.sin(g) * q * k, r = Math.hypot(x - X, z - Z); P.push(x, hAt(r) + 0.006, z); C.push(0.030, 0.026, 0.006, r > R * 0.97 ? 0 : a); } for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < n; i++) { const a = b + j * n + i, c = b + j * n + (i + 1) % n; I.push(a, c, a + n, c, c + n, a + n); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); o.renderOrder = 2; o.name = 'treefoot'; root.add(o); }

  const solo = (geo, mat, surf, x, y, z, parent = root) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); if (surf >= 0) bake.push([o, surf]); return o; };
  // 大铜锅：宽锅沿能站，中间一根炭火烟囱（火山）。汤面的内外圈都藏在铜壁里
  const one = (name, surf, x, z, r, v, yaw = 0) => { const o = A.get(name); o.position.set(x, 0, z); o.rotation.y = yaw; o.scale.set(r, v, r); root.add(o); if (surf >= 0) bake.push([o, surf]); return o; };
  { const { x, z, R, lip, broth, chim } = POT, s = R + lip; one('hotpot', SURF.copper, x, z, s, s); S.broth = solo(new THREE.RingGeometry(chim.r0 * 0.9, R - 0.05, tier === 'low' ? 64 : 160, 1).rotateX(-Math.PI / 2), M.broth, SURF.broth, x, broth, z); S.broth.castShadow = false; solo(new THREE.CircleGeometry(chim.r1 * 0.9, 32).rotateX(-Math.PI / 2), M.ember, SURF.copper, x, chim.h - 0.22, z).castShadow = false; }
  yield;
  S.soup = new Soup(root, tier, S.broth); // 辣椒、葱花、水泡；等 view_traps.js 把浮块的形状给它
  yield;
  // 大饭碗和米饭山
  { const { x, z, R, H } = RICE; const big = one('bowl', -1, x, z, R, (H + 0.02) / A.infoOf('bowl').hr, 0.4).children[0];
    // 踩上去的手感照原来那只碗（外壁、碗口和看到的差不到 0.1）：从饭山滑下来，碗口那一下正好把老鼠弹出去，麻球追的节奏靠它。这个形状不画，只给 bake.mjs 量高低
    const feel = new THREE.Mesh(lathe([[0, 0.05], [R * 0.36, 0.05], [R * 0.4, 0], [R * 0.45, 0.05], [R * 0.74, H * 0.34], [R * 0.94, H * 0.74], [R, H], [R * 0.982, H + 0.02], [R * 0.92, H * 0.74], [R * 0.7, H * 0.4], [0, H * 0.2]], 128, 48), M.por); feel.position.set(x, 0, z); bake.push([feel, SURF.china]); (S.thinRim = () => { const old = big.userData.thin; big.geometry = big.userData.thin = thinRim(A.get('bowl').children[0].geometry, feel.geometry, (H + 0.02) / A.infoOf('bowl').hr); old?.dispose(); })();
    // 踩的高低照原来那张光面（feelRice），只给 bake.mjs 量；画出来的面往下收一点、起伏一团一团的，上面再撒真的米粒，最高的也不比踩的面高出 0.035
    if (!heights) { const f = new THREE.Mesh(riceGeo(tier), riceM); f.position.set(x, RICE.base, z); bake.push([f, SURF.rice]); }
    const rg = riceGeo(tier, true), r = solo(tier === 'low' ? rg : lite(levels([rg, riceGeo('low', true)], RICE.mr * 2, [0.45]), () => riceGeo('low', true)), moundM, -1, x, RICE.base, z), t0 = RICE_MAT.tint; r.name = 'rice'; hookMesh(r); const pk = r.onBeforeRender; r.onBeforeRender = (_, __, c, geo) => { pk(_, __, c, geo); const d = Math.hypot(c.position.x - x, c.position.z - z), k = S.grains ? Math.max(0, Math.min(1, (10.6 - d) / 4)) : 0; moundM.color.setRGB(t0[0] * (1 - 0.26 * k), t0[1] * (1 - 0.32 * k), t0[2] * (1 - 0.40 * k)); const strength = .25 + .50 * k; moundM.normalScale.set(strength, -strength); }; /* 近处上面撒着米粒，底图就是压在下面的那层，暗一点、暖一点；远了只看得到底图，亮回来 */ yield; root.add(S.grains = moundGrains(pile, tier)); }
  yield;
  // 筷子桥
  { const a = new THREE.Vector3(...BRIDGE.a), b = new THREE.Vector3(...BRIDGE.b), d = b.clone().sub(a).normalize(), off = new THREE.Vector3(-d.z, 0, d.x).normalize(), L = BRIDGE.L; for (const s of [-1, 1]) { const o = solo(new THREE.CylinderGeometry(BRIDGE.r1 * 1.1, BRIDGE.r0, L, 20), M.lacq, -1, 0, 0, 0); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); o.position.copy(a).addScaledVector(off, BRIDGE.gap * s).addScaledVector(d, L / 2 - 0.5); for (const e of [L / 2 - 0.5, L / 2 - 0.62, L / 2 - 1.1]) { const t = new THREE.Mesh(new THREE.TorusGeometry(BRIDGE.r1 * 1.12, 0.013, 8, 28), M.gold); t.rotation.x = Math.PI / 2; t.position.y = e; o.add(t); } } }
  // 高脚盘
  { const { x, z, r, h, dish } = GOAL; solo(lathe([[0, 0], [r, 0], [r, 0.08], [r * 0.8, 0.18], [0.2, 0.45], [0.15, 0.9], [0.24, 1.15], [0.15, 1.4], [0.16, h - 0.45], [0.42, h - 0.24], [dish * 0.8, h - 0.1], [dish, h + 0.06], [dish * 0.97, h + 0.08], [dish * 0.78, h], [0, h - 0.02]], 72, 90), M.lacq, SURF.stand, x, 0, z); for (const [y, q] of [[0.09, r * 1.0], [1.15, 0.245], [h + 0.07, dish * 0.985]]) { const t = solo(new THREE.TorusGeometry(q, 0.022, 8, 72), M.gold, -1, x, y, z); t.rotation.x = Math.PI / 2; } tower(root, A, M, tier); }
  yield;
  const satin = { value: tier === 'low' ? 0 : 1 };
  const tc = heights ? yield* contact(heights, tier) : null;
  yield;
  S.cloth = cloth(root, tier, tc, S.wave, S.wave2, satin);
  yield;
  // 转盘和菜都在动，既不进静态高度图，也不和桌外的菜合批。
  if (heights) S.tray = makeTurntable(S, A, mat4);
  yield;
  S.slims.push(() => { satin.value = 0; S.wave.setScalar(0); S.wave2.setScalar(0); });
  S.tris = () => { let n = 0; scene.traverse(o => { if (o.isMesh && o.visible) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); }); return Math.round(n); };
  return S;
}
// 同一样东西每只深浅不一样：按摆的位置定，每次打开都一样。[深浅差多少, 冷暖差多少, 整体乘的红、绿、蓝]。笼屉的木色原来偏红偏暗，调得和竹盖是一套
const LID_RIM = 0.172 /* 竹盖模型的盖沿多高 */, PLATE_V = 0.45 /* 盘子压浅：盘沿和以前一样矮，走得上去 */, TINT = { steamerbase: [0.17, 0.07, 2.15, 2.75, 2.35], steamertop: [0.15, 0.06, 1.75, 1.75, 1.75], bowl: [0.06, 0.03, 1.2, 1.17, 1.1], teapot: [0.03, 0.02, 1.34, 1.31, 1.25], plate: [0.04, 0.05, 1.08, 1.08, 1.08], teacup: [0.13, 0.1, 1, 1, 1], bigcup: [0.05, 0.04, 1, 1, 1], dipdish: [0.16, 0.08, 1.7, 1.7, 1.65] }, rnd1 = (x, z, k) => { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }, spin = (x, z) => rnd1(x, z, 1) * 6.2832;
const AGE = [[0.26, 1.42, 1.62, 2.05], [0.38, 1.0, 1.42, 1.30], [0.62, 1, 1, 1], [0.84, 0.50, 0.40, 0.34], [1, 0.74, 0.86, 1.05]]; // 竹子的新旧 [占到几成, 红, 绿, 蓝]：新竹发白、刚出来的发青、用熟的蜜色、老的深棕、晒旧的发灰
function tintEach(o, t, age) { if (!t) return; const m4 = new THREE.Matrix4(), c = new THREE.Color(); o.traverse(m => { if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); const [x, y, z] = m4.elements.slice(12, 15), l = 1 + (rnd1(x + y * 3.7, z, 2) * 2 - 1) * t[0], w = (rnd1(x + y * 3.7, z, 3) * 2 - 1) * t[1]; const g = age ? AGE.find(a => rnd1(x * 1.7 + y * 5.1, z, 5) <= a[0]) : [0, 1, 1, 1]; m.setColorAt(i, c.setRGB(t[2] * l * (1 + w * 0.5) * g[1], t[3] * l * g[2], t[4] * l * (1 - w) * g[3])); } }); }
// 小饭碗里的饭：和大饭山同一张米粒贴图。贴图从顶上往四周量着弧长铺，旁边不会拉长
let DG; function dome() { if (DG) return DG; const g = new THREE.SphereGeometry(1, 36, 12, 0, 6.2832, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.03 * Math.sin(x * 9) * Math.cos(z * 8 + y * 5); p.setXYZ(i, x * k, y * k, z * k); { const q = Math.hypot(x, z) || 1, a = Math.acos(Math.min(1, Math.max(0, y))) * 0.7 / GRAIN.T; g.attributes.uv.setXY(i, x / q * a, z / q * a); } } g.computeVertexNormals(); return DG = g; }

// 东西和桌布挨着的地方暗下去，不然小菜、小碟看着像浮着。照玩法用的高度图（data/world.bin）算一张图，画进桌布自己的颜色里：
// 圆的、长的、歪的都贴着真的脚印，也不会从盘子底下透上来（以前另垫黑圆片，远看透过盘面，就是西兰花盘子里那圈黑）
// 复用接触影图的另外三路。沿盘底拉起两三道弯褶，每道褶在离开盘底后渐平。
// 每个盘子只写附近的一小块，画面上不用再逐盘找距离。
function* puckers(O, w, h, k, floor) {
  const rnd = rng(61), byte = x => Math.max(0, Math.min(255, Math.round(x)));
  const gather = ({ x, y, z, r, h: sy, t, yaw }) => {
    if (y > .025 || r < .29 || t === 'spoon' || t === 'lid') return;
    const times = Math.min(4, Math.max(2, Math.ceil(2.4 * r))), a0 = rnd() * Math.PI * 2;
    for (let i = 0; i < times; i++) {
      // 经线受横向牵拉，先在左右两侧拢起，宽盘还有少数斜向的细褶。
      const fan = rnd() * .48 + .04;
      const a = i < 2 ? (i ? Math.PI - fan : fan) : a0 + i * Math.PI * .5 + fan;
      const dx = Math.cos(a), dz = Math.sin(a);
      // 沿投影半径找圈足，避开盘沿下的悬空段。椭圆盘按摆放角度量半径。
      const rim = t === 'oval' ? r / Math.hypot(Math.cos(a + yaw), Math.sin(a + yaw) / sy) : r;
      let foot = rim;
      for (; foot > rim * .33; foot -= CELL) {
        const col = Math.floor((x + dx * foot - AREA.x0) / CELL), row = Math.floor((z + dz * foot - AREA.z0) / CELL);
        if (floor[row * AREA.nx + col] <= .035) break;
      }
      const ox = (x + dx * foot - AREA.x0) * k - .5, oz = (z + dz * foot - AREA.z0) * k - .5;
      for (const j of [0, 1, -1]) {
        const angle = a + (rnd() - .5) * .39 + j * (.2 + rnd() * .33);
        const c = Math.cos(angle), s = Math.sin(angle), lean = (rnd() - .5) * .42;
        const len = (rim - foot + .48 + Math.min(r, .93) * .42 + rnd() * .36) * k * (j ? .69 : 1);
        const width = (.048 + rnd() * .047) * k, amp = (j ? 70 : 117) * (.72 + .28 * rnd());
        const endX = ox + c * len, endZ = oz + s * len, pad = 2 * width + Math.abs(lean * len);
        const x0 = Math.max(0, Math.floor(Math.min(ox, endX) - pad)), x1 = Math.min(w - 1, Math.ceil(Math.max(ox, endX) + pad));
        const z0 = Math.max(0, Math.floor(Math.min(oz, endZ) - pad)), z1 = Math.min(h - 1, Math.ceil(Math.max(oz, endZ) + pad));
        for (let v = z0; v <= z1; v++) for (let u = x0; u <= x1; u++) {
          const l = ((u - ox) * c + (v - oz) * s) / len;
          if (l <= 0 || l >= 1) continue;
          const q = ((v - oz) * c - (u - ox) * s + lean * len * l * (1 - l)) / (width * (1.1 - .5 * l));
          if (Math.abs(q) > 2.2) continue;
          const dh = -2 * q * Math.exp(-q * q) * amp * l * (1 - l) * 4;
          const p = 4 * (v * w + u);
          O[p + 1] = byte(O[p + 1] - s * dh); O[p + 2] = byte(O[p + 2] + c * dh);
        }
      }
    }
  };
  for (const v of LAYOUT.vessels) { gather(v); yield; }
}
// 只给路两侧的几簇云头选金线，避开对称长边。这里定范围，细针脚随云纹织进 tRoll。
function gilding(O, w, h, k) {
  const rnd = rng(93);
  for (const { p, w: half, main } of PATHS) {
    for (let j = 1; j < p.length; j++) {
      const [x, z] = p[j - 1], dx = p[j][0] - x, dz = p[j][1] - z, length = Math.hypot(dx, dz);
      for (const side of [-1, 1]) for (let l = .3 + rnd(); l < length; l += 1.4 + rnd() * (main ? 1.7 : 2.6)) {
        const d = side * (half + .15 + .39 * rnd()), r = (.46 + .28 * rnd()) * k;
        const ox = (x + (l * dx - d * dz) / length - AREA.x0) * k - .5;
        const oz = (z + (l * dz + d * dx) / length - AREA.z0) * k - .5;
        for (let v = Math.max(0, Math.floor(oz - r)); v <= Math.min(h - 1, oz + r); v++) {
          for (let u = Math.max(0, Math.floor(ox - r)); u <= Math.min(w - 1, ox + r); u++) {
            const p = 4 * (v * w + u) + 3, q = 1 - ((u - ox) ** 2 + (v - oz) ** 2) / (r * r);
            O[p] = Math.max(O[p], 255 * Math.min(1, q * 1.6));
          }
        }
      }
    }
  }
}
// 分行读高度图，每遍模糊仍按原来的顺序加减，贴图完成后才交给桌布。
function* contact(b, tier) {
  const q = tier === 'low' ? 3 : 2, w = AREA.nx / q | 0, h = AREA.nz / q | 0, A = new Float32Array(w * h), B = new Float32Array(w * h); // A 贴着布的（窄而黑），B 高的、悬着一点的（宽而淡）
  // 每格按覆盖率取样，免得只取偏心的一点，窄圈足一侧有影、另一侧漏光。
  // 碗脚到外壁有一小级台阶，暗部随底面离布的高度渐淡，不能在台阶处断开。
  for (let j = 0; j < h; j++) {
    if ((j & 127) === 0) yield;
    for (let i = 0; i < w; i++) {
      const p = j * w + i, k = j * q * AREA.nx + i * q;
      let foot = 0, wide = 0;
      for (let z = 0; z < q; z++) for (let x = 0; x < q; x++) {
        const n = k + z * AREA.nx + x, t = b.top[n], u = b.bot[n];
        if (t < .03 || u > 1.2) continue;
        const g = Math.max(0, u);
        foot += Math.max(0, 1 - g / .27) * Math.min(1, t / .12);
        wide += Math.exp(-g * 2.6) * Math.min(1, t / .75);
      }
      A[p] = foot / (q * q); B[p] = wide / (q * q);
    }
  }
  const T = new Float32Array(w * h);
  const rows = (F, r, start, end) => {
    for (let j = start; j < end; j++) { let s = 0; for (let i = -r; i < w; i++) { if (i + r < w) s += F[j * w + i + r]; if (i - r - 1 >= 0) s -= F[j * w + i - r - 1]; if (i >= 0) T[j * w + i] = s / (2 * r + 1); } }
  };
  const cols = (F, r, start, end) => {
    for (let i = start; i < end; i++) { let s = 0; for (let j = -r; j < h; j++) { if (j + r < h) s += T[(j + r) * w + i]; if (j - r - 1 >= 0) s -= T[(j - r - 1) * w + i]; if (j >= 0) F[j * w + i] = s / (2 * r + 1); } }
  };
  for (const [F, r] of [[A, tier === 'low' ? 1 : 2], [B, tier === 'low' ? 4 : 6]]) {
    for (let n = 0; n < 2; n++) {
      for (let j = 0; j < h; j += 256) { yield; rows(F, r, j, Math.min(h, j + 256)); }
      for (let i = 0; i < w; i += 48) { yield; cols(F, r, i, Math.min(w, i + 48)); }
    }
  }
  yield;
  const O = new Uint8Array(w * h * 4); for (let k = 0; k < w * h; k++) { const a = Math.min(1, A[k] * 1.55), c = Math.min(1, B[k] * 1.5); O[k * 4 + 1] = O[k * 4 + 2] = 128; O[k * 4] = 255 * (1 - 0.70 * a * a * (3 - 2 * a)) * (1 - 0.44 * c * c * (3 - 2 * c)); }
  yield* puckers(O, w, h, 1 / (q * CELL), b.bot);
  yield;
  gilding(O, w, h, 1 / (q * CELL));
  const t = new THREE.DataTexture(O, w, h); t.unpackAlignment = 1; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const onCloth = (m, t) => t ? patch(m, 'touch', [[VS, '#include <common>', 'varying vec2 vTc;'], [VS, '#include <begin_vertex>', `vTc = ( ( modelMatrix * vec4( transformed, 1. ) ).xz - vec2( ${AREA.x0}, ${AREA.z0} ) ) / vec2( ${(AREA.nx * CELL).toFixed(4)}, ${(AREA.nz * CELL).toFixed(4)} );`], [FS, '#include <common>', 'varying vec2 vTc; uniform sampler2D tTouch; uniform vec3 uCupFoot;' + ballAO], [FS, '#include <map_fragment>', 'prTouch = texture2D( tTouch, vTc );'], [FS, '#include <opaque_fragment>', `float tch = prTouch.r;
{
  float t = tch;
  if ( abs( vPr.y - uBallCenter.z ) < 4. ) t *= ballTouch( uBallCenter - vec3( vPr.x, 0., vPr.y ), ${BALL.r} );
  vec2 d = vPr - uCupFoot.xz;
  if ( dot( d, d ) < 1. ) {
    float h = max( 0., uCupFoot.y ), rim = ${CUP.r} * 1.46 + .32 * min( h, 1. );
    t *= 1. - .8 * ( 1. - smoothstep( ${(CUP.r * .82) ** 2}, rim * rim, dot( d, d ) ) ) / ( 1. + 6. * h );
  }
  gl_FragColor.rgb *= t;
  // 几道投影重叠时，给最暗的经纬留一点青色漫反射，不让布面变成纯黑。
  float dark = 1. - smoothstep( 0., .046, max( gl_FragColor.g, max( gl_FragColor.r, gl_FragColor.b ) ) );
  gl_FragColor.rgb += vec3( .005, .010, .0065 ) * dark * ( .82 + min( .3, diffuseColor.g ) );
}
{ vec2 pq = vTc * vec2( ${(AREA.nx * CELL).toFixed(4)}, ${(AREA.nz * CELL).toFixed(4)} ) + vec2( ${(AREA.x0 - POT.x).toFixed(4)}, ${(AREA.z0 - POT.z).toFixed(4)} ); float pr = length( pq ), pk = smoothstep( ${(POT.R + 0.75).toFixed(2)}, ${(POT.R - 0.7).toFixed(2)}, pr ); /* 火锅底下：影子要暗，可是周围桌面的亮会从锅沿底下漏进去一点，布纹看得见；越往里越暗 */
  if ( pk > 0. ) { vec3 pl = normalize( ( viewMatrix * vec4( pq.x / pr, .5, pq.y / pr, 0. ) ).xyz ); gl_FragColor.rgb += diffuseColor.rgb * vec3( 1.05, .80, .56 ) * pk * mix( .045, .15, smoothstep( 3.2, 5.7, pr ) ) * mix( .5, 1., tch ) * max( 0., 1.9 * dot( normal, pl ) ); } }`]], { tTouch: { value: t }, uBallCenter: ballCenter, uCupFoot: cupFoot }) : m;

// 高脚盘底下的金莲瓣，和盘子上的寿桃塔（塔尖那只大桃子会滚下来，在 view_traps.js）
function tower(root, A, M, tier) {
  const { x, z, h, dish, pile } = GOAL, under = r => { const P = [[0.15, h - 0.5], [0.42, h - 0.25], [dish * 0.8, h - 0.115], [dish, h + 0.03]]; let i = 1; while (i < 3 && r > P[i][0]) i++; const [a, b] = P[i - 1], [c, d] = P[i]; return b + (d - b) * (r - a) / (c - a); };
  // 一瓣：金边、里面往根上变红、几道细筋。自己带一点光，抬头看也不黑
  const pt = canvas(128, 256, (c, W, H) => { const g = c.createLinearGradient(0, H, 0, 0); g.addColorStop(0, '#a3261a'); g.addColorStop(0.45, '#d8612a'); g.addColorStop(1, '#f7c65c'); c.fillStyle = g; c.fillRect(0, 0, W, H); for (let i = -5; i <= 5; i++) { c.strokeStyle = 'rgba(255,214,120,.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(W / 2 + i * 9, H); c.quadraticCurveTo(W / 2 + i * 11, H * 0.4, W / 2 + i * 4, H * 0.06); c.stroke(); } const e = c.createLinearGradient(0, 0, W, 0); for (const [q, a] of [[0, 1], [0.1, 1], [0.17, 0], [0.83, 0], [0.9, 1], [1, 1]]) e.addColorStop(q, `rgba(255,205,92,${a})`); c.fillStyle = e; c.fillRect(0, 0, W, H); });
  const gold = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.36, metalness: 0.35, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: pt, emissiveIntensity: 0.32 }), petal = (low, n, r0, r1, off, bulge, turn) => { const nu = low ? 4 : 10, nt = low ? 5 : 14, P = [], U = [], I = []; for (let k = 0; k < n; k++) { const b0 = P.length / 3; for (let j = 0; j <= nt; j++) for (let i = 0; i <= nu; i++) { const t = j / nt, u = i / nu * 2 - 1, r = r0 + (r1 - r0) * t, w = Math.PI / n * 1.04 * Math.pow(1 - t ** 5, 0.55), a = (k + turn) / n * 2 * Math.PI + u * w; P.push(x + Math.sin(a) * r, under(r) - off - bulge * (1 - u * u) * Math.sin(Math.min(1, t * 0.95 + 0.08) * Math.PI), z + Math.cos(a) * r); U.push(i / nu, t); } for (let j = 0; j < nt; j++) for (let i = 0; i < nu; i++) { const a = b0 + j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; }, petals = (...a) => { const o = new THREE.Mesh(tier === 'low' ? petal(true, ...a) : lite(levels([petal(false, ...a), petal(true, ...a)], dish * 2, [0.3]), () => petal(true, ...a)), gold); o.castShadow = o.receiveShadow = true; o.name = 'petals'; root.add(hookMesh(o)); };
  petals(16, 0.55, dish * 1.0, 0.012, 0.09, 0); petals(12, 0.2, 1.02, 0.05, 0.1, 0.5);
  { const g = lathe([[0.2, under(0.2) - 0.006], [0.42, under(0.42) - 0.006], [0.8, under(0.8) - 0.006], [dish * 0.8, under(dish * 0.8) - 0.02], [dish * 0.985, under(dish) - 0.03]], tier === 'low' ? 32 : 72, 16), o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#a81b14', roughness: 0.4, side: THREE.DoubleSide, emissive: '#8a1408', emissiveIntensity: 0.5 })); o.position.set(x, 0, z); o.receiveShadow = true; root.add(o); }
  // 一层一层码上去，越往上越少；尖朝上微微往外歪，里面塞一根芯子，缝里不透光
  const L = [], rnd = rng(8), s = 0.84, dy = 0.565, n = 7; for (let j = 0; j < n; j++) { const t = j / (n - 1), r = 1.1 * (1 - t) + 0.34 * t, k = Math.max(4, Math.round(2 * Math.PI * r / 0.68)); for (let i = 0; i < k; i++) { const a = (i + (j & 1) * 0.5) / k * 2 * Math.PI, q = s * (0.97 + rnd() * 0.06), y = h + 0.04 + j * dy; L.push(mat4(x + Math.sin(a) * r, y, z + Math.cos(a) * r, q, q, q, a, 0.16 + rnd() * 0.06, 0)); } }
  // 从塔下转身看猫时常常只剩底下一层入画。分层裁剪，别给镜头背后的六层也画近景。
  const o = new THREE.Group();
  for (let j = 0; j < n; j++) {
    const row = L.filter(m => Math.round((m.elements[13] - h - .04) / dy) === j);
    o.add(A.getInstanced('peachbun', row));
  }
  o.name = 'pile'; o.traverse(m => { if (m.isMesh) { m.material = solidMat(m.material); m.material.color.set('#ffb8a6'); m.material.emissive.set('#ff9c86'); m.material.emissiveMap = m.material.map; m.material.emissiveIntensity = 0.1; } }); root.add(o);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 1.0, pile, 24), new THREE.MeshStandardMaterial({ color: '#7d9a4a', roughness: 0.8, emissive: '#5a3a1a', emissiveIntensity: 0.4 })); core.position.set(x, h + pile / 2, z); root.add(core);
  const cap = new THREE.Mesh(lathe([[0, 0], [0.3, 0], [0.5, 0.05], [0.66, 0.16], [0.63, 0.17], [0.46, 0.08], [0, 0.05]], tier === 'low' ? 20 : 48, 20), gold); cap.position.set(x, h + pile - 0.1, z); cap.castShadow = cap.receiveShadow = true; root.add(cap);
}

// 米饭：底下一张米粒图，上面撒真的米粒。白里透一点暖，油亮
const RICE_MAT = { si: 1, cc: 1, ccr: 0.2, tint: [1.0, 1.01, 1.15], sss: [0.72, 0.7, 0.66, 0.95], amb: [2.2, 2.15, 2.1] };
// 撒米粒：at(随机数) → { p 位置, n 朝哪是外, lift 抬多高, stand 立起来多少 }；返回 (几粒, at, 种子) → 一批
function strew(g, m) { const M = new THREE.Matrix4(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), X = new THREE.Vector3(), P = new THREE.Vector3(), c = new THREE.Color(); return (n, at, seed = 1) => { const rnd = rng(Math.abs(Math.round(seed * 97)) + 5), o = new THREE.InstancedMesh(g, m, n); o.userData.few = 0.31; for (let i = 0; i < n; i++) { const q = at(rnd), s = 0.86 + rnd() * 0.3; Z.fromArray(q.n).normalize(); Y.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5); Y.addScaledVector(Z, -Y.dot(Z)).normalize().addScaledVector(Z, q.stand).normalize(); X.crossVectors(Y, Z).normalize(); const u = X.clone().cross(Y); P.fromArray(q.p).addScaledVector(Z, q.lift + GRAIN.L * 0.5 * Math.abs(Y.dot(Z)) * 0.6); M.makeBasis(X.multiplyScalar(s), Y.clone().multiplyScalar(s), u.multiplyScalar(s)).setPosition(P); o.setMatrixAt(i, M); const dp = Math.min(1, Math.max(0, (q.lift - 0.003) / 0.014)), k = (0.80 + 0.20 * dp) * (q.shade ?? 1), l = (1.0 + rnd() * 0.12) * k, w = (rnd() - 0.5) * 0.05 + (1 - k) * 0.22; o.setColorAt(i, c.setRGB(l * (1 + w * 0.25), l, l * (1 - w))); /* 压在底下的、团和团之间凹进去的，暗一点、暖一点 */ } o.receiveShadow = true; o.name = 'grain'; o.computeBoundingBox(); o.computeBoundingSphere(); return hookMesh(o); }; }
const stands = r => { const q = r(); return q < 0.07 ? 0.34 + r() * 0.36 : (r() - 0.5) * 0.34; };
function domeAt(x, y, z, r, yaw) { const C = Math.cos(yaw), S = Math.sin(yaw), A = r * 0.9, B = r * 0.62; return rnd => { const a = rnd() * 6.2832, t = Math.pow(rnd(), 0.55) * 1.36, X = Math.sin(t) * Math.cos(a), Z = Math.sin(t) * Math.sin(a), Y = Math.cos(t), k = 1 + 0.03 * Math.sin(X * 9) * Math.cos(Z * 8 + Y * 5), px = X * k * A, pz = Z * k * A, nx = X / A, nz = Z / A; return { p: [x + px * C + pz * S, y + Y * k * B, z - px * S + pz * C], n: [nx * C + nz * S, Y / B, -nx * S + nz * C], lift: 0.004, stand: stands(rnd) }; }; }
// 一团一团粘着的：低的地方少、鼓的地方多
const lump = (x, z) => { const s = Math.sin(x * 5.1 + 1.7 * Math.sin(z * 3.3)) * Math.sin(z * 5.7 + 1.9 * Math.sin(x * 2.9 + 2)) * 0.6 + 0.4 * Math.sin(x * 11.3 + z * 4.1 + 1) * Math.sin(z * 12.7 - x * 3.7); return 0.5 + 0.5 * s; };
const riceLook = (x, z) => riceY(x, z) - 0.034 + 0.03 * lump(x, z);
function moundGrains(pile, tier) {
  const G = new THREE.Group(), hi = tier !== 'low', R = RICE.mr * 0.99, e = 0.03; // 分成一圈一圈的扇形：看不见的不画，近的细、远的粗
  for (const [r0, r1, k] of [[0, 0.8, 2], [0.8, 1.5, 5], [1.5, 2.1, 8], [2.1, 2.7, 10], [2.7, R, 12]]) for (let i = 0; i < k; i++) { const n = Math.round((r1 * r1 - r0 * r0) * Math.PI / k * (hi ? 310 : 85)); G.add(pile(n, rnd => { for (let t = 0; ; t++) { const a = (i + rnd()) / k * 6.2832, r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * rnd()), x = Math.cos(a) * r, z = Math.sin(a) * r, l = lump(x, z); if (t < 6 && rnd() > 0.35 + 0.75 * l) continue; return { p: [RICE.x + x, RICE.base + riceLook(x, z), RICE.z + z], n: [riceLook(x - e, z) - riceLook(x + e, z), 2 * e, riceLook(x, z - e) - riceLook(x, z + e)], lift: 0.002 + 0.018 * rnd() * (0.35 + 0.65 * l), shade: 0.80 + 0.20 * Math.min(1, l * 1.5), stand: stands(rnd) }; } }, r0 * 10 + i)); } return G;
}
// 大饭碗看得见的碗沿内壁比踩得到的厚，站在那里脚会陷进去：把内壁收到和 feel 的内壁一样（只改画面）。碗沿那一圈往外收；它下面第一圈直接挪到饭边上，再往下都给米饭盖住了。ky：这只碗竖着放大多少
function thinRim(src, feel, ky) {
  const P = src.attributes.position, N = src.attributes.normal, g = src.clone(), p = new Float32Array(P.count * 3), n = new Float32Array(P.count * 3), F = feel.attributes.position, L = [], EDGE = 0.927;
  for (let i = 0; i < F.count && (!i || Math.abs(F.getX(i)) < 1e-6); i++) L.push([Math.hypot(F.getX(i), F.getZ(i)) / RICE.R, F.getY(i) / ky]); const top = L.reduce((a, q, i) => q[1] > L[a][1] ? i : a, 0); L.splice(0, top); // 从碗口最高处往里走的那一半
  const at = (v, j) => { for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1]; if (v > b[j]) { const k = Math.max(0, (a[j] - v) / (a[j] - b[j])), dr = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dr, dy); return [a[0] + dr * k, a[1] + dy * k, dy / d, -dr / d]; } } return null; }, e = at(EDGE, 0); e[0] += 0.009; // 两圈之间是直的，会鼓出来一点：多挪一点抵掉
  const inner = i => { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z); return r > 0.2 && (x * N.getX(i) + z * N.getZ(i)) / r < 0.35 && N.getY(i) > -0.2; }; let y2 = 0; for (let i = 0; i < P.count; i++) if (inner(i) && P.getY(i) < e[1]) y2 = Math.max(y2, P.getY(i));
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = [N.getX(i), N.getY(i), N.getZ(i)]; const r = Math.hypot(x, z), f = !inner(i) ? null : y >= e[1] ? at(y, 1) : y > y2 - 0.05 ? e : null;
    if (f) { const c = x / r, s = z / r; if (f === e) y = e[1]; x = c * f[0]; z = s * f[0]; if (y < L[0][1] - 0.02) q = [c * f[2], f[3], s * f[2]]; }
    p.set([x, y, z], i * 3); n.set(q, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.computeBoundingSphere(); return g;
}
// look：画出来的那张；不写是踩的那张（给 bake.mjs，形状不许变）。贴图从山顶量着坡长铺
function riceGeo(tier, look) { const R = RICE.mr, g = new THREE.RingGeometry(0.001, R, tier === 'low' ? (look ? 72 : 48) : 120, tier === 'low' ? (look ? 34 : 24) : 60).rotateX(-Math.PI / 2), p = g.attributes.position, u = g.attributes.uv, S = [0]; for (let i = 1; i <= 64; i++) { const a = R * (i - 1) / 64, b = R * i / 64; S.push(S[i - 1] + Math.hypot(b - a, riceY(b, 0) - riceY(a, 0))); } for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), t = Math.min(63.999, r / R * 64), s = (S[t | 0] + (S[(t | 0) + 1] - S[t | 0]) * (t % 1)) / GRAIN.T / (r || 1); p.setY(i, look ? riceLook(x, z) : riceY(x, z)); u.setXY(i, x * s, z * s); } g.computeVertexNormals(); return g; }

// 蒸笼街的零碎：垫纸、白菜叶、笼缝漏出来的光、红纸签、三个街口的路标。都只是看的，不进高度图和碰撞
function dressStreet(S, root, tier) {
  const low = tier === 'low', st = []; for (const v of LAYOUT.vessels) { if (v.t !== 'steamer' && v.t !== 'lid') continue; let s = st.find(a => Math.hypot(a.x - v.x, a.z - v.z) < 0.35); if (!s) st.push(s = { x: v.x, z: v.z, T: [], lid: null }); if (v.t === 'lid') s.lid = v; else s.T.push(v); }
  const M4 = (x, y, z, s, a) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(s, s, s)), B = { liner: [], paper: [[], []], seam: [[], []], leaf: [[], [], [], []], glow: [], tag: [] }, street = st.filter(s => s.z > 8), G = new THREE.Group(); G.name = 'street';
  street.forEach((s, k) => { const n = s.T.length, top = s.T[n - 1], h = q => rnd1(s.x * 3.1, s.z, q), face = Math.atan2((Math.abs(s.x) < 2.6 ? 0 : Math.sign(s.x) * 3.3) - s.x, 1.5); // face：朝着小路和老鼠来的那一边
    if (!s.lid) { const g = k => h(k + 7241) /* 换过种子：门口两笼一笼搭纸、一笼搭叶 */, y = top.y + top.h, q = Math.PI / 2, f0 = face + (g(14) - 0.5) * 1.1, one = g(12) < 0.55, leaf = (a, i, big = 1) => { const c = g(80 + i) * 4 | 0, m = M4(top.x, y, top.z, top.r, a); const t = 0.72 + 0.55 * g(90 + i); m.elements[5] *= t * big; B.leaf[c].push(m); }; // 纸的一角朝哪边，搭出来的就是那一角；一半的笼子没有搭出来的
      B.liner.push(M4(top.x, top.y + 0.378, top.z, top.r, f0)); if (one) { B.paper[g(13) < 0.5 ? 0 : 1].push(M4(top.x, y, top.z, top.r, f0)); if (g(15) < 0.12) B.paper[g(16) < 0.5 ? 0 : 1].push(M4(top.x, y, top.z, top.r, f0 + (g(18) < 0.5 ? 2 : 3) * q)); }
      if (g(17) < 0.72) { let a = one ? f0 + 0.80 + 0.25 * g(19) : face - 0.5 + (g(19) - 0.5) * 1.2; for (let i = 0, m = 1 + (g(21) * 2.7 | 0); i < m; i++) { leaf(a, i); a += 0.56 + 0.62 * g(100 + i); } } }
    for (let i = 1; i <= n; i++) { if (i === n && !s.lid) break; const a = s.T[i - 1], y = a.y + a.h, q = h(30 + i); if (i < n) B.glow.push([M4(a.x, y, a.z, a.r * 1.004, h(40 + i) * 6), .45 + .55 * h(50 + i)]); if (q < 0.34) B.seam[q < 0.17 ? 0 : 1].push(M4(a.x, y, a.z, a.r, face + (h(60 + i) - 0.5) * 1.4)); else if (q > 0.80) B.leaf[h(110 + i) * 4 | 0].push(M4(a.x, y - 0.030, a.z, a.r * 0.985, face + (h(60 + i) - 0.5) * 1.2)); }
    if (k % 2 === 0 && n > 1 || n > 2) { const i = Math.max(0, n - 2), a = s.T[i], f = face * 0.55 + (h(70) - 0.5) * 0.5; const m = new THREE.Matrix4().makeTranslation(a.x + Math.sin(f) * a.r, a.y + a.h * 0.52, a.z + Math.cos(f) * a.r).multiply(new THREE.Matrix4().makeRotationY(f)).multiply(new THREE.Matrix4().makeRotationZ((h(71) - 0.5) * 0.16)); B.tag.push(m); } });
  const put = (g, m, L, sh = true) => { if (!L.length) return; const o = new THREE.InstancedMesh(g, m, L.length); L.forEach((x, i) => o.setMatrixAt(i, x)); o.castShadow = o.receiveShadow = sh; o.computeBoundingSphere(); if (g.userData.lod) hookMesh(o); G.add(o); return o; };
  const pap = new THREE.MeshStandardMaterial({ ...paperTex(low), roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }); pap.normalScale.set(1, -1); thinSurface(pap, 'paper'); // 九成不透：压在下面的竹篾、笼壁隐约看得见。薄东西两面一样亮，翻过来的那面不发黑
  const lf = new THREE.MeshPhysicalMaterial({ ...leafTex(low), roughness: 1, side: THREE.DoubleSide }); lf.normalScale.set(1.2, -1.2); veg(lf, 2, 1.9, 1.4);
  put(near(linerGeo)(low), pap, B.liner); [0, 1].forEach(k => { put(near(paperFlap, k)(low), pap, B.paper[k]); put(near(seamFlap, k)(low), pap, B.seam[k]); }); [0, 1, 2, 3].forEach(k => { const o = put(near(leafFlap, k)(low), lf, B.leaf[k]), c = new THREE.Color(); if (o) B.leaf[k].forEach((m, i) => { const t = rnd1(m.elements[12], m.elements[14], 7 + i); o.setColorAt(i, c.setRGB(0.80 + 0.26 * t, 0.84 + 0.18 * rnd1(m.elements[14], m.elements[12], 3), 0.74 + 0.30 * t)); }); });
  { const tx = yuTex(128, 256), t = put(lite(tagGeo(low), () => tagGeo(true)), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tx, emissiveIntensity: 0.06 }), B.tag); void t; }
  // 盖沿不漏光。上下两屉间只在几段松口透出暖光，亮度随蒸汽慢慢起伏。
  { const mk = n => { const g = new THREE.CylinderGeometry(1, 1, 0.1, n, 1, true); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(B.glow.map(b => b[1])), 1)); return g; }, g = lite(mk(low ? 32 : 48), () => mk(28)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: S.steamT = { value: 0 } }, vertexShader: 'attribute float aK; varying float k; varying vec2 u; varying float s; void main(){ k=aK; u=uv; s=instanceMatrix[3].x*3.+instanceMatrix[3].z; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying float k; varying vec2 u; varying float s; uniform float t; void main(){ float a=u.x*6.2831853, n=.5+.28*sin(a*3.+s)+.22*sin(a*7.-s*2.), y=abs(u.y-.5)*2., f=exp(-y*y*46.)*1.25+exp(-y*y*6.)*.26*(1.-y); f*=1.05*k*smoothstep(.54,.92,n)*(.75+.25*sin(t*1.7+s+a)); gl_FragColor=vec4(vec3(1.,.47,.13)*f*.95,1.); }' }), o = put(g, m, B.glow.map(b => b[0]), false); o.renderOrder = 2; }
  // 御膳幡插在左巷外侧笼沿，避开从茶杯巷望向桃塔的视线。
  const at = (x, z) => street.reduce((a, s) => Math.hypot(s.x - x, s.z - z) < Math.hypot(a.x - x, a.z - z) ? s : a), signs = S.signs = []; for (const [mk, x, z, dx, y, dz, yaw, sc] of [[lanternSign, -1.8, 20.13, -0.86, 1.1, -0.45, 0.1, 0.86], [bannerSign, -4.68, 14.69, -0.47, 1.1, 0.65, 0.28, 1], [windmillSign, 1.82, 9.9, 0.61, 1.98, 0.83, -0.30, 1]]) { const s = at(x, z), o = mk(low); o.position.set(s.x + dx, y, s.z + dz); o.rotation.set(mk === windmillSign ? 0.24 : 0, yaw, 0, 'YXZ'); o.scale.setScalar(sc); o.traverse(m => { if (m.isMesh) { m.castShadow = mk !== windmillSign; m.receiveShadow = true; } }); G.add(o); signs.push(o); /* 降档只换形状，物件不换：影子那边记着它们 */ if (!low) S.slims.push(() => { const l = mk(true), all = g => { const L = []; g.traverse(m => m.isMesh && L.push(m)); return L; }, b = all(l); all(o).forEach((m, i) => { m.geometry.dispose(); m.geometry = b[i].geometry; }); if (l.userData.cloth) o.userData.move = l.userData.move; }); }
  S.sway = (t, cam) => {
    // 接近切换距离前，突出的米粒逐渐陷入同一层米纹。沿坡走近时再露出来。
    S.tray?.near(cam);
    if (S.grains && cam) S.grains.position.y = -.095 * THREE.MathUtils.smoothstep(Math.hypot(cam.position.x - RICE.x, cam.position.z - RICE.z), 7.2, 10.8);
    if (S.garlic) S.garlic.visible = !cam || Math.hypot(cam.position.x - FOREST.x, cam.position.z - FOREST.z) < 24; for (const o of root.userData.crumbs || []) o.visible = !cam || cam.position.z * o.userData.side > -30; /* 桌子那头看不见的蒜末、菜屑不画 */ S.steamT.value = t; for (const o of signs) o.userData.move(t); }; S.sway(0); root.add(G);
}

// 种西兰花的大白盘：干净的象牙白釉，盘沿一圈缠枝莲（和碗、茶杯是同一张青花），盘心一层薄薄的油光汤汁，几点蒜末
function forestPlate(tier) {
  const low = tier === 'low', { x, z, R } = FOREST, G = new THREE.Group(), N = low ? 128 : 256, d = new Uint8Array(N * N * 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N, v = j / N; d.set([255 * fbm(u, v, 5, 5, 4), 255 * fbm(u + 0.37, v + 0.11, 17, 17, 3), 0, 255], (j * N + i) * 4); }
  const T = dataTex(d, N, N), turned = n => lathe([[0.6, 0.004], [0.615, 0], [0.64, 0.004], [0.80, 0.030], [0.93, 0.082], [0.992, 0.116], [1.0, 0.124], [0.992, 0.129], [0.975, 0.1265], [0.93, 0.113], [0.85, 0.0905], [0.76, 0.047], [0.68, 0.0255], [0.6, 0.0205], [0.42, 0.0215], [0, 0.0215]].map(([a, b]) => [a * R, b]), n, 50), g = low ? turned(64) : lite(levels([turned(120), turned(56)], R * 2, [0.4]), () => turned(64)), m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.2, ...(low ? {} : { clearcoat: 1, clearcoatRoughness: 0.07 }) });
  patch(m, 'grove', [[VS, '#include <common>', 'varying vec2 vPl; varying float vPu;'], [VS, '#include <begin_vertex>', 'vPl = position.xz / ' + R.toFixed(3) + '; vPu = normal.y;'], [FS, '#include <common>', `varying vec2 vPl; varying float vPu; uniform sampler2D tBand, tSau; float sauK, sauE; vec2 sauG;
float sauH( vec2 p ) { vec4 a = texture2D( tSau, p * .5 ), b = texture2D( tSau, p * 1.7 + .3 ); return .50 - length( p ) + ( a.r - .5 ) * .85 + ( b.r - .5 ) * .07; }`],
    [FS, '#include <map_fragment>', `{ float r = length( vPl ), a = atan( vPl.y, vPl.x ) / 6.2831853, b = fract( a ), v = .325 + ( .968 - r ) * 1.385, on = step( 0., vPu ) * step( .7785, r ) * step( r, .9705 );
    vec2 dx = vec2( abs( dFdx( a ) ) < abs( dFdx( b ) ) ? dFdx( a ) : dFdx( b ), 0. ), dy = vec2( abs( dFdy( a ) ) < abs( dFdy( b ) ) ? dFdy( a ) : dFdy( b ), 0. ); dx = vec2( dx.x * 10., dFdx( v ) ); dy = vec2( dy.x * 10., dFdy( v ) );
    vec3 c = mix( vec3( .86, .87, .86 ), vec3( .80, .79, .745 ), smoothstep( .60, .85, r ) ), q = textureGrad( tBand, vec2( a * 10., v ), dx, dy ).rgb; q += vec3( .010, .03, .12 ) * smoothstep( .0, .25, q.b - q.r ); c = mix( c, q * vec3( 1.17, 1.15, 1.09 ), on ); float gd = step( 0., vPu ) * smoothstep( .9855, .989, r ); c = mix( c, vec3( .72, .45, .14 ), gd );
    // 汤汁：薄的地方只是有点黄，厚一点颜色深；边上收成一道细的弯液面
    float h = sauH( vPl ), w = fwidth( h ) + .004; sauK = smoothstep( -w, w, h ) * step( 0., vPu ); sauE = sauK * ( 1. - smoothstep( 0., .05, h ) ); vec4 n1 = texture2D( tSau, vPl * 3.1 ); float th = sauK * ( .06 + .22 * smoothstep( .05, .5, h ) + .22 * ( n1.r - .5 ) );
    c *= exp( - max( th, 0. ) * vec3( .10, .24, 1.05 ) ) * ( 1. - .10 * sauE ); sauG = vec2( sauH( vPl + vec2( .006, 0. ) ) - h, sauH( vPl + vec2( 0., .006 ) ) - h ) / .006 * sauE; diffuseColor.rgb = c; }`],
    [FS, '#include <roughnessmap_fragment>', 'roughnessFactor = mix( roughnessFactor, .10, sauK );'],
    [FS, '#include <normal_fragment_maps>', '{ vec3 gx = normalize( ( viewMatrix * vec4( 1., 0., 0., 0. ) ).xyz ), gz = normalize( ( viewMatrix * vec4( 0., 0., 1., 0. ) ).xyz ); vec2 rp = ( vec2( texture2D( tSau, vPl * .9 + .1, 2.5 ).r, texture2D( tSau, vPl * .9 + .6, 2.5 ).r ) - .5 ) * sauK * .12; /* 汤面只有缓缓的起伏，不碎 */ normal = normalize( normal - ( gx * ( sauG.x * .16 + rp.x ) + gz * ( sauG.y * .16 + rp.y ) ) ); }'],
    [FS, '#include <lights_physical_fragment>', '#ifdef USE_CLEARCOAT\nmaterial.clearcoatRoughness = max( material.clearcoatRoughness, mix( .30, .16, smoothstep( .70, .80, length( vPl ) ) ) * ( 1. - .6 * sauK ) );\n#endif'], // 盘心平，会把环境里那些方方的假烛火原样照出来，成了一块白方斑：糊开，再封顶
    [FS, '#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix( vec3( 5.1, 5.55, 6.2 ), vec3( 4.4, 4.5, 4.7 ), smoothstep( .60, .90, length( vPl ) ) );
    { vec3 s = reflectedLight.indirectSpecular; reflectedLight.indirectSpecular = s / ( 1. + max( s.r, max( s.g, s.b ) ) / mix( .10, .55, sauK ) ); }
    #ifdef USE_CLEARCOAT
    { vec3 s = clearcoatSpecularIndirect; clearcoatSpecularIndirect = s / ( 1. + max( s.r, max( s.g, s.b ) ) / mix( .30, 1.2, sauK ) ); }
    #endif`]], { tBand: bigU.tBand, tSau: { value: T } });
  if (!low) patch(m, 'grovecc', [[FS, '#include <clearcoat_normal_fragment_maps>', 'clearcoatNormal = normal;']]);
  const o = new THREE.Mesh(g, m); o.position.set(x, 0, z); o.castShadow = o.receiveShadow = true; o.name = 'grove'; hookMesh(o); G.add(o);
  // 蒜末：切碎的小块，汤汁里的多，盘边上零星几粒
  const rnd = rng(64), jit = (a, b, c) => { const s = Math.sin(a * 91.7 + b * 47.3 + c * 17.1) * 4375.5; return (s - Math.floor(s) - 0.5) * 0.5; }, bit = q => { const g0 = new THREE.IcosahedronGeometry(0.62, q), p = g0.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i); p.setXYZ(i, a + jit(a, b, c) * 0.9, (b + jit(b, c, a) * 0.6) * 0.75, (c + jit(c, a, b) * 0.9) * 1.25); } g0.computeVertexNormals(); return g0; }, g0 = low ? bit(0) : lite(bit(1), () => bit(0));
  const n = low ? 70 : 150, k = new THREE.InstancedMesh(g0, veg(new THREE.MeshPhysicalMaterial({ color: '#fffaea', roughness: 0.3 }), 5.6, 5.4, 4.8), n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), C = new THREE.Color(); for (let i = 0; i < n; i++) { const cl = Math.floor(rnd() * 15), ca = cl * 2.4, cr = 0.12 + 0.52 * Math.sqrt((cl + 0.5) / 15), sp = rnd() * rnd() * 0.24, sa = rnd() * 6.28, px = Math.cos(ca) * cr + Math.cos(sa) * sp, pz = Math.sin(ca) * cr + Math.sin(sa) * sp, r = Math.hypot(px, pz), s = 0.016 + rnd() * 0.022; Q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.5, rnd() * 6.28, (rnd() - 0.5) * 0.5)); M.compose(new THREE.Vector3(x + px * R, (r > 0.68 ? 0.0255 + (r - 0.68) * 0.27 : 0.0215) + s * 0.22, z + pz * R), Q, new THREE.Vector3(s, s, s)); k.setMatrixAt(i, M); const l = 0.8 + rnd() * 0.25; k.setColorAt(i, C.setRGB(l, l * (0.94 + rnd() * 0.05), l * (0.78 + rnd() * 0.16))); }
  k.receiveShadow = true; k.name = 'garlic'; k.userData.few = 0.47; G.userData.garlic = k; k.computeBoundingSphere(); G.add(k); return G;
}

// 留下浅横折和两处酱汁印。纵向的硬折痕改成盘底短褶。
const SPOTS = [[1.48, 7.38, 0.27], [-2.12, -29.93, 0.25]];
// 经面与纬面朝向相反。斜看时同色云纹才显，近处亮暗随褶转，low 只改底色。
const press = (m, uni, spots) => patch(m, 'press' + !!spots, [
  [VS, '#include <common>', 'varying vec2 vPr;'],
  [VS, '#include <begin_vertex>', 'vPr = ( modelMatrix * vec4( transformed, 1. ) ).xz;'],
  [FS, '#include <common>', `
varying vec2 vPr;
uniform sampler2D tRoll;
uniform vec4 uWave, uWave2;
uniform float uSatin;
vec4 prTouch = vec4( 1., 128. / 255., 128. / 255., 0. );
vec2 prG;
float prCloud;
// 猫爪落点发出一圈，和碗一样每秒传 16 单位。两猫同时落座时 high 保留两圈。
vec2 rippleG( vec2 p, vec4 wave ) {
  if ( wave.w <= 0. ) return vec2( 0. );
  vec2 delta = p - wave.xy;
  float dist = length( delta ), t = wave.z - dist / 16.;
  if ( dist >= 2.8 || t <= 0. || t > .13 ) return vec2( 0. );
  float phase = ( t - .038 ) / .026;
  float ripple = phase * exp( -phase * phase ) * smoothstep( 0., .018, t );
  return delta / max( dist, .01 ) * ( ripple * wave.w * .94 * ( 1. - smoothstep( .65, 2.8, dist ) ) );
}
vec2 pressG( vec2 p, vec4 r, vec4 q ) {
  vec2 g = ( r.rg - .5 ) * .41 + ( q.rg - .5 ) * .21 + ( prTouch.gb - 128. / 255. ) * .91;
  float d = mod( p.y + ( r.b - .5 ) * .24 + 1.9, 6.4 ) - 3.2;
  float f = d / .115;
  g.y += -.24 * f * exp( -f * f ) * smoothstep( .27, .69, r.b );
  g += rippleG( p, uWave );
  #ifdef USE_SHEEN
    if ( uSatin > 0. ) g += rippleG( p, uWave2 );
  #endif
  return g;
}`],
  [FS, '#include <map_fragment>', `{
  vec4 r = texture2D( tRoll, vPr * .085 );
  vec4 q = texture2D( tRoll, vPr * .287 + .4 + ( r.rg - .5 ) * .028 );
  prG = pressG( vPr, r, q );
  prCloud = 0.;
` + (spots ? `
  vec3 eye = normalize( vViewPosition ) * mat3( viewMatrix );
  float oblique = 1. - saturate( eye.y - dot( eye.xz, prG ) );
  vec2 inset = prTouch.gb - 128. / 255.;
  float facing = smoothstep( .32, .72, oblique + eye.x * .4 + .36 * ( q.b - .5 ) );
  prCloud = smoothstep( .04, .76, q.a ) * smoothstep( .05, .5, oblique ) * ( .33 + .59 * smoothstep( .19, .71, r.b ) );
  float worn = smoothstep( .3, .58, q.b * .76 + r.b * .24 );
  float gold = prTouch.a * smoothstep( .64, .94, q.a ) * worn;
  // 金线顺着卷云盘绕，断处露出底经。褶背和褶脊一明一暗，近盘时也看得清。
  diffuseColor.rgb *= 1. + .24 * ( r.b - .5 ) + .23 * ( q.b - .5 );
  diffuseColor.rgb *= 1. + prCloud * mix( -.5, .54, facing );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .48, .32, .11 ), gold * .63 );
  diffuseColor.rgb *= 1. + clamp( dot( inset, vec2( -.54, 1.46 ) ), -.58, .7 );
` : '') + (spots ? SPOTS.map(([x, z, r]) => ` { vec2 p = vPr - vec2( ${x.toFixed(3)}, ${z.toFixed(3)} ); if ( dot( p, p ) < .6 ) { vec4 n = texture2D( tRoll, p * .9 + .2 ), n2 = texture2D( tRoll, p * 2.7 ); float d = length( p * vec2( 1., 1.18 ) ) / ${r.toFixed(3)} + ( n.b - .5 ) * .9 + ( n2.b - .5 ) * .25, a = ( 1. - smoothstep( .86, 1., d ) ) * ( .50 + .42 * smoothstep( .55, .93, d ) ); for ( int i = 0; i < 4; i ++ ) { float k = float( i ), t = k * 1.9 + .7; vec2 c = vec2( cos( t ), sin( t ) ) * ${r.toFixed(3)} * ( 1.45 + .28 * k ); float e = length( p - c ) / ( .030 - .005 * k ); a = max( a, ( 1. - smoothstep( .8, 1., e ) ) * .55 ); } diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( .62, .30, .16 ) + vec3( .030, .010, .002 ), a ); } }`).join('') : '') + ' }'],
  [FS, '#include <normal_fragment_maps>', `
  normal = normalize( normal - mat3( viewMatrix ) * vec3( prG.x, 0., prG.y ) );`],
  [FS, '#include <lights_physical_fragment>', `
  #ifdef USE_SHEEN
    material.sheenColor *= uSatin * ( .38 + 1.28 * prCloud );
    material.roughness = mix( material.roughness, .52, prCloud * uSatin );
    material.sheenRoughness = mix( .69, .45, prCloud );
  #endif`]
], uni);
// 掉在布上的菜屑：葱花、芝麻、酥皮渣。只在碗碟旁边，一小撮一小撮的，主路上没有
function crumbs(root, tier) {
  const low = tier === 'low', rnd = rng(88), seg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }, road = (x, z) => { let m = 9; for (const p of PATHS) { const L = p.p || p.pts || p; for (let i = 1; i < L.length; i++) m = Math.min(m, seg(x, z, L[i - 1], L[i])); } return m; }, free = (x, z) => { let m = 9; for (const v of LAYOUT.vessels) m = Math.min(m, Math.hypot(v.x - x, v.z - z) - v.r); for (const [x0, z0, r] of [[POT.x, POT.z, POT.R + POT.lip], [RICE.x, RICE.z, RICE.R], [FOREST.x, FOREST.z, FOREST.R], [GOAL.x, GOAL.z, 0.9]]) m = Math.min(m, Math.hypot(x0 - x, z0 - z) - r); return m; };
  const src = LAYOUT.vessels.filter(v => ['dip', 'plate', 'bowl', 'oval'].includes(v.t) && v.y < 0.1 && Math.abs(v.x) < 5.2), K = [[], [], []], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = new THREE.Color(); for (const v of src) { if (rnd() < 0.08) continue; const a = rnd() * 6.28, d = v.r + 0.12 + rnd() * 0.3, cx = v.x + Math.cos(a) * d, cz = v.z + Math.sin(a) * d; if (free(cx, cz) < 0.05 || road(cx, cz) < 0.42) continue; const kind = rnd() * 3 | 0, n = (kind === 0 ? 4 : kind === 1 ? 9 : 7) * (low ? 0.6 : 1); for (let i = 0; i < n; i++) { const b = rnd() * 6.28, e = rnd() * rnd() * 0.42, x = cx + Math.cos(b) * e, z = cz + Math.sin(b) * e; if (free(x, z) < 0.03 || Math.abs(x) > 6) continue; K[kind].push([x, z, rnd(), rnd(), rnd(), i / n]); } } for (const L of K) L.sort((a, b) => a[5] - b[5]); /* 每一撮里靠前的排前面：降档只画前六成，每一撮都还在 */
  const bits = [low => new THREE.TorusGeometry(0.030, 0.0095, low ? 3 : 5, low ? 6 : 10).rotateX(Math.PI / 2), low => new THREE.SphereGeometry(0.0135, low ? 4 : 6, low ? 3 : 4).scale(1, 0.55, 1.6)], G = [...bits.map(f => low ? f(true) : lite(f(false), () => f(true))), new THREE.IcosahedronGeometry(0.022, 0)]; { const p = G[2].attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.35 * Math.sin(x * 190 + y * 130) * Math.cos(z * 170 - y * 90); p.setXYZ(i, x * k * 1.2, y * k * 0.55, z * k); } G[2].computeVertexNormals(); }
  const mats = [new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.35 }), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 })], col = [(a, b) => C.setRGB(0.20 + 0.25 * a, 0.42 + 0.22 * a, 0.10 + 0.12 * b), a => C.setRGB(0.80 + 0.1 * a, 0.62 + 0.1 * a, 0.36), a => C.setRGB(0.78 + 0.12 * a, 0.48 + 0.14 * a, 0.18)];
  const out = []; [1, -1].forEach(side => K.forEach((all, k) => { const L = all.filter(p => (p[1] >= 0) === (side > 0)); if (!L.length) return; const o = new THREE.InstancedMesh(G[k], mats[k], L.length); o.userData.side = side; o.userData.few = 0.6; out.push(o); L.forEach(([x, z, a, b, c], i) => { const s = 0.75 + 0.6 * c; E.set((a - 0.5) * 0.35, b * 6.28, (c - 0.5) * 0.35); Q.setFromEuler(E); o.setMatrixAt(i, M.compose(new THREE.Vector3(x, 0.009 * s, z), Q, new THREE.Vector3(s, s, s))); o.setColorAt(i, col[k](a, b)); }); o.receiveShadow = true; o.name = 'crumbs'; o.computeBoundingSphere(); root.add(o); })); return out;
}

// 桌布：桌面这一块归这里，两边垂下去的归 hall.js
function cloth(root, tier, tc, wave, wave2, satin) {
  const { x: X, z: Z } = TABLE, prof = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; prof.push([X - 0.14 + Math.sin(a) * 0.2, -0.2 + Math.cos(a) * 0.2 - 0.001]); } const xs = [...prof.slice().reverse().map(([x, y]) => [-x, y]), [-5, 0], [-2.5, 0], [0, 0], [2.5, 0], [5, 0], ...prof], ns = xs.length, nz = tc ? 2 : 160 /* 顺着桌子是直的，不用切那么碎 */, P = [], U = [], I = [];
  for (let j = 0; j <= nz; j++) { const z = -Z - 0.05 + (2 * Z + 0.1) * j / nz; xs.forEach(([x, y]) => { P.push(x, y + (Math.abs(x) < 6.7 ? -0.003 : 0), z); U.push(x, z); }); } for (let j = 0; j < nz; j++) for (let i = 0; i < ns - 1; i++) { const a = j * ns + i; I.push(a, a + ns, a + 1, a + 1, a + ns, a + ns + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const [map, nor] = weaveTex(tier === 'low'), roll = { tRoll: { value: rollTex(tier === 'low') }, uWave: { value: wave }, uWave2: { value: wave2 }, uSatin: satin }, opt = { color: '#187e99', map, normalMap: nor, roughness: .83 }; map.repeat.setScalar(tier === 'low' ? 2.45 : 1.96); nor.repeat.copy(map.repeat); if (tc) root.userData.crumbs = crumbs(root, tier);
  const m = tier === 'low' ? new THREE.MeshStandardMaterial(opt) : new THREE.MeshPhysicalMaterial({ ...opt, sheen: .61, sheenColor: new THREE.Color('#89cce1'), sheenRoughness: .69 }), o = new THREE.Mesh(g, onCloth(press(m, roll, true), tc)); m.normalScale.set(.58, -.58); o.receiveShadow = true; root.add(o);
  const bt = borderTex(), bm = new THREE.MeshStandardMaterial({ map: bt, transparent: true, roughness: 0.55, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); onCloth(press(bm, roll), tc); const strip = (len, x, z, ry) => { const g = new THREE.PlaneGeometry(len, 0.62).rotateX(-Math.PI / 2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * Math.round(len / 1.24)); const s = new THREE.Mesh(g, bm); s.position.set(x, 0.002, z); s.rotation.y = ry; s.receiveShadow = true; s.renderOrder = 1; root.add(s); };
  strip(2 * Z - 0.9, -6.42, 0, Math.PI / 2); strip(2 * Z - 0.9, 6.42, 0, -Math.PI / 2); strip(2 * 6.1, 0, Z - 0.42, 0); strip(2 * 6.1, 0, -Z + 0.42, 0); return o;
}

// 返程才登记这批实例。复用原有菜、笼、盖和装饰，落定后刷新一次桌面阴影。
export function fallingStage(S, A, lights) {
  const { pivot, base } = TOWER, turn = new THREE.Matrix4(), out = new THREE.Matrix4();
  const trees = [], tower = [], foot = new THREE.Group();
  for (const part of S.parts) {
    const { name, mesh, base: mat } = part, [x, y, z] = mat.elements.slice(12);
    if (mesh.parent === S.trees) {
      const index = SWEEP.findIndex(f => Math.abs(f.x - x) < .01 && Math.abs(f.z - z) < .01);
      if (index !== -1) trees.push({ ...part, index });
    } else if (BAMBOO.includes(name) && y > .6 && Math.hypot(x - TOWER.x, z - TOWER.z) < .2) tower.push(part);
  }
  const street = S.root.getObjectByName('street');
  for (const mesh of street.children) if (mesh.isInstancedMesh) {
    for (let i = 0; i < mesh.count; i++) {
      const mat = new THREE.Matrix4(); mesh.getMatrixAt(i, mat);
      const [x, y, z] = mat.elements.slice(12);
      if (y > .7 && Math.hypot(x - TOWER.x, z - TOWER.z) < 1.05) tower.push({ mesh, i, base: mat });
    }
  }
  const sign = S.signs[2];
  sign.updateMatrix();
  const signAt = sign.matrix.clone();
  // 两跳上山。与去程的垫脚笼一样把盖子压平，顶部与规则相差不到半只脚。
  const { x, z, r, y1 } = FOOT, h = y1 - .083;
  for (const [name, y, sy] of [['steamerbase', 0, h / A.infoOf('steamerbase').hr], ['steamertop', h, .23]]) {
    const o = A.getInstanced(name, [mat4(x, y, z, r, sy, r, .54)]);
    tintEach(o, TINT[name], true);
    for (const mesh of o.children) lights.stat.push(mesh);
    foot.add(o);
  }
  // 笼盖棚：一只笼盖架在两摞倒扣的茶杯上，底下能躲。拍中了，盖子连杯子一起飞出桌沿
  const tent = [], put = (name, list, col) => {
    const o = A.getInstanced(name, list); tintEach(o, col, true); foot.add(o);
    for (const mesh of o.children) {
      lights.stat.push(mesh); mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i++) {
        const base = new THREE.Matrix4(); mesh.getMatrixAt(i, base);
        const [x, y, z] = base.elements.slice(12), k = SHEDS.reduce((a, s, j) => Math.hypot(s.x - x, s.z - z) < Math.hypot(SHEDS[a].x - x, SHEDS[a].z - z) ? j : a, 0);
        tent.push({ mesh, i, base, k, x, y, z, cup: name === 'teacup' ? y < SHED.y0 * .6 ? 1 : 2 : 0, side: Math.sign(SHEDS[k].x), a: x + z });
      }
    }
  }, half = SHED.y0 / 2;
  put('steamertop', SHEDS.map((s, i) => mat4(s.x, SHED.y0 - .03, s.z, SHED.r, (SHED.y1 - SHED.y0 + .16) / A.infoOf('steamertop').hr, SHED.r, i * 1.3)), TINT.steamertop);
  // 茶杯倒扣着摞：转半圈，口朝下
  const cup = (x, y, z, r, yaw) => mat4(x, y + half, z, r, half / A.infoOf('teacup').hr, r, yaw).multiply(new THREE.Matrix4().makeRotationX(Math.PI));
  put('teacup', SHEDS.flatMap((s, i) => [-1, 1].flatMap(k => [0, 1].map(j => cup(s.x + k * SHED.leg, j * half, s.z, SHED.cup * (j ? 1 : 1.12), i + k + j * 2)))), TINT.teacup);
  const fly = new THREE.Matrix4(), gone = new THREE.Matrix4().makeScale(0, 0, 0), eul = new THREE.Euler(), quat = new THREE.Quaternion(), off = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = [];
  const lift = sheds => SHEDS.forEach((_, k) => {
    const t = sheds?.[k].t ?? -1; if (t === up[k]) return;
    if ((up[k] ?? -1) < 0 !== t < 0) lights.dirty = true;
    up[k] = t;
    for (const p of tent) {
      if (p.k !== k) continue;
      if (t < 0) p.mesh.setMatrixAt(p.i, p.base);
      else if (t > 1.5) p.mesh.setMatrixAt(p.i, gone);
      else {
        // 先被拍得一沉，再弹起来往桌沿外翻出去。杯子晚一点，一只滚一只翻
        const u = Math.max(0, t - (p.cup ? .05 * p.cup : .03)), v = p.cup ? 3 + p.cup : 5.6, vy = p.cup ? 2.2 + .9 * p.cup : 4.6;
        off.set(p.x + p.side * v * u, p.y + vy * u - 8 * u * u, p.z + Math.sin(p.a * 7) * (p.cup ? 1.6 : .7) * u);
        eul.set(Math.sin(p.a * 5) * 6 * u, 2.4 * u, -p.side * (p.cup ? 11 : 6.5) * u);
        fly.compose(off, quat.setFromEuler(eul), one);
        out.copy(p.base).setPosition(0, 0, 0); p.mesh.setMatrixAt(p.i, fly.multiply(out));
      }
      p.mesh.instanceMatrix.needsUpdate = true;
    }
  });
  foot.visible = false; S.root.add(foot);
  const pose = ({ mesh, i, base }) => {
    mesh.setMatrixAt(i, out.multiplyMatrices(turn, base)); mesh.instanceMatrix.needsUpdate = true;
  };
  let moving = false, settled = false, angle = 0;
  return state => {
    if (foot.visible !== !!state) { foot.visible = !!state; lights.dirty = true; }
    lift(state?.sheds);
    if (state?.forest || moving) {
      moving = !!state?.forest;
      for (const p of trees) {
        const f = state?.forest?.[p.index];
        if (f && f.t < 0) continue;
        if (f) {
          const c = Math.cos(f.a), s = Math.sin(f.a);
          turn.makeRotationZ(-f.a).setPosition(f.x * (1 - c) + f.dx * f.slide, f.x * s + .16 * f.slide, 0);
        } else turn.identity();
        pose(p);
      }
      if (settled !== !!state?.rest) { settled = !!state?.rest; lights.dirty = true; }
    }
    const a = state?.tower?.a || 0;
    if (a === angle) return;
    const c = Math.cos(a), s = Math.sin(a);
    turn.makeRotationZ(a).setPosition(pivot * (1 - c) + base * s, base * (1 - c) - pivot * s, 0);
    tower.forEach(pose);
    out.multiplyMatrices(turn, signAt).decompose(sign.position, sign.quaternion, sign.scale);
    if (!a || angle < 1.5 && a >= 1.5) lights.dirty = true;
    angle = a;
  };
}
