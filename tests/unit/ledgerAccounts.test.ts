import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerAccountKind, LedgerEntry } from '@/types';
import {
  ACCOUNT_NAME_MAX, accountBalances, accountLabel, accountMentions, accountSubline, buildAccounts, creditInfo, defaultAccountFor, detectAccountInText,
  findAccount, guessAccountKind, looksLikeTransfer, missingAccountNames, nextMonthlyDay, normalizeAccountName, normalizeTail,
  parseTransferAccounts, pickerAccounts, resolveAccountName, stripMentions, summarizeBalances, transferIntent,
} from '@/utils/ledgerAccounts';
import { replayBalances } from '@/utils/ledgerMath';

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
const CMB_CREDIT = acc('招行信用卡', 'credit', { tail: '5678', creditLimit: 20000, billDay: 5, dueDay: 23 });
const WECHAT = acc('微信', 'ewallet');
const ALIPAY = acc('支付宝', 'ewallet');
const CASH = acc('现金', 'cash');
const ALL = [CMB, CCB, CMB_CREDIT, WECHAT, ALIPAY, CASH];

describe('账户名与类型', () => {
  it('名字清洗：去空白、截到上限', () => {
    expect(normalizeAccountName('  招行   储蓄卡 ')).toBe('招行 储蓄卡');
    expect(normalizeAccountName('一'.repeat(40))).toHaveLength(ACCOUNT_NAME_MAX);
    expect(normalizeAccountName('')).toBe('');
  });

  it('按名字猜类型', () => {
    const cases: Array<[string, LedgerAccountKind]> = [
      ['支付宝', 'ewallet'], ['微信', 'ewallet'], ['微信零钱', 'ewallet'], ['余额宝', 'ewallet'], ['云闪付', 'ewallet'],
      ['现金', 'cash'],
      ['银行卡', 'debit'], ['招行储蓄卡', 'debit'], ['工资卡', 'debit'], ['建设银行', 'debit'],
      ['信用卡', 'credit'], ['招行信用卡', 'credit'], ['花呗', 'credit'], ['京东白条', 'credit'], ['借呗', 'credit'], ['抖音月付', 'credit'],
      ['饭卡', 'other'], ['交通卡', 'other'], ['校园卡', 'other'], ['基金', 'other'], ['随便起的名字', 'other'],
    ];
    for (const [name, kind] of cases) expect([name, guessAccountKind(name)]).toEqual([name, kind]);
  });

  it('尾号只留最后四位数字', () => {
    expect(normalizeTail('6225 8888 1234 5678')).toBe('5678');
    expect(normalizeTail('尾号12')).toBe('12');
    expect(normalizeTail('abc')).toBe('');
  });

  it('展示名带尾号；按名字找账户不分大小写', () => {
    expect(accountLabel(CMB)).toBe('招行储蓄卡 ·1234');
    expect(accountLabel(WECHAT)).toBe('微信');
    expect(findAccount([acc('PayPal', 'ewallet')], ' paypal ')?.name).toBe('PayPal');
    expect(findAccount(ALL, '')).toBeUndefined();
  });
});

