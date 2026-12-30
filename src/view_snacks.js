// 规则管归属、落点、弹跳和吃完的时刻。这里的惯性、热气和躲脚只影响外观。
import * as T from 'three';
import { SPOTS, MENU } from './snacks.js';
import { REST, trays, wisps, sling } from './snack_detail.js';

const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp, smooth = T.MathUtils.smoothstep;
const TAU = Math.PI * 2, V = T.Vector3;
const SIZE = {
  hargow:.57, eggtart:.51, shumai:.47, zongzi:.45, xiaolongbao:.55, dumpling:.60,
  charsiubao:.55, hawthorn:.68, springroll:.63, sesameball:.46, tofu:.46, lotus:.53
};

// 三档用的都是桌上的 Tripo 菜，共用顶点、纹理和材质。切画质会原地换整套几何。
function dish(assets,root,p) {
  const key=MENU[p.kind].key, a=assets.get(key).children[0], size=assets.sizeOf(key);
  a.castShadow=false;
  a.visible=false;
  root.add(a);
  const d={
    narrowTop:key==='shumai', mesh:a, width:SIZE[key], height:size.y*SIZE[key],
    yaw:key==='hawthorn'?1.33:key==='springroll'?-.22:.23*Math.cos(p.id*5.65),
    lod:2, pos:new V(), take:new V(), q:new T.Quaternion()
  };
  a.onBeforeRender=(r,s,c,geo)=>geo.setDrawRange(...geo.userData.lod.r[d.lod]);
  a.onAfterRender=(r,s,c,geo)=>geo.setDrawRange(...geo.userData.lod.r[0]);
  return d;
}

// 以点心中心为轴翻跟头，不让扁的饺子绕着盘底转。
const delta=new V(), biteFrame=new T.Matrix4(), lean=new T.Quaternion(), tilt=new T.Euler();
function place(d,width,height,rx,ry,rz) {
  const a=d.mesh;
  a.rotation.set(rx,ry,rz,'ZXY');
  a.scale.set(width*d.width,height*d.width,width*d.width);
  a.position.copy(d.pos).sub(delta.set(0,.5*d.height*height,0).applyQuaternion(a.quaternion));
}

// 速度一变，最上面一层最后才站稳。惯性在世界坐标里算，急转时不会跟着鼠身一起掉头。
function spring() { return {x:0,z:0,vx:0,vz:0}; }
function balance(b,m,i,dt,ax,az) {
  const k=196-i*42, damp=15-i*3;
  const j=(m.air?0:Math.min(1,m.speed/2.6))*Math.sin(TAU*m.phase-i*.65)*.14;
  b.vx+=(-k*(b.x-j*Math.cos(m.yaw))-b.vx*damp)*dt-ax*1.98;
  b.vz+=(-k*(b.z+j*Math.sin(m.yaw))-b.vz*damp)*dt-az*1.98;
  b.x=clamp(b.x+b.vx*dt,-.48,.48);
  b.z=clamp(b.z+b.vz*dt,-.48,.48);
}

// 锅沿有一段探到蒸笼上方。只读高度图，托盘伸到下边时压低最高一层。
function roomAbove(w,foot){
  let room=2;
  for(let i=0;i<=8;i++){
    const x=foot.x+(i ? .21*Math.sin(i*Math.PI/4):0);
    const z=foot.z+(i ? .21*Math.cos(i*Math.PI/4):0);
    const k=w.cell(x,z);
    if(k>=0&&w.bot[k]>foot.y+.04)room=Math.min(room,w.bot[k]-foot.y);
    const bottom=w.over(x,z);
    if(bottom>foot.y+.04)room=Math.min(room,bottom-foot.y);
  }
  return room;
}

