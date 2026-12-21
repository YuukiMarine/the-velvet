import { describe, expect, it } from 'vitest';
import {
  changeCycle, cycleInForce, dayDiff, FULL_PERIOD_MIN_DAYS, NATURAL_MONTH, nextPeriod, normalizeRules, periodByKey, periodOf,
  periodsBetween, periodTerms, prevPeriod, shiftDay, type CycleRule, type LedgerPeriod,
} from '@/utils/ledgerPeriods';

const pay = (day: number): CycleRule[] => [{ from: '', day }];
const span = (p: LedgerPeriod) => [p.start, p.end];
const TODAY = '2026-12-21';

describe('一天落在哪一期', () => {
  it('自然月：键还是老样子 YYYY-MM', () => {
    expect(periodOf(NATURAL_MONTH, TODAY)).toEqual({
      key: '2026-12', start: '2026-12-01', end: '2026-12-31', days: 31, fullDays: 31, short: false, monthly: true, day: 1, label: '2026年12月',
    });
  });

  it('发薪日周期：起算日当天就是新的一期，前一天还是旧的；键 = 起始日', () => {
    expect(periodOf(pay(25), '2026-12-25')).toMatchObject({ key: '2026-12-25', start: '2026-12-25', end: '2027-01-24', label: '12/25 – 1/24', monthly: false });
    expect(span(periodOf(pay(25), '2026-12-24'))).toEqual(['2026-11-25', '2026-12-24']);
    expect(span(periodOf(pay(25), '2027-01-03'))).toEqual(['2026-12-25', '2027-01-24']);
  });

  it('29–31 号：短月没有这一天就落在月底，前后两期不重不漏', () => {
    expect(span(periodOf(pay(31), '2027-02-10'))).toEqual(['2027-01-31', '2027-02-27']);
    expect(span(periodOf(pay(31), '2027-02-28'))).toEqual(['2027-02-28', '2027-03-30']);
    expect(span(periodOf(pay(31), '2027-03-31'))).toEqual(['2027-03-31', '2027-04-29']);
    expect(span(periodOf(pay(30), '2028-02-29'))).toEqual(['2028-02-29', '2028-03-29']); // 闰年
  });

  it('不管哪种切法：连着翻三年，期与期之间一天不重、一天不漏', () => {
    const mixed: CycleRule[] = [{ from: '', day: 1 }, { from: '2026-05-01', day: 31 }, { from: '2026-09-30', day: 2 }, { from: '2026-12-02', day: 1 }, { from: '2027-02-01', day: 29 }];
    for (const rules of [NATURAL_MONTH, pay(2), pay(15), pay(28), pay(29), pay(30), pay(31), mixed]) {
      let p = periodOf(rules, '2025-12-31');
      for (let i = 0; i < 40; i++) {
        const n = nextPeriod(rules, p);
        expect(n.start).toBe(shiftDay(p.end, 1));
        expect(prevPeriod(rules, n)).toEqual(p);
        expect(n.days).toBe(dayDiff(n.start, n.end) + 1);
        // 期内每一天都指回同一期，键也能找回它
        for (const day of [n.start, shiftDay(n.start, Math.floor(n.days / 2)), n.end]) expect(periodOf(rules, day)).toEqual(n);
        expect(periodByKey(rules, n.key)).toEqual(n);
        p = n;
      }
    }
  });
});

describe('换切法', () => {
  it('用过预算：从下一期起生效，正在走的这期不动；中间空出来的自成一期', () => {
    const c = changeCycle(NATURAL_MONTH, 25, TODAY, true);
    expect(c.effect).toBe('next');
    expect(c.rules).toEqual([{ from: '', day: 1 }, { from: '2027-01-01', day: 25 }]);
    expect(periodOf(c.rules, TODAY)).toEqual(periodOf(NATURAL_MONTH, TODAY)); // 这一期还是 12 月
    expect(c.first).toMatchObject({ key: '2027-01-01', start: '2027-01-01', end: '2027-01-24', days: 24, fullDays: 31, short: true });
    expect(c.firstFull).toMatchObject({ key: '2027-01-25', start: '2027-01-25', end: '2027-02-24', short: false });
    // 过去的每一期都照当时的切法
    expect(prevPeriod(c.rules, periodOf(c.rules, TODAY)).key).toBe('2026-11');
  });

  it('没用过：马上换，从头按新的算', () => {
    const c = changeCycle(NATURAL_MONTH, 25, TODAY, false);
    expect(c).toEqual({ rules: [{ from: '', day: 25 }], effect: 'now' });
    expect(span(periodOf(c.rules, TODAY))).toEqual(['2026-11-25', '2026-12-24']);
  });

  it('发薪日换回自然月：过渡期从这期结束接到月底', () => {
    const c = changeCycle(pay(10), 1, TODAY, true);
    expect(span(periodOf(c.rules, TODAY))).toEqual(['2026-12-10', '2027-01-09']);
    expect(c.first).toMatchObject({ start: '2027-01-10', end: '2027-01-31', short: true, monthly: false, key: '2027-01-10' });
    expect(c.firstFull).toMatchObject({ key: '2027-02', monthly: true });
  });

  it('空档只有三天以内：不单算，并进后面那一期', () => {
    const c = changeCycle(NATURAL_MONTH, 3, TODAY, true); // 空出 1/1、1/2
    expect(c.first).toMatchObject({ key: '2027-01-01', start: '2027-01-01', end: '2027-02-02', days: 33, fullDays: 31, short: false });
    expect(c.firstFull).toEqual(c.first);
    // 正好四天就单算
    const four = changeCycle(NATURAL_MONTH, 5, TODAY, true);
    expect(four.first).toMatchObject({ start: '2027-01-01', end: '2027-01-04', days: 4, short: true });
  });

  it('连着改两次：还没生效的那次被替掉；改回现在的切法 = 撤销', () => {
    const once = changeCycle(NATURAL_MONTH, 25, TODAY, true).rules;
    const twice = changeCycle(once, 10, TODAY, true);
    expect(twice.rules).toEqual([{ from: '', day: 1 }, { from: '2027-01-01', day: 10 }]);
    const undo = changeCycle(once, 1, TODAY, true);
    expect(undo).toEqual({ rules: [{ from: '', day: 1 }], effect: 'same' });
  });

  it('过渡期里又改一次：过渡期照常走完，再接新的', () => {
    const once = changeCycle(NATURAL_MONTH, 25, TODAY, true).rules;
    const again = changeCycle(once, 5, '2027-01-10', true);
    expect(span(periodOf(again.rules, '2027-01-10'))).toEqual(['2027-01-01', '2027-01-24']);
    expect(again.first).toMatchObject({ start: '2027-01-25', end: '2027-02-04', short: true });
    expect(again.firstFull).toMatchObject({ start: '2027-02-05', end: '2027-03-04' });
    // 12 月还是 12 月
    expect(periodOf(again.rules, TODAY).key).toBe('2026-12');
  });

  it('现在生效的是哪个、有没有等着生效的', () => {
    const rules = changeCycle(NATURAL_MONTH, 25, TODAY, true).rules;
    expect(cycleInForce(rules, TODAY)).toEqual({ day: 1, pending: { from: '2027-01-01', day: 25 } });
    expect(cycleInForce(rules, '2027-01-01')).toEqual({ day: 25 });
    expect(cycleInForce(pay(8), TODAY)).toEqual({ day: 8 });
  });
});

