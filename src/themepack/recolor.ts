/**
 * 借用频道形制时怎么换色：**只换色相和浓淡，明暗不动**。
 *
 * 三套频道的画面是靠明暗结构立住的（深蓝板压白字、黄底压黑字、黑框托红块），整套明暗都跟着包走的话，
 * 作者随手给一个浅主色就会出现白底白字。所以借形制 = 连它的明暗结构一起借，包只决定「是什么颜色」。
 * 想连明暗一起定，用 neutral 打底，只把某几块布局换成别的形制。
 */
import type { PackColors } from './contract';
import type { PaletteBlock } from './formPalette';
import { DANGER, fromLch, hueGap, isDark, toLch } from './color';
import type { Lch } from './color';

export type Form = 'p3' | 'p4' | 'p5';
type Turn = (c: Lch) => Lch;

/**
 * 让 from 这个色变成 to 的色相和浓淡，同一族里别的颜色跟着转。
 * spread：族里原来的色相差留几成——水面从青到藏青差了五十多度，原样搬到琥珀上会变成一头粉一头橄榄绿。
 */
const turnTo = (from: string, to: string, most = 1.2, spread = 0.4): Turn => {
  const a = toLch(from), b = toLch(to), k = Math.min(most, b.c / a.c);
  // 目标几乎是灰的：浓度跟着收到近乎零，色相无所谓
  return (c) => ({ l: c.l, c: c.c * k, h: (b.h + hueGap(a.h, c.h) * spread + 360) % 360 });
};
const between = (h: number, from: number, to: number): boolean => (from <= to ? h >= from && h <= to : h >= from || h <= to);
const same: Turn = (c) => c;

/** 形制里的一个颜色换成包的颜色 */
export const formTurn = (form: Form, colors: PackColors, dark: boolean, borrowed = false): Turn => {
  const day = colors.light, set = dark ? colors.dark ?? day : day;
  if (form === 'p3') {
    // 日间是蓝、夜间是影时间的绿，整族跟主色转；青是第二强调色；洋红和红是「危险 / 点睛」，只在和主色撞上时让开；
    // 金（祝福、月亮）是固定含义，不动
    const main = turnTo(dark ? '#17b884' : '#1b57ff', set.accent!);
    // 夜间的底和面是藏青，跟日间的蓝是一族：也落到主色上，不跟着绿走（不然琥珀色的包夜里会变成一片墨绿）
    const deep = dark ? turnTo('#1b57ff', set.accent!) : main;
    const second = set.accent2 ? turnTo(dark ? '#7dffcb' : '#13dcf5', set.accent2) : main;
    const accent = toLch(set.accent!);
    const clash = accent.c > 0.04 && Math.abs(hueGap(accent.h, 5)) < 45;
    return (c) => {
      if (c.c < 0.012) return c;
      if (c.c > 0.1 && between(c.h, 338, 42)) return clash ? { ...c, h: (c.h + 290) % 360 } : c;
      if (c.c > 0.06 && between(c.h, 42, 112)) return c;
      if (dark && between(c.h, 236, 300)) return deep(c);
      return c.l > 0.72 && c.c > 0.05 && between(c.h, 180, 232) ? second(c) : main(c);
    };
  }
  if (form === 'p4') {
    // 紫只在夜间出现，所以不管这个变量登记在白天还是夜里，都按夜间的底色换；蓝（天空、助手键）跟第二强调色
    const stage = turnTo('#ffd900', day.stage!), accent = turnTo('#f9a11b', set.accent!), night = turnTo('#2f1c5c', (colors.dark ?? day).stage!, 1.6);
    const sky = set.accent2 || borrowed ? turnTo('#2e6be0', set.accent2 ?? set.accent!) : same;
    return (c) => {
      if (c.c < 0.012) return c;
      if (between(c.h, 268, 322)) return night(c);
      if (c.c > 0.1 && between(c.h, 225, 268)) return sky(c);
      if (between(c.h, 84, 126)) return stage(c);
      return c.c > 0.05 && between(c.h, 46, 84) ? accent(c) : c;
    };
  }
  const accent = turnTo('#c00008', day.accent!), paper = turnTo('#f0e9df', day.surface!, 3), extra = day.accent2 ? turnTo('#e06808', day.accent2) : same;
  return (c) => {
    if (c.c > 0.07 && between(c.h, 8, 42)) return accent(c);
    if (c.c > 0.07 && between(c.h, 42, 66)) return extra(c);
    return c.c > 0.003 && c.c < 0.035 && between(c.h, 50, 115) ? paper(c) : c;
  };
};

