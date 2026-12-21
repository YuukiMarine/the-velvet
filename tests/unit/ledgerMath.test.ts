import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '@/types';
import {
  activeDays, adjustDeltaOf, coveredByAnchor, entriesWithin, entryOrder, expenseOf, incomeOf,
  isAnchor, isRefund, isRewardable, isSpend, isTrackedPeriod, mergeAccountEntries, periodRecap, renameAccountEntries, replayBalances,
  replayBalancesCached, spendDayOf, sumExpense, sumIncome,
} from '@/utils/ledgerMath';
import { FULL_PERIOD_MIN_DAYS, NATURAL_MONTH, periodOf } from '@/utils/ledgerPeriods';

let seq = 0;
/** 造一笔流水：createdAt 按调用顺序递增，想改先后就显式给 at（分钟） */
function entry(p: Partial<LedgerEntry> & { direction: LedgerEntry['direction']; amount: number; date: string }, at?: number): LedgerEntry {
  seq += 1;
  return {
    id: p.id ?? `e${seq}`, currency: 'CNY', source: 'manual',
    createdAt: new Date(2026, 0, 1, 0, at ?? seq),
    ...p,
  };
}
const spend = (amount: number, date: string, channel?: string, extra: Partial<LedgerEntry> = {}) =>
  entry({ direction: 'expense', amount, date, channel, type: 'food', ...extra });
const earn = (amount: number, date: string, channel?: string) => entry({ direction: 'income', amount, date, channel });
const move = (amount: number, date: string, from: string, to: string) => entry({ direction: 'transfer', amount, date, channel: from, toChannel: to });
const anchor = (balanceAfter: number, date: string, channel?: string, at?: number) =>
  entry({ direction: 'adjust', amount: 0, date, channel, balanceAfter }, at);

describe('一笔流水算多少支出 / 收入', () => {
  it('支出为正，退款为负，别的方向都是 0', () => {
    expect(expenseOf(spend(30, '2026-12-01'))).toBe(30);
    expect(expenseOf(spend(30, '2026-12-01', '微信', { refund: true }))).toBe(-30);
    expect(expenseOf(earn(100, '2026-12-01'))).toBe(0);
    expect(expenseOf(move(100, '2026-12-01', 'A', 'B'))).toBe(0);
    expect(expenseOf(anchor(100, '2026-12-01'))).toBe(0);
    expect(incomeOf(earn(100, '2026-12-01'))).toBe(100);
    expect(incomeOf(spend(30, '2026-12-01', '微信', { refund: true }))).toBe(0);
    expect(incomeOf(move(100, '2026-12-01', 'A', 'B'))).toBe(0);
  });

  it('退款不算「真花出去的一笔」，转账 / 退款 / 对账不拿奖励', () => {
    const refund = spend(30, '2026-12-01', '微信', { refund: true });
    expect(isSpend(refund)).toBe(false);
    expect(isRefund(refund)).toBe(true);
    expect(isSpend(spend(30, '2026-12-01'))).toBe(true);
    expect(isRewardable(spend(30, '2026-12-01'))).toBe(true);
    expect(isRewardable(earn(30, '2026-12-01'))).toBe(true);
    expect(isRewardable(refund)).toBe(false);
    expect(isRewardable(move(30, '2026-12-01', 'A', 'B'))).toBe(false);
    expect(isRewardable(anchor(30, '2026-12-01'))).toBe(false);
  });

  it('区间净支出：退款冲减；转账两头都不算', () => {
    const rows = [
      spend(100, '2026-12-01', '微信'),
      spend(40, '2026-12-02', '微信', { refund: true }),
      move(500, '2026-12-02', '招行', '微信'),
      earn(800, '2026-12-03', '招行'),
      spend(20, '2026-11-30', '微信'),
    ];
    expect(sumExpense(rows, '2026-12-01', '2026-12-31')).toBe(60);
    expect(sumIncome(rows, '2026-12-01', '2026-12-31')).toBe(800);
    expect(sumExpense(rows)).toBe(80);
  });

  it('退得比花得多：已花按 0 算，不出负数', () => {
    expect(sumExpense([spend(10, '2026-12-01'), spend(50, '2026-12-02', undefined, { refund: true })])).toBe(0);
  });

  it('浮点误差抹到分', () => {
    expect(sumExpense([spend(0.01, '2026-12-01'), spend(1.11, '2026-12-01'), spend(10, '2026-12-01')])).toBe(11.12);
  });
});

