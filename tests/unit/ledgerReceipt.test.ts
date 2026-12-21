import { describe, expect, it } from 'vitest';
import type { LedgerAccount } from '@/types';
import {
  allocate, checkReceipt, itemNote, mainType, normalizeReceipt, readShot, receiptNote, receiptToEntry, settleReceipt, type Receipt,
} from '@/utils/ledgerReceipt';

const TODAY = '2026-12-21';
const acct = (name: string, over: Partial<LedgerAccount> = {}): LedgerAccount => ({
  id: name, name, kind: 'ewallet', order: 0, createdAt: new Date('2026-01-01'), ...over,
} as LedgerAccount);
const ACCOUNTS = [acct('微信'), acct('招行信用卡', { kind: 'credit', tail: '5678' })];
const sum = (xs: number[]) => Math.round(xs.reduce((s, x) => s + x, 0) * 100) / 100;

const store: Receipt = {
  merchant: '便利店', date: '2026-12-21', time: '18:42', channel: '微信', discount: 4, paid: 86.5,
  items: [
    { name: '饭团', amount: 8.5, type: 'food' }, { name: '关东煮', amount: 15, type: 'food' }, { name: '牛奶', amount: 12, type: 'food' },
    { name: '洗衣液', amount: 39.9, type: 'shopping' }, { name: '纸巾', amount: 15.1, type: 'shopping' },
  ],
};

describe('allocate 按比例摊', () => {
  it('加起来正好等于总数，精确到分', () => {
    const out = allocate(store.items.map(i => i.amount), 86.5);
    expect(out).toEqual([8.12, 14.34, 11.47, 38.14, 14.43]);
    expect(sum(out)).toBe(86.5);
  });
  it('除不尽的零头也不丢', () => {
    for (const [xs, total] of [[[1, 1, 1], 1], [[3.33, 3.33, 3.34], 9.99], [[0.01, 100], 50], [[19.9, 19.9, 19.9, 19.9], 59.99]] as Array<[number[], number]>) {
      const out = allocate(xs, total);
      expect(sum(out)).toBe(total);
      expect(out.every(x => x >= 0.01)).toBe(true);
    }
  });
  it('总数比项数的分还少、或者全是 0：不摊', () => {
    expect(allocate([5, 5, 5], 0.02)).toEqual([5, 5, 5]);
    expect(allocate([0, 0], 10)).toEqual([0, 0]);
  });
});

describe('settleReceipt 摊优惠', () => {
  it('票面 − 优惠 = 实付：摊进各项', () => {
    const s = settleReceipt(store);
    expect(s.listed).toBe(90.5);
    expect(s.discount).toBe(4);
    expect(sum(s.rows.map(r => r.amount))).toBe(86.5);
  });
  it('各项已经是优惠后的价：不再减一遍', () => {
    const s = settleReceipt({ ...store, paid: 90.5 });
    expect(s.discount).toBe(0);
    expect(s.rows.map(r => r.amount)).toEqual([8.5, 15, 12, 39.9, 15.1]);
  });
  it('差一两分按实付找平', () => {
    const s = settleReceipt({ ...store, discount: 0, paid: 90.49 });
    expect(sum(s.rows.map(r => r.amount))).toBe(90.49);
    expect(s.discount).toBe(0);
  });
  it('对不上的不硬凑', () => {
    const s = settleReceipt({ ...store, discount: 0, paid: 86.5 });
    expect(sum(s.rows.map(r => r.amount))).toBe(90.5);
  });
  it('没读到实付、只有优惠：按票面减优惠', () => {
    const s = settleReceipt({ ...store, paid: 0 });
    expect(sum(s.rows.map(r => r.amount))).toBe(86.5);
    expect(s.discount).toBe(4);
  });
});

describe('checkReceipt 对总数', () => {
  it('对得上 / 多了 / 少了 / 没读到', () => {
    expect(checkReceipt([50, 36.5], 86.5)).toEqual({ state: 'match', total: 86.5, gap: 0 });
    expect(checkReceipt([50, 40.5], 86.5)).toEqual({ state: 'over', total: 90.5, gap: 4 });
    expect(checkReceipt([50, 30], 86.5)).toEqual({ state: 'under', total: 80, gap: 6.5 });
    expect(checkReceipt([50, 30], 0)).toEqual({ state: 'unknown', total: 80, gap: 0 });
  });
});

