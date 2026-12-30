// 附件都共用一套。碟心压暗，外沿留一道朱漆，两圈细金边。
import * as T from 'three';

const TAU = 2 * Math.PI;
export const REST = .043;
export function trays(root, max) {
  const profile = [
    [.21, .002, 0x741909], [.34, .033, 0xb53d10], [.38, .062, 0xffb523],
    [.377, .078, 0xffe682], [.356, .081, 0xffc731], [.335, .064, 0xd66808],
    [.28, REST, 0xffc148], [.10, REST, 0x672302], [0, REST, 0x401602]
  ];
  const geo = new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)), 32);
  const C = new T.Color(), cols = [];
  for (let i = 0; i <= 32; ++i) {
    const a = TAU * i / 32;
    for (const [r,,color] of profile) {
      // 烛光里窄的竖亮纹随碟子转动。
      const k = 1 + .32*Math.sin(3*a) + 1.05*Math.pow(Math.cos(4*a),12);
      C.set(color).multiplyScalar(r > .3 ? k : .83);
      cols.push(C.r, C.g, C.b);
    }
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(cols,3));
  const mat = new T.MeshStandardMaterial({vertexColors:true, metalness:.53, roughness:.34, emissive:0x491d01});
  const gold = new T.InstancedMesh(geo,mat,max);
  gold.frustumCulled = false;
  gold.instanceMatrix.setUsage(T.DynamicDrawUsage);
  gold.name = '金碟';
  // 实例数为零时显卡不会真正画这一批。预热时在镜头外画一只，第一帧 start 会清空重排。
  gold.count = 1;
  gold.setMatrixAt(0, new T.Matrix4().makeTranslation(0, -1000, 0));
  gold.setColorAt(0,C);
  root.add(gold);
  const obj = new T.Object3D();
  return {
    cost: geo.index.count/3,
    start(){ gold.count = 0; },
    put(x,y,z,rx,ry,rz,size,k=1){
      obj.position.set(x,y,z);
      obj.rotation.set(rx,ry,rz,'ZXY');
      obj.scale.setScalar(size);
      obj.updateMatrix();
      gold.setMatrixAt(gold.count, obj.matrix);
      gold.setColorAt(gold.count++, C.setRGB(k,k,k));
    },
    end(){
      gold.instanceMatrix.needsUpdate = true;
      if(gold.instanceColor) gold.instanceColor.needsUpdate = true;
    }
  };
}

// 一张小图左边是虚焦光点，右边是四芒星。几百个小粒子合在一批画，深度测试照开。
function sprites() {
  const canvas = document.createElement('canvas');
  canvas.width=256; canvas.height=128;
  const c = canvas.getContext('2d');
  const g = c.createRadialGradient(64,64,0,64,64,61);
  for(const [r,k] of [[0,1],[.28,.76],[.64,.22],[1,0]])g.addColorStop(r,'rgba(255,255,255,'+k+')');
  c.fillStyle=g;
  c.fillRect(0,0,128,128);
  c.translate(192,64);
  c.fillStyle='#fff';
  c.beginPath();
  for(let i=0;i<4;i++){
    c.moveTo(0,-60);
    c.bezierCurveTo(3,-7,7,-3,60,0);
    c.lineTo(0,0);
    c.rotate(Math.PI/2);
  }
  c.fill();
  const map = new T.CanvasTexture(canvas);
  return map;
}
function batch(root, map, count, blend) {
  const geo=new T.BufferGeometry(), ix=[];
  const attr = (name,n)=>{
    const a = new T.BufferAttribute(new Float32Array(count*4*n),n).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name,a);
    return a;
  };
  const pos=attr('position',3), uv=attr('uv',2), col=attr('color',4);
  for(let i=0;i<4*count;i+=4)ix.push(i,i+1,i+2,i,i+2,i+3);
  geo.setIndex(ix);
  const mesh = new T.Mesh(geo,new T.MeshBasicMaterial({
    map, vertexColors:true, depthWrite:false, transparent:true, blending:blend
  }));
  mesh.frustumCulled=false;
  mesh.name=blend===T.AdditiveBlending?'热气与闪光':'碟下阴影';
  root.add(mesh);
  let n=0;
  const side=new T.Vector3(),up=new T.Vector3();
  const X=[-1,1,1,-1], Y=[-1,-1,1,1];
  return {
    start(cam){
      n=0;
      side.setFromMatrixColumn(cam.matrixWorld,0);
      up.setFromMatrixColumn(cam.matrixWorld,1);
    },
    add(x,y,z,r,h,opacity,red,green,blue,angle=0,star=false,floor=false){
      if(opacity<.002||n>=count*4)return;
      const c = Math.cos(angle), s = Math.sin(angle);
      for(let j=0;j<4;j++,n++){
        const l=X[j]*r*c-Y[j]*h*s, t=X[j]*r*s+Y[j]*h*c;
        if(floor)pos.setXYZ(n,x+l,y,z-t);
        else pos.setXYZ(n,x+side.x*l+up.x*t,y+side.y*l+up.y*t,z+side.z*l+up.z*t);
        uv.setXY(n,(star ? .5:0)+(X[j]+1)*.25,(Y[j]+1)*.5);
        col.setXYZW(n,red,green,blue,opacity);
      }
    },
    end(){
      for(const a of [pos,uv,col]){
        a.clearUpdateRanges();
        if(n)a.addUpdateRange(0,n*a.itemSize);
        a.needsUpdate=true;
      }
      geo.setDrawRange(0,n*1.5);
    }
  };
}

