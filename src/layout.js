// 关卡数据：桌上每样东西在哪、多大、朝哪；路、陷阱、猫的巡逻、起点终点。只有数学，不碰 three.js。
// 单位：1 = 10 厘米。往前走是 -z。改了这个文件，要重跑 tools/bake.mjs（高度图跟着它走）。
import { rng, hash32 } from './rng.js';
export const TABLE = { x: 7, z: 40, benchY: -4.6, floorY: -7.5 };
export const START = { x: -3.35, z: 37, yaw: 0 }; // 起点偏左：从这里看过去，桃塔、火锅烟囱、米饭山排开，不叠在一起
export const GOAL = { x: 0, z: -37.2, r: 0.66, h: 3.5, dish: 1.5, grab: 1.6, pile: 4.3 }; // 高脚盘：底座半径、盘子多高、盘子半径、多近能拉绸带；pile：盘子上的寿桃塔多高，大桃子坐在塔尖上（离桌面 h + pile）
export const PEACH = { s: 2.2 };
export const CAM_TITLE = { p: [-4.85, 1.15, 39.95], l: [-2.65, 1.35, 26.9], fov: 46 }; // 开场最后一帧、开始页的机位
// 竖屏很窄，横屏的机位里老鼠在画面外：换到老鼠背后，老鼠、长桌、桃塔上下排成一条
export const titleCam = aspect => aspect < 1 ? { p: [-3.55, 1.75, 41.3], l: [-3.3, -0.15, 27.3], fov: 46 } : CAM_TITLE;
export const TITLE_CAT = { z: 30.2, look: 0.33 }; // 开始页：橘猫趴在左边桌沿，两只眼睛露在桌面上
export const SECTIONS = [
  { z0: 40, z1: 24, zh: '茶杯巷', en: 'Teacup Lane' }, { z0: 24, z1: 8, zh: '蒸笼街', en: 'Steamer Street' }, { z0: 8, z1: -5, zh: '火锅火山', en: 'Hotpot Volcano' },
  { z0: -5, z1: -18, zh: '米饭雪山', en: 'Rice Mountain' }, { z0: -18, z1: -40, zh: '最后一桌', en: 'The Last Table' },
];
export const sectionAt = z => { for (let i = 0; i < 5; i++) if (z > SECTIONS[i].z1) return i; return 4; };
export const LANE = 5.45; // |x| 比它大就是桌边的空道

// 大件
export const POT = { x: 0, z: 1.5, R: 5.4, lip: 0.4, H: 1.2, broth: 1.0, chim: { r0: 1.15, r1: 0.62, h: 2.15 } };
export const RICE = { x: 2.2, z: -9.4, R: 3.4, H: 1.4, mr: 3.2, base: 1.08, top: 2.05 };
export const FOREST = { x: 0, z: -22.0, R: 2.95, flat: 0.3 };
// 米饭有多高（画面、高度图、米粒都用这一条）
export function riceY(x, z) { const d = Math.hypot(x, z), t = Math.min(1, d / RICE.mr), b = 0.07 * Math.sin(x * 2.3 + 1) * Math.cos(z * 2.1) + 0.04 * Math.sin(x * 4.9 + z * 4.1); return RICE.top * (1 - t * t) * (0.82 + 0.18 * (1 - t)) + b * (1 - t); }

// 桌沿上的挡路菜：每一关两边各至少一处，贴着桌沿跑到这里过不去，要往里绕。k 哪样菜（见 build 里的 EDGE_DISH），x、z、r。猫不会停在它们正上方抬头
export const EDGE = [
  { k: 'cup', x: -6.18, z: 26.3, r: 0.8 }, { k: 'cup', x: 6.18, z: 28.4, r: 0.8 },
  { k: 'steam', x: -6.1, z: 12.6, r: 0.75, more: 0.5 }, { k: 'steam', x: 6.1, z: 19.0, r: 0.75 },
  { k: 'red', x: -6.18, z: -2.3, r: 0.8 }, { k: 'steam', x: 6.05, z: 5.7, r: 0.86 },
  { k: 'rice', x: -6.18, z: -11.0, r: 0.8 }, { k: 'steam', x: 6.08, z: -6.7, r: 0.84 }, { k: 'rice', x: 6.18, z: -13.9, r: 0.8 },
  { k: 'steam', x: -6.1, z: -22.0, r: 0.75 }, { k: 'steam', x: 6.1, z: -20.6, r: 0.75 }, { k: 'cup', x: -6.18, z: -28.6, r: 0.8 }, { k: 'cup', x: 6.18, z: -28.6, r: 0.8 },
];