describe('从旧「渠道」搬家 / 补登记', () => {
  it('旧渠道名逐个变成账户，类型按名字猜，上次用的那个排最前', () => {
    let i = 0;
    const out = buildAccounts(['支付宝', '微信', '现金', '银行卡', '信用卡'], [], () => `id${++i}`, { now: 1000, lastUsed: '微信' });
    expect(out.map(a => [a.name, a.kind, a.order])).toEqual([
      ['支付宝', 'ewallet', 0], ['微信', 'ewallet', 1], ['现金', 'cash', 2], ['银行卡', 'debit', 3], ['信用卡', 'credit', 4],
    ]);
    expect(out.find(a => a.name === '微信')?.lastUsedAt).toBe(1000);
    expect(out.find(a => a.name === '支付宝')?.lastUsedAt).toBeUndefined();
    expect(pickerAccounts(out)[0].name).toBe('微信');
    expect(new Set(out.map(a => a.id)).size).toBe(5);
  });

  it('重名（含大小写、空白不同）和空名跳过；已经有的不再建，顺序接在后面', () => {
    let i = 0;
    const out = buildAccounts(['微信', ' 微信 ', '', 'PayPal', 'paypal', '饭卡'], [WECHAT], () => `id${++i}`);
    expect(out.map(a => a.name)).toEqual(['PayPal', '饭卡']);
    expect(out[0].order).toBe(WECHAT.order + 1);
  });

  it('流水里用到、账户表里没有的名字：按出现先后列出来，转账的转入账户也算', () => {
    const entries = [
      entry({ direction: 'expense', amount: 1, channel: '微信' }),
      entry({ direction: 'expense', amount: 1, channel: '饭卡' }),
      entry({ direction: 'transfer', amount: 1, channel: '微信', toChannel: '余额宝' }),
      entry({ direction: 'expense', amount: 1, channel: ' 饭卡 ' }),
      entry({ direction: 'expense', amount: 1, toChannel: '不该算' }), // 不是转账，toChannel 不看
      entry({ direction: 'income', amount: 1 }),
    ];
    expect(missingAccountNames(entries, ALL)).toEqual(['饭卡', '余额宝']);
  });
});

