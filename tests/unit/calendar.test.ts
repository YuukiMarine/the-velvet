/**
 * 岁时：日期对不对、一年该有的卡齐不齐、卡上的字有没有漏。
 * 官方日期抄自香港天文台「公历与农历日期对照表」（T2026c～T2035c）。
 */
import { describe, expect, it } from 'vitest';
import { FESTIVAL_NOTES, SEASON_YEAR_LINES, SOLAR_TERM_HOU, SOLAR_TERM_NOTES } from '@/constants/seasonCopy';
import {
  FESTIVAL_EN, SOLAR_TERM_NAMES, seasonBookYears, seasonMarksOfYear, seasonMarksOn, seasonNamesOn, seasonPagesOf, solarTermsOf, zodiacOf,
} from '@/utils/calendar';

/** 每年 24 个节气落在几号（小寒 1 月、大寒 1 月、立春 2 月……每月两个） */
const TERM_DAYS: Record<number, string> = {
  2026: '5 20 4 18 5 20 5 20 5 21 5 21 7 23 7 23 7 23 8 23 7 22 7 22',
  2027: '5 20 4 19 6 21 5 20 6 21 6 21 7 23 8 23 8 23 8 23 7 22 7 22',
  2028: '6 20 4 19 5 20 4 19 5 20 5 21 6 22 7 22 7 22 8 23 7 22 6 21',
  2029: '5 20 3 18 5 20 4 20 5 21 5 21 7 22 7 23 7 23 8 23 7 22 7 21',
  2030: '5 20 4 18 5 20 5 20 5 21 5 21 7 23 7 23 7 23 8 23 7 22 7 22',
  2031: '5 20 4 19 6 21 5 20 6 21 6 21 7 23 8 23 8 23 8 23 7 22 7 22',
  2032: '6 20 4 19 5 20 4 19 5 20 5 21 6 22 7 22 7 22 8 23 7 22 6 21',
  2033: '5 20 3 18 5 20 4 20 5 21 5 21 7 22 7 23 7 23 8 23 7 22 7 21',
  2034: '5 20 4 18 5 20 5 20 5 21 5 21 7 23 7 23 7 23 8 23 7 22 7 22',
  2035: '5 20 4 19 6 21 5 20 5 21 6 21 7 23 7 23 8 23 8 23 7 22 7 22',
};
const LUNAR = ['除夕', '春节', '元宵', '端午', '七夕', '中秋', '重阳'];
const LUNAR_DAYS: Record<number, string> = {
  2026: '02-16 02-17 03-03 06-19 08-19 09-25 10-18',
  2027: '02-05 02-06 02-20 06-09 08-08 09-15 10-08',
  2028: '01-25 01-26 02-09 05-28 08-26 10-03 10-26',
  2029: '02-12 02-13 02-27 06-16 08-16 09-22 10-16',
  2030: '02-02 02-03 02-17 06-05 08-05 09-12 10-05',
  2031: '01-22 01-23 02-06 06-24 08-24 10-01 10-24',
  2032: '02-10 02-11 02-25 06-12 08-12 09-19 10-12',
  2033: '01-30 01-31 02-14 06-01 08-01 09-08 10-01',
  2034: '02-18 02-19 03-05 06-20 08-20 09-27 10-20',
  2035: '02-07 02-08 02-22 06-10 08-10 09-16 10-09',
};
const YEARS = Object.keys(TERM_DAYS).map(Number);

describe('日期和官方历表一致（2026～2035）', () => {
  it('二十四节气', () => {
    for (const y of YEARS) {
      const want = TERM_DAYS[y].split(' ').map((d, i) => `${SOLAR_TERM_NAMES[i]} ${y}-${String(Math.floor(i / 2) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`);
      expect(solarTermsOf(y).map(t => `${t.name} ${t.date}`), String(y)).toEqual(want);
    }
  });

  it('农历节日', () => {
    for (const y of YEARS) {
      const got = Object.fromEntries(seasonMarksOfYear(y).filter(m => LUNAR.includes(m.name)).map(m => [m.name, m.date.slice(5)]));
      expect(LUNAR.map(n => got[n]).join(' '), String(y)).toBe(LUNAR_DAYS[y]);
    }
  });
});

