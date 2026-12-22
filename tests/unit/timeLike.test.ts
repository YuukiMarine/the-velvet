import { describe, expect, it } from 'vitest';
import { timeLike } from '@/utils/timeLike';

/** 一份多少分钟（和表里一致）：用来核对「够」没有说大 */
const UNIT: Record<string, number> = {
  noodle: 3, song: 4, sunlight: 8.4, episode: 24, match: 90, iss: 93, film: 120, titanic: 195, gala: 280, season: 288, jh: 270, jh2: 540, jg: 480,
  rings: 720, nyc: 900, nyc2: 1800, lhasa: 2820, lhasa2: 5640, dream: 3600, licence: 3720, moon: 4560, moon2: 11720, siberia: 10080, walk: 15600, eighty: 115200, nights: 1440, workday: 480,
};

describe('这么多时间够做什么', () => {
  it('从三分钟到一年里的每一分钟都接得上，而且真的够', () => {
    const used = new Set<string>();
    for (let m = 3; m <= 60000; m += m < 3000 ? 1 : 7) {
      const h = timeLike(m);
      expect(h, `${m} 分钟`).not.toBeNull();
      used.add(h!.id);
      expect(UNIT[h!.id], h!.id).toBeGreaterThan(0);
      // 差百分之一以内算满
      expect(h!.count * UNIT[h!.id]).toBeLessThanOrEqual(m + UNIT[h!.id] * 0.01 + 1e-6);
      expect(h!.text).toMatch(/^(够|不睡不歇|按一天)/);
      expect(h!.text.endsWith('。')).toBe(true);
      expect(h!.text).not.toMatch(/undefined|NaN| {2}/);
    }
    for (const m of [120000, 200000, 400000, 525600]) expect(timeLike(m), `${m}`).not.toBeNull();
    // 不是一两句翻来覆去地用
    expect(used.size).toBeGreaterThanOrEqual(20);
  });

  it('两小时以上，零头不会超过一小半', () => {
    for (let m = 120; m <= 60000; m += 11) {
      const h = timeLike(m)!;
      expect((m - h.count * UNIT[h.id]) / m, `${m} 分钟：${h.text}`).toBeLessThan(0.25);
    }
  });

  it('几个熟悉的时长', () => {
    expect(timeLike(90)!.text).toBe('够踢满一场足球赛。');
    expect(timeLike(120)!.text).toBe('够看一部电影。');
    expect(timeLike(9 * 60)!.text).toBe('够坐高铁从北京到上海，再坐回来。');
    expect(timeLike(45 * 60)!.text).toBe('够坐高铁从北京到上海，来回五趟。');
    expect(timeLike(47 * 60)!.text).toBe('够坐火车从上海一路到拉萨。');
    expect(timeLike(260 * 60)!.text).toBe('够从北京一步一步走到上海。');
  });

  it('同样的时间永远是同一句；太短的不比', () => {
    for (const m of [33, 777, 5000]) expect(timeLike(m)).toEqual(timeLike(m));
    expect(timeLike(0)).toBeNull();
    expect(timeLike(2)).toBeNull();
    expect(timeLike(Number.NaN)).toBeNull();
  });
});
