import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerAccountKind, LedgerEntry } from '@/types';
import {
  isRepayDraft, ledgerCardLine, ledgerDigestLines, ledgerDraftFromAction, ledgerDraftLine, ledgerDraftProblem, ledgerEntryInput,
  ledgerPreviewLines, ledgerReceipt, ledgerSummaryLines, looseAmount, weekSpendOf, type LedgerDraft,
} from '@/utils/navigatorLedger';

let n = 0;
const acc = (name: string, kind: LedgerAccountKind, extra: Partial<LedgerAccount> = {}): LedgerAccount => {
  n += 1;
  return { id: `a${n}`, name, kind, order: n, createdAt: new Date(2026, 0, 1), ...extra };
};
const entry = (p: Partial<LedgerEntry> & { direction: LedgerEntry['direction']; amount: number }): LedgerEntry => {
  n += 1;
  return { id: `e${n}`, currency: 'CNY', source: 'manual', date: '2026-12-01', createdAt: new Date(2026, 0, 1, 0, n), ...p };
};

const CMB = acc('招行储蓄卡', 'debit', { tail: '1234', aliases: ['工资卡'] });
const CCB = acc('建行储蓄卡', 'debit', { tail: '8888' });
const CREDIT = acc('招行信用卡', 'credit', { tail: '5678' });
const WECHAT = acc('微信', 'ewallet');
const ALIPAY = acc('支付宝', 'ewallet');
const ALL = [CMB, CCB, CREDIT, WECHAT, ALIPAY];
const TODAY = '2026-12-20'; // 周日

/** 上次记支出用的微信，上次记收入进的招行储蓄卡 */
const HISTORY = [
  entry({ direction: 'expense', amount: 20, channel: '支付宝', type: 'food' }),
  entry({ direction: 'expense', amount: 30, channel: '微信', type: 'food' }),
  entry({ direction: 'income', amount: 8000, channel: '招行储蓄卡', incomeType: 'labor' }),
];

const draft = (p: Partial<LedgerDraft> = {}): LedgerDraft => ({
  kind: 'ledger', direction: 'expense', amount: 35, note: '午饭', type: 'food', incomeType: 'other', channel: '', ...p,
});
/** 账户表里所有会泄露的字眼：名字、尾号、别名 */
const SECRETS = ALL.flatMap((a) => [a.name, a.tail ?? '', ...(a.aliases ?? [])]).filter(Boolean);
const leaks = (text: string) => SECRETS.filter((s) => text.includes(s));

describe('金额：模型写成字符串也认', () => {
  it('数字 / 带符号 / 千分位 / 全角小数点', () => {
    expect(looseAmount(23.5)).toBe(23.5);
    expect(looseAmount('¥23.5')).toBe(23.5);
    expect(looseAmount('23.5元')).toBe(23.5);
    expect(looseAmount('1,280')).toBe(1280);
    expect(looseAmount('1，280.5')).toBe(1280.5);
    expect(looseAmount('12。5')).toBe(12.5);
    expect(looseAmount(-35)).toBe(35);
    expect(looseAmount(10.006)).toBe(10.01);
  });

  it('取不出 / 不是正数 → 0', () => {
    for (const bad of [0, '', '没多少', null, undefined, NaN, {}, '0']) expect(looseAmount(bad)).toBe(0);
  });
});

