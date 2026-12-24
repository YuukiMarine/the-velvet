/**
 * ledgerRow.ts — 一条流水在列表里怎么写（第 38 批 s）：标题、第二行、金额、底色。纯逻辑，流水 / 账户详情 / 助手的卡片共用。
 *
 *   · 支出        −28          餐饮 · 微信
 *   · 退款 / 报销  +68（绿）    退款 · 购物 · 招行信用卡
 *   · 收入        +12,000（绿） 劳动所得 · 招行储蓄卡
 *   · 转账 / 还款  5,000（灰）   招行储蓄卡 → 招行信用卡；站在某个账户看时带正负号：「从 招行储蓄卡」+5,000
 *   · 对账        ±x（灰）      微信 · 对到 ¥1,650
 * 金额不带货币符号：一整列都是钱，符号在上面的小结里。
 */
import { INCOME_META, catMeta, fmtMoney, fmtSigned } from '@/utils/ledgerFormat';
import { adjustDeltaOf, expenseOf, incomeOf, isAnchor, spendDayOf, type BalanceBook } from '@/utils/ledgerMath';
import { UNASSIGNED_LABEL, findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import type { LedgerAccount, LedgerEntry } from '@/types';
import { copyText } from '@/i18n/core';

export interface EntryLine {
  /** 底色（ledger-ui.css 的 .lk-k-*） */
  tone: string;
  title: string;
  sub: string;
  amount: string;
  /** out = 支出（墨色）/ in = 进账（绿）/ move = 不算收支（灰） */
  flow: 'out' | 'in' | 'move';
}

const uniq = (parts: Array<string | undefined | false>, title: string): string =>
  parts.filter((p, i, a): p is string => !!p && p !== title && a.indexOf(p) === i).join(' · ');

// @copy
export function entryLine(e: LedgerEntry, o: {
  $: string;
  accounts: readonly LedgerAccount[];
  /** 重放出来的账本：对账那行的差额从这里取（会随补记变化）；不给就用落账时存的 */
  book?: BalanceBook;
  /** 站在哪个账户看（账户详情里）：不再重复它的名字，转账按它的进 / 出带正负号 */
  perspective?: string;
  /** 第二行最前面（日期）/ 最后面（「算回 11 月」）要加的话 */
  lead?: string;
  tail?: string;
}): EntryLine {
  const acct = o.perspective == null ? e.channel : undefined;
  const finish = (x: Omit<EntryLine, 'sub'> & { parts: Array<string | undefined | false> }): EntryLine => {
    const { parts, ...rest } = x;
    return { ...rest, sub: uniq([o.lead, ...parts, o.tail], x.title) };
  };

  if (e.direction === 'transfer') {
    const side = o.perspective == null ? 0 : (e.toChannel ?? '') === o.perspective ? 1 : (e.channel ?? '') === o.perspective ? -1 : 0;
    const from = e.channel || copyText(UNASSIGNED_LABEL);
    const to = e.toChannel || copyText(UNASSIGNED_LABEL);
    return finish({
      tone: 'move',
      title: e.note || (isDebtKind(findAccount(o.accounts, e.toChannel)?.kind) ? '还款' : '转账'),
      parts: [side > 0 ? `从 ${from}` : side < 0 ? `到 ${to}` : `${from} → ${to}`],
      amount: `${side > 0 ? '+' : side < 0 ? '−' : ''}${fmtMoney(e.amount)}`,
      flow: side > 0 ? 'in' : side < 0 ? 'out' : 'move',
    });
  }
  if (e.direction === 'adjust') {
    const delta = o.book ? adjustDeltaOf(e, o.book) : e.amount;
    return finish({
      tone: 'book', title: isOpening(e) ? '初始余额' : e.note || '余额对账',
      parts: [o.perspective == null && (e.channel || copyText(UNASSIGNED_LABEL)), isAnchor(e) && `对到 ${fmtSigned(e.balanceAfter as number, o.$)}`],
      amount: `${delta < 0 ? '−' : '+'}${fmtMoney(delta)}`, flow: 'move',
    });
  }
  if (e.direction === 'income') {
    const kind = INCOME_META[e.incomeType ?? 'other'].label;
    return finish({ tone: 'in', title: e.note || e.category || kind, parts: [e.category, kind, acct], amount: `+${fmtMoney(e.amount)}`, flow: 'in' });
  }
  const label = catMeta(e.type).label;
  if (e.refund) {
    return finish({ tone: 'in', title: e.note || `${label}退款`, parts: ['退款', label, e.category, acct], amount: `+${fmtMoney(e.amount)}`, flow: 'in' });
  }
  return finish({ tone: e.type ?? 'other', title: e.note || e.category || label, parts: [label, e.category, acct], amount: `−${fmtMoney(e.amount)}`, flow: 'out' });
}

/** 期初余额那一行（老数据没有 adjustKind，靠备注认） */
export const isOpening = (e: LedgerEntry): boolean => e.direction === 'adjust' && (e.adjustKind === 'initial' || e.note === '初始余额');

/** 一天的流水：真收支一堆，簿记行（期初余额 / 对账，不算收支）另放一堆 */
export interface DayGroup {
  day: string;
  rows: LedgerEntry[];
  books: LedgerEntry[];
  /** 这天花了多少（退款冲过的；退得比花得多 = 负数）/ 进了多少 */
  spent: number;
  earned: number;
}
/**
 * 按日分组（传进来已经是新的在前）。小结跟月份那行对得上：退款冲支出、不算收入；
 * 冲的是别的月份那笔的退款不算在这天头上（它算回那个月了，见 ledgerMath.spendDayOf）。
 */
export function groupByDay(entries: readonly LedgerEntry[], all: readonly LedgerEntry[]): DayGroup[] {
  const map = new Map<string, DayGroup>();
  for (const e of entries) {
    let g = map.get(e.date);
    if (!g) map.set(e.date, g = { day: e.date, rows: [], books: [], spent: 0, earned: 0 });
    (e.direction === 'adjust' ? g.books : g.rows).push(e);
    if (refundedMonth(e, all) == null) g.spent += expenseOf(e);
    g.earned += incomeOf(e);
  }
  const cent = (n: number) => Math.round(n * 100) / 100;
  return [...map.values()].map(g => ({ ...g, spent: cent(g.spent), earned: cent(g.earned) }));
}

/** 这笔退款冲的是别的月份那笔支出：返回那个月（'YYYY-MM'），否则 null */
export function refundedMonth(e: LedgerEntry, all: readonly LedgerEntry[]): string | null {
  if (!e.refundOf) return null;
  const m = spendDayOf(e, all).slice(0, 7);
  return m === e.date.slice(0, 7) ? null : m;
}

/** 收起来的簿记行怎么叫：「初始余额 · 对账 7 条」 @copy */
export function booksLabel(books: readonly LedgerEntry[]): string {
  const opening = books.filter(isOpening).length;
  const names = [opening > 0 && '初始余额', opening < books.length && '对账'].filter(Boolean).join(' · ');
  return `${names} ${books.length} 条`;
}
