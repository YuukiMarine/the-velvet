/**
 * 零件样式值能不能收。
 *
 * 光有「允许哪些属性、哪些函数」不够：scale(0)、clip-path 裁到只剩一条线、9999px 的阴影都写得合法，
 * 却能把删除确认藏起来，或者盖住别的东西。所以能量化的都给个上下限。
 */
import { LIMITS } from './contract';
import { isHex } from './color';

const CHARS = /^[a-zA-Z0-9#.,%()\s+\-*/'"_]+$/;
const FUNCS = new Set([
  'rgb', 'rgba', 'hsl', 'hsla', 'linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient',
  'polygon', 'inset', 'calc', 'min', 'max', 'clamp', 'var', 'skew', 'skewx', 'skewy', 'rotate', 'scale', 'translate', 'translatex', 'translatey',
  'drop-shadow', 'brightness', 'saturate', 'contrast', 'hue-rotate', 'grayscale', 'sepia',
]);
const VAR = /^var\(\s*--[a-z0-9-]+\s*\)$/;

/** 按最外层的分隔符切开，括号里的不算 */
const split = (s: string, sep: RegExp): string[] => {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && sep.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
/** `rotate(-2deg) scale(1.1)` → [['rotate','-2deg'],['scale','1.1']]；夹着别的东西就返回 null */
const calls = (s: string): Array<[string, string]> | null => {
  const out: Array<[string, string]> = [];
  for (const token of split(s, /\s/)) {
    const m = /^([a-zA-Z-]+)\(([\s\S]*)\)$/.exec(token);
    if (!m) return null;
    out.push([m[1].toLowerCase(), m[2]]);
  }
  return out;
};
const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const number = (s: string, unit: string): number | null => {
  const v = s.trim().toLowerCase();
  if (v === '0') return 0;
  return v.endsWith(unit) && NUM.test(v.slice(0, v.length - unit.length)) ? Number(v.slice(0, v.length - unit.length)) : null;
};
/** 长度换成 px：50%、6px、calc(100% - 6px) 都认，别的单位不认 */
const px = (s: string, ref: number): number | null => {
  const calc = /^calc\(\s*([^()]+?)\s+([+-])\s+([^()]+?)\s*\)$/.exec(s.trim());
  if (calc) {
    const a = px(calc[1], ref), b = px(calc[3], ref);
    return a === null || b === null ? null : calc[2] === '+' ? a + b : a - b;
  }
  const pct = number(s, '%');
  return pct !== null ? (pct / 100) * ref : number(s, 'px');
};

/** 按一颗小按钮（120×40）算裁剪之后还剩多少，算不出来就是 null */
const W = 120, H = 40;
export const clipKeeps = (value: string): number | null => {
  const fn = calls(value);
  if (!fn || fn.length !== 1) return null;
  const [name, args] = fn[0];
  if (name === 'polygon') {
    const pts: Array<[number, number]> = [];
    for (const p of split(args, /,/)) {
      const [x, y, more] = split(p, /\s/);
      const a = x === undefined ? null : px(x, W), b = y === undefined ? null : px(y, H);
      if (a === null || b === null || more !== undefined) return null;
      pts.push([Math.min(W, Math.max(0, a)), Math.min(H, Math.max(0, b))]);
    }
    if (pts.length < 3) return null;
    let area = 0;
    pts.forEach(([x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; area += x * v - u * y; });
    return Math.abs(area) / 2 / (W * H);
  }
  if (name === 'inset') {
    const sides = split(args.split(/\sround\s/)[0], /\s/);
    if (!sides.length || sides.length > 4) return null;
    const [t, r = t, b = t, l = r] = sides;
    const v = [px(t, H), px(r, W), px(b, H), px(l, W)];
    if (v.some((n) => n === null)) return null;
    const [top, right, bottom, left] = v as number[];
    return Math.max(0, W - left - right) * Math.max(0, H - top - bottom) / (W * H);
  }
  return null;
};

const within = (n: number | null, min: number, max: number): boolean => n !== null && n >= min && n <= max;
/** 这条值里出现的每个长度都不超过 max（颜色函数里的数字不算） */
const lengthsUnder = (value: string, max: number): boolean =>
  split(value, /[\s,]/).filter((x) => /^[+-]?[\d.]/.test(x)).every((x) => { const n = number(x, 'px'); return n !== null && Math.abs(n) <= max; });

// @copy
const TRANSFORM: Record<string, (args: string[]) => string | null> = {
  rotate: ([a]) => (within(number(a, 'deg'), -12, 12) ? null : 'rotate 只能在 ±12deg 以内'),
  scale: (a) => (a.every((n) => NUM.test(n) && within(Number(n), 0.8, 1.2)) ? null : 'scale 只能在 0.8～1.2 之间'),
  translate: (a) => (a.every((n) => within(number(n, 'px'), -12, 12)) ? null : 'translate 只能在 ±12px 以内'),
  skew: (a) => (a.every((n) => within(number(n, 'deg'), -20, 20)) ? null : 'skew 只能在 ±20deg 以内'),
};
// @copy
const FILTER: Record<string, (arg: string) => string | null> = {
  brightness: (a) => (NUM.test(a) && within(Number(a), 0.6, 1.6) ? null : 'brightness 只能在 0.6～1.6 之间'),
  contrast: (a) => (NUM.test(a) && within(Number(a), 0.7, 1.6) ? null : 'contrast 只能在 0.7～1.6 之间'),
  saturate: (a) => (NUM.test(a) && within(Number(a), 0, 3) ? null : 'saturate 只能在 0～3 之间'),
  grayscale: (a) => (NUM.test(a) && within(Number(a), 0, 1) ? null : 'grayscale 只能在 0～1 之间'),
  sepia: (a) => (NUM.test(a) && within(Number(a), 0, 1) ? null : 'sepia 只能在 0～1 之间'),
  'hue-rotate': (a) => (number(a, 'deg') !== null ? null : 'hue-rotate 要写成 30deg 这样'),
  'drop-shadow': (a) => (lengthsUnder(a, 40) ? null : 'drop-shadow 最远 40px'),
};

// @copy
const BY_PROP: Record<string, (v: string) => string | null> = {
  // 字色写成透明 = 把字藏起来
  color: (v) => (isHex(v) || VAR.test(v) ? null : '字色只收 #十六进制 或 var(--vt-…-hex)'),
  transform: (v) => {
    if (v === 'none') return null;
    const fn = calls(v);
    if (!fn) return '要写成 rotate(-1deg) 这样的变换';
    for (const [name, args] of fn) {
      const rule = TRANSFORM[name.replace(/^(translate|skew)[xy]$/, '$1')];
      const why = rule ? rule(split(args, /,/)) : `transform 里不支持 ${name}()`;
      if (why) return why;
    }
    return null;
  },
  filter: (v) => {
    if (v === 'none') return null;
    const fn = calls(v);
    if (!fn) return '要写成 saturate(1.2) 这样的滤镜';
    for (const [name, arg] of fn) { const why = FILTER[name] ? FILTER[name](arg.trim()) : `filter 里不支持 ${name}()`; if (why) return why; }
    return null;
  },
  'clip-path': (v) => {
    if (v === 'none') return null;
    const kept = clipKeeps(v);
    if (kept === null) return '只收 polygon(…) 和 inset(…)，长度用 %、px 或 calc(100% - 6px)';
    return kept >= 0.5 ? null : '裁掉太多了，至少要留一半';
  },
  border: (v) => (v === 'none' || lengthsUnder(v, 8) ? null : '描边最粗 8px，用 px 写'),
  'border-width': (v) => (lengthsUnder(v, 8) ? null : '描边最粗 8px，用 px 写'),
  'box-shadow': (v) => (v === 'none' || lengthsUnder(v, 40) ? null : '阴影的每个长度最多 40px，用 px 写'),
  'letter-spacing': (v) => (v === 'normal' || within(number(v, 'em'), -0.1, 0.4) || within(number(v, 'px'), -2, 8) ? null : '字距只能在 -0.1em～0.4em 之间'),
};

/** 文档里的说明（scripts/themeDocs.ts 用）：和上面的规则放一起，改了限制记得改这里 */
export const PART_RULES: Record<string, string> = {
  background: '纯色、渐变，或 var(--vt-…-hex)', 'background-color': '#十六进制 或 var(--vt-…-hex)', color: '#十六进制 或 var(--vt-…-hex)，和底色对比至少 3',
  border: '最粗 8px', 'border-width': '最粗 8px', 'border-color': '', 'border-style': '', 'border-radius': '',
  'box-shadow': '每个长度最多 40px', 'clip-path': 'polygon(…) 或 inset(…)，至少留一半', 'letter-spacing': '-0.1em～0.4em',
  'font-weight': '', 'font-style': '', 'font-family': '自带字体写 vt-display / vt-body / vt-numeral', 'text-transform': '',
  transform: 'rotate ±12deg、scale 0.8～1.2、translate ±12px、skew ±20deg', filter: 'brightness 0.6～1.6、contrast 0.7～1.6、saturate、hue-rotate、grayscale、sepia、drop-shadow',
};

/** 返回 null = 可以，否则是原因 @copy */
export const checkPartValue = (prop: string, value: unknown): string | null => {
  if (typeof value !== 'string' || !value.trim()) return '要写成文字';
  const v = value.trim();
  if (v.length > LIMITS.partValue) return `太长（最多 ${LIMITS.partValue} 个字符）`;
  if (!CHARS.test(v) || v.includes('/*') || v.includes('//')) return '有不允许的字符';
  let depth = 0;
  for (const ch of v) { if (ch === '(') depth++; if (ch === ')' && --depth < 0) break; }
  if (depth !== 0) return '括号没配对';
  for (const m of v.matchAll(/([a-zA-Z-]+)\s*\(/g)) if (!FUNCS.has(m[1].toLowerCase())) return `不支持 ${m[1]}()`;
  for (const m of v.matchAll(/var\(\s*([^\s,)]*)/g)) if (!/^--(vt|ui|color)-[a-z0-9-]+$/.test(m[1])) return `变量 ${m[1]} 不在开放范围里`;
  return Object.prototype.hasOwnProperty.call(BY_PROP, prop) ? BY_PROP[prop](v) : null;
};
