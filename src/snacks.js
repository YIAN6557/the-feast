// 一碟只有一个 id。从端走到落地再捡，始终用这一份；进篮和投喂都是终态。
import { FOOT } from './escape_traps.js';
import { rng } from './rng.js';
import { bait, baitPlan } from './cats.js';
import { SURF } from './world.js';
import { POT, LAYOUT } from './layout.js';

export const MENU = [
  ['hargow', '虾饺', 'Har Gow'], ['eggtart', '蛋挞', 'Egg Tart'], ['shumai', '烧卖', 'Siu Mai'],
  ['zongzi', '粽子', 'Rice Dumpling'], ['xiaolongbao', '小笼包', 'Soup Dumpling'], ['dumpling', '饺子', 'Dumpling'],
  ['charsiubao', '叉烧包', 'Pork Bun'], ['hawthorn', '山楂', 'Hawthorn'], ['springroll', '春卷', 'Spring Roll'],
  ['sesameball', '麻球', 'Sesame Ball'], ['tofu', '豆腐', 'Tofu'], ['lotus', '藕片', 'Lotus Root'],

].map(([key, zh, en]) => ({ key, zh, en }));
export const SPOTS = [
  // 茶杯巷：直路两只，绕烛台和靠猫的贵。
  [0,-3.4,34,1], [1,-5.95,31.6,3], [2,-2.9,28.6,1], [3,1.1,26.3,2], [4,-1,24.5,1],
  // 夹子旁、盖子间；篮子在左，右路的一颗要横穿回来。
  [5,-1.45,21.5,2], [6,-3.26,18.1,2], [7,2.65,16.85,3], [8,.04,14.7,2],
  [9,5.95,12.8,3], [0,-1.55,11.2,1],
  // 火锅：垫脚前、左边、右边、汤里的藕片。
  [10,-.6,8.95,1], [11,-6.1,4.36,3], [11,2.05,4.55,3,1], [2,6.11,2.23,3],
  // 米山：迎着球，还是沿桌边？
  [8,-4.45,-5,2], [9,2.7,-9.82,3], [3,-4.59,-11.2,2], [1,-.6,-15.15,3], [7,5.9,-15.5,3],
  // 菜林、夹子和最后两次放杯的诱惑。
  [0,.9,-18.7,1], [5,-.25,-21.2,2], [6,3.27,-23.66,1], [4,-1.05,-26.25,3],
  [3,-2.7,-31,3], [10,1.53,-34,2],
].map(([kind,x,z,pts,plat=-1],id) => ({ id, kind, x, z, pts, plat }));
export const BANKS = [{ id: 0, x: -7, z: 9.2 }, { id: 1, x: 7, z: -18.9 }];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const state = (p, st) => { p.st = st; p.t = 0; };
const surface = (w,x,z) => w.ground(x,z,6,0).h;

// 汤里、桌下、夹子中心不能捡。洒落时优先找脚边同层，找不到退到上一个落脚处。
function spillPoint(g, x, z, turn) {
  const w = g.world, m = g.m;
  for (let i = 0; i < 140; i++) {
    const a = turn + i * 2.4, r = i ? .25 * Math.sqrt(i) : 0;
    const X = clamp(x + Math.cos(a)*r,-6.62,6.62), Z = clamp(z + Math.sin(a)*r,-39.5,39.5);
    const {h,id,plat} = w.ground(X,Z,6,0);
    if (h < 0 || h > (Math.hypot(m.x-POT.x,m.z-POT.z)>POT.R ? Math.max(.42,m.y+.43) : Math.max(1.35,m.y+.65)) || id === SURF.broth || w.blocked(X,Z,h) || w.ceiling(X,Z,h)) continue;
    if (Math.hypot(X-POT.x, Z-POT.z)<POT.chim.r0+.1) continue;
    // 盖子扣下时先掉命，再登记碰撞。只查 world 会把掉的菜埋进笼底。
    if (g.traps.lids.some(l => Math.hypot(X-l.x,Z-l.z)<l.R+.29)) continue;
    if (g.traps.snaps?.some(q => Math.hypot(X-q.x,Z-q.z)<.62) || g.snacks.items.some(q => (q.st==='spill'||q.st==='loose') && Math.hypot(X-q.aimX,Z-q.aimZ)<.48)) continue;
    return {aimX:X,aimY:h,aimZ:Z,plat};
  }
  const c = g.lastPlat && m.surf===SURF.broth ? g.lastPlat : g.crumbs.at(-1);
  if (c) return {aimX:c.x, aimZ:c.z, aimY:c.y, plat:c.plat ?? -1};
  return {aimX:x,aimY:Math.max(0,surface(w,x,z)),aimZ:z,plat:-1};
}