describe('分诊给的动作 → 记账草稿', () => {
  const from = (a: Record<string, unknown>, accounts = ALL, entries: LedgerEntry[] = HISTORY) =>
    ledgerDraftFromAction({ kind: 'ledger', ...a }, accounts, entries, TODAY);

  it('没有金额：这张卡不开', () => {
    expect(from({ direction: 'expense', amount: 0 })).toBeUndefined();
    expect(from({ direction: 'expense', amount: '不知道' })).toBeUndefined();
    expect(from({ direction: 'expense' })).toBeUndefined();
  });

  it('说了账户：照原话对到账户表上', () => {
    expect(from({ direction: 'expense', amount: 59, type: 'study', note: '买书', channel: '微信支付' })).toEqual(
      draft({ amount: 59, type: 'study', note: '买书', channel: '微信' }),
    );
    expect(from({ direction: 'expense', amount: 399, channel: '尾号5678' })?.channel).toBe('招行信用卡');
    expect(from({ direction: 'expense', amount: 399, channel: '招商银行信用卡(5678)' })?.channel).toBe('招行信用卡');
    expect(from({ direction: 'income', amount: 8000, channel: '工资卡' })?.channel).toBe('招行储蓄卡');
  });

  it('说了账户但对不上：留空，不拿「上次用的」顶替，更不新建', () => {
    const d = from({ direction: 'expense', amount: 20, channel: '工行卡' });
    expect(d?.channel).toBe('');
    // 两张储蓄卡，只说「银行卡」也不猜
    expect(from({ direction: 'expense', amount: 20, channel: '银行卡' })?.channel).toBe('');
  });

  it('没说账户：预选这个方向上次用的', () => {
    expect(from({ direction: 'expense', amount: 20 })?.channel).toBe('微信');
    expect(from({ direction: 'expense', amount: 20, channel: '  ' })?.channel).toBe('微信');
    expect(from({ direction: 'income', amount: 500 })?.channel).toBe('招行储蓄卡');
    expect(from({ direction: 'expense', amount: 20 }, ALL, [])?.channel).toBe('');
  });

  it('收入类型缺省「其它」——只有明说 labor 才算劳动所得', () => {
    expect(from({ direction: 'income', amount: 200, note: '红包' })?.incomeType).toBe('other');
    expect(from({ direction: 'income', amount: 200, incomeType: 'whatever' })?.incomeType).toBe('other');
    expect(from({ direction: 'income', amount: 8000, incomeType: 'labor' })?.incomeType).toBe('labor');
  });

  it('退款 / 报销：冲减支出，不算收入', () => {
    const a = from({ direction: 'expense', refund: true, amount: 15, type: 'food', note: '奶茶退款' });
    expect(a).toMatchObject({ direction: 'expense', refund: true, type: 'food', amount: 15 });
    // 模型还是写成了收入：看备注纠回来
    const b = from({ direction: 'income', amount: 300, note: '差旅报销' });
    expect(b).toMatchObject({ direction: 'expense', refund: true, amount: 300 });
    expect(from({ direction: 'expense', amount: 15, refund: false })?.refund).toBeUndefined();
  });

  it('转账 / 还款：两头都只在本机对；对不上的那头留空', () => {
    const repay = from({ direction: 'transfer', amount: 3000, note: '还信用卡', channel: '', toChannel: '信用卡' });
    expect(repay).toEqual({
      kind: 'ledger', direction: 'transfer', amount: 3000, note: '还信用卡', type: 'other', incomeType: 'other', channel: '', toChannel: '招行信用卡',
    });
    const move = from({ direction: 'transfer', amount: 500, channel: '招行储蓄卡', toChannel: '微信' });
    expect(move).toMatchObject({ channel: '招行储蓄卡', toChannel: '微信' });
    // 转出没说：不拿「上次用的」去猜
    expect(from({ direction: 'transfer', amount: 500, toChannel: '微信' })?.channel).toBe('');
    // 两头对到同一个账户：转入作废
    expect(from({ direction: 'transfer', amount: 500, channel: '微信', toChannel: '微信支付' })?.toChannel).toBe('');
  });

  it('「转账」给的是人不是账户：这是付给别人的钱，按支出记', () => {
    const d = from({ direction: 'transfer', amount: 2500, note: '房租', channel: '支付宝', toChannel: '房东' });
    expect(d).toMatchObject({ direction: 'expense', amount: 2500, channel: '支付宝' });
    expect(d?.toChannel).toBeUndefined();
  });

  it('日期：说了哪天就记在哪天；今天不用带；离谱的不收', () => {
    expect(from({ direction: 'expense', amount: 59, date: '2026-12-19' })?.date).toBe('2026-12-19');
    expect(from({ direction: 'expense', amount: 59, date: TODAY })?.date).toBeUndefined();
    expect(from({ direction: 'expense', amount: 59 })?.date).toBeUndefined();
    for (const bad of ['昨天', '2026-13-40', '2026-02-30', '2024-01-01', '2027-06-01', 20261219]) {
      expect(from({ direction: 'expense', amount: 59, date: bad })?.date).toBeUndefined();
    }
  });

  it('金额是字符串、类目不认识、备注太长：都收拾好', () => {
    const d = from({ direction: 'expense', amount: '¥1,280', type: 'luxury', note: `  ${'很'.repeat(50)}  ` });
    expect(d).toMatchObject({ amount: 1280, type: 'other' });
    expect(d?.note).toHaveLength(30);
  });

  it('方向不认识：按支出', () => {
    expect(from({ direction: 'spend', amount: 12 })?.direction).toBe('expense');
    expect(from({ amount: 12 })?.direction).toBe('expense');
  });
});

