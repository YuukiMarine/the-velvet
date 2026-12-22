import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerEntry } from '@/types';
import type { Receipt } from '@/utils/ledgerReceipt';
import {
  batchDigest, batchInputs, batchReady, batchRows, batchTotalText, bulkReceipt, coveredAmounts, ledgerBatchDraft, looksLikeBill, pinDay, receiptCheck,
  receiptDigest, receiptDraft, receiptDraftLine, receiptInputs, receiptItems, receiptReady, savedTotalText, saysBill, shotCard,
} from '@/utils/navigatorReceipt';

const TODAY = '2026-12-21';
const acc = (name: string, kind: LedgerAccount['kind'], order: number): LedgerAccount => ({ id: name, name, kind, order, createdAt: new Date(2026, 0, 1) });
const ACCOUNTS = [acc('微信', 'ewallet', 1), acc('花呗', 'credit', 2), acc('招行储蓄卡', 'debit', 3)];
const last: LedgerEntry = { id: 'x', direction: 'expense', amount: 9, type: 'food', channel: '花呗', currency: 'CNY', source: 'manual', date: TODAY, createdAt: new Date(2026, 11, 20) };
const wage: LedgerEntry = { id: 'y', direction: 'income', amount: 9, channel: '招行储蓄卡', currency: 'CNY', source: 'manual', date: TODAY, createdAt: new Date(2026, 11, 10) };
const BOOK = { entries: [last, wage], accounts: ACCOUNTS };
const leaks = (t: string) => ACCOUNTS.map(a => a.name).filter(x => t.includes(x));

const SHOP: Receipt = {
  merchant: '便利店', date: '2026-12-20', time: '18:42', discount: 4, paid: 86.5,
  items: [
    { name: '饭团', amount: 12.5, type: 'food' }, { name: '牛奶', amount: 18, type: 'food' }, { name: '洗衣液', amount: 39, type: 'shopping' },
    { name: '纸巾', amount: 13, type: 'shopping' }, { name: '口香糖', amount: 8, type: 'food' },
  ],
};

describe('一张小票 → 一张卡', () => {
  it('没印付款方式：预选上次记支出用的账户，写进草稿', () => {
    expect(receiptDraft(SHOP, BOOK, 'm1')).toMatchObject({ kind: 'receipt', how: 'each', shotId: 'm1', receipt: { channel: '花呗' } });
    expect(receiptDraft({ ...SHOP, channel: '微信' }, BOOK).receipt.channel).toBe('微信');
    expect(receiptDraft(SHOP, { entries: [], accounts: ACCOUNTS }).receipt).not.toHaveProperty('channel');
  });

  it('逐项：优惠摊进各项，加起来正好是实付，一项一笔', () => {
    const d = receiptDraft(SHOP, BOOK);
    expect(receiptCheck(d)).toEqual({ state: 'match', total: 86.5, gap: 0 });
    expect(receiptReady(d)).toBe(true);
    const rows = receiptInputs(d, ACCOUNTS, TODAY);
    expect(rows).toHaveLength(5);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBeCloseTo(86.5, 5);
    expect(rows[0]).toMatchObject({ direction: 'expense', type: 'food', date: '2026-12-20', channel: '花呗', source: 'ai', note: '饭团 · 便利店' });
  });

  it('合成一笔：实付、占得最多的那一类、商家当备注', () => {
    const d = { ...receiptDraft(SHOP, BOOK), how: 'one' as const };
    expect(receiptItems(d)).toEqual([{ name: '便利店', amount: 86.5, type: 'shopping' }]);
    expect(receiptInputs(d, ACCOUNTS, TODAY)).toHaveLength(1);
  });

  it('对不上实付：不能一键记；合成一笔就按实付', () => {
    const d = receiptDraft({ ...SHOP, paid: 80, discount: 0 }, BOOK);
    expect(receiptCheck(d)).toMatchObject({ state: 'over', gap: 10.5 });
    expect(receiptReady(d)).toBe(false);
    expect(receiptReady({ ...d, how: 'one' })).toBe(true);
    expect(receiptReady(receiptDraft({ ...SHOP, paid: 0, discount: 0 }, BOOK))).toBe(true); // 没读到实付：没得对
  });

  it('账户后来改名 / 删了：不带，不新建', () => {
    const d = receiptDraft(SHOP, BOOK);
    expect(receiptInputs(d, ACCOUNTS.filter(a => a.name !== '花呗'), TODAY)[0]).not.toHaveProperty('channel');
  });

  it('票上没印日期：记在今天', () => {
    const { date: _d, ...rest } = SHOP;
    void _d;
    expect(receiptInputs(receiptDraft(rest, BOOK), ACCOUNTS, TODAY)[0].date).toBe(TODAY);
  });
});