describe('键和翻页', () => {
  it('老键 YYYY-MM 在发薪日周期里 = 从那个月起算的那一期', () => {
    expect(periodByKey(pay(25), '2026-11')?.key).toBe('2026-11-25');
    expect(periodByKey(pay(25), '2026-12')?.key).toBe('2026-12-25');
    expect(periodByKey(pay(31), '2027-02')?.key).toBe('2027-02-28');
    expect(periodByKey(NATURAL_MONTH, '2026-12')?.key).toBe('2026-12');
  });

  it('认不出来的键给 null', () => {
    for (const k of ['', '2026', '12 月', '2026-1']) expect(periodByKey(NATURAL_MONTH, k)).toBeNull();
  });

  it('从某期到某期：早的在前、含两头；太多时只留靠后的', () => {
    expect(periodsBetween(NATURAL_MONTH, '2026-10-20', '2026-12-05').map(p => p.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(periodsBetween(NATURAL_MONTH, '2020-01-01', '2026-12-05', 3).map(p => p.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(periodsBetween(NATURAL_MONTH, '2027-01-01', '2026-12-05')).toEqual([]);
  });

  it('规整规则：乱序、重复、坏数据、超出范围的日子', () => {
    expect(normalizeRules(undefined)).toEqual([{ from: '', day: 1 }]);
    expect(normalizeRules([{ from: '2027-01-01', day: 25 }, { from: '', day: 1 }, null, { from: '昨天', day: 3 }])).toEqual([{ from: '', day: 1 }, { from: '2027-01-01', day: 25 }]);
    expect(normalizeRules([{ from: '', day: 99 }, { from: '2027-01-01', day: 31 }])).toEqual([{ from: '', day: 31 }]); // 钳到 31 之后前后一样，合掉
    expect(normalizeRules([{ from: '2026-05-01', day: 9 }])).toEqual([{ from: '', day: 9 }]); // 第一条补成「从头」
    expect(normalizeRules([{ from: '', day: 1 }, { from: '2027-01-01', day: 5 }, { from: '2027-01-01', day: 8 }])[1]).toEqual({ from: '2027-01-01', day: 8 });
  });
});

describe('这一期要记够几天', () => {
  const DEC = periodOf(NATURAL_MONTH, TODAY);
  it('整期 10 天；早就在记账的不受影响', () => {
    expect(periodTerms(DEC)).toEqual({ start: '2026-12-01', days: 31, late: false, minDays: FULL_PERIOD_MIN_DAYS });
    expect(periodTerms(DEC, '2026-03-01').late).toBe(false);
    expect(periodTerms(DEC, '2026-12-01').late).toBe(false); // 第一天就开始记，不算半路
  });
  it('半路开始记的第一期：从第一笔那天算，天数和门槛一起折', () => {
    expect(periodTerms(DEC, '2026-12-20')).toEqual({ start: '2026-12-20', days: 12, late: true, minDays: 4 });
    expect(periodTerms(DEC, '2026-12-31')).toEqual({ start: '2026-12-31', days: 1, late: true, minDays: 1 });
  });
  it('过渡期按天数折；并进来的长一点的那期不加码', () => {
    const c = changeCycle(NATURAL_MONTH, 25, TODAY, true);
    expect(periodTerms(c.first!).minDays).toBe(8); // 24/31 × 10
    expect(periodTerms(changeCycle(NATURAL_MONTH, 3, TODAY, true).first!).minDays).toBe(FULL_PERIOD_MIN_DAYS);
  });
});