describe('草稿还差什么', () => {
  it('金额 / 转账两头', () => {
    expect(ledgerDraftProblem(draft())).toBeNull();
    expect(ledgerDraftProblem(draft({ amount: 0 }))).toContain('金额');
    expect(ledgerDraftProblem(draft({ direction: 'transfer', channel: '', toChannel: '招行信用卡' }))).toContain('转出和转入');
    expect(ledgerDraftProblem(draft({ direction: 'transfer', channel: '微信', toChannel: '' }))).toContain('转出和转入');
    expect(ledgerDraftProblem(draft({ direction: 'transfer', channel: '微信', toChannel: '微信' }))).toContain('同一个');
    expect(ledgerDraftProblem(draft({ direction: 'transfer', channel: '微信', toChannel: '招行信用卡' }))).toBeNull();
    // 支出 / 收入不填账户也能记
    expect(ledgerDraftProblem(draft({ direction: 'income', channel: '' }))).toBeNull();
  });

  it('是不是还款', () => {
    expect(isRepayDraft(draft({ direction: 'transfer', channel: '微信', toChannel: '招行信用卡' }), ALL)).toBe(true);
    expect(isRepayDraft(draft({ direction: 'transfer', channel: '招行储蓄卡', toChannel: '微信' }), ALL)).toBe(false);
    expect(isRepayDraft(draft({ direction: 'expense', channel: '招行信用卡' }), ALL)).toBe(false);
  });
});

describe('确认卡上的几行（只在本机显示）', () => {
  it('支出：类目、备注、账户（带尾号）', () => {
    expect(ledgerPreviewLines(draft({ channel: '招行信用卡' }), ALL, TODAY)).toEqual([
      '支出 ¥35（🍜 餐饮）', '备注：午饭', '账户：招行信用卡 ·5678',
    ]);
    // 没选账户就不写那一行
    expect(ledgerPreviewLines(draft({ note: '' }), ALL, TODAY)).toEqual(['支出 ¥35（🍜 餐饮）']);
  });

  it('不是今天的账：写清是哪天', () => {
    const lines = ledgerPreviewLines(draft({ date: '2026-12-19' }), ALL, TODAY);
    expect(lines).toContain('日期：昨天 · 12月19日（周六）');
    expect(ledgerPreviewLines(draft({ date: TODAY }), ALL, TODAY).some((l) => l.startsWith('日期'))).toBe(false);
    // 格式不对的日期当今天
    expect(ledgerPreviewLines(draft({ date: 'yesterday' }), ALL, TODAY).some((l) => l.startsWith('日期'))).toBe(false);
  });

  it('退款 / 收入的账户行换个说法', () => {
    expect(ledgerPreviewLines(draft({ refund: true, channel: '微信' }), ALL, TODAY)).toEqual([
      '退款 ¥35（🍜 餐饮 · 冲减支出）', '备注：午饭', '退回：微信',
    ]);
    expect(ledgerPreviewLines(draft({ direction: 'income', incomeType: 'labor', amount: 8000, note: '', channel: '招行储蓄卡' }), ALL, TODAY)).toEqual([
      '收入 ¥8000（劳动所得）', '到账：招行储蓄卡 ·1234',
    ]);
  });

  it('转账：从哪到哪；还款换个叫法；没选全就提醒', () => {
    expect(ledgerPreviewLines(draft({ direction: 'transfer', amount: 500, note: '', channel: '招行储蓄卡', toChannel: '微信' }), ALL, TODAY)).toEqual([
      '转账 ¥500', '招行储蓄卡 ·1234 → 微信', '钱在自己的账户之间挪，不算收入也不算支出',
    ]);
    const repay = ledgerPreviewLines(draft({ direction: 'transfer', amount: 3000, note: '', channel: '', toChannel: '招行信用卡' }), ALL, TODAY);
    expect(repay[0]).toBe('还款 ¥3000');
    expect(repay[1]).toBe('转出账户没选 → 招行信用卡 ·5678');
    expect(repay[repay.length - 1]).toMatch(/^⚠ .*点「补全」填上$/);
  });

  it('草稿里的账户后来被删了：照原样写名字，不崩', () => {
    expect(ledgerPreviewLines(draft({ channel: '已经没有的卡' }), ALL, TODAY)).toContain('账户：已经没有的卡');
  });
});

