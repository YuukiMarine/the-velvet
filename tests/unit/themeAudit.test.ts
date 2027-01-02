/** 量字看不看得清（src/themepack/audit.ts）：判断那一半是纯计算，在这里钉住；在页面里找字的那一半由 npm run theme:look 真跑 */
import { describe, expect, it } from 'vitest';
import { judge, needOf } from '@/themepack/audit';
import type { TextSpot } from '@/themepack/audit';

const spot = (more: Partial<TextSpot> = {}): TextSpot => ({ text: '今天', where: 'p', x: 0, y: 0, w: 40, h: 16, ink: [20, 20, 20], alpha: 1, size: 14, large: false, back: [255, 255, 255], halo: null, ...more });

describe('字看不看得清', () => {
  it('小字要 4.5，大字和图标要 3', () => {
    expect(needOf(spot())).toBe(4.5);
    expect(needOf(spot({ large: true }))).toBe(3);
  });
  it('深字浅底不报，浅字浅底报，连带颜色和倍数一起说', () => {
    expect(judge(spot())).toBeNull();
    const bad = judge(spot({ ink: [220, 220, 210] }));
    expect(bad).toMatchObject({ kind: 'faint', text: '今天', ink: '#dcdcd2', back: '#ffffff', need: 4.5 });
    expect(bad!.ratio).toBeLessThan(1.5);
  });
  it('半透明的字按叠在底色上之后的颜色算', () => {
    expect(judge(spot({ alpha: 0.9 }))).toBeNull();
    expect(judge(spot({ alpha: 0.25 }))).toMatchObject({ kind: 'faint' });
  });
  it('字后面垫了一圈深色影子的，不算看不清', () => {
    expect(judge(spot({ ink: [255, 255, 255], back: [240, 236, 220] }))).not.toBeNull();
    expect(judge(spot({ ink: [255, 255, 255], back: [240, 236, 220], halo: [20, 10, 10] }))).toBeNull();
  });
  it('底色说不准就不报；有截图量到的就按那个', () => {
    expect(judge(spot({ back: null, ink: [255, 255, 255] }))).toBeNull();
    expect(judge(spot({ back: null, ink: [255, 255, 255] }), [250, 250, 250])).toMatchObject({ kind: 'faint' });
  });
});