// 一件点心一缕；每缕是两边渐隐的窄条，普通透明混合，不会像亮粒子那样叠成光团。
function aroma(root,cam){
  const steps=22, n=3*(steps+1)*2, geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage);
  const col=new T.BufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage);
  const uv=[], index=[], edge=new Uint8Array(32*4).fill(255);
  for(let i=0;i<32;i++)edge[4*i+3]=255*Math.sin(Math.PI*i/31)**2;
  const map=new T.DataTexture(edge,32,1);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  for(let k=0;k<n;k+=2){
    uv.push(0,.5,1,.5);
    if(k%(2*steps+2))index.push(k-2,k-1,k,k-1,k+1,k);
  }
  geo.setAttribute('position',pos);
  geo.setAttribute('color',col);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(index);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({
    map,vertexColors:true,transparent:true,depthWrite:false,blending:T.NormalBlending
  }));
  mesh.frustumCulled=false;
  mesh.name='背上热气';
  root.add(mesh);
  const right=new V(), up=new V(), tangent=new V(), side=new V(), point=new V(), scent=new V();
  return (count,tip,wind,t,alpha,whiff)=>{
    mesh.visible=count>0;
    if(!count)return;
    right.setFromMatrixColumn(cam.matrixWorld,0);
    up.setFromMatrixColumn(cam.matrixWorld,1);
    // 猫在镜头这边时也要留一点上升量，避免热气在画面上折回。
    scent.copy(wind).addScaledVector(up,Math.max(0,-.085*up.y-wind.dot(up)));
    let k=0;
    for(let i=0;i<count;i++){
      const offset=(i-(count-1)*.5)*.064, phase=t*3.5+i*2.2;
      const rise=.33+.033*Math.sin(phase*.52)+.1*whiff;
      for(let j=0;j<=steps;j++){
        const u=j/steps, wave=Math.sin(phase-u*8), w=.017+.014*u;
        // 弯向猫时，宽度仍垂直于飘动方向。三缕之间留出透景的缝。
        tangent.copy(scent).multiplyScalar(2*u);
        tangent.y+=rise;
        side.copy(right).multiplyScalar(tangent.dot(up)).addScaledVector(up,-tangent.dot(right)).normalize();
        point.copy(tip).addScaledVector(scent,u*u).addScaledVector(right,offset).addScaledVector(side,wave*(.007+.021*u));
        point.y+=rise*u-.012;
        const a=alpha*(.25+.035*whiff)*Math.sin(Math.PI*u)*(1-.25*u)*(.91+.09*wave);
        for(let sign=-1;sign<=1;sign+=2){
          const r=w*sign;
          pos.setXYZ(k,point.x+side.x*r,point.y+side.y*r,point.z+side.z*r);
          col.setXYZW(k++,.75,.68,.57,a);
        }
      }
    }
    geo.setDrawRange(0,count*steps*6);
    pos.needsUpdate=col.needsUpdate=true;
  };
}

