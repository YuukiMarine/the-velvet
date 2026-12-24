/**
 * 构建时自动接入的运行时（scripts/copyPlugin.ts 会把调用写进产物，源码里不用手写）。
 *
 *   <p>已经等了 15 秒</p>       → {__copy("已经等了 15 秒")}
 *   <p>共 {n} 条</p>            → {__copyNodes("共 {0} 条", n)}   句子保持完整，译文可以调换顺序
 *   `还剩 ${n} 天`              → __copyFill("还剩 {0} 天", n)
 *   TIPS[i]（文件里的常量表）    → __copyAny(TIPS[i])
 *   标过记号的一列句子（.ts）    → __copyList(['…', '…'])
 *
 * 没有主题包时原样返回，不多渲染任何节点。
 */
import { createElement, Fragment } from 'react';
import type { ReactNode } from 'react';
import { copyText, getLocale } from './core';
import { formatCopy } from './format';

export const __copy = copyText;

const HOLE = /\{(\d+)\}/;
const split = new Map<string, string[]>();
const partsOf = (template: string): string[] => {
  let p = split.get(template);
  if (!p) { p = template.split(HOLE); split.set(template, p); }
  return p;
};

/** 译文可以按数量变形：{0, plural, one{# day} other{# days}}。先照这次的数挑好，剩下的再填 */
const partsFor = (source: string, values: readonly unknown[]): string[] => {
  const s = copyText(source);
  if (!/\{\d+, *plural,/.test(s)) return partsOf(s);
  return formatCopy(s, Object.fromEntries(values.flatMap((v, i) => (typeof v === 'number' ? [[i, v]] : []))), { locale: getLocale() }).split(HOLE);
};

export const __copyFill = (source: string, ...values: unknown[]): string =>
  partsFor(source, values).map((p, i) => (i % 2 ? String(values[Number(p)]) : p)).join('');

/** 手写时用这个名字：句子是模板，别人写的字只走参数，不会被当成原句去查 */
export const copyFill = __copyFill;

/** 从常量表里取出来的值：是句子就查，数字、组件原样还回去 */
export const __copyAny = <T>(value: T): T => (typeof value === 'string' ? copyText(value) as T : value);

/** 一列写死的句子：取哪句查哪句，换了主题包立刻是新的 */
export const __copyList = <T extends readonly unknown[]>(list: T): T => {
  const out: unknown[] = [];
  list.forEach((v, i) => {
    if (typeof v === 'string') Object.defineProperty(out, i, { get: () => copyText(v), enumerable: true, configurable: true });
    else out[i] = v;
  });
  return out as unknown as T;
};

export const __copyNodes = (source: string, ...values: ReactNode[]): ReactNode =>
  createElement(Fragment, null, ...partsFor(source, values).map((p, i): ReactNode => (i % 2 ? values[Number(p)] : p)));