describe('把文字对到账户上', () => {
  it('完全一样 / 别名', () => {
    expect(resolveAccountName('微信', ALL)).toBe('微信');
    expect(resolveAccountName('工资卡', ALL)).toBe('招行储蓄卡');
  });

  it('模型写成「微信支付」「支付宝付款」：归到已有的账户，不新开', () => {
    expect(resolveAccountName('微信支付', ALL)).toBe('微信');
    expect(resolveAccountName('支付宝付款', ALL)).toBe('支付宝');
  });

  it('尾号', () => {
    expect(resolveAccountName('尾号5678', ALL)).toBe('招行信用卡');
    expect(resolveAccountName('8888', ALL)).toBe('建行储蓄卡');
    expect(resolveAccountName('尾号0000', ALL)).toBe('');
  });

  it('只说了一半名字：有几个候选时取最近用过的那个', () => {
    const recent = [{ ...CMB, lastUsedAt: 5 }, { ...CMB_CREDIT, lastUsedAt: 9 }, WECHAT];
    expect(resolveAccountName('招行', recent)).toBe('招行信用卡');
    expect(resolveAccountName('招行', [{ ...CMB, lastUsedAt: 9 }, { ...CMB_CREDIT, lastUsedAt: 5 }])).toBe('招行储蓄卡');
  });

  it('只说了类型：这一类正好一个账户才认', () => {
    expect(resolveAccountName('信用卡', ALL)).toBe('招行信用卡');
    expect(resolveAccountName('现金', ALL)).toBe('现金');
    expect(resolveAccountName('银行卡', ALL)).toBe(''); // 两张储蓄卡，不猜
    expect(resolveAccountName('银行卡', [CMB, WECHAT])).toBe('招行储蓄卡');
  });

  it('对不上就是空：宁可留成未分配', () => {
    expect(resolveAccountName('Apple Pay', ALL)).toBe('');
    expect(resolveAccountName('', ALL)).toBe('');
    expect(resolveAccountName('   ', ALL)).toBe('');
  });

  it('一句话里提到的账户：名字、别名、尾号都认，重叠的取更长的', () => {
    expect(detectAccountInText('招行信用卡 买键盘 399', ALL)).toBe('招行信用卡');
    expect(detectAccountInText('工资卡发了 8000', ALL)).toBe('招行储蓄卡');
    expect(detectAccountInText('尾号8888 取了 500', ALL)).toBe('建行储蓄卡');
    expect(detectAccountInText('微信付的奶茶 15', ALL)).toBe('微信');
    expect(detectAccountInText('午饭 30', ALL)).toBe('');
    expect(accountMentions('招行信用卡买的', [acc('招行', 'debit'), CMB_CREDIT]).map(m => m.name)).toEqual(['招行信用卡']);
  });

  it('银行全称 / 简称互认', () => {
    expect(resolveAccountName('招商银行信用卡', ALL)).toBe('招行信用卡');
    expect(resolveAccountName('招商银行信用卡(5678)', ALL)).toBe('招行信用卡');
    expect(resolveAccountName('中国建设银行储蓄卡', ALL)).toBe('建行储蓄卡');
    expect(detectAccountInText('招商银行信用卡 买键盘 399', ALL)).toBe('招行信用卡');
    const full = [acc('招商银行储蓄卡', 'debit'), WECHAT];
    expect(detectAccountInText('招行储蓄卡 午饭 30', full)).toBe('招商银行储蓄卡');
    expect(detectAccountInText('招行 午饭 30', full)).toBe('招商银行储蓄卡');
  });

  it('只说了银行名：这家银行的卡里挑——说了哪种卡按哪种，「还」挑信用卡，否则最近用过的', () => {
    expect(detectAccountInText('招行 午饭 30', ALL)).toBe('招行储蓄卡');
    expect(detectAccountInText('招行卡 午饭 30', ALL)).toBe('招行储蓄卡');
    expect(detectAccountInText('招行 午饭 30', [CMB, { ...CMB_CREDIT, lastUsedAt: 9 }])).toBe('招行信用卡');
    expect(detectAccountInText('招行的信用卡 买键盘 399', ALL)).toBe('招行信用卡');
    expect(detectAccountInText('招行的储蓄卡 买键盘 399', [CMB, { ...CMB_CREDIT, lastUsedAt: 9 }])).toBe('招行储蓄卡');
    expect(detectAccountInText('还招行 3000', ALL)).toBe('招行信用卡');
    expect(detectAccountInText('午饭30招行', ALL)).toBe('招行储蓄卡');
    expect(accountMentions('从招行转到建行 5000', ALL).map(m => m.name)).toEqual(['招行储蓄卡', '建行储蓄卡']);
    // 说的是没登记的那种卡：不往另一种上对
    expect(detectAccountInText('建行信用卡 买键盘 399', ALL)).toBe('');
    expect(detectAccountInText('浦发信用卡 买键盘 399', ALL)).toBe('');
  });

  it('银行简称正好是别的词的一部分：不认', () => {
    const banks = [acc('中行储蓄卡', 'debit'), acc('平安信用卡', 'credit'), acc('民生储蓄卡', 'debit')];
    expect(detectAccountInText('途中行李寄存 30', banks)).toBe('');
    expect(detectAccountInText('平安夜 苹果 10', banks)).toBe('');
    expect(detectAccountInText('民生问题讲座 20', banks)).toBe('');
    expect(detectAccountInText('平安卡 午饭 30', banks)).toBe('平安信用卡');
    expect(detectAccountInText('中行 午饭 30', banks)).toBe('中行储蓄卡');
    expect(detectAccountInText('民生 午饭 30', banks)).toBe('民生储蓄卡');
  });

  it('只说一个词（花呗 / 零钱 / 信用卡）：名字里带这个词的账户正好一个', () => {
    const list = [acc('蚂蚁花呗', 'credit'), acc('京东白条', 'credit'), acc('微信零钱', 'ewallet'), CMB];
    expect(detectAccountInText('花呗 奶茶 15', list)).toBe('蚂蚁花呗');
    expect(detectAccountInText('白条买键盘 399', list)).toBe('京东白条');
    expect(detectAccountInText('零钱 买菜 5', list)).toBe('微信零钱');
    expect(resolveAccountName('花呗', list)).toBe('蚂蚁花呗');
    // 「信用卡」不是花呗 / 白条：没有真的信用卡就不对
    expect(detectAccountInText('刷信用卡 200', list)).toBe('');
    expect(detectAccountInText('刷信用卡 200', [acc('蚂蚁花呗', 'credit'), CMB])).toBe('');
    // 两张信用卡：不猜
    expect(detectAccountInText('刷信用卡 200', [CMB_CREDIT, acc('建行信用卡', 'credit')])).toBe('');
  });

  it('模糊兜底：单独成词的简称 / 名字的一部分', () => {
    const list = [acc('建行龙卡', 'debit'), WECHAT];
    expect(detectAccountInText('龙卡 加油 300', list)).toBe('建行龙卡');
    expect(resolveAccountName('龙卡', list)).toBe('建行龙卡');
    // 太泛的词不拿去对
    expect(detectAccountInText('支付 30 午饭', ALL)).toBe('');
    expect(resolveAccountName('支付', ALL)).toBe('');
    expect(detectAccountInText('红包 88', ALL)).toBe('');
  });

  it('停用的账户不参与一句话识别', () => {
    expect(detectAccountInText('微信付的 15', [{ ...WECHAT, archived: true }, CASH])).toBe('');
  });

  it('只说「现金」「信用卡」且这一类只有一个账户', () => {
    expect(detectAccountInText('现金买菜 20', ALL)).toBe('现金');
    expect(detectAccountInText('刷信用卡 200', ALL)).toBe('招行信用卡');
    expect(detectAccountInText('银行卡扣了 20', ALL)).toBe('');
  });
});

