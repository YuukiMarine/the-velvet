/** 成长总结弹窗：哪一期、那一期的数、怎么叫它（第 38 批 dd） */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/db', () => ({ db: new Proxy({}, { get: () => ({ toArray: async () => [] }) }) }));

import type { Activity, PeriodSummary } from '@/types';
import { firstOffset, lettersOf, periodAt, periodStats, periodWord, rangeLong, rangeShort, topAttributeOf } from '@/utils/summaryPeriods';

const NOW = new Date(2026, 11, 22, 10, 0, 0); // 周二
let seq = 0;
const act = (date: Date, pts: Partial<Activity['pointsAwarded']> = {}, rest: Partial<Activity> = {}): Activity => ({
  id: `a${++seq}`, userId: 'u', date, description: '事', method: 'local',
  pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...pts }, ...rest,
});
const on = (m: number, d: number, h = 9, min = 0) => new Date(2026, m - 1, d, h, min);

describe('哪一期', () => {
  it('周从周一算起，跨月跨年也对', () => {
    expect(periodAt('week', 0, NOW)).toEqual({ period: 'week', startDate: '2026-12-21', endDate: '2026-12-27' });
    expect(periodAt('week', -1, NOW)).toEqual({ period: 'week', startDate: '2026-12-14', endDate: '2026-12-20' });
    expect(periodAt('week', 0, new Date(2027, 0, 1, 8))).toMatchObject({ startDate: '2026-12-28', endDate: '2027-01-03' });
    // 周日算在它前面那个周一开始的一周里
    expect(periodAt('week', 0, new Date(2026, 11, 20, 23, 59))).toMatchObject({ startDate: '2026-12-14', endDate: '2026-12-20' });
  });

  it('月：头尾两天，二月和跨年', () => {
    expect(periodAt('month', 0, NOW)).toEqual({ period: 'month', startDate: '2026-12-01', endDate: '2026-12-31' });
    expect(periodAt('month', -10, NOW)).toMatchObject({ startDate: '2026-02-01', endDate: '2026-02-28' });
    expect(periodAt('month', -12, NOW)).toMatchObject({ startDate: '2025-12-01', endDate: '2025-12-31' });
    // 31 号往前翻一个月，不会跳过没有 31 号的月份
    expect(periodAt('month', -1, new Date(2026, 11, 31, 9))).toMatchObject({ startDate: '2026-11-01', endDate: '2026-11-30' });
  });
});

describe('那一期的数', () => {
  const week = periodAt('week', -1, NOW);

  it('只数这一期的，头一天零点和最后一天末尾都算在内', () => {
    const s = periodStats([
      act(on(12, 14, 0, 0), { knowledge: 2 }), act(on(12, 20, 23, 59), { knowledge: 1, guts: 1 }), act(on(12, 16), { charm: 1 }), act(on(12, 16), {}),
      act(on(12, 13, 23, 59), { guts: 9 }), act(on(12, 21, 0, 0), { guts: 9 }),
    ], week, false, NOW);
    expect(s.count).toBe(4);
    expect(s.points).toBe(5);
    expect(s.top).toBe('knowledge');
    expect(s.days.map(d => d.n)).toEqual([1, 0, 2, 0, 0, 0, 1]);
    expect(s.days.every(d => !d.future)).toBe(true);
  });

  it('升级、成就默认不算，打开开关才算；大事的隐藏子步永远不算', () => {
    const acts = [act(on(12, 15), { knowledge: 1 }), act(on(12, 15), {}, { category: 'level_up' }), act(on(12, 17), { guts: 3 }, { category: 'shadow_defeat' }), act(on(12, 17), { guts: 5 }, { category: 'bigdeal_step' })];
    expect(periodStats(acts, week, false, NOW)).toMatchObject({ count: 1, points: 1, top: 'knowledge' });
    expect(periodStats(acts, week, true, NOW)).toMatchObject({ count: 3, points: 4, top: 'guts' });
  });

  it('没过完的一期：还没到的日子标出来，今天不算', () => {
    const s = periodStats([act(on(12, 21)), act(on(12, 22))], periodAt('week', 0, NOW), false, NOW);
    expect(s.days.map(d => d.future)).toEqual([false, false, true, true, true, true, true]);
    expect(periodStats([], periodAt('month', 0, NOW), false, NOW).days).toHaveLength(31);
  });

  it('一条都没有 / 只掉点数：没有「长得最多」', () => {
    expect(periodStats([], week, false, NOW)).toMatchObject({ count: 0, points: 0, top: null });
    expect(periodStats([act(on(12, 15), { guts: -2 }, { category: 'countercurrent' })], week, true, NOW)).toMatchObject({ count: 1, points: -2, top: null });
    expect(topAttributeOf(undefined)).toBeNull();
    // 并列：按属性本来的顺序
    expect(topAttributeOf({ charm: 3, guts: 3 })).toBe('guts');
  });

  it('从备份恢复的老记录，日期是字符串也数得对', () => {
    const a = { ...act(on(12, 15), { charm: 1 }), date: on(12, 15).toISOString() as unknown as Date };
    expect(periodStats([a], week, false, NOW).count).toBe(1);
  });
});