function pack(mv,root,cam) {
  const straps=sling(root), steam=aroma(root,cam);
  const spine=new V(),ear=new V(),rear=new V(),foot=new V(),tip=new V();
  const springs=[spring(),spring(),spring()], scent=new V();
  let vx=0,vz=0,tiltX=0,tiltZ=0,last,whiff=0,headroom=1;
  return (g,dt,food,tray)=>{
    const m=g.m, s=g.snacks, count=s.bag.length, t=g.t;
    if(last!==g||!count){
      last=g;
      for(const b of springs)b.x=b.z=b.vx=b.vz=0;
      vx=m.vx; vz=m.vz; whiff=0; headroom=1; scent.set(0,0,0);
    }
    if(!count||m.cup){straps(null);steam(0);return;}
    const bones=mv.b, yaw=mv.o.rotation.y-Math.PI, crouch=m.duck;
    rear.set(Math.sin(yaw),0,Math.cos(yaw));
    spine.setFromMatrixPosition(bones.Spine02.matrixWorld);
    // 矮身爬行时托盘往前收。后仰或耳朵向后折时，给脑袋腾位置。
    let clearance=.239-.079*crouch;
    for(const bone of [bones.Head,bones.L_Ear0,bones.R_Ear0]){
      ear.setFromMatrixPosition(bone.matrixWorld).sub(spine);
      clearance=Math.max(clearance,ear.dot(rear)+(bone===bones.Head ? .26:.232)-.115*crouch);
    }
    foot.copy(spine).addScaledVector(rear,clearance);
    // 偏在右侧，跟随镜头里能看到鼠的左耳、红围巾和两只小脚。
    foot.x+=rear.z*.152; foot.z-=rear.x*.152;
    foot.y=Math.max(m.y+.19,spine.y-.042+.042*crouch);
    straps(spine,foot,rear);
    const jump=m.air?Math.sin(Math.PI*clamp(m.airT/.80,0,1)):0;
    const breath=Math.sin(3.1*t), squash=1-.24*crouch+.39*m.sq;
    let total=0;
    for(const id of s.bag)total+=food[id].height*.60;
    const room=clamp((roomAbove(g.world,foot)-.066)/(total*squash+jump*.24),.44,1);
    headroom=Math.min(room,headroom+dt*4);
    const compress=Math.min(headroom,.554/total);
    tip.copy(foot);
    for(let i=0;i<count;i++){
      const p=s.items[s.bag[i]], d=food[p.id], b=springs[i];
      balance(b,m,i,dt,m.vx-vx,m.vz-vz);
      const sway=-.128+.041*breath+.065*Math.sin(4.4*t+1.8*i);
      tiltX=b.z+sway*rear.x;
      tiltZ=-b.x+sway*rear.z;
      if(i===0){
        tiltX*=.47; tiltZ*=.47;
        tray.put(foot.x,foot.y,foot.z,tiltX,yaw,tiltZ,.443,.86);
        tip.y+=REST*.443;
      }
      const steal=smooth(p.t,0,.225), landing=Math.max(0,p.t-.225);
      const jolt=Math.sin(landing*31)*Math.exp(-landing*12);
      const scale=.585-.028*i, h=scale*compress*squash*(1-.18*jolt), w=scale*(1+.07*crouch+.08*jolt);
      const height=h*d.height, rise=jump*headroom*(.045+.035*i);
      const ax=-Math.sin(tiltZ),az=Math.sin(tiltX);
      tip.y+=rise;
      d.pos.copy(tip);
      d.pos.x+=ax*.5*height;
      d.pos.y+=.5*height;
      d.pos.z+=az*.5*height;
      tip.x+=ax*height; tip.z+=az*height;
      tip.y+=height*(d.narrowTop ? .85:.949);
      if(steal<1){
        // 从碟边抄起来，绕过鼠耳，再坐到最上一层。
        const arc=Math.sin(Math.PI*p.t/.225);
        d.pos.lerp(d.take,1-steal);
        d.pos.y+=arc*(.49+.06*i);
        d.pos.x+=rear.z*.31*arc;
        d.pos.z-=rear.x*.31*arc;
        tiltZ-=arc*.39;
      }
      place(d,mix(1,w,steal),mix(1,h,steal),tiltX,d.yaw+yaw*steal+.13*i,tiltZ);
    }
    vx=m.vx; vz=m.vz;
    const strength=smooth(s.items[s.bag[count-1]].t,0,.18);
    let cat;
    for(const c of g.cats)if(c.sniffing||c.st==='stop'&&c.cause==='nose'){ cat=c;break; }
    whiff+=((cat?1:0)-whiff)*(1-Math.exp(-dt*7));
    const drift=1-Math.exp(-dt*9);
    if(cat){
      scent.lerp(delta.set(cat.side*6.75-tip.x,1.35-tip.y,cat.z+cat.dir*1.2-tip.z).multiplyScalar(.72),drift);
    }else scent.lerp(delta.set(-m.vx*.1,0,-m.vz*.1),drift);
    steam(count,tip,scent,t,strength,whiff);
  };
}

// 高度图每局只采样一次。米山和浮块随坡摆平；平地贴着大碗时让出一点碟沿。
function fitFloor(d,p,world){
  d.rx=d.rz=d.offsetX=d.offsetZ=0;
  if(p.st!=='table')return;
  const {x,z,y}=p, radius=p.special ? .445:.343;
  let sx=0,sz=0,n=0;
  for(let i=0;i<24;i++){
    const a=i*TAU/24,u=Math.sin(a),v=Math.cos(a),X=x+u*radius,Z=z+v*radius;
    const h=p.plat<0?world.topAt(X,Z):world.platTop(world.plats[p.plat],X,Z);
    if(y>.55){
      if(Math.abs(h-y)<.24){sx+=u*(h-y);sz+=v*(h-y);n++;}
    }else if(h>y+.05){sx-=u;sz-=v;n++;}
  }
  if(!n)return;
  if(y>.55){
    d.rx=Math.atan(-sz*2/(radius*n));
    d.rz=Math.atan(sx*2/(radius*n));
  }else{
    d.offsetX=sx/n*.094;
    d.offsetZ=sz/n*.094;
  }
}