describe('岁时册：每年四十四张，一张不少', () => {
  it('24 节气 + 20 节日，键不重复，四季分页加起来还是这么多', () => {
    for (const y of YEARS) {
      const all = seasonMarksOfYear(y);
      expect(all, String(y)).toHaveLength(44);
      expect(new Set(all.map(m => m.key)).size).toBe(44);
      expect(seasonPagesOf(y).reduce((n, p) => n + p.marks.length, 0)).toBe(44);
    }
  });

  it('两张撞在同一天：都算，都能收', () => {
    expect(seasonMarksOn('2027-08-08').map(m => m.name)).toEqual(['立秋', '七夕']);
    expect(seasonNamesOn('2027-08-08')).toBe('立秋、七夕');
    expect(seasonMarksOn('2031-10-01').map(m => m.name)).toEqual(['中秋', '国庆节']);
    expect(seasonMarksOn('2033-06-01').map(m => m.name)).toEqual(['端午', '儿童节']);
    expect(seasonMarksOn('2027-08-09')).toEqual([]);
    expect(seasonNamesOn('2027-08-09')).toBeUndefined();
  });

  it('以前盖过的章认得出来（键的写法没变）', () => {
    expect(seasonMarksOn('2026-12-22')[0].key).toBe('2026-12-22-term-dongzhi');
    expect(seasonMarksOn('2026-02-17')[0].key).toBe('2026-02-17-festival-66258282');
  });

  it('十二月起能翻到明年那本；平时只有今年和盖过章的年份', () => {
    expect(seasonBookYears('2026-12-22', [2026])).toEqual([2027, 2026]);
    expect(seasonBookYears('2026-11-30', [2026])).toEqual([2026]);
    expect(seasonBookYears('2027-01-01', [2026, 2027])).toEqual([2027, 2026]);
  });
});

describe('卡上的字', () => {
  it('每张都有一句，不超过五十个字，没有漏填的占位', () => {
    for (const y of [2026, 2027, 2028]) for (const m of seasonMarksOfYear(y)) {
      // 作者自己定的几句很短（「小心路滑。」「平安就好。」），只卡「不是空的」
      expect(m.note.trim().length, m.name).toBeGreaterThan(3);
      expect(m.note.length, m.name).toBeLessThanOrEqual(50);
      expect(`${m.note}${m.yearLine ?? ''}`, m.name).not.toMatch(/[{}]/);
      if (m.kind === 'term') expect(m.hou, m.name).toHaveLength(3);
    }
    expect(Object.keys(SOLAR_TERM_NOTES).sort()).toEqual([...SOLAR_TERM_NAMES].sort());
    expect(Object.keys(SOLAR_TERM_HOU).sort()).toEqual([...SOLAR_TERM_NAMES].sort());
    expect(Object.keys(FESTIVAL_NOTES).sort()).toEqual(Object.keys(FESTIVAL_EN).sort());
  });

  it('春节那句跟着生肖换：2026 马、2027 羊、2028 猴', () => {
    expect([2020, 2026, 2027, 2028].map(zodiacOf)).toEqual(['鼠', '马', '羊', '猴']);
    expect(seasonMarksOn('2027-02-06')[0].note).toContain('羊年');
  });

  it('放假安排只印在真有这张卡的年份上，2026 和 2027 都有', () => {
    for (const [y, lines] of Object.entries(SEASON_YEAR_LINES)) {
      const names = seasonMarksOfYear(Number(y)).map(m => m.name);
      for (const n of Object.keys(lines)) expect(names, `${y} ${n}`).toContain(n);
    }
    expect(seasonMarksOn('2027-04-05')[0].yearLine).toBe('4 月 3 日到 5 日放假。');
    expect(seasonMarksOn('2027-09-15')[0].yearLine).toContain('只放今天一天');
    expect(seasonMarksOn('2028-10-03')[0].yearLine).toBeUndefined();
  });
});