describe('合成一笔', () => {
  it('记到占得最多的那一类，备注是商家', () => {
    expect(mainType(store.items)).toBe('shopping');
    expect(receiptToEntry(store)).toEqual({
      direction: 'expense', amount: 86.5, type: 'shopping', category: '', note: '便利店', date: '2026-12-21', channel: '微信',
    });
  });
  it('没有商家：用第一项 等 N 项', () => {
    expect(receiptNote({ merchant: '', items: store.items })).toBe('饭团 等 5 项');
    expect(receiptNote({ merchant: '', items: store.items.slice(0, 1) })).toBe('饭团');
  });
  it('逐项的备注带商家，重复的不叠', () => {
    expect(itemNote('饭团', '便利店')).toBe('饭团 · 便利店');
    expect(itemNote('便利店饭团', '便利店')).toBe('便利店饭团');
    expect(itemNote('  ', '便利店')).toBe('便利店');
  });
});

describe('normalizeReceipt 模型给的不可信', () => {
  it('负数的项算优惠；字符串金额、没名字、乱写的类别都收得住', () => {
    const r = normalizeReceipt({
      merchant: ' 罗森 便利店 ', date: '2026-12-20', time: '18:42:07', channel: '招商银行信用卡(5678)', discount: 0, paid: '¥86.50',
      items: [{ name: '饭团', amount: '8.50', type: 'food' }, { name: '', amount: 82, type: 'snack' }, { name: '满减', amount: -4 }, { name: '送的', amount: 0 }, null],
    }, ACCOUNTS, TODAY)!;
    expect(r).toEqual({
      merchant: '罗森 便利店', date: '2026-12-20', time: '18:42', channel: '招行信用卡', discount: 4, paid: 86.5,
      items: [{ name: '饭团', amount: 8.5, type: 'food' }, { name: '没写名字的一项', amount: 82, type: 'other' }],
    });
    expect(settleReceipt(r).discount).toBe(4);
  });
  it('离谱的日期不收；什么都没有返回 null', () => {
    expect(normalizeReceipt({ paid: 20, date: '2019-01-01' }, [], TODAY)?.date).toBeUndefined();
    expect(normalizeReceipt({ merchant: '某店', items: [], paid: 0 }, [], TODAY)).toBeNull();
  });
});

describe('readShot 一张图是小票还是几笔账', () => {
  it('两项以上 → 小票卡', () => {
    const out = readShot({ object: { kind: 'receipt', merchant: '超市', paid: 30, items: [{ name: 'a', amount: 10, type: 'food' }, { name: 'b', amount: 20, type: 'home' }] } }, ACCOUNTS, TODAY);
    expect(out.entries).toEqual([]);
    expect(out.receipt?.items).toHaveLength(2);
  });
  it('付款成功页（没有明细）→ 普通的一笔', () => {
    const out = readShot({ object: { kind: 'receipt', merchant: '瑞幸咖啡', type: 'food', paid: 18, channel: '微信', items: [] } }, ACCOUNTS, TODAY);
    expect(out.receipt).toBeUndefined();
    expect(out.entries).toEqual([{ direction: 'expense', amount: 18, type: 'food', category: '', note: '瑞幸咖啡', channel: '微信' }]);
  });
  it('账单列表 → 几笔；不听话直接给数组的也认', () => {
    const rows = [{ direction: 'expense', amount: 12, type: 'food', note: '早餐' }, { direction: 'income', amount: 8000, incomeType: 'labor', note: '工资' }];
    expect(readShot({ object: { kind: 'list', entries: rows } }, ACCOUNTS, TODAY).entries).toHaveLength(2);
    expect(readShot({ list: rows }, ACCOUNTS, TODAY).entries.map(e => e.direction)).toEqual(['expense', 'income']);
  });
  it('什么也没读出来', () => {
    expect(readShot({ object: null }, ACCOUNTS, TODAY)).toEqual({ entries: [] });
    expect(readShot({ object: { kind: 'list', entries: [] } }, ACCOUNTS, TODAY)).toEqual({ entries: [] });
  });
});