describe('余额：按时间重放', () => {
  it('收入加、支出减、退款加回，各账户各算各的', () => {
    const book = replayBalances([
      earn(1000, '2026-12-01', '招行'),
      spend(200, '2026-12-02', '招行'),
      spend(50, '2026-12-02', '微信'),
      spend(30, '2026-12-03', '微信', { refund: true }),
    ], ['招行', '微信', '现金']);
    expect(book.byAccount.get('招行')).toBe(800);
    expect(book.byAccount.get('微信')).toBe(-20);
    expect(book.byAccount.get('现金')).toBe(0);
    expect(book.hasUnassigned).toBe(false);
    expect(book.total).toBe(780);
  });

  it('转账只挪钱：两个账户一减一加，总余额不变', () => {
    const before = replayBalances([earn(1000, '2026-12-01', '招行')], ['招行', '支付宝']);
    const after = replayBalances([earn(1000, '2026-12-01', '招行'), move(300, '2026-12-02', '招行', '支付宝')], ['招行', '支付宝']);
    expect(after.byAccount.get('招行')).toBe(700);
    expect(after.byAccount.get('支付宝')).toBe(300);
    expect(after.total).toBe(before.total);
  });

  it('还信用卡 = 转进负债账户：欠款变少，总余额不变', () => {
    const rows = [
      earn(5000, '2026-12-01', '招行'),
      spend(1200, '2026-12-05', '信用卡'),
    ];
    const owing = replayBalances(rows, ['招行', '信用卡']);
    expect(owing.byAccount.get('信用卡')).toBe(-1200);
    const paid = replayBalances([...rows, move(1200, '2026-12-20', '招行', '信用卡')], ['招行', '信用卡']);
    expect(paid.byAccount.get('信用卡')).toBe(0);
    expect(paid.byAccount.get('招行')).toBe(3800);
    expect(paid.total).toBe(owing.total);
  });

  it('没填账户的流水归「未分配」；转账缺一头时缺的那头也落在未分配，总数不丢', () => {
    const book = replayBalances([
      earn(100, '2026-12-01'),
      spend(30, '2026-12-01'),
      move(50, '2026-12-02', '招行', ''),
    ], ['招行']);
    expect(book.hasUnassigned).toBe(true);
    expect(book.unassigned).toBe(120);
    expect(book.byAccount.get('招行')).toBe(-50);
    expect(book.total).toBe(70);
  });

  it('老的对账调整（没有真实余额）照旧按差额算', () => {
    const book = replayBalances([
      earn(1000, '2026-12-01', '招行'),
      entry({ direction: 'adjust', amount: -120, date: '2026-12-10', channel: '招行', note: '余额对账' }),
      entry({ direction: 'adjust', amount: 88, date: '2026-12-10' }),
    ], ['招行']);
    expect(book.byAccount.get('招行')).toBe(880);
    expect(book.unassigned).toBe(88);
    expect(book.anchorDelta.size).toBe(0);
  });

  it('对账锚点：那一刻余额就是填的数，之前的流水到此为止', () => {
    const a = anchor(500, '2026-12-10', '微信');
    const book = replayBalances([earn(1000, '2026-12-01', '微信'), spend(200, '2026-12-05', '微信'), a], ['微信']);
    expect(book.byAccount.get('微信')).toBe(500);
    // 之前算出来是 800，对账抹掉了 300 没记的支出
    expect(book.anchorDelta.get(a.id)).toBe(-300);
    expect(adjustDeltaOf(a, book)).toBe(-300);
  });

  it('对完账再补记更早的一笔：现在的余额不变，对账抹平的差额跟着变小', () => {
    const rows = [earn(1000, '2026-12-01', '微信'), spend(200, '2026-12-05', '微信')];
    const a = anchor(500, '2026-12-10', '微信');
    const late = spend(30, '2026-12-08', '微信'); // 12/10 对完账之后才想起来补记的 12/8 的账
    const book = replayBalances([...rows, a, late], ['微信']);
    expect(book.byAccount.get('微信')).toBe(500);
    expect(book.anchorDelta.get(a.id)).toBe(-270);
    expect(coveredByAnchor(late, [...rows, a, late])).toBe(true);
  });

  it('对账之后的流水照常计入', () => {
    const a = anchor(500, '2026-12-10', '微信');
    const later = spend(40, '2026-12-11', '微信');
    const book = replayBalances([earn(1000, '2026-12-01', '微信'), a, later, earn(100, '2026-12-12', '微信')], ['微信']);
    expect(book.byAccount.get('微信')).toBe(560);
    expect(coveredByAnchor(later, [a, later])).toBe(false);
  });

  it('同一天：对账之前落的账被包含，之后落的账照常算', () => {
    const before = spend(20, '2026-12-10', '微信', {}); // 先记
    const a = anchor(500, '2026-12-10', '微信');
    const after = spend(15, '2026-12-10', '微信'); // 对完账又花了一笔
    const book = replayBalances([after, a, before], ['微信']);
    expect(book.byAccount.get('微信')).toBe(485);
    expect(coveredByAnchor(before, [before, a, after])).toBe(true);
    expect(coveredByAnchor(after, [before, a, after])).toBe(false);
  });

  it('一个账户对了好几次账：以最后一次为准，中间的照样各自记差额', () => {
    const a1 = anchor(500, '2026-12-10', '微信');
    const a2 = anchor(380, '2026-12-20', '微信');
    const book = replayBalances([earn(600, '2026-12-01', '微信'), a1, spend(100, '2026-12-15', '微信'), a2, spend(8, '2026-12-21', '微信')], ['微信']);
    expect(book.byAccount.get('微信')).toBe(372);
    expect(book.anchorDelta.get(a1.id)).toBe(-100);
    expect(book.anchorDelta.get(a2.id)).toBe(-20);
  });

  it('锚点只管自己的账户：别的账户、未分配不受影响', () => {
    const book = replayBalances([
      earn(1000, '2026-12-01', '招行'), earn(50, '2026-12-01'), anchor(300, '2026-12-05', '微信'),
      anchor(10, '2026-12-06'), // 未分配也能对账
    ], ['招行', '微信']);
    expect(book.byAccount.get('招行')).toBe(1000);
    expect(book.byAccount.get('微信')).toBe(300);
    expect(book.unassigned).toBe(10);
    expect(book.total).toBe(1310);
  });

  it('转账跨过锚点：被哪一头的对账盖住都算「不影响现在的余额」的那一头', () => {
    const a = anchor(950, '2026-12-10', '招行');
    const t = move(100, '2026-12-08', '招行', '微信');
    const all = [earn(1000, '2026-12-01', '招行'), a, t];
    const book = replayBalances(all, ['招行', '微信']);
    expect(book.byAccount.get('招行')).toBe(950); // 转出那头被对账盖住：以对账的数为准
    expect(book.byAccount.get('微信')).toBe(100); // 转入那头照常
    expect(book.anchorDelta.get(a.id)).toBe(50);
    expect(coveredByAnchor(t, all)).toBe(true);
  });

  it('流水里出现了没登记的账户名：照样有余额，钱不会凭空消失', () => {
    const book = replayBalances([spend(10, '2026-12-01', '饭卡')], ['微信']);
    expect(book.byAccount.get('饭卡')).toBe(-10);
    expect(book.total).toBe(-10);
  });

  it('账户名前后的空格不算两个账户', () => {
    const book = replayBalances([earn(10, '2026-12-01', ' 微信 '), spend(3, '2026-12-01', '微信')], ['微信']);
    expect(book.byAccount.get('微信')).toBe(7);
    expect(book.byAccount.size).toBe(1);
  });

  it('重放顺序和传进来的顺序无关', () => {
    const rows = [earn(1000, '2026-12-01', '微信'), spend(200, '2026-12-05', '微信'), anchor(500, '2026-12-10', '微信'), spend(40, '2026-12-11', '微信')];
    const a = replayBalances(rows, ['微信']);
    const b = replayBalances([...rows].reverse(), ['微信']);
    expect(b.byAccount.get('微信')).toBe(a.byAccount.get('微信'));
    expect([...rows].sort(entryOrder).map(e => e.id)).toEqual(rows.map(e => e.id));
  });

  it('按引用记住上一次的结果：流水没换就不重算，换了就重算', () => {
    const rows = [earn(10, '2026-12-01', '微信')];
    const one = replayBalancesCached(rows, ['微信']);
    expect(replayBalancesCached(rows, ['微信'])).toBe(one);
    expect(replayBalancesCached(rows, ['微信', '现金'])).not.toBe(one);
    const two = replayBalancesCached([...rows, spend(3, '2026-12-02', '微信')], ['微信']);
    expect(two.byAccount.get('微信')).toBe(7);
  });

  it('isAnchor 只认带有限数字的 balanceAfter', () => {
    expect(isAnchor(anchor(0, '2026-12-01'))).toBe(true);
    expect(isAnchor(entry({ direction: 'adjust', amount: 5, date: '2026-12-01' }))).toBe(false);
    expect(isAnchor(entry({ direction: 'adjust', amount: 5, date: '2026-12-01', balanceAfter: NaN }))).toBe(false);
    expect(isAnchor(spend(5, '2026-12-01', '微信', { balanceAfter: 9 }))).toBe(false);
  });
});

