/**
 * 守门：红频道的东西是「整块砸下来」，不许一边放大缩小一边淡入。
 *
 * P5R 预告片逐帧看过：剪字、贴片、卡片从第一帧起就是实的，动的只有大小、角度和位置。
 * CSS 里写 `0% { opacity: 0; transform: … } 1% { opacity: 1; }`——延迟没到之前藏着，一到点就是实的。
 * 动画名带频道号的（xx5-…）归这条管；只变亮度、不动位置的（反光、压暗）不算，一闪就散的（收尾也是 0）也不算。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../src');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : n.endsWith('.css') ? [p] : []; });

const soft = walk(ROOT).flatMap((path) => {
  const text = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return Array.from(text.matchAll(/@keyframes ([a-z]{1,3}5-[\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)).flatMap(([, name, body]) => {
    const first = body.match(/^\s*(?:from|0%)\s*\{([^}]*)\}/)?.[1] ?? '';
    const zero = (rule: string) => /opacity:\s*0\s*(;|$)/.test(rule.trim()), last = body.match(/(?:to|100%)\s*\{([^}]*)\}\s*$/)?.[1] ?? '';
    const fades = zero(first) && /transform:/.test(first) && !zero(last);
    return fades && !/\s1% \{ opacity: 1; \}/.test(body) ? [`${relative(ROOT, path)} ${name}`] : [];
  });
});

describe('红频道的进场', () => {
  it('会动的零件从第一帧起就是实的', () => expect(soft).toEqual([]));
});
