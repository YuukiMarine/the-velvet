/** 这一年的牌（第 38 批 bb）：按数据挑，同样的数据永远同一张，理由里的数字都是真的 */
import { describe, expect, it } from 'vitest';
import type { AttributeId } from '@/types';
import { TAROT_BY_ID } from '@/constants/tarot';
import { pickYearCard, shareWord, type YearFacts } from '@/utils/yearCard';

const NAMES: Record<AttributeId, string> = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const attrs = (k: number, g: number, d: number, n: number, c: number) => ([['knowledge', k], ['guts', g], ['dexterity', d], ['kindness', n], ['charm', c]] as Array<[AttributeId, number]>).map(([id, points]) => ({ id, name: NAMES[id], points }));
const facts = (over: Partial<YearFacts> = {}): YearFacts => {
  const a = over.attrs ?? attrs(120, 60, 60, 60, 60);
  return {
    spanDays: 358, days: 150, records: 300, points: a.reduce((s, x) => s + x.points, 0), attrs: a,
    monthly: [30, 5, 40, 20, 30, 25, 25, 30, 25, 30, 25, 15], monthPoints: Array.from({ length: 12 }, () => 30),
    lateNights: 0, streak: 8, checkins: 0, reached: 0, fulfilled: 0, draws: 0, ...over,
  };
};
const pick = (over: Partial<YearFacts> = {}) => pickYearCard(facts(over));

describe('这一年的牌', () => {
  it('各种活法各有一张', () => {
    const cases: Array<[string, Partial<YearFacts>]> = [
      ['high_priestess', {}],
      ['strength', { attrs: attrs(60, 200, 60, 60, 60) }],
      ['magician', { attrs: attrs(60, 60, 200, 60, 60) }],
      ['empress', { attrs: attrs(60, 60, 60, 200, 60) }],
      ['lovers', { attrs: attrs(60, 60, 60, 60, 200) }],
      ['justice', { attrs: attrs(100, 98, 95, 92, 96) }],
      ['fool', { joined: '2026-11-02', spanDays: 50, days: 20, records: 40 }],
      ['fool', { records: 12, days: 9, points: 20, attrs: attrs(8, 4, 4, 2, 2) }],
      ['hermit', { habit: { label: '深夜', pct: 62 } }],
      ['sun', { habit: { label: '早上', pct: 66 } }],
      ['chariot', { trial: { minutes: 120 * 60, passed: 180 } }],
      ['star', { fulfilled: 6 }],
      ['judgement', { reached: 9 }],
      ['hierophant', { days: 350 }],
      ['emperor', { checkins: 900 }],
      ['wheel_of_fortune', { draws: 340, topDraw: { name: '星星', count: 28 } }],
      ['death', { monthPoints: [10, 10, 10, 10, 10, 10, 60, 60, 60, 60, 60, 60] }],
      ['temperance', { monthly: Array.from({ length: 12 }, () => 25) }],
      ['hanged_man', { gap: { from: '2026-04-02', days: 110, after: 90 } }],
      ['moon', { lateNights: 90 }],
      ['world', { days: 320, streak: 90, checkins: 300, attrs: attrs(120, 110, 105, 100, 100) }],
    ];
    for (const [id, over] of cases) {
      const r = pick(over);
      expect(r.id, `${JSON.stringify(over).slice(0, 80)} → ${r.why}`).toBe(id);
      expect(TAROT_BY_ID[r.id].arcana).toBe('major');
      expect(r.why).not.toMatch(/undefined|NaN|null/);
      expect(r.why.endsWith('。')).toBe(true);
    }
  });

  it('不会挑到恶魔和高塔；同样的数据永远同一张', () => {
    let s = 7;
    const rnd = (n: number) => { s = (s * 16807) % 2147483647; return s % n; };
    for (let i = 0; i < 600; i++) {
      const f = facts({
        joined: rnd(4) === 0 ? '2026-06-01' : undefined, spanDays: 20 + rnd(345), days: rnd(300), records: rnd(900), attrs: attrs(rnd(300), rnd(300), rnd(300), rnd(300), rnd(300)),
        monthly: Array.from({ length: 12 }, () => rnd(80)), monthPoints: Array.from({ length: 12 }, () => rnd(200)), lateNights: rnd(120), streak: rnd(200), checkins: rnd(900), reached: rnd(8), fulfilled: rnd(6), draws: rnd(360),
        habit: rnd(2) ? { label: ['早上', '中午', '下午', '晚上', '深夜'][rnd(5)], pct: 40 + rnd(60) } : undefined,
        gap: rnd(2) ? { from: '2026-03-03', days: rnd(200), after: rnd(100) } : undefined, trial: rnd(2) ? { minutes: rnd(9000), passed: rnd(200) } : undefined,
      });
      const r = pickYearCard(f);
      expect(['devil', 'tower']).not.toContain(r.id);
      expect(TAROT_BY_ID[r.id]).toBeTruthy();
      expect(pickYearCard(f)).toEqual(r);
      expect(r.why).not.toMatch(/undefined|NaN|null|Infinity/);
      expect(r.why.length).toBeLessThanOrEqual(64);
    }
  });

  it('什么都没有的一年也有一张', () => {
    expect(pickYearCard(facts({ days: 0, records: 0, points: 0, attrs: attrs(0, 0, 0, 0, 0), monthly: Array.from({ length: 12 }, () => 0), monthPoints: [], streak: 0 })).id).toBe('fool');
  });

  it('几成', () => {
    expect([41, 43, 46, 50, 52, 63, 70, 96, 100].map(shareWord)).toEqual(['四成', '四成多', '四成多', '一半', '一半', '六成多', '七成', '几乎所有', '几乎所有']);
  });
});
