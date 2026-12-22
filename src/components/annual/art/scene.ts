/**
 * 一帧画面的全部旋钮（第 38 批 bb）：镜头、天色、灯、刻度……时间线只管拧这些数，画的人照着画。
 * 每一页写「进场前 / 进场后」各是什么样，没写的用这里的默认值。
 */
export const BASE = {
  // 镜头：城的 (tcx, tcy) 放到画面的 (sx, sy)，放大 tz 倍
  sx: 195, sy: 500, tcx: 195, tcy: 0, tz: 1, town: 1,
  // 城：长到第几栋、点到第几天、只留那一段亮着、夜深灭了几成、那一扇的光、连线、月份字、走路的猫、天亮了没
  rise: 12.6, lit: 0, dim: 0, off: 0, glow: 0, th: 0, tha: 1, mlabel: 0, cat: 0, day: 0, night1: 0,
  // 天
  stars: 0, sun: 0, sunX: 286, sunY: 22, sunR: 58, mx: 316, my: 118, mr: 30, mf: 0.26, ma: 0, shard: 1, mirror: 1, rain: 0, snow: 0,
  // 封面的年份：四个数字各升起来多少
  y0: 0, d0: 1, d1: 1, d2: 1, d3: 1,
  // 五项 / 一天的刻度 / 水灯；gy、dy 是圆心，gk、dk、lampK 是大小
  growA: 0, growM: 0, gy: 372, gk: 1, dialA: 0, dialT: 0, dy: 372, dk: 1, lampA: 0, lampT: 0, lampK: 1,
  // 黄：电视机（tvk 是大小）、入夜、雪花、倒数、太阳花、放射线的圆心、天空图往上挪多少；红：碎块进场
  tvz: 0, tvk: 1, tvon: 1, tvp: 1, tvy: 0, tvc: 470, mid: 0, snowA: 0, cnt: 0, ly: 300, sunA: 0, ry: 384, skyUp: 0, x1: 0,
  // 天色：六个颜色拆成十八个数，好让它们一起慢慢变
  k0: 0, k1: 0, k2: 0, k3: 0, k4: 0, k5: 0, k6: 0, k7: 0, k8: 0, k9: 0, k10: 0, k11: 0, k12: 0, k13: 0, k14: 0, k15: 0, k16: 0, k17: 0,
};
export type SceneKey = keyof typeof BASE;
/** ch：黄 / 红在放哪一块布景 */
export type Scene = typeof BASE & { ch: string };
export type SceneBit = Partial<Scene>;