/** 2026 年 11 月（自然月）/ 11/25 起的发薪日周期 */
const NOV = periodOf(NATURAL_MONTH, '2026-11-15');
/** 早早就有一笔账：后面这些小结都是「不是第一期」的情形 */
const EARLY = () => spend(1, '2026-01-05');

describe('一个周期算不算认真记过', () => {
  it('只有真实的支出和收入算「记过」：转账、退款、对账都是整理账目', () => {
    const rows = [
      spend(10, '2026-11-01'), spend(10, '2026-11-01'), earn(5, '2026-11-02'), move(5, '2026-11-03', 'A', 'B'),
      anchor(100, '2026-11-04'), spend(10, '2026-11-05', undefined, { refund: true }), spend(10, '2026-12-01'),
    ];
    expect(activeDays(rows, '2026-11-01', '2026-11-30')).toBe(2);
  });

  it('点过「今天没花钱」的日子也算；和有流水的同一天不重复数；这一期之外的不算', () => {
    const rows = [spend(10, '2026-11-01'), earn(5, '2026-11-02')];
    expect(activeDays(rows, '2026-11-01', '2026-11-30', ['2026-11-02', '2026-11-08', '2026-10-31', '2026-12-01'])).toBe(3);
  });

  it(`整期要满 ${FULL_PERIOD_MIN_DAYS} 天`, () => {
    const days = (n: number) => [EARLY(), ...Array.from({ length: n }, (_, i) => spend(10, `2026-11-${String(i + 1).padStart(2, '0')}`))];
    expect(isTrackedPeriod(days(FULL_PERIOD_MIN_DAYS - 1), NOV)).toBe(false);
    expect(isTrackedPeriod(days(FULL_PERIOD_MIN_DAYS), NOV)).toBe(true);
    expect(isTrackedPeriod(days(FULL_PERIOD_MIN_DAYS - 1), NOV, ['2026-11-20'])).toBe(true); // 打卡补上一天
  });

  it('半路开始记的第一期：按剩下的天数折算——11/21 开始记，10 天里记够 4 天就算', () => {
    const rows = [spend(10, '2026-11-21'), spend(10, '2026-11-22'), spend(10, '2026-11-25')];
    expect(isTrackedPeriod(rows, NOV)).toBe(false);
    expect(isTrackedPeriod([...rows, spend(5, '2026-11-28')], NOV)).toBe(true);
  });
});

