// 转盘近镜。猫和镜头在同一逻辑步读同一只表，不另改游戏钟，也不影响能否看见老鼠。
const shots = new WeakMap();
const smooth = n => {
  const t = Math.min(1, Math.max(0, n));
  return t * t * (3 - 2 * t);
};

export function cupShot(g) {
  const tray = g?.tray, m = g?.m;
  if (!tray || g.over || g.win || g.escape) return null;
  let shot = shots.get(tray);
  if (shot && shot.backs !== g.backs) shot = null;
  if (shot?.done || shot && shot.n === g.n) return shot;
  if (!shot && !tray.ride) return null;
  const c = g.cats.find(c => c.side > 0);
  const watching = tray.ride > 0 && m.cup && !g.pk && !tray.push && c?.cupWatch?.seen;
  // 这一眼剩得够演完，才推近。
  if (!shot && watching && c.cupWatch.left >= 1.15 && tray.ride > .65 && m.x > 2.26 && m.z < -32.02 &&
      Math.abs(m.z - c.z - c.dir * 1.2) < 2.35) {
    shot = { start: g.t, backs: g.backs };
    shots.set(tray, shot);
  }
  if (!shot) return null;
  shot.n = g.n;
  const t = g.t - shot.start;
  if (!watching && shot.release == null) {
    shot.release = g.t;
    shot.out = shot.weight;
    shot.back = shot.inspect;
    shot.breath = shot.sniff;
  }
  if (shot.release != null) {
    // 一按就撤。回程从当前构图接上，即使在压低的头几帧打断也不会先往前冲一下。
    const left = 1 - smooth((g.t - shot.release) / .17);
    shot.weight = shot.out * left;
    shot.inspect = shot.back * left;
    shot.sniff = shot.breath * left;
    shot.done = !left;
  } else {
    shot.x = m.x;
    shot.z = m.z;
    shot.weight = smooth(t / .39) * (1 - smooth((t - .84) / .36));
    shot.inspect = smooth((t - .06) / .62) * (1 - smooth((t - .82) / .38));
    shot.sniff = smooth((t - .63) / .09) * (1 - smooth((t - .74) / .11));
    shot.done = t >= 1.2;
  }
  return shot;
}
