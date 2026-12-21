import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerEntry } from '@/types';
import { replayBalances } from '@/utils/ledgerMath';
import { booksLabel, entryLine, groupByDay, isOpening, refundedMonth } from '@/utils/ledgerRow';

let n = 0;
const entry = (p: Partial<LedgerEntry> & { direction: LedgerEntry['direction']; amount: number }): LedgerEntry => {
  n += 1;
  return { id: `e${n}`, currency: 'CNY', source: 'manual', date: '2026-12-21', createdAt: new Date(2026, 11, 21, 0, n), ...p };
};
const ACCOUNTS: LedgerAccount[] = [
  { id: 'a', name: '招行储蓄卡', kind: 'debit', order: 1, createdAt: new Date() },
  { id: 'b', name: '招行信用卡', kind: 'credit', order: 2, createdAt: new Date() },
  { id: 'c', name: '微信', kind: 'ewallet', order: 3, createdAt: new Date() },
];
const line = (e: LedgerEntry, o: Partial<Parameters<typeof entryLine>[1]> = {}) => entryLine(e, { $: '¥', accounts: ACCOUNTS, ...o });

describe('流水里的一行', () => {
  it('支出：标题用备注，第二行是类别 · 小类 · 账户，和标题一样的不重复', () => {
    expect(line(entry({ direction: 'expense', amount: 28, type: 'food', category: '午饭', note: '牛肉面', channel: '微信' })))
      .toEqual({ tone: 'food', title: '牛肉面', sub: '餐饮 · 午饭 · 微信', amount: '−28', flow: 'out' });
    expect(line(entry({ direction: 'expense', amount: 6, type: 'transport', category: '地铁', note: '地铁', channel: '微信' })).sub).toBe('交通 · 微信');
    expect(line(entry({ direction: 'expense', amount: 6.5, type: 'transport' }))).toMatchObject({ title: '交通', sub: '', amount: '−6.50' });
  });

  it('退款是进账的样子；收入带来源', () => {
    expect(line(entry({ direction: 'expense', refund: true, amount: 68, type: 'shopping', channel: '招行信用卡' })))
      .toMatchObject({ title: '购物退款', sub: '退款 · 购物 · 招行信用卡', amount: '+68', flow: 'in' });
    expect(line(entry({ direction: 'income', amount: 12000, incomeType: 'labor', category: '工资', channel: '招行储蓄卡' })))
      .toMatchObject({ title: '工资', sub: '劳动所得 · 招行储蓄卡', amount: '+12,000' });
  });

  it('转账不带正负号；转进信用账户叫还款；站在某个账户看时按进出带号', () => {
    const t = entry({ direction: 'transfer', amount: 5000, channel: '招行储蓄卡', toChannel: '招行信用卡' });
    expect(line(t)).toMatchObject({ title: '还款', sub: '招行储蓄卡 → 招行信用卡', amount: '5,000', flow: 'move' });
    expect(line(t, { perspective: '招行信用卡' })).toMatchObject({ sub: '从 招行储蓄卡', amount: '+5,000', flow: 'in' });
    expect(line(t, { perspective: '招行储蓄卡' })).toMatchObject({ sub: '到 招行信用卡', amount: '−5,000', flow: 'out' });
    expect(line(entry({ direction: 'transfer', amount: 1, channel: '招行储蓄卡', toChannel: '微信' })).title).toBe('转账');
  });

  it('站在账户里看：不再写自己的名字；前面可以加日期', () => {
    expect(line(entry({ direction: 'expense', amount: 268, type: 'shopping', note: '外套', channel: '招行信用卡' }), { perspective: '招行信用卡', lead: '12/21' }).sub).toBe('12/21 · 购物');
  });

  it('对账：差额按重放的账本算，不是落账时存的那个数', () => {
    const open = entry({ direction: 'adjust', amount: 1200, channel: '微信', balanceAfter: 1200, adjustKind: 'initial', note: '初始余额' });
    const spend = entry({ direction: 'expense', amount: 28, type: 'food', channel: '微信' });
    const fix = entry({ direction: 'adjust', amount: 999, channel: '微信', balanceAfter: 1150 });
    const book = replayBalances([open, spend, fix], ['微信']);
    expect(line(fix, { book })).toMatchObject({ tone: 'book', title: '余额对账', sub: '微信 · 对到 ¥1,150', amount: '−22', flow: 'move' });
    expect(isOpening(open)).toBe(true);
    expect(isOpening(fix)).toBe(false);
    expect(booksLabel([open, fix])).toBe('初始余额 · 对账 2 条');
    expect(booksLabel([fix])).toBe('对账 1 条');
    expect(booksLabel([open])).toBe('初始余额 1 条');
  });
});

describe('按日分组', () => {
  it('退款冲当天的支出，不算进收入；对账另放一堆、不算收支；转账不算', () => {
    const rows = [
      entry({ direction: 'adjust', amount: 50, channel: '微信', balanceAfter: 50 }),
      entry({ direction: 'transfer', amount: 5000, channel: '招行储蓄卡', toChannel: '微信' }),
      entry({ direction: 'expense', refund: true, amount: 68, type: 'shopping' }),
      entry({ direction: 'expense', amount: 268, type: 'shopping' }),
      entry({ direction: 'income', amount: 12000 }),
      entry({ direction: 'expense', amount: 0.1, type: 'food', date: '2026-12-20' }),
      entry({ direction: 'expense', amount: 0.2, type: 'food', date: '2026-12-20' }),
    ];
    const g = groupByDay(rows, rows);
    expect(g.map(x => x.day)).toEqual(['2026-12-21', '2026-12-20']);
    expect(g[0]).toMatchObject({ spent: 200, earned: 12000 });
    expect(g[0].rows).toHaveLength(4);
    expect(g[0].books).toHaveLength(1);
    expect(g[1].spent).toBe(0.3); // 不露浮点尾巴
  });

  it('冲上个月那笔的退款：不算在到账这天头上，行里标明算回哪个月', () => {
    const shoes = entry({ direction: 'expense', amount: 400, type: 'shopping', date: '2026-11-28' });
    const back = entry({ direction: 'expense', refund: true, refundOf: shoes.id, amount: 400, type: 'shopping', date: '2026-12-02' });
    const meal = entry({ direction: 'expense', amount: 30, type: 'food', date: '2026-12-02' });
    const all = [shoes, back, meal];
    expect(refundedMonth(back, all)).toBe('2026-11');
    expect(refundedMonth(meal, all)).toBeNull();
    expect(groupByDay([meal, back], all)[0].spent).toBe(30);
  });
});