describe('退款算在哪一天', () => {
  const shoes = spend(300, '2026-11-20', '微信', { type: 'shopping' });
  const back = spend(120, '2026-12-03', '微信', { refund: true, refundOf: shoes.id, type: 'shopping' });
  const rows = [EARLY(), shoes, back, spend(50, '2026-12-05')];

  it('关联了原来那笔：冲的是原来那笔那期的支出，钱到账的那期不受影响', () => {
    expect(sumExpense(rows, '2026-11-01', '2026-11-30')).toBe(180);
    expect(sumExpense(rows, '2026-12-01', '2026-12-31')).toBe(50);
    expect(entriesWithin(rows, '2026-11-01', '2026-11-30').map(e => e.id)).toEqual([shoes.id, back.id]);
  });

  it('只给了筛过的一部分流水：原来那笔从整本账里找', () => {
    const december = [back, rows[3]];
    expect(spendDayOf(back, rows)).toBe('2026-11-20');
    expect(sumExpense(december, '2026-12-01', '2026-12-31', rows)).toBe(50);
    // 不给整本账：找不到原来那笔，只能按它自己的日期算
    expect(sumExpense(december, '2026-12-01', '2026-12-31')).toBe(0);
  });

  it('没关联、原来那笔删了、或者关联到的不是支出：按它自己的日期算', () => {
    const loose = spend(20, '2026-12-08', undefined, { refund: true });
    const orphan = spend(20, '2026-12-09', undefined, { refund: true, refundOf: 'gone' });
    const income = earn(100, '2026-11-10');
    const odd = spend(20, '2026-12-10', undefined, { refund: true, refundOf: income.id });
    const all = [income, loose, orphan, odd];
    expect(all.slice(1).map(e => spendDayOf(e, all))).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
  });
});