// 去程按朝向扔。返程不管往哪边闪，始终越过肩膀往桃塔扔，落点短些，让追尾的猫接得到。
function toss(g, y0, low) {
  const {m, world:w} = g;
  const rear=!!g.haul, range=rear ? 2.6 : 4.5;
  let best = -Infinity, point;
  for (const d of rear ? [2.6,2,3.25,1.35,.8,.5,.25,.1] : [4.5,3.85,5.1,3.5,2.6,1.8,1.1,.6,.25,.1]) {
    for (const deg of [0,-12,12,-24,24,-35,35]) {
      const a=(rear ? 0 : m.yaw)+deg*Math.PI/180, dx=-Math.sin(a)*d, dz=-Math.cos(a)*d, x=m.x+dx,z=m.z+dz;
      if (Math.abs(x)>6.8 || Math.abs(z)>39.7) continue;
      const {h,id,plat}=w.ground(x,z,6,0);
      if (h<0 || (h>(rear ? 2.25 : 1.35) && id!==SURF.plat) || id===SURF.broth || Math.hypot(x-POT.x,z-POT.z)<POT.chim.r0+.1) continue;
      if (w.blocked(x,z,h) || w.ceiling(x,z,h) || w.solid(x,h+.14,z,.06)) continue;
      // 菜林树冠就在头顶时从叶下低抛，普通抛物线则抬高至越过器皿。
      let arc=low ? .85 : 6.2;
      for (let i=1;i<36 && arc<=11;i++) {
        const t=i/36, X=m.x+dx*t,Z=m.z+dz*t, base=y0+(h-y0)*t;
        if (low) {
          if (w.solid(X,base+.12+arc*t*(1-t),Z,.045)) arc=Infinity;
        } else {
          const top=Math.max(w.topAt(X,Z),w.ftop[w.fcell(X,Z)]||0);
          arc=Math.max(arc,(top+.04-base)/(t*(1-t)));
        }
      }
      if (arc>11) continue;
      const plan=baitPlan(g,x,z);
      const visible=w.see(m.x,m.y+1.48,m.z,x,h+.16,z,.1);
      // 优先看清猫和菜，再选离手近、落在空地、接近正前方的解。
      const face=plan ? 2+Math.max(0,plan.score)-.38*Math.max(0,1-plan.c.side*m.x) : 0;
      const score=face + 2.4*visible
        - (id===SURF.cloth || id===SURF.plat ? 0 : 1.5) - Math.abs(deg)*.016 - Math.abs(range-d)*.65;
      if (score>best) { best=score; point={aimX:x,aimY:h,aimZ:z,plat,arc}; }
      if (score>=8.4) return point;
    }
    if (point && (rear || d===5.1 || d<=3.5)) break;
  }
  if (rear && !point) {
    // 贴锅沿起跳或钻在叶下时，至少让菜滚离脚下，避免扔在空中。
    const x=clamp(m.x,-6.8,6.8), z=m.z-.22, {h,plat}=w.ground(x,z,m.y+.3,0);
    return {aimX:x,aimY:Math.max(0,h),aimZ:z,plat,arc:low ? .6 : 2.2};
  }
  return point || {aimX:m.x,aimY:m.y,aimZ:m.z,plat:m.plat,arc:low ? .85:6.2};
}

// 按单颗点心查，不能只看大盘子的圆心。只在模块加载时查一遍整桌。
const beside = SPOTS.map(p => LAYOUT.foods.reduce((mask,f) => {
  if (Math.hypot(f.x-p.x,f.z-p.z)>2.5) return mask;
  const k=MENU.findIndex(d=>d.key===f.k);
  return k<0 ? mask : mask | (1<<k);
},0));
const fits=(id,k)=>!(beside[id] & (1<<k));

