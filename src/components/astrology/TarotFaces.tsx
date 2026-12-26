/**
 * 小牌（和没载出来的大牌）程序化卡面共用的入参。三套脸各在自己的文件里，都和作者画的大牌配成一副：
 * 蓝 P3Face、黄 P4Face、红 P5Face；花色怎么摆、宫廷牌的半身像在 pips.ts。
 * 桌面小组件用的是 public/tarot/<套>/<花色_点数>.webp：同一张脸出的图，去掉牌名（data-card-name）——组件上另贴中文名。改了牌面要重出一遍。
 * 三张脸共用 TarotCardSVG 的 200×320 viewBox 与外层容器，正 / 逆位翻转、选中外发光、角标都由宿主统一处理，这里只画脸。
 */
import type { MarkName } from '@/ui/Mark';

export interface TarotFaceProps {
  cardId: string;
  name: string;
  nameEn: string;
  /** 顶部编号/字母（大阿卡纳是罗马数字，宫廷牌是 P/N/Q/K） */
  rankLabel: string;
  isMajor: boolean;
  /** 中心意象 */
  centerMark: MarkName;
  /** 宫廷牌的字母（中心画它，不画意象） */
  court?: string;
  /** 花色（小阿卡纳才有） */
  suitMark?: MarkName;
  /** 牌本身的强调色（各频道按需降饱和或忽略） */
  accent: string;
}

const VB_W = 200;
const VB_H = 320;

// ── 撕边多边形（牌背用）─────────────────────────────────────────────────────
/**
 * kit 里的 roughQuad 产出的是 CSS clip-path（带 calc/百分比），SVG polygon 吃不下。
 * 这里按同样的思路重做一版**纯数值点集**：八个点（四角 + 四边中点）各自向内错动。
 * 同 seed 恒定形状——否则同一张牌每次重渲染都在抖，像在呼吸。
 */
const mulberry = (seed: number) => {
  let a = (Math.round(seed * 1000) ^ 0x9e3779b9) >>> 0 || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const roughRectPts = (seed: number, inset: number, jag: number): string => {
  const r = mulberry(seed);
  const j = () => r() * jag;
  const x0 = inset, y0 = inset, x1 = VB_W - inset, y1 = VB_H - inset;
  const p: Array<[number, number]> = [
    [x0 + j(), y0 + j()],
    [(x0 + x1) / 2, y0 + j() * 0.6],
    [x1 - j(), y0 + j()],
    [x1 - j() * 0.6, (y0 + y1) / 2],
    [x1 - j(), y1 - j()],
    [(x0 + x1) / 2, y1 - j() * 0.6],
    [x0 + j(), y1 - j()],
    [x0 + j() * 0.6, (y0 + y1) / 2],
  ];
  return p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
};
