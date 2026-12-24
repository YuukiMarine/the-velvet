/**
 * 文案的唯一出口。查找顺序：主题包 → 当前语言 → 中文基准；最后把品牌词换成主题包给的名字。
 *
 *   t('nav.home')          按 id 取（i18n/zh-CN.ts）
 *   copyText('再次点击…')   按原句取——JSX 里的中文由 scripts/copyPlugin.ts 在构建时自动套上，不用手写
 *   copyTable({…})         写在常量表里的标签：定义处包一层登记进清单，显示处再 copyText(表里的字)
 */
import { useSyncExternalStore } from 'react';
import type { PackCopy } from '@/themepack/contract';
import { formatCopy } from './format';
import type { CopyParams } from './format';
import { TERMS } from './terms';
import { zhCN } from './zh-CN';
import type { CopyKey } from './zh-CN';

export type Locale = 'zh-CN' | 'en';
const LOCALE_KEY = 'velvet:locale.v1';

let locale: Locale = 'zh-CN';
let dictionary: Partial<Record<string, string>> = {};
/** 当前语言按原句译好的那些（en.source.ts），缺的退回中文 */
let sentences: Partial<Record<string, string>> = {};
let pack: PackCopy | null = null;
/** 要替换的品牌词，长的在前（「逆境试炼」要先于「逆影」这类短词）；没有要换的就是 null，走最快的那条路 */
let swaps: Array<[string, string]> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => { version++; listeners.forEach((fn) => fn()); };

const own = (o: Partial<Record<string, string>> | undefined, k: string): string | undefined =>
  o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;

export const term = (id: string): string | undefined => {
  const def = Object.prototype.hasOwnProperty.call(TERMS, id) ? TERMS[id] : undefined;
  return own(pack?.terms, id) ?? (def ? (locale === 'en' ? def.en : def.zh) : undefined);
};

/**
 * 一趟扫完所有词，换过的地方不再参与下一个词的替换。
 * 逐个 split/join 会连锁：A→B、B→C 同时存在时，A 会被换成 C。
 * 新名字里带着旧词（组织 → 秘密组织）时，已经是新名字的地方不再换：同一句经过两次也不会变成「秘密秘密组织」。
 */
export const swapTerms = (text: string, pairs: Array<[string, string]>): string => {
  const done = (i: number, [from, to]: [string, string]): boolean => {
    for (let o = to.indexOf(from); o >= 0; o = to.indexOf(from, o + 1)) if (i >= o && text.startsWith(to, i - o)) return true;
    return false;
  };
  let out = '';
  for (let i = 0; i < text.length;) {
    const hit = pairs.find(([from]) => text.startsWith(from, i));
    if (hit) { out += done(i, hit) ? hit[0] : hit[1]; i += hit[0].length; } else { out += text[i]; i++; }
  }
  return out;
};

/** 要显示的字和源码里写的可能不一样：用着主题包，或者换了语言。都没有就什么都不用查 */
export const wordsDiffer = (): boolean => !!pack || locale !== 'zh-CN';

export const setPackCopy = (next: PackCopy | null): void => {
  pack = next;
  const pairs = Object.entries(next?.terms ?? {}).filter(([id]) => TERMS[id]).map(([id, to]): [string, string] => [TERMS[id].zh, to]);
  swaps = pairs.length ? pairs.sort((a, b) => b[0].length - a[0].length) : null;
  changed();
};

export const getLocale = (): Locale => locale;
/** 日期、星期照界面语言写，主题包不用管 */
export const dateLang = (): string => (locale === 'zh-CN' ? 'zh-CN' : 'en-US');
export const setLocale = async (next: Locale): Promise<void> => {
  dictionary = next === 'en' ? (await import('./en')).en : {};
  sentences = next === 'en' ? (await import('./en.source')).enSource : {};
  locale = next;
  try { localStorage.setItem(LOCALE_KEY, next); } catch { /* 隐私模式：只在这次生效 */ }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  changed();
};
/** 开机恢复语言。?lang=en 供翻译时预览用，设置里还没有开关 */
export const bootLocale = async (): Promise<void> => {
  let want: string | null = null;
  try { want = new URLSearchParams(window.location.search).get('lang') ?? localStorage.getItem(LOCALE_KEY); } catch { /* ignore */ }
  if (want === 'en') await setLocale('en');
  else if (want === 'zh-CN') { try { localStorage.removeItem(LOCALE_KEY); } catch { /* ignore */ } }
};

export const t = (key: CopyKey, params?: CopyParams): string =>
  formatCopy(own(pack?.messages, key) ?? own(dictionary, key) ?? zhCN[key] ?? key, params, { locale, term });

/** 界面原句 → 要显示的句子。主题包给了整句就用整句；再看当前语言译了没有；都没有就只换品牌词 */
export const copyText = (source: string): string => {
  if (!wordsDiffer()) return source;
  const said = own(pack?.source, source);
  if (said !== undefined) return said;
  const translated = own(sentences, source);
  // 译文里的品牌词写成 {@shadow}：主题包换了名字，译文跟着换
  if (translated !== undefined) return translated.replace(/\{@([a-z.]+)\}/g, (all, id: string) => term(id) ?? all);
  return swaps ? swapTerms(source, swaps) : source;
};

/** 像不像一个名字：最宽 12 个汉字（拉丁字母算半个），不带引号、括号、句读、换行。名字会写进给 AI 的话里，不能借它夹带别的话 */
const NOT_NAME = /[「」『』【】《》〈〉“”"`{}[\]<>|\\。！？!?；;，,：:#*=@/\n\r]/;
export const plainName = (s: string): boolean =>
  s.trim() !== '' && !NOT_NAME.test(s) && Array.from(s).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : 0.5), 0) <= 12;
/** 名字类的原句（人格、塔罗牌、写信的人）→ 主题包给的名字；不像名字的不收，照旧用原名 */
export const copyName = (source: string): string => {
  const s = copyText(source);
  return s === source || plainName(s) ? s : source;
};
/** 主题包换过的品牌词 [原词, 新名]，长的在前。给 utils/aiNames.ts 告诉 AI 用，界面上不用它 */
export const renamedTerms = (): Array<[string, string]> => (swaps ?? []).filter(([from, to]) => from !== to && plainName(to));

/** 原样返回。只是给 scripts/copyPlugin.ts 看的记号：这张表里的字会经 copyText 显示，把它们列进「能改的句子」 */
export const copyTable = <T>(table: T): T => table;

/**
 * 换了名字的大标题按长短缩字号：版面是照原来那几个字排的，长了会顶出屏幕。汉字算 1，拉丁字母算 0.58。
 * fitName('纸灯笼', '靛蓝色房间') → 1；名字更长时小于 1，乘在字号上。
 */
export const fitName = (shown: string, designed: string): number => {
  const w = (s: string) => Array.from(s).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : 0.58), 0);
  return Math.min(1, w(designed) / Math.max(1, w(shown)));
};

/** App 名下面那行拉丁小字。原词没有中文，构建插件不会自动接，用的地方自己调；caps=false 给首字母大写的写法 */
export const latinName = (caps = true): string => {
  const s = term('app.latin') ?? '';
  return caps ? s : s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
};
/** 拉丁名里最有辨识度的那个词（最后一个，跳过 THE），垫底的大字用 */
export const latinWord = (): string => latinName().trim().split(/\s+/).pop() ?? '';

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** 文案换了就重渲染；返回值可以当 key 用 */
export const useCopyVersion = (): number => useSyncExternalStore(subscribe, () => version, () => 0);
export const useT = (): typeof t => { useCopyVersion(); return t; };