describe('账单截图里的几笔', () => {
  const d = ledgerBatchDraft([
    { direction: 'expense', amount: 15, type: 'food', note: '早餐' },
    { direction: 'income', amount: 200, incomeType: 'other', note: '红包' },
    { direction: 'transfer', amount: 500, note: '', channel: '招行储蓄卡', toChannel: '花呗' },
  ], BOOK, 'm2');

  it('没说账户的，支出 / 收入各预选上次用的；转账不猜', () => {
    expect(d.rows.map(r => r.channel)).toEqual(['花呗', '招行储蓄卡', '招行储蓄卡']);
    const rows = batchRows(d, ACCOUNTS, ['工资', '红包'], TODAY);
    expect(batchReady(rows)).toBe(true);
    expect(batchTotalText(rows)).toBe('支出 ¥15、收入 ¥200、转账 ¥500');
    expect(batchInputs(rows)[1]).toMatchObject({ direction: 'income', category: '红包', source: 'ai' });
  });

  it('转账缺一头就不能一键记', () => {
    const lack = ledgerBatchDraft([{ direction: 'transfer', amount: 500, note: '' }], BOOK);
    expect(batchReady(batchRows(lack, ACCOUNTS, [], TODAY))).toBe(false);
    // 记着的账户后来删了：同样算缺
    expect(batchReady(batchRows(d, ACCOUNTS.filter(a => a.name !== '花呗'), [], TODAY))).toBe(false);
  });
});

describe('给模型看的几行：不带账户名', () => {
  it('小票 / 账单', () => {
    const r = receiptDraft({ ...SHOP, channel: '微信' }, BOOK);
    const b = ledgerBatchDraft([{ direction: 'expense', amount: 15, type: 'food', note: '早餐' }, { direction: 'transfer', amount: 500, note: '', channel: '招行储蓄卡', toChannel: '花呗' }], BOOK);
    const texts = [...receiptDigest(r), receiptDraftLine(r), ...batchDigest(b)];
    expect(texts[0]).toBe('便利店，5 项，合计 ¥86.5，和实付对得上');
    expect(texts.flatMap(leaks)).toEqual([]);
    expect(receiptDraftLine(receiptDraft({ ...SHOP, paid: 80, discount: 0 }, BOOK))).toContain('先看看');
  });
});

describe('哪张照片值得按小票再读一遍', () => {
  it('消费凭证', () => {
    for (const t of ['一张便利店小票，合计 90.5，实付 86.5', '微信支付截图：支付成功 ¥28.00', '一张餐厅结账单，共 238 元', '支付宝账单列表，12 月 20 日……-15.00']) expect(looksLikeBill(t), t).toBe(true);
  });
  it('有价格但不是账 / 没有钱', () => {
    for (const t of ['一双跑鞋的商品页，售价 ¥399', '一份菜单：拿铁 28 元、美式 22 元', '跑步截图：总计 5.2 公里，用时 31 分钟', '一只橘猫趴在窗台上']) expect(looksLikeBill(t), t).toBe(false);
  });
  it('他说了要记账：有钱数就读', () => {
    expect(saysBill('帮我记一笔')).toBe(true);
    expect(saysBill('这双鞋怎么样')).toBe(false);
    expect(looksLikeBill('一双跑鞋的商品页，售价 ¥399', '帮我记账')).toBe(true);
  });
});