// 菜牌独用随机序列，不挪动巡逻、机关和复活的随机数。前五碟不重复。
export function deal(seed) {
  const roll = rng(seed ^ 0x6f72616e);
  const mix = a => {
    for (let i=a.length-1; i>0; --i) {
      const j=Math.floor(roll()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  };
  const all=MENU.map((_,i)=>i);
  const kinds=[], first=mix([0,1,2,3,4,6,9]);
  for (let i=0;i<5;i++) kinds.push(first.find(k=>fits(i,k)&&!kinds.includes(k)));
  // 每样两份，另两样多一份。先定招牌，再让撞菜的金碟换位，不能把唯一的菜挤掉。
  const stock=mix(all.concat(all.filter(k=>!kinds.includes(k)),mix([...all]).slice(0,2)));
  const signature=Math.floor(roll()*all.length);
  const risk=SPOTS.filter(p=>p.pts===3 && p.id>=5 && fits(p.id,signature));
  const special=risk[Math.floor(roll()*risk.length)].id;
  kinds[special]=signature;
  stock.splice(stock.indexOf(signature),1);
  const slots=SPOTS.slice(5).filter(p=>p.id!==special);
  const seat=(k,seen)=>{
    for(const p of slots){
      const i=p.id;
      if(!fits(i,k) || seen.has(i)) continue;
      seen.add(i);
      if(kinds[i]==null || seat(kinds[i],seen)){ kinds[i]=k; return true; }
    }
    return false;
  };
  for(const k of stock) {
    const free=slots.find(p=>kinds[p.id]==null && fits(p.id,k));
    if(free) kinds[free.id]=k;
    else if(!seat(k,new Set())) throw new Error('点心没有空碟');
  }
  return SPOTS.map(p=>({...p,kind:kinds[p.id],base:p.pts,pts:p.pts*(p.id===special?2:1),special:p.id===special}));
}

export class Snacks {
  constructor(g) {
    this.items = deal(g.seed).map(p => ({...p,y:surface(g.world,p.x,p.z),st:'table',t:0,cat:null,bank:-1}));
    this.banks = BANKS.map(b => ({...b,t:99,ids:[]}));
    this.gold = 0; this.lastThrow = -10; this.combo = 0;
    this.bag = []; this.mask = this.score = this.steals = this.throws = this.saves = 0;
    this.target = this.dock = -1; this.action = null; g.m.load = 0;
  }
  // 独立返程只给件数，用这局前三样互不重复的点心代替去程实物。
  // 背包仍驱动画面，跑跳按空背算，过锅时不必扔光才能跳上浮块。
  arm(g, bag) {
    this.armed=true;
    this.banks.length=0;
    // 连跑沿用背上实际的点心，保留堆叠顺序，最后拿的一件先扔。
    const ids=Array.isArray(bag) ? bag : this.items.slice(0,clamp(bag|0,0,3)).map(p=>p.id);
    // 借桌上退场的一碟做踏脚笼的补给。它不计入拉绸时封好的菜单。
    this.bag=ids.slice();
    this.refill=this.items.find(p=>p.st==='table' && !ids.includes(p.id) && !p.special && p.kind===1)
      || this.items.find(p=>p.st==='table' && !ids.includes(p.id))
      || this.items.find(p=>!ids.includes(p.id));
    this.target=this.dock=-1; this.action=null;
    for (const p of this.items) {
      if (ids.includes(p.id)) { p.st='back'; p.t=1; }
      else p.st='eaten';
    }
    Object.assign(this.refill,{x:FOOT.x,y:FOOT.y1,z:FOOT.z,plat:-1,st:'table',cat:null,t:0});
    g.m.load=0;
  }
  fire(g, press) {
    if (press && this.bag.length) this.launch(g,this.items[this.bag.pop()],false,this.bag.length);
    const p=this.refill, m=g.m;
    if (!g.haul.picked && this.bag.length<3 && m.y>p.y-.27 && m.y<p.y+1 &&
        Math.hypot(m.x-p.x,m.z-p.z)<.67) {
      this.bag.push(p.id); state(p,'back');
      g.haul.picked=1;
      g.ev('steal');
    }
    this.action=this.bag.length ? 'throw' : null;
  }
  tick(g, dt) {
    for (const b of this.banks) b.t += dt;
    for (const p of this.items) {
      p.t += dt;
      if (p.st==='bank'||p.st==='eaten'||p.st==='back') continue;
      if (p.plat>=0) {
        const w=g.world;
        const h=surface(w,p.aimX??p.x,p.aimZ??p.z);
        if (p.st==='table') p.y=h;
        else p.aimY=h;
      }
      if (p.st==='table') continue;
      if (p.st==='flight'||p.st==='spill') {
        const fly=p.st==='flight', t=Math.min(1,p.t/(fly ? .60:.40));
        p.x=p.x0+(p.aimX-p.x0)*t; p.z=p.z0+(p.aimZ-p.z0)*t;
        p.y=p.y0+(p.aimY-p.y0)*t+p.arc*t*(1-t);
        if (t===1) state(p,fly?'bait':'loose');
      } else {
        const k=p.t<.26?p.t/.26:(p.t-.26)/.14;
        p.y=p.aimY+(k<1?(p.t<.26 ? .26:.085)*4*k*(1-k):0);
        if (p.st==='bait' && !p.cat) {
          // 返程出手只判这一次。两只都已举爪，落地的菜不能再引走下一轮。
          if (this.armed) { if (p.t>=.42) state(p,'eaten'); }
          else if (p.t>=10 || g.win) state(p,'eaten');
          else if (!g.over) bait(g,p);
        }
      }
    }
  }
  basket(m) {
    return this.bag.length && m.y < .45 && this.banks.find(b=>Math.hypot(m.x-b.x,m.z-b.z)<1.55);
  }
  scan(g) {
    const m=g.m;
    this.target=this.dock=-1;
    const b=this.basket(m);
    if (b) { this.dock=b.id; return 'bank'; }
    if (m.cup) return null;
    if (this.bag.length<3) {
      // 迎着碟子跑，留约 0.1 秒提前量。转身跑开时立刻能扔。
      let best=1.35;
      for (const p of this.items) {
        if ((p.st!=='table'&&p.st!=='loose')||Math.abs(m.z-p.z)>best||Math.abs(m.y-p.y)>.72) continue;
        const d=Math.hypot(m.x-p.x,m.z-p.z);
        const reach = .97 + Math.max(0, (m.vx*(p.x-m.x)+m.vz*(p.z-m.z))/Math.max(.01,d))*.1;
        if (d<best && d<reach && g.world.see(m.x,m.y+.4,m.z,p.x,p.y+.24,p.z,.12)) { best=d;this.target=p.id; }
      }
      if (this.target>=0) return 'steal';
    }
    return this.bag.length?'throw':null;
  }
  settle(g,b) {
    if (this.armed) return;
    const ids=this.bag.splice(0);
    for (const id of ids) {
      const p=this.items[id]; state(p,'bank'); p.bank=b?.id??-1;
      this.score+=p.pts; this.mask|=1<<p.kind;
      if (p.special) this.gold |= 1<<p.kind;
    }
    g.m.load=0;
    if (b) {
      b.ids=ids; b.t=0; this.saves++; g.ev('bank');
      if (ids.length===3 && g.hits>0) { g.hits--;g.ev('heal'); }
    } else {
      for(const c of g.cats) c.finishBait();
    }
  }
  launch(g,p,spill,i=0) {
    const m=g.m, over=g.world.over(m.x,m.z)-m.y;
    const low=!spill && over>.34 && over<1.55;
    p.x0=m.x; p.z0=m.z; p.y0=low ? m.y+.34 : Math.max(.4,m.y+.64+.24*i);
    if (!spill) Object.assign(p,toss(g,p.y0,low));
    else {
      const a=m.yaw+(i-1)*1.92;
      const x=clamp(m.x-Math.sin(a)*.73,-6.62,6.62), z=clamp(m.z-Math.cos(a)*.73,-39.5,39.5);
      Object.assign(p,spillPoint(g,x,z,a));
      p.arc=2.1;
      for(let j=2;j<=22;j++){
        const t=j/24, X=p.x0+(p.aimX-p.x0)*t, Z=p.z0+(p.aimZ-p.z0)*t;
        const h=surface(g.world,X,Z), base=p.y0+(p.aimY-p.y0)*t;
        p.arc=Math.min(4,Math.max(p.arc,(h+.06-base)/(t*(1-t))));
      }
    }
    p.x=p.x0; p.y=p.y0; p.z=p.z0;
    state(p,spill?'spill':'flight');
    if (!spill) {
      p.combo=this.combo=g.t-this.lastThrow<4 ? Math.min(2,this.combo+1) : 0;
      p.thrownAt=this.lastThrow=g.t; this.throws++; g.ev('throw'); bait(g,p);
    }
  }
  spill(g,keep=0) {
    if (this.armed || this.bag.length<=keep) return;
    this.bag.splice(keep).forEach((id,i)=>this.launch(g,this.items[id],true,i+keep));
    g.m.load=this.bag.length;g.ev('spill');
  }
  byCup(g) {
    // 刚摘杯时杯就在脚下。先让人捡回被挤出去的点心，别让 E 反复扣杯。
    return this.scan(g)==='steal' && this.items[this.target].st==='loose';
  }
  use(g,press) {
    const a=this.action=this.scan(g);
    if (!press||!a) return;
    if (a==='bank') this.settle(g,this.banks[this.dock]);
    if (a==='steal') {
      const p=this.items[this.target]; this.bag.push(p.id); state(p,'back');
      this.steals++;g.ev('steal');
    }
    if (a==='throw') this.launch(g,this.items[this.bag.pop()],false,this.bag.length);
    g.m.load=this.bag.length;this.action=this.scan(g);
  }
  hash() {
    return [this.mask,this.gold,this.score,this.bag.join('.'),this.items.map(p=>p.st[0]+p.st[1]+(p.cat||'')).join('')].join('|');
  }
}