function floorDish(d,p,g,dt,tray,fx,size){
  const {x,y,z,t}=p, m=g.m;
  const selected=g.action==='steal'&&g.snacks.target===p.id;
  const dx=x-m.x,dz=z-m.z,run=m.speed,dist=Math.hypot(dx,dz);
  // 平贴着的碟子可以踩过。鼠要撞上菜时，碟子沿它脚边滑过去，过后归位。
  const base=p.st==='loose'?p.aimY:y;
  if(dist>.8||Math.abs(m.y-base)>.49)d.step=0;
  if(!d.step&&dist<.72&&Math.abs(m.y-base)<.43){
    let ux=dx,uz=dz;
    if(run>.4){
      const side=Math.sign(m.vz*dx-m.vx*dz)||1;
      ux=m.vz*side;uz=-m.vx*side;
    }
    const n=Math.hypot(ux,uz)||1;
    // 选离障碍远的一边，避免碟子滑进碗里。
    d.step=1;
    d.ux=ux/n; d.uz=uz/n;
    if(!ux&&!uz)d.ux=1;
    const angle=Math.atan2(d.uz,d.ux), w=g.world;
    for(const offset of [0,.65,-.65,1.26,-1.26,Math.PI]){
      const a=angle+offset,u=Math.cos(a),v=Math.sin(a),X=x+u*.49,Z=z+v*.49;
      if((p.plat>=0||Math.abs(w.topAt(X,Z)-base)<.135)&&!w.solid(X,base+.14,Z)&&!w.solid(X+u*.19,base+.14,Z+v*.19)){
        d.ux=u;d.uz=v;break;
      }
    }
  }
  const dodge=d.step ? .51*(1-smooth(dist,.13,.72)):0;
  const px=x+d.offsetX+(d.ux||0)*dodge,pz=z+d.offsetZ+(d.uz||0)*dodge;
  const rx=d.rx,rz=d.rz;
  const pulse=.5+.5*Math.sin(g.t*4.6+p.id*2.1);
  d.hot+=((selected?1:0)-d.hot)*(1-Math.exp(-dt*16));
  const amt=d.hot, bonus=p.special?1.26:1, k=(1+amt*.11)*bonus;
  const height=base+.004+(px-x)*Math.tan(rz)-(pz-z)*Math.tan(rx);
  const grow=p.st==='loose'?smooth(t,0,.22):1;
  const plate=size*k*grow;
  if(plate>0){
    tray.put(px,height,pz,rx,d.yaw,rz,plate,(1.44+.48*pulse+amt)*bonus);
    fx.shade(px,base,pz,.54*plate,.86);
    fx.glow(px,height+.11,pz,.54*plate,(.11+.08*pulse+.09*amt)*plate);
  }
  const air=p.st==='loose'?y-base:0;
  const scale=size*(1+.04*amt)*(p.special?1.09:1);
  const lift=REST*plate+.5*d.height*scale;
  d.pos.set(px-Math.sin(rz)*lift,height+air+lift,pz+Math.sin(rx)*lift);
  place(d,scale,scale,rx,d.yaw,p.st==='loose'?Math.sin(t*24)*.45*Math.exp(-t*7):rz);
  const top=d.pos.y+.44*d.height*scale;
  fx.steam(px,top,pz,g.t*7+p.id*3,.46*scale,.055*scale,.102*scale);
  // 有几分就有几颗金星，错开明灭。远处保留一颗大亮点。
  if(p.special)for(const side of [-1,1])fx.steam(px+side*.095,top,pz,g.t*7+side*2,.63*scale,.07*scale,.115*scale);
  const sizeAtRange=.72+.28*smooth(d.distance,2,7);
  for(let i=0;i<(p.base??p.pts);i++){
    const a=g.t*3.9+p.id*2.3-1.35*i, f=.5+.5*Math.sin(a);
    const u=((i%2?-.23:.245)-.063*i)*bonus;
    fx.flash(px+u*scale,top+scale*(.027+.047*f+.041*i),pz+.069*scale,
      scale*sizeAtRange*bonus*(i ? .054:.091)*(.71+.54*f+.14*amt),.29+.49*f,Math.cos(a)*.19);
  }
}