describe('聊天里那张卡 / 收起来那一行（和流水列表同一个写法）', () => {
  const line = (p: Partial<LedgerDraft>, saved = false) => ledgerCardLine(draft(p), ALL, TODAY, '¥', saved);
  it('支出 / 收入 / 退款 / 转账', () => {
    expect(line({ channel: '微信' })).toMatchObject({ title: '午饭', sub: '餐饮 · 微信', amount: '−¥35', flow: 'out', tone: 'food', day: '今天' });
    expect(line({ direction: 'income', amount: 8000, note: '', category: '工资', incomeType: 'labor', channel: '招行储蓄卡' })).toMatchObject({ amount: '+¥8,000', flow: 'in' });
    expect(line({ refund: true, channel: '微信' })).toMatchObject({ amount: '+¥35', flow: 'in' });
    const move = line({ direction: 'transfer', amount: 500, note: '', channel: '招行储蓄卡', toChannel: '' });
    expect(move).toMatchObject({ amount: '¥500', flow: 'move' });
    expect(`${move.title} ${move.sub}`).toContain('？'); // 还没说转到哪
  });
  it('没指定账户：等点头的卡上写明，记下以后就不提了', () => {
    expect(line({}).sub).toBe('餐饮 · 不指定账户');
    expect(line({}, true).sub).toBe('餐饮');
  });
  it('记下以后账户删了 / 改名了：照当时写的念', () => {
    expect(line({ channel: '已经没有的卡' }).sub).toBe('餐饮 · 不指定账户');
    expect(line({ channel: '已经没有的卡' }, true).sub).toBe('餐饮 · 已经没有的卡');
  });
  it('不是今天的写清哪天', () => {
    expect(line({ date: '2026-12-18' }).day).toBe('前天');
    expect(line({ date: '2026-12-15' }).day).toBe('12/15 周二');
  });
});