describe('打开时停在哪一期', () => {
  it('这一期有就是这一期；这一期空着、上一期有，先给上一期；都没有还是这一期', () => {
    expect(firstOffset([act(on(12, 21))], 'week', false, NOW)).toBe(0);
    expect(firstOffset([act(on(12, 18))], 'week', false, NOW)).toBe(-1);
    expect(firstOffset([act(on(10, 18))], 'week', false, NOW)).toBe(0);
    expect(firstOffset([], 'month', false, NOW)).toBe(0);
    // 这一周只有一条「升级」、开关又没开：对写信来说还是空的
    expect(firstOffset([act(on(12, 21), {}, { category: 'level_up' }), act(on(12, 18))], 'week', false, NOW)).toBe(-1);
    expect(firstOffset([act(on(12, 21), {}, { category: 'level_up' }), act(on(12, 18))], 'week', true, NOW)).toBe(0);
  });
});

describe('怎么叫它', () => {
  const w = (startDate: string, endDate: string) => ({ period: 'week' as const, startDate, endDate });
  it('短的：斜杠；不是今年的带上年份', () => {
    expect(rangeShort(w('2026-12-14', '2026-12-20'), NOW)).toBe('12/14 – 12/20');
    expect(rangeShort(w('2025-11-03', '2025-11-09'), NOW)).toBe('2025/11/3 – 11/9');
    expect(rangeShort(w('2025-12-29', '2026-01-04'), NOW)).toBe('12/29 – 1/4');
    expect(rangeShort(periodAt('month', 0, NOW), NOW)).toBe('12 月');
    expect(rangeShort(periodAt('month', -13, NOW), NOW)).toBe('2025 年 11 月');
    expect(rangeShort({ period: 'year', startDate: '2026-01-01', endDate: '2026-12-31' }, NOW)).toBe('2026 年');
  });

  it('长的：同一个月只写一次月份', () => {
    expect(rangeLong(w('2026-12-14', '2026-12-20'), NOW)).toBe('12 月 14 – 20 日');
    expect(rangeLong(w('2026-11-30', '2026-12-06'), NOW)).toBe('11 月 30 – 12 月 6 日');
    expect(rangeLong(w('2025-11-03', '2025-11-09'), NOW)).toBe('2025 年 11 月 3 – 9 日');
    expect(rangeLong(periodAt('month', -1, NOW), NOW)).toBe('11 月');
  });

  it('说话时：这一周、上一周、那一周；这个月、上个月、9 月', () => {
    expect([0, -1, -2].map(o => periodWord(periodAt('week', o, NOW), NOW))).toEqual(['这一周', '上一周', '那一周']);
    expect([0, -1, -3].map(o => periodWord(periodAt('month', o, NOW), NOW))).toEqual(['这个月', '上个月', '9 月']);
  });
});

describe('这一期写过的信', () => {
  const s = (id: string, period: PeriodSummary['period'], startDate: string, label: string, createdAt: Date) => ({ id, period, startDate, endDate: startDate, label, createdAt }) as unknown as PeriodSummary;
  it('只认同一类、同一期；新写的在前；老格式的年度总结不当成一月的月报', () => {
    const all = [s('a', 'week', '2026-12-14', '第51周', on(12, 20)), s('b', 'week', '2026-12-14', '第51周', on(12, 21)), s('c', 'week', '2026-12-07', '第50周', on(12, 14)), s('d', 'month', '2026-01-01', '2026年度总结', on(12, 25)), s('e', 'month', '2026-01-01', '2026年1月', on(2, 1))];
    expect(lettersOf(all, periodAt('week', -1, NOW)).map(x => x.id)).toEqual(['b', 'a']);
    expect(lettersOf(all, periodAt('month', -11, NOW)).map(x => x.id)).toEqual(['e']);
    expect(lettersOf(all, periodAt('week', 0, NOW))).toEqual([]);
  });
});
