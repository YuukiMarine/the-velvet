/**
 * 收集界面上的中文原句：跑的就是构建时那个接入插件（copyPlugin.ts），所以「清单里有的」和「真的改得动的」是同一批。
 *
 * 构建时由 vite.config.ts 顺手写出 dist/theme-pack/strings.json（给主题作者按原句改文案用）；
 * 打包脚本和单测直接扫源码。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { transformSync } from '@babel/core';
import copyPlugin from './copyPlugin';
import type { CopyHit } from './copyPlugin';

export interface StringsFile { app: string; count: number; files: Record<string, string[]> }

/** 按文件分组、去重；同一句在几个页面里都有就各列一次，作者好认是哪一处 */
export const groupHits = (hits: CopyHit[], app: string): StringsFile => {
  const files: Record<string, Set<string>> = {};
  for (const h of hits) (files[h.file.replace(/^src\//, '')] ??= new Set()).add(h.source);
  return {
    app,
    count: new Set(hits.map((h) => h.source)).size,
    files: Object.fromEntries(Object.keys(files).sort().map((f) => [f, [...files[f]]])),
  };
};

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

/** .ts 里有没有要接的：标了 @copy，或者手写了 copyText 一类 */
export const hasCopy = (code: string): boolean => /\bcopy(?:Text|Fill|Table)\(|@copy(?![\w-])/.test(code);

/** only='ts' 时只扫 .ts：构建时没标 @copy 的不过插件，手写的 copyText / copyTable 要另外收 */
export const scanCopy = (srcDir: string, only?: 'ts'): CopyHit[] => {
  const hits: CopyHit[] = [];
  for (const file of walk(srcDir)) {
    const code = readFileSync(file, 'utf8');
    if (file.endsWith('.tsx') ? only === 'ts' : !hasCopy(code)) continue;
    transformSync(code, {
      filename: `/src/${relative(srcDir, file).replace(/\\/g, '/')}`, babelrc: false, configFile: false, code: false, ast: false,
      parserOpts: { plugins: file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'] },
      plugins: [[copyPlugin, { onHit: (h: CopyHit) => hits.push(h) }]],
    });
  }
  return hits;
};
