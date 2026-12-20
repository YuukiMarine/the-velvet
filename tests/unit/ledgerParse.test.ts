import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerAccountKind } from '@/types';
import {
  extractAmount, extractDate, isRepayment, normalizeAIResult, normalizeMoneyWords, parseLedgerOffline, parseLedgerOfflineBatch,
  shortNote, splitSegments,
} from '@/utils/ledgerParse';

let n = 0;
const acc = (name: string, kind: LedgerAccountKind, extra: Partial<LedgerAccount> = {}): LedgerAccount => {
  n += 1;
  return { id: `a${n}`, name, kind, order: n, createdAt: new Date(2026, 0, 1), ...extra };
};
const CMB = acc('招行储蓄卡', 'debit', { tail: '1234', aliases: ['工资卡'] });
const CCB = acc('建行储蓄卡', 'debit', { tail: '8888' });
const CMB_CREDIT = acc('招行信用卡', 'credit', { tail: '5678' });
const WECHAT = acc('微信', 'ewallet');
const ALIPAY = acc('支付宝', 'ewallet');
const CASH = acc('现金', 'cash');
const ALL = [CMB, CCB, CMB_CREDIT, WECHAT, ALIPAY, CASH];
const TODAY = '2026-12-20';
const one = (text: string, accounts: LedgerAccount[] = ALL, today = TODAY) => parseLedgerOffline(text, accounts, today);

describe('日期', () => {
  it('今天 / 昨天 / 前天 / 大前天，并从句子里拿掉', () => {
    expect(extractDate('昨天打车 28.5', TODAY)).toEqual({ date: '2026-12-19', rest: ' 打车 28.5' });
    expect(extractDate('前天 奶茶 15', TODAY).date).toBe('2026-12-18');
    expect(extractDate('大前天 奶茶 15', TODAY).date).toBe('2026-12-17');
    expect(extractDate('今晚夜宵 40', TODAY).date).toBe('2026-12-20');
    expect(extractDate('昨晚夜宵 40', TODAY).date).toBe('2026-12-19');
    expect(extractDate('午饭 30', TODAY)).toEqual({ rest: '午饭 30' });
  });

  it('跨月跨年的「昨天」', () => {
    expect(extractDate('昨天 午饭 30', '2027-01-01').date).toBe('2026-12-31');
    expect(extractDate('前天 午饭 30', '2027-03-01').date).toBe('2027-02-27');
  });

  it('几月几日：日期那几个数字不再被当成金额', () => {
    expect(one('12月25日 咖啡 18')).toMatchObject({ date: '2026-12-25', amount: 18, note: '咖啡' });
    expect(one('12月5号买书 59')).toMatchObject({ date: '2026-12-05', amount: 59 });
    expect(one('3月12 买书 59')).toMatchObject({ date: '2026-03-12', amount: 59 });
    expect(one('12/18 咖啡 18')).toMatchObject({ date: '2026-12-18', amount: 18 });
    expect(one('2026-12-01 买书 59')).toMatchObject({ date: '2026-12-01', amount: 59 });
    expect(one('2025年11月30日 房租 3000')).toMatchObject({ date: '2025-11-30', amount: 3000 });
  });

  it('没写年：按今年；落在一个月以后的按去年（一月初补记十二月的账）', () => {
    expect(extractDate('12月30日 晚饭 80', '2027-01-02').date).toBe('2026-12-30');
    expect(extractDate('1月10日 晚饭 80', TODAY).date).toBe('2026-01-10'); // 今年一月的，不往明年猜
    expect(extractDate('12月31日 房租 3000', TODAY).date).toBe('2026-12-31'); // 11 天后：就是今年的
    expect(extractDate('2月29日 买菜 20', '2027-03-05').date).toBeUndefined(); // 2027 / 2026 都没有 2 月 29
    expect(extractDate('2月29日 买菜 20', '2028-03-05').date).toBe('2028-02-29');
  });

  it('只说了几号：不晚于今天是这个月的，否则是上个月的', () => {
    expect(extractDate('5号 买菜 30', TODAY).date).toBe('2026-12-05');
    expect(extractDate('20号 买菜 30', TODAY).date).toBe('2026-12-20');
    expect(extractDate('25号 交房租 3000', TODAY).date).toBe('2026-11-25');
    expect(extractDate('25日 交房租 3000', TODAY).date).toBe('2026-11-25');
    expect(extractDate('28号 工资 8000', '2027-01-05').date).toBe('2026-12-28');
    expect(extractDate('31号 买菜 30', '2027-03-01').date).toBeUndefined(); // 2 月没有 31 号
  });

  it('不是日期的「号 / 日 / 月」', () => {
    expect(one('地铁3号线 5')).toMatchObject({ amount: 5, type: 'transport' });
    expect(one('地铁3号线 5')?.date).toBeUndefined();
    expect(one('2号楼便利店 12')?.date).toBeUndefined();
    expect(one('三亚7日游 1500')).toMatchObject({ amount: 1500 });
    expect(one('三亚7日游 1500')?.date).toBeUndefined();
    expect(one('12月 3000 房租')).toMatchObject({ amount: 3000, type: 'home' });
    expect(one('12月 3000 房租')?.date).toBeUndefined();
    expect(one('3月房租 3000')).toMatchObject({ amount: 3000 });
    expect(one('92号汽油 300')).toMatchObject({ amount: 300 });
    expect(one('92号汽油 300')?.date).toBeUndefined();
  });
});

