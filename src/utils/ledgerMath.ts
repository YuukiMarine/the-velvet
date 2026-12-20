/**
 * ledgerMath.ts — 记账的口径（第 38 批 k）：一笔流水算多少支出 / 收入、每个账户的余额怎么来、一个周期算不算「认真记过」。
 *
 * 纯函数，不碰 store。页面、统计、结算、助手都从这里拿数——以前这几处各写各的 filter + reduce，
 * 加了转账 / 退款之后再各改各的，迟早有一处漏。
 *
 * 四种方向各自的含义：
 *   · expense  支出：算支出，钱从 channel 那个账户出去。带 refund 的是退款 / 报销：**负的支出**（冲减），钱回到 channel。
 *   · income   收入：算收入，钱进 channel。
 *   · transfer 转账（含还信用卡）：不算收入也不算支出；channel 减、toChannel 加，总余额不变。
 *   · adjust   对账：不算收入也不算支出。带 balanceAfter 的是「锚点」——那一刻这个账户的真实余额；
 *              不带的是老数据，按差额算。
 */
import type { LedgerEntry } from '@/types';
import { roundMoney } from '@/utils/ledgerFormat';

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

const inRange = (e: LedgerEntry, start?: string, end?: string) =>
  (start == null || e.date >= start) && (end == null || e.date <= end);

/** 区间内的净支出（退款已冲减）；退得比花得多时按 0 算——「已花」不显示成负数 */
export function sumExpense(entries: readonly LedgerEntry[], start?: string, end?: string): number {
  let n = 0;
  for (const e of entries) if (e.direction === 'expense' && inRange(e, start, end)) n += expenseOf(e);
  return Math.max(0, roundMoney(n));
}
/** 区间内的收入 */
export function sumIncome(entries: readonly LedgerEntry[], start?: string, end?: string): number {
  let n = 0;
  for (const e of entries) if (e.direction === 'income' && inRange(e, start, end)) n += e.amount;
  return roundMoney(n);
}

/** 区间内有流水（支出 / 收入 / 转账 / 退款，不含对账）的日子有几天 */
export function activeDays(entries: readonly LedgerEntry[], start: string, end: string): number {
  const days = new Set<string>();
  for (const e of entries) if (e.direction !== 'adjust' && inRange(e, start, end)) days.add(e.date);
  return days.size;
}

/**
 * 一个周期至少要有这么多天记过账，才计入「攒下」和月末奖励。
 * 原来只看「预算 − 支出」：预算会自动沿用，于是一整期只记一笔 10 块，也算攒下了几千、还发奖励。
 */
export const LEDGER_MIN_ACTIVE_DAYS = 10;
export function isTrackedPeriod(entries: readonly LedgerEntry[], start: string, end: string): boolean {
  return activeDays(entries, start, end) >= LEDGER_MIN_ACTIVE_DAYS;
}

/** 一期过完之后的小结（新一期第一次打开记账时给用户看，也决定月末奖励发不发） */
export interface PeriodRecap {
  expense: number;
  income: number;
  /** 这一期有几天记过账 */
  days: number;
  /** 记账天数够不够（不够的不计入「攒下」、不发月末奖励） */
  tracked: boolean;
  budget?: number;
  /** 预算 − 支出（超支为负）；没设预算就没有 */
  left?: number;
  savingsGoal?: number;
  /** 省钱挑战达成了吗（要 tracked） */
  goalMet: boolean;
  /** 守住预算了吗（要 tracked） */
  kept: boolean;
}
export function periodRecap(
  entries: readonly LedgerEntry[], start: string, end: string,
  budget?: { monthlyLimit?: number; savingsGoal?: number },
): PeriodRecap {
  const expense = sumExpense(entries, start, end);
  const days = activeDays(entries, start, end);
  const tracked = days >= LEDGER_MIN_ACTIVE_DAYS;
  const limit = budget?.monthlyLimit;
  const left = limit != null ? roundMoney(limit - expense) : undefined;
  const goal = budget?.savingsGoal != null && budget.savingsGoal > 0 ? budget.savingsGoal : undefined;
  return {
    expense, income: sumIncome(entries, start, end), days, tracked,
    ...(limit != null ? { budget: limit, left } : {}),
    ...(goal != null ? { savingsGoal: goal } : {}),
    kept: tracked && left != null && left >= 0,
    goalMet: tracked && left != null && goal != null && left >= roundMoney(goal),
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
