import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '@/types';
import { buildSettlementData, settleRange, shiftSettleAnchor } from '@/utils/ledgerSettlement';

let seq = 0;
function entry(p: Partial<LedgerEntry> & { direction: LedgerEntry['direction']; amount: number; date: string }): LedgerEntry {
  seq += 1;
  return { id: `e${seq}`, currency: 'CNY', source: 'manual', createdAt: new Date(2026, 0, 1, 0, seq), ...p };
}
const spend = (amount: number, date: string, extra: Partial<LedgerEntry> = {}) => entry({ direction: 'expense', amount, date, type: 'food', ...extra });

// 2025 年 11 月：早就过完的一期，「已过天数」不随跑测试那天变
const ANCHOR = '2025-11-15';
/** 每月 10 号起 */
const PAY10 = [{ from: '', day: 10 }];

describe('月末结算的口径', () => {
  it('范围：自然月 / 发薪日周期 / 周', () => {
    expect(settleRange('month', ANCHOR)).toEqual(['2025-11-01', '2025-11-30']);
    expect(settleRange('month', ANCHOR, PAY10)).toEqual(['2025-11-10', '2025-12-09']);
    expect(settleRange('week', ANCHOR)).toEqual(['2025-11-10', '2025-11-16']); // 11-15 是周六
  });

  it('前后翻：月翻到相邻那一期的第一天，周挪 7 天；换过切法的也照当时的来', () => {
    expect(shiftSettleAnchor('month', ANCHOR, -1)).toBe('2025-10-01');
    expect(shiftSettleAnchor('month', ANCHOR, 1, PAY10)).toBe('2025-12-10');
    expect(shiftSettleAnchor('week', ANCHOR, -1)).toBe('2025-11-08');
    // 12/1 起从自然月换成每月 10 号：11 月后面是 12/1–12/9 的过渡期
    const mixed = [{ from: '', day: 1 }, { from: '2025-12-01', day: 10 }];
    expect(shiftSettleAnchor('month', ANCHOR, 1, mixed)).toBe('2025-12-01');
    expect(settleRange('month', '2025-12-05', mixed)).toEqual(['2025-12-01', '2025-12-09']);
  });

  it('关联了原来那笔的退款：算在原来那笔那期、那一天，退款到账的那期不动', () => {
    const shoes = spend(400, '2025-11-20', { type: 'shopping' });
    const rows = [shoes, spend(30, '2025-11-21'), spend(400, '2025-12-02', { type: 'shopping', refund: true, refundOf: shoes.id }), spend(60, '2025-12-03')];
    const nov = buildSettlementData(rows, 'month', ANCHOR, undefined);
    expect(nov.totalExpense).toBe(30);
    expect(nov.byCat.map(c => c.key)).toEqual(['food']);
    expect(nov.extremes.priciestDay).toEqual({ date: '2025-11-21', amount: 30 });
    expect(nov.refunded).toBe(400);
    expect(buildSettlementData(rows, 'month', '2025-12-15', undefined).totalExpense).toBe(60);
  });

  it('退款冲减支出和它那个类目；转账（还信用卡）不算支出也不算收入', () => {
    const d = buildSettlementData([
      spend(100, '2025-11-02', { note: '聚餐' }),
      spend(30, '2025-11-05', { refund: true, note: '聚餐退款' }),
      spend(400, '2025-11-06', { type: 'shopping', note: '键盘' }),
      spend(200, '2025-11-07', { type: 'study', note: '网课' }),
      spend(50, '2025-11-08', { type: 'study', refund: true }),
      entry({ direction: 'income', amount: 8000, date: '2025-11-10', incomeType: 'labor' }),
      entry({ direction: 'transfer', amount: 3000, date: '2025-11-11', channel: '储蓄卡', toChannel: '信用卡' }),
    ], 'month', ANCHOR, 1000);
    expect(d.totalExpense).toBe(620);
    expect(d.totalIncome).toBe(8000);
    expect(d.byCat.map(c => [c.key, c.amount])).toEqual([['shopping', 400], ['study', 150], ['food', 70]]);
    expect(d.growthSpend).toBe(150);
    expect(d.refunded).toBe(80);
    expect(d.underBudget).toBe(true);
    expect(d.days).toBe(30);
    expect(d.actualDailyAvg).toBeCloseTo(620 / 30, 6);
  });

  it('最贵一笔 / 值不值只看真花出去的：一笔大额退款不会被评成「最贵一笔」', () => {
    const d = buildSettlementData([
      spend(80, '2025-11-02', { note: '火锅', evalWorth: 'worth' }),
      spend(999, '2025-11-03', { refund: true, note: '退了的手机', evalWorth: 'notWorth' }),
      spend(20, '2025-11-04', { evalWorth: 'notWorth' }),
    ], 'month', ANCHOR, undefined);
    expect(d.extremes.priciestEntry).toEqual({ note: '火锅', amount: 80, key: 'food' });
    expect(d.worthCount).toBe(1);
    expect(d.notWorthCount).toBe(1);
    expect(d.totalExpense).toBe(0); // 退得比花得多：按 0，不出负数
  });

  it('某天退回来的比花的多：那天不参评「花得最少的一天」，也不算花钱的一天', () => {
    const d = buildSettlementData([
      spend(50, '2025-11-02'),
      spend(10, '2025-11-03'), spend(40, '2025-11-03', { refund: true }),
      spend(90, '2025-11-04'),
    ], 'month', ANCHOR, undefined);
    expect(d.extremes.priciestDay).toEqual({ date: '2025-11-04', amount: 90 });
    expect(d.extremes.cheapestDay).toEqual({ date: '2025-11-02', amount: 50 });
    expect(d.extremes.zeroDays).toBe(28);
  });

  it('期初余额不算「期间校准过」；对账的差额按重放出来的算', () => {
    const base = [
      entry({ direction: 'income', amount: 1000, date: '2025-11-01', channel: '微信' }),
      spend(200, '2025-11-02', { channel: '微信' }),
    ];
    // 新加一张卡填了余额
    const opening = entry({ direction: 'adjust', amount: 5000, date: '2025-11-03', channel: '招行', balanceAfter: 5000, adjustKind: 'initial' });
    expect(buildSettlementData([...base, opening], 'month', ANCHOR, undefined).uncounted).toBe(0);
    // 老数据：靠备注认的期初余额
    const legacyOpening = entry({ direction: 'adjust', amount: 5000, date: '2025-11-03', note: '初始余额' });
    expect(buildSettlementData([...base, legacyOpening], 'month', ANCHOR, undefined).uncounted).toBe(0);
    // 真对了一次账：账面 800，实际 750
    const reconcile = entry({ direction: 'adjust', amount: -50, date: '2025-11-20', channel: '微信', balanceAfter: 750, adjustKind: 'reconcile' });
    expect(buildSettlementData([...base, opening, reconcile], 'month', ANCHOR, undefined).uncounted).toBe(-50);
    // 对完账之后补记了一笔更早的 30：差额跟着变成 −20（落库的 amount 还是 −50）
    const late = spend(30, '2025-11-10', { channel: '微信' });
    expect(buildSettlementData([...base, opening, reconcile, late], 'month', ANCHOR, undefined).uncounted).toBe(-20);
  });

  it('周预算 = 月预算按天折 7 天', () => {
    const d = buildSettlementData([spend(100, '2025-11-12')], 'week', ANCHOR, 3000);
    expect(d.periodBudget).toBe(700);
    expect(d.underBudget).toBe(true);
    expect(d.label).toBe('11/10 – 11/16');
    // 发薪日周期：除以那一期真正的天数（11/10–12/9 = 30 天）
    expect(buildSettlementData([], 'month', ANCHOR, 3000, 'CNY', PAY10)).toMatchObject({ label: '11/10 – 12/9', periodBudget: 3000, expectedDailyAvg: 100 });
  });
});
