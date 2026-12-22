/** 主题包的取色小工具：混色走 OKLab（中间色不发灰），对比度按 WCAG 相对亮度 */

/** 包没写危险色时用的那支 */
export const DANGER = '#c8321f';

export type RGB = [number, number, number];

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

export const parseHex = (hex: string): RGB => {
  const h = hex.slice(1);
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as RGB;
};
export const toHex = (c: RGB): string => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** "r,g,b"：--vt-* 用（逗号写法的原因见 tailwind.config.js） */
export const commaTriplet = (hex: string): string => parseHex(hex).join(',');
/** "r g b"：既有的 --color-*-rgb 用 */
export const spaceTriplet = (hex: string): string => parseHex(hex).join(' ');

const toLinear = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
/** 负数照原样往下走，这样才看得出是不是超出了 sRGB */
const signedGamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

const toOklab = (hex: string): RGB => {
  const [r, g, b] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const oklabToRgb = ([L, a, b]: RGB): RGB => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    signedGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    signedGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    signedGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
};
const fromOklab = (c: RGB): string => toHex(oklabToRgb(c));

/** t=0 → a，t=1 → b */
export const mix = (a: string, b: string, t: number): string => {
  const x = toOklab(a), y = toOklab(b);
  return fromOklab([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB);
};

const luminance = (hex: string): number => {
  const [r, g, b] = parseHex(hex).map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
export const isDark = (hex: string): boolean => luminance(hex) < 0.18;

/** 往 toward 的方向一点点挪，直到在 bg 上看得清（挪到头还不够就给 toward 本身） */
export const readable = (color: string, bg: string, toward: string, min: number): string => {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = mix(color, toward, t);
    if (contrast(c, bg) >= min) return c;
  }
  return toward;
};

/** 压在某个底色上的字：在给定的几个候选里挑对比最高的 */
export const bestOn = (bg: string, candidates: string[]): string =>
  candidates.reduce((best, c) => (contrast(c, bg) > contrast(best, bg) ? c : best));

/** 一个基准色推出 11 档（500 = 原色） */
const RAMP: Record<string, number> = { 50: -0.93, 100: -0.86, 200: -0.72, 300: -0.52, 400: -0.26, 500: 0, 600: 0.14, 700: 0.3, 800: 0.44, 900: 0.56, 950: 0.72 };
export const ramp = (base: string): Record<string, string> =>
  Object.fromEntries(Object.entries(RAMP).map(([shade, t]) => [shade, t === 0 ? base : t < 0 ? mix(base, '#ffffff', -t) : mix(base, '#000000', t)]));

// ── 换色相 ───────────────────────────────────────────────────────────────────
export interface Lch { l: number; c: number; h: number }
export const toLch = (hex: string): Lch => {
  const [l, a, b] = toOklab(hex);
  return { l, c: Math.hypot(a, b), h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360 };
};
const inGamut = (c: RGB): boolean => c.every((v) => v >= -0.6 && v <= 255.6);
/** 明度和色相不动，浓到 sRGB 装不下就降浓度（直接截断会偏色） */
export const fromLch = ({ l, c, h }: Lch): string => {
  const rad = (h * Math.PI) / 180;
  const at = (k: number): RGB => [l, k * Math.cos(rad), k * Math.sin(rad)];
  if (inGamut(oklabToRgb(at(c)))) return fromOklab(at(c));
  let lo = 0, hi = c;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (inGamut(oklabToRgb(at(mid)))) lo = mid; else hi = mid; }
  return fromOklab(at(lo));
};
/** 两个色相之间的角度差，-180～180 */
export const hueGap = (from: number, to: number): number => ((to - from + 540) % 360) - 180;
