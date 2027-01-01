import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 开屏的名字可能被主题包换成任何长度：两行都得放得进画面，第二行错开以后也不能出去 */
let name = '靛蓝色房间', latin = 'The Velvet';
vi.mock('@/i18n/core', async (real) => ({ ...(await real<typeof import('@/i18n/core')>()), copyText: (s: string) => (s === '靛蓝色房间' ? name : s), latinName: () => latin }));
const { bigRows, latinLine, nudge } = await import('@/components/splash/kit');

const NAMES: Array<[string, string]> = [['靛蓝色房间', 'The Velvet'], ['家', 'Home'], ['纸灯笼', 'Paper Lantern'], ['我的成长空间管理局', 'My Growth Bureau'], ['Paper Lantern House', 'Paper Lantern House'], ['Supercalifragilistic', 'Supercalifragilistic']];

describe('开屏的名字', () => {
  it.each(NAMES)('%s：一行或两行都放得下', (zh, en) => {
    name = zh; latin = en;
    for (const [room, cap, em] of [[322, [102, 130], 0.78], [318, [98, 98], 0.62], [322, [106, 106], 0.62]] as Array<[number, [number, number], number]>) {
      const rows = bigRows(room, cap, em);
      expect(rows.length).toBeGreaterThan(0); expect(rows.length).toBeLessThanOrEqual(2);
      expect(rows.map((r) => r.text).join('').replace(/\s/g, '')).toBe(zh.replace(/\s/g, ''));
      rows.forEach((r, i) => { expect(r.px).toBeGreaterThan(8); expect(r.w).toBeLessThanOrEqual(room); if (i) expect(r.w + nudge(r, room, 70)).toBeLessThanOrEqual(room + 0.01); });
    }
  });

  it.each(NAMES)('%s 下面那行拉丁字不会缩到看不清', (zh, en) => {
    name = zh; latin = en;
    const line = latinLine(210, 21, 0.1), px = Number(/\* ([\d.]+)\)/.exec(String(line.style.fontSize))?.[1]);
    expect(line.text).toBe(en.toUpperCase()); expect(px).toBeGreaterThan(9);
  });
});

/**
 * 手机给网页画面留的显存只有二十屏左右（V2.8.6 第 49 批）：会放大的层，浏览器按它最大那一刻备料；
 * 会动的裁切窗口还要另备一张同样大的遮罩。「黄色警戒线」以前光那张遮罩就有 64 屏，走廊在真机上一闪一闪地缺。
 * 要冲得很近、撑得很大的画面，画在画布上（midnight.ts、phantom.ts、corridor.ts）。
 */
describe('开屏不撑爆手机的显存', () => {
  const dir = join(__dirname, '../../src/components/splash');
  const frames = readdirSync(dir).filter((f) => f.endsWith('.css')).flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)/g)].map((m) => [f, m[1], m[2]] as const));
  it('动画里没有会动的裁切窗口；放大四倍以上的只有收场那一颗纯色的星', () => {
    expect(frames.length).toBeGreaterThan(40);
    const clip = frames.filter(([, , body]) => body.includes('clip-path')).map(([f, n]) => `${f} ${n}`), big = frames.filter(([, , body]) => [...body.matchAll(/scale\(([\d.]+)/g)].some((m) => Number(m[1]) > 4)).map(([, n]) => n).sort();
    expect(clip).toEqual([]);
    expect(big).toEqual(['d5-close', 's4-iris', 's5-close']);
  });
});

/** 「黄色警戒线」的前半段画在画布上，要和原来浏览器排版出来的落在同一个像素上（第 49 批 e，四种屏幕都量过） */
describe('画布上的字和排版落在一处', () => {
  it('基线按浏览器的取整规则算', async () => {
    const { baseline } = await import('@/components/splash/midnight');
    // [上沿, 下沿, 行高] 都是物理像素：393 宽 3 倍、390 宽 2 倍、412 宽 2.625 倍，答案是从原来那版的截图上量的
    for (const [up, down, line, want] of [[29, 10, 32.65, 25], [19, 7, 21.6, 16], [27, 9, 29.95, 23]]) expect(baseline(up, down, line)).toBe(want);
  });
  it('跟不上就退细度只给黄色警戒线用，别的开场一直按自己的细度画', () => {
    const dir = join(__dirname, '../../src/components/splash');
    expect(readdirSync(dir).filter((f) => f.endsWith('.tsx') && /<Ink[^>]*\swatch=/.test(readFileSync(join(dir, f), 'utf8')))).toEqual(['SplashP4.tsx']);
  });
});