describe('给模型看的东西不带账户', () => {
  const cases: LedgerDraft[] = [
    draft({ channel: '招行信用卡', date: '2026-12-19' }),
    draft({ refund: true, channel: '微信' }),
    draft({ direction: 'income', incomeType: 'labor', amount: 8000, channel: '招行储蓄卡' }),
    draft({ direction: 'transfer', amount: 3000, note: '还款', channel: '建行储蓄卡', toChannel: '招行信用卡' }),
    draft({ direction: 'transfer', amount: 500, note: '', channel: '招行储蓄卡', toChannel: '支付宝' }),
  ];

  it('卡片实录、表演那一行、回执：账户名 / 尾号 / 别名一个都不出现', () => {
    for (const d of cases) {
      expect(leaks(ledgerDigestLines(d, ALL, TODAY).join('；'))).toEqual([]);
      expect(leaks(ledgerDraftLine(d, TODAY))).toEqual([]);
      expect(leaks(ledgerReceipt(d, ALL, TODAY))).toEqual([]);
    }
    // 对照：确认卡上是写了账户的（上面防泄露的断言不是因为草稿里本来就没有）
    expect(leaks(ledgerPreviewLines(cases[0], ALL, TODAY).join('；'))).toEqual(['招行信用卡', '5678']);
  });

  it('实录写清了是什么、多少钱、哪天', () => {
    expect(ledgerDigestLines(cases[0], ALL, TODAY)).toEqual(['支出 ¥35（🍜 餐饮）', '备注：午饭', '日期：昨天 · 12月19日（周六）']);
    expect(ledgerDigestLines(cases[3], ALL, TODAY)[0]).toBe('还款 ¥3000');
    expect(ledgerDigestLines(cases[4], ALL, TODAY)).toEqual(['转账 ¥500']);
  });

  it('表演那一行', () => {
    expect(ledgerDraftLine(draft(), TODAY)).toBe('- 支出 ¥35（午饭）');
    expect(ledgerDraftLine(draft({ date: '2026-12-18', note: '' }), TODAY)).toBe('- 支出 ¥35，记在前天');
    expect(ledgerDraftLine(draft({ refund: true }), TODAY)).toBe('- 退款（冲减支出） ¥35（午饭）');
    expect(ledgerDraftLine(draft({ direction: 'income', amount: 200, note: '红包' }), TODAY)).toBe('- 收入 ¥200（红包）');
    expect(ledgerDraftLine(cases[4], TODAY)).toBe('- 转账（自己的账户之间挪钱） ¥500');
  });

  it('回执', () => {
    expect(ledgerReceipt(draft(), ALL, TODAY)).toBe('已记账：支出 ¥35（午饭）。');
    expect(ledgerReceipt(draft({ date: '2026-12-19' }), ALL, TODAY)).toBe('已记账：支出 ¥35（午饭），记在昨天。');
    expect(ledgerReceipt(draft({ refund: true }), ALL, TODAY)).toBe('已记账：退款 ¥35（午饭），已从支出里冲减。');
    expect(ledgerReceipt(cases[2], ALL, TODAY)).toBe('已记账：收入 ¥8000（午饭）。');
    expect(ledgerReceipt(cases[3], ALL, TODAY)).toBe('已记账：还款 ¥3000（还款）。还款不算支出。');
    expect(ledgerReceipt(cases[4], ALL, TODAY)).toBe('已记账：转账 ¥500。不算收入也不算支出。');
  });
});

describe('草稿 → 落账的那一笔', () => {
  it('支出：日期缺省今天；账户、备注没有就不带', () => {
    expect(ledgerEntryInput(draft({ note: '  ' }), ALL, TODAY)).toEqual({ direction: 'expense', amount: 35, date: TODAY, source: 'manual', type: 'food' });
    expect(ledgerEntryInput(draft({ channel: '微信', date: '2026-12-19' }), ALL, TODAY)).toEqual({
      direction: 'expense', amount: 35, date: '2026-12-19', source: 'manual', type: 'food', note: '午饭', channel: '微信',
    });
  });

  it('老草稿里手敲的账户名：对得上就归到那个账户，对不上就不带——绝不借落账新开一个账户', () => {
    expect(ledgerEntryInput(draft({ channel: '微信支付' }), ALL, TODAY).channel).toBe('微信');
    expect(ledgerEntryInput(draft({ channel: 'Apple Pay' }), ALL, TODAY).channel).toBeUndefined();
    expect(ledgerEntryInput(draft({ channel: '微信' }), [], TODAY).channel).toBeUndefined();
  });

  it('表单里挑了细分 / 收入来源的，一起存', () => {
    expect(ledgerEntryInput(draft({ category: '咖啡' }), ALL, TODAY)).toMatchObject({ type: 'food', category: '咖啡' });
    expect(ledgerEntryInput(draft({ direction: 'income', category: '工资', incomeType: 'labor' }), ALL, TODAY)).toMatchObject({ category: '工资', incomeType: 'labor' });
    expect(ledgerEntryInput(draft(), ALL, TODAY)).not.toHaveProperty('category');
    expect(ledgerEntryInput(draft({ direction: 'transfer', category: '咖啡', channel: '微信', toChannel: '支付宝' }), ALL, TODAY)).not.toHaveProperty('category');
  });

  it('收入带到账账户和类型；退款带标记', () => {
    expect(ledgerEntryInput(draft({ direction: 'income', incomeType: 'labor', amount: 8000, note: '工资', channel: '招行储蓄卡' }), ALL, TODAY)).toEqual({
      direction: 'income', amount: 8000, date: TODAY, source: 'manual', note: '工资', channel: '招行储蓄卡', incomeType: 'labor',
    });
    const refund = ledgerEntryInput(draft({ refund: true, channel: '微信' }), ALL, TODAY);
    expect(refund).toMatchObject({ direction: 'expense', refund: true, type: 'food', channel: '微信' });
    // 收入 / 转账不带支出类目，转账不带收入类型
    expect(ledgerEntryInput(draft({ direction: 'income' }), ALL, TODAY)).not.toHaveProperty('type');
  });

  it('转账：两头齐了才落；不齐就抛出一句能直接说给用户的话', () => {
    expect(ledgerEntryInput(draft({ direction: 'transfer', amount: 3000, note: '', channel: '招行储蓄卡', toChannel: '招行信用卡' }), ALL, TODAY)).toEqual({
      direction: 'transfer', amount: 3000, date: TODAY, source: 'manual', channel: '招行储蓄卡', toChannel: '招行信用卡',
    });
    expect(() => ledgerEntryInput(draft({ direction: 'transfer', channel: '', toChannel: '招行信用卡' }), ALL, TODAY)).toThrow(/转出和转入.*补全/);
    expect(() => ledgerEntryInput(draft({ direction: 'transfer', channel: '微信', toChannel: '微信支付' }), ALL, TODAY)).toThrow(/同一个/);
    // 起草之后转入的账户被删了
    expect(() => ledgerEntryInput(draft({ direction: 'transfer', channel: '微信', toChannel: '招行信用卡' }), [WECHAT], TODAY)).toThrow(/转出和转入/);
  });

  it('没有金额：不落', () => {
    expect(() => ledgerEntryInput(draft({ amount: 0 }), ALL, TODAY)).toThrow(/金额/);
  });
});

