import { describe, expect, it } from 'vitest';
import type { Budget, LedgerEntry } from '@/types';
import { changeCycle, NATURAL_MONTH, periodOf, type CycleRule } from '@/utils/ledgerPeriods';
import { budgetLocked, budgetPulse, carriedBudget, cycleChangeNote, rekeyBudgets, rewardLimitOf, withLimit, withoutLimit } from '@/utils/ledgerBudget';

let seq = 0;
const row = (p: Partial<LedgerEntry> & { amount: number; date: string }): LedgerEntry => ({
  id: `b${++seq}`, direction: 'expense', type: 'food', currency: 'CNY', source: 'manual', createdAt: new Date(2026, 0, 1, 0, seq), ...p,
});
const budget = (period: string, monthlyLimit: number, extra: Partial<Budget> = {}): Budget =>
  ({ id: period, period, monthlyLimit, createdAt: new Date(2026, 10, 1), ...extra });

const DEC = periodOf(NATURAL_MONTH, '2026-12-21');

describe('奖励按期初定下的数判', () => {
  it('头 3 天随便改，改了都算数；第 4 天起锁住，再改只动显示', () => {
    const first = withLimit(undefined, DEC, 3000, '2026-12-01');
    expect(first).toMatchObject({ period: '2026-12', monthlyLimit: 3000, baseline: 3000, baselineOn: '2026-12-01' });
    const third = withLimit(first, DEC, 3500, '2026-12-03');
    expect(third).toMatchObject({ monthlyLimit: 3500, baseline: 3500 });
    expect(budgetLocked(third, '2026-12-03')).toBe(false);
    expect(budgetLocked(third, '2026-12-04')).toBe(true);
    const late = withLimit(third, DEC, 9000, '2026-12-30');
    expect(late).toMatchObject({ monthlyLimit: 9000, baseline: 3500 });
    expect(rewardLimitOf(late)).toBe(3500);
  });

  it('月中才第一次定：从那天起也有 3 天可以改', () => {
    const b = withLimit(undefined, DEC, 2000, '2026-12-15');
    expect(withLimit(b, DEC, 2200, '2026-12-17').baseline).toBe(2200);
    expect(withLimit(b, DEC, 2200, '2026-12-18').baseline).toBe(2000);
  });

  it('沿用来的：算期初就定下了，过了头 3 天再改不动标准；但在「新的一程」规划窗里定的算数', () => {
    const carried = carriedBudget([budget('2026-11', 3000)], NATURAL_MONTH, DEC)!;
    expect(carried).toMatchObject({ period: '2026-12', monthlyLimit: 3000, carriedFrom: '2026-11', baseline: 3000, baselineOn: '2026-12-01' });
    const edited = withLimit(carried, DEC, 4000, '2026-12-10');
    expect(edited).toMatchObject({ monthlyLimit: 4000, baseline: 3000 });
    expect(edited).not.toHaveProperty('carriedFrom'); // 亲手定过，不再说「沿用上期」
    expect(withLimit(carried, DEC, 4000, '2026-12-10', { asGoal: true })).toMatchObject({ baseline: 4000, baselineOn: '2026-12-10' });
  });

  it('升级前就有的预算（没有期初值）：过了头 3 天按它当时的数锁住', () => {
    expect(withLimit(budget('2026-12', 3000), DEC, 5000, '2026-12-21')).toMatchObject({ monthlyLimit: 5000, baseline: 3000 });
    expect(withLimit(budget('2026-12', 3000), DEC, 5000, '2026-12-02')).toMatchObject({ baseline: 5000 });
    expect(rewardLimitOf(budget('2026-12', 3000))).toBe(3000);
  });

  it('删了再定一个高的：奖励照旧按原来那个判', () => {
    const b = withLimit(undefined, DEC, 3000, '2026-12-01');
    const gone = withoutLimit(b, DEC, '2026-12-28');
    expect(gone).toMatchObject({ period: '2026-12', baseline: 3000, removedOn: '2026-12-28' });
    expect(gone).not.toHaveProperty('monthlyLimit');
    expect(rewardLimitOf(gone)).toBeUndefined();
    const back = withLimit(gone, DEC, 9000, '2026-12-29');
    expect(back).toMatchObject({ monthlyLimit: 9000, baseline: 3000 });
    expect(back).not.toHaveProperty('removedOn');
    // 老数据删掉时也先把数记下来
    expect(withoutLimit(budget('2026-12', 3000, { savingsGoal: 500 }), DEC, '2026-12-28')).toMatchObject({ baseline: 3000, baselineOn: '2026-12-01' });
    expect(withoutLimit(budget('2026-12', 3000, { savingsGoal: 500 }), DEC, '2026-12-28')).not.toHaveProperty('savingsGoal');
  });
});