// 返程的落点有时就在镜头下面。出手时定好往哪一肩绕，之后转镜头也不跟着改道。
function overShoulder(d,p,cam){
  const v=delta.set(p.aimX-p.x0,0,p.aimZ-p.z0);
  const reach=v.length();
  v.transformDirection(cam.matrixWorldInverse);
  d.across ??= new V();
  d.across.setFromMatrixColumn(cam.matrixWorld,0);
  const side=Math.abs(v.x)>.1?v.x:d.take.dot(d.across);
  // 菜林压低了出手高度，维持叶下的原弧线。
  d.lift=p.arc>2?smooth(v.z,.2,.86)*smooth(reach,.35,1.8):0;
  d.across.multiplyScalar((side<0?-1:1)*d.lift);
}

function toss(d,p,cv,fx,rear){
  const {x,y,z,t}=p;
  const fly=p.st==='flight'||p.st==='spill';
  const caught=p.st==='bait'&&cv.foodPose?.(p,d.height);
  if(caught){
    if(!caught.s){d.mesh.visible=false; return;}
    d.pos.set(caught.x,caught.y,caught.z);
    // 山楂串沿嘴角横着叼。顺着长轴看只能看见最前面一颗。
    const berry=MENU[p.kind].key==='hawthorn',v=cv.cats[p.cat];
    const hold=smooth(v.foodT,.26,.46);
    const k=caught.s*mix(1,berry?1.65:clamp(.53/d.width,1,1.2),hold);
    let yaw=d.yaw;
    if(berry){
      const e=biteFrame.multiplyMatrices(v.g.matrix,v.hm).multiply(v.MO.F).elements;
      // 山楂模型的长轴是 Z。取猫脸的横轴，转到离起始角最近的一侧。
      let a=Math.atan2(e[0],e[2])-yaw;
      a-=Math.PI*Math.round(a/Math.PI);
      yaw+=a*hold;
      d.pos.addScaledVector(delta.set(e[8],e[9],e[10]),.014*hold*caught.s);
    }
    place(d,k,k,0,yaw,.18);
    return;
  }
  if(fly){
    const u=clamp(t/(p.st==='flight' ? .60:.40),0,1);
    const follow=1-smooth(u,0,.78), k=mix(.6,1,smooth(u,0,.65));
    d.pos.set(x,y+.5*d.height,z).addScaledVector(d.take,follow);
    const clear=Math.sin(Math.PI*clamp(u/.31,0,1));
    d.pos.y+=clear*(p.st==='flight'&&!rear ? .24:.13);
    const turn=TAU*(1-u);
    if(rear && p.st==='flight'){
      const arc=4*u*(1-u);
      // 从肩外侧飞过，不贴镜头。出手点、着地点都不偏移，整段只有一件实物。
      d.pos.addScaledVector(d.across,1.24*arc);
      d.pos.y+=.25*d.lift*arc;
      // 绕竖轴转一圈，露出面褶。先从托盘上的角度摆正，再旋转，避免插值时反向跳半圈。
      place(d,k,k,0,d.yaw,0);
      d.mesh.quaternion.slerp(d.q,follow*follow);
      d.mesh.rotateY(turn);
      d.mesh.quaternion.premultiply(lean.setFromEuler(tilt.set(-.67*arc,0,.3*Math.sin(turn),'ZXY')));
    }else{
      place(d,k,k,.76*turn,d.yaw,.65*turn);
      d.mesh.quaternion.slerp(d.q,follow*follow);
    }
    d.mesh.position.copy(d.pos).sub(delta.set(0,.5*d.height*k,0).applyQuaternion(d.mesh.quaternion));
    fx.glow(d.pos.x,d.pos.y,d.pos.z,.38,.29);
  } else {
    const hit=t<.26?t:t<.4?t-.26:t-.4;
    const squash=Math.max(0,1-hit/.063)*(t<.26 ? .22:t<.4 ? .12:.064);
    d.pos.set(x,y+.5*d.height*(1-squash)+.004,z);
    place(d,1+squash*.4,1-squash,0,d.yaw,Math.sin(t*24)*.41*Math.exp(-t*7));
    fx.shade(x,p.aimY,z,.46,.72-.8*(p.y-p.aimY));
  }
}

