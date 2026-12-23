/**
 * 界面上的图标一律画出来（src/ui/marks.ts），不拿表情当图标：各家系统画得不一样，也跟不上频道的颜色。
 * 数据里存着的表情（成就、状态、用户自己填的）照旧存，显示时走 <IconMark icon={…} />。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARKS } from '@/ui/marks';
import { markOf } from '@/ui/Mark';
import { ACHIEVEMENTS, STATUS_LABELS } from '@/constants';
import { STATUS_PRESETS } from '@/constants/profileStatus';
import { FORTUNE_META } from '@/constants/tarot';
import { ACTION_META } from '@/utils/navigatorRegistry';

const ROOT = join(__dirname, '../../src');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.tsx') ? [p] : []; });
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

/** 确实要写表情的几处：开屏滚动字幕（用户的设计）、宣告卡可选的图标（存进数据里的值）、表情 → 图形的对照表 */
const FREE = ['components/SplashScreen.tsx', 'components/callingCard/CallingCardEditor.tsx', 'ui/Mark.tsx'];

describe('图标是画出来的', () => {
  it('组件里没有拿表情当图标', () => {
    const hits = walk(ROOT).flatMap((p) => {
      const f = p.slice(ROOT.length + 1).replace(/\\/g, '/');
      if (FREE.includes(f)) return [];
      return strip(readFileSync(p, 'utf8')).split('\n').flatMap((l) => (/[\u{1F000}-\u{1FAFF}\u2600-\u2604\u260E\u2614-\u2618\u2620-\u2653\u2660-\u26FF\u2702-\u270F\u2728\u2744-\u2764\u2B50]/u.test(l) ? [`${f}: ${l.trim().slice(0, 90)}`] : []));
    });
    expect(hits).toEqual([]);
  });

  it('自带数据里的表情都有对应的图形', () => {
    const icons = [
      ...ACHIEVEMENTS.map((a) => a.icon), ...Object.values(STATUS_LABELS).map((s) => s.icon), ...STATUS_PRESETS.map((s) => s.emoji),
      ...Object.values(FORTUNE_META).map((f) => f.icon), ...Object.values(ACTION_META).map((a) => a.icon),
    ];
    expect([...new Set(icons)].filter((i) => !markOf(i))).toEqual([]);
  });

  it('每个图形都写了填色或描线，描线带粗细', () => {
    for (const [name, [fill, line, width]] of Object.entries(MARKS) as [string, readonly [string, string?, number?]][]) {
      expect(Boolean(fill || line), name).toBe(true);
      if (line) expect(width, name).toBeGreaterThan(0);
    }
  });
});
