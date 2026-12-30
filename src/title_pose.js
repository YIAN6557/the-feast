// 开场落幅和标题共用。横竖切换时不要让 main.js 的 Object.assign 改到 layout 常量。
import { CAM_TITLE } from './layout.js';

export function titleCam(aspect) {
  if (aspect >= 1) return { ...CAM_TITLE, aspect };
  // 鼠靠右下，猫从左侧探头，塔尖留在右上。长屏保持水平视野，短屏给标题和按钮留边。
  const fov = Math.max(69, 360 / Math.PI * Math.atan(0.45 / aspect));
  return { p: [-2.85, 1.72, 39.6], l: [-3.92, 1.16, 36], fov, aspect };
}