describe('金额', () => {
  it('带「元 / 块 / ¥」的优先', () => {
    expect(extractAmount('买了 12 个鸡蛋 9 块')).toBe(9);
    expect(extractAmount('午饭 ¥25.5')).toBe(25.5);
    expect(extractAmount('3 杯奶茶 45元')).toBe(45);
    expect(extractAmount('奶茶 15块钱')).toBe(15);
    expect(extractAmount('20块的奶茶')).toBe(20);
  });

  it('数量 / 折扣 / 编号 / 时间不是钱', () => {
    expect(extractAmount('2本书59')).toBe(59);
    expect(extractAmount('8折 买鞋 399')).toBe(399);
    expect(extractAmount('3块蛋糕 45')).toBe(45);
    expect(extractAmount('2人火锅 268')).toBe(268);
    expect(extractAmount('30天会员 25')).toBe(25);
    expect(extractAmount('500ml 可乐 3.5')).toBe(3.5);
    expect(extractAmount('5个包子 4')).toBe(4);
    expect(one('12:30 午饭 25')).toMatchObject({ amount: 25 });
  });

  it('只剩一个数字时，就算后面跟着量词也认（「30包子」）', () => {
    expect(extractAmount('30包子')).toBe(30);
    expect(extractAmount('咖啡2杯')).toBe(2);
  });

  it('口语：3块5、5毛、8k、2万、千分位', () => {
    expect(normalizeMoneyWords('豆浆3块5')).toBe('豆浆3.5元');
    expect(extractAmount('豆浆3块5')).toBe(3.5);
    expect(extractAmount('豆浆3块5毛')).toBe(3.5);
    expect(extractAmount('冰棍5毛')).toBe(0.5);
    expect(extractAmount('工资 8k')).toBe(8000);
    expect(extractAmount('年终奖 2万')).toBe(20000);
    expect(extractAmount('奖金 1.5w')).toBe(15000);
    expect(extractAmount('1,234.5 买电脑')).toBe(1234.5);
    expect(extractAmount('2千克苹果 30')).toBe(30);
    expect(extractAmount('跑了5km 买水 3')).toBe(3);
  });

  it('太长的纯数字（手机号 / 单号）不当钱；没有数字是 null', () => {
    expect(extractAmount('手机号13800138000 话费 50')).toBe(50);
    expect(extractAmount('订单 20261220001')).toBeNull();
    expect(extractAmount('今天没花钱')).toBeNull();
    expect(one('今天没花钱')).toBeNull();
  });

  it('尾号不是金额', () => {
    expect(one('尾号8888 午饭 30')).toMatchObject({ amount: 30, channel: '建行储蓄卡' });
    expect(one('尾号9999 午饭 30')).toMatchObject({ amount: 30 });
  });
});

