import { CANDLES, flames } from './layout.js';
import { VENTS, vent } from './escape_traps.js';
const wicks=CANDLES.flatMap(flames);
const near=(x,y,z,a,b)=>{
  const [u,v,w]=b.map((k,i)=>k-a[i]), t=Math.max(0,Math.min(1,((x-a[0])*u+(y-a[1])*v+(z-a[2])*w)/(u*u+v*v+w*w)));
  return (x-a[0]-u*t)**2+(y-a[1]-v*t)**2+(z-a[2]-w*t)**2;
};
// 返程落爪。前摇先拉宽。命中这一格切到猫脸和落点都在的反打，避免跟拍镜头沿前臂钻进肉垫。
// 坐标来自这一拍的骨架。避开另一只猫、饭山、麻球和掀起来的盖子，不影响判定或按键。
export function strikeView(cam, g, blocked) {
  const o=g.over, c=g.cats.find(v=>v.id===o.cat);
  if (!c) return null;
  const head=cam.catBodies?.find(v=>v.id===o.cat)?.head;
  const x=c.hit.x, z=c.hit.z, y=Math.max(o.y,c.hit.y||0), phone=Math.min(1,Math.max(0,(1.2-cam.as)/.75));
  const [hx,hy,hz]=head||[x+c.side*3,y+2,z+1];
  const wide=Math.min(1,Math.max(0,(c.paw-.72)/.32));
  const target=[x*.63+hx*.37,Math.max(y+1,(hy+y)*.5+.12), (z+hz)*.5];
  const d=6.6+1.42*wide+.3*Math.max(0,Math.hypot(x-hx,z-hz)-3)+phone*1.3;
  const f=49+phone*34;
  let min=Infinity, p;
  const side=c.side, front=Math.atan2((z-hz)*.82,Math.max(1,Math.abs(x-hx)));
  const ball=g.traps.ball, rice=ball && Math.hypot(ball.x-x,ball.z-z)<1.6;
  // 麻球有时恰好压在爪尖的正上方，从贴近米山的角度看下去；汤眼则从上面避开白汽。
  const best=y>2.35 ? .76 : rice ? .22 : z>-3 && z<23 ? .66 : .48;
  const steam=g.traps.returning?.steam?.t;
  const hot=steam && z>-6 && z<10 ? VENTS.filter(v=>vent(v,steam).thick>.2) : [];
  const lights=wicks.filter(p=>Math.abs(p[2]-z)<10 && Math.abs(p[0]-x)<10);
  for(const pitch of [best,.62,.79,1.03]) for(const turn of [-1,1,-1.27,1.27,-.75,.75,-1.6,1.6]) {
    const a=front+turn*(1-.18*phone),r=d*Math.cos(pitch);
    const pos=[target[0]-side*Math.cos(a)*r,target[1]+d*Math.sin(pitch),target[2]+Math.sin(a)*r];
    let cost=Math.abs(pitch-best)*3.2+Math.abs(Math.abs(turn)-1)+.05*(turn>0);
    if(cost>=min) continue;
    if(blocked(g,...pos,.4))continue;
    // 同一只猫的腕子可能压在眼前；落点和面部的两条视线都要留空。
    for (const [u,v,radius] of head ? cam.arms : []) {
      for (const pt of [u,v]) {
        const t=((pt[0]-hx)*(pos[0]-hx)+(pt[1]-hy)*(pos[1]-hy)+(pt[2]-hz)*(pos[2]-hz))/(d*d);
        if(t<.14||t>1.2)continue;
        cost+=Math.max(0,radius+.66-Math.hypot(...pt.map((k,j)=>k-head[j]-(pos[j]-head[j])*t)))*3;
      }
    }
    if(cost>=min)continue;
    cost+=Math.max(0,Math.abs(a)-1.1)*5;
    if(ball) for (const goal of [[x,y+.6,z],[hx,hy,hz]]) cost+=Math.max(0,(ball.r||.8)+1.1-Math.sqrt(near(ball.x,ball.y,ball.z,goal,pos)))*8;
    // 爪落在锅沿时，尽量从白汽这边的反向拍；绕开烛台的火头和支臂。
    for (const goal of [[x,y+.4,z],[hx,hy,hz]]) {
      for(const [u,v,w] of lights)
        cost+=5*Math.max(0,.93-Math.sqrt(near(u,v,w,goal,pos)));
      for(const b of hot) {
        const fog=Math.sqrt(near(b.x,3.1,b.z,goal,pos));
        cost+=3*Math.max(0,b.r+1.45-fog);
      }
      if(cost>=min)break;
      for (let j=1;j<13;j++){
        const pt=pos.map((v,i)=>v+(goal[i]-v)*j/14);
        if (blocked(g,...pt,.21)){cost+=9;break}
      }
    }
    if (cost<min) {min=cost;p=pos}
  }
  return p?{p,l:target,f}:null;
}