/** 把 changed / removed 套回流水数组 */
function apply(entries: LedgerEntry[], r: { changed: LedgerEntry[]; removed: string[] }): LedgerEntry[] {
  const byId = new Map(r.changed.map(e => [e.id, e]));
  return entries.filter(e => !r.removed.includes(e.id)).map(e => byId.get(e.id) ?? e);
}

describe('账户改名：流水跟着换', () => {
  it('转出、转入、对账都换；别的账户不动；只返回变了的行', () => {
    const rows = [
      spend(10, '2026-12-01', '银行卡'), earn(5, '2026-12-01', '微信'), move(3, '2026-12-02', '微信', '银行卡'),
      anchor(100, '2026-12-03', '银行卡'), spend(1, '2026-12-04', ' 银行卡 '),
    ];
    const changed = renameAccountEntries(rows, '银行卡', '招行储蓄卡');
    expect(changed.map(e => e.id)).toEqual([rows[0].id, rows[2].id, rows[3].id, rows[4].id]);
    expect(changed.map(e => [e.channel, e.toChannel])).toEqual([['招行储蓄卡', undefined], ['微信', '招行储蓄卡'], ['招行储蓄卡', undefined], ['招行储蓄卡', undefined]]);
    const before = replayBalances(rows);
    const after = replayBalances(apply(rows, { changed, removed: [] }));
    expect(after.byAccount.get('招行储蓄卡')).toBe(before.byAccount.get('银行卡'));
    expect(after.total).toBe(before.total);
  });

  it('同名 / 空名：什么都不改', () => {
    const rows = [spend(10, '2026-12-01', '微信')];
    expect(renameAccountEntries(rows, '微信', '微信')).toEqual([]);
    expect(renameAccountEntries(rows, '微信', '')).toEqual([]);
    expect(renameAccountEntries(rows, '', '微信')).toEqual([]);
  });
});

