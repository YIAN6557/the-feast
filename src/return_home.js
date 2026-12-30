// 返程只向起点找落脚点。能站稳、能走出去，不回到掉命前的锅岸。
import { SURF } from './world.js';
import { POT } from './layout.js';

function cramped(w,{x,y,z}) {
  let s=0;
  for(const u of [-.9,0,.9])if(!w.see(x,y+.5,z,x+u,y+.55,z+3))s+=.45;
  for(const [u,h,d] of [[0,1.1,-2.4],[-.8,1.1,-2.2],[.8,1.1,-2.2]])if(!w.see(x,y+.4,z,x+u,y+h,z+d))s+=.45;
  return s;
}

export function returnHome(g) {
  const { world:w, traps, over:o }=g;
  const base=Math.max(-34,Math.min(37.1,o.z)), lane=Math.max(-6.15,Math.min(6.15,o.x));
  const candidates=[];
  const offer=(x,z,y,plat=-1)=>{
    if(Math.abs(x)>6.27 || z>37.28 || z<base-.04 || y<0)return;
    if(plat<0){
      const floor=w.ground(x,z,4,0);
      if(floor.id===SURF.broth || floor.plat>=0 || floor.id===SURF.copper || floor.id===SURF.stand)return;
      if(floor.id===SURF.stick && Math.abs(w.stick(x,z).w)>.11)return;
      if(floor.h>Math.max(.42,o.y+.4) && floor.id!==SURF.rice && floor.id!==SURF.stick)return;
      y=floor.h;
      if(w.blocked(x,z,y)||w.ceiling(x,z,y))return;
      for(const u of [-.18,.18]){
        const f=w.ground(x+u,z+.1,y,.18);
        if(f.id===SURF.broth || f.h<y-.32)return;
      }
    }
    if(traps.snaps.some(s=>s.t<0 && Math.hypot(x-s.x,z-s.z)<.92) ||
       traps.lids.some(l=>Math.hypot(x-l.x,z-l.z)<l.R+.3))return;
    if(z>=8.6 && z<=11.3 && Math.abs(x)<2.75 && traps.returning?.tower?.t>0)return;
    const b=traps.ball;
    if(b.st!=='top' && Math.hypot(x-b.x,z-b.z)<1.2)return;
    const cost=Math.hypot(x-lane,z-(base+1.18))+(plat<0?.12:0);
    candidates.push({x,y,z,plat,cost,yaw:Math.PI});
  };
  // 直接用中心，不能落在两块的边缝里。
  w.plats.forEach((p,i)=>{
    if(Math.hypot(p.x-lane,p.z-base)<4.15)offer(p.x,p.z,POT.broth+p.up,i);
  });
  for(const dz of [1.18,.75,1.6,2.1,.35,2.6,.04,3.2,3.8]){
    for(let i=0;i<=18;i++)for(const sign of (i ? [-1,1] : [1]))offer(lane+sign*i*.22,base+dz,0);
    if(candidates.some(c=>c.cost<.25))break;
  }
  if(!candidates.length){
    // 锅心或笼脚等窄处向两边拓宽，再往前。不能因某一排全堵住跳到终点。
    for(let z=base;z<37.28&&!candidates.length;z+=.22)
      for(let k=-31;k<=31;k++)offer(.2*k,z,0);
  }
  // 宁可多挪一步，也别缩在蒸笼边上：前面要看得见路，身后要放得下镜头。
  candidates.sort((a,b)=>a.cost-b.cost);
  let best=null,score=Infinity;
  for(const c of candidates){
    if(c.cost>=score)break;
    const s=c.cost+cramped(w,c);
    if(s<score){score=s;best=c;}
  }
  return best ??
    {x:lane,y:0,z:base,plat:-1,yaw:Math.PI};
}
