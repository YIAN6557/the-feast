// 三条命用完以后那张牌子上的小提示。只有字和挑法，不碰页面：node 里也能直接用。
//   pick(deaths, seen) → { id, zh, en }
// deaths：这一局三条命怎么掉的（game.js 的 g.deaths），从最后一条往前找。seen：最近几局说过的 id，不重复。都说过了，就从总表里接着往下轮。
// 每句中文不超过 16 个字，英文不超过 9 个词，只说一个小方法，都是游戏里真有的规矩。
export const HINTS = {
  steal: ['金碟里的点心，可以偷走', 'Steal snacks from the golden plates.'],
  toss: ['猫一抬头，就扔点心引开它', 'When a cat looks up, toss a snack.'],
  scent: ['背的点心越多，猫越容易闻到', 'More snacks make you easier to smell.'],
  bank: ['一次存三份点心，能补一条命', 'Bank three snacks together to regain a life.'],
  dish: ['别弄响杯子和碗碟，猫听得见', 'Don’t rattle the dishes. Cats hear it.'],
  smell: ['别离猫太近，蹲着它也闻得到', 'Cats smell you up close, even crouched.'],
  bowl: ['猫抬头了，就躲到碗后面', 'When a cat looks up, hide behind a bowl.'],
  run: ['别一直跑，脚步声会招来猫', 'Don’t keep running. Footsteps bring the cats.'],
  far: ['离猫远的时候，蹲下才躲得过', 'Crouching only hides you far from cats.'],
  turn: ['爪子落下来时，拐个弯跑', 'When the paw comes down, run and turn.'],
  ears: ['猫站住竖起耳朵，赶紧找地方躲', 'Cat stops, ears up? Find cover fast.'],
  shake: ['蒸笼盖一晃，就快跑', 'When the steamer lid shakes, run.'],
  burst: ['跑几步就走一走，猫听不见', 'Run in short bursts. Cats won’t hear.'],
  trap: ['老鼠夹可以绕开，也能跳过去', 'Go around mousetraps, or jump over them.'],
  middle: ['桌边离猫最近，往中间走', 'Cats walk the edges. Stay in the middle.'],
  sink: ['锅里的浮块会沉，踩上就跳', 'Food in the hotpot sinks. Keep hopping.'],
  eyes: ['猫睁着眼看过来，就别跑', 'Don’t run while a cat is looking.'],
  around: ['火锅跳不过去，就从旁边绕', 'You can walk around the hotpot too.'],
  ball: ['麻球会追着滚，别停下', 'The sesame ball chases you. Keep moving.'],
  cup: ['顶杯上转盘，松手搭一程', 'Wear the cup. Let the tray take you.'],
  still: ['顶着茶杯时，猫一看就别动', 'In the teacup, freeze when a cat looks.'],
  stay: ['别在一处待太久，猫会找来', 'Don’t stay put too long. Cats come looking.'],
  plate: ['盘子上跑很响，走过去', 'Plates are loud. Walk, don’t run.'],
  under: ['别停在掀开的蒸笼盖底下', 'Never stop under a propped steamer lid.'],
  bang: ['盖子扣下来很响，猫会过来', 'A falling lid is loud. Cats come.'],
  mid: ['跳浮块时，落在正中间', 'Land in the middle of floating food.'],
  soup: ['红汤碰不得，踩着浮块过去', 'Stay out of the soup. Hop the food.'],
  stick: ['筷子桥上别跑，会晃', 'Don’t run on the chopsticks. They wobble.'],
  rice: ['在米饭上跑，猫听不见', 'Running on rice makes no sound.'],
  edge: ['别贴着桌边走', 'Stay away from the table edge.'],
  leap: ['离桌边近，就别跳', 'Don’t jump near the table edge.'],
};
// 掉命的原因（game.js 的 why()）→ 说哪几句，先说最对得上的
export const FOR = {
  run: ['run', 'burst', 'rice', 'eyes'], china: ['plate', 'dish', 'burst', 'run'], clink: ['dish', 'plate', 'smell', 'ears'], nose: ['middle', 'scent', 'smell', 'edge'], camp: ['stay', 'bowl', 'ears', 'far'], lid: ['bang', 'shake', 'ears', 'bowl'],
  smell: ['smell', 'scent', 'far', 'bowl'], light: ['far', 'bowl', 'ears', 'smell'], duck: ['bowl', 'ears', 'smell', 'far'], lit: ['toss', 'bowl', 'far', 'steal'], seenrun: ['eyes', 'toss', 'bowl', 'run'], twice: ['turn', 'toss', 'steal', 'smell'],
  cup: ['still', 'cup'], bare: ['cup', 'still', 'eyes'],
  sank: ['sink', 'around', 'mid', 'stick'], missed: ['mid', 'around', 'sink', 'stick'], offplat: ['mid', 'sink', 'around', 'stick'], wade: ['soup', 'stick', 'around', 'sink'], lidstop: ['under', 'shake', 'bang'], lidslow: ['shake', 'under', 'bang'],
  trap: ['trap', 'bank', 'steal'], ball: ['ball', 'rice', 'bank'], falljump: ['leap', 'edge', 'middle'], fall: ['edge', 'middle', 'leap'],
};
const KIND = { cat: 'lit', trap: 'trap', basket: 'lidslow', soup: 'wade', ball: 'ball', fall: 'fall' }; // 不认识的原因，按死法说
export function pick(deaths = [], seen = []) {
  const ids = Object.keys(HINTS), give = id => ({ id, zh: HINTS[id][0], en: HINTS[id][1] });
  const L = deaths.map(({ kind, why }) => FOR[why] || FOR[KIND[kind]] || []).reverse();
  // 先看每条命最对得上的那一句（最后一条命在前），都说过了再看第二句
  for (let r = 0; r < 4; r++) for (const l of L) if (l[r] && !seen.includes(l[r])) return give(l[r]);
  const at = ids.indexOf(seen[seen.length - 1]);
  for (let i = 1; i <= ids.length; i++) { const id = ids[(at + i) % ids.length]; if (!seen.includes(id)) return give(id); }
  return give(ids[0]);
}
