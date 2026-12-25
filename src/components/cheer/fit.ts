/** 估一行字要占多宽（中文 1、拉丁按 latin 算），放不下 max 就把字号压下来 */
export const fitPx = (text: string, max: number, size: number, latin = 0.6): number => Math.min(size, Math.floor(max / Math.max(1, emOf(text, latin))));
const WIDE = /[MWmw]/, THIN = /[Iijlft1!.,:'’ ]/, BIG = /[A-Z0-9&]/;
/** 菜单里的英文大字占几个字宽：照两副标题字体量出来的平均数，窄的 i l 和宽的 M W 分开算，中文按 1；gap = 字距（em） */
export const wordEm = (text: string, gap = 0): number => Math.max(1, Array.from(text).reduce((n, c) => n + gap + (c.codePointAt(0)! > 0x2e7f ? 1 : WIDE.test(c) ? 0.94 : THIN.test(c) ? 0.35 : BIG.test(c) ? 0.69 : 0.55), 0));
/** 字号是按 390 宽的画面定的；更窄的屏上跟着画面一起缩，不会伸出去 */
export const narrow = (px: number): string => `min(${px}px, ${(px / 3.9).toFixed(2)}vw)`;
/** 一行字有几个字宽：中文 1，拉丁按 latin 算 */
export const emOf = (text: string, latin = 0.55): number => Array.from(text).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
/** P3R 的大牌：名字从灰色大字的最后一个字母上起笔，往右伸出去。at / size = 灰字的左边和字号；给出名字的 left，名字太长就往左让，不出 right（那块画面右边能写到哪儿，CSS 长度也行） */
export const tailAt = (word: string, at: number, size: number, name: string, px: number, right: string): string =>
  `min(${Math.round(at + size * (wordEm(word, -0.03) - 0.64))}px, calc(${right} - ${Math.ceil(px * emOf(name, 0.6))}px))`;
/** 缩到不能再小还放不下：截到 max 个字宽，后面点三点 */
export const trim = (text: string, max: number, latin = 0.58): string => {
  if (emOf(text, latin) <= max) return text;
  let out = '';
  for (const c of text) { if (emOf(out + c, latin) > max - 0.6) break; out += c; }
  return `${out}…`;
};
const LINK = /[与和的及跟·、&＆]/, cjk = (c: string) => c.codePointAt(0)! > 0x2e7f;
/** 一个名字折成两行：英文只在空格处折，中文挑两行最匀的地方、尽量折在「与、的」后面；折不了（一个长单词）是 null */
export const fold = (text: string, latin = 0.6): string[] | null => {
  const chars = Array.from(text); let best: string[] | null = null, cost = Infinity;
  for (let i = 1; i < chars.length; i++) {
    const a = chars[i - 1], b = chars[i];
    if (a !== ' ' && b !== ' ' && !cjk(a) && !cjk(b)) continue;
    const rows = [chars.slice(0, i).join('').trim(), chars.slice(i).join('').trim()];
    if (!rows[0] || !rows[1]) continue;
    const now = Math.max(...rows.map((r) => emOf(r, latin))) - (LINK.test(a) ? 0.3 : 0) + (LINK.test(b) ? 0.3 : 0) + (rows[0].length < rows[1].length ? 0.1 : 0);
    if (now < cost) { cost = now; best = rows; }
  }
  return best;
};
/** 小格子里的名字（用户能改成十几个字）：一行放得下就一行，放不下折成两行；两行还是小过 min 就交给调用的地方另想办法（null）。two = 折成两行时最大几号字 */
export const twoLines = (text: string, { width, size, min, two = size - 1, latin = 0.6 }: { width: number; size: number; min: number; two?: number; latin?: number }): { px: number; rows: string[] } | null => {
  const px = (rows: string[]) => Math.min(size, Math.floor((width * 2) / Math.max(1, ...rows.map((r) => emOf(r, latin)))) / 2);
  const one = px([text]), rows = one >= Math.min(size, min + 1.5) ? null : fold(text, latin);
  if (rows && px(rows) >= min) return { px: Math.min(px(rows), two), rows };
  return one >= min ? { px: one, rows: [text] } : null;
};
/** 两位数的等级：十位的 0 印得很淡（三作都这么排） */
export const twoDigits = (n: number): [pad: string, num: string] => (n < 10 ? ['0', String(n)] : ['', String(n)]);