describe('一句话转账', () => {
  it('认得出转账 / 还款 / 提现的说法', () => {
    for (const s of [
      '从招行储蓄卡转 1000 到支付宝', '还信用卡 3000', '信用卡还款 2000', '微信提现 200 到建行储蓄卡',
      '转给自己 500', '转 500 到微信', '充进支付宝 200', '存到招行储蓄卡 3000', '从微信转出 500', '还招行信用卡 1200',
      '从招行转 1000 到支付宝', '取钱 500', '招行卡取了 500', '提现 200', '微信充值 100', '还招行 3000',
    ]) {
      expect([s, looksLikeTransfer(s, ALL)]).toEqual([s, true]);
    }
  });

  it('付给别人的钱、普通花销不误判成转账', () => {
    for (const s of [
      '午饭 30', '还书的路上买了杯咖啡 18', '转角咖啡店 25', '工资到账 8000', '微信转账给房东 2000', '转账给房东 2000',
      '微信付的奶茶 15', '充话费 50', '取快递顺便买了水 3', '招行储蓄卡 买键盘 399', '微信充话费 50', '微信 取快递 3',
      '房贷还款 5000', '招行卡 房贷还款 5000', '还朋友 500', '招行信用卡 买鞋 399 还没到货', '招行储蓄卡扣了 20',
    ]) {
      expect([s, looksLikeTransfer(s, ALL)]).toEqual([s, false]);
    }
  });

  it('两头都提到：先出现的转出，后出现的转入', () => {
    expect(parseTransferAccounts('从招行储蓄卡转 1000 到支付宝', ALL)).toEqual({ from: '招行储蓄卡', to: '支付宝' });
    expect(parseTransferAccounts('微信提现 200 到建行储蓄卡', ALL)).toEqual({ from: '微信', to: '建行储蓄卡' });
  });

  it('还款：钱进负债账户，不管它在句子里排第几', () => {
    expect(parseTransferAccounts('还招行信用卡 3000', ALL)).toEqual({ from: '', to: '招行信用卡' });
    expect(parseTransferAccounts('还信用卡 3000', ALL)).toEqual({ from: '', to: '招行信用卡' });
    expect(parseTransferAccounts('用工资卡还招行信用卡 3000', ALL)).toEqual({ from: '招行储蓄卡', to: '招行信用卡' });
    expect(parseTransferAccounts('招行信用卡还款 3000，从建行储蓄卡扣', ALL)).toEqual({ from: '建行储蓄卡', to: '招行信用卡' });
  });

  it('还花呗 / 白条 / 信用卡：登记了就对上；没登记（或有两张分不清）也是还款，转入留空', () => {
    const withHuabei = [...ALL, acc('蚂蚁花呗', 'credit')];
    expect(parseTransferAccounts('还花呗 500', withHuabei)).toEqual({ from: '', to: '蚂蚁花呗' });
    expect(parseTransferAccounts('支付宝还花呗 500', withHuabei)).toEqual({ from: '支付宝', to: '蚂蚁花呗' });
    expect(transferIntent('还花呗 500', ALL)).toEqual({ from: '', to: '' });
    expect(transferIntent('支付宝还花呗 500', ALL)).toEqual({ from: '支付宝', to: '' });
    expect(transferIntent('信用卡还款 2000', [CMB_CREDIT, acc('建行信用卡', 'credit'), CMB])).toEqual({ from: '', to: '' });
    // 「还款」两个字本身不够：房贷、还朋友钱是支出
    expect(transferIntent('房贷还款 5000', ALL)).toBeNull();
    expect(transferIntent('还朋友 500', ALL)).toBeNull();
  });

  it('两头都提到但说反了顺序：看「到 / 从」', () => {
    expect(parseTransferAccounts('转到支付宝 1000 从招行储蓄卡', ALL)).toEqual({ from: '招行储蓄卡', to: '支付宝' });
    expect(parseTransferAccounts('支付宝转建行储蓄卡 500', ALL)).toEqual({ from: '支付宝', to: '建行储蓄卡' });
    expect(parseTransferAccounts('转支付宝 500', ALL)).toEqual({ from: '', to: '支付宝' });
  });

  it('取现：钱进现金；充值：钱进被充的那个账户', () => {
    expect(parseTransferAccounts('取钱 500', ALL)).toEqual({ from: '', to: '现金' });
    expect(parseTransferAccounts('从建行储蓄卡取现 500', ALL)).toEqual({ from: '建行储蓄卡', to: '现金' });
    expect(parseTransferAccounts('取钱 500', [WECHAT])).toEqual({ from: '', to: '' }); // 没有现金账户：两头留空
    const withCard = [...ALL, acc('饭卡', 'other')];
    expect(parseTransferAccounts('饭卡充值 200', withCard)).toEqual({ from: '', to: '饭卡' });
    expect(parseTransferAccounts('微信充值饭卡 200', withCard)).toEqual({ from: '微信', to: '饭卡' });
    expect(parseTransferAccounts('招行卡取了 500', ALL)).toEqual({ from: '招行储蓄卡', to: '' });
  });

  it('只提到一头：看前面是「到 / 进 / 给」还是别的', () => {
    expect(parseTransferAccounts('转 500 到微信', ALL)).toEqual({ from: '', to: '微信' });
    expect(parseTransferAccounts('充进支付宝 200', ALL)).toEqual({ from: '', to: '支付宝' });
    expect(parseTransferAccounts('从微信转出 500', ALL)).toEqual({ from: '微信', to: '' });
    expect(parseTransferAccounts('转账 500', ALL)).toEqual({ from: '', to: '' });
  });
});

