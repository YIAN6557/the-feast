import { makeTaste } from './taste.js';
// 逻辑只在 Game.step 里走。暂停、自由镜头、留图和同一帧反复 draw 都不推进动画。
import { makeSnacks } from './view_snacks.js';
import { makeBaskets } from './view_baskets.js';

export function makeLoot(ctx) {
  // 篮子接走原来的那一份点心，后画。
  const food = makeSnacks(ctx), baskets = makeBaskets(ctx);
  let game = null, last = 0;
  return {
    taste: makeTaste(ctx),
    pose(g, mode, still) {
      const show = still || mode === 'play' || mode === 'pause' || mode === 'won' || mode === 'over';
      ctx.cam.userData.tasting = show && g.cats.some(c => c.bait);
      food.visible = baskets.visible = show;
      if (!show) return;
      const dt = g === game ? Math.min(.1, Math.max(0, g.t - last)) : 0;
      game = g; last = g.t;
      food.update(g, dt);
      baskets.update(g, dt);
    },
    hud(g, mask, dt) {
      ctx.ui.feast?.(g, mask, dt);
    }
  };
}