describe('一句话 → 一笔', () => {
  it('支出：类目、备注、账户', () => {
    expect(one('招行卡 午饭 30')).toEqual({ direction: 'expense', amount: 30, type: 'food', category: '', note: '午饭', channel: '招行储蓄卡' });
    expect(one('昨天打车 28.5')).toEqual({ direction: 'expense', amount: 28.5, type: 'transport', category: '', note: '打车', date: '2026-12-19' });
    expect(one('用微信付的奶茶 15')).toMatchObject({ channel: '微信', note: '奶茶', type: 'food' });
    expect(one('刷信用卡买键盘 399')).toMatchObject({ channel: '招行信用卡', note: '买键盘' });
    expect(one('招商银行信用卡 京东买键盘 399')).toMatchObject({ channel: '招行信用卡', type: 'shopping' });
    expect(one('午饭 30')).not.toHaveProperty('channel');
    expect(one('58')).toMatchObject({ amount: 58, note: '记一笔', type: 'other' });
  });

  it('别名里带「工资」的卡，不会把一笔午饭判成收入', () => {
    expect(one('工资卡 午饭 30')).toMatchObject({ direction: 'expense', channel: '招行储蓄卡', note: '午饭' });
  });

  it('收入', () => {
    expect(one('工资到账 8000')).toMatchObject({ direction: 'income', incomeType: 'labor', amount: 8000 });
    expect(one('工资 8000 招行')).toMatchObject({ direction: 'income', incomeType: 'labor', channel: '招行储蓄卡' });
    expect(one('收红包 88')).toMatchObject({ direction: 'income', incomeType: 'other' });
    expect(one('闲鱼卖了旧手机 800')).toMatchObject({ direction: 'income', incomeType: 'other' });
    expect(one('妈妈给我转了 2000')).toMatchObject({ direction: 'income', incomeType: 'other', amount: 2000 });
    expect(one('利息 12.3')).toMatchObject({ direction: 'income', incomeType: 'other' });
  });

  it('发出去的红包是支出；别人给我发的是收入', () => {
    expect(one('发红包 200')).toMatchObject({ direction: 'expense', amount: 200 });
    expect(one('给妈妈包了个红包 500')).toMatchObject({ direction: 'expense' });
    expect(one('老板给我发红包 100')).toMatchObject({ direction: 'income' });
  });

  it('退款 / 报销：记成冲减支出，不是收入', () => {
    expect(one('奶茶退款 15')).toEqual({ direction: 'expense', refund: true, amount: 15, type: 'food', category: '', note: '奶茶退款' });
    expect(one('微信 淘宝退货 89')).toMatchObject({ direction: 'expense', refund: true, channel: '微信', type: 'shopping' });
    expect(one('报销打车 200 到账')).toMatchObject({ direction: 'expense', refund: true, type: 'transport' });
  });

  it('转账 / 还款 / 提现 / 取现：不是支出也不是收入', () => {
    expect(one('还信用卡 3000')).toEqual({ direction: 'transfer', amount: 3000, note: '', toChannel: '招行信用卡' });
    expect(one('用工资卡还招行信用卡 3000')).toEqual({ direction: 'transfer', amount: 3000, note: '', channel: '招行储蓄卡', toChannel: '招行信用卡' });
    expect(one('从招行转 1000 到支付宝')).toEqual({ direction: 'transfer', amount: 1000, note: '', channel: '招行储蓄卡', toChannel: '支付宝' });
    expect(one('微信提现 200 到建行储蓄卡')).toMatchObject({ direction: 'transfer', channel: '微信', toChannel: '建行储蓄卡' });
    expect(one('取钱 500')).toEqual({ direction: 'transfer', amount: 500, note: '', toChannel: '现金' });
    expect(one('从招行取现 500')).toMatchObject({ direction: 'transfer', channel: '招行储蓄卡', toChannel: '现金' });
    expect(one('昨天还招行 1200')).toMatchObject({ direction: 'transfer', toChannel: '招行信用卡', date: '2026-12-19' });
    expect(one('转给自己 500')).toEqual({ direction: 'transfer', amount: 500, note: '' });
  });

  it('付给别人的钱、房贷：按支出记', () => {
    expect(one('微信转账给房东 2000')).toMatchObject({ direction: 'expense', channel: '微信', note: '转账给房东', amount: 2000 });
    expect(one('房贷还款 5000')).toMatchObject({ direction: 'expense', amount: 5000 });
    expect(one('还朋友 500')).toMatchObject({ direction: 'expense', note: '还朋友', amount: 500 });
    expect(one('微信充话费 50')).toMatchObject({ direction: 'expense', channel: '微信', amount: 50 });
  });

  it('还花呗：没登记这个账户也是还款，转入留空等用户选', () => {
    expect(one('还花呗 500')).toEqual({ direction: 'transfer', amount: 500, note: '' });
    expect(one('支付宝还花呗 500')).toEqual({ direction: 'transfer', amount: 500, note: '', channel: '支付宝' });
    expect(one('还花呗 500', [...ALL, acc('花呗', 'credit')])).toMatchObject({ direction: 'transfer', toChannel: '花呗' });
  });

  it('没有账户表也能用（刚装好、还没进过账户页）', () => {
    expect(parseLedgerOffline('午饭 30', [], TODAY)).toMatchObject({ direction: 'expense', amount: 30 });
    expect(parseLedgerOffline('还信用卡 3000', [], TODAY)).toEqual({ direction: 'transfer', amount: 3000, note: '' });
    expect(parseLedgerOffline('提现 200', [], TODAY)).toMatchObject({ direction: 'transfer', amount: 200 });
  });

  it('备注：去掉数字和货币词，最多 12 字', () => {
    expect(shortNote('和朋友在外面吃了一顿特别好吃的火锅 268 元')).toBe('和朋友在外面吃了一顿特别');
    expect(shortNote('58')).toBe('记一笔');
  });
});

