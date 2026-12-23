import { describe, expect, it } from 'vitest';
import { daysToFullMoon, fullMoonSlotOnDay, moonMarkOf } from '@/utils/moonPhase';

/** 月历上画的月相，和首页的「离满月几天」、满月心魔用的是同一天 */
describe('月历上的月相', () => {
  const days = Array.from({ length: 365 * 6 }, (_, i) => new Date(2024, 0, 1 + i, 12));
  const mark = (d: Date) => moonMarkOf(d.getFullYear(), d.getMonth(), d.getDate());

  it('画成满月的那天，就是首页倒数到 0 的那天，也是满月心魔来的那天', () => {
    for (const d of days) {
      const full = mark(d) === 'full';
      expect(daysToFullMoon(d) === 0, d.toDateString()).toBe(full);
      expect(fullMoonSlotOnDay(d) !== null, d.toDateString()).toBe(full);
    }
  });

  it('新月、上弦、满月、下弦轮着来，隔七八天一个，不重不漏', () => {
    const order = ['new', 'first', 'full', 'last'], seen = days.map((d, i) => ({ i, k: mark(d) })).filter((x) => x.k);
    expect(seen.length).toBeGreaterThan(290);
    for (let n = 1; n < seen.length; n++) {
      expect(order.indexOf(seen[n].k!)).toBe((order.indexOf(seen[n - 1].k!) + 1) % 4);
      expect([7, 8]).toContain(seen[n].i - seen[n - 1].i);
    }
  });
});