describe('账户合并 / 删除：余额一分不差', () => {
  it('合并两个账户：合并后的余额 = 两边之和，总余额不变', () => {
    const rows = [
      earn(1000, '2026-12-01', '招行'), spend(100, '2026-12-03', '招行'),
      earn(300, '2026-12-02', '工资卡'), spend(50, '2026-12-04', '工资卡'),
    ];
    const before = replayBalances(rows);
    const after = replayBalances(apply(rows, mergeAccountEntries(rows, '工资卡', '招行')));
    expect(after.byAccount.get('招行')).toBe(1150);
    expect(after.byAccount.has('工资卡')).toBe(false);
    expect(after.total).toBe(before.total);
  });

  it('两边都对过账：锚点换成固定差额，谁也不会把对方更早的流水盖掉', () => {
    const rows = [
      earn(1000, '2026-12-01', '招行'),
      earn(300, '2026-12-02', '工资卡'),
      anchor(900, '2026-12-10', '招行'),     // 招行：差 −100
      anchor(350, '2026-12-12', '工资卡'),   // 工资卡：差 +50
      spend(20, '2026-12-13', '招行'),
    ];
    const before = replayBalances(rows);
    expect(before.total).toBe(1230);
    const r = mergeAccountEntries(rows, '工资卡', '招行');
    const merged = apply(rows, r);
    const after = replayBalances(merged);
    expect(after.byAccount.get('招行')).toBe(1230);
    expect(after.total).toBe(before.total);
    // 锚点变成了老式的差额调整
    expect(merged.filter(e => e.direction === 'adjust').map(e => [e.amount, e.balanceAfter, e.channel])).toEqual([[-100, undefined, '招行'], [50, undefined, '招行']]);
    expect(after.anchorDelta.size).toBe(0);
  });

  it('两个账户之间的转账合并后没意义：删掉，余额照样对得上', () => {
    const t = move(200, '2026-12-05', '招行', '工资卡');
    const rows = [earn(1000, '2026-12-01', '招行'), t, spend(30, '2026-12-06', '工资卡')];
    const r = mergeAccountEntries(rows, '工资卡', '招行');
    expect(r.removed).toEqual([t.id]);
    const after = replayBalances(apply(rows, r));
    expect(after.byAccount.get('招行')).toBe(970);
    expect(after.total).toBe(replayBalances(rows).total);
  });

  it('和第三个账户之间的转账：跟着换名字，不删', () => {
    const t = move(200, '2026-12-05', '微信', '工资卡');
    const rows = [earn(500, '2026-12-01', '微信'), t];
    const r = mergeAccountEntries(rows, '工资卡', '招行');
    expect(r.removed).toEqual([]);
    expect(r.changed.map(e => [e.channel, e.toChannel])).toEqual([['微信', '招行']]);
  });

  it('删账户 = 并进未分配：流水留着、名字清掉，总余额不变', () => {
    const rows = [earn(1000, '2026-12-01', '饭卡'), anchor(800, '2026-12-05', '饭卡'), spend(15, '2026-12-06', '饭卡'), earn(50, '2026-12-01')];
    const before = replayBalances(rows);
    const r = mergeAccountEntries(rows, '饭卡', '');
    const after = replayBalances(apply(rows, r));
    expect(after.byAccount.has('饭卡')).toBe(false);
    expect(after.unassigned).toBe(835);
    expect(after.total).toBe(before.total);
    expect(r.changed.every(e => e.channel === undefined)).toBe(true);
  });

  it('把未分配整批归到一个账户：总余额不变，未分配清零', () => {
    const rows = [
      earn(100, '2026-12-01'), spend(30, '2026-12-02'), anchor(60, '2026-12-03'),   // 未分配对过账：差 −10
      earn(1000, '2026-12-01', '微信'), anchor(990, '2026-12-04', '微信'),
      move(40, '2026-12-05', '微信', ''),                                            // 转给「没填」的那头
    ];
    const before = replayBalances(rows);
    const r = mergeAccountEntries(rows, '', '微信');
    const after = replayBalances(apply(rows, r));
    expect(after.hasUnassigned).toBe(false);
    expect(after.total).toBe(before.total);
    expect(after.byAccount.get('微信')).toBe(before.total);
    // 微信 → 未分配 的那笔转账并完变成自己转自己，删掉
    expect(r.removed).toHaveLength(1);
  });

  it('不相干的账户一行都不碰', () => {
    const rows = [spend(10, '2026-12-01', '现金'), anchor(5, '2026-12-02', '现金'), move(1, '2026-12-03', '现金', '支付宝')];
    expect(mergeAccountEntries(rows, '工资卡', '招行')).toEqual({ changed: [], removed: [] });
    expect(mergeAccountEntries(rows, '现金', '现金')).toEqual({ changed: [], removed: [] });
  });
});

