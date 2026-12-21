/**
 * ledgerMath.ts — 记账的口径（第 38 批 k）：一笔流水算多少支出 / 收入、每个账户的余额怎么来、一个周期算不算「认真记过」。
 *
 * 纯函数，不碰 store。页面、统计、结算、助手都从这里拿数——以前这几处各写各的 filter + reduce，
 * 加了转账 / 退款之后再各改各的，迟早有一处漏。
 *
 * 四种方向各自的含义：
 *   · expense  支出：算支出，钱从 channel 那个账户出去。带 refund 的是退款 / 报销：**负的支出**（冲减），钱回到 channel。
 *              关联了原来那笔（refundOf）的退款，冲的是**原来那笔那天**的支出——12 月退了 11 月买的东西，是 11 月少花了，不是 12 月。
 *   · income   收入：算收入，钱进 channel。
 *   · transfer 转账（含还信用卡）：不算收入也不算支出；channel 减、toChannel 加，总余额不变。
 *   · adjust   对账：不算收入也不算支出。带 balanceAfter 的是「锚点」——那一刻这个账户的真实余额；
 *              不带的是老数据，按差额算。
 */
import type { LedgerEntry } from '@/types';
import { roundMoney } from '@/utils/ledgerFormat';
import { periodTerms, type LedgerPeriod, type PeriodTerms } from '@/utils/ledgerPeriods';

/** 这笔算多少「支出」：普通支出为正，退款 / 报销为负（冲减），其它方向 0 */
export function expenseOf(e: LedgerEntry): number {
  if (e.direction !== 'expense') return 0;
  return e.refund ? -e.amount : e.amount;
}
/** 这笔算多少「收入」 */
export function incomeOf(e: LedgerEntry): number {
  return e.direction === 'income' ? e.amount : 0;
}
/** 真花出去的一笔（不含退款）：找「最贵一笔」、数「记了几笔支出」用 */
export const isSpend = (e: LedgerEntry): boolean => e.direction === 'expense' && !e.refund;
export const isRefund = (e: LedgerEntry): boolean => e.direction === 'expense' && !!e.refund;
export const isTransfer = (e: LedgerEntry): boolean => e.direction === 'transfer';
/** 对账锚点（带真实余额的调整） */
export const isAnchor = (e: LedgerEntry): boolean =>
  e.direction === 'adjust' && typeof e.balanceAfter === 'number' && Number.isFinite(e.balanceAfter);
/** 会拿到记账奖励、也算「记了一笔」的流水：真实的支出和收入。转账 / 退款 / 对账是整理账目，不算 */
export const isRewardable = (e: LedgerEntry): boolean => isSpend(e) || e.direction === 'income';

/**
 * 退款 id → 它冲的是哪一天的支出（原来那笔还在、而且还是一笔支出的话）。没有关联退款的账本是一张空表。
 * 按流水数组的引用记着：改一笔就换新数组，旧表自然作废。
 */
const refundDayCache = new WeakMap<readonly LedgerEntry[], Map<string, string>>();
function refundDays(all: readonly LedgerEntry[]): Map<string, string> {
  const hit = refundDayCache.get(all);
  if (hit) return hit;
  const map = new Map<string, string>();
  const links = all.filter(e => isRefund(e) && !!e.refundOf);
  if (links.length) {
    const want = new Set(links.map(e => e.refundOf as string));
    const origin = new Map<string, string>();
    for (const e of all) if (want.has(e.id) && isSpend(e)) origin.set(e.id, e.date);
    for (const e of links) { const d = origin.get(e.refundOf as string); if (d) map.set(e.id, d); }
  }
  refundDayCache.set(all, map);
  return map;
}
/** 这笔算在哪一天：关联了原来那笔的退款跟着原来那笔走，其余就是它自己的日期。all = 整本账（好找到原来那笔） */
export function spendDayOf(e: LedgerEntry, all: readonly LedgerEntry[]): string {
  return (e.refundOf && refundDays(all).get(e.id)) || e.date;
}

const inRange = (day: string, start?: string, end?: string) => (start == null || day >= start) && (end == null || day <= end);

