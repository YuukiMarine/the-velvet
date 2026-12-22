import { describe, expect, it } from 'vitest';
import type { LedgerAccount } from '@/types';
import { batchTotals, blankRow, changeKind, isBlankRow, rowFromParsed, rowLine, rowMissing, rowToEntry, type BatchRow } from '@/utils/ledgerBatch';
import type { LedgerParsed } from '@/utils/ledgerParse';

const D = { expense: '微信', income: '招行储蓄卡' };
const TODAY = '2026-12-21';
const SOURCES = ['工资', '兼职', '红包'];
const from = (p: Omit<LedgerParsed, 'note'> & { note?: string }): BatchRow => rowFromParsed(1, { note: '', ...p }, D, SOURCES, TODAY);
const row = (p: Partial<BatchRow> = {}): BatchRow => ({ ...blankRow(1, D, TODAY), expr: '28', ...p });

describe('一次记好几笔：解析出来的一笔 → 一行', () => {
  it('没说账户的，预选这个方向上次用的；转账两头不猜', () => {
    expect(from({ direction: 'expense', amount: 28, type: 'food', note: '午饭' }))
      .toMatchObject({ kind: 'expense', expr: '28', type: 'food', channel: '微信', date: TODAY, note: '午饭' });
    expect(from({ direction: 'income', amount: 200, note: '红包' }))
      .toMatchObject({ kind: 'income', channel: '招行储蓄卡', incomeSource: '红包' });
    expect(from({ direction: 'transfer', amount: 3000, toChannel: '招行信用卡' }))
      .toMatchObject({ kind: 'transfer', channel: '', toChannel: '招行信用卡' });
  });

  it('退款单独一种；工资没写来源也认得出', () => {
    expect(from({ direction: 'expense', refund: true, amount: 68, type: 'shopping' }).kind).toBe('refund');
    expect(from({ direction: 'income', amount: 8000, incomeType: 'labor', note: '到账' }).incomeSource).toBe('工资');
  });

  it('没读出金额就空着，不写 0', () => {
    expect(from({ direction: 'expense', amount: 0, type: 'food' }).expr).toBe('');
  });
});

describe('一行还差什么', () => {
  it('金额要大于 0（式子算完再看）', () => {
    expect(rowMissing(row())).toBeNull();
    expect(rowMissing(row({ expr: '' }))).toBe('多少钱');
    expect(rowMissing(row({ expr: '20−20' }))).toBe('多少钱');
  });

  it('转账要两头齐、不能是同一个', () => {
    const t = (channel: string, toChannel: string) => rowMissing(row({ kind: 'transfer', channel, toChannel }));
    expect(t('', '')).toBe('从哪个账户转到哪个');
    expect(t('', '微信')).toBe('从哪个账户转出');
    expect(t('微信', '')).toBe('转进哪个账户');
    expect(t('微信', '微信')).toBe('两头不能是同一个账户');
    expect(t('招行储蓄卡', '微信')).toBeNull();
  });

  it('刚加的空行收起来就丢掉；写了备注的留着', () => {
    expect(isBlankRow(blankRow(1, D, TODAY))).toBe(true);
    expect(isBlankRow({ ...blankRow(1, D, TODAY), note: '奶茶' })).toBe(false);
  });
});

describe('一行怎么写', () => {
  const acc = (name: string, kind: LedgerAccount['kind']): LedgerAccount => ({ id: name, name, kind, order: 1, createdAt: new Date(2026, 0, 1) });
  const ALL = [acc('招行储蓄卡', 'debit'), acc('招行信用卡', 'credit'), acc('微信', 'ewallet')];
  const line = (p: Partial<BatchRow>) => rowLine(row(p), ALL, TODAY);
  it('支出 / 退款 / 收入', () => {
    expect(line({ kind: 'expense', type: 'food', note: '午饭' })).toMatchObject({ title: '午饭', what: '餐饮', money: '−28', tone: 'out', icon: 'food', tint: 'food' });
    expect(line({ kind: 'expense', type: 'food', note: '', category: '咖啡' })).toMatchObject({ title: '咖啡' });
    expect(line({ kind: 'refund', type: 'food', note: '' })).toMatchObject({ what: '退款', money: '+28', tone: 'in', icon: 'refund' });
    expect(line({ kind: 'income', note: '', incomeSource: '红包' })).toMatchObject({ title: '红包', what: '红包', money: '+28', tone: 'in' });
  });
  it('转进欠款账户的叫还款', () => {
    expect(line({ kind: 'transfer', note: '', channel: '招行储蓄卡', toChannel: '招行信用卡' })).toMatchObject({ title: '还招行信用卡', what: '还款', money: '28', tone: 'move' });
    expect(line({ kind: 'transfer', note: '', channel: '招行储蓄卡', toChannel: '' })).toMatchObject({ title: '转账', what: '转账' });
    expect(line({ kind: 'transfer', note: '', channel: '招行储蓄卡', toChannel: '' }).sub).toContain('？');
  });
});

describe('换方向', () => {
  it('账户还是预选的那个就跟着换；自己挑过的不动', () => {
    expect(changeKind(row(), 'income', D).channel).toBe('招行储蓄卡');
    expect(changeKind(row(), 'transfer', D).channel).toBe('');
    expect(changeKind(row({ channel: '现金' }), 'income', D).channel).toBe('现金');
  });

  it('从转账换回来：到账那头清掉，不留脏值', () => {
    expect(changeKind(row({ kind: 'transfer', channel: '招行储蓄卡', toChannel: '微信' }), 'expense', D).toChannel).toBe('');
  });
});

describe('合计与落账', () => {
  it('退款冲支出，转账单独算，没填金额的不算', () => {
    expect(batchTotals([row(), row({ expr: '15.5' }), row({ kind: 'refund', expr: '8' }), row({ kind: 'income', expr: '200' }), row({ kind: 'transfer', expr: '3000' }), row({ expr: '' })]))
      .toEqual({ expense: 35.5, income: 200, transfer: 3000 });
  });

  it('每一种都只带自己的字段', () => {
    expect(rowToEntry(row({ category: '午饭', note: ' 牛肉面 ' }), 'ai')).toEqual({
      direction: 'expense', amount: 28, date: TODAY, source: 'ai', note: '牛肉面', type: 'food', category: '午饭', channel: '微信',
    });
    expect(rowToEntry(row({ kind: 'refund' }), 'ai')).toMatchObject({ direction: 'expense', refund: true });
    expect(rowToEntry(row({ kind: 'income', incomeSource: '工资', channel: '招行储蓄卡' }), 'manual')).toMatchObject({
      direction: 'income', incomeType: 'labor', category: '工资', channel: '招行储蓄卡',
    });
    const t = rowToEntry(row({ kind: 'transfer', channel: '招行储蓄卡', toChannel: '微信' }), 'manual');
    expect(t).toMatchObject({ direction: 'transfer', channel: '招行储蓄卡', toChannel: '微信' });
    expect(t).not.toHaveProperty('type');
  });
});