export function wisps(root) {
  const map=sprites(), light=batch(root,map,368,T.AdditiveBlending), dark=batch(root,map,24,T.NormalBlending);
  const across = new T.Vector3();
  return {
    start(cam){
      light.start(cam);
      dark.start(cam);
      across.setFromMatrixColumn(cam.matrixWorld,0);
    },
    shade(x,y,z,w,k){
      dark.add(x,y+.005,z,w,w,k,.015,.004,.001,0,false,true);
    },
    flash(x,y,z,r,k,a){
      light.add(x,y,z,r*1.45,r*1.45,k*.49,2,.79,.052);
      light.add(x,y,z,r*.82,r*1.16,k,5,3,.81,a,true);
    },
    glow(x,y,z,w,k){
      light.add(x,y,z,w,w*.7,k,1.75,.64,.064);
    },
    // 一缕热气逐渐散开。闻到时顺着猫鼻子的方向飘。
    steam(x,y,z,time,length,width,opacity,dx=0,dy=0,dz=0){
      const n=dx||dy||dz?32:13;
      for(let i=0;i<n;i++){
        const u=(i+time%1)/n, v=u*u, belly=Math.sin(Math.PI*u);
        const w=width*(.6+1.22*u), a=.67*time-u*7;
        const side=width*(.62*Math.cos(a)+.26*Math.sin(a*2.2-u*1.4));
        const f=v*(2-u);
        light.add(x+across.x*side+dx*f,y+length*u+dy*f+w*.29*Math.sin(a*1.5),z+across.z*side+dz*f,w,w*1.15,
          opacity*belly*(1-.44*u)*(.71+.29*Math.sin(a*2)),1,.76,.48);
      }
    },
    end(){light.end(); dark.end();}
  };
}

// 从围巾底下绕到托盘两边的两根软带。金丝和布面共用一批顶点。
export function sling(root) {
  const geo=new T.BufferGeometry(), colors=[], ix=[];
  const position=new T.BufferAttribute(new Float32Array(2*7*6*3),3).setUsage(T.DynamicDrawUsage);
  for(let i=0;i<14;i++)for(let j=0;j<6;j++){
    const k=i*6+j;
    colors.push(...new T.Color([0x38120c,0xbc7f26,0x940e17,0x75081b,0xcc8f30,0x381017][j]).toArray());
    if(i%7&&j)ix.push(k-7,k-1,k,k-7,k,k-6);
  }
  geo.setAttribute('position',position);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(ix);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  root.add(mesh);
  mesh.name='朱绳';
  mesh.frustumCulled=false;
  const v=new T.Vector3(), u=new T.Vector3(), side=new T.Vector3();
  const rails=[-.019,-.014,-.011,.011,.014,.019];
  return (spine,foot,rear)=>{
    mesh.visible=!!spine;
    if(!spine)return;
    side.set(rear.z,0,-rear.x);
    let n=0;
    for(const sign of [-1,1]){
      v.copy(spine).addScaledVector(side,sign*.07+.02).addScaledVector(rear,.045);
      v.y+=.017;
      u.copy(foot).addScaledVector(side,sign*.095).addScaledVector(rear,.045);
      for(let i=0;i<=6;i++){
        const t=i/6, k=Math.sin(Math.PI*t);
        for(let j=0;j<6;j++){
          const w=rails[j]+k*sign*.036;
          position.setXYZ(n++, T.MathUtils.lerp(v.x,u.x,t)+side.x*w,
            T.MathUtils.lerp(v.y,u.y,t)-.052*k+.004*t, T.MathUtils.lerp(v.z,u.z,t)+side.z*w);
        }
      }
    }
    position.needsUpdate=true;
  };
}