describe('查账：交给助手的账本汇总', () => {
  const rows = [
    entry({ direction: 'expense', amount: 100, date: '2026-12-02', type: 'food', note: '聚餐', channel: '微信' }),
    entry({ direction: 'expense', amount: 40, date: '2026-12-03', type: 'food', note: '外卖', channel: '招行信用卡' }),
    entry({ direction: 'expense', amount: 30, date: '2026-12-04', type: 'food', refund: true, note: '聚餐退款', channel: '微信' }),
    entry({ direction: 'expense', amount: 399, date: '2026-12-05', type: 'shopping', note: '键盘', channel: '招行信用卡' }),
    entry({ direction: 'income', amount: 8000, date: '2026-12-10', incomeType: 'labor', channel: '招行储蓄卡' }),
    entry({ direction: 'income', amount: 200, date: '2026-12-11', incomeType: 'other' }),
    entry({ direction: 'transfer', amount: 3000, date: '2026-12-12', channel: '招行储蓄卡', toChannel: '招行信用卡' }),
    entry({ direction: 'adjust', amount: -12, date: '2026-12-13', channel: '微信', balanceAfter: 88 }),
    entry({ direction: 'expense', amount: 999, date: '2026-11-30', type: 'fun', note: '上个月的' }),
  ];

  it('退款冲减、转账单列、对账不算、范围外不算', () => {
    const lines = ledgerSummaryLines(rows, '2026-12-01', '2026-12-31', '12 月');
    expect(lines).toEqual([
      '【12 月的账（6 笔）】',
      '支出 ¥509：购物 ¥399、餐饮 ¥110',
      '其中退款 / 报销冲减了 ¥30（已经从上面的支出里减掉）',
      '收入 ¥8200：劳动所得 ¥8000、其它收入 ¥200',
      '另有转账 / 还款 1 笔共 ¥3000（自己的账户之间挪钱，不算收入也不算支出）',
      '最大的几笔：2026-12-05 ¥399（键盘）；2026-12-02 ¥100（聚餐）；2026-12-03 ¥40（外卖）',
    ]);
  });

  it('不带账户名', () => {
    expect(leaks(ledgerSummaryLines(rows, '2026-12-01', '2026-12-31', '12 月').join('\n'))).toEqual([]);
  });

  it('预算：没超说还剩多少，超了说超了多少', () => {
    const ok = ledgerSummaryLines(rows, '2026-12-01', '2026-12-31', '12 月', { label: '12 月', limit: 3000, spent: 509, daysLeft: 12 });
    expect(ok[ok.length - 1]).toBe('本期预算（12 月）¥3000：已花 ¥509，还剩 ¥2491，这一期还有 12 天');
    const over = ledgerSummaryLines(rows, '2026-12-01', '2026-12-31', '12 月', { label: '12/10 – 1/9', limit: 400, spent: 509.5, daysLeft: 1 });
    expect(over[over.length - 1]).toBe('本期预算（12/10 – 1/9）¥400：已花 ¥509.5，超了 ¥109.5，这一期还有 1 天');
  });

  it('这段时间没记账：照实说，预算有就带上', () => {
    expect(ledgerSummaryLines(rows, '2026-10-01', '2026-10-31', '10 月')).toEqual(['【10 月没有记账】']);
    expect(ledgerSummaryLines([], '2026-12-01', '2026-12-31', '12 月', { label: '12 月', limit: 3000, spent: 0, daysLeft: 12 })).toEqual([
      '【12 月没有记账】', '本期预算（12 月）¥3000：已花 ¥0，还剩 ¥3000，这一期还有 12 天',
    ]);
  });

  it('退得比花得多：支出按 0，不写成负数', () => {
    const only = [entry({ direction: 'expense', amount: 50, date: '2026-12-02', type: 'food', refund: true })];
    expect(ledgerSummaryLines(only, '2026-12-01', '2026-12-31', '12 月')[1]).toBe('支出 ¥0');
  });
});

