// 用正在追饵的那只猫拍特写。主机位照常跑，金圈只收眼睛、嘴和这次扔出去的实物。
// 一口便吃完的小菜在圈里慢放，桌上的规则、猫的回头时间和玩家的输入都不变。
import * as T from 'three';
import { postSamples } from './post.js';
const LAYER=29, clamp=x=>Math.max(0,Math.min(1,x));

export function makeTaste(ctx) {
  const {r,cv,scene}=ctx, lens=new T.PerspectiveCamera(25,1,.15,12);
  lens.layers.set(LAYER);
  const plate=new T.Scene(), flat=new T.Camera(), size=new T.Vector2(), pose=new T.Matrix4();
  const look=new T.Vector3(), clear=new T.Color();
  const eye=new T.Vector3(), lip=new T.Vector3(), dir=new T.Vector3(), proj=new T.Vector3();
  // 只在镜头和猫脸之间没有菜、两眼与嘴都在画面内，而且正脸已经够大时让开。
  function inFront(g,v){
    const cam=ctx.cam, pos=cam.position;
    pose.multiplyMatrices(v.g.matrixWorld,v.hm).multiply(v.MO.F);
    lip.set(0,0,.018).applyMatrix4(pose);
    v.eyeMid(eye).applyMatrix4(v.g.matrixWorld);
    const d=dir.subVectors(pos,lip).length();
    if(dir.normalize().dot(proj.set(0,0,1).transformDirection(pose))<.56
      || v.D.S*.30*cam.projectionMatrix.elements[5]/(2*d)<(cam.aspect<1 ? .135 : .22))return false;
    const visible=p=>{
      proj.copy(p).project(cam);
      return Math.abs(proj.x)<.80 && Math.abs(proj.y)<.78 && Math.abs(proj.z)<1
        && g.world.see(pos.x,pos.y,pos.z,p.x,p.y,p.z,.08);
    };
    if(!visible(eye)||!visible(lip))return false;
    for(const x of [-.11,.11])if(!visible(eye.set(x,.065,0).applyMatrix4(pose)))return false;
    return true;
  }
  const U={map:{value:null},rect:{value:new T.Vector4()},k:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms:U, transparent:true, depthTest:false, depthWrite:false, toneMapped:false,
    vertexShader:`uniform vec4 rect;varying vec2 v;
      void main(){v=uv;gl_Position=vec4(rect.xy+position.xy*rect.zw,0.,1.);}`,
    fragmentShader:`varying vec2 v;uniform sampler2D map;uniform float k;
      float lamp(vec2 p,float r){
        return .68*(1.-smoothstep(.55*r,1.48*r,length(p)))+.32*exp(-dot(p,p)/(3.*r*r));
      }
      void main(){
        float q=length(2.*v-1.), w=fwidth(q);
        vec4 frame=texture2D(map,v);
        float glow=lamp(v-vec2(.09,.62),.105)+lamp(v-vec2(.165,.50),.057)
          +lamp(v-vec2(.86,.75),.125)+lamp(v-vec2(.925,.31),.072);
        vec3 room=vec3(.038,.012,.009)+vec3(.98,.44,.10)*glow;
        vec3 c=mix(room,pow(frame.rgb,vec3(1.77)),frame.a);
        c=mix(c,vec3(.18,.045,.012),smoothstep(.894-w,.904+w,q));
        c=mix(c,mix(vec3(.62,.24,.05),vec3(1.,.82,.38),.28+.72*v.y),smoothstep(.91-w,.92+w,q)*(1.-smoothstep(.94-w,.95+w,q)));
        gl_FragColor=vec4(c,k*(1.-smoothstep(.96-w,.98+w,q)));
        #include <colorspace_fragment>
      }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  quad.frustumCulled=false;
  plate.add(quad);
  // 用主画面的整副皮和毛，避免在下巴下面切出碎片。只减小镜头内毛的层数。
  const parts=v=>[v.mesh,v.fur,v.collar,v.whisk,v.tongue,...v.eyes.map(e=>e.o)].filter(Boolean);
  lens.userData.furLayers=8;
  const buffer=[], times=[];
  const info={on:false,food:false,cat:'',frame:-1,tri:0,d:0};
  let owner=null, shot=null, last=-1, took=0, side, start, delay, end, slow, index=0;

  const ready=()=>{
    scene.traverse(o=>{if(o.isLight)o.layers.enable(LAYER);});
    return r.compileAsync(plate,flat);
  };
  // 只让一张小画布和主画面使用相同的颜色、深度与多重采样格式。
  // 猫眼、毛和点心复用主画面的绘制管线。慢放只保留 20 张不带深度的原尺寸 sRGB 图。
  const low=ctx.assets.tierNow()==='low', n=low?160:240, gl=r.getContext();
  const hdr=(!low || !gl.getContextAttributes().antialias) && postSamples(gl);
  const samples=hdr || Math.min(4,r.capabilities.maxSamples);
  const work=new T.WebGLRenderTarget(n,n,{samples,resolveDepthBuffer:false,
    type:hdr?T.HalfFloatType:T.UnsignedByteType,generateMipmaps:false});
  work.isXRRenderTarget=true;
  work.texture.colorSpace=T.SRGBColorSpace;
  if (!hdr) work.texture.internalFormat='RGBA8';
  // 物体着色器已经转过 sRGB。原样写进历史帧，和旧版一样由显卡在读写纹理时配对编解码。
  const resolve=new T.Mesh(quad.geometry,new T.ShaderMaterial({
    uniforms:{map:{value:work.texture}},toneMapped:false,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 v;uniform sampler2D map;void main(){gl_FragColor=texture2D(map,v);}'
  }));
  resolve.frustumCulled=false;
  function target(i){
    if(!buffer[i]) {
      const rt=new T.WebGLRenderTarget(n,n,{generateMipmaps:false,depthBuffer:false});
      rt.isXRRenderTarget=true;
      rt.texture.colorSpace=T.SRGBColorSpace;
      buffer[i]=rt;
    }
    return buffer[i];
  }
  function capture(c,v,time){
    const dish=ctx.snackFood[c.bait.id], head=v.g, objects=parts(v);
    objects.push(dish);
    const t=target(index), sky=scene.background, shadow=r.shadowMap.autoUpdate;
    pose.multiplyMatrices(head.matrixWorld,v.hm).multiply(v.MO.F);
    // 跟着头平移，轻轻保留猫歪头和咀嚼的幅度。
    const scale=v.D.S;
    lens.position.set(-side*.11,.055,.74).applyMatrix4(pose);
    look.set(0,.018,-.06).applyMatrix4(pose);
    lens.up.set(0,1,0).transformDirection(pose).lerp(T.Object3D.DEFAULT_UP,.54).normalize();
    lens.lookAt(look);lens.far=scale*1.45;lens.updateProjectionMatrix();
    for(const o of objects)o.traverse(x=>x.layers.enable(LAYER));
    const alpha=r.getClearAlpha();
    r.getClearColor(clear);
    try{
      scene.background=null;
      r.setClearColor(0x000000,0);
      r.shadowMap.autoUpdate=false;
      r.setRenderTarget(work);r.render(scene,lens);
      r.setRenderTarget(t);r.render(resolve,flat);
    }finally{
      r.setRenderTarget(null);
      r.setClearColor(clear,alpha);
      r.shadowMap.autoUpdate=shadow;scene.background=sky;
      for(const o of objects)o.traverse(x=>x.layers.disable(LAYER));
    }
    times[index]={t:time,texture:t.texture,food:time>=.45 && dish.visible && cv.foodPose(c.bait,.28)?.s>.45};
    index=(index+1)%20;
    last=time;
  }
  function draw(g){
    info.direct=info.on=info.food=false;info.tri=0;
    if(owner!==g || g.over || g.win || g.finish){owner=g;shot=null;times.length=0;}
    if(g.over||g.win||g.finish)return;
    if(shot && g.t>=end)shot=null;
    if(!shot) {
      const c=g.cats.find(a=>a.bait && a.biteAt && a.t-a.biteAt>=.20 && a.t-a.biteAt<.43);
      if(!c)return;
      shot=c.bait;side=c.side;start=g.t-(c.t-c.biteAt);
      info.cat=c.id;info.frame=g.n;
      times.length=0;index=0;last=-1;
      const held=.6+c.meal-cv.cats[c.id].act.finish-.45;
      delay=Math.max(0,1.34-held);
      slow=held/(held+delay);
      end=start+.6+c.meal+delay;
    }
    const time=g.t-start, c=g.cats.find(a=>a.bait===shot);
    const t=Math.max(time-delay,Math.min(time,.45+(time-.45)*slow));
    const direct=c && inFront(g,cv.cats[c.id]);
    info.direct=!!direct;
    const old=r.info.autoReset, clear=r.autoClear;
    took=r.info.render.triangles;r.info.autoReset=false;
    try {
      if(c && time-last>=.048)capture(c,cv.cats[c.id],time);
      let show;
      for(const f of times) if(f.t<=t+.001 && (!show||f.t>show.t))show=f;
      if(!show||direct)return;
      const enter=clamp((time-.20)/.23)-1, exit=clamp((end-g.t)/.15);
      const ease=(1+2.7*enter**3+1.7*enter**2)*exit*exit*(3-2*exit);
      if(ease<.01)return;
      r.getDrawingBufferSize(size);
      const w=size.x,h=size.y, big=r.domElement.clientWidth>=980 && w>h && r.domElement.clientHeight>540;
      const d=Math.min(h*(big ? .325 : .25),w*.292)*ease;
      U.map.value=show.texture;U.k.value=1;
      // 回头后橘猫在画面右侧。把圆窗挂在吃东西那边，留出另一侧的追兵提示。
      U.rect.value.set((g.haul?-side:side)*(.946-d/w),big ? .28 : w>h && r.domElement.clientHeight<=540 ? .08 : .40,d/w,d/h);
      r.autoClear=false;r.render(plate,flat);
      info.on=true;info.food=!!show.food && ease>.92;info.d=Math.round(d);
      info.tri=r.info.render.triangles-took;
    } finally {r.info.autoReset=old;r.autoClear=clear;}
  }
  function warm(){
    // 两只猫和点心由主场景一起预热。这里只画一次慢放拷贝和透明金圈。
    const old=r.autoClear, t=target(0);
    try {
      r.initRenderTarget(work);
      r.setRenderTarget(t);
      r.render(resolve,flat);
      r.setRenderTarget(null);
      U.map.value=t.texture;
      U.rect.value.set(0,0,.04,.04);
      U.k.value=0;
      r.autoClear=false;
      r.render(plate,flat);
    } finally { r.setRenderTarget(null);r.autoClear=old; }
  }
  return {draw,ready,warm,info};
}