const hex2 = (n: number) => n.toString(16).padStart(2, '0');
/** 一条 css 值里的每个颜色都过一遍：#hex（含透明度）、%23hex（内嵌 svg）、rgb()/rgba()、"r, g, b" 三元组 */
export const recolorValue = (value: string, turn: Turn): string => {
  const one = (hex6: string) => fromLch(turn(toLch(hex6)));
  const rgb = (r: string, g: string, b: string) => one(`#${[r, g, b].map((v) => hex2(Math.min(255, Number(v)))).join('')}`);
  const nums = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const bare = /^(\d{1,3})(\s*,\s*|\s+)(\d{1,3})\2(\d{1,3})$/.exec(value);
  if (bare) return nums(rgb(bare[1], bare[3], bare[4])).join(bare[2]);
  return value
    .replace(/(#|%23)([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-fA-F])/g, (_, mark: string, h: string) => {
      const full = h.length <= 4 ? h.split('').map((x) => x + x).join('') : h;
      return `${mark}${one(`#${full.slice(0, 6)}`).slice(1)}${full.slice(6)}`;
    })
    .replace(/(rgba?\(\s*)(\d{1,3})(\s*,\s*|\s+)(\d{1,3})(\s*,\s*|\s+)(\d{1,3})/g, (_, head: string, r: string, s1: string, g: string, s2: string, b: string) => {
      const [x, y, z] = nums(rgb(r, g, b));
      return `${head}${x}${s1}${y}${s2}${z}`;
    });
};

/** 作用范围里自己带频道号的（.m5、.vs-p5、.p3-sea）只会出现在那套形制里；.lk 这种全站公用的不带，借用时要圈进 [data-form]，不然染到整个 App */
const ownScope = (form: Form, at: string): boolean => {
  const n = form.slice(1);
  return new RegExp(`\\[data-form="p${n}"\\]|\\.(?:m|c|vs-p|vl-p|p|tr-strip\\.p)${n}(?![0-9A-Za-z_])`).test(at);
};
const COLOR = /#[0-9a-fA-F]{3,8}\b|%23[0-9a-fA-F]{3,6}\b|rgba?\(\s*\d|^\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*,\s*|\s+)\d{1,3}$/;

/**
 * 一套形制的全部变量 → css。
 * borrowed：整体是别的皮肤、只有某一块借它。这时根上的变量挂到 [data-form]（SlotScope 和弹窗根上都有），
 * 并且把包自己的灰阶、圆角在里面还原成缺省——那是给 neutral 的底色配的，压到借来的纸面上会看不清。
 * colors 是 null：包没写颜色，借来的那套原样用。
 */
export const formCss = (form: Form, blocks: PaletteBlock[], colors: PackColors | null, root: string, borrowed: boolean): string[] => {
  const turns = colors && { day: formTurn(form, colors, false, borrowed), night: formTurn(form, colors, true, borrowed) };
  const here = `[data-form="${form}"]`;
  const out: string[] = [];
  if (borrowed) {
    const shades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => `--vt-gray-${n}:initial`);
    out.push(`${root} ${here}{${[...shades, '--vt-surface:initial', ...['md', 'lg', 'xl', '2xl', '3xl'].map((n) => `--vt-r-${n}:initial`)].join(';')}}`);
  }
  for (const b of blocks) {
    if (b.dark && form === 'p5') continue;
    const vars = Object.entries(b.vars).filter(([, v]) => borrowed || COLOR.test(v));
    if (!vars.length) continue;
    const at = b.at || (borrowed ? here : '');
    // 红形制的危险色就是它的主色；换成别的颜色之后「删除」不能跟着变绿，单独用包的危险色
    const value = (k: string, v: string) => (!turns ? v : form === 'p5' && /^--f[bc]-bad$/.test(k) ? colors!.light.danger ?? DANGER : recolorValue(v, b.dark ? turns.night : turns.day));
    // 自定义主题色写在 <html style> 上，不加 !important 压不住
    const decls = vars.map(([k, v]) => `${k}:${value(k, v)}${!borrowed && !b.at && k.startsWith('--color-') ? '!important' : ''}`);
    const base = `${root}${b.dark ? '.dark' : ''}`;
    out.push(`${borrowed && b.at && !ownScope(form, b.at) ? `${base} ${here}:is(${b.at}),${base} ${here} :is(${b.at})` : `${base}${at ? ` ${at}` : ''}`}{${decls.join(';')}}`);
  }
  return out;
};

/** 系统栏和页面背后露出来的颜色。黄是整片高饱和平面，蓝是一片深海（顶上接水面、底下接底栏，和 p3r/sea.css 的 --sea-bed-top / --sea-bed-bar 同一组）；红是黑，由页面自己画 */
export const formStage = (form: Form, colors: PackColors | null, dark: boolean): { color: string; bar: string; dark: boolean } | null => {
  if (form === 'p3') {
    const [top, bar] = dark ? ['#0c5a4c', '#021b19'] : ['#1c6be8', '#050f66'], turn = colors ? formTurn('p3', colors, dark) : null;
    return { color: turn ? recolorValue(top, turn) : top, bar: turn ? recolorValue(bar, turn) : bar, dark: true };
  }
  if (form !== 'p4') return null;
  const original = dark ? '#241447' : '#ffd900';
  const color = colors ? recolorValue(original, formTurn('p4', colors, dark)) : original;
  return { color, bar: color, dark: isDark(color) };
};