/** 算在这段日子里的流水（退款按它冲的那天算）。rows 可以是筛过的一部分，all 给整本账 */
export function entriesWithin(rows: readonly LedgerEntry[], start: string, end: string, all: readonly LedgerEntry[] = rows): LedgerEntry[] {
  return rows.filter(e => inRange(spendDayOf(e, all), start, end));
}

/** 区间内的净支出（退款已冲减）；退得比花得多时按 0 算——「已花」不显示成负数 */
export function sumExpense(entries: readonly LedgerEntry[], start?: string, end?: string, all: readonly LedgerEntry[] = entries): number {
  let n = 0;
  for (const e of entries) if (e.direction === 'expense' && inRange(spendDayOf(e, all), start, end)) n += expenseOf(e);
  return Math.max(0, roundMoney(n));
}
/** 区间内的收入 */
export function sumIncome(entries: readonly LedgerEntry[], start?: string, end?: string): number {
  let n = 0;
  for (const e of entries) if (e.direction === 'income' && inRange(e.date, start, end)) n += e.amount;
  return roundMoney(n);
}

/** 账本里最早一笔的日期（没有流水 = undefined）：第一期是半路开始的时候要用 */
const firstDayCache = new WeakMap<readonly LedgerEntry[], string>();
export function ledgerFirstDay(entries: readonly LedgerEntry[]): string | undefined {
  let d = firstDayCache.get(entries);
  if (d === undefined) {
    d = '';
    for (const e of entries) if (!d || e.date < d) d = e.date;
    firstDayCache.set(entries, d);
  }
  return d || undefined;
}

/**
 * 区间内有几天「记过账」：真花了钱 / 真有收入的日子，加上点过「今天没花钱」的日子。
 * 转账、退款、对账是整理账目，不算（第 38 批 r：以前一天转一笔账也算记过）。
 */
export function activeDays(entries: readonly LedgerEntry[], start: string, end: string, noSpend: readonly string[] = []): number {
  const days = new Set<string>();
  for (const e of entries) if (isRewardable(e) && inRange(e.date, start, end)) days.add(e.date);
  for (const d of noSpend) if (inRange(d, start, end)) days.add(d);
  return days.size;
}

/**
 * 这一期算不算「认真记过」：不够的不计入「攒下」、不发期末奖励。
 * 原来只看「预算 − 支出」：预算会自动沿用，于是一整期只记一笔 10 块，也算攒下了几千、还发奖励。
 * 要记够几天由 periodTerms 定：整期 10 天；过渡期、半路开始记的第一期按天数折算。
 */
export function isTrackedPeriod(entries: readonly LedgerEntry[], period: LedgerPeriod, noSpend: readonly string[] = []): boolean {
  return activeDays(entries, period.start, period.end, noSpend) >= periodTerms(period, ledgerFirstDay(entries)).minDays;
}

/** 一期过完之后的小结（新一期第一次打开记账时给用户看，也决定期末奖励发不发） */
export interface PeriodRecap {
  expense: number;
  income: number;
  /** 这一期有几天记过账 */
  days: number;
  /** 要记够几天（过渡期、半路开始的第一期会少一些） */
  terms: PeriodTerms;
  /** 记账天数够不够（不够的不计入「攒下」、不发期末奖励） */
  tracked: boolean;
  budget?: number;
  /** 预算 − 支出（超支为负）；没设预算就没有 */
  left?: number;
  /** 奖励按哪个数判（期初定下的那个；和 budget 不一样说明中途改过） */
  baseline?: number;
  savingsGoal?: number;
  /** 省钱挑战达成了吗（要 tracked） */
  goalMet: boolean;
  /** 守住预算了吗（要 tracked；按期初定下的那个数判） */
  kept: boolean;
}
export function periodRecap(
  entries: readonly LedgerEntry[], period: LedgerPeriod,
  budget?: { monthlyLimit?: number; savingsGoal?: number; baseline?: number },
  noSpend: readonly string[] = [],
): PeriodRecap {
  const { start, end } = period;
  const expense = sumExpense(entries, start, end);
  const terms = periodTerms(period, ledgerFirstDay(entries));
  const days = activeDays(entries, start, end, noSpend);
  const tracked = days >= terms.minDays;
  const limit = budget?.monthlyLimit;
  // 预算删掉了的（limit 空着）不判；没有期初值的是老数据，按现在这个数判
  const base = limit != null ? (budget?.baseline ?? limit) : undefined;
  const goal = budget?.savingsGoal != null && budget.savingsGoal > 0 ? budget.savingsGoal : undefined;
  const spare = base != null ? roundMoney(base - expense) : undefined;
  return {
    expense, income: sumIncome(entries, start, end), days, terms, tracked,
    ...(limit != null ? { budget: limit, left: roundMoney(limit - expense) } : {}),
    ...(base != null ? { baseline: base } : {}),
    ...(goal != null ? { savingsGoal: goal } : {}),
    kept: tracked && spare != null && spare >= 0,
    goalMet: tracked && spare != null && goal != null && spare >= roundMoney(goal),
  };
}