describe('新的一期沿用上期预算', () => {
  it('只沿用花费上限，省钱挑战不带；这一期已经有了就不动', () => {
    const c = carriedBudget([budget('2026-11', 3000, { savingsGoal: 500, savingsGoalEdits: 1 })], NATURAL_MONTH, DEC)!;
    expect(c).not.toHaveProperty('savingsGoal');
    expect(carriedBudget([budget('2026-11', 3000), budget('2026-12', 1)], NATURAL_MONTH, DEC)).toBeNull();
  });

  it('中间空了几期：往前找，最多 12 期', () => {
    expect(carriedBudget([budget('2026-08', 1800)], NATURAL_MONTH, DEC)).toMatchObject({ monthlyLimit: 1800, carriedFrom: '2026-08' });
    expect(carriedBudget([budget('2025-11', 1800)], NATURAL_MONTH, DEC)).toBeNull();
  });

  it('上期亲手删掉的：不沿用，也不往更早的找；这一期自己删掉的不会又长回来', () => {
    const gone = withoutLimit(budget('2026-11', 3000), periodOf(NATURAL_MONTH, '2026-11-15'), '2026-11-20');
    expect(carriedBudget([budget('2026-10', 3000), gone], NATURAL_MONTH, DEC)).toBeNull();
    const here = withoutLimit(budget('2026-12', 3000), DEC, '2026-12-21');
    expect(carriedBudget([budget('2026-11', 3000), here], NATURAL_MONTH, DEC)).toBeNull();
  });

  it('过渡期按天数折算，记着原数；再往下一期用回整数', () => {
    const { rules } = changeCycle(NATURAL_MONTH, 25, '2026-12-21', true);
    const gap = periodOf(rules, '2027-01-10');
    const short = carriedBudget([budget('2026-12', 3000)], rules, gap)!;
    expect(short).toMatchObject({ period: '2027-01-01', monthlyLimit: 2323, fullLimit: 3000, baseline: 2323 });
    const full = carriedBudget([budget('2026-12', 3000), short], rules, periodOf(rules, '2027-01-25'))!;
    expect(full).toMatchObject({ period: '2027-01-25', monthlyLimit: 3000, carriedFrom: '2027-01-01' });
    expect(full).not.toHaveProperty('fullLimit');
  });

  it('过渡期 / 半路开始的第一期自己填的数：下一期按天数放大，取整到 10', () => {
    const { rules } = changeCycle(NATURAL_MONTH, 25, '2026-12-21', true);
    const own = withLimit(undefined, periodOf(rules, '2027-01-10'), 2000, '2027-01-02');
    expect(carriedBudget([own], rules, periodOf(rules, '2027-01-25'))).toMatchObject({ monthlyLimit: 2580 }); // 2000 × 31/24
    // 12/20 才开始记账、给剩下 12 天定了 1200 → 1 月 3100
    expect(carriedBudget([budget('2026-12', 1200)], NATURAL_MONTH, periodOf(NATURAL_MONTH, '2027-01-05'), '2026-12-20')).toMatchObject({ monthlyLimit: 3100 });
  });
});

describe('升级：发薪日用户的老键换成新键', () => {
  const PAY25: CycleRule[] = [{ from: '', day: 25 }];
  it('起始月 → 起始日，沿用来源一起换；自然月的一行都不碰', () => {
    const { next, dropped } = rekeyBudgets([budget('2026-10', 3000), budget('2026-11', 3000, { carriedFrom: '2026-10' })], PAY25);
    expect(dropped).toEqual(['2026-10', '2026-11']);
    expect(next.map(b => [b.id, b.period, b.carriedFrom])).toEqual([['2026-10-25', '2026-10-25', undefined], ['2026-11-25', '2026-11-25', '2026-10-25']]);
    expect(rekeyBudgets([budget('2026-10', 3000)], NATURAL_MONTH)).toEqual({ next: [], dropped: [] });
  });
  it('新键那一行已经在了：留新的，丢老的', () => {
    const { next, dropped } = rekeyBudgets([budget('2026-11', 1), budget('2026-11-25', 2)], PAY25);
    expect(next).toEqual([]);
    expect(dropped).toEqual(['2026-11']);
  });
});