export function makeSnacks(ctx) {
  const {scene,assets,cam,mv,cv}=ctx;
  const root=new T.Group(), tray=trays(root,SPOTS.length+1), fx=wisps(root), stack=pack(mv,root,cam);
  root.visible=false;
  root.name='可偷点心';
  scene.add(root);
  // 初始就把十二种材质备好，按局复用。篮子始终持有同一个数组。
  const pool=MENU.map(()=>[]), food=SPOTS.map(p=>{
    const d=dish(assets,root,p);
    pool[p.kind].push(d);
    return d;
  });
  ctx.snackFood=food.map(d=>d.mesh);
  const active=[], frustum=new T.Frustum(), proj=new T.Matrix4(), bounds=new T.Sphere(new V(),1.1);
  let last;
  function update(g,dt){
    if(!root.visible)return;
    const s=g.snacks, low=assets.tierNow()==='low';
    if(last!==g){
      const next=MENU.map(()=>0);
      for(const d of food)d.mesh.visible=false;
      for(const p of s.items){
        const k=p.kind, d=pool[k][next[k]++]??=dish(assets,root,p);
        food[p.id]=d;
        ctx.snackFood[p.id]=d.mesh;
      }
    }
    dt=clamp(dt,0,1/30);
    // 先留足鼠背、热气和阴影的面数。远桌只画视野里的几只碟子。
    let budget=(low?15500:23500)-1060-tray.cost;
    active.length=0;
    frustum.setFromProjectionMatrix(proj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    tray.start(); fx.start(cam);
    for(const p of s.items){
      const d=food[p.id], a=d.mesh, st=p.st;
      a.visible=false;
      if(last!==g){d.st=null;d.step=d.hot=0;d.pos.set(p.x,p.y+.5*d.height+REST,p.z);}
      if(st!==d.st){
        if(st==='table'||st==='loose')fitFloor(d,p,g.world);
        if(st==='back')d.take.copy(d.pos);
        if(st==='flight'||st==='spill'){
          d.take.copy(d.pos).sub(delta.set(p.x0,p.y0+.5*d.height,p.z0));
          if(d.take.lengthSq()>1)d.take.set(0,0,0);
          d.q.copy(a.quaternion);
          if(g.haul&&st==='flight')overShoulder(d,p,cam);
        }
        d.st=st;
      }
      d.lod=2;
      if(st==='bank'||st==='eaten'||st==='back'&&g.m.cup)continue;
      d.floor=st==='table'||st==='loose';
      d.distance=cam.position.distanceTo(bounds.center.set(p.x,p.y+.33,p.z));
      if(d.floor&&(d.distance>19||!frustum.intersectsSphere(bounds)))continue;
      d.priority=d.floor?d.distance:st==='back'?-2:st==='bait'&&!p.cat?d.distance*.63:-1;
      d.p=p;
      active.push(d);
    }
    last=g;
    active.sort((a,b)=>a.priority-b.priority);
    for(const d of active){
      const cost=d.mesh.geometry.userData.lod.r[2][1]/3+(d.floor?tray.cost:0);
      if(cost>budget)continue;
      budget-=cost;
      d.mesh.visible=true;
    }
    stack(g,dt,food,tray);
    for(const d of active){
      if(!d.mesh.visible)continue;
      if(d.priority<5.8){
        const r=d.mesh.geometry.userData.lod.r, more=(r[1][1]-r[2][1])/3;
        if(more<=budget){budget-=more;d.lod=1;}
      }
      if(d.floor)floorDish(d,d.p,g,dt,tray,fx,1-smooth(d.distance,15,19));
      else if(d.st!=='back')toss(d,d.p,cv,fx,g.haul);
    }
    tray.end(); fx.end();
  }
  return { update, set visible(on){root.visible=!!on;}, get visible(){return root.visible;} };
}