describe('把账户那几个字从句子里拿掉', () => {
  it('按位置挖掉，其余原样', () => {
    const text = '从招行储蓄卡转 1000 到支付宝';
    expect(stripMentions(text, accountMentions(text, ALL))).toBe('从 转 1000 到 ');
    expect(stripMentions('午饭 30', [])).toBe('午饭 30');
  });
});

describe('余额视图', () => {
  it('账户按手动顺序列出；有没填账户的流水时末尾多一行未分配', () => {
    const entries = [
      entry({ direction: 'income', amount: 1000, channel: '招行储蓄卡' }),
      entry({ direction: 'expense', amount: 300, channel: '招行信用卡' }),
      entry({ direction: 'expense', amount: 20 }),
    ];
    const list = accountBalances(ALL, replayBalances(entries, ALL.map(a => a.name)));
    expect(list.map(a => a.name)).toEqual([...ALL.map(a => a.name), '未分配']);
    expect(list.find(a => a.name === '招行信用卡')).toMatchObject({ balance: -300, isDebt: true, unassigned: false });
    expect(list[list.length - 1]).toMatchObject({ balance: -20, unassigned: true });
    expect(summarizeBalances(list)).toEqual({ assets: 1000, debts: 320, net: 680 });
  });

  it('流水里有没登记的名字：也列出来（兜底），负债按名字猜', () => {
    const list = accountBalances([WECHAT], replayBalances([entry({ direction: 'expense', amount: 50, channel: '花呗' })], ['微信']));
    expect(list.map(a => [a.name, a.isDebt, a.balance])).toEqual([['微信', false, 0], ['花呗', true, -50]]);
  });

  it('没有未分配流水就没有那一行', () => {
    const list = accountBalances([WECHAT], replayBalances([], ['微信']));
    expect(list).toHaveLength(1);
  });

  it('选择器：停用的不出现，最近用过的在前', () => {
    const list = pickerAccounts([{ ...CMB, lastUsedAt: 1 }, { ...WECHAT, lastUsedAt: 9 }, { ...CASH, archived: true }, ALIPAY]);
    expect(list.map(a => a.name)).toEqual(['微信', '招行储蓄卡', '支付宝']);
  });
});

