import { describe, expect, it, vi } from 'vitest';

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
