/**
 * 红黑剪报风字卡底下那座城。照的是 P5R 日历页的画法：鱼眼镜头里的东京，楼一圈一圈往外张开，
 * 全是黑、白、灰的平涂，远的亮、近的暗，窗子一条一条的。楼是按固定种子排的，每次都一样。
 * 坐标：原点在画面正中，城市的圆心在画面底下很远的地方。
 */
import { seededRand } from '@/components/transition/starPath';

const CY = 760;
type V = [number, number];
/** 极坐标：a 从正上方往右转多少度，r 离圆心多远 */
const at = (a: number, r: number): V => [Math.sin((a * Math.PI) / 180) * r, CY - Math.cos((a * Math.PI) / 180) * r];
const ring = (...p: V[]) => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

export interface Block { front: string; side: string; top: string; glass: string; tone: number }
/** 一排楼：r 楼脚离圆心多远，high 多高，wide 多宽（度），lean 侧面露出多少（度），朝哪边看侧面由左右决定 */
const row = (seed: number, r: number, from: number, to: number, wide: [number, number], high: [number, number]): Block[] => {
  const out: Block[] = []; let a = from, i = 0;
  while (a < to) {
    const f = (k: number) => seededRand(seed + i * 3.7 + k), w = wide[0] + f(1) * (wide[1] - wide[0]), h = high[0] + f(2) ** 1.8 * (high[1] - high[0]), b = a + w, hi = r + h, s = (a + w / 2 < 0 ? 1 : -1) * w * (0.2 + f(3) * 0.2), edge = s > 0 ? b : a, cut = f(4) > 0.72 ? w * 0.3 : 0;
    const rows = Math.max(3, Math.round(h / 13)), cols = Math.max(2, Math.round(w / 1.15)); let glass = '';
    // 窗子：有的楼一条条横的，有的一格一格，亮不亮看种子
    if (f(5) > 0.42) for (let y = 0; y < rows; y++) { const r0 = r + (h * (y + 0.25)) / rows, r1 = r0 + (h / rows) * 0.42; glass += ring(at(a + w * 0.12, r0), at(b - w * 0.12, r0), at(b - w * 0.12, r1), at(a + w * 0.12, r1)); }
    else for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (seededRand(seed + i * 17 + y * 5 + x) > 0.4) { const a0 = a + (w * (x + 0.24)) / cols, a1 = a0 + (w / cols) * 0.5, r0 = r + (h * (y + 0.22)) / rows, r1 = r0 + (h / rows) * 0.5; glass += ring(at(a0, r0), at(a1, r0), at(a1, r1), at(a0, r1)); }
    out.push({ front: ring(at(a, r - 30), at(b, r - 30), at(b, hi), ...(cut ? [at(a + cut, hi), at(a + cut, hi - h * 0.18), at(a, hi - h * 0.18)] : [at(a, hi)])), side: ring(at(edge, r - 30), at(edge + s, r - 30), at(edge + s, hi - h * 0.08), at(edge, hi - (cut && s < 0 ? h * 0.18 : 0))), top: f(6) > 0.6 ? ring(at(a + w * 0.4, hi), at(a + w * 0.6, hi), at(a + w * 0.6, hi + 10), at(a + w * 0.4, hi + 10)) : '', glass, tone: Math.floor(f(7) * 3) });
    a = b + Math.max(0, s) + f(8) * wide[0] * 0.35; i++;
  }
  return out;
};
/** 远、中、近三排 */
export const CITY = { far: row(3, 566, -62, 62, [2.2, 4.6], [20, 80]), mid: row(41, 508, -66, 64, [3.4, 6.6], [30, 92]), near: row(97, 440, -70, 68, [6, 10], [34, 92]), edge: row(151, 356, -80, 76, [9, 15], [30, 86]) };
/** 楼脚底下：每一排的地面，一直铺到画面外，颜色跟着前一排走，楼缝里不露红 */
export const GROUND = { far: 560, mid: 502, near: 434, edge: 350 };
/** 一座高塔，给天际线一个认得出的尖 */
export const TOWER = (() => { const a = 13.500, r = 566, p = (x: number, y: number) => at(a + x, r + y); return ring(p(-1.900, -20), p(-0.500, 78), p(-0.500, 86), p(-0.900, 88), p(-0.900, 96), p(-0.250, 98), p(-0.120, 142), p(0.120, 142), p(0.250, 98), p(0.900, 96), p(0.900, 88), p(0.500, 86), p(0.500, 78), p(1.900, -20)); })();
/** 天上一圈一圈的弧 */
export const ARCS = [690, 742, 796, 852, 910];
export const SKY = CY;