describe('信用账户：额度与还款日', () => {
  it('下一个每月某日：当天算 0 天，过了就是下个月，月末不足取最后一天', () => {
    expect(nextMonthlyDay(23, '2026-12-20')).toEqual({ dateKey: '2026-12-23', daysLeft: 3 });
    expect(nextMonthlyDay(23, '2026-12-23')).toEqual({ dateKey: '2026-12-23', daysLeft: 0 });
    expect(nextMonthlyDay(5, '2026-12-20')).toEqual({ dateKey: '2027-01-05', daysLeft: 16 });
    expect(nextMonthlyDay(31, '2027-02-10')).toEqual({ dateKey: '2027-02-28', daysLeft: 18 });
    expect(nextMonthlyDay(31, '2028-02-29')).toEqual({ dateKey: '2028-02-29', daysLeft: 0 });
    expect(nextMonthlyDay(0, '2026-12-20')).toBeNull();
    expect(nextMonthlyDay(32, '2026-12-20')).toBeNull();
  });

  it('欠款、可用额度、用了几成、离还款日几天', () => {
    expect(creditInfo(CMB_CREDIT, -5000, '2026-12-20')).toEqual({ owed: 5000, available: 15000, usedRatio: 0.25, dueIn: 3, dueDate: '2026-12-23', billIn: 16 });
    // 多还了（余额为正）：不欠钱，额度全在
    expect(creditInfo(CMB_CREDIT, 200, '2026-12-20')).toMatchObject({ owed: 0, available: 20000, usedRatio: 0 });
    // 没填额度 / 日子：只有欠款
    expect(creditInfo(acc('花呗', 'credit'), -88.5, '2026-12-20')).toEqual({ owed: 88.5 });
    // 刷爆了：比例封顶 1
    expect(creditInfo(CMB_CREDIT, -30000, '2026-12-20').usedRatio).toBe(1);
  });

  it('副标题：类型 · 尾号 · 还款提示', () => {
    expect(accountSubline(CMB, 1000, '2026-12-20')).toBe('储蓄卡 · 尾号 1234');
    expect(accountSubline(CMB_CREDIT, -5000, '2026-12-20')).toBe('信用账户 · 尾号 5678 · 3 天后还款');
    expect(accountSubline(CMB_CREDIT, -5000, '2026-12-22')).toBe('信用账户 · 尾号 5678 · 明天还款');
    expect(accountSubline(CMB_CREDIT, -5000, '2026-12-23')).toBe('信用账户 · 尾号 5678 · 今天还款');
    expect(accountSubline(CMB_CREDIT, 0, '2026-12-20')).toBe('信用账户 · 尾号 5678 · 每月 23 号还款');
    expect(accountSubline(WECHAT, 0, '2026-12-20')).toBe('网络钱包');
    // 账户页按类型分组：组头已经写了类型，行里不再重复
    expect(accountSubline(CMB_CREDIT, -5000, '2026-12-20', false)).toBe('尾号 5678 · 3 天后还款');
    expect(accountSubline(WECHAT, 0, '2026-12-20', false)).toBe('');
  });
});

