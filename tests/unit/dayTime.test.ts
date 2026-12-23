/** 首页日期牌背后的几样换算：一天分几段、离满月几天、月亮亮的那一块怎么画 */
import { describe, expect, it } from 'vitest';
import { daySlotOf } from '@/utils/dayTime';
import { daysToFullMoon, moonLitPath, moonPhaseOf } from '@/utils/moonPhase';

describe('一天分几段', () => {
  it('24 小时每一个都落在一段里，换段的钟点对得上', () => {
    const at = Array.from({ length: 24 }, (_, h) => daySlotOf(h));
    expect(at.slice(0, 5)).toEqual(Array(5).fill('night'));
    expect([at[5], at[8], at[9], at[11], at[12], at[13], at[14], at[16], at[17], at[18], at[19], at[21], at[22], at[23]])
      .toEqual(['dawn', 'dawn', 'morning', 'morning', 'noon', 'noon', 'afternoon', 'afternoon', 'dusk', 'dusk', 'evening', 'evening', 'night', 'night']);
  });
});

describe('离满月几天', () => {
  const noon = (s: string) => new Date(`${s}T12:00:00Z`);

  it('满月当天是 0，前一天是 1，后一天重新从二十八九数起', () => {
    // 2026-12-24 01:28 UTC 满月
    expect(daysToFullMoon(noon('2026-12-23'))).toBeLessThanOrEqual(1);
    expect(daysToFullMoon(noon('2026-12-20'))).toBeGreaterThanOrEqual(3);
    expect(daysToFullMoon(noon('2026-12-26'))).toBeGreaterThanOrEqual(26);
  });

  it('连着数六十天：每天减一，减到 0 再跳回去，不会卡住也不会是负数', () => {
    let last = daysToFullMoon(noon('2026-01-01'));
    for (let i = 1; i < 60; i++) {
      const now = daysToFullMoon(new Date(noon('2026-01-01').getTime() + i * 86400000));
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(30);
      if (last > 0) expect(last - now).toBe(1); else expect(now).toBeGreaterThan(26);
      last = now;
    }
  });
});

describe('月亮亮的那一块', () => {
  it('每一天都画得出来：没有 NaN，坐标不出圆', () => {
    for (let i = 0; i <= 40; i++) {
      const d = moonLitPath(i / 40, 10, 12);
      expect(d).not.toMatch(/NaN|undefined/);
      for (const n of d.match(/-?\d+(?:\.\d+)?/g) ?? []) expect(Math.abs(Number(n))).toBeLessThanOrEqual(22.01);
    }
  });

  it('名字和亮面对得上', () => {
    expect(moonPhaseOf(new Date('2026-12-24T01:00:00Z'))).toMatchObject({ name: '满月', full: true });
    expect(moonPhaseOf(new Date('2026-12-24T01:00:00Z')).illum).toBeGreaterThan(0.95);
    expect(moonPhaseOf(new Date('2026-12-09T01:00:00Z')).illum).toBeLessThan(0.05);
  });
});