// 堵直路：这几处的矮碟子换成高的（任何一条直路都不超过 14 个单位，开头那段除外）。位置要和自动摆出来的对得上，由检查脚本挑
export const TALLER = [[-4.81,-22.763],[4.798,-23.291],[0.28,26.17],[-3.509,7.27],[4.788,-12.536],[-4.823,-7.808],[2.019,28.408],[-0.552,-13.189],[4.969,-2.37],[4.51,10.352],[-5.126,23.245],[-4.409,25.478],[4.428,7.721],[4.875,-21.676],[2.608,-24.26],[-2.607,-24.384],[-4.796,35.643],[4.438,-3.571],[-5.196,4.854],[-4.325,10.235],[5.114,-19.659],[-4.961,13.337],[-0.057,25.406],[5.266,-27.777],
  /* 高烛台换成真的弯臂以后底下能走，补一处 */ [-5.095,-16.23]];

// 自动摆出来以后再挪一点的：两样东西中间的缝正好和老鼠一样宽，走进去会卡。x、z 原来在哪，再加挪多少
export const NUDGE = [[-5.022, 21.751, -0.045, -0.04], [3.069, 33.056, 0.05, 0.02]];

// 陷阱
export const SNAPS = [{ x: -0.36, z: 20.4, yaw: 0.12 }, { x: 3.32, z: 16.9, yaw: -0.1 }, { x: 0.36, z: 10.5, yaw: -0.1 }, { x: -0.5, z: -26.7, yaw: 0.06 }, { x: 6.1, z: 3.4, yaw: 0.05 }, { x: -6.1, z: 3.4, yaw: -0.05 }]; // 老鼠夹：0.86 宽、1.5 长，扳机在靠 +z 的一头
export const LIDS = [{ x: 0, z: 18.1, R: 1.0, side: -1 }, { x: 0, z: 13.0, R: 1.0, side: 1 }]; // 蒸笼盖：side 那一边被筷子撑起来，沿着 z 从底下穿过去
export const BRIDGE = { a: [0.15, 1.08, -2.1], b: [1.72, 1.98, -7.1], r0: 0.075, r1: 0.105, gap: 0.15, L: 7.2 }; // 从汤里搭到米饭上的一双筷子
export const STEP = [{ x: 0, z: 8.0, r: 0.78, h: 0.56 }, { x: -0.95, z: -5.75, r: 0.72, h: 0.6 }]; // 垫脚的小蒸笼：上锅沿、上饭碗
export const BALL = { r: 0.8, x: 3.05, z: -8.35, stuck: -16.1, rail: [[3.05, -8.35], [2.75, -9.5], [2.3, -11.2], [2.0, -12.9], [1.5, -14.0], [0.7, -15.2], [0, -16.1]] };
export const GAP = { z: -16.9, r: 1.4, half: 0.64 }; // 两只大碗，中间的缝麻球过不去
export const CUP = { x: 0.95, z: -28.75, r: 0.42, h: 0.62 };
export const BARE = -29.4; // 从这里往前是空桌布
// 红汤里能踩的：k 哪样、放哪、多大、露出汤面多高
export const PLATS = [
  ['tofu', 0.72, 5.62, 1.15, 20, 0.2], ['lotus', 2.05, 4.55, 1.5, 0, 0.17], ['mushroom', 3.05, 2.98, 1.45, 30, 0.27], ['lotus', 2.95, 1.15, 1.45, 70, 0.17], ['tofu', 2.05, -0.55, 1.2, -15, 0.2], ['lotus', 0.72, -1.5, 1.45, 130, 0.17],
  ['lotus', -0.95, 5.4, 1.4, 200, 0.17], ['tofu', -2.3, 4.5, 1.15, 64, 0.2], ['mushroom', -3.15, 2.95, 1.42, 150, 0.27], ['tofu', -3.2, 1.2, 1.15, 40, 0.2], ['lotus', -2.45, -0.38, 1.45, 20, 0.17], ['mushroom', -1.1, -1.48, 1.4, 100, 0.27],
  ['mushroom', 4.4, 0.0, 1.15, 260, 0.25], ['tofu', -4.5, 2.1, 0.8, 10, 0.2], ['lotus', 4.25, 3.9, 1.1, 33, 0.16], ['mushroom', -4.15, -0.9, 1.1, 80, 0.25], ['tofu', 1.7, -3.1, 0.85, 70, 0.2], ['lotus', -2.5, -2.95, 1.1, 10, 0.16],
].map(([k, x, z, s, yaw, up]) => ({ k, x, z, s, yaw, up }));
// 西兰花林：x、z、大小
export const TREES = [[0.1, -22.2, 2.5], [-1.5, -21.25, 2.1], [1.55, -21.15, 2.2], [-1.65, -22.95, 2.2], [1.75, -22.9, 2.1], [-0.2, -20.25, 1.65], [0.25, -23.95, 1.9], [-2.45, -22.1, 1.5], [2.5, -22.0, 1.6], [-0.8, -21.0, 1.35], [0.85, -20.55, 1.4], [0.8, -22.95, 1.35], [-0.78, -23.1, 1.3], [-2.55, -20.75, 1.2], [2.6, -23.3, 1.25], [1.4, -24.05, 1.2], [-1.45, -24.1, 1.2]];