describe('一句话 → 多笔', () => {
  it('标点切分', () => {
    expect(splitSegments('早餐15，地铁4、午饭30；晚饭 50')).toEqual(['早餐15', '地铁4', '午饭30', '晚饭 50']);
    expect(splitSegments('早餐 15 和 地铁 4')).toEqual(['早餐 15', '地铁 4']);
    expect(splitSegments('买电脑 1,234，鼠标 99')).toEqual(['买电脑 1234', '鼠标 99']);
  });

  it('只用空格隔开、每个词各带一个数：也拆', () => {
    expect(splitSegments('早餐15 地铁4 午饭30')).toEqual(['早餐15', '地铁4', '午饭30']);
    expect(splitSegments('豆浆3块5 油条2块')).toEqual(['豆浆3.5元', '油条2块']);
    expect(splitSegments('昨天 早餐15 地铁4')).toEqual(['昨天 早餐15', '地铁4']);
    expect(splitSegments('12月18日 早餐15 地铁4')).toEqual(['12月18日 早餐15', '地铁4']);
    expect(splitSegments('早餐15 地铁4 微信')).toEqual(['早餐15', '地铁4 微信']);
  });

  it('普通的空格不拆', () => {
    for (const s of ['买了 12 个鸡蛋 9 块', '午饭 30', '2本书 59', 'iPhone15 手机壳30', '地铁4号线 5', '午饭30 招行卡', '打车 12 公里 35']) {
      expect(splitSegments(s)).toEqual([s]);
    }
  });

  it('逐段解析；没说日期 / 账户的沿用前面说过的', () => {
    expect(parseLedgerOfflineBatch('早餐15 地铁4 午饭30', ALL, TODAY).map(r => [r.note, r.amount, r.type])).toEqual([
      ['早餐', 15, 'food'], ['地铁', 4, 'transport'], ['午饭', 30, 'food'],
    ]);
    expect(parseLedgerOfflineBatch('昨天 微信 早餐15，地铁4', ALL, TODAY).map(r => [r.note, r.date, r.channel])).toEqual([
      ['早餐', '2026-12-19', '微信'], ['地铁', '2026-12-19', '微信'],
    ]);
    expect(parseLedgerOfflineBatch('昨天，早餐15，前天 地铁4，奶茶 12', ALL, TODAY).map(r => r.date)).toEqual(['2026-12-19', '2026-12-18', '2026-12-18']);
    expect(parseLedgerOfflineBatch('早餐15 微信，地铁4 现金', ALL, TODAY).map(r => r.channel)).toEqual(['微信', '现金']);
  });

  it('句尾才交代账户：补给紧挨着的那一笔；说了「都」就补给前面所有没说的', () => {
    expect(parseLedgerOfflineBatch('早餐15，地铁4，微信付的', ALL, TODAY).map(r => r.channel)).toEqual([undefined, '微信']);
    expect(parseLedgerOfflineBatch('早餐15，地铁4，都是微信付的', ALL, TODAY).map(r => r.channel)).toEqual(['微信', '微信']);
    expect(parseLedgerOfflineBatch('现金 早餐15，地铁4，都是微信付的', ALL, TODAY).map(r => r.channel)).toEqual(['现金', '现金']);
  });

  it('转账那一笔不沾前后的账户', () => {
    const rs = parseLedgerOfflineBatch('微信 早餐15，还信用卡 3000，地铁4', ALL, TODAY);
    expect(rs.map(r => [r.direction, r.channel, r.toChannel])).toEqual([
      ['expense', '微信', undefined], ['transfer', undefined, '招行信用卡'], ['expense', '微信', undefined],
    ]);
  });

  it('没有金额的句子：空数组', () => {
    expect(parseLedgerOfflineBatch('今天没花钱', ALL, TODAY)).toEqual([]);
    expect(parseLedgerOfflineBatch('', ALL, TODAY)).toEqual([]);
  });
});

