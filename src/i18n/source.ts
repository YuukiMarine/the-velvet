/**
 * 构建时自动接入的运行时（scripts/copyPlugin.ts 会把调用写进产物，源码里不用手写）。
 *
 *   <p>已经等了 15 秒</p>       → {__copy("已经等了 15 秒")}
 *   <p>共 {n} 条</p>            → {__copyNodes("共 {0} 条", n)}   句子保持完整，译文可以调换顺序
 *   `还剩 ${n} 天`              → __copyFill("还剩 {0} 天", n)
 *
 * 没有主题包时原样返回，不多渲染任何节点。
 */
import { createElement, Fragment } from 'react';
import type { ReactNode } from 'react';
import { copyText } from './core';

export const __copy = copyText;

const HOLE = /\{(\d+)\}/;
const split = new Map<string, string[]>();
const partsOf = (template: string): string[] => {
  let p = split.get(template);
  if (!p) { p = template.split(HOLE); split.set(template, p); }
  return p;
};

export const __copyFill = (source: string, ...values: unknown[]): string =>
  partsOf(copyText(source)).map((p, i) => (i % 2 ? String(values[Number(p)]) : p)).join('');

/** 手写时用这个名字：句子是模板，别人写的字只走参数，不会被当成原句去查 */
export const copyFill = __copyFill;

export const __copyNodes = (source: string, ...values: ReactNode[]): ReactNode =>
  createElement(Fragment, null, ...partsOf(copyText(source)).map((p, i): ReactNode => (i % 2 ? values[Number(p)] : p)));