// 蜡烛：沿路摆，照亮路，也提示往哪走；每个陷阱旁边都有一处。x、z 在桌面哪里；y 底座放的高度；h 火苗中心离底座多高（火苗在 y + h）
// kind：stick 一根蜡烛的烛台；tree 七根蜡烛的高烛台（中间一根高，六根矮的围一圈）。yaw 朝哪：每座不一样，弯臂不插进旁边的高东西里
// 谁画：铜座和蜡身在 stage.js（进高度图，会挡路）；火苗、光、影子晃归 hall.js
export const CANDLES = [
  // 茶杯巷：直路左边一根（开始页里在远处，不挡猫、不贴字），岔口一根，右边路口一座，两条路各一根，汇合、出口
  [-4.9, 31.35], [-1.2, 36.55], [3.95, 35.15, 1], [-1.2, 33.3], [3.0, 30.7], [-0.1, 29.55], [2.35, 25.6, 1],
  // 蒸笼街：第一个夹子、两个盖子旁边，两条后巷，入口
  [3.12, 23.58, 1, 5, [3.25, 23.4]], [-1.06, 19.1], [1.06, 16.55], [1.12, 12.6], [4.06, 16.95], [-5.55, 11.9],
  // 火锅：垫脚的蒸笼两边，四角，两条窄路外沿
  [1.25, 7.66], [-1.25, 7.66], [3.95, 6.95, 1], [-4.9, 6.6, 1], [6.72, 4.7], [-6.72, 4.7], [-4.6, -3.88, 1],
  // 米饭：垫脚的蒸笼旁、米饭左边、麻球追的路右边（左边留给镜头）、两只大碗外面
  [-2.15, -5.78], [-1.75, -7.9], [3.36, -13.55], [2.75, -15.2], [-4.9, -17.2, 1], [4.7, -16.9, 1],
  // 最后一桌：西兰花林两边、夹子旁、茶杯旁；空桌布上没有，尽头桃塔两边各一座
  [4.75, -20.3, 1], [-4.75, -20.3, 1], [-1.05, -28.5], [1.9, -29.05], [3.9, -36.9, 1], [-3.9, -36.9, 1],
].map(([x, z, tree, yaw, was], i) => ({ x, z, y: 0, kind: tree ? 'tree' : 'stick', h: tree ? 2.6 : 1.25, yaw: (yaw ?? (tree ? i * 17 % 60 : i * 137 % 360)) * Math.PI / 180, was: was || [x, z] })); // was：摆菜时给它留空的位置。后来挪过的，留空还按原来的算，别的菜就不会跟着换地方
// 烛台的模型（assets 里的，总高 1 = 烛芯顶）：v 竖着、w 横着放大多少（底座正好是上面占地的大小）；wicks 每根烛芯在模型里的位置，照抄 assets/manifest.json，stage.js 会对一遍
export const CANDLE_SHAPE = {
  stick: { model: 'candle1', v: 1.2, w: 1, wicks: [[0.007, 1, -0.003]] },
  tree: { model: 'candle5', v: 2.55, w: 2.04, wicks: [[0.003, 1, 0], [0.3367, 0.7993, 0.0027], [0.1648, 0.7999, 0.291], [-0.166, 0.7993, -0.2929], [0.1696, 0.7999, -0.2882], [-0.1707, 0.7993, 0.2902], [-0.3344, 0.7999, -0.0028]] },
};
// 一处蜡烛有几朵火苗、各在哪：[[x, y, z], …]
export const flames = c => { const { v, w, wicks } = CANDLE_SHAPE[c.kind], n = Math.sin(c.yaw), k = Math.cos(c.yaw); return wicks.map(([x, y, z]) => [c.x + (x * k + z * n) * w, c.y + c.h - (1 - y) * v, c.z + (z * k - x * n) * w]); };

