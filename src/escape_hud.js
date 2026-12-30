// 返程和长桌分开记。上方只留剩余路程，点心数沿用左上角的小碟子。
export function makeReturnHUD(touching = () => false) {
  const root=document.createElement('div'), ui=document.getElementById('fui'), tally=ui?.querySelector('.tally');
  root.innerHTML=`<style>
    #fui.returning .saved{display:none}
    #homeward{position:fixed;inset:0;z-index:24;color:#ffe09a;pointer-events:none;font:700 clamp(15px,1.4vw,21px)/1.2 Georgia,serif}
    #homeward[hidden],#homeward [hidden]{display:none!important}
    #homeward .route{position:absolute;left:50%;top:max(3vh,env(safe-area-inset-top));transform:translateX(-50%);background:#2b100be0;border:1px solid #b68041;border-radius:20px;padding:.36em .92em;white-space:nowrap;font-size:.84em}
    #homeward .route i{font-size:.8em;font-weight:500}
    #homeward .route b{font-variant-numeric:tabular-nums}
    #homeward .route{transition:opacity .18s} body:has(#fui .fail.on) #homeward .route:not(.pull){opacity:0} /* 红印在的时候让开，不叠字 */
    #homeward .pull{top:81%;padding:.55em 1.2em;font-size:1.08em;border-color:#ffcc70}
    @media(max-width:640px) and (orientation:portrait){#homeward .route:not(.pull){left:auto;right:calc(56px + max(3vw,env(safe-area-inset-right)));transform:none;font-size:13px;padding:.42em .62em}}
    #homeward .cue{position:absolute;left:50%;top:max(17vh,calc(env(safe-area-inset-top) + 92px));transform:translate(-50%,-.5em);background:#2b100be8;border:1px solid #ffcc70;border-radius:.3em;padding:.5em 1.1em;white-space:nowrap;font-size:1.22em;opacity:0;transition:opacity .25s,transform .25s}
    #homeward .cue.on{opacity:1;transform:translate(-50%,0)}
    #homeward .cue i{font-size:.8em;font-weight:500}
    #fui .noise .ask{opacity:0;transition:opacity .15s}
    #fui.ask .noise{opacity:1;background:rgba(30,20,48,.80);box-shadow:0 0 0 1.5px #b9a6ff inset}
    #fui.ask .noise .hd{fill:#cfc4f2}
    #fui.ask .noise .op,#fui.ask .noise .sh{opacity:0}
    #fui.ask .noise .ask{opacity:1}
    #fui.ask .noise .bar{margin-top:-1.35em;height:1.35em;min-width:6.6em}
    #fui.ask .noise .bar::after{content:'跟丢了 Lost you';position:absolute;top:105%;white-space:nowrap;font-size:max(.94em,11px);font-weight:600}
    #fui.ask.nosy .noise .bar::after{content:'闻 Sniff'}
    #fui.ask.nosy .noise svg{animation:fuishk .3s linear infinite}
  </style><div class="route"></div><div class="cue" role="status"></div>`;
  root.id='homeward';root.hidden=true;
  document.body.append(root);
  const title=root.querySelector('.route');
  const cue=root.querySelector('.cue'), ear=ui?.querySelector('.noise .ear'), stamp=ui?.querySelector('.fail');
  // 跟丢了：猫的图标换成问号
  ear?.insertAdjacentHTML('beforeend','<text class="ask" x="16" y="25.4" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="14.5" fill="#2a1712">?</text>');
  let told=null, upto=0;
  const hunt=(g,play)=>{
    const H=play && g.haul?.hunt, lost=H?.mode==='search', seen=lost && g.cats.some(c=>c.sus>.3);
    ui?.classList.toggle('ask',!!lost && !seen);
    ui?.classList.toggle('nosy',!!lost && g.cats.some(c=>c.sniffing));
    // 第一次被追，说一次
    const busy=stamp?.classList.contains('on'); // 掉命的红印还在，先不说
    if (H && !told && !busy && H.mode==='chase' && g.t-g.haul.start>.5) { // 猫还晕着就先说，赶在第一爪前头
      told=g; upto=g.t+3.8; cue.innerHTML='躲到碗后面 <i>Hide behind a bowl</i>';
    }
    if (lost) upto=Math.min(upto,g.t+.4); // 已经躲掉了，这句话就收起来
    cue.classList.toggle('on',!!H && !busy && told===g && g.t<upto);
  };
  let key='';
  return (g,mode)=>{
    ui?.classList.toggle('returning',!!g.escape);
    if (!g.escape) { root.hidden=true; hunt(g,false); return; }
    const play=mode==='play' && !g.win && !g.over && !g.finish;
    root.hidden=!play; hunt(g,play);
    if(root.hidden)return;
    const left=g.snacks.bag.length,meters=Math.max(1,Math.ceil(100*(1-g.progress)));
    const pad=touching() || ui?.classList.contains('touch');
    const tag=[!!g.haul,meters,left,pad].join(':');
    if(tag===key)return;
    key=tag;
    if(tally){
      const help=left && g.haul ? (pad ? ' · 扔 Throw' : ' · E 扔 Throw') : '';
      tally.lastChild.textContent='×'+left+help;
      tally.setAttribute('aria-label','点心 '+left+' · Snacks');
    }
    title.classList.toggle('pull',!g.haul);
    title.innerHTML=g.haul?'回家 <i>Home</i> <b>'+(100-meters)+'%</b>':
      (pad?'扯布 <i>Pull</i>':'E · 扯布 <i>Pull the cloth</i>');
  };
}