describe('小票卡盖住的金额', () => {
  it('各项（票面价、摊完的价）、合计、实付都算', () => {
    const nums = coveredAmounts(receiptDraft(SHOP, BOOK));
    for (const x of [86.5, 90.5, 12.5, 39]) expect(nums).toContain(x);
    expect(nums).not.toContain(28);
    expect(coveredAmounts(ledgerBatchDraft([{ direction: 'expense', amount: 15, type: 'food', note: '早餐' }], BOOK))).toEqual([15]);
  });
});

describe('照片读出来的 → 哪一种卡', () => {
  const lunch = { direction: 'expense', amount: 28, type: 'food', note: '午饭' } as const;
  it('有小票开小票卡；几笔开批量卡；一笔就是平常那张记账卡；什么都没有就不开', () => {
    expect(shotCard({ receipt: SHOP, entries: [] }, BOOK, TODAY, 'm1')).toMatchObject({ kind: 'receipt', shotId: 'm1' });
    expect(shotCard({ entries: [lunch, { ...lunch, amount: 16, note: '咖啡' }] }, BOOK, TODAY, 'm1')).toMatchObject({ kind: 'ledgerBatch', shotId: 'm1', rows: [{ amount: 28 }, { amount: 16 }] });
    expect(shotCard({ entries: [lunch] }, BOOK, TODAY)).toMatchObject({ kind: 'ledger', amount: 28, note: '午饭', channel: '花呗' });
    expect(shotCard({ entries: [] }, BOOK, TODAY)).toBeNull();
  });
});

describe('卡放过了夜', () => {
  const YESTERDAY = '2026-12-20';
  it('没写日期的算开卡那天的；写了日期的、当天点头的不动', () => {
    const one = shotCard({ entries: [{ direction: 'expense', amount: 28, type: 'food', note: '午饭' }] }, BOOK, YESTERDAY)!;
    expect(pinDay(one, YESTERDAY, TODAY)).toMatchObject({ date: YESTERDAY });
    expect(pinDay(one, TODAY, TODAY)).toBe(one);
    expect(pinDay({ ...one, date: '2026-12-18' }, YESTERDAY, TODAY)).toMatchObject({ date: '2026-12-18' });
    const { date: _d, ...undated } = SHOP;
    void _d;
    expect(pinDay(receiptDraft(undated, BOOK), YESTERDAY, TODAY).receipt.date).toBe(YESTERDAY);
    const two = ledgerBatchDraft([{ direction: 'expense', amount: 28, note: '' }, { direction: 'expense', amount: 16, note: '', date: '2026-12-19' }], BOOK);
    expect(pinDay(two, YESTERDAY, TODAY).rows.map(r => r.date)).toEqual([YESTERDAY, '2026-12-19']);
  });
  it('别的卡原样返回', () => {
    const todo = { kind: 'todo', title: '背单词' };
    expect(pinDay(todo, YESTERDAY, TODAY)).toBe(todo);
  });
});

describe('在表里存完之后的那句', () => {
  const saved = (p: Partial<LedgerEntry> & { amount: number }): LedgerEntry => ({ ...last, id: String(p.amount), ...p });
  it('按真正存下来的几笔算：退款冲支出，转账单独算', () => {
    expect(savedTotalText([saved({ amount: 28 }), saved({ amount: 16 })])).toBe('支出 ¥44');
    expect(bulkReceipt(2, savedTotalText([saved({ amount: 28 }), saved({ amount: 16 })]))).toBe('已记下 2 笔：支出 ¥44。');
    const mixed = savedTotalText([saved({ amount: 100 }), saved({ amount: 30, refund: true }), saved({ amount: 8000, direction: 'income' }), saved({ amount: 500, direction: 'transfer', toChannel: '微信' })]);
    expect(mixed).toContain('支出 ¥70');
    expect(mixed).toContain('收入 ¥8,000');
    expect(mixed).toContain('500');
  });
});