describe('花到哪了', () => {
  /** 老用户：这一期之前就有账 */
  const OLD = row({ amount: 1, date: '2026-01-05' });

  it('今天还能花 =（预算 − 之前花的）÷ 剩下的天数 − 今天花的', () => {
    const p = budgetPulse([OLD, row({ amount: 900, date: '2026-12-10' }), row({ amount: 40, date: '2026-12-21' })], DEC, 3100, '2026-12-21');
    expect(p).toMatchObject({ spent: 940, left: 2160, before: 900, today: 40, ahead: 0, daysLeft: 11, dayNo: 21, days: 31, perDay: 100 });
    expect(p.todayLeft).toBe(160); // 2200 / 11 − 40
  });

  it('提前记在后面的（房租 12/28）先扣掉，不会让今天看着很宽裕', () => {
    const p = budgetPulse([OLD, row({ amount: 900, date: '2026-12-10' }), row({ amount: 1100, date: '2026-12-28' })], DEC, 3100, '2026-12-21');
    expect(p).toMatchObject({ spent: 2000, ahead: 1100, left: 1100, todayLeft: 100 });
  });

  it('今天花多了为负；整期都花完了是 0（不是负几千）', () => {
    expect(budgetPulse([OLD, row({ amount: 500, date: '2026-12-21' })], DEC, 1100, '2026-12-21').todayLeft).toBe(-400);
    expect(budgetPulse([OLD, row({ amount: 5000, date: '2026-12-02' })], DEC, 3000, '2026-12-21')).toMatchObject({ left: -2000, todayLeft: 0 });
  });

  it('转账、收入、对账不算；关联的退款冲原来那笔所在的那期', () => {
    const nov = row({ amount: 200, date: '2026-11-20' });
    const p = budgetPulse([
      nov, row({ amount: 200, date: '2026-12-05', refund: true, refundOf: nov.id }),
      row({ amount: 9999, date: '2026-12-06', direction: 'transfer', type: undefined }), row({ amount: 8000, date: '2026-12-10', direction: 'income', type: undefined }),
      row({ amount: 60, date: '2026-12-07' }), row({ amount: 10, date: '2026-12-08', refund: true }),
    ], DEC, 3000, '2026-12-21');
    expect(p.spent).toBe(50);
  });

  it('照这个速度会花多少：一次性的大额不按天外推；头几天看不出来就不给', () => {
    const daily = Array.from({ length: 20 }, (_, i) => row({ amount: 50, date: `2026-12-${String(i + 1).padStart(2, '0')}` }));
    expect(budgetPulse([OLD, ...daily], DEC, 3000, '2026-12-20').projected).toBe(1550);
    // 12/3 交了 1500 房租：只加一次
    expect(budgetPulse([OLD, ...daily, row({ amount: 1500, date: '2026-12-03' })], DEC, 3000, '2026-12-20').projected).toBe(3050);
    expect(budgetPulse([OLD, row({ amount: 500, date: '2026-12-02' })], DEC, 3000, '2026-12-04')).not.toHaveProperty('projected');
  });

  it('半路开始记的第一期：天数从第一笔那天算', () => {
    const p = budgetPulse([row({ amount: 30, date: '2026-12-20' })], DEC, 1200, '2026-12-21');
    expect(p).toMatchObject({ days: 12, dayNo: 2, daysLeft: 11, perDay: 100 });
  });
});

describe('改周期之前先说清楚会怎样', () => {
  const note = (rules: readonly CycleRule[], day: number, used: boolean, limit?: number) =>
    cycleChangeNote(changeCycle(rules, day, '2026-12-21', used), periodOf(rules, '2026-12-21'), day, limit, '¥');
  it('下一期起生效，带过渡期和折算后的预算', () => {
    expect(note(NATURAL_MONTH, 25, true, 3000)).toBe('这一期照旧到 12/31；1/1 – 1/24 是过渡，预算按天数折成 ¥2,323；1/25 起每期 25 号到下月 24 号。');
    expect(note(NATURAL_MONTH, 25, true)).toBe('这一期照旧到 12/31；1/1 – 1/24 是过渡；1/25 起每期 25 号到下月 24 号。');
  });
  it('空档并进下一期 / 正好对齐 / 马上生效 / 撤销', () => {
    expect(note(NATURAL_MONTH, 3, true)).toBe('这一期照旧到 12/31；下一期 1/1 – 2/2（前面空出来的 2 天并进去）；之后每期 3 号到下月 2 号。');
    expect(note(NATURAL_MONTH, 10, false)).toBe('马上生效，每期 10 号到下月 9 号。');
    expect(note(NATURAL_MONTH, 31, false)).toBe('马上生效，每期从 31 号起（没有 31 号的月份按月底）。');
    const pending = changeCycle(NATURAL_MONTH, 25, '2026-12-21', true).rules;
    expect(note(pending, 1, true)).toBe('下一期不改了，还是按自然月算。');
  });
});
