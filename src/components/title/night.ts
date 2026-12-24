/**
 * P5R 标题画面的夜街，量着原作画的：1280×720 的取景，低机位仰拍，竖线往上收向 (850, …)，
 * 地平线在 y = 540，人行横道从左边的灭点放射出来。这里只出形状，颜色在 title-p5.css。
 */
export type P = [number, number];
export type Quad4 = readonly [P, P, P, P];
/** 灭点 */
export const VP: P = [236, 536];

const wob = (i: number, k: number): number => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
const at = ([a, b, c, d]: Quad4, s: number, t: number): P => [0, 1].map((i) => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t) as P;
const ring = (p: readonly P[]): string => `M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}Z`;
export const face = (...q: P[]): string => ring(q);

/** 一面墙上的窗：cols×rows 格，按比例亮几成。亮的和暗的分两条路径 */
export const panes = (q: Quad4, cols: number, rows: number, lit: number, seed: number, gap: readonly [number, number] = [0.26, 0.42]): { on: string; off: string } => {
  const on: string[] = [], off: string[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const s0 = (c + gap[0] / 2) / cols, s1 = (c + 1 - gap[0] / 2) / cols, t0 = (r + gap[1] / 2) / rows, t1 = (r + 1 - gap[1] / 2) / rows;
    (wob(r * 31 + c, seed) < lit ? on : off).push(ring([at(q, s0, t0), at(q, s1, t0), at(q, s1, t1), at(q, s0, t1)]));
  }
  return { on: on.join(''), off: off.join('') };
};
/** 墙上的横线 / 竖线 */
export const rules = (q: Quad4, n: number, way: 'h' | 'v'): string => Array.from({ length: n }, (_, i) => { const k = (i + 1) / (n + 1), a = way === 'h' ? at(q, 0, k) : at(q, k, 0), b = way === 'h' ? at(q, 1, k) : at(q, k, 1); return `M${a.map((v) => v.toFixed(1)).join(' ')}L${b.map((v) => v.toFixed(1)).join(' ')}`; }).join('');

/** 人行横道：地面上等宽的白条，从灭点看过去就是一把扇子。near/far 是离灭点多远开始、多远收住 */
export const zebra = (from: number, step: number, count: number, near: number, far: number): string => Array.from({ length: count }, (_, i) => {
  const a = from + i * step * 2, b = a + step, p = (x: number, t: number): P => [VP[0] + x * t, VP[1] + t];
  return ring([p(a, near), p(b, near), p(b, far), p(a, far)]);
}).join('');

/**
 * 过马路的人，120×300 的格子，脚在 y = 300，朝右走。body 是填的，limb 是一条粗线（手），mask 是口罩，prop 是手里拿的。
 * 只要剪影：原作里这些人就是一块平灰，脸上一片白口罩。
 */
export const WALKERS: ReadonlyArray<{ body: string; limb: string; w: number; mask?: string; prop?: string; glow?: boolean }> = [
  { // 弓着背的上班族，拎公文包
    body: 'M54 34C52 14 66 5 80 8 94 11 98 22 96 34L100 43 95 45 94 54C91 61 83 62 77 60L75 66C90 74 98 92 100 118L102 176 100 192 106 236 100 284 118 292V300H80L84 240 70 204 54 242 32 276 30 292 18 300 8 294 16 268 34 232 40 190C30 164 24 130 28 102 32 82 44 68 58 62 53 54 53 44 54 34Z',
    limb: 'M50 88 40 134 62 168', w: 21, mask: 'M83 40 96 45 94 55C90 60 83 59 80 56Z', prop: 'M46 168 98 160 104 206 52 215Z',
  },
  { // 长发、长外套，低头看手机
    body: 'M50 36C48 14 64 4 80 8 95 12 98 26 94 38L97 47 92 49 90 58C86 64 80 64 76 62 78 70 76 78 72 84 88 92 92 104 92 122L96 170 108 214 92 218 94 250 88 284 106 292V300H72L76 246 72 218H60L52 246 34 274 32 290 18 300 10 294 18 268 34 238 38 217 26 214C32 180 34 150 32 118 32 98 38 86 44 78 40 64 48 52 50 36Z',
    limb: 'M54 104 60 140 98 128', w: 16, mask: 'M80 42 94 47 91 57C87 62 81 61 78 58Z', prop: 'M94 112 106 109 109 130 98 133Z', glow: true,
  },
  { // 双肩包、连帽衫，手插兜
    body: 'M56 38C52 16 66 6 82 8 97 10 101 24 98 36L101 45 97 47 95 56C92 62 86 63 80 62L82 68C94 78 98 96 98 118L98 178 104 232 98 282 116 291V300H78L82 238 72 204 60 236 42 272 40 288 26 299 16 293 24 264 42 226 44 180 40 152C26 156 16 148 16 128V92C16 76 28 68 42 72 48 66 54 64 58 62 56 54 57 46 56 38Z',
    limb: 'M62 92 52 138 78 158', w: 20, mask: 'M85 41 98 46 95 56C91 61 85 60 82 57Z',
  },
  { // 裙子、单肩包，步子小
    body: 'M52 32C50 12 66 4 80 8 94 12 96 24 93 34L96 43 91 45 90 54C86 60 80 61 75 59L74 66C86 72 92 86 90 104L84 142 96 208 82 210 86 250 82 284 98 292V300H68L70 250 64 210H58L54 246 40 278 38 292 26 300 18 295 26 272 38 242 40 210 28 208 42 142C36 126 34 108 38 90 42 76 50 68 60 62 53 52 53 42 52 32Z',
    limb: 'M54 86 48 126 70 142', w: 15, prop: 'M26 122 52 118 58 158 30 163Z',
  },
  { // 挺直的大衣、立领
    body: 'M54 28C54 10 68 2 82 6 95 9 97 22 94 32L97 40 92 42 91 50 86 56 92 66C102 80 104 100 102 124L108 224 90 228 94 284 112 292V300H74L76 230H64L50 270 48 290 34 300 24 294 32 264 42 228 24 224C32 184 30 150 30 116 30 90 40 70 56 62L60 50C54 44 54 36 54 28Z',
    limb: 'M50 88 38 136 46 178', w: 22, mask: 'M81 36 93 40 90 51C86 56 80 55 78 52Z',
  },
];