// ── 余额：按时间重放 ─────────────────────────────────────────

const stamp = (e: LedgerEntry): number => {
  const t = new Date(e.createdAt as unknown as string | number | Date).getTime();
  return Number.isFinite(t) ? t : 0;
};
/** 流水的先后：先看日期，同一天看落账时刻，再不行按 id（保证每次重放顺序一样） */
export function entryOrder(a: LedgerEntry, b: LedgerEntry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const d = stamp(a) - stamp(b);
  if (d !== 0) return d;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

const acct = (name?: string): string => (name ?? '').trim();

export interface BalanceBook {
  /** 账户名 → 余额（传进来的账户名都有，哪怕是 0；流水里出现过的别的名字也在） */
  byAccount: Map<string, number>;
  /** 没填账户的流水合计（「未分配」） */
  unassigned: number;
  /** 有没有落在「未分配」上的流水 */
  hasUnassigned: boolean;
  /** 所有账户 + 未分配 */
  total: number;
  /** 锚点 id → 它当时实际抹平了多少（真实余额 − 之前算出来的）。对完账再补记更早的账，这个数会跟着变小 */
  anchorDelta: Map<string, number>;
}

/**
 * 算每个账户的余额：把流水按先后重放一遍。
 *
 * 为什么不是简单的「收入 − 支出 + 调整」相加：对账是在说「今天这张卡里就是 5000」，
 * 它已经包含了今天之前发生的一切。之后想起来补记一笔上周的 30 块，卡里还是 5000，不该变成 4970。
 * 重放时遇到锚点就把余额直接定成那个数，排在它前面的流水（包括后来补记的）自然不再影响现在的余额。
 */
export function replayBalances(entries: readonly LedgerEntry[], accountNames: readonly string[] = []): BalanceBook {
  const byAccount = new Map<string, number>();
  for (const n of accountNames) { const k = acct(n); if (k) byAccount.set(k, 0); }
  let unassigned = 0;
  let hasUnassigned = false;
  const anchorDelta = new Map<string, number>();
  const get = (k: string) => (k ? (byAccount.get(k) ?? 0) : unassigned);
  const set = (k: string, v: number) => { if (k) byAccount.set(k, v); else { unassigned = v; hasUnassigned = true; } };
  const add = (k: string, d: number) => set(k, get(k) + d);

  const sorted = [...entries].sort(entryOrder);
  for (const e of sorted) {
    const k = acct(e.channel);
    switch (e.direction) {
      case 'expense': add(k, e.refund ? e.amount : -e.amount); break;
      case 'income': add(k, e.amount); break;
      case 'transfer': add(k, -e.amount); add(acct(e.toChannel), e.amount); break;
      case 'adjust':
        if (isAnchor(e)) {
          const before = get(k);
          const target = e.balanceAfter as number;
          anchorDelta.set(e.id, roundMoney(target - before));
          set(k, target);
        } else {
          add(k, e.amount);
        }
        break;
      default: break;
    }
  }
  let total = unassigned;
  for (const [k, v] of byAccount) { const r = roundMoney(v); byAccount.set(k, r); total += r; }
  unassigned = roundMoney(unassigned);
  return { byAccount, unassigned, hasUnassigned, total: roundMoney(total), anchorDelta };
}

// 页面每次渲染都要余额；流水数组是不可变更新的（改一笔就换一个新数组），按引用记住上一次的结果就够了
let memoEntries: readonly LedgerEntry[] | null = null;
let memoNames = '';
let memoBook: BalanceBook | null = null;
export function replayBalancesCached(entries: readonly LedgerEntry[], accountNames: readonly string[] = []): BalanceBook {
  const names = accountNames.join('\u0001');
  if (memoBook && memoEntries === entries && memoNames === names) return memoBook;
  memoBook = replayBalances(entries, accountNames);
  memoEntries = entries;
  memoNames = names;
  return memoBook;
}

/** 这笔调整在流水里显示的差额：锚点用重放算出来的（会随补记变化），老调整就是它存的数 */
export function adjustDeltaOf(e: LedgerEntry, book: BalanceBook): number {
  if (e.direction !== 'adjust') return 0;
  return isAnchor(e) ? (book.anchorDelta.get(e.id) ?? e.amount) : e.amount;
}

/**
 * 这笔流水排在它那个账户最近一次对账的前面吗？是的话它不影响现在的余额（对账那一刻已经包含它了）。
 * 录入 / 编辑时用来提示一句，免得用户补记了一笔旧账发现余额没动。转账两头各看各的，任一头被盖住就算。
 */
export function coveredByAnchor(e: LedgerEntry, entries: readonly LedgerEntry[]): boolean {
  if (e.direction === 'adjust') return false;
  const sides = e.direction === 'transfer' ? [acct(e.channel), acct(e.toChannel)] : [acct(e.channel)];
  for (const a of entries) {
    if (!isAnchor(a) || a.id === e.id) continue;
    if (sides.includes(acct(a.channel)) && entryOrder(e, a) < 0) return true;
  }
  return false;
}

// ── 账户改名 / 合并 / 删除时，流水怎么跟着改 ─────────────────────

/** 账户改名：流水里的 channel / toChannel 跟着换。只返回真的变了的那些行 */
export function renameAccountEntries(entries: readonly LedgerEntry[], from: string, to: string): LedgerEntry[] {
  const f = acct(from);
  const t = acct(to);
  if (!f || !t || f === t) return [];
  const changed: LedgerEntry[] = [];
  for (const e of entries) {
    const hitFrom = acct(e.channel) === f;
    const hitTo = e.direction === 'transfer' && acct(e.toChannel) === f;
    if (!hitFrom && !hitTo) continue;
    changed.push({ ...e, ...(hitFrom ? { channel: t } : {}), ...(hitTo ? { toChannel: t } : {}) });
  }
  return changed;
}

/**
 * 把 from 的流水并进 to（两个名字都可以是 ''：'' = 未分配）。用在：合并两个账户、删账户（并进未分配）、把未分配整批归到一个账户。
 *
 * 两边的「对账锚点」都要先换成固定差额：锚点说的是「那一刻**这个账户**的余额是 X」，账户一合并这句话就不成立了——
 * 留着的话，一边的锚点会把另一边更早的流水整个盖掉，合并后的余额就不等于两边之和。换成差额后，合并前后的总数一分不差。
 * 两头变成同一个账户的转账没有意义，删掉。
 */
export function mergeAccountEntries(
  entries: readonly LedgerEntry[], from: string, to: string,
): { changed: LedgerEntry[]; removed: string[] } {
  const f = acct(from);
  const t = acct(to);
  if (f === t) return { changed: [], removed: [] };
  const book = replayBalances(entries);
  const changed: LedgerEntry[] = [];
  const removed: string[] = [];
  for (const e of entries) {
    const ch = acct(e.channel);
    const tc = e.direction === 'transfer' ? acct(e.toChannel) : null;
    const touches = ch === f || ch === t || tc === f || tc === t;
    if (!touches) continue;
    let next: LedgerEntry = e;
    if (isAnchor(e) && (ch === f || ch === t)) {
      const { balanceAfter: _drop, ...rest } = e;
      void _drop;
      next = { ...rest, amount: book.anchorDelta.get(e.id) ?? e.amount };
    }
    if (ch === f) next = withAccount(next, 'channel', t);
    if (tc === f) next = withAccount(next, 'toChannel', t);
    if (next.direction === 'transfer' && acct(next.channel) === acct(next.toChannel)) { removed.push(e.id); continue; }
    if (next !== e) changed.push(next);
  }
  return { changed, removed };
}
function withAccount(e: LedgerEntry, key: 'channel' | 'toChannel', name: string): LedgerEntry {
  if (name) return { ...e, [key]: name };
  const { [key]: _drop, ...rest } = e;
  void _drop;
  return rest as LedgerEntry;
}