describe('新记一笔预选哪个账户', () => {
  // createdAt 越晚 = 越后落账（和 date 无关：补记昨天的账也算「刚用过」）
  const at = (min: number, p: Partial<LedgerEntry> & { direction: LedgerEntry['direction'] }): LedgerEntry =>
    ({ id: `d${min}`, currency: 'CNY', source: 'manual', amount: 10, date: '2026-12-01', createdAt: new Date(2026, 11, 1, 0, min), ...p });

  it('支出看支出、收入看收入：各取最近落账的那一笔用的账户', () => {
    const rows = [
      at(1, { direction: 'expense', channel: '支付宝' }),
      at(2, { direction: 'income', channel: '招行储蓄卡' }),
      at(3, { direction: 'expense', channel: '微信' }),
    ];
    expect(defaultAccountFor(rows, ALL, 'expense')).toBe('微信');
    expect(defaultAccountFor(rows, ALL, 'income')).toBe('招行储蓄卡');
  });

  it('按落账先后，不按账面日期', () => {
    const rows = [
      at(5, { direction: 'expense', channel: '微信', date: '2026-11-01' }), // 后落账的补记
      at(1, { direction: 'expense', channel: '支付宝', date: '2026-12-20' }),
    ];
    expect(defaultAccountFor(rows, ALL, 'expense')).toBe('微信');
  });

  it('转账两头都不猜', () => {
    const rows = [at(1, { direction: 'transfer', channel: '微信', toChannel: '支付宝' }), at(2, { direction: 'expense', channel: '微信' })];
    expect(defaultAccountFor(rows, ALL, 'transfer')).toBe('');
  });

  it('那个账户停用 / 删掉了：往前找还在用的', () => {
    const rows = [at(1, { direction: 'expense', channel: '支付宝' }), at(2, { direction: 'expense', channel: '微信' }), at(3, { direction: 'expense', channel: '已经删掉的卡' })];
    expect(defaultAccountFor(rows, ALL, 'expense')).toBe('微信');
    expect(defaultAccountFor(rows, ALL.map(a => (a.name === '微信' ? { ...a, archived: true } : a)), 'expense')).toBe('支付宝');
  });

  it('退款、没填账户的、别的方向的都不算数', () => {
    const rows = [
      at(1, { direction: 'expense', channel: '支付宝' }),
      at(2, { direction: 'expense', channel: '微信', refund: true }),
      at(3, { direction: 'expense' }),
      at(4, { direction: 'adjust', channel: '现金' }),
      at(5, { direction: 'transfer', channel: '现金', toChannel: '微信' }),
    ];
    expect(defaultAccountFor(rows, ALL, 'expense')).toBe('支付宝');
    expect(defaultAccountFor(rows, ALL, 'income')).toBe('');
    expect(defaultAccountFor([], ALL, 'expense')).toBe('');
  });

  it('createdAt 是从备份里读回来的字符串也行', () => {
    const rows = [
      { ...at(1, { direction: 'expense', channel: '支付宝' }), createdAt: '2026-12-01T10:00:00.000Z' as unknown as Date },
      { ...at(2, { direction: 'expense', channel: '微信' }), createdAt: '2026-12-02T10:00:00.000Z' as unknown as Date },
    ];
    expect(defaultAccountFor(rows, ALL, 'expense')).toBe('微信');
  });
});
