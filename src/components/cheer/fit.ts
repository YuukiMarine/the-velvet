/** 估一行字要占多宽（中文 1、拉丁按 latin 算），放不下 max 就把字号压下来 */
export const fitPx = (text: string, max: number, size: number, latin = 0.6): number => {
  const em = Array.from(text).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
  return Math.min(size, Math.floor(max / Math.max(1, em)));
};
const WIDE = /[MWmw]/, THIN = /[Iijlft1!.,:'’ ]/, BIG = /[A-Z0-9&]/;
/** 菜单里的英文大字占几个字宽：照两副标题字体量出来的平均数，窄的 i l 和宽的 M W 分开算，中文按 1；gap = 字距（em） */
export const wordEm = (text: string, gap = 0): number => Math.max(1, Array.from(text).reduce((n, c) => n + gap + (c.codePointAt(0)! > 0x2e7f ? 1 : WIDE.test(c) ? 0.94 : THIN.test(c) ? 0.35 : BIG.test(c) ? 0.69 : 0.55), 0));
/** 字号是按 390 宽的画面定的；更窄的屏上跟着画面一起缩，不会伸出去 */
export const narrow = (px: number): string => `min(${px}px, ${(px / 3.9).toFixed(2)}vw)`;
/** 两位数的等级：十位的 0 印得很淡（三作都这么排） */
export const twoDigits = (n: number): [pad: string, num: string] => (n < 10 ? ['0', String(n)] : ['', String(n)]);
