/**
 * 文案的唯一出口。查找顺序：主题包 → 当前语言 → 中文基准；最后把品牌词换成主题包给的名字。
 *
 *   t('nav.home')          按 id 取（i18n/zh-CN.ts）
 *   copyText('再次点击…')   按原句取——JSX 里的中文由 scripts/copyPlugin.ts 在构建时自动套上，不用手写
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
 */
export const swapTerms = (text: string, pairs: Array<[string, string]>): string => {
  let out = '';
  for (let i = 0; i < text.length;) {
    const hit = pairs.find(([from]) => text.startsWith(from, i));
    if (hit) { out += hit[1]; i += hit[0].length; } else { out += text[i]; i++; }
  }
  return out;
};

export const setPackCopy = (next: PackCopy | null): void => {
  pack = next;
  const pairs = Object.entries(next?.terms ?? {}).filter(([id]) => TERMS[id]).map(([id, to]): [string, string] => [TERMS[id].zh, to]);
  swaps = pairs.length ? pairs.sort((a, b) => b[0].length - a[0].length) : null;
  changed();
};

export const getLocale = (): Locale => locale;
export const setLocale = async (next: Locale): Promise<void> => {
  dictionary = next === 'en' ? (await import('./en')).en : {};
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

/** 界面原句 → 要显示的句子。主题包给了整句就用整句，没给就只换品牌词 */
export const copyText = (source: string): string => {
  if (!pack) return source;
  return own(pack.source, source) ?? (swaps ? swapTerms(source, swaps) : source);
};

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** 文案换了就重渲染；返回值可以当 key 用 */
export const useCopyVersion = (): number => useSyncExternalStore(subscribe, () => version, () => 0);
export const useT = (): typeof t => { useCopyVersion(); return t; };