// 路：一条一条的折线，w 是半宽，main 是主路。摆菜的时候不许压到路上
export const PATHS = [
  { w: 0.66, main: 1, p: [[-3.35, 38.6], [-3.35, 24.7]] }, // 茶杯巷直路：从起点一直按着往前就能走出第一关；尽头是一摞蒸笼，要拐弯
  { w: 0.55, main: 1, p: [[-3.35, 28.3], [-0.3, 28.3], [1.6, 26.6], [0.9, 24.6], [0, 23]] }, // 从直路拐进去，和右绕会合
  { w: 0.55, main: 1, p: [[-3.3, 36.4], [-1.2, 35.3], [1.3, 34.3], [2.05, 32.6], [2.05, 30.6], [-0.3, 28.3]] }, // 右绕
  { w: 0.84, main: 1, p: [[0, 23.4], [0, 8.6]] }, // 蒸笼街
  { w: 0.5, p: [[0, 21.9], [3.32, 21.8], [3.32, 11.3], [0, 11.3]] }, { w: 0.5, p: [[0, 21.9], [-1.9, 21.5], [-3.32, 21.35], [-3.32, 11.3], [0, 11.3]] }, { w: 0.45, p: [[-3.32, 15.6], [3.32, 15.6]] }, // 楼后面的小巷
  { w: 0.55, p: [[-6, 8.7], [6, 8.7]] }, { w: 0.5, p: [[-6, -4.95], [6, -4.95]] },
  { w: 1.05, main: 1, p: [[2.05, -12.6], [2.0, -13.2], [1.5, -14.1], [0.7, -15.3], [0, -16.4]] }, { w: 0.55, main: 1, p: [[0, -16.4], [0, -18.6]] }, // 麻球追你的那条
  { w: 0.5, p: [[-6, -18.7], [6, -18.7]] }, { w: 0.48, main: 1, p: [[-3.6, -18.8], [-3.5, -20.7], [-3.02, -21.9], [-3.6, -23.1], [-3.6, -25.2]] }, { w: 0.48, main: 1, p: [[3.6, -18.8], [3.5, -20.7], [3.02, -21.9], [3.6, -23.1], [3.6, -25.2]] }, { w: 0.5, p: [[-6, -25.4], [6, -25.4]] },
  { w: 0.7, main: 1, p: [[0, -25.2], [0, -30]] },
  { w: 0.42, p: [[-6, 34.2], [-2.3, 34.2]] }, { w: 0.42, p: [[2.0, 32.0], [6, 31.8]] }, { w: 0.42, p: [[-6, 28.5], [-0.4, 28.3]] }, { w: 0.42, p: [[0.9, 24.6], [6, 24.7]] }, { w: 0.42, p: [[0.9, 24.6], [-6, 24.7]] }, { w: 0.42, p: [[-6, 17.6], [-3.32, 17.6]] }, { w: 0.42, p: [[6, 13.6], [3.32, 13.6]] },
  // 绕过桌沿挡路菜的小弯
  { w: 0.42, p: [[-6.2, 0.2], [-5.0, -1.6], [-4.95, -3.0], [-6.2, -4.6]] }, { w: 0.42, p: [[6.2, 8.2], [4.85, 6.7], [4.8, 5.0], [6.2, 4.3]] }, { w: 0.42, p: [[-6.2, -9.4], [-4.95, -10.3], [-4.95, -11.7], [-6.2, -12.7]] }, { w: 0.42, p: [[6.2, -5.0], [4.7, -5.6], [4.7, -7.0], [6.2, -8.4]] },
];
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
export const pathGap = (x, z) => { let m = 9; for (const { w, p } of PATHS) for (let i = 1; i < p.length; i++) m = Math.min(m, segD(x, z, p[i - 1], p[i]) - w); return m; };
export const mainGap = (x, z) => { let m = 9; for (const { main, p } of PATHS) if (main) for (let i = 1; i < p.length; i++) m = Math.min(m, segD(x, z, p[i - 1], p[i])); return m; }; // 离主路中线多远
export const BIG_GAP = 1.5; // 高的大东西（茶壶、南瓜、糖葫芦、凤凰）的边，离主路中线至少这么远，不然占掉半个画面