describe('规整模型的结果', () => {
  it('账户在本机对：模型给的是原话', () => {
    expect(normalizeAIResult({ direction: 'expense', amount: 28, type: 'food', note: '星巴克咖啡', channel: '微信支付', date: '2026-12-19' }, ALL, TODAY))
      .toEqual({ direction: 'expense', amount: 28, type: 'food', category: '', note: '星巴克咖啡', channel: '微信', date: '2026-12-19' });
    expect(normalizeAIResult({ direction: 'expense', amount: 399, type: 'shopping', note: '键盘', channel: '招商银行信用卡(5678)' }, ALL, TODAY).channel).toBe('招行信用卡');
    expect(normalizeAIResult({ direction: 'expense', amount: 399, note: '键盘', channel: '建设银行储蓄卡' }, ALL, TODAY).channel).toBe('建行储蓄卡');
  });

  it('对不上的账户不带，绝不凭空多开一个', () => {
    expect(normalizeAIResult({ direction: 'expense', amount: 30, note: '午饭', channel: 'Apple Pay' }, ALL, TODAY)).not.toHaveProperty('channel');
    expect(normalizeAIResult({ direction: 'expense', amount: 30, note: '午饭', channel: 42 }, ALL, TODAY)).not.toHaveProperty('channel');
  });

  it('转账：转入写的像账户但没登记 → 还是转账，转入留空；两头都没写也留着', () => {
    expect(normalizeAIResult({ direction: 'transfer', amount: 500, channel: '支付宝', toChannel: '花呗', note: '还花呗' }, ALL, TODAY))
      .toEqual({ direction: 'transfer', amount: 500, note: '还花呗', channel: '支付宝' });
    expect(normalizeAIResult({ direction: 'transfer', amount: 200, channel: '', toChannel: '' }, ALL, TODAY))
      .toEqual({ direction: 'transfer', amount: 200, note: '' });
  });

  it('转账：两头都对；转入是人 / 商家（付给别人的）退回支出', () => {
    expect(normalizeAIResult({ direction: 'transfer', amount: 3000, channel: '工资卡', toChannel: '信用卡', note: '还款' }, ALL, TODAY))
      .toEqual({ direction: 'transfer', amount: 3000, note: '还款', channel: '招行储蓄卡', toChannel: '招行信用卡' });
    expect(normalizeAIResult({ direction: 'transfer', amount: 2000, channel: '', toChannel: '房东', note: '转给房东' }, ALL, TODAY))
      .toEqual({ direction: 'expense', amount: 2000, type: 'other', category: '', note: '转给房东' });
    expect(normalizeAIResult({ direction: 'transfer', amount: 2000, channel: '微信', toChannel: '妈妈', note: '转给妈妈' }, ALL, TODAY))
      .toEqual({ direction: 'expense', amount: 2000, type: 'other', category: '', note: '转给妈妈', channel: '微信' });
    // 转出转入对成了同一个账户：转入留空让用户自己选
    expect(normalizeAIResult({ direction: 'transfer', amount: 100, channel: '微信', toChannel: '微信零钱' }, ALL, TODAY))
      .toEqual({ direction: 'transfer', amount: 100, note: '', channel: '微信' });
  });

  it('退款：refund=true，或模型写成了收入但备注是退款', () => {
    expect(normalizeAIResult({ direction: 'expense', refund: true, amount: 89, type: 'shopping', note: '淘宝退货' }, ALL, TODAY))
      .toEqual({ direction: 'expense', refund: true, amount: 89, type: 'shopping', category: '', note: '淘宝退货' });
    expect(normalizeAIResult({ direction: 'income', amount: 15, incomeType: 'other', note: '奶茶退款' }, ALL, TODAY))
      .toMatchObject({ direction: 'expense', refund: true, amount: 15 });
    expect(normalizeAIResult({ direction: 'income', amount: 8000, incomeType: 'labor', note: '工资' }, ALL, TODAY))
      .toEqual({ direction: 'income', amount: 8000, incomeType: 'labor', category: '', note: '工资' });
  });

  it('日期：格式不对 / 不存在 / 离今天太远的不收', () => {
    const d = (date: unknown) => normalizeAIResult({ direction: 'expense', amount: 1, note: 'x', date }, ALL, TODAY).date;
    expect(d('2026-12-19')).toBe('2026-12-19');
    expect(d('2027-01-10')).toBe('2027-01-10');
    expect(d('2026-13-40')).toBeUndefined();
    expect(d('2026-02-30')).toBeUndefined();
    expect(d('2020-01-01')).toBeUndefined();
    expect(d('2027-06-01')).toBeUndefined();
    expect(d('昨天')).toBeUndefined();
    expect(d(20261219)).toBeUndefined();
  });

  it('乱七八糟的字段：金额取正数、类目兜底、备注兜底', () => {
    expect(normalizeAIResult({ direction: 'expense', amount: -28.456, type: 'weird', note: '' }, ALL, TODAY, '咖啡 28'))
      .toEqual({ direction: 'expense', amount: 28.46, type: 'other', category: '', note: '咖啡' });
    expect(normalizeAIResult({ direction: 'whatever', amount: 'abc' }, ALL, TODAY)).toMatchObject({ direction: 'expense', amount: 0, note: '记一笔' });
    expect(normalizeAIResult({ direction: 'income', amount: 5, incomeType: 'gift', note: '红包' }, ALL, TODAY)).toMatchObject({ incomeType: 'other' });
  });
});

describe('还款的叫法', () => {
  it('转入的是负债账户才叫还款', () => {
    expect(isRepayment('招行信用卡', ALL)).toBe(true);
    expect(isRepayment('支付宝', ALL)).toBe(false);
    expect(isRepayment(undefined, ALL)).toBe(false);
    expect(isRepayment('没登记的', ALL)).toBe(false);
  });
});