describe('这周花得比平时多吗', () => {
  // TODAY 2026-12-20 是周日；这周 = 12-14 起
  const spend = (amount: number, date: string, extra: Partial<LedgerEntry> = {}) => entry({ direction: 'expense', amount, date, type: 'food', ...extra });

  it('刚记了一周账：不够两个完整周，不比（以前恒除以 4，上周 400 这周 350 也说多了）', () => {
    const r = weekSpendOf([spend(400, '2026-12-09'), spend(350, '2026-12-15')], TODAY);
    expect(r).toMatchObject({ thisWeek: 350, avgPrev: 0, weekStart: '2026-12-14' });
    expect(r.weeks).toBeLessThan(2);
  });

  it('只平均「开始记账之后的完整周」', () => {
    // 第一笔在 11-30（周一）：12-07、11-30 两周完整
    const r = weekSpendOf([spend(100, '2026-11-30'), spend(300, '2026-12-08'), spend(500, '2026-12-16')], TODAY);
    expect(r.weeks).toBe(2);
    expect(r.avgPrev).toBe(200);
    expect(r.thisWeek).toBe(500);
  });

  it('记了很久：看前四周，更早的不算', () => {
    const r = weekSpendOf([
      spend(999, '2026-10-01'), spend(100, '2026-11-17'), spend(100, '2026-11-24'), spend(100, '2026-12-01'), spend(100, '2026-12-08'), spend(80, '2026-12-14'),
    ], TODAY);
    expect(r.weeks).toBe(4);
    expect(r.avgPrev).toBe(100);
    expect(r.thisWeek).toBe(80);
  });

  it('退款冲减；转账、对账不算支出；今天之后的不算', () => {
    const r = weekSpendOf([
      spend(10, '2026-10-01'),
      spend(200, '2026-12-15'), spend(50, '2026-12-16', { refund: true }),
      entry({ direction: 'transfer', amount: 3000, date: '2026-12-16', channel: 'A', toChannel: 'B' }),
      entry({ direction: 'adjust', amount: -500, date: '2026-12-16' }),
      spend(70, '2026-12-21'),
    ], TODAY);
    expect(r.thisWeek).toBe(150);
  });

  it('没有账', () => {
    expect(weekSpendOf([], TODAY)).toEqual({ thisWeek: 0, avgPrev: 0, weeks: 0, weekStart: '2026-12-14' });
  });
});