// ———— 摆菜 ————
// vessels：{ t 哪种器皿, x, y, z, r 半径, h 高, yaw, v 花色 }；foods：{ k 哪样菜, x, y, z, s 最长边, yaw, rx, rz }（角度都是弧度）
const D = Math.PI / 180;
function build() {
  const R = rng(20261224), vessels = [], foods = [], circles = [];
  const ves = (t, x, y, z, r, o = {}) => { const v = { t, x, y, z, r, h: 0, yaw: 0, v: 0, ...o }; vessels.push(v); return v; };
  const food = (k, x, y, z, s, yaw = 0, rx = 0, rz = 0) => foods.push({ k, x, y, z, s, yaw, rx, rz });
  // 在盘子自己的坐标里放菜：先转 yaw，再搬到位置上
  const at = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (k, px, y, pz, sz, a = 0, rx = 0, rz = 0) => food(k, x + px * c + pz * s, y, z - px * s + pz * c, sz, a + yaw, rx, rz); };
  const ring = (put, k, n, r, y, s, a0 = 0, face = 0, rx = 0) => { for (let i = 0; i < n; i++) { const t = a0 + i / n * 2 * Math.PI; put(k, Math.sin(t) * r, y, Math.cos(t) * r, s, t + face, rx, 0); } };
  const PF = 0.026, SF = 0.362; // 盘子底多厚（按半径）、蒸笼里面的竹篾多高
  // 茶壶身上的青花只有一面（模型里朝 -z）：三只都摆在第一关，转到朝着刚起步时老鼠背后的镜头
  const potYaw = (x, z) => Math.atan2(-3.35 - x, 37.6 - z) - 170 * Math.PI / 180;
  // 每道菜怎么摆。r 是占地半径
  const DISH = {
    eggtart: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a); ring(p, 'eggtart', 6, r * 0.6, PF * r, r * 0.56); p('eggtart', 0, PF * r, 0, r * 0.56); p('eggtart', 0.05, PF * r + r * 0.2, 0.1, r * 0.54, 1); },
    dumpling: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a); ring(p, 'dumpling', 9, r * 0.62, PF * r, r * 0.52, 0, 0); ring(p, 'dumpling', 4, r * 0.24, PF * r, r * 0.5, 0.3, 1.2); },
    sesameball: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a), s = r * 0.52; ring(p, 'sesameball', 7, r * 0.58, PF * r, s); p('sesameball', 0, PF * r, 0, s); ring(p, 'sesameball', 3, r * 0.29, PF * r + s * 0.66, s, 0.5); p('sesameball', 0, PF * r + s * 1.3, 0, s, 2); },
    springroll: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a), s = r * 1.02, w = s * 0.37; for (const [q, l] of [[-1, 0], [0, 0], [1, 0], [-0.5, 1], [0.5, 1], [0, 2]]) p('springroll', (R() - 0.5) * 0.06, PF * r + l * w * 0.88, q * w, s, (R() - 0.5) * 0.16 + (l === 2 ? Math.PI : 0)); },
    dongpo: (x, z, r, a) => { const h = r * 0.5; ves('bowl', x, 0, z, r, { h, v: 'blue' }); const p = at(x, z, a), s = r * 0.56; ring(p, 'dongpo', 4, r * 0.43, h * 0.36, s, 0.4, 0.4); p('dongpo', 0, h * 0.36 + s * 0.68, 0, s * 1.05, 0.9); },
    prawn: (x, z, r, a) => { ves('plate', x, 0, z, r); ring(at(x, z, a), 'prawn', 7, r * 0.5, PF * r, r * 0.72, 0, 1.4); },
    abalone: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a); ring(p, 'abalone', 6, r * 0.6, PF * r, r * 0.58, 0, 0, -0.12); p('broccoli', 0, PF * r, 0, r * 0.5); },
    zongzi: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a); ring(p, 'zongzi', 4, r * 0.52, PF * r, r * 0.72, 0.4, 0.5); p('zongzi', 0, PF * r + r * 0.34, 0, r * 0.7, 0.2); },
    pumpkin: (x, z, r, a) => food('pumpkin', x, 0, z, r * 2, a),
    pomegranate: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a); ring(p, 'pomegranate', 3, r * 0.45, PF * r, r * 0.86, 0, 0.6); },
    phoenix: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a); p('phoenix', 0, PF * r, 0, Math.min(2.7, r * 1.62)); ring(p, 'lotus', 10, r * 0.72, PF * r, r * 0.34, 0, 0, -0.3); },
    hawthorn: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a), s = r * 1.5; for (let i = 0; i < 5; i++) p('hawthorn', (i - 2) * s * 0.215, PF * r, 0, s, (i - 2) * 0.05); for (let i = 0; i < 3; i++) p('hawthorn', (i - 1) * s * 0.215, PF * r + s * 0.19, 0, s, (i - 1) * 0.05); },
    lotus: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a); ring(p, 'lotus', 9, r * 0.56, PF * r + 0.02, r * 0.62, 0, 0, -0.42); p('lotus', 0, PF * r + 0.1, 0, r * 0.6); },
    tofu: (x, z, r, a) => { ves('plate', x, 0, z, r, { v: 1 }); const p = at(x, z, a), s = r * 0.52; for (const [i, j] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) p('tofu', i * s, PF * r, j * s, s, (R() - 0.5) * 0.3); p('tofu', 0, PF * r + s * 0.8, 0, s, 0.7); },
    mushroom: (x, z, r, a) => { const h = r * 0.55; ves('bowl', x, 0, z, r, { h, v: 'blue' }); const p = at(x, z, a); ring(p, 'mushroom', 6, r * 0.52, h * 0.4, r * 0.55, 0, 0, 0.35); ring(p, 'mushroom', 3, r * 0.2, h * 0.56, r * 0.55, 0.4); },
    crab: (x, z, r, a) => { ves('plate', x, 0, z, r); at(x, z, a)('crab', 0, PF * r, 0, r * 1.6); },
    peachbun: (x, z, r, a) => { ves('plate', x, 0, z, r); const p = at(x, z, a), s = r * 0.6; ring(p, 'peachbun', 5, r * 0.58, PF * r, s); p('peachbun', 0, PF * r + s * 0.5, 0, s, 0.4); },
    lobster: (x, z, r, a) => { ves('oval', x, 0, z, r, { h: 0.66, yaw: a }); at(x, z, a)('lobster', 0, PF * r + 0.02, 0, r * 1.75); },
    fish: (x, z, r, a) => { ves('oval', x, 0, z, r, { h: 0.6, yaw: a, v: 1 }); const p = at(x, z, a); p('fish', 0, PF * r + 0.02, 0, r * 1.6, Math.PI / 2); },
    duck: (x, z, r, a) => { ves('oval', x, 0, z, r, { h: 0.74, yaw: a }); at(x, z, a)('duck', 0, PF * r + 0.02, 0, r * 1.6, Math.PI / 2); },
    basket: k => (x, z, r, a) => { ves('steamer', x, 0, z, r, { h: 0.62 }); const p = at(x, z, a), n = r > 1.05 ? 7 : 5; ring(p, k, n, r * 0.6, SF, r * (n > 5 ? 0.55 : 0.6)); if (n > 5) p(k, 0, SF, 0, r * 0.55, 1); },
    stack: (n, k) => (x, z, r, a) => { let y = 0; for (let i = 0; i < n; i++) { ves('steamer', x + (R() - 0.5) * 0.08, y, z + (R() - 0.5) * 0.08, r * (1 - i * 0.02), { h: 0.62, yaw: R() * 6 }); y += 0.62; } if (k) { const p = at(x, z, a); ring(p, k, 5, r * 0.57, y - 0.62 + SF, r * 0.58); } else ves('lid', x, y, z, r * (1.01 - n * 0.02), { yaw: a }); },
    soup: v => (x, z, r, a) => { const h = r * 0.72; ves('bowl', x, 0, z, r, { h, v: 'qinghua', soup: v }); const p = at(x, z, a), y = h * 0.62; if (v === 'red') { ring(p, 'tofu', 3, r * 0.42, y, r * 0.34, 0.2, 0.4); p('mushroom', 0.05, y - r * 0.16, 0, r * 0.4); } else if (v === 'clear') ring(p, 'hargow', 5, r * 0.45, y - 0.02, r * 0.42, 0, 0.5); else { ring(p, 'lotus', 3, r * 0.42, y + 0.02, r * 0.5, 0.5); ring(p, 'mushroom', 2, r * 0.3, y - r * 0.12, r * 0.36, 1.6); } },
    rice: (x, z, r, a) => ves('ricebowl', x, 0, z, r, { h: r * 0.74, yaw: a, v: 'blue' }),
    teapot: (x, z, r) => ves('teapot', x, 0, z, r, { h: r * 1.5, yaw: potYaw(x, z) }), cup: (x, z, r) => ves('cup', x, 0, z, r, { h: r * 1.18, soup: 'tea' }), wine: (x, z, r) => ves('cup', x, 0, z, r, { h: r * 1.25, v: 'blue', soup: 'tea' }),
    dip: v => (x, z, r) => ves('dip', x, 0, z, r, { h: r * 0.48, soup: v }), spoon: (x, z, r, a) => ves('spoon', x, 0, z, r, { yaw: a }),
    one: (k, s) => (x, z, r, a) => food(k, x, 0, z, r * s, a),
  };
  const B = DISH.basket, S = DISH.stack, U = DISH.soup, P = DISH.dip, O = DISH.one;
  const put = (fn, x, z, r, a = 0, own = true) => { fn(x, z, r, a); if (own) circles.push([x, z, r]); };

  for (const c of CANDLES) circles.push([...c.was, c.kind === 'tree' ? 0.34 : 0.2]);
  // 1 茶杯巷：起点在左边；岔路中间只放矮的，茶壶、南瓜、糖葫芦都退到 BIG_GAP 以外
  put(DISH.cup, -2.2, 37.45, 0.5); put(DISH.cup, -4.56, 36.85, 0.52); put(DISH.eggtart, 0.0, 31.75, 1.22, 0.4); put(DISH.pumpkin, -0.1, 33.35, 0.42, 0.4); put(DISH.wine, 0.62, 33.25, 0.32);
  put(DISH.teapot, 0.35, 37.75, 1.15, 2.4); put(DISH.teapot, 4.5, 33.7, 0.9, 2.6); put(DISH.abalone, -1.4, 26.35, 1.2, 0.6); put(DISH.dumpling, 2.95, 36.9, 1.3, 0); put(DISH.lotus, -4.62, 26.6, 0.7, 0); put(U('red'), -4.8, 32.75, 0.75); put(DISH.dongpo, -4.8, 29.85, 0.74, 1.4); put(DISH.hawthorn, 4.5, 29.35, 0.92, 0.3); put(DISH.phoenix, 3.85, 26.75, 1.5, -0.7); put(DISH.pomegranate, 4.55, 38.72, 0.85, 0);
  // 起点那条直路的尽头，和桌沿上的挡路菜
  put(S(2, 'shumai'), -3.76, 22.88, 0.88, 0.3); const EDGE_DISH = { cup: DISH.cup, steam: S(1, 0), red: U('red'), veg: U('veg'), rice: DISH.rice }; for (const e of EDGE) { put(EDGE_DISH[e.k], e.x, e.z, e.r, e.z); if (e.more) ves('step', e.x, 0.83, e.z, e.r, { h: e.more }); /* 上面再叠一只：旁边有小碟子垫脚，一层拦不住 */ }
  // 2 蒸笼街：两排楼，中间一条街
  for (const [z, n, r, k] of [[20.15, 2, 0.98, 'xiaolongbao'], [18.05, 3, 0.98, 0], [14.1, 2, 0.98, 'shumai'], [12.6, 1, 0.5, 'hargow'], [23.0, 1, 0.98, 'hargow'], [9.9, 3, 0.98, 0]]) for (const s of [-1, 1]) { if (z === 12.6 && s > 0) continue; /* 这里立一根蜡烛 */ const nn = n === 3 ? (s > 0 ? 4 : 2) : n /* 左边矮一层：不挡从起点看桃塔的视线 */, kk = k || (s > 0 ? 0 : 'charsiubao'); put(S(nn, kk), s * (0.86 + r), z, r, R() * 6); }
  // 5 最后一桌：大菜
  put(DISH.duck, -3.05, -26.95, 2.05, 0.35); put(DISH.lobster, 3.05, -26.95, 2.05, -0.3);
  // 终点两边和后面：寿桃、石榴
  for (const s of [-1, 1]) { put(DISH.peachbun, s * 2.75, -38.45, 1.2, 0); put(DISH.pomegranate, s * 5.15, -38.5, 1.0, s); }

  for (const s of [-1, 1]) { ves('step', s * 3.72, 0, -21.9, 0.46, { h: 0.84, yaw: s }); circles.push([s * 3.72, -21.9, 0.46]); } // 西兰花林两边的小路中间：要绕一下

  for (const s of [-1, 1]) { ves('step', s * 3.75, 0, -29.25, 0.46, { h: 1.25, yaw: s }); circles.push([s * 3.75, -29.25, 0.46]); } // 大菜后面、空桌布边上
  // 麻球过不去的两只大碗
  for (const s of [-1, 1]) put(U(s < 0 ? 'red' : 'veg'), s * (GAP.half + GAP.r), GAP.z, GAP.r);
  // 垫脚的蒸笼：盖着盖子，平顶
  for (const s of STEP) { ves('step', s.x, 0, s.z, s.r, { h: s.h, flat: 1 }); circles.push([s.x, s.z, s.r]); }
  // 路边的地标：最后一关入口的凤凰、米饭旁边的凤凰
  put(DISH.phoenix, -3.0, -9.3, 1.5, 0.9); put(DISH.pumpkin, -3.6, -6.55, 1.05, 1); put(DISH.dongpo, -2.95, -12.6, 1.3, 0.2); put(DISH.fish, -3.95, -14.9, 1.05, 0.12); put(DISH.sesameball, 4.3, -14.6, 1.12, 0);

  // 剩下的空地：从大到小往里塞，每一关有自己的菜
  const big = [[POT.x, POT.z, POT.R + POT.lip], [RICE.x, RICE.z, RICE.R], [FOREST.x, FOREST.z, FOREST.R], [GOAL.x, GOAL.z, 1.0], [CUP.x, CUP.z, 0.75]]; circles.push(...big);
  const small = [[P('soy'), 0.6], [P('chili'), 0.55], [P('mustard'), 0.5], [DISH.cup, 0.5], [DISH.cup, 0.42], [DISH.wine, 0.32], [DISH.wine, 0.27], [DISH.spoon, 0.5], [O('sesameball', 1.9), 0.32], [O('pomegranate', 1.9), 0.36], [O('dumpling', 1.8), 0.3], [O('eggtart', 1.9), 0.34], [O('mushroom', 1.5), 0.2], [O('dumpling', 1.8), 0.2], [O('sesameball', 1.9), 0.18], [O('hargow', 1.8), 0.24], [O('shumai', 1.9), 0.24], [O('broccoli', 1.8), 0.2], [DISH.wine, 0.2], [P('chili'), 0.32], [P('soy'), 0.36]];
  const TALL = new Set([DISH.teapot, DISH.pumpkin, DISH.hawthorn, DISH.phoenix, DISH.pomegranate]);
  const FILL = [
    [39.2, 24, [[DISH.eggtart, 1.25], [DISH.dumpling, 1.35], [U('clear'), 1.1], [DISH.springroll, 1.2], [DISH.hawthorn, 1.05], [DISH.abalone, 1.2], [DISH.pomegranate, 0.95], [U('red'), 0.9], [DISH.eggtart, 0.95], [DISH.dumpling, 0.9], [DISH.lotus, 0.8], [DISH.peachbun, 1.0], [DISH.teapot, 0.75]]],
    [24, 8, [[B('xiaolongbao'), 1.15], [B('hargow'), 1.0], [B('shumai'), 1.1], [B('charsiubao'), 1.0], [DISH.zongzi, 1.1], [S(2, 'hargow'), 0.85], [S(2, 0), 0.8], [B('shumai'), 0.75], [DISH.zongzi, 0.8], [S(3, 0), 0.72], [B('xiaolongbao'), 0.7], [DISH.sesameball, 0.85]]],
    [8, -5, [[DISH.tofu, 1.0], [DISH.mushroom, 0.95], [DISH.lotus, 1.0], [DISH.prawn, 1.1], [DISH.crab, 1.05], [DISH.tofu, 0.75], [DISH.lotus, 0.72], [DISH.mushroom, 0.68]]],
    [-5, -18, [[DISH.dongpo, 1.2], [DISH.rice, 1.0], [DISH.prawn, 1.25], [DISH.crab, 1.15], [DISH.crab, 0.9], [DISH.sesameball, 1.0], [DISH.rice, 0.8], [DISH.springroll, 0.95], [DISH.pumpkin, 0.8], [DISH.eggtart, 0.8], [DISH.dongpo, 0.75], [DISH.lotus, 0.7]]],
    [-18, BARE, [[DISH.abalone, 1.2], [DISH.zongzi, 1.0], [DISH.prawn, 1.1], [DISH.pomegranate, 0.9], [DISH.peachbun, 0.95], [DISH.abalone, 0.8], [DISH.pumpkin, 0.7], [DISH.mushroom, 0.65]]],
  ];
  const free = (x, z, r) => { if (Math.abs(x) + r > LANE + 0.1 || z + r > 39.7) return false; if (z > 37.6 && Math.abs(x - START.x) < 1.7) return false; if (pathGap(x, z) < r) return false; for (const c of circles) if (Math.hypot(x - c[0], z - c[1]) < r + c[2] + 0.03) return false; return true; };
  const fills = [], fill = (fn, x, z, r, a) => { fills.push([fn, x, z, r, a]); circles.push([x, z, r]); };
  for (const [z0, z1, list] of FILL) {
    let last = null;
    for (const r of [1.4, 1.32, 1.24, 1.16, 1.08, 1.0, 0.93, 0.86, 0.8, 0.74, 0.68]) for (let t = 0; t < 900; t++) { const x = (R() * 2 - 1) * LANE, z = z0 + (z1 - z0) * R(); if (!free(x, z, r)) continue; const mg = mainGap(x, z), can = list.filter(q => Math.abs(q[1] - r) <= 0.2 && q[0] !== last && !(TALL.has(q[0]) && mg < r + BIG_GAP)); if (!can.length) continue; const q = can[Math.floor(R() * can.length)]; last = q[0]; fill(q[0], x, z, r, R() * 2 * Math.PI); }
    for (const r of [0.6, 0.55, 0.5, 0.45, 0.4, 0.36, 0.32, 0.28, 0.24, 0.2, 0.18]) for (let t = 0; t < 1500; t++) { const x = (R() * 2 - 1) * LANE, z = z0 + (z1 - z0) * R(); if (!free(x, z, r)) continue; const can = small.filter(q => Math.abs(q[1] - r) <= 0.06); if (!can.length) continue; const q = can[Math.floor(R() * can.length)]; fill(q[0], x, z, r, R() * 2 * Math.PI); }
  }
  // 真的摆上去。矮碟子老鼠走得上去，直路就从碟子上穿过去了：TALLER 里点名的几处换成一样大的高东西
  const taller = (x, z, r) => r >= 0.6 || r < 0.47 ? (x, z, r, a) => ves('step', x, 0, z, r, { h: 0.88, yaw: a }) /* 盖着盖子的高蒸笼：直上直下，从旁边的盘子上也迈不上去 */ : O(Math.round(x * 100) % 2 ? 'pomegranate' : 'sesameball', 1.95);
  const same = (t, x, z) => Math.abs(t[0] - x) < 0.02 && Math.abs(t[1] - z) < 0.02; for (const [fn, x, z, r, a] of fills) { const [, , dx, dz] = NUDGE.find(t => same(t, x, z)) || [0, 0, 0, 0]; (TALLER.some(t => same(t, x, z)) ? taller(x, z, r) : fn)(x + dx, z + dz, r, a); }
  // 山顶的麻球堆：小的几颗（大的那颗会动，不在这里）
  for (const [x, z, s] of [[4.0, -8.95, 0.74], [3.95, -7.85, 0.7], [3.1, -7.2, 0.72], [4.25, -9.75, 0.66]]) food('sesameball', x, RICE.base + riceY(x - RICE.x, z - RICE.z) - 0.1, z, s, x * 9);
  // 西兰花林：种在一只大盘子里
  ves('plate', FOREST.x, 0, FOREST.z, FOREST.R, { sy: FOREST.flat }); /* 大平盘，盘沿低，走得上去 */ const trees = TREES.map(([x, z, s], i) => ({ k: 'broccoli', x, y: PF * FOREST.R * FOREST.flat - 0.02, z, s, yaw: i * 2.4, rx: 0, rz: 0 }));
  return { vessels, foods, trees, circles, fills: fills.map(f => f.slice(1, 4)) };
}
export const LAYOUT = build(), SHAPES = 'tripo-2'; // SHAPES：器皿的样子换了就改这个名字，提醒重跑 bake
const q4 = v => Math.round(v * 1e4) / 1e4;
export const LAYOUT_KEY = hash32(JSON.stringify([LAYOUT.vessels.map(v => [v.t, q4(v.x), q4(v.y), q4(v.z), q4(v.r), q4(v.h)]), LAYOUT.foods.map(f => [f.k, q4(f.x), q4(f.y), q4(f.z), q4(f.s), q4(f.yaw)]), LAYOUT.trees.map(f => [q4(f.x), q4(f.z), f.s]), PLATS, POT, RICE, BRIDGE, STEP, GOAL, CUP, CANDLES, CANDLE_SHAPE, SHAPES]));