describe('一期过完的小结（月末奖励发不发看它）', () => {
  /** 11 月里连着 n 天各记一笔 amount（之前就在记账了） */
  const daily = (n: number, amount: number) => [EARLY(), ...Array.from({ length: n }, (_, i) => spend(amount, `2026-11-${String(i + 1).padStart(2, '0')}`))];
  const FULL = { start: '2026-11-01', days: 30, late: false, minDays: FULL_PERIOD_MIN_DAYS };

  it('记够天数、没超预算：守住了；差多少达成省钱目标一目了然', () => {
    const r = periodRecap([...daily(10, 100), earn(8000, '2026-11-10')], NOV, { monthlyLimit: 3000, savingsGoal: 1500 });
    expect(r).toEqual({
      expense: 1000, income: 8000, days: 10, terms: FULL, tracked: true,
      budget: 3000, left: 2000, baseline: 3000, savingsGoal: 1500, kept: true, goalMet: true,
    });
  });

  it('省钱目标差一点：守住了预算，挑战没成', () => {
    const r = periodRecap(daily(12, 200), NOV, { monthlyLimit: 3000, savingsGoal: 1000 });
    expect(r).toMatchObject({ expense: 2400, left: 600, kept: true, goalMet: false });
  });

  it('刚好花完预算算守住；多一分就是超支', () => {
    expect(periodRecap(daily(10, 300), NOV, { monthlyLimit: 3000 })).toMatchObject({ left: 0, kept: true });
    const over = periodRecap([...daily(10, 300), spend(0.01, '2026-11-20')], NOV, { monthlyLimit: 3000 });
    expect(over.left).toBe(-0.01);
    expect(over.kept).toBe(false);
  });

  it('奖励按期初定下的数判：期末把预算调高，页面显示没超，奖励照样不发', () => {
    const r = periodRecap(daily(10, 350), NOV, { monthlyLimit: 4000, baseline: 3000, savingsGoal: 100 });
    expect(r).toMatchObject({ expense: 3500, budget: 4000, left: 500, baseline: 3000, kept: false, goalMet: false });
    // 反过来，中途调低也不会冤枉人
    expect(periodRecap(daily(10, 280), NOV, { monthlyLimit: 2500, baseline: 3000 })).toMatchObject({ left: -300, kept: true });
  });

  it('预算删掉了的：不判', () => {
    expect(periodRecap(daily(10, 1), NOV, { baseline: 3000 })).toMatchObject({ kept: false, goalMet: false });
    expect(periodRecap(daily(10, 1), NOV, { baseline: 3000 })).not.toHaveProperty('budget');
  });

  it('只记了一两笔：预算再宽裕也不算守住（预算会自动沿用，不记账不该白拿奖励）', () => {
    const r = periodRecap([EARLY(), spend(10, '2026-11-03')], NOV, { monthlyLimit: 3000, savingsGoal: 500 });
    expect(r).toMatchObject({ days: 1, tracked: false, left: 2990, kept: false, goalMet: false });
    expect(periodRecap(daily(FULL_PERIOD_MIN_DAYS - 1, 1), NOV, { monthlyLimit: 3000 }).kept).toBe(false);
  });

  it('没设预算：只有收支和天数', () => {
    const r = periodRecap(daily(15, 10), NOV);
    expect(r).toEqual({ expense: 150, income: 0, days: 15, terms: FULL, tracked: true, kept: false, goalMet: false });
    expect(periodRecap(daily(15, 10), NOV, { savingsGoal: 100 })).toMatchObject({ kept: false, goalMet: false });
  });

  it('退款冲减支出；转账不算；这一期之外的不算；退款、转账那天不算「记过账」', () => {
    const rows = [
      ...daily(10, 100),
      spend(300, '2026-11-12', '微信', { refund: true }),
      move(5000, '2026-11-13', '招行', '信用卡'),
      spend(999, '2026-10-31'), spend(999, '2026-12-01'),
    ];
    const r = periodRecap(rows, NOV, { monthlyLimit: 800 });
    expect(r).toMatchObject({ expense: 700, left: 100, kept: true, days: 10 });
  });

  it('省钱目标填 0 / 负数等于没设', () => {
    expect(periodRecap(daily(10, 1), NOV, { monthlyLimit: 100, savingsGoal: 0 })).not.toHaveProperty('savingsGoal');
    expect(periodRecap(daily(10, 1), NOV, { monthlyLimit: 100, savingsGoal: -5 }).goalMet).toBe(false);
  });
});
